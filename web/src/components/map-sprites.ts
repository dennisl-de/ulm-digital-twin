import type { Map as MLMap } from 'maplibre-gl';
import type { InterpolatedVehicle, VehicleMode } from '@/lib/types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

/** Sleek SDF directional chevron for city-wide zoom (< 13.6). */
function drawArrowSprite(): ImageData {
  const [c, ctx] = makeCanvas(48, 48);
  ctx.beginPath();
  ctx.moveTo(24, 5);
  ctx.lineTo(39, 38);
  ctx.lineTo(24, 31);
  ctx.lineTo(9, 38);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(15,23,42,0.5)';
  ctx.stroke();
  return ctx.getImageData(0, 0, 48, 48);
}

/** Top-down 2D SWU Elektrobus model (white/silver roof, panoramic windshield, amber battery pods, headlights). */
function drawBusModel(): ImageData {
  const [c, ctx] = makeCanvas(64, 112);
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.34)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;

  // Main sleek bus body
  roundRect(ctx, 16, 10, 32, 92, 10);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.restore();

  roundRect(ctx, 16, 10, 32, 92, 10);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#1e293b';
  ctx.stroke();

  // Signature SWU amber/gold roof stripes
  ctx.fillStyle = '#f59e0b';
  roundRect(ctx, 18.5, 24, 4, 66, 2);
  ctx.fill();
  roundRect(ctx, 41.5, 24, 4, 66, 2);
  ctx.fill();

  // Panoramic dark front windshield (top = nose pointing North / 0°)
  roundRect(ctx, 19, 13, 26, 13, 5);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  // Subtle LED headlights
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(20, 10, 5, 2.5);
  ctx.fillRect(39, 10, 5, 2.5);

  // Electric roof battery & HVAC pods
  roundRect(ctx, 25, 32, 14, 24, 4);
  ctx.fillStyle = '#cbd5e1';
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  roundRect(ctx, 26, 64, 12, 18, 3);
  ctx.fillStyle = '#e2e8f0';
  ctx.fill();
  ctx.stroke();

  // Rear window & brake lights
  roundRect(ctx, 21, 93, 22, 5, 2);
  ctx.fillStyle = '#1e293b';
  ctx.fill();
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(20, 99.5, 5, 2);
  ctx.fillRect(39, 99.5, 5, 2);

  return ctx.getImageData(0, 0, 64, 112);
}

/** Top-down 2D SWU Avenio Tram (articulated 3-section tram with emerald accents & roof pantograph). */
function drawTramModel(): ImageData {
  const [c, ctx] = makeCanvas(64, 148);
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.34)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;

  roundRect(ctx, 18, 8, 28, 132, 9);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.restore();

  roundRect(ctx, 18, 8, 28, 132, 9);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#065f46';
  ctx.stroke();

  // Articulation joints
  ctx.fillStyle = '#334155';
  ctx.fillRect(19, 50, 26, 4);
  ctx.fillRect(19, 94, 26, 4);

  // SWU emerald side roof stripes
  ctx.fillStyle = '#10b981';
  ctx.fillRect(20, 22, 3.5, 104);
  ctx.fillRect(40.5, 22, 3.5, 104);

  // Front & rear cabs
  roundRect(ctx, 21, 11, 22, 11, 4);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  roundRect(ctx, 21, 126, 22, 11, 4);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  // Roof pantograph diamond
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(32, 62);
  ctx.lineTo(39, 72);
  ctx.lineTo(32, 82);
  ctx.lineTo(25, 72);
  ctx.closePath();
  ctx.stroke();

  return ctx.getImageData(0, 0, 64, 148);
}

/** Top-down 2D DB ICE Highspeed Train (white aerodynamic bullet nose + iconic crimson stripe). */
function drawIceModel(): ImageData {
  const [c, ctx] = makeCanvas(64, 168);
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.38)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;

  ctx.beginPath();
  ctx.moveTo(32, 5);
  ctx.quadraticCurveTo(47, 16, 47, 36);
  ctx.lineTo(47, 134);
  ctx.quadraticCurveTo(47, 152, 32, 163);
  ctx.quadraticCurveTo(17, 152, 17, 134);
  ctx.lineTo(17, 36);
  ctx.quadraticCurveTo(17, 16, 32, 5);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#334155';
  ctx.stroke();

  // Iconic crimson ICE racing stripe
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(19, 28, 4, 112);
  ctx.fillRect(41, 28, 4, 112);
  ctx.fillRect(30.5, 24, 3, 120);

  // Dark aerodynamic cockpit glass
  ctx.beginPath();
  ctx.moveTo(32, 12);
  ctx.quadraticCurveTo(41, 18, 41, 27);
  ctx.lineTo(23, 27);
  ctx.quadraticCurveTo(23, 18, 32, 12);
  ctx.closePath();
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  return ctx.getImageData(0, 0, 64, 168);
}

