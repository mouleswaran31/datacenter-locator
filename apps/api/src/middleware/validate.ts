import type { NextFunction, Request, Response } from 'express';
import type { z } from 'zod';
import type { ApiErrorEnvelope } from '@datacenter/shared';

function sendValidationError(
  res: Response,
  issues: Array<{ path: PropertyKey[]; message: string; code: string }>,
): void {
  const payload: ApiErrorEnvelope = {
    error: {
      code: 'validation_error',
      message: 'Request validation failed',
      details: issues.map((issue) => ({
        field: issue.path.map(String).join('.') || 'body',
        message: issue.message,
        code: issue.code,
      })),
    },
  };
  res.status(422).json(payload);
}

export function validateBody<T extends z.ZodType>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      sendValidationError(res, parsed.error.issues);
      return;
    }
    res.locals.validatedBody = parsed.data;
    next();
  };
}

export function validateQuery<T extends z.ZodType>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.query);
    if (!parsed.success) {
      sendValidationError(res, parsed.error.issues);
      return;
    }
    res.locals.validatedQuery = parsed.data;
    next();
  };
}
