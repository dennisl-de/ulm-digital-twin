import type { Metadata, Viewport } from 'next';
import { GoatCounterAnalytics } from '@/components/GoatCounterAnalytics';
import './globals.css';

export const metadata: Metadata = {
  title: 'ULM LIVE — Echtzeit-Daten für Ulm & Neu-Ulm',
  description:
    'Alle offenen Live-Daten für Ulm & Neu-Ulm auf einer schnellen 2D-Karte: Busse, Trams & Züge in Echtzeit, Parkhäuser, Tankstellen, Pegel, Luft, Strahlung, Energie & Langzeit-Archiv.',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, statusBarStyle: 'default', title: 'ULM LIVE' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#0f766e',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de" className="h-full">
      <body className="h-full overflow-x-hidden">
        {children}
        <GoatCounterAnalytics />
      </body>
    </html>
  );
}
