'use client';

import Link from 'next/link';
import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/auth';
import { useUIStore } from '@/store/ui';
import { API_ORIGIN } from '@/lib/api';
import { useAppName } from '@/hooks/useAppName';
import { AppLogo } from '@/components/shared/AppLogo';
import { useUnreadChatCount } from '@/hooks/useUnreadChatCount';
import { useChatEnabled } from '@/hooks/useAppName';
import { cn, formatRupiah } from '@/lib/utils';
import { Wifi, LayoutDashboard, Ticket, Network, Wallet, Receipt, Users, Settings, LogOut, ChevronLeft, ChevronRight, ChevronDown, Megaphone, UserCircle, Info, MessagesSquare, BarChart3, TicketCheck, ReceiptText, ScrollText, Sparkles, ShieldAlert, Trophy, TrendingDown } from 'lucide-react';
import { Button } from '@/components/ui/button';

const adminNav = [
  { label: 'Dashboard', href: '/admin', icon: LayoutDashboard },
  { label: 'Chat', href: '/admin/chat', icon: MessagesSquare, badge: 'chat' },
  { label: 'AI Assistant', href: '/admin/ai', icon: Sparkles },
  { label: 'Voucher', href: '/admin/vouchers', icon: Ticket },
  { label: 'PPPoE', href: '/admin/pppoe', icon: Network },
  { label: 'Transaksi', href: '/admin/transactions', icon: Receipt },
  { label: 'Laporan', href: '/admin/reports', icon: BarChart3 },
  { label: 'Leaderboard', href: '/admin/leaderboard', icon: Trophy },
  { label: 'Konfirmasi Tunai', href: '/admin/cash', icon: Wallet },
  { label: 'Users', href: '/admin/users', icon: Users },
  { label: 'Audit Log', href: '/admin/audit', icon: ScrollText },
  { label: 'Anomali', href: '/admin/anomalies', icon: ShieldAlert },
  { label: 'Prediksi Churn', href: '/admin/churn', icon: TrendingDown },
  { label: 'Info', href: '/admin/infos', icon: Megaphone },
  { label: 'Setting', href: '/admin/settings', icon: Settings },
  { label: 'Profil', href: '/admin/profile', icon: UserCircle },
  { label: 'Tentang', href: '/admin/about', icon: Info },
];
const resellerNav = [
  { label: 'Dashboard', href: '/reseller', icon: LayoutDashboard },
  { label: 'Chat', href: '/reseller/chat', icon: MessagesSquare, badge: 'chat' },
  { label: 'Beli Voucher', href: '/reseller/vouchers', icon: Ticket },
  { label: 'Voucher Saya', href: '/reseller/my-vouchers', icon: TicketCheck },
  { label: 'Top Up', href: '/reseller/topup', icon: Wallet },
  { label: 'Riwayat', href: '/reseller/transactions', icon: Receipt },
  { label: 'Tagihan', href: '/reseller/tagihan', icon: ReceiptText },
  { label: 'Profil', href: '/reseller/profile', icon: UserCircle },
  { label: 'Tentang', href: '/reseller/about', icon: Info },
];
const customerNav = [
  { label: 'Dashboard', href: '/customer', icon: LayoutDashboard },
  { label: 'Chat', href: '/customer/chat', icon: MessagesSquare, badge: 'chat' },
  { label: 'Beli Voucher', href: '/customer/vouchers', icon: Ticket },
  { label: 'Voucher Saya', href: '/customer/my-vouchers', icon: TicketCheck },
  { label: 'PPPoE', href: '/customer/pppoe', icon: Network },
  { label: 'Riwayat', href: '/customer/transactions', icon: Receipt },
  { label: 'Tagihan', href: '/customer/tagihan', icon: ReceiptText },
  { label: 'Profil', href: '/customer/profile', icon: UserCircle },
  { label: 'Tentang', href: '/customer/about', icon: Info },
];

interface NavGroup {
  label: string;
  items: any[];
}

