import * as THREE from 'three';
import type { FlightOption, IFEChannel } from '../types';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureColorTex(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function configureDataTex(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates high-resolution PIA Boeing 777-300ER fuselage livery (color + bump)
 * Mapped cylindrically: U = circumference (0..1 around fuselage), V = length (0=nose, 1=tail)
 */
export function createPIAFuselageTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const W = 2048;
  const H = 1024;
  const [canvas, ctx] = createCanvas(W, H);
  const [bCanvas, bCtx] = createCanvas(W, H);

  // Base warm aviation porcelain white
  ctx.fillStyle = '#F5F4EE';
  ctx.fillRect(0, 0, W, H);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, W, H);

  // Note: Our fuselage UV has U = length (0 = nose, 1 = tail), V = circumferential angle
  // V = 0.0 is bottom belly, V = 0.25 is right side, V = 0.5 is top crown, V = 0.75 is left side, V = 1.0 is bottom belly

  // Metallic lower belly (warm champagne-titanium gray around V=0..0.16 and V=0.84..1.0)
  const bellyGradTop = ctx.createLinearGradient(0, 0, 0, H * 0.19);
  bellyGradTop.addColorStop(0, '#C5C8C4');
  bellyGradTop.addColorStop(0.75, '#D4D6D1');
  bellyGradTop.addColorStop(1, '#E7E6DF');
  ctx.fillStyle = bellyGradTop;
  ctx.fillRect(0, 0, W, H * 0.17);

  const bellyGradBot = ctx.createLinearGradient(0, H * 0.83, 0, H);
  bellyGradBot.addColorStop(0, '#E7E6DF');
  bellyGradBot.addColorStop(0.25, '#D4D6D1');
  bellyGradBot.addColorStop(1, '#C5C8C4');
  ctx.fillStyle = bellyGradBot;
  ctx.fillRect(0, H * 0.83, W, H * 0.17);

  // PIA Green & Champagne-Gold sweeping lower cheatline on both sides
  const drawSideStripe = (centerY: number, flip: number) => {
    ctx.save();
    // Deep Pakistan green flowing wave band
    ctx.beginPath();
    ctx.moveTo(W * 0.05, centerY + flip * 62);
    ctx.bezierCurveTo(
      W * 0.25,
      centerY + flip * 54,
      W * 0.65,
      centerY + flip * 46,
      W * 0.94,
      centerY - flip * 18,
    );
    ctx.lineTo(W * 0.94, centerY + flip * 24);
    ctx.bezierCurveTo(
      W * 0.65,
      centerY + flip * 74,
      W * 0.25,
      centerY + flip * 78,
      W * 0.05,
      centerY + flip * 76,
    );
    ctx.closePath();
    ctx.fillStyle = '#006B3F';
    ctx.fill();

    // Champagne-gold accent ribbon above the green band
    ctx.beginPath();
    ctx.moveTo(W * 0.055, centerY + flip * 55);
    ctx.bezierCurveTo(
      W * 0.25,
      centerY + flip * 47,
      W * 0.65,
      centerY + flip * 39,
      W * 0.94,
      centerY - flip * 25,
    );
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#C6A76A';
    ctx.stroke();

    // Aft Pakistan green tail-sweep transition
    ctx.beginPath();
    ctx.moveTo(W * 0.78, centerY + flip * 32);
    ctx.quadraticCurveTo(W * 0.88, centerY - flip * 40, W * 0.98, centerY - flip * 90);
    ctx.lineTo(W * 0.98, centerY + flip * 85);
    ctx.lineTo(W * 0.78, centerY + flip * 80);
    ctx.closePath();
    ctx.fillStyle = '#005A34';
    ctx.fill();

    ctx.restore();
  };

  // Left side (~V=0.75 -> y=768) and Right side (~V=0.25 -> y=256)
  drawSideStripe(H * 0.25, -1);
  drawSideStripe(H * 0.75, 1);

  // Subtle aircraft aluminum skin panel seams & circumferential frames
  ctx.strokeStyle = 'rgba(70, 82, 76, 0.12)';
  ctx.lineWidth = 1;
  bCtx.strokeStyle = '#686868';
  bCtx.lineWidth = 1.5;
  for (let x = 80; x < W - 40; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(x, 0);
    bCtx.lineTo(x, H);
    bCtx.stroke();
  }
  for (let y = 40; y < H; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Forward "PAKISTAN" wordmark + PIA Gold/Green emblem on both sides
  const drawBranding = (yCenter: number, mirrored: boolean) => {
    ctx.save();
    ctx.translate(W * 0.27, yCenter);
    if (mirrored) {
      ctx.scale(1, -1);
    }
    ctx.fillStyle = '#005832';
    ctx.font = '700 42px Archivo, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P A K I S T A N', 0, 0);

    // Subtle champagne gold underline
    ctx.fillStyle = '#C6A76A';
    ctx.fillRect(-140, 24, 280, 3);

    // Small registration aft of wing
    ctx.fillStyle = '#2B3A33';
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.fillText('AP-BHV · 777-300ER', W * 0.44, 14);
    ctx.restore();
  };

  drawBranding(H * 0.32, true);
  drawBranding(H * 0.68, false);

  // Passenger window line & aircraft doors on exterior skin
  const doorUs = [0.135, 0.285, 0.57, 0.72, 0.85];
  const drawSideWindowsAndDoors = (winY: number, doorDir: number) => {
    // Doors
    for (const u of doorUs) {
      const dx = u * W;
      ctx.save();
      ctx.strokeStyle = 'rgba(40, 56, 48, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(dx - 11, winY - 22, 22, 48);
      // Small door window
      ctx.fillStyle = '#18242B';
      ctx.beginPath();
      ctx.roundRect(dx - 4, winY - 12, 8, 12, 3);
      ctx.fill();
      ctx.restore();

      bCtx.strokeStyle = '#4a4a4a';
      bCtx.lineWidth = 2;
      bCtx.strokeRect(dx - 11, winY - 22, 22, 48);
    }

    // Passenger oval windows
    for (let u = 0.16; u <= 0.83; u += 0.0115) {
      const nearDoor = doorUs.some((d) => Math.abs(d - u) < 0.018);
      if (nearDoor) continue;
      const wx = u * W;
      // Metallic bezel
      ctx.fillStyle = '#B8BEB9';
      ctx.beginPath();
      ctx.roundRect(wx - 4.5, winY - 6.5, 9, 13, 4);
      ctx.fill();
      // Deep reflective glass
      ctx.fillStyle = '#111E28';
      ctx.beginPath();
      ctx.roundRect(wx - 3.4, winY - 5.3, 6.8, 10.6, 3);
      ctx.fill();
      // Tiny sky glint
      ctx.fillStyle = 'rgba(180, 220, 255, 0.38)';
      ctx.beginPath();
      ctx.roundRect(wx - 2.3, winY - 4.2 + (doorDir > 0 ? 0 : 3), 4.6, 3.2, 1.5);
      ctx.fill();

      bCtx.fillStyle = '#383838';
      bCtx.beginPath();
      bCtx.roundRect(wx - 4.5, winY - 6.5, 9, 13, 4);
      bCtx.fill();
    }
  };

  drawSideWindowsAndDoors(H * 0.255, -1);
  drawSideWindowsAndDoors(H * 0.745, 1);

  return {
    map: configureColorTex(canvas, maxAniso),
    bumpMap: configureDataTex(bCanvas, maxAniso),
  };
}

