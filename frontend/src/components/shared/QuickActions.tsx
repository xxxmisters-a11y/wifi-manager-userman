'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth';
import { useChatEnabled } from '@/hooks/useAppName';
import { api } from '@/lib/api';
import { Card, CardContent } from '@/components/ui/card';
import {
  Ticket, PlusCircle, Wallet, Users,
  Receipt, Network, ShieldCheck, ArrowRight,
  Megaphone, Settings, UserCircle, Info as InfoIcon, MessagesSquare, TicketCheck
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { LucideIcon } from 'lucide-react';

interface QuickActionItem {
  label: string;
  href: string;
  icon: LucideIcon;
  gradient: string;
  shadow: string;
  badge?: string;
}

export function QuickActions() {
  const { user } = useAuthStore();
  const chatEnabled = useChatEnabled();

  // Jumlah konfirmasi tunai tertunda (dipakai badge admin) — cache bersama dashboard
  const { data: stats } = useQuery({
    queryKey: ['admin-stats'],
    queryFn: async () => {
      const res = await api.get('/admin/stats/dashboard');
      return res.data.data as { pendingCash: number };
    },
    enabled: user?.role === 'ADMIN',
    refetchInterval: 60_000,
  });

  if (!user) return null;

  const actions: Record<string, QuickActionItem[]> = {
    ADMIN: [
      {
        label: 'Generate Voucher',
        href: '/admin/vouchers',
        icon: PlusCircle,
        gradient: 'from-blue-500 to-cyan-500',
        shadow: 'shadow-blue-500/25',
      },
      {
        label: 'Live Chat',
        href: '/admin/chat',
        icon: MessagesSquare,
        gradient: 'from-cyan-500 to-sky-500',
        shadow: 'shadow-cyan-500/25'
      },
      {
        label: 'Konfirmasi Tunai',
        href: '/admin/cash',
        icon: Wallet,
        gradient: 'from-orange-500 to-amber-500',
        shadow: 'shadow-orange-500/25',
        ...(stats && stats.pendingCash > 0 ? { badge: `${stats.pendingCash} Tertunda` } : {}),
      },
      {
        label: 'Buat PPPoE',
        href: '/admin/pppoe',
        icon: Network,
        gradient: 'from-green-500 to-emerald-500',
        shadow: 'shadow-green-500/25'
      },
      {
        label: 'Kelola Users',
        href: '/admin/users',
        icon: Users,
        gradient: 'from-purple-500 to-violet-500',
        shadow: 'shadow-purple-500/25'
      },
      {
        label: 'Info & Pengumuman',
        href: '/admin/infos',
        icon: Megaphone,
        gradient: 'from-rose-500 to-pink-500',
        shadow: 'shadow-rose-500/25'
      },
      {
        label: 'Pengaturan',
        href: '/admin/settings',
        icon: Settings,
        gradient: 'from-slate-500 to-slate-600',
        shadow: 'shadow-slate-500/25'
      },
    ],
    RESELLER: [
      {
        label: 'Beli Voucher',
        href: '/reseller/vouchers',
        icon: Ticket,
        gradient: 'from-blue-500 to-cyan-500',
        shadow: 'shadow-blue-500/25'
      },
      {
        label: 'Voucher Saya',
        href: '/reseller/my-vouchers',
        icon: TicketCheck,
        gradient: 'from-teal-500 to-emerald-500',
        shadow: 'shadow-teal-500/25'
      },
      {
        label: 'Live Chat',
        href: '/reseller/chat',
        icon: MessagesSquare,
        gradient: 'from-cyan-500 to-sky-500',
        shadow: 'shadow-cyan-500/25'
      },
      {
        label: 'Top Up Saldo',
        href: '/reseller/topup',
        icon: Wallet,
        gradient: 'from-green-500 to-emerald-500',
        shadow: 'shadow-green-500/25'
      },
      {
        label: 'Riwayat Transaksi',
        href: '/reseller/transactions',
        icon: Receipt,
        gradient: 'from-purple-500 to-violet-500',
        shadow: 'shadow-purple-500/25'
      },
      {
        label: 'Profil Saya',
        href: '/reseller/profile',
        icon: UserCircle,
        gradient: 'from-orange-500 to-amber-500',
        shadow: 'shadow-orange-500/25'
      },
      {
        label: 'Tentang',
        href: '/reseller/about',
        icon: InfoIcon,
        gradient: 'from-slate-500 to-slate-600',
        shadow: 'shadow-slate-500/25'
      },
    ],
    CUSTOMER: [
      {
        label: 'Beli Voucher',
        href: '/customer/vouchers',
        icon: Ticket,
        gradient: 'from-blue-500 to-cyan-500',
        shadow: 'shadow-blue-500/25'
      },
      {
        label: 'Voucher Saya',
        href: '/customer/my-vouchers',
        icon: TicketCheck,
        gradient: 'from-teal-500 to-emerald-500',
        shadow: 'shadow-teal-500/25'
      },
      {
        label: 'Live Chat',
        href: '/customer/chat',
        icon: MessagesSquare,
        gradient: 'from-cyan-500 to-sky-500',
        shadow: 'shadow-cyan-500/25'
      },
      {
        label: 'Cek PPPoE',
        href: '/customer/pppoe',
        icon: Network,
        gradient: 'from-orange-500 to-amber-500',
        shadow: 'shadow-orange-500/25'
      },
      {
        label: 'Riwayat Transaksi',
        href: '/customer/transactions',
        icon: Receipt,
        gradient: 'from-purple-500 to-violet-500',
        shadow: 'shadow-purple-500/25'
      },
      {
        label: 'Profil Saya',
        href: '/customer/profile',
        icon: UserCircle,
        gradient: 'from-green-500 to-emerald-500',
        shadow: 'shadow-green-500/25'
      },
      {
        label: 'Tentang',
        href: '/customer/about',
        icon: InfoIcon,
        gradient: 'from-slate-500 to-slate-600',
        shadow: 'shadow-slate-500/25'
      },
    ],
  };

  const currentActions = actions[user.role] || [];
  // Tile chat hilang saat fitur dimatikan admin
  const visibleActions = chatEnabled ? currentActions : currentActions.filter((a) => a.label !== 'Live Chat');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xl font-bold flex items-center gap-2">
          <div className="p-2 rounded-lg bg-primary/10">
            <ShieldCheck className="w-5 h-5 text-primary" />
          </div>
          Akses Cepat
        </h3>
        <Badge variant="outline" className="text-xs">
          {user.role === 'ADMIN' ? 'Admin Panel' : user.role === 'RESELLER' ? 'Reseller' : 'Customer'}
        </Badge>
      </div>

      <div className="grid grid-cols-4 gap-2.5 md:gap-4 md:grid-cols-3 lg:grid-cols-6">
        {visibleActions.map((action, idx) => (
          <Link key={idx} href={action.href} className="group">
            <Card className="relative overflow-hidden border-0 shadow-md hover:shadow-xl transition-all duration-300 hover:-translate-y-1 h-full">
              {/* Gradient Background Overlay */}
              <div className={`absolute inset-0 bg-gradient-to-br ${action.gradient} opacity-0 group-hover:opacity-5 transition-opacity duration-300`} />

              <CardContent className="p-2 sm:p-5 flex flex-col items-center justify-center text-center gap-2 sm:gap-3 h-full relative">
                {/* Icon Container with Gradient */}
                <div className={`relative`}>
                  <div className={`w-10 h-10 sm:w-14 sm:h-14 rounded-xl sm:rounded-2xl bg-gradient-to-br ${action.gradient} ${action.shadow} shadow-lg flex items-center justify-center group-hover:scale-110 transition-transform duration-300`}>
                    <action.icon className="w-5 h-5 sm:w-7 sm:h-7 text-white" />
                  </div>

                  {/* Decorative ring */}
                  <div className={`absolute -inset-1 rounded-2xl bg-gradient-to-br ${action.gradient} opacity-20 blur-sm group-hover:opacity-30 transition-opacity`} />
                </div>

                {/* Label */}
                <div className="space-y-1">
                  <span className="text-[10px] sm:text-sm font-semibold text-foreground group-hover:text-primary transition-colors block leading-tight">
                    {action.label}
                  </span>

                  {/* Optional Badge */}
                  {action.badge && (
                    <Badge variant="secondary" className="text-xs mt-1">
                      {action.badge}
                    </Badge>
                  )}
                </div>

                {/* Arrow indicator on hover */}
                <ArrowRight className="w-4 h-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-all duration-300 transform translate-x-0 group-hover:translate-x-1" />
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
