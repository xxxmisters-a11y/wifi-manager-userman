import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // Cookie `refreshToken` diset oleh backend (HttpOnly, domain backend)
  // Kita tidak bisa membaca HttpOnly cookie dari domain berbeda, jadi tidak bisa cek langsung.
  // Middleware ini hanya mencegah akses halaman auth (login/register) jika user sudah login.

  // Pendekatan sederhana: tidak intercept karena auth state di client (Zustand).
  // Pengamanan route dilakukan di client via hook useProtectedRoute.
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
};