/**
 * Generates the iconic Pakistan International Airlines tailfin artwork
 * (Flowing Pakistan green flag, ivory hoist, champagne-gold crescent & star, PIA emblem)
 */
export function createPIATailTexture(maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(1024, 1024);

  // Rich forest-to-emerald Pakistan green gradient
  const grad = ctx.createLinearGradient(0, 0, 1024, 1024);
  grad.addColorStop(0, '#007344');
  grad.addColorStop(0.55, '#005A34');
  grad.addColorStop(1, '#003D23');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Flowing ivory white flag band along the leading edge
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(310, 0);
  ctx.bezierCurveTo(250, 340, 340, 660, 230, 1024);
  ctx.lineTo(0, 1024);
  ctx.closePath();
  ctx.fillStyle = '#F6F5EF';
  ctx.fill();

  // Champagne-gold flowing separator ribbon
  ctx.beginPath();
  ctx.moveTo(310, 0);
  ctx.bezierCurveTo(250, 340, 340, 660, 230, 1024);
  ctx.lineWidth = 22;
  ctx.strokeStyle = '#C6A76A';
  ctx.stroke();

  // Subtle flowing flag fabric highlights
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(320, 120);
  ctx.bezierCurveTo(560, 40, 760, 280, 1024, 190);
  ctx.lineTo(1024, 340);
  ctx.bezierCurveTo(760, 430, 560, 200, 300, 280);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Crescent & 5-pointed star in warm ivory-gold
  ctx.save();
  ctx.translate(645, 440);
  ctx.rotate(-0.22);

  // Outer circle of crescent
  ctx.fillStyle = '#F6F5EF';
  ctx.beginPath();
  ctx.arc(0, 0, 148, 0, Math.PI * 2);
  ctx.fill();

  // Cutout circle of crescent
  ctx.fillStyle = '#005B35';
  ctx.beginPath();
  ctx.arc(46, -24, 122, 0, Math.PI * 2);
  ctx.fill();

  // Five-pointed star
  ctx.fillStyle = '#DFC48A';
  ctx.translate(82, -52);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 44 : 18;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // PIA Gold tail mark near base
  ctx.fillStyle = '#DFC48A';
  ctx.font = '700 84px Archivo, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PIA', 620, 825);

  // Rudder hinge seam
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(760, 0);
  ctx.lineTo(790, 1024);
  ctx.stroke();

  return configureColorTex(canvas, maxAniso);
}

