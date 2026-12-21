import type { Map as MLMap } from 'maplibre-gl';
import type { InterpolatedVehicle, VehicleMode } from '@/lib/types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function rrect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

const PARKING_ACCENTS: Record<string, string> = {
  green: '#059669',
  amber: '#d97706',
  rose: '#e11d48',
  slate: '#64748b',
};

/**
 * Dynamic 2x Retina Parking Pill (`park:<tone>:<dark|light>:<text>`).
 * Exact canvas text measurement guarantees balanced padding for 1..4 digits or "—" at every zoom.
 */
function drawDynamicParkingPill(tone: string, isDark: boolean, text: string): ImageData {
  const accent = PARKING_ACCENTS[tone] ?? PARKING_ACCENTS.slate;
  const font = '700 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const [, probe] = makeCanvas(16, 16);
  probe.font = font;
  const textW = Math.ceil(probe.measureText(text).width);

  const pad = 10; // shadow gutter
  const pillH = 44;
  const capW = 34;
  const pillW = Math.max(88, capW + 14 + textW + 18);
  const w = pillW + pad * 2;
  const h = pillH + pad * 2;
  const [c, ctx] = makeCanvas(w, h);

  // Outer pill surface + subtle drop shadow
  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0,0,0,0.55)' : 'rgba(15,23,42,0.22)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  rrect(ctx, pad, pad, pillW, pillH, pillH / 2);
  ctx.fillStyle = isDark ? '#111a24' : '#ffffff';
  ctx.fill();
  ctx.restore();

  rrect(ctx, pad, pad, pillW, pillH, pillH / 2);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = isDark ? accent : `${accent}cc`;
  ctx.stroke();

  // Left circular P-badge
  const cx = pad + 6 + (capW - 2) / 2;
  const cy = pad + pillH / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 16, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('P', cx, cy + 1);

  // Perfectly centered count in remaining pill interior
  const numCenterX = pad + capW + 6 + (pillW - capW - 14) / 2;
  ctx.fillStyle = isDark ? '#f8fafc' : '#0f172a';
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, numCenterX, cy + 1);

  return ctx.getImageData(0, 0, w, h);
}

/**
 * Dynamic 2x Retina Fuel Price Pill (`fuel:<tier>:<dark|light>:<priceStr>`).
 * Renders authentic German station pricing with superscript 9/10-cent digit (e.g. "1,76⁹").
 */
