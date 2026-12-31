import { AuthBrandPanel, AuthMobileBrand } from '@/components/auth/AuthBrandPanel';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      {/* Panel brand (desktop) */}
      <AuthBrandPanel />

      {/* Panel form */}
      <main className="relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-slate-50 via-blue-50/40 to-indigo-50/50 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950/60 p-4 py-8 sm:p-8">
        {/* Dekorasi latar (halus, tidak mengganggu keterbacaan) */}
        <div
          aria-hidden
          className="lg:hidden pointer-events-none absolute -top-24 -right-16 w-64 h-64 rounded-full bg-blue-400/15 blur-3xl"
        />
        <div
          aria-hidden
          className="lg:hidden pointer-events-none absolute -bottom-28 -left-20 w-72 h-72 rounded-full bg-indigo-400/15 blur-3xl"
        />

        <AuthMobileBrand />

        <div className="relative w-full max-w-md mt-7 sm:mt-8 lg:mt-0">{children}</div>
      </main>
    </div>
  );
}
