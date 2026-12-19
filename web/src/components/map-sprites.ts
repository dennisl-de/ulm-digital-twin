import type { Map as MLMap } from 'maplibre-gl';
import type { InterpolatedVehicle } from '@/lib/types';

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

/**
 * Top-down 2D SWU Mercedes-Benz eCitaro G "Stromer" articulated e-bus.
 * Front 10.6 m + ribbed accordion bellows + rear 6.4 m, SWU blue livery, sky roof battery pods.
 * Optional delayOutline draws a crisp red/amber contour directly around the bus silhouette.
 */
function drawBusModel(delayOutline?: string): ImageData {
  const [c, ctx] = makeCanvas(64, 156);

  const traceSilhouette = () => {
    // Front section (y=12..88) + bellows (88..98) + rear section (98..146)
    roundRect(ctx, 16, 12, 32, 76, 8);
    ctx.fill();
    roundRect(ctx, 18, 86, 28, 14, 2);
    ctx.fill();
    roundRect(ctx, 16, 98, 32, 46, 7);
    ctx.fill();
  };

  // Optional direct silhouette delay outline (replaces ugly circles)
  if (delayOutline) {
    ctx.save();
    ctx.shadowColor = delayOutline;
    ctx.shadowBlur = 6;
    ctx.strokeStyle = delayOutline;
    ctx.lineWidth = 6.5;
    roundRect(ctx, 16, 12, 32, 76, 8);
    ctx.stroke();
    roundRect(ctx, 16, 98, 32, 46, 7);
    ctx.stroke();
    ctx.restore();
  }

  // Soft drop shadow + SWU Stromer blue body
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.38)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = '#1d7ed6';
  traceSilhouette();
  ctx.restore();

  // Front section body (#1d7ed6) with crisp sky edge
  roundRect(ctx, 16, 12, 32, 76, 8);
  ctx.fillStyle = '#1d7ed6';
  ctx.fill();
  ctx.lineWidth = delayOutline ? 2 : 1.8;
  ctx.strokeStyle = delayOutline ?? '#bae6fd';
  ctx.stroke();

  // White roof inset on front section (matches real white eCitaro roof + blue front mask)
  roundRect(ctx, 19.5, 25, 25, 58, 4);
  ctx.fillStyle = '#f1f5f9';
  ctx.fill();

  // Curved dark panoramic front windshield (top = nose pointing North / 0°)
  ctx.beginPath();
  ctx.moveTo(19, 23);
  ctx.quadraticCurveTo(32, 12, 45, 23);
  ctx.lineTo(44, 28);
  ctx.quadraticCurveTo(32, 20, 20, 28);
  ctx.closePath();
  ctx.fillStyle = '#0b101b';
  ctx.fill();

  // LED headlights
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(19, 12, 5.5, 2.5);
  ctx.fillRect(39.5, 12, 5.5, 2.5);

  // Front roof battery & HVAC modules (sky blue + crisp framing)
  roundRect(ctx, 23, 33, 18, 22, 4);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Small green "Stromer" e-plug indicator on roof
  ctx.fillStyle = '#4ade80';
  ctx.beginPath();
  ctx.arc(32, 66, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Articulation bellows (Gelenk) with ribbed texture
  roundRect(ctx, 18, 86, 28, 14, 2);
  ctx.fillStyle = '#334155';
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.2;
  for (const y of [89, 92, 95, 98]) {
    ctx.beginPath();
    ctx.moveTo(19, y);
    ctx.lineTo(45, y);
    ctx.stroke();
  }

  // Rear section (SWU blue shell + white roof + battery pod)
  roundRect(ctx, 16, 98, 32, 46, 7);
  ctx.fillStyle = '#1d7ed6';
  ctx.fill();
  ctx.lineWidth = delayOutline ? 2 : 1.8;
  ctx.strokeStyle = delayOutline ?? '#bae6fd';
  ctx.stroke();

  roundRect(ctx, 19.5, 102, 25, 34, 4);
  ctx.fillStyle = '#f1f5f9';
  ctx.fill();

  roundRect(ctx, 23.5, 108, 17, 20, 3);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();
  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Rear dark glass & red brake lights
  roundRect(ctx, 21, 137, 22, 4.5, 2);
  ctx.fillStyle = '#0f172a';
  ctx.fill();
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(19, 142, 5.5, 2.2);
  ctx.fillRect(39.5, 142, 5.5, 2.2);

  return ctx.getImageData(0, 0, 64, 156);
}

