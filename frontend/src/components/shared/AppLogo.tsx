'use client';

import type { ReactNode } from 'react';
import { Wifi } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAppLogo } from '@/hooks/useAppName';

/**
 * Logo bisnis dari pengaturan admin. Kalau belum di-upload, dipakai
 * fallback (default: ubin gradient dengan ikon wifi).
 */
export function AppLogo({
  className,
  imgClassName,
  fallback,
}: {
  className?: string;
  imgClassName?: string;
  fallback?: ReactNode;
}) {
  const logo = useAppLogo();

  if (logo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logo}
        alt="Logo bisnis"
        className={cn('object-contain', className, imgClassName)}
      />
    );
  }

  if (fallback) return <>{fallback}</>;

  return (
    <div
      className={cn(
        'bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-600/25',
        className
      )}
    >
      <Wifi className="w-1/2 h-1/2 text-white" />
    </div>
  );
}