/** Top-down 2D Regional Rail RE/RB (ruby-red body with white cab doors & roof vents). */
function drawRegioModel(): ImageData {
  const [c, ctx] = makeCanvas(64, 152);
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.35)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;

  roundRect(ctx, 17, 8, 30, 136, 9);
  ctx.fillStyle = '#dc2626';
  ctx.fill();
  ctx.restore();

  roundRect(ctx, 17, 8, 30, 136, 9);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#7f1d1d';
  ctx.stroke();

  // Light grey roof deck
  roundRect(ctx, 21, 22, 22, 108, 4);
  ctx.fillStyle = '#e2e8f0';
  ctx.fill();

  // Coupling joint
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(18, 74, 28, 4);

  // Front & rear dark windshields
  roundRect(ctx, 21, 11, 22, 10, 4);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  roundRect(ctx, 21, 131, 22, 10, 4);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  return ctx.getImageData(0, 0, 64, 152);
}

/** Top-down 2D FlixBus Coach (vivid lime-green body). */
function drawCoachModel(): ImageData {
  const [c, ctx] = makeCanvas(64, 116);
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.32)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;
  roundRect(ctx, 16, 10, 32, 96, 10);
  ctx.fillStyle = '#65a30d';
  ctx.fill();
  ctx.restore();

  roundRect(ctx, 16, 10, 32, 96, 10);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#365314';
  ctx.stroke();

  roundRect(ctx, 20, 14, 24, 12, 4);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  roundRect(ctx, 24, 34, 16, 48, 4);
  ctx.fillStyle = '#bef264';
  ctx.fill();
  return ctx.getImageData(0, 0, 64, 116);
}

/** Modern rounded badge sprite with soft shadow & custom vector glyph. */
function drawModernBadge(
  bg: string,
  ring: string,
  drawGlyph: (ctx: CanvasRenderingContext2D) => void,
  w = 64,
  h = 64
): ImageData {
  const [c, ctx] = makeCanvas(w, h);
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.28)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  roundRect(ctx, 6, 6, w - 12, h - 12, 16);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.restore();

  roundRect(ctx, 6, 6, w - 12, h - 12, 16);
  ctx.lineWidth = 3;
  ctx.strokeStyle = ring;
  ctx.stroke();

  drawGlyph(ctx);
  return ctx.getImageData(0, 0, w, h);
}

function drawParkingPill(accent: string): ImageData {
  const [c, ctx] = makeCanvas(86, 56);
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.28)';
  ctx.shadowBlur = 9;
  ctx.shadowOffsetY = 2;
  roundRect(ctx, 5, 6, 76, 44, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  roundRect(ctx, 5, 6, 76, 44, 14);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = accent;
  ctx.stroke();

  // Left sleek P-pill cap
  roundRect(ctx, 9, 10, 22, 36, 9);
  ctx.fillStyle = accent;
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('P', 20, 29);

  return ctx.getImageData(0, 0, 86, 56);
}