const adminGroups: NavGroup[] = [
  { label: 'Utama', items: adminNav.slice(0, 2) },
  { label: 'Penjualan', items: [...adminNav.slice(2, 4), adminNav[6]] }, // Voucher, PPPoE, Konfirmasi Tunai
  { label: 'Laporan & Data', items: [adminNav[4], adminNav[5], adminNav[7]] }, // Transaksi, Laporan, Users
  { label: 'Sistem', items: adminNav.slice(8) }, // Info, Setting, Profil, Tentang
];
const resellerGroups: NavGroup[] = [
  { label: 'Utama', items: resellerNav.slice(0, 2) },
  { label: 'Transaksi', items: resellerNav.slice(2, 6) },
  { label: 'Sistem', items: resellerNav.slice(6) },
];
const customerGroups: NavGroup[] = [
  { label: 'Utama', items: customerNav.slice(0, 2) },
  { label: 'Transaksi', items: customerNav.slice(2, 6) },
  { label: 'Sistem', items: customerNav.slice(6) },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const { isSidebarOpen, toggleSidebar } = useUIStore();
  const appName = useAppName();
  const unreadChat = useUnreadChatCount();
  const chatEnabled = useChatEnabled();
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  if (!user) return null;

  const groups = user.role === 'ADMIN' ? adminGroups : user.role === 'RESELLER' ? resellerGroups : customerGroups;
  const basePath = user.role === 'ADMIN' ? '/admin' : user.role === 'RESELLER' ? '/reseller' : '/customer';

  // Grup yang menampung halaman aktif selalu terbuka
  const groupHasActive = (g: NavGroup) =>
    g.items.some((i: any) => pathname === i.href || (i.href !== basePath && pathname.startsWith(i.href)));
  const visibleGroups = groups
    .map((g) => ({ ...g, items: chatEnabled ? g.items : g.items.filter((i: any) => i.badge !== 'chat') }))
    .filter((g) => g.items.length > 0);

  return (
    <aside className={cn(
      "hidden md:flex flex-col h-screen sticky top-0 border-r bg-card transition-all duration-300 z-20",
      isSidebarOpen ? "w-64" : "w-[80px]"
    )}>
      {/* Logo & Toggle */}
      <div className="h-16 flex items-center justify-between px-4 border-b">
        <Link href={basePath} className={cn("flex items-center gap-3 overflow-hidden", !isSidebarOpen && "hidden")}>
          <AppLogo className="w-8 h-8 rounded-lg shrink-0" />
          <span className="font-bold text-lg whitespace-nowrap">{appName}</span>
        </Link>
        <Button variant="ghost" size="icon" onClick={toggleSidebar} className={cn(!isSidebarOpen && "mx-auto")}>
          {isSidebarOpen ? <ChevronLeft className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
        </Button>
      </div>

      {/* User Info Mini */}
      <div className={cn("p-4 border-b flex items-center gap-3", !isSidebarOpen && "justify-center")}>
        {user.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={user.avatarUrl.startsWith('http') ? user.avatarUrl : `${API_ORIGIN}${user.avatarUrl}`}
            alt="Foto profil"
            className="w-9 h-9 rounded-full object-cover shrink-0"
          />
        ) : (
          <div className="w-9 h-9 bg-muted rounded-full flex items-center justify-center shrink-0">
            <span className="text-sm font-bold">{user.username.charAt(0).toUpperCase()}</span>
          </div>
        )}
        {isSidebarOpen && (
          <div className="overflow-hidden">
            <div className="text-sm font-semibold truncate">{user.fullName || user.username}</div>
            <div className="text-xs text-muted-foreground capitalize">{user.role.toLowerCase()}</div>
          </div>
        )}
      </div>

      {/* Navigation — dikelompokkan, tiap grup bisa di-collapse */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {visibleGroups.map((g) => {
          const containsActive = groupHasActive(g);
          const isOpen = !!openGroups[g.label] || containsActive;
          // Mode ikon (sidebar ramping): tampilkan semua item tanpa header grup
          if (!isSidebarOpen) {
            return (
              <div key={g.label} className="space-y-1">
                {g.items.map((item: any) => {
                  const isActive = pathname === item.href || (item.href !== basePath && pathname.startsWith(item.href));
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={item.label}
                      className={cn(
                        'flex items-center justify-center py-3 rounded-lg text-sm font-medium transition-colors',
                        isActive ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      )}
                    >
                      <item.icon className="w-5 h-5 relative" />
                      {(item as any).badge === 'chat' && unreadChat > 0 && (
                        <span className="absolute top-2 right-4 bg-red-500 text-white text-[10px] font-bold rounded-full min-w-5 h-5 px-1.5 flex items-center justify-center">
                          {unreadChat > 9 ? '9+' : unreadChat}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            );
          }
          return (
            <div key={g.label} className="space-y-1">
              <button
                onClick={() =>
                  setOpenGroups((c) => ({ ...c, [g.label]: !isOpen }))
                }
                className="w-full flex items-center justify-between px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70 hover:text-foreground transition-colors"
              >
                <span>{g.label}</span>
                <ChevronDown
                  className={cn(
                    'w-3.5 h-3.5 transition-transform',
                    !isOpen && '-rotate-90'
                  )}
                />
              </button>
              {isOpen &&
                g.items.map((item: any) => {
                  const isActive = pathname === item.href || (item.href !== basePath && pathname.startsWith(item.href));
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        'flex items-center px-3 py-2.5 rounded-lg text-sm font-medium transition-colors',
                        isActive ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      )}
                    >
                      <item.icon className="w-5 h-5 mr-3" />
                      <span>{item.label}</span>
                      {(item as any).badge === 'chat' && unreadChat > 0 && (
                        <span className="ml-auto bg-red-500 text-white text-[10px] font-bold rounded-full min-w-5 h-5 px-1.5 flex items-center justify-center">
                          {unreadChat > 9 ? '9+' : unreadChat}
                        </span>
                      )}
                    </Link>
                  );
                })}
            </div>
          );
        })}
      </nav>

      {/* Logout */}
      <div className="p-3 border-t">
        <Button
          variant="ghost"
          className={cn("w-full text-red-500 hover:text-red-600 hover:bg-red-500/10", isSidebarOpen ? "justify-start" : "justify-center")}
          onClick={async () => { await logout(); router.push('/login'); }}
          title={!isSidebarOpen ? 'Keluar' : undefined}
        >
          <LogOut className={cn("w-5 h-5", isSidebarOpen && "mr-3")} />
          {isSidebarOpen && <span>Keluar</span>}
        </Button>
      </div>
    </aside>
  );
}