/** Top-down 2D SWU Avenio M Tram (articulated multi-section tram in vibrant SWU emerald/blue & white). */
function drawTramModel(delayOutline?: string): ImageData {
  const [c, ctx] = makeCanvas(64, 168);

  if (delayOutline) {
    ctx.save();
    ctx.shadowColor = delayOutline;
    ctx.shadowBlur = 6;
    roundRect(ctx, 18, 10, 28, 148, 9);
    ctx.lineWidth = 6.5;
    ctx.strokeStyle = delayOutline;
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.36)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;
  roundRect(ctx, 18, 10, 28, 148, 9);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.restore();

  roundRect(ctx, 18, 10, 28, 148, 9);
  ctx.lineWidth = 2;
  ctx.strokeStyle = delayOutline ?? '#0d9488';
  ctx.stroke();

  // Vivid SWU emerald + blue side livery bands
  ctx.fillStyle = '#10b981';
  ctx.fillRect(19.5, 24, 4.5, 120);
  ctx.fillRect(40, 24, 4.5, 120);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(24, 28, 2, 112);
  ctx.fillRect(38, 28, 2, 112);

  // 3 articulation joints
  ctx.fillStyle = '#334155';
  ctx.fillRect(19, 49, 26, 5);
  ctx.fillRect(19, 82, 26, 5);
  ctx.fillRect(19, 115, 26, 5);

  // Front & rear dark cabs + headlights
  roundRect(ctx, 21, 13, 22, 12, 5);
  ctx.fillStyle = '#0b101b';
  ctx.fill();
  roundRect(ctx, 21, 143, 22, 12, 5);
  ctx.fillStyle = '#0b101b';
  ctx.fill();

  ctx.fillStyle = '#fef08a';
  ctx.fillRect(22, 10, 5, 2.5);
  ctx.fillRect(37, 10, 5, 2.5);

  // Roof pantograph diamond
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(32, 58);
  ctx.lineTo(39, 68);
  ctx.lineTo(32, 78);
  ctx.lineTo(25, 68);
  ctx.closePath();
  ctx.stroke();

  // Rear HVAC pod
  roundRect(ctx, 27, 94, 10, 14, 3);
  ctx.fillStyle = '#cbd5e1';
  ctx.fill();

  return ctx.getImageData(0, 0, 64, 168);
}

/** Top-down 2D DB ICE Highspeed Train (aerodynamic white bullet + iconic crimson DB stripe). */
function drawIceModel(delayOutline?: string): ImageData {
  const [c, ctx] = makeCanvas(64, 176);

  const traceBullet = () => {
    ctx.beginPath();
    ctx.moveTo(32, 8);
    ctx.quadraticCurveTo(47, 20, 47, 40);
    ctx.lineTo(47, 136);
    ctx.quadraticCurveTo(47, 156, 32, 168);
    ctx.quadraticCurveTo(17, 156, 17, 136);
    ctx.lineTo(17, 40);
    ctx.quadraticCurveTo(17, 20, 32, 8);
    ctx.closePath();
  };

  if (delayOutline) {
    ctx.save();
    ctx.shadowColor = delayOutline;
    ctx.shadowBlur = 6;
    traceBullet();
    ctx.lineWidth = 6.5;
    ctx.strokeStyle = delayOutline;
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.4)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  traceBullet();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  traceBullet();
  ctx.lineWidth = 2;
  ctx.strokeStyle = delayOutline ?? '#334155';
  ctx.stroke();

  // Iconic DB traffic-red side & spine stripes
  ctx.fillStyle = '#ec0016';
  ctx.fillRect(19, 32, 4.5, 112);
  ctx.fillRect(40.5, 32, 4.5, 112);
  ctx.fillRect(30.5, 28, 3, 120);

  // Subtle wagon couplings
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(19, 72, 26, 2.5);
  ctx.fillRect(19, 108, 26, 2.5);

  // Sweeping dark aerodynamic cockpit glass (nose + tail)
  ctx.beginPath();
  ctx.moveTo(32, 14);
  ctx.quadraticCurveTo(41, 21, 41, 30);
  ctx.lineTo(23, 30);
  ctx.quadraticCurveTo(23, 21, 32, 14);
  ctx.closePath();
  ctx.fillStyle = '#0b101b';
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(32, 162);
  ctx.quadraticCurveTo(40, 156, 40, 148);
  ctx.lineTo(24, 148);
  ctx.quadraticCurveTo(24, 156, 32, 162);
  ctx.closePath();
  ctx.fillStyle = '#1e293b';
  ctx.fill();

  return ctx.getImageData(0, 0, 64, 176);
}

