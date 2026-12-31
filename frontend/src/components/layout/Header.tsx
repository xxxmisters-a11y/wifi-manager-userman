'use client';

import { useAuthStore } from '@/store/auth';
import { Button } from '@/components/ui/button';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { ThemeToggle } from '@/components/shared/ThemeToggle';
import { useUnreadNotifications, useNotificationPush } from '@/hooks/useNotifications';
import { cn } from '@/lib/utils';

interface HeaderProps {
  title: string;
  description?: string;
  /** Aksi tampil di baris terpisah pada mobile dan di kanan judul pada desktop. */
  action?: React.ReactNode;
}

export function Header({ title, description, action }: HeaderProps) {
  const { user } = useAuthStore();
  const unreadNotif = useUnreadNotifications();
  useNotificationPush();

  const notificationsPath =
    user?.role === 'ADMIN' ? '/admin/notifications' :
    user?.role === 'RESELLER' ? '/reseller/notifications' : '/customer/notifications';

  return (
    <header className={cn(
      'sticky top-0 z-30 grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-3 border-b bg-card px-4 py-3 shadow-sm md:px-6 lg:gap-x-2 lg:gap-y-0 lg:py-0',
      action && 'lg:grid-cols-[minmax(0,1fr)_auto_auto]'
    )}>
      <div className="min-w-0">
        <h1 className="text-lg md:text-xl font-semibold break-words">{title}</h1>
        {description && (
          <p className="text-xs md:text-sm text-muted-foreground break-words">{description}</p>
        )}
      </div>

      {action && (
        <div className="col-span-2 row-start-2 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1">
          {action}
        </div>
      )}

      <div className={cn(
        'col-start-2 row-start-1 flex shrink-0 items-center gap-1 md:gap-2',
        action && 'lg:col-start-3'
      )}>
        <ThemeToggle />
        <Link
          href={notificationsPath}
          onClick={() => {
            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
              Notification.requestPermission();
            }
          }}
        >
          <Button variant="ghost" size="icon" className="relative">
            <Bell className="w-5 h-5" />
            {unreadNotif > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-5 h-5 px-1 bg-red-500 text-white text-[10px] font-bold rounded-full border-2 border-card flex items-center justify-center">
                {unreadNotif > 9 ? '9+' : unreadNotif}
              </span>
            )}
          </Button>
        </Link>
      </div>
    </header>
  );
}