/**
 * Generates quilted stitched leather texture + bump for PIA Business Class seats
 */
export function createBusinessLeatherTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const S = 512;
  const [canvas, ctx] = createCanvas(S, S);
  const [bCanvas, bCtx] = createCanvas(S, S);

  // Rich forest-obsidian leather base
  ctx.fillStyle = '#183428';
  ctx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, S, S);

  // Micro leather pebble grain
  for (let i = 0; i < 6500; i++) {
    const x = (i * 197) % S;
    const y = (i * 353 + Math.floor(i / 50) * 19) % S;
    const bright = (i % 7) - 3;
    ctx.fillStyle = bright > 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = bright > 0 ? '#969696' : '#767676';
    bCtx.fillRect(x, y, 2, 2);
  }

  // Subtle champagne-gold diamond quilting & seam indentations
  const step = 64;
  ctx.strokeStyle = 'rgba(198, 167, 106, 0.34)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  bCtx.strokeStyle = '#484848';
  bCtx.lineWidth = 4;

  for (let i = -S; i < S * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + S, S);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, S);
    ctx.lineTo(i + S, 0);
    ctx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(i, 0);
    bCtx.lineTo(i + S, S);
    bCtx.stroke();

    bCtx.beginPath();
    bCtx.moveTo(i, S);
    bCtx.lineTo(i + S, 0);
    bCtx.stroke();
  }

  return {
    map: configureColorTex(canvas, maxAniso, 2, 2),
    bumpMap: configureDataTex(bCanvas, maxAniso, 2, 2),
  };
}

/**
 * Generates realistic woven aviation upholstery texture + bump for Economy & Executive Economy
 */
export function createCabinFabricTextures(
  baseHex: string,
  accentHex: string,
  maxAniso: number,
): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const S = 256;
  const [canvas, ctx] = createCanvas(S, S);
  const [bCanvas, bCtx] = createCanvas(S, S);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, S, S);

  // Woven herringbone textile threads
  for (let y = 0; y < S; y += 4) {
    for (let x = 0; x < S; x += 4) {
      const diag = ((x + y) >> 2) % 4;
      ctx.fillStyle =
        diag === 0
          ? 'rgba(255,255,255,0.06)'
          : diag === 2
            ? 'rgba(0,0,0,0.09)'
            : 'rgba(0,0,0,0.02)';
      ctx.fillRect(x, y, 4, 2);

      bCtx.fillStyle = diag === 0 ? '#a8a8a8' : diag === 2 ? '#5c5c5c' : '#808080';
      bCtx.fillRect(x, y, 4, 2);
    }
  }

  // Subtle gold/emerald aviation thread flecks
  ctx.fillStyle = accentHex;
  ctx.globalAlpha = 0.28;
  for (let y = 8; y < S; y += 32) {
    for (let x = 8; x < S; x += 24) {
      ctx.fillRect(x + ((y / 32) % 2) * 12, y, 6, 2);
    }
  }
  ctx.globalAlpha = 1;

  return {
    map: configureColorTex(canvas, maxAniso, 3, 3),
    bumpMap: configureDataTex(bCanvas, maxAniso, 3, 3),
  };
}

