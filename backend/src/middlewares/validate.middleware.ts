import { Request, Response, NextFunction } from 'express';
import { ZodSchema } from 'zod';

type Part = 'body' | 'query' | 'params';

export function validate(schema: ZodSchema, part: Part = 'body') {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[part]);
    if (!result.success) return next(result.error);
    (req as any)[part] = result.data;
    next();
  };
}
