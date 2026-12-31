import 'express';

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        role: 'ADMIN' | 'RESELLER' | 'CUSTOMER';
      };
    }
  }
}
export {};