/**
 * Generates woven PIA cabin carpet texture
 */
export function createCarpetTexture(maxAniso: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const S = 512;
  const [canvas, ctx] = createCanvas(S, S);
  const [bCanvas, bCtx] = createCanvas(S, S);

  ctx.fillStyle = '#182A24';
  ctx.fillRect(0, 0, S, S);
  bCtx.fillStyle = '#7c7c7c';
  bCtx.fillRect(0, 0, S, S);

  // Subtle woven tuft texture
  for (let y = 0; y < S; y += 4) {
    for (let x = 0; x < S; x += 4) {
      const v = ((x * 13 + y * 29) % 11) / 11;
      ctx.fillStyle =
        v > 0.65
          ? 'rgba(198,167,106,0.08)'
          : v < 0.3
            ? 'rgba(0,0,0,0.16)'
            : 'rgba(255,255,255,0.03)';
      ctx.fillRect(x, y, 3, 3);
      bCtx.fillStyle = v > 0.5 ? '#969696' : '#646464';
      bCtx.fillRect(x, y, 3, 3);
    }
  }

  // Longitudinal subtle champagne pinstripe woven into carpet
  ctx.fillStyle = 'rgba(198, 167, 106, 0.22)';
  ctx.fillRect(28, 0, 3, S);
  ctx.fillRect(S - 31, 0, 3, S);

  return {
    map: configureColorTex(canvas, maxAniso, 6, 48),
    bumpMap: configureDataTex(bCanvas, maxAniso, 6, 48),
  };
}

/**
 * Generates ivory architectural cabin bulkhead texture with subtle PIA crest
 */
export function createBulkheadTexture(maxAniso: number): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 512);

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#EBE8DF');
  grad.addColorStop(0.65, '#DEDAD0');
  grad.addColorStop(1, '#CFCBC0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle fine vertical architectural ribbing
  ctx.strokeStyle = 'rgba(0, 69, 43, 0.06)';
  ctx.lineWidth = 2;
  for (let x = 0; x < 512; x += 16) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  // Deep forest green horizontal trim band + champagne gold inlay
  ctx.fillStyle = '#005A34';
  ctx.fillRect(0, 396, 512, 16);
  ctx.fillStyle = '#C6A76A';
  ctx.fillRect(0, 392, 512, 4);

  // PIA minimalist emblem on bulkhead center
  ctx.save();
  ctx.translate(256, 200);
  ctx.strokeStyle = '#C6A76A';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#006B3F';
  ctx.font = '700 40px Archivo, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PIA', 0, -4);

  ctx.fillStyle = '#8F7645';
  ctx.font = '600 12px Manrope, Arial, sans-serif';
  ctx.fillText('GREAT PEOPLE TO FLY WITH', 0, 28);
  ctx.restore();

  return configureColorTex(canvas, maxAniso);
}

/**
 * Live interactive 3D Seatback In-Flight Entertainment (IFE) screen renderer
 */
