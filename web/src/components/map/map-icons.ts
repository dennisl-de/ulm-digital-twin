import type { ParkingFacility } from '@/lib/types';

export function parkingColors(status: ParkingFacility['status']): {
  bg: string;
  border: string;
  dashed?: boolean;
} {
  switch (status) {
    case 'open':
      return { bg: '#1d6fd6', border: '#ffffff' };
    case 'low':
      return { bg: '#d97706', border: '#ffffff' };
    case 'critical':
      return { bg: '#dc2626', border: '#ffffff' };
    case 'static_only':
      return { bg: '#4f46e5', border: '#e0e7ff', dashed: true };
    default:
      return { bg: '#64748b', border: '#ffffff' };
  }
}

const iconPaths = {
  parking: '<path d="M7 20V4h6a4 4 0 0 1 0 8H7"/>',
  swu: '<rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 10h16M7 18v3m10-3v3M8 14h.01M16 14h.01"/>',
  roadwork: '<path d="M3 9h18v6H3zM6 15v5m12-5v5M7 15l4-6m3 6 4-6"/>',
  parkAndRide: '<path d="M4 19V5h5a3 3 0 0 1 0 6H4m10 4h7m-3-3 3 3-3 3"/>',
  warning: '<path d="M12 3 2 21h20L12 3zm0 6v5m0 3h.01"/>',
  sharing: '<path d="M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4"/>',
  bike: '<circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="m5 17 4-7 4 7 4-7-2-4h3M7 10h4"/>',
  event: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h8"/>',
  gauge: '<path d="M12 3c3 5 7 8 7 12a7 7 0 0 1-14 0c0-4 4-7 7-12z"/>',
  solar: '<path d="m5 7-3 12h20L19 7H5zm-1 6h16M9 7l-1 12m7-12 1 12M12 19v3"/>',
} as const;

export function mapIconSvg(icon: keyof typeof iconPaths): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[icon]}</svg>`;
}