function drawDynamicFuelPill(tier: string, isDark: boolean, rawText: string): ImageData {
  const isClosed = tier === 'closed' || rawText === 'Zu';
  const mainFont = '800 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const supFont = '700 15px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

  // Split "1,769" -> main="1,76", sup="9"
  const hasTenth = !isClosed && /^\d,\d{3}$/.test(rawText);
  const mainText = hasTenth ? rawText.slice(0, 4) : rawText;
  const supText = hasTenth ? rawText.slice(4) : '';

  const [, probe] = makeCanvas(16, 16);
  probe.font = mainFont;
  const mainW = Math.ceil(probe.measureText(mainText).width);
  probe.font = supFont;
  const supW = supText ? Math.ceil(probe.measureText(supText).width) + 2 : 0;

  const pad = 10;
  const pillH = 42;
  const dotBlock = isClosed ? 14 : 26;
  const pillW = Math.max(76, dotBlock + mainW + supW + 18);
  const w = pillW + pad * 2;
  const h = pillH + pad * 2;
  const [c, ctx] = makeCanvas(w, h);

  const isBest = tier === 'best';
  const bg = isClosed
    ? isDark
      ? '#1e293b'
      : '#e2e8f0'
    : isBest
      ? '#059669'
      : isDark
        ? '#111a24'
        : '#ffffff';
  const border = isClosed
    ? '#64748b'
    : isBest
      ? '#ffffff'
      : tier === 'high'
        ? '#e11d48'
        : '#ea580c';
  const fg = isClosed ? (isDark ? '#94a3b8' : '#475569') : isBest ? '#ffffff' : isDark ? '#f8fafc' : '#0f172a';

  ctx.save();
  ctx.shadowColor = isDark ? 'rgba(0,0,0,0.55)' : 'rgba(15,23,42,0.22)';
  ctx.shadowBlur = 9;
  ctx.shadowOffsetY = 2.5;
  rrect(ctx, pad, pad, pillW, pillH, pillH / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();

  rrect(ctx, pad, pad, pillW, pillH, pillH / 2);
  ctx.lineWidth = isBest ? 2.5 : 2.2;
  ctx.strokeStyle = border;
  ctx.stroke();

  const cy = pad + pillH / 2;
  if (!isClosed) {
    ctx.beginPath();
    ctx.arc(pad + 17, cy, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = isBest ? '#a7f3d0' : tier === 'high' ? '#e11d48' : '#ea580c';
    ctx.fill();
  }

  const startX = pad + (isClosed ? (pillW - mainW) / 2 : 29);
  ctx.fillStyle = fg;
  ctx.font = mainFont;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(mainText, startX, cy + 1);

  if (supText) {
    ctx.font = supFont;
    ctx.fillText(supText, startX + mainW + 1, cy - 5);
  }

  return ctx.getImageData(0, 0, w, h);
}

/** Handle MapLibre `styleimagemissing` for crisp on-demand Parking & Fuel Retina pills. */
export function resolveDynamicSprite(map: MLMap, id: string): boolean {
  if (id.startsWith('park:')) {
    const [, tone, theme, ...rest] = id.split(':');
    const img = drawDynamicParkingPill(tone, theme === 'dark', rest.join(':'));
    if (!map.hasImage(id)) map.addImage(id, img, { pixelRatio: 2 });
    return true;
  }
  if (id.startsWith('fuel:')) {
    const [, tier, theme, ...rest] = id.split(':');
    const img = drawDynamicFuelPill(tier, theme === 'dark', rest.join(':'));
    if (!map.hasImage(id)) map.addImage(id, img, { pixelRatio: 2 });
    return true;
  }
  return false;
}

function drawBadge(bg: string, glyph: (ctx: CanvasRenderingContext2D) => void): ImageData {
  const [c, ctx] = makeCanvas(60, 60);
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.26)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;
  rrect(ctx, 6, 6, 48, 48, 15);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();
  rrect(ctx, 6, 6, 48, 48, 15);
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  glyph(ctx);
  return ctx.getImageData(0, 0, 60, 60);
}

function drawVehicleModel(
  h: number,
  body: string,
  stroke: string,
  stripe: string,
  joints: number[] = [],
  bullet = false
): ImageData {
  const [c, ctx] = makeCanvas(56, h);
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.34)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;
  if (bullet) {
    ctx.beginPath();
    ctx.moveTo(28, 5);
    ctx.quadraticCurveTo(42, 16, 42, 34);
    ctx.lineTo(42, h - 32);
    ctx.quadraticCurveTo(42, h - 14, 28, h - 5);
    ctx.quadraticCurveTo(14, h - 14, 14, h - 32);
    ctx.lineTo(14, 34);
    ctx.quadraticCurveTo(14, 16, 28, 5);
    ctx.closePath();
    ctx.fillStyle = body;
    ctx.fill();
  } else {
    rrect(ctx, 14, 8, 28, h - 16, 9);
    ctx.fillStyle = body;
    ctx.fill();
  }
  ctx.restore();
  ctx.lineWidth = 2;
  ctx.strokeStyle = stroke;
  ctx.stroke();

  // Accent roof stripes
  ctx.fillStyle = stripe;
  ctx.fillRect(16.5, 24, 3.5, h - 48);
  ctx.fillRect(36, 24, 3.5, h - 48);

  // Front windshield
  rrect(ctx, 17, 12, 22, 11, 4);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  // Articulation joints / roof vents
  ctx.fillStyle = '#334155';
  for (const y of joints) ctx.fillRect(15, y, 26, 3.5);

  return ctx.getImageData(0, 0, 56, h);
}

