'use client';

import { ContentSkeleton } from '@/components/shared/LoadingSkeletons';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, Wifi, Phone, Info, Activity, Database, CreditCard, Router, MessageCircle, Globe, Sparkles, MessageSquare } from 'lucide-react';
import { AppLogo } from '@/components/shared/AppLogo';
import type { AboutSettings } from '@/types';

interface AppStatus {
  appName: string;
  version: string;
  nodeVersion: string;
  uptimeSeconds: number;
  serverTime: string;
  features: { chat: boolean; portal: boolean; ai: boolean; whatsapp: boolean };
  services: { database: string; gopay: string; mikrotik: string };
}

function uptimeLabel(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d} hari ${h} jam`;
  if (h > 0) return `${h} jam ${m} menit`;
  return `${m} menit`;
}

function Dot({ ok, warn }: { ok: boolean; warn?: boolean }) {
  const color = ok ? 'bg-green-500' : warn ? 'bg-amber-500' : 'bg-red-500';
  return <span className={`inline-block w-2 h-2 rounded-full ${color} mr-1.5 shrink-0`} />;
}

/** Konten halaman Tentang — teksnya diatur admin lewat Pengaturan */
export function AboutContent() {
  const { data, isLoading } = useQuery({
    queryKey: ['about'],
    queryFn: async () => {
      const res = await api.get('/settings/about');
      return res.data.data as AboutSettings;
    },
    staleTime: 120_000,
  });

  const { data: status } = useQuery({
    queryKey: ['app-status'],
    queryFn: async () => {
      const res = await api.get('/settings/app-status');
      return res.data.data as AppStatus;
    },
    staleTime: 60_000,
  });

  if (isLoading) {
    return (
      <ContentSkeleton lines={5} />
    );
  }

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <Card className="relative overflow-hidden border-0 shadow-lg">
        <div className="absolute inset-0 bg-gradient-to-r from-blue-600 to-indigo-600" />
        <div className="absolute -right-10 -top-10 w-48 h-48 rounded-full bg-white/10 blur-2xl" />
        <CardContent className="p-8 relative z-10 text-white">
          <AppLogo
            className="w-14 h-14 rounded-2xl mb-4"
            fallback={
              <div className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center mb-4">
                <Wifi className="w-7 h-7" />
              </div>
            }
          />
          <h1 className="text-3xl font-bold">Tentang {data?.appName}</h1>
          <p className="text-white/85 mt-2 text-sm">
            Sistem manajemen voucher hotspot dan langganan PPPoE.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <Info className="w-5 h-5 text-blue-600" /> Informasi
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">
            {data?.aboutContent}
          </p>
        </CardContent>
      </Card>

      {/* Status aplikasi */}
      {status && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2">
              <Activity className="w-5 h-5 text-blue-600" /> Status Aplikasi
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Versi Aplikasi</p>
                <p className="font-bold text-foreground mt-0.5">v{status.version}</p>
              </div>
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Runtime Server</p>
                <p className="font-bold text-foreground mt-0.5">Node {status.nodeVersion}</p>
              </div>
              <div className="rounded-lg border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Server Berjalan</p>
                <p className="font-bold text-foreground mt-0.5">{uptimeLabel(status.uptimeSeconds)}</p>
              </div>
            </div>

            {/* Layanan */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Layanan</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-sm">
                <div className="flex items-center rounded-lg border px-3 py-2">
                  <Database className="w-4 h-4 mr-2 text-muted-foreground" />
                  <Dot ok={status.services.database === 'connected'} />
                  Database {status.services.database === 'connected' ? 'Terhubung' : 'Terputus'}
                </div>
                <div className="flex items-center rounded-lg border px-3 py-2">
                  <Router className="w-4 h-4 mr-2 text-muted-foreground" />
                  <Dot ok={status.services.mikrotik === 'connected'} />
                  MikroTik {status.services.mikrotik === 'connected' ? 'Terhubung' : 'Terputus'}
                </div>
                <div className="flex items-center rounded-lg border px-3 py-2">
                  <CreditCard className="w-4 h-4 mr-2 text-muted-foreground" />
                  <Dot
                    ok={status.services.gopay === 'valid'}
                    warn={status.services.gopay === 'unknown'}
                  />
                  GoPay {status.services.gopay === 'valid' ? 'Siap' : status.services.gopay === 'invalid' ? 'Sesi Habis' : 'Tak Diketahui'}
                </div>
              </div>
            </div>

            {/* Fitur aktif */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Fitur</p>
              <div className="flex flex-wrap gap-2">
                <Badge variant={status.features.chat ? 'default' : 'outline'} className="gap-1.5">
                  <MessageCircle className="w-3 h-3" /> Live Chat {status.features.chat ? 'Aktif' : 'Nonaktif'}
                </Badge>
                <Badge variant={status.features.portal ? 'default' : 'outline'} className="gap-1.5">
                  <Globe className="w-3 h-3" /> Portal Publik {status.features.portal ? 'Aktif' : 'Nonaktif'}
                </Badge>
                <Badge variant={status.features.ai ? 'default' : 'outline'} className="gap-1.5">
                  <Sparkles className="w-3 h-3" /> AI {status.features.ai ? 'Aktif' : 'Nonaktif'}
                </Badge>
                <Badge variant={status.features.whatsapp ? 'default' : 'outline'} className="gap-1.5">
                  <MessageSquare className="w-3 h-3" /> WhatsApp {status.features.whatsapp ? 'Aktif' : 'Nonaktif'}
                </Badge>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {data?.businessPhone && (
        <Card>
          <CardContent className="p-5 flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-green-500/10 flex items-center justify-center">
              <Phone className="w-5 h-5 text-green-600" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Hubungi kami</p>
              <p className="font-semibold text-foreground">{data.businessPhone}</p>
            </div>
            <Badge variant="outline" className="ml-auto">Layanan Pelanggan</Badge>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