/** Top-down 2D DB Regio RE/RB (bold traffic-red body, light-silver roof deck, white door accents). */
function drawRegioModel(delayOutline?: string): ImageData {
  const [c, ctx] = makeCanvas(64, 160);

  if (delayOutline) {
    ctx.save();
    ctx.shadowColor = delayOutline;
    ctx.shadowBlur = 6;
    roundRect(ctx, 17, 10, 30, 140, 9);
    ctx.lineWidth = 6.5;
    ctx.strokeStyle = delayOutline;
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.36)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;
  roundRect(ctx, 17, 10, 30, 140, 9);
  ctx.fillStyle = '#dc2626';
  ctx.fill();
  ctx.restore();

  roundRect(ctx, 17, 10, 30, 140, 9);
  ctx.lineWidth = 2;
  ctx.strokeStyle = delayOutline ?? '#7f1d1d';
  ctx.stroke();

  // Light silver roof deck
  roundRect(ctx, 21.5, 24, 21, 112, 4);
  ctx.fillStyle = '#e2e8f0';
  ctx.fill();

  // White door edge markers
  ctx.fillStyle = '#ffffff';
  for (const y of [42, 64, 96, 118]) {
    ctx.fillRect(17.5, y, 2.5, 8);
    ctx.fillRect(44, y, 2.5, 8);
  }

  // Coupling joint
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(18, 78, 28, 4.5);

  // Front & rear dark windshields
  roundRect(ctx, 21, 13, 22, 10, 4);
  ctx.fillStyle = '#0b101b';
  ctx.fill();
  roundRect(ctx, 21, 137, 22, 10, 4);
  ctx.fillStyle = '#0b101b';
  ctx.fill();

  return ctx.getImageData(0, 0, 64, 160);
}

