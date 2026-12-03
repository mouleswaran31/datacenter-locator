import type { IncomingMessage, ServerResponse } from 'node:http';

interface VercelNodeRequest extends IncomingMessage {
  body?: unknown;
}

interface InvestigatePayload {
  siteId: string;
  requiredMw?: number;
  coolingStrategy?: 'air_economizer' | 'closed_loop_liquid' | 'evaporative';
  strictFloodExclusion?: boolean;
  weights?: {
    environmental: number;
    legal: number;
    geographical: number;
    community: number;
  };
}

const VALID_COOLING_STRATEGIES = new Set([
  'air_economizer',
  'closed_loop_liquid',
  'evaporative',
]);
const MAX_BODY_BYTES = 64 * 1024;
const UPSTREAM_TIMEOUT_MS = 55_000;

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readRequestBody(req: VercelNodeRequest): Promise<unknown> {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      return JSON.parse(req.body);
    }
    return req.body;
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new Error('Request payload exceeds maximum allowed size.');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  if (!raw) {
    throw new Error('Request body is required.');
  }
  return JSON.parse(raw);
}

function isFiniteNonNegative(value: unknown, max = Infinity): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max;
}

function parsePayload(raw: unknown): InvestigatePayload | string {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return 'Request body must be a JSON object.';
  }

  const body = raw as Record<string, unknown>;
  if (typeof body.siteId !== 'string' || body.siteId.trim().length === 0) {
    return 'siteId must be a non-empty string.';
  }

  const sanitized: InvestigatePayload = {
    siteId: body.siteId.trim(),
  };

  if (body.requiredMw !== undefined) {
    if (
      typeof body.requiredMw !== 'number' ||
      !Number.isFinite(body.requiredMw) ||
      body.requiredMw <= 0 ||
      body.requiredMw > 10_000
    ) {
      return 'requiredMw must be a positive finite number.';
    }
    sanitized.requiredMw = body.requiredMw;
  }

  if (body.coolingStrategy !== undefined) {
    if (
      typeof body.coolingStrategy !== 'string' ||
      !VALID_COOLING_STRATEGIES.has(body.coolingStrategy)
    ) {
      return 'coolingStrategy must be one of air_economizer, closed_loop_liquid, or evaporative.';
    }
    sanitized.coolingStrategy = body.coolingStrategy as InvestigatePayload['coolingStrategy'];
  }

  if (body.strictFloodExclusion !== undefined) {
    if (typeof body.strictFloodExclusion !== 'boolean') {
      return 'strictFloodExclusion must be a boolean.';
    }
    sanitized.strictFloodExclusion = body.strictFloodExclusion;
  }

  if (body.weights !== undefined) {
    if (!body.weights || typeof body.weights !== 'object' || Array.isArray(body.weights)) {
      return 'weights must be an object with environmental, legal, geographical, and community scores.';
    }
    const w = body.weights as Record<string, unknown>;
    if (
      !isFiniteNonNegative(w.environmental, 100) ||
      !isFiniteNonNegative(w.legal, 100) ||
      !isFiniteNonNegative(w.geographical, 100) ||
      !isFiniteNonNegative(w.community, 100)
    ) {
      return 'weights values must be finite numbers between 0 and 100.';
    }
    sanitized.weights = {
      environmental: w.environmental,
      legal: w.legal,
      geographical: w.geographical,
      community: w.community,
    };
  }

  return sanitized;
}

function resolveBackendTarget(rawBackendUrl: string | undefined): string | null {
  const trimmed = rawBackendUrl?.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return `${trimmed.replace(/\/+$/, '')}/api/v1/investigate`;
  } catch {
    return null;
  }
}

export default async function handler(
  req: VercelNodeRequest,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    sendJson(res, 405, {
      error: {
        code: 'method_not_allowed',
        message: 'Method not allowed. Use POST.',
      },
    });
    return;
  }

  const targetUrl = resolveBackendTarget(process.env.ADK_BACKEND_URL);
  if (!targetUrl) {
    sendJson(res, 503, {
      error: {
        code: 'adk_not_configured',
        message:
          'ADK multi-agent backend is not configured. Set ADK_BACKEND_URL on the server to enable AI investigation.',
      },
    });
    return;
  }

  let parsedBody: unknown;
  try {
    parsedBody = await readRequestBody(req);
  } catch (err) {
    sendJson(res, 400, {
      error: {
        code: 'invalid_json',
        message: err instanceof Error ? err.message : 'Invalid JSON request body.',
      },
    });
    return;
  }

  const validated = parsePayload(parsedBody);
  if (typeof validated === 'string') {
    sendJson(res, 400, {
      error: {
        code: 'invalid_request',
        message: validated,
      },
    });
    return;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const apiKey = process.env.ADK_API_KEY?.trim();
  if (apiKey) {
    headers['X-API-Key'] = apiKey;
  }

  try {
    const upstreamResponse = await fetch(targetUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(validated),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    const contentType = upstreamResponse.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      const upstreamJson: unknown = await upstreamResponse.json();
      sendJson(res, upstreamResponse.status, upstreamJson);
      return;
    }

    const fallbackText = (await upstreamResponse.text()).slice(0, 300);
    sendJson(res, upstreamResponse.status, {
      error: {
        code: 'adk_upstream_error',
        message: fallbackText || `ADK backend returned HTTP ${upstreamResponse.status}.`,
      },
    });
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    sendJson(res, isTimeout ? 504 : 502, {
      error: {
        code: isTimeout ? 'adk_timeout' : 'adk_unreachable',
        message: isTimeout
          ? 'ADK multi-agent investigation timed out before completing.'
          : 'Unable to reach ADK multi-agent backend.',
      },
    });
  }
}