export class IFEScreenRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly texture: THREE.CanvasTexture;
  private channel: IFEChannel = 'flight_map';
  private flight: FlightOption | null = null;
  private seatLabel = '32A';
  private progress = 0.42;

  constructor(maxAniso: number) {
    const [canvas, ctx] = createCanvas(512, 320);
    this.canvas = canvas;
    this.ctx = ctx;
    this.texture = configureColorTex(canvas, maxAniso);
    this.render();
  }

  updateConfig(params: {
    channel?: IFEChannel;
    flight?: FlightOption;
    seatLabel?: string;
    progress?: number;
  }): void {
    if (params.channel) this.channel = params.channel;
    if (params.flight) this.flight = params.flight;
    if (params.seatLabel) this.seatLabel = params.seatLabel;
    if (params.progress !== undefined) this.progress = params.progress;
    this.render();
  }

  render(): void {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    const origin = this.flight?.origin ?? 'ISB';
    const dest = this.flight?.destination ?? 'LHR';
    const flightNo = this.flight?.flightNumber ?? 'PK-785';

    // Dark emerald-obsidian screen backdrop
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#091812');
    bg.addColorStop(1, '#0F261D');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Top status bar
    ctx.fillStyle = 'rgba(0, 107, 63, 0.35)';
    ctx.fillRect(0, 0, W, 40);
    ctx.fillStyle = '#C6A76A';
    ctx.font = '700 16px Archivo, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('PIA STUDIO', 18, 25);

    ctx.fillStyle = '#E8E6DC';
    ctx.font = '500 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${flightNo} · ${origin} → ${dest}`, W / 2, 25);

    ctx.fillStyle = '#C6A76A';
    ctx.textAlign = 'right';
    ctx.fillText(`SEAT ${this.seatLabel}`, W - 18, 25);

    if (this.channel === 'flight_map') {
      // Grid lines
      ctx.strokeStyle = 'rgba(198, 167, 106, 0.1)';
      ctx.lineWidth = 1;
      for (let x = 32; x < W; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 42);
        ctx.lineTo(x, 236);
        ctx.stroke();
      }
      for (let y = 64; y < 236; y += 44) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Stylized Eurasian landmass silhouette
      ctx.fillStyle = 'rgba(0, 107, 63, 0.24)';
      ctx.beginPath();
      ctx.moveTo(60, 110);
      ctx.quadraticCurveTo(180, 68, 300, 95);
      ctx.quadraticCurveTo(410, 118, 468, 178);
      ctx.lineTo(430, 224);
      ctx.quadraticCurveTo(260, 210, 82, 184);
      ctx.closePath();
      ctx.fill();

      // Great-circle flight path from origin (right-lower) to dest (left-upper)
      const p0 = { x: 420, y: 185 };
      const cp = { x: 255, y: 74 };
      const p1 = { x: 96, y: 122 };

      ctx.strokeStyle = 'rgba(246, 245, 239, 0.25)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.quadraticCurveTo(cp.x, cp.y, p1.x, p1.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Flown golden arc
      const t = this.progress;
      const ax = (1 - t) * (1 - t) * p0.x + 2 * (1 - t) * t * cp.x + t * t * p1.x;
      const ay = (1 - t) * (1 - t) * p0.y + 2 * (1 - t) * t * cp.y + t * t * p1.y;

      ctx.strokeStyle = '#C6A76A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      for (let s = 0.05; s <= t; s += 0.05) {
        const sx = (1 - s) * (1 - s) * p0.x + 2 * (1 - s) * s * cp.x + s * s * p1.x;
        const sy = (1 - s) * (1 - s) * p0.y + 2 * (1 - s) * s * cp.y + s * s * p1.y;
        ctx.lineTo(sx, sy);
      }
      ctx.lineTo(ax, ay);
      ctx.stroke();

      // Airport nodes
      const drawNode = (x: number, y: number, code: string) => {
        ctx.fillStyle = '#006B3F';
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#F6F5EF';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#F6F5EF';
        ctx.font = '700 14px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(code, x, y + 22);
      };
      drawNode(p0.x, p0.y, origin);
      drawNode(p1.x, p1.y, dest);

      // Aircraft marker
      ctx.fillStyle = '#F6F5EF';
      ctx.beginPath();
      ctx.arc(ax, ay, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#C6A76A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ax, ay, 11, 0, Math.PI * 2);
      ctx.stroke();

      // Telemetry strip
      ctx.fillStyle = 'rgba(8, 16, 13, 0.85)';
      ctx.fillRect(16, 236, W - 32, 42);
      ctx.strokeStyle = 'rgba(198, 167, 106, 0.35)';
      ctx.strokeRect(16, 236, W - 32, 42);

      const metrics = [
        ['ALTITUDE', '38,000 FT'],
        ['GROUND SPD', '512 KTS'],
        ['REMAINING', '4h 12m'],
        ['DEMO ETA', '16:05 GMT'],
      ];
      metrics.forEach(([label, val], idx) => {
        const mx = 34 + idx * 118;
        ctx.fillStyle = '#8FA199';
        ctx.font = '600 9px Manrope, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(label, mx, 251);
        ctx.fillStyle = '#F6F5EF';
        ctx.font = '600 13px "JetBrains Mono", monospace';
        ctx.fillText(val, mx, 269);
      });
    } else {
      const titles: Record<Exclude<IFEChannel, 'flight_map'>, { heading: string; cards: [string, string][] }> = {
        pakistani_movies: {
          heading: 'Pakistani Cinema Collection',
          cards: [
            ['Karakoram Horizons', 'Documentary · 1h 48m'],
            ['Lahore Heritage', 'Drama · 2h 06m'],
            ['Indus Echoes', 'Classic · 1h 54m'],
          ],
        },
        international_movies: {
          heading: 'International Releases',
          cards: [
            ['Altitude Zero', 'Aviation Thriller · 2h 12m'],
            ['Meridian Crossing', 'Sci-Fi · 1h 58m'],
            ['The Cartographer', 'Drama · 2h 04m'],
          ],
        },
        music: {
          heading: 'Coke Studio & Sufi Audio',
          cards: [
            ['Sufi Acoustic Sessions', '18 Tracks · Lossless'],
            ['Classical Raga Evening', '12 Tracks · Instrumental'],
            ['Calm Cabin Ambient', '60m Relaxation Mix'],
          ],
        },
        travel_info: {
          heading: `Arrival Guide · ${dest}`,
          cards: [
            ['Terminal & Transfers', 'Express Rail & Taxis'],
            ['Local Weather (Demo)', '14°C · Partly Cloudy'],
            ['PIA Connecting Gates', 'Check Gate Monitors'],
          ],
        },
      };

      const data = titles[this.channel];
      ctx.fillStyle = '#F6F5EF';
      ctx.font = '700 20px Archivo, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(data.heading, 24, 78);

      data.cards.forEach(([title, sub], i) => {
        const cx = 24 + i * 158;
        const cy = 98;
        ctx.fillStyle = i === 0 ? 'rgba(0, 107, 63, 0.45)' : 'rgba(255, 255, 255, 0.06)';
        ctx.beginPath();
        ctx.roundRect(cx, cy, 146, 152, 10);
        ctx.fill();
        ctx.strokeStyle = i === 0 ? '#C6A76A' : 'rgba(255,255,255,0.14)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Thumbnail art strip
        const tGrad = ctx.createLinearGradient(cx, cy, cx + 146, cy + 84);
        tGrad.addColorStop(0, i === 0 ? '#006B3F' : '#1E3A2F');
        tGrad.addColorStop(1, i === 0 ? '#C6A76A' : '#101F1A');
        ctx.fillStyle = tGrad;
        ctx.beginPath();
        ctx.roundRect(cx + 8, cy + 8, 130, 76, 6);
        ctx.fill();

        ctx.fillStyle = '#F6F5EF';
        ctx.font = '600 12px Manrope, sans-serif';
        ctx.fillText(title, cx + 10, cy + 108);
        ctx.fillStyle = '#9BB0A7';
        ctx.font = '400 10px Manrope, sans-serif';
        ctx.fillText(sub, cx + 10, cy + 128);
      });
    }

    // Bottom category bar
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, H - 30, W, 30);
    const tabs: Array<[IFEChannel, string]> = [
      ['flight_map', 'MAP'],
      ['pakistani_movies', 'PAKISTAN'],
      ['international_movies', 'WORLD'],
      ['music', 'MUSIC'],
      ['travel_info', 'INFO'],
    ];
    tabs.forEach(([key, label], idx) => {
      const tx = 54 + idx * 101;
      ctx.fillStyle = this.channel === key ? '#C6A76A' : '#85968E';
      ctx.font = this.channel === key ? '700 11px Archivo, sans-serif' : '500 11px Manrope, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(label, tx, H - 11);
    });

    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