/** Top-down 2D FlixBus Fernbus (vivid FlixBus lime green + bold orange accents). */
function drawCoachModel(delayOutline?: string): ImageData {
  const [c, ctx] = makeCanvas(64, 126);

  if (delayOutline) {
    ctx.save();
    ctx.shadowColor = delayOutline;
    ctx.shadowBlur = 6;
    roundRect(ctx, 16, 10, 32, 106, 10);
    ctx.lineWidth = 6.5;
    ctx.strokeStyle = delayOutline;
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,0.34)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetY = 2;
  roundRect(ctx, 16, 10, 32, 106, 10);
  ctx.fillStyle = '#73d700';
  ctx.fill();
  ctx.restore();

  roundRect(ctx, 16, 10, 32, 106, 10);
  ctx.lineWidth = 2;
  ctx.strokeStyle = delayOutline ?? '#3f6212';
  ctx.stroke();

  // Bold orange FlixBus side stripes
  ctx.fillStyle = '#ff6b00';
  ctx.fillRect(18, 30, 3.5, 70);
  ctx.fillRect(42.5, 30, 3.5, 70);

  // Panoramic dark windshield
  roundRect(ctx, 20, 13, 24, 13, 5);
  ctx.fillStyle = '#0b101b';
  ctx.fill();

  // Roof AC unit
  roundRect(ctx, 24, 38, 16, 48, 4);
  ctx.fillStyle = '#d9f99d';
  ctx.fill();
  ctx.strokeStyle = '#65a30d';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  return ctx.getImageData(0, 0, 64, 126);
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

  const registerModel = (key: string, draw: (outline?: string) => ImageData) => {
    add(key, draw(), { pixelRatio: 2 });
    add(`${key}-amber`, draw('#f59e0b'), { pixelRatio: 2 });
    add(`${key}-red`, draw('#e11d48'), { pixelRatio: 2 });
  };
  registerModel('model-bus', drawBusModel);
  registerModel('model-tram', drawTramModel);
  registerModel('model-ice', drawIceModel);
  registerModel('model-regio', drawRegioModel);
  registerModel('model-coach', drawCoachModel);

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

/**
 * Pure geometry builder generating realistic multi-part 3D extruded vehicles
 * (articulated SWU eCitaro G "Stromer", SWU Avenio Tram, DB ICE, DB Regio, FlixBus)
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
    const rad = (v.bearing * Math.PI) / 180;
    const sinB = Math.sin(rad);
    const cosB = Math.cos(rad);

    const addBox = (
      fwdCenter: number,
      lenM: number,
      widM: number,
      base: number,
      height: number,
      color: string
    ) => {
      const hL = lenM / 2;
      const hW = widM / 2;
      const pts: [number, number][] = [
        [fwdCenter + hL, -hW],
        [fwdCenter + hL, hW],
        [fwdCenter - hL, hW],
        [fwdCenter - hL, -hW],
        [fwdCenter + hL, -hW],
      ];
      const ring = pts.map(([fwd, right]) => {
        const dxM = fwd * sinB + right * cosB;
        const dyM = fwd * cosB - right * sinB;
        return [v.lon + dxM / M_PER_LON, v.lat + dyM / M_PER_LAT] as [number, number];
      });
      features.push({
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [ring] },
        properties: { id: v.id, color, base, height },
      });
    };

    const delayColor = v.delaySec >= 360 ? '#e11d48' : v.delaySec >= 180 ? '#f59e0b' : null;

    if (v.mode === 'bus') {
      // SWU Mercedes-Benz eCitaro G "Stromer" (18.2m articulated: front 10.4m + bellows 1.2m + rear 6.4m)
      const W = 2.6;
      if (delayColor) addBox(0, 18.8, W + 0.7, 0.05, 0.34, delayColor);

      // Front section (fwd +3.7m, len 10.4m)
      addBox(3.7, 10.2, W, 0.32, 0.72, '#64748b'); // grey skirt
      addBox(3.7, 10.4, W, 0.72, 1.42, '#f1f5f9'); // white lower body
      addBox(3.7, 10.3, W + 0.03, 1.42, 2.68, '#0b101b'); // panoramic dark glass band
      addBox(3.7, 10.4, W, 2.68, 3.02, '#f8fafc'); // white roof
      addBox(3.5, 8.2, W - 0.5, 3.02, 3.36, '#38bdf8'); // sky-blue eCitaro roof battery pod
      addBox(8.65, 0.75, W + 0.06, 0.35, 2.95, '#1d7ed6'); // iconic SWU blue front mask
      addBox(4.0, 4.2, W + 0.06, 0.72, 2.52, '#1d7ed6'); // blue "Stromer" side graphic panel

      // Accordion bellows (Gelenk) at fwd -2.1m
      addBox(-2.1, 1.25, W - 0.12, 0.45, 2.86, '#3f4750');

      // Rear section (fwd -5.9m, len 6.4m)
      addBox(-5.9, 6.4, W, 0.32, 0.72, '#64748b');
      addBox(-5.9, 6.4, W, 0.72, 1.42, '#f1f5f9');
      addBox(-5.9, 6.3, W + 0.03, 1.42, 2.68, '#0b101b');
      addBox(-5.9, 6.4, W, 2.68, 3.02, '#f8fafc');
      addBox(-5.8, 4.6, W - 0.5, 3.02, 3.34, '#38bdf8');
      addBox(-8.9, 0.55, W + 0.05, 0.35, 2.88, '#1d7ed6'); // blue rear corner
    } else if (v.mode === 'tram') {
      // SWU Avenio M Tram (30m articulated 3-module tram in white + emerald/SWU blue)
      const W = 2.5;
      if (delayColor) addBox(0, 31.2, W + 0.7, 0.05, 0.34, delayColor);

      for (const center of [10.0, 0, -10.0]) {
        addBox(center, 9.1, W, 0.3, 1.3, '#f8fafc'); // white body
        addBox(center, 9.1, W + 0.04, 1.05, 1.45, '#10b981'); // SWU emerald livery stripe
        addBox(center, 9.0, W + 0.03, 1.45, 2.85, '#0b101b'); // dark window band
        addBox(center, 9.1, W, 2.85, 3.35, '#f1f5f9'); // white roof
        addBox(center, 6.2, W - 0.6, 3.35, 3.78, '#0284c7'); // blue roof HVAC / pantograph deck
      }
      // 2 articulation bellows
      addBox(5.0, 1.0, W - 0.15, 0.45, 3.2, '#334155');
      addBox(-5.0, 1.0, W - 0.15, 0.45, 3.2, '#334155');
    } else if (v.mode === 'highspeed_rail') {
      // DB ICE Highspeed (62m white body + iconic crimson stripe + dark windows + tapered roof)
      const W = 3.05;
      if (delayColor) addBox(0, 63.4, W + 0.8, 0.05, 0.36, delayColor);

      addBox(0, 62.0, W, 0.4, 1.22, '#f8fafc'); // white lower hull
      addBox(0, 60.5, W + 0.06, 1.22, 1.62, '#ec0016'); // iconic DB crimson stripe
      addBox(0, 58.0, W + 0.04, 1.62, 2.75, '#0b101b'); // continuous dark glass
      addBox(0, 56.0, W - 0.15, 2.75, 3.78, '#ffffff'); // aerodynamic white roof
      addBox(0, 48.0, W - 0.8, 3.78, 4.18, '#e2e8f0'); // upper roof fairing
      // Dark nose/tail cab tips
      addBox(29.8, 2.4, W - 0.35, 1.2, 2.95, '#0b101b');
      addBox(-29.8, 2.4, W - 0.35, 1.2, 2.95, '#0b101b');
    } else if (v.mode === 'regional_rail') {
      // DB Regio RE/RB (44m traffic-red body + dark window band + silver roof)
      const W = 3.0;
      if (delayColor) addBox(0, 45.2, W + 0.8, 0.05, 0.36, delayColor);

      for (const center of [11.2, -11.2]) {
        addBox(center, 21.0, W, 0.4, 1.5, '#dc2626'); // DB traffic red
        addBox(center, 20.8, W + 0.04, 1.5, 2.85, '#0b101b'); // dark windows
        addBox(center, 21.0, W, 2.85, 3.65, '#dc2626'); // upper red frame
        addBox(center, 19.6, W - 0.35, 3.65, 4.15, '#e2e8f0'); // silver roof deck
      }
      addBox(0, 1.4, W - 0.25, 0.55, 3.55, '#1e293b'); // coupling
    } else {
      // FlixBus Fernbus (14m vivid lime + orange accent + dark windows)
      const W = 2.6;
      if (delayColor) addBox(0, 14.8, W + 0.7, 0.05, 0.34, delayColor);

      addBox(0, 14.0, W, 0.35, 1.45, '#73d700'); // vivid FlixBus lime
      addBox(0, 14.05, W + 0.05, 1.2, 1.55, '#ff6b00'); // orange accent belt
      addBox(0, 13.8, W + 0.03, 1.55, 2.85, '#0b101b'); // panoramic dark glass
      addBox(0, 14.0, W, 2.85, 3.45, '#73d700'); // lime roof
      addBox(-0.5, 8.5, W - 0.6, 3.45, 3.85, '#d9f99d'); // AC unit
    }
  }
  return features;
}
