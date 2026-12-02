import type { NextFunction, Request, Response } from 'express';
import type { ApiErrorEnvelope } from '@datacenter/shared';

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function notFoundHandler(_req: Request, res: Response): void {
  const payload: ApiErrorEnvelope = {
    error: {
      code: 'not_found',
      message: 'Requested endpoint or resource was not found',
    },
  };
  res.status(404).json(payload);
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof HttpError) {
    const payload: ApiErrorEnvelope = {
      error: {
        code: err.code,
        message: err.message,
      },
    };
    res.status(err.statusCode).json(payload);
    return;
  }

  if (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    (err as { type?: string }).type === 'entity.parse.failed'
  ) {
    const payload: ApiErrorEnvelope = {
      error: {
        code: 'invalid_json',
        message: 'Malformed JSON request body',
      },
    };
    res.status(400).json(payload);
    return;
  }

  console.error('Unhandled API error:', err instanceof Error ? err.message : 'Unknown error');
  const payload: ApiErrorEnvelope = {
    error: {
      code: 'internal_error',
      message: 'An unexpected server error occurred',
    },
  };
  res.status(500).json(payload);
}