/** Register static 2x retina sprites onto MapLibre (vehicle models + POI icons). */
export function registerAllSprites(map: MLMap) {
  const add = (id: string, img: ImageData, sdf = false) => {
    if (!map.hasImage(id)) map.addImage(id, img, { sdf, pixelRatio: 2 });
  };

  // Directional SDF chevron (< zoom 13.6)
  {
    const [, ctx] = makeCanvas(44, 44);
    ctx.beginPath();
    ctx.moveTo(22, 4);
    ctx.lineTo(36, 36);
    ctx.lineTo(22, 29);
    ctx.lineTo(8, 36);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = 'rgba(15,23,42,0.45)';
    ctx.stroke();
    add('veh-arrow', ctx.getImageData(0, 0, 44, 44), true);
  }

  // Zoomed-in top-down vehicle models
  add('model-bus', drawVehicleModel(100, '#f8fafc', '#1e293b', '#f59e0b', [44]));
  add('model-tram', drawVehicleModel(136, '#f8fafc', '#065f46', '#10b981', [46, 86]));
  add('model-ice', drawVehicleModel(156, '#ffffff', '#334155', '#dc2626', [], true));
  add('model-regio', drawVehicleModel(140, '#dc2626', '#7f1d1d', '#e2e8f0', [68]));
  add('model-coach', drawVehicleModel(104, '#65a30d', '#365314', '#bef264'));

  // Aircraft & rescue helicopter
  {
    const [, ctx] = makeCanvas(44, 44);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(15,23,42,0.5)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(22, 4); ctx.lineTo(26, 16); ctx.lineTo(40, 22); ctx.lineTo(40, 27);
    ctx.lineTo(26, 24); ctx.lineTo(25, 35); ctx.lineTo(31, 39); ctx.lineTo(31, 42);
    ctx.lineTo(22, 39); ctx.lineTo(13, 42); ctx.lineTo(13, 39); ctx.lineTo(19, 35);
    ctx.lineTo(18, 24); ctx.lineTo(4, 27); ctx.lineTo(4, 22); ctx.lineTo(18, 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    add('plane-icon', ctx.getImageData(0, 0, 44, 44), true);
  }
  {
    const [, ctx] = makeCanvas(52, 52);
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(9, 9); ctx.lineTo(43, 43); ctx.moveTo(43, 9); ctx.lineTo(9, 43);
    ctx.stroke();
    rrect(ctx, 19, 14, 14, 24, 7);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    add('heli-icon', ctx.getImageData(0, 0, 52, 52));
  }

  // POI badges
  add('pin-ev', drawBadge('#059669', (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(33, 15); ctx.lineTo(21, 32); ctx.lineTo(29, 32); ctx.lineTo(26, 45);
    ctx.lineTo(39, 27); ctx.lineTo(31, 27); ctx.closePath(); ctx.fill();
  }));
  add('pin-sharing', drawBadge('#0d9488', (ctx) => {
    ctx.fillStyle = '#ffffff';
    rrect(ctx, 17, 24, 26, 13, 5); ctx.fill();
    rrect(ctx, 21, 17, 18, 9, 4); ctx.fill();
    ctx.fillStyle = '#0d9488';
    ctx.beginPath(); ctx.arc(23, 37, 3.2, 0, Math.PI * 2); ctx.arc(37, 37, 3.2, 0, Math.PI * 2); ctx.fill();
  }));
  add('pin-bike', drawBadge('#0284c7', (ctx) => {
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.arc(21, 36, 6.5, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(39, 36, 6.5, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(21, 36); ctx.lineTo(30, 23); ctx.lineTo(39, 36); ctx.stroke();
  }));
  add('pin-water', drawBadge('#0891b2', (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(30, 15); ctx.quadraticCurveTo(41, 30, 41, 36);
    ctx.arc(30, 36, 11, 0, Math.PI); ctx.quadraticCurveTo(19, 30, 30, 15); ctx.fill();
  }));
  add('pin-air', drawBadge('#10b981', (ctx) => {
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (const y of [22, 30, 38]) {
      ctx.beginPath(); ctx.moveTo(18, y); ctx.lineTo(y === 30 ? 42 : 36, y); ctx.stroke();
    }
  }));
  add('pin-odl', drawBadge('#4f46e5', (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(30, 30, 3.5, 0, Math.PI * 2); ctx.fill();
    for (const deg of [30, 150, 270]) {
      ctx.beginPath(); ctx.moveTo(30, 30);
      ctx.arc(30, 30, 14, ((deg - 24) * Math.PI) / 180, ((deg + 24) * Math.PI) / 180);
      ctx.closePath(); ctx.fill();
    }
  }));
  const warn = (bg: string) => drawBadge(bg, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.moveTo(30, 15); ctx.lineTo(44, 42); ctx.lineTo(16, 42); ctx.closePath(); ctx.fill();
    ctx.fillStyle = bg; ctx.fillRect(28.5, 24, 3, 9);
    ctx.beginPath(); ctx.arc(30, 37.5, 1.8, 0, Math.PI * 2); ctx.fill();
  });
  add('pin-roadwork', warn('#d97706'));
  add('pin-closure', warn('#e11d48'));
  add('pin-iot', drawBadge('#0f766e', (ctx) => {
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(30, 30, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(30, 30, 11, -0.8, 0.8); ctx.stroke();
    ctx.beginPath(); ctx.arc(30, 30, 11, Math.PI - 0.8, Math.PI + 0.8); ctx.stroke();
  }));
}

const VEHICLE_DIMS: Record<VehicleMode, { lenM: number; widM: number; heightM: number; roofH: number }> = {
  bus: { lenM: 13, widM: 2.8, heightM: 3.3, roofH: 3.85 },
  tram: { lenM: 30, widM: 2.6, heightM: 3.5, roofH: 4.1 },
  regional_rail: { lenM: 44, widM: 3.1, heightM: 4.0, roofH: 4.6 },
  highspeed_rail: { lenM: 64, widM: 3.1, heightM: 3.9, roofH: 4.4 },
  coach: { lenM: 14, widM: 2.8, heightM: 3.8, roofH: 4.2 },
};

/** Oriented real-world 3D extruded polygons (chassis + roof deck) for MapLibre native GPU fill-extrusion. */
export function buildVehicle3DFeatures(vehicles: InterpolatedVehicle[]): GeoJSON.Feature<GeoJSON.Polygon>[] {
  const M_PER_LAT = 111_195;
  const M_PER_LON = 73_820;
  const out: GeoJSON.Feature<GeoJSON.Polygon>[] = [];
  for (const v of vehicles) {
    const d = VEHICLE_DIMS[v.mode];
    const rad = (v.bearing * Math.PI) / 180;
    const sinB = Math.sin(rad);
    const cosB = Math.cos(rad);
    const rect = (hl: number, hw: number): [number, number][] =>
      [
        [hl, -hw], [hl, hw], [-hl, hw], [-hl, -hw], [hl, -hw],
      ].map(([f, r]) => [v.lon + (f * sinB + r * cosB) / M_PER_LON, v.lat + (f * cosB - r * sinB) / M_PER_LAT]);

    out.push(
      {
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [rect(d.lenM / 2, d.widM / 2)] },
        properties: { id: v.id, color: v.mode === 'highspeed_rail' || v.mode === 'bus' ? '#f8fafc' : v.color, base: 0.35, height: d.heightM },
      },
      {
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [rect(d.lenM * 0.34, d.widM * 0.32)] },
        properties: { id: v.id, color: v.mode === 'bus' ? '#f59e0b' : v.color, base: d.heightM, height: d.roofH },
      }
    );
  }
  return out;
}
