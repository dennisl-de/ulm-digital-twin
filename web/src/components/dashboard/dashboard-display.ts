import type { ParkingFacility, TransitDeparture } from '@/lib/types';
import { Car, Layers, Leaf, Waves } from 'lucide-react';

export type MobilitySubTab = 'pulse' | 'parking' | 'swu' | 'roads';
export type SortMode = 'recommended' | 'vacant' | 'nearest' | 'fastest';
export type RoadFilter = 'all' | 'closures' | 'autobahn';

export const domainNavItems = [
  { id: 'mobility', label: 'Mobilität', icon: Car },
  { id: 'water', label: 'Donau', icon: Waves },
  { id: 'climate', label: 'Klima', icon: Leaf },
  { id: 'mining', label: 'Mining', icon: Layers },
] as const;

export function statusPill(f: ParkingFacility, dark: boolean) {
  switch (f.status) {
    case 'open':
      return {
        label: `${f.vacant} frei`,
        cls: dark
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
          : 'bg-[#e5f6ed] text-[#146c43] border-[#c8ebd8]',
        bar: 'bg-[#169c6b]',
      };
    case 'low':
      return {
        label: `${f.vacant} frei`,
        cls: dark
          ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
          : 'bg-[#fef3c7] text-[#92580c] border-[#fde68a]',
        bar: 'bg-[#f09427]',
      };
    case 'critical':
      return {
        label: `${f.vacant} frei`,
        cls: dark
          ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
          : 'bg-[#fee2e2] text-[#991b1b] border-[#fecaca]',
        bar: 'bg-[#dc3e3e]',
      };
    case 'static_only':
      return {
        label: `${f.total} Pl.`,
        cls: dark
          ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35'
          : 'bg-indigo-50 text-indigo-700 border-indigo-200',
        bar: 'bg-indigo-400',
      };
    default:
      return {
        label: '0 / Zu',
        cls: dark
          ? 'bg-slate-800 text-slate-400 border-slate-700'
          : 'bg-[#f1f5f6] text-[#64737b] border-[#e2e8ea]',
        bar: 'bg-slate-400',
      };
  }
}

export function formatCountdown(sec: number): string {
  if (sec < 60) return 'Sofort';
  return `in ${Math.round(sec / 60)} Min`;
}

export function formatDateShort(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    timeZone: 'Europe/Berlin',
  });
}

export function formatDelayBadge(
  dep: TransitDeparture,
  dark: boolean
): { text: string; cls: string } {
  if (dep.deviationSec <= 60) {
    return {
      text: 'Pünktlich',
      cls: dark
        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
        : 'bg-[#e5f6ed] text-[#146c43] border-[#c8ebd8]',
    };
  }
  const mins = Math.max(1, Math.round(dep.deviationSec / 60));
  if (dep.deviationSec <= 180) {
    return {
      text: `+${mins} Min`,
      cls: dark
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
        : 'bg-[#fef3c7] text-[#92580c] border-[#fde68a]',
    };
  }
  return {
    text: `+${mins} Min`,
    cls: dark
      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
      : 'bg-[#fee2e2] text-[#991b1b] border-[#fecaca]',
  };
}
