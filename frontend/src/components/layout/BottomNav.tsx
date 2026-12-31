'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/auth';
import { cn } from '@/lib/utils';
import {
  LayoutDashboard, Ticket, Network, Receipt,
  Wallet, Megaphone, UserCircle,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

/** 5 menu utama per role untuk navigasi mobile */
function navForRole(role: string): NavItem[] {
  if (role === 'ADMIN') {
    return [
      { label: 'Home', href: '/admin', icon: LayoutDashboard },
      { label: 'Voucher', href: '/admin/vouchers', icon: Ticket },
      { label: 'Tunai', href: '/admin/cash', icon: Wallet },
      { label: 'Transaksi', href: '/admin/transactions', icon: Receipt },
      { label: 'Info', href: '/admin/infos', icon: Megaphone },
    ];
  }
  if (role === 'RESELLER') {
    return [
      { label: 'Home', href: '/reseller', icon: LayoutDashboard },
      { label: 'Voucher', href: '/reseller/vouchers', icon: Ticket },
      { label: 'Top Up', href: '/reseller/topup', icon: Wallet },
      { label: 'Riwayat', href: '/reseller/transactions', icon: Receipt },
      { label: 'Profil', href: '/reseller/profile', icon: UserCircle },
    ];
  }
  return [
    { label: 'Home', href: '/customer', icon: LayoutDashboard },
    { label: 'Voucher', href: '/customer/vouchers', icon: Ticket },
    { label: 'PPPoE', href: '/customer/pppoe', icon: Network },
    { label: 'Riwayat', href: '/customer/transactions', icon: Receipt },
    { label: 'Profil', href: '/customer/profile', icon: UserCircle },
  ];
}

export function BottomNav() {
  const pathname = usePathname();
  const { user } = useAuthStore();
  if (!user) return null;

  const navItems = navForRole(user.role);

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 border-t bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80 flex justify-around items-center h-16 z-50 pb-safe">
      {navItems.map((item) => {
        const isActive = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              'flex flex-col items-center justify-center w-full h-full space-y-1 transition-colors',
              isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <item.icon className={cn('w-5 h-5 transition-transform', isActive && 'scale-110')} />
            <span className={cn('text-[10px]', isActive && 'font-semibold')}>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