function drawPlaneSprite(): ImageData {
  const [c, ctx] = makeCanvas(48, 48);
  const m = 24;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(15,23,42,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(m, 4);
  ctx.lineTo(m + 4, 17);
  ctx.lineTo(43, 24);
  ctx.lineTo(43, 29);
  ctx.lineTo(m + 4, 26);
  ctx.lineTo(m + 3, 38);
  ctx.lineTo(m + 10, 42);
  ctx.lineTo(m + 10, 45);
  ctx.lineTo(m, 42);
  ctx.lineTo(m - 10, 45);
  ctx.lineTo(m - 10, 42);
  ctx.lineTo(m - 3, 38);
  ctx.lineTo(m - 4, 26);
  ctx.lineTo(5, 29);
  ctx.lineTo(5, 24);
  ctx.lineTo(m - 4, 17);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  return ctx.getImageData(0, 0, 48, 48);
}

function drawHeliSprite(): ImageData {
  const [c, ctx] = makeCanvas(56, 56);
  // Crisp rotor cross
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(10, 10);
  ctx.lineTo(46, 46);
  ctx.moveTo(46, 10);
  ctx.lineTo(10, 46);
  ctx.stroke();
  // Cabin
  roundRect(ctx, 21, 16, 14, 24, 7);
  ctx.fillStyle = '#dc2626';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
  return ctx.getImageData(0, 0, 56, 56);
}

/** Register all 2x retina vehicle models and modern map pin icons onto MapLibre. */
export function registerAllSprites(map: MLMap) {
  const add = (id: string, img: ImageData, opts?: { sdf?: boolean; pixelRatio?: number }) => {
    if (!map.hasImage(id)) {
      map.addImage(id, img, { sdf: opts?.sdf ?? false, pixelRatio: opts?.pixelRatio ?? 2 });
    }
  };

  add('veh-arrow', drawArrowSprite(), { sdf: true, pixelRatio: 2 });
  add('model-bus', drawBusModel(), { pixelRatio: 2 });
  add('model-tram', drawTramModel(), { pixelRatio: 2 });
  add('model-ice', drawIceModel(), { pixelRatio: 2 });
  add('model-regio', drawRegioModel(), { pixelRatio: 2 });
  add('model-coach', drawCoachModel(), { pixelRatio: 2 });
  add('plane-icon', drawPlaneSprite(), { sdf: true, pixelRatio: 2 });
  add('heli-icon', drawHeliSprite(), { pixelRatio: 2 });

  // Modern parking capsule pills
  add('pin-park-green', drawParkingPill('#059669'));
  add('pin-park-amber', drawParkingPill('#d97706'));
  add('pin-park-rose', drawParkingPill('#e11d48'));
  add('pin-park-slate', drawParkingPill('#64748b'));

  // EV Charging bolt shield
  add(
    'pin-ev',
    drawModernBadge('#059669', '#ffffff', (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(35, 16);
      ctx.lineTo(22, 34);
      ctx.lineTo(31, 34);
      ctx.lineTo(28, 48);
      ctx.lineTo(42, 29);
      ctx.lineTo(33, 29);
      ctx.closePath();
      ctx.fill();
    })
  );

  // Sharing car badge
  add(
    'pin-sharing',
    drawModernBadge('#0d9488', '#ffffff', (ctx) => {
      ctx.fillStyle = '#ffffff';
      roundRect(ctx, 18, 25, 28, 14, 5);
      ctx.fill();
      roundRect(ctx, 23, 18, 18, 10, 4);
      ctx.fill();
      ctx.fillStyle = '#0d9488';
      ctx.beginPath();
      ctx.arc(24, 39, 3.5, 0, Math.PI * 2);
      ctx.arc(40, 39, 3.5, 0, Math.PI * 2);
      ctx.fill();
    })
  );

  // Bike badge
  add(
    'pin-bike',
    drawModernBadge('#0284c7', '#ffffff', (ctx) => {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(22, 38, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(42, 38, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(22, 38);
      ctx.lineTo(31, 25);
      ctx.lineTo(42, 38);
      ctx.moveTo(27, 25);
      ctx.lineTo(35, 25);
      ctx.stroke();
    })
  );

  // Water droplet badge
  add(
    'pin-water',
    drawModernBadge('#0891b2', '#ffffff', (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(32, 16);
      ctx.quadraticCurveTo(44, 32, 44, 38);
      ctx.arc(32, 38, 12, 0, Math.PI);
      ctx.quadraticCurveTo(20, 32, 32, 16);
      ctx.fill();
    })
  );

  // Air PM badge
  add(
    'pin-air',
    drawModernBadge('#10b981', '#ffffff', (ctx) => {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      for (const y of [24, 32, 40]) {
        ctx.beginPath();
        ctx.moveTo(19, y);
        ctx.lineTo(y === 32 ? 45 : 39, y);
        ctx.stroke();
      }
    })
  );

  // BfS ODL Radiation trefoil badge
  add(
    'pin-odl',
    drawModernBadge('#4f46e5', '#ffffff', (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(32, 32, 4, 0, Math.PI * 2);
      ctx.fill();
      for (const deg of [30, 150, 270]) {
        const a1 = ((deg - 24) * Math.PI) / 180;
        const a2 = ((deg + 24) * Math.PI) / 180;
        ctx.beginPath();
        ctx.moveTo(32, 32);
        ctx.arc(32, 32, 15, a1, a2);
        ctx.closePath();
        ctx.fill();
      }
    })
  );

  // Fuel pump drop badge
  add(
    'pin-fuel',
    drawModernBadge('#ea580c', '#ffffff', (ctx) => {
      ctx.fillStyle = '#ffffff';
      roundRect(ctx, 21, 18, 17, 28, 4);
      ctx.fill();
      ctx.fillStyle = '#ea580c';
      roundRect(ctx, 24, 22, 11, 9, 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(38, 25);
      ctx.lineTo(44, 30);
      ctx.lineTo(44, 41);
      ctx.stroke();
    })
  );

  // Roadwork / Closure / NINA badges
  const drawWarn = (bg: string) =>
    drawModernBadge(bg, '#ffffff', (ctx) => {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(32, 16);
      ctx.lineTo(47, 44);
      ctx.lineTo(17, 44);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = bg;
      ctx.fillRect(30.5, 25, 3, 10);
      ctx.beginPath();
      ctx.arc(32, 39.5, 2, 0, Math.PI * 2);
      ctx.fill();
    });
  add('pin-roadwork', drawWarn('#d97706'));
  add('pin-closure', drawWarn('#e11d48'));

  // IoT sensor pulse badge
  add(
    'pin-iot',
    drawModernBadge('#0f766e', '#ffffff', (ctx) => {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(32, 32, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(32, 32, 12, -0.8, 0.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(32, 32, 12, Math.PI - 0.8, Math.PI + 0.8);
      ctx.stroke();
    })
  );
}

const VEHICLE_DIMS: Record<VehicleMode, { lenM: number; widM: number; heightM: number; roofH: number }> = {
  bus: { lenM: 13, widM: 2.8, heightM: 3.3, roofH: 3.85 },
  tram: { lenM: 30, widM: 2.6, heightM: 3.5, roofH: 4.1 },
  regional_rail: { lenM: 44, widM: 3.1, heightM: 4.0, roofH: 4.6 },
  highspeed_rail: { lenM: 64, widM: 3.1, heightM: 3.9, roofH: 4.4 },
  coach: { lenM: 14, widM: 2.8, heightM: 3.8, roofH: 4.2 },
};

/**
 * Pure geometry builder generating oriented real-world 3D extruded polygons (body + roof deck)
 * for MapLibre native GPU fill-extrusion when 3D mode is active (0 extra packages, 60 FPS).
 */
export function buildVehicle3DFeatures(
  vehicles: InterpolatedVehicle[]
): GeoJSON.Feature<GeoJSON.Polygon>[] {
  // Meters per degree at Ulm latitude (48.4°N)
  const M_PER_LAT = 111_195;
  const M_PER_LON = 73_820;
  const features: GeoJSON.Feature<GeoJSON.Polygon>[] = [];

  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    const d = VEHICLE_DIMS[v.mode];
    const rad = (v.bearing * Math.PI) / 180;
    const sinB = Math.sin(rad);
    const cosB = Math.cos(rad);

    const rectRing = (halfL: number, halfW: number): [number, number][] => {
      const pts: [number, number][] = [
        [halfL, -halfW],
        [halfL, halfW],
        [-halfL, halfW],
        [-halfL, -halfW],
        [halfL, -halfW],
      ];
      return pts.map(([fwd, right]) => {
        const dxM = fwd * sinB + right * cosB;
        const dyM = fwd * cosB - right * sinB;
        return [v.lon + dxM / M_PER_LON, v.lat + dyM / M_PER_LAT];
      });
    };

    // Main vehicle chassis
    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [rectRing(d.lenM / 2, d.widM / 2)] },
      properties: {
        id: v.id,
        color: v.mode === 'highspeed_rail' ? '#f8fafc' : v.mode === 'bus' ? '#f8fafc' : v.color,
        base: 0.35,
        height: d.heightM,
      },
    });

    // Roof stripe / battery pod / pantograph deck in true SWU/DB line color
    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [rectRing(d.lenM * 0.34, d.widM * 0.32)] },
      properties: {
        id: v.id,
        color: v.mode === 'bus' ? '#f59e0b' : v.color,
        base: d.heightM,
        height: d.roofH,
      },
    });
  }
  return features;
}
