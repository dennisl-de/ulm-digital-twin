import type { Map as MLMap } from 'maplibre-gl';
import type { InterpolatedVehicle, VehicleMode } from '@/lib/types';

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const PARKING_ACCENTS: Record<string, string> = { green: '#059669', amber: '#d97706', rose: '#e11d48', slate: '#64748b' };
const MAX_DYNAMIC_SPRITES = 96;
const HEX_6_RE = /^[0-9a-fA-F]{6}$/;
const VEHICLE_DIMS: Record<VehicleMode, { l: number; w: number; h: number; r: number }> = {
  bus: { l: 13, w: 2.8, h: 3.3, r: 3.85 },
  tram: { l: 30, w: 2.6, h: 3.5, r: 4.1 },
  regional_rail: { l: 44, w: 3.1, h: 4.0, r: 4.6 },
  highspeed_rail: { l: 64, w: 3.1, h: 3.9, r: 4.4 },
  coach: { l: 14, w: 2.8, h: 3.8, r: 4.2 },
};

let _probeCtx: CanvasRenderingContext2D | null = null;
const dynamicSpriteQueues = new WeakMap<MLMap, string[]>();

const mk = (w: number, h: number): CanvasRenderingContext2D => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c.getContext('2d')!;
};
const getProbeCtx = (): CanvasRenderingContext2D => {
  if (!_probeCtx) _probeCtx = mk(16, 16);
  return _probeCtx;
};
const rr = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.closePath();
};
const snap = (ctx: CanvasRenderingContext2D) => ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);

const isVehicleMode = (mode: string): mode is VehicleMode => Object.prototype.hasOwnProperty.call(VEHICLE_DIMS, mode);

function parseModelHex(raw: string): string | null {
  const stripped = raw.startsWith('#') ? raw.slice(1) : raw;
  return HEX_6_RE.test(stripped) ? `#${stripped.toLowerCase()}` : null;
}

