import type { Metadata } from 'next';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';
import { GoatCounterAnalytics } from '@/components/GoatCounterAnalytics';

export const metadata: Metadata = {
  title: 'Ulm & Neu-Ulm Digital Twin — 3D Open-Data & UlmMining',
  description:
    'Interaktiver 3D Open-Data Digital Twin für Ulm & Neu-Ulm: Parkhäuser, SWU-Echtzeit & Bus-Stau-Radar, Donau-Hochwasserpegel, Glatteis/Klima, Feinstaub, A7/A8 und UlmMining-Zeitreihen — 100 % kostenlos.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de">
      <body className="min-h-screen overflow-hidden font-sans antialiased">
        {children}
        <GoatCounterAnalytics />
      </body>
    </html>
  );
}