function darkenHex(hex: string, factor = 0.55): string {
  const r = Math.round(parseInt(hex.slice(1, 3), 16) * factor);
  const g = Math.round(parseInt(hex.slice(3, 5), 16) * factor);
  const b = Math.round(parseInt(hex.slice(5, 7), 16) * factor);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

function registerDynamicSprite(map: MLMap, id: string, image: ImageData): void {
  if (map.hasImage(id)) return;
  let queue = dynamicSpriteQueues.get(map);
  if (!queue) {
    queue = [];
    dynamicSpriteQueues.set(map, queue);
  }
  while (queue.length >= MAX_DYNAMIC_SPRITES) {
    const oldId = queue.shift();
    if (oldId && map.hasImage(oldId)) map.removeImage(oldId);
  }
  map.addImage(id, image, { pixelRatio: 2 });
  queue.push(id);
}

/** Dynamic 2x Retina parking pill with exact measured text padding. */
function drawParkingPill(tone: string, dark: boolean, text: string): ImageData {
  const accent = PARKING_ACCENTS[tone] ?? PARKING_ACCENTS.slate;
  const f = `700 24px ${FONT}`;
  const probe = getProbeCtx();
  probe.font = f;
  const pillH = 44, capW = 34, pad = 10;
  const pillW = Math.max(88, capW + 14 + Math.ceil(probe.measureText(text).width) + 18);
  const ctx = mk(pillW + pad * 2, pillH + pad * 2);
  ctx.save();
  ctx.shadowColor = dark ? 'rgba(0,0,0,0.55)' : 'rgba(15,23,42,0.22)';
  ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
  rr(ctx, pad, pad, pillW, pillH, pillH / 2);
  ctx.fillStyle = dark ? '#0f1722' : '#ffffff'; ctx.fill(); ctx.restore();
  rr(ctx, pad, pad, pillW, pillH, pillH / 2);
  ctx.lineWidth = 2.5; ctx.strokeStyle = dark ? accent : `${accent}cc`; ctx.stroke();
  const cx = pad + 22, cy = pad + pillH / 2;
  ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.fillStyle = accent; ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = `800 20px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('P', cx, cy + 1);
  ctx.fillStyle = dark ? '#f8fafc' : '#0f172a'; ctx.font = f;
  ctx.fillText(text, pad + capW + 6 + (pillW - capW - 14) / 2, cy + 1);
  return snap(ctx);
}

/** Dynamic 2x Retina fuel price pill with authentic German superscript 9/10 cent. */
function drawFuelPill(tier: string, dark: boolean, raw: string): ImageData {
  const closed = tier === 'closed' || raw === 'Zu';
  const hasTenth = !closed && /^\d,\d{3}$/.test(raw);
  const main = hasTenth ? raw.slice(0, 4) : raw;
  const sup = hasTenth ? raw.slice(4) : '';
  const fMain = `800 24px ${FONT}`, fSup = `700 15px ${FONT}`;
  const probe = getProbeCtx();
  probe.font = fMain; const mw = Math.ceil(probe.measureText(main).width);
  probe.font = fSup; const sw = sup ? Math.ceil(probe.measureText(sup).width) + 2 : 0;
  const pad = 10, pillH = 42, pillW = Math.max(76, (closed ? 14 : 26) + mw + sw + 18);
  const ctx = mk(pillW + pad * 2, pillH + pad * 2);
  const best = tier === 'best';
  ctx.save();
  ctx.shadowColor = dark ? 'rgba(0,0,0,0.55)' : 'rgba(15,23,42,0.22)';
  ctx.shadowBlur = 9; ctx.shadowOffsetY = 2.5;
  rr(ctx, pad, pad, pillW, pillH, pillH / 2);
  ctx.fillStyle = closed ? (dark ? '#1e293b' : '#e2e8f0') : best ? '#059669' : dark ? '#0f1722' : '#fff';
  ctx.fill(); ctx.restore();
  rr(ctx, pad, pad, pillW, pillH, pillH / 2);
  ctx.lineWidth = best ? 2.5 : 2.2;
  ctx.strokeStyle = closed ? '#64748b' : best ? '#fff' : tier === 'high' ? '#e11d48' : '#ea580c';
  ctx.stroke();
  const cy = pad + pillH / 2;
  if (!closed) {
    ctx.beginPath(); ctx.arc(pad + 17, cy, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = best ? '#a7f3d0' : tier === 'high' ? '#e11d48' : '#ea580c'; ctx.fill();
  }
  const sx = pad + (closed ? (pillW - mw) / 2 : 29);
  ctx.fillStyle = closed ? (dark ? '#94a3b8' : '#475569') : best ? '#fff' : dark ? '#f8fafc' : '#0f172a';
  ctx.font = fMain; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(main, sx, cy + 1);
  if (sup) { ctx.font = fSup; ctx.fillText(sup, sx + mw + 1, cy - 5); }
  return snap(ctx);
}

const badge = (bg: string, draw: (c: CanvasRenderingContext2D) => void): ImageData => {
  const ctx = mk(56, 56);
  ctx.save(); ctx.shadowColor = 'rgba(15,23,42,0.24)'; ctx.shadowBlur = 7; ctx.shadowOffsetY = 2;
  rr(ctx, 6, 6, 44, 44, 14); ctx.fillStyle = bg; ctx.fill(); ctx.restore();
  rr(ctx, 6, 6, 44, 44, 14); ctx.lineWidth = 2.6; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff';
  draw(ctx);
  return snap(ctx);
};

const vehicle = (h: number, body: string, stroke: string, stripe: string, joints: number[] = [], bullet = false): ImageData => {
  const ctx = mk(54, h);
  ctx.save(); ctx.shadowColor = 'rgba(15,23,42,0.34)'; ctx.shadowBlur = 7; ctx.shadowOffsetY = 2;
  if (bullet) {
    ctx.beginPath(); ctx.moveTo(27, 5); ctx.quadraticCurveTo(41, 16, 41, 34); ctx.lineTo(41, h - 32);
    ctx.quadraticCurveTo(41, h - 14, 27, h - 5); ctx.quadraticCurveTo(13, h - 14, 13, h - 32);
    ctx.lineTo(13, 34); ctx.quadraticCurveTo(13, 16, 27, 5); ctx.closePath();
  } else rr(ctx, 13, 8, 28, h - 16, 9);
  ctx.fillStyle = body; ctx.fill(); ctx.restore();
  ctx.lineWidth = 2; ctx.strokeStyle = stroke; ctx.stroke();
  ctx.fillStyle = stripe; ctx.fillRect(15.5, 24, 3.5, h - 48); ctx.fillRect(35, 24, 3.5, h - 48);
  rr(ctx, 16, 12, 22, 11, 4); ctx.fillStyle = '#0f172a'; ctx.fill();
  ctx.fillStyle = '#334155'; for (const y of joints) ctx.fillRect(14, y, 26, 3.5);
  return snap(ctx);
};

function drawTintedVehicle(mode: VehicleMode, hex: string): ImageData {
  switch (mode) {
    case 'tram':
      return vehicle(132, '#f8fafc', darkenHex(hex, 0.52), hex, [45, 84]);
    case 'bus':
      return vehicle(98, '#f8fafc', '#1e293b', hex, [44]);
    case 'highspeed_rail':
      return vehicle(152, '#ffffff', '#334155', hex, [], true);
    case 'regional_rail':
      return vehicle(136, hex, darkenHex(hex, 0.55), '#e2e8f0', [66]);
    case 'coach':
      return vehicle(102, hex, darkenHex(hex, 0.55), '#f8fafc');
  }
}

/** Handle MapLibre `styleimagemissing` for on-demand Retina parking, fuel, and tinted vehicle sprites. */
export function resolveDynamicSprite(map: MLMap, id: string): boolean {
  if (map.hasImage(id)) return true;
  const parts = id.split(':');
  const kind = parts[0];
  if (kind === 'park' && parts.length >= 4) {
    registerDynamicSprite(map, id, drawParkingPill(parts[1], parts[2] === 'dark', parts.slice(3).join(':')));
    return true;
  }
  if (kind === 'fuel' && parts.length >= 4) {
    registerDynamicSprite(map, id, drawFuelPill(parts[1], parts[2] === 'dark', parts.slice(3).join(':')));
    return true;
  }
  if (kind === 'model' && parts.length === 3 && isVehicleMode(parts[1])) {
    const hex = parseModelHex(parts[2]);
    if (hex) {
      registerDynamicSprite(map, id, drawTintedVehicle(parts[1], hex));
      return true;
    }
  }
  return false;
}

export function registerAllSprites(map: MLMap) {
  if (!map.hasImage('veh-arrow')) dynamicSpriteQueues.set(map, []);
  const add = (id: string, img: ImageData, sdf = false) => { if (!map.hasImage(id)) map.addImage(id, img, { sdf, pixelRatio: 2 }); };
  const arrow = mk(42, 42);
  arrow.beginPath(); arrow.moveTo(21, 4); arrow.lineTo(35, 34); arrow.lineTo(21, 27.5); arrow.lineTo(7, 34); arrow.closePath();
  arrow.fillStyle = '#fff'; arrow.fill(); arrow.lineWidth = 2.2; arrow.strokeStyle = 'rgba(15,23,42,0.45)'; arrow.stroke();
  add('veh-arrow', snap(arrow), true);
  add('model-bus', vehicle(98, '#f8fafc', '#1e293b', '#f59e0b', [44]));
  add('model-tram', vehicle(132, '#f8fafc', '#065f46', '#10b981', [45, 84]));
  add('model-ice', vehicle(152, '#fff', '#334155', '#dc2626', [], true));
  add('model-regio', vehicle(136, '#dc2626', '#7f1d1d', '#e2e8f0', [66]));
  add('model-coach', vehicle(102, '#65a30d', '#365314', '#bef264'));

  const pl = mk(42, 42);
  pl.fillStyle = '#fff'; pl.strokeStyle = 'rgba(15,23,42,0.5)'; pl.lineWidth = 1.8;
  pl.beginPath(); pl.moveTo(21, 4); pl.lineTo(25, 15); pl.lineTo(38, 21); pl.lineTo(38, 26); pl.lineTo(25, 23); pl.lineTo(24, 33);
  pl.lineTo(29, 37); pl.lineTo(29, 40); pl.lineTo(21, 37); pl.lineTo(13, 40); pl.lineTo(13, 37); pl.lineTo(18, 33);
  pl.lineTo(17, 23); pl.lineTo(4, 26); pl.lineTo(4, 21); pl.lineTo(17, 15); pl.closePath(); pl.fill(); pl.stroke();
  add('plane-icon', snap(pl), true);

  const hl = mk(48, 48);
  hl.strokeStyle = '#dc2626'; hl.lineWidth = 3; hl.beginPath(); hl.moveTo(8, 8); hl.lineTo(40, 40); hl.moveTo(40, 8); hl.lineTo(8, 40); hl.stroke();
  rr(hl, 17, 12, 14, 24, 7); hl.fillStyle = '#dc2626'; hl.fill(); hl.strokeStyle = '#fff'; hl.lineWidth = 2; hl.stroke();
  add('heli-icon', snap(hl));

  add('pin-ev', badge('#059669', (c) => { c.beginPath(); c.moveTo(31, 14); c.lineTo(20, 30); c.lineTo(27, 30); c.lineTo(24, 42); c.lineTo(36, 25); c.lineTo(29, 25); c.closePath(); c.fill(); }));
  add('pin-sharing', badge('#0d9488', (c) => { rr(c, 16, 23, 24, 12, 4); c.fill(); rr(c, 20, 16, 16, 8, 3); c.fill(); c.fillStyle = '#0d9488'; c.beginPath(); c.arc(22, 35, 2.8, 0, 7); c.arc(34, 35, 2.8, 0, 7); c.fill(); }));
  add('pin-bike', badge('#0284c7', (c) => { c.lineWidth = 2.6; c.beginPath(); c.arc(20, 34, 6, 0, 7); c.stroke(); c.beginPath(); c.arc(36, 34, 6, 0, 7); c.stroke(); c.beginPath(); c.moveTo(20, 34); c.lineTo(28, 22); c.lineTo(36, 34); c.stroke(); }));
  add('pin-water', badge('#0891b2', (c) => { c.beginPath(); c.moveTo(28, 14); c.quadraticCurveTo(38, 28, 38, 34); c.arc(28, 34, 10, 0, Math.PI); c.quadraticCurveTo(18, 28, 28, 14); c.fill(); }));
  add('pin-air', badge('#10b981', (c) => { c.lineWidth = 2.8; c.lineCap = 'round'; for (const y of [21, 28, 35]) { c.beginPath(); c.moveTo(17, y); c.lineTo(y === 28 ? 39 : 34, y); c.stroke(); } }));
  add('pin-odl', badge('#4f46e5', (c) => { c.beginPath(); c.arc(28, 28, 3.2, 0, 7); c.fill(); for (const d of [30, 150, 270]) { c.beginPath(); c.moveTo(28, 28); c.arc(28, 28, 13, ((d - 24) * Math.PI) / 180, ((d + 24) * Math.PI) / 180); c.closePath(); c.fill(); } }));
  const warn = (bg: string) => badge(bg, (c) => { c.beginPath(); c.moveTo(28, 14); c.lineTo(41, 39); c.lineTo(15, 39); c.closePath(); c.fill(); c.fillStyle = bg; c.fillRect(26.6, 22, 2.8, 8.5); c.beginPath(); c.arc(28, 34.5, 1.7, 0, 7); c.fill(); });
  add('pin-roadwork', warn('#d97706'));
  add('pin-closure', warn('#e11d48'));
  add('pin-iot', badge('#0f766e', (c) => { c.lineWidth = 2.5; c.beginPath(); c.arc(28, 28, 4, 0, 7); c.fill(); c.beginPath(); c.arc(28, 28, 10, -0.8, 0.8); c.stroke(); c.beginPath(); c.arc(28, 28, 10, Math.PI - 0.8, Math.PI + 0.8); c.stroke(); }));
}

export function buildVehicle3DFeatures(vehicles: InterpolatedVehicle[]): GeoJSON.Feature<GeoJSON.Polygon>[] {
  const M_LAT = 111_195, M_LON = 73_820;
  const out: GeoJSON.Feature<GeoJSON.Polygon>[] = [];
  for (const v of vehicles) {
    const d = VEHICLE_DIMS[v.mode];
    const rad = (v.bearing * Math.PI) / 180, sinB = Math.sin(rad), cosB = Math.cos(rad);
    const rect = (hl: number, hw: number): [number, number][] =>
      ([[hl, -hw], [hl, hw], [-hl, hw], [-hl, -hw], [hl, -hw]] as const).map(([f, r]) => [v.lon + (f * sinB + r * cosB) / M_LON, v.lat + (f * cosB - r * sinB) / M_LAT]);
    out.push(
      { type: 'Feature', geometry: { type: 'Polygon', coordinates: [rect(d.l / 2, d.w / 2)] }, properties: { id: v.id, color: v.mode === 'highspeed_rail' || v.mode === 'bus' ? '#f8fafc' : v.color, base: 0.35, height: d.h } },
      { type: 'Feature', geometry: { type: 'Polygon', coordinates: [rect(d.l * 0.34, d.w * 0.32)] }, properties: { id: v.id, color: v.color, base: d.h, height: d.r } }
    );
  }
  return out;
}
