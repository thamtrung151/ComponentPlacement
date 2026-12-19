import * as THREE from 'three';
import type { ComponentItem } from '../pcb/types';

export type ComponentVisualFamily =
  | 'resistor'
  | 'capacitor'
  | 'inductor'
  | 'diode'
  | 'led'
  | 'qfn'
  | 'soic'
  | 'sot'
  | 'crystal'
  | 'connector'
  | 'testpoint'
  | 'generic';

export interface ComponentDimensions {
  family: ComponentVisualFamily;
  length: number; // X axis (mm) at rot=0
  width: number;  // Y axis (mm) at rot=0
  height: number; // Z height (mm)
  polarized: boolean;
}

const CHIP_CODES: Record<string, [number, number, number]> = {
  '0201': [0.6, 0.3, 0.25],
  '0402': [1.0, 0.5, 0.36],
  '0603': [1.6, 0.8, 0.48],
  '0805': [2.0, 1.25, 0.6],
  '1206': [3.2, 1.6, 0.65],
  '1210': [3.2, 2.5, 0.75],
  '1812': [4.5, 3.2, 0.85],
  '2010': [5.0, 2.5, 0.75],
  '2512': [6.3, 3.2, 0.8],
};

function parseExplicitLW(fp: string): { l: number; w: number } | null {
  const m = fp.match(/L(\d+(?:\.\d+)?)\s*[-_xX]\s*W(\d+(?:\.\d+)?)/i);
  if (m) {
    const l = Number(m[1]);
    const w = Number(m[2]);
    if (l > 0.2 && w > 0.2 && l < 80 && w < 80) {
      return { l, w };
    }
  }
  const m2 = fp.match(/(\d+(?:\.\d+)?)\s*[xX]\s*(\d+(?:\.\d+)?)\s*mm/i);
  if (m2) {
    const l = Number(m2[1]);
    const w = Number(m2[2]);
    if (l > 0.2 && w > 0.2 && l < 80 && w < 80) {
      return { l, w };
    }
  }
  return null;
}

function formatDim(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, '');
}

/**
 * Formats a concise human-readable package / size label for hover tooltips and soldering HUD,
 * e.g. "0402", "0603", "QFN-88 9x9mm", "WSON-8 6x5mm", "2.0x1.6mm", "0.5mm".
 */
export function formatCompactPackageSize(
  item: ComponentItem,
  dims?: ComponentDimensions
): string {
  const d = dims ?? inferComponentDimensions(item);
  const fp = item.footprint.toUpperCase();

  // Standard 2-pin SMD chip size codes (0201, 0402, 0603, 0805, 1206, ...)
  for (const code of Object.keys(CHIP_CODES)) {
    const re = new RegExp(`(^|[^0-9])${code}([^0-9]|$)`);
    if (re.test(fp)) {
      return code;
    }
  }

  if (d.family === 'testpoint') {
    return `${formatDim(d.length)}mm`;
  }

  // Named IC packages with explicit dimensions (handle underscore separators like QFN-88_L9.0)
  const pkgMatch = fp.match(
    /(?:^|[^A-Z0-9])(WQFN-\d+|QFN-\d+|WSON-\d+|X2SON-\d+|DFN-\d+|SOIC-\d+|SOP-\d+|SSOP-\d+|TSSOP-\d+|MSOP-\d+|LQFP-\d+|TQFP-\d+|SOT-223|SOT-23(?:-\d+)?|SOT-89|SOD-\d+|SMA|SMB|SMC|BGA-\d+)(?=$|[^A-Z0-9])/
  );
  if (pkgMatch) {
    const name = pkgMatch[1];
    if (name.startsWith('SOT-') || name.startsWith('SOD-') || name === 'SMA' || name === 'SMB' || name === 'SMC') {
      return name;
    }
    return `${name} ${formatDim(d.length)}x${formatDim(d.width)}mm`;
  }

  return `${formatDim(d.length)}x${formatDim(d.width)}mm`;
}

export function inferComponentDimensions(item: ComponentItem): ComponentDimensions {
  const raw = inferRawDimensions(item);

  // Align rectangular multi-pin package aspect ratio with actual Pad 1 offset if library drew L along Y
  if (
    item.pad1X !== undefined &&
    item.pad1Y !== undefined &&
    Math.abs(raw.length - raw.width) > 0.15 &&
    raw.family !== 'resistor' &&
    raw.family !== 'capacitor' &&
    raw.family !== 'testpoint'
  ) {
    const dx = item.pad1X - item.x;
    const dy = item.pad1Y - item.y;
    const rad = (-item.rotation * Math.PI) / 180;
    const lx = Math.abs(dx * Math.cos(rad) - dy * Math.sin(rad));
    const ly = Math.abs(dx * Math.sin(rad) + dy * Math.cos(rad));
    const wantsSwap =
      (raw.length > raw.width && ly > lx * 1.12 && ly > raw.width * 0.48) ||
      (raw.width > raw.length && lx > ly * 1.12 && lx > raw.length * 0.48);
    if (wantsSwap) {
      return { ...raw, length: raw.width, width: raw.length };
    }
  }

  return raw;
}

function inferRawDimensions(item: ComponentItem): ComponentDimensions {
  const fp = item.footprint.toUpperCase();
  const des = item.designator.toUpperCase();
  const val = item.value.toUpperCase();
  const lw = parseExplicitLW(item.footprint);

  // Test Points
  if (fp.includes('TEST-POINT') || fp.includes('TESTPOINT') || /^TP\d*/.test(des)) {
    const dMatch = fp.match(/(\d+(?:\.\d+)?)\s*MM/i);
    const d = dMatch ? Math.max(0.45, Math.min(2.5, Number(dMatch[1]))) : 0.6;
    return { family: 'testpoint', length: d, width: d, height: 0.09, polarized: false };
  }

  // Crystals / Oscillators
  if (fp.includes('OSC') || fp.includes('XTAL') || fp.includes('CRYSTAL') || /^[XY]\d+/.test(des)) {
    return {
      family: 'crystal',
      length: lw?.l ?? 3.2,
      width: lw?.w ?? 2.5,
      height: 0.72,
      polarized: true,
    };
  }

  // Connectors / Headers / USB / Board-to-Board
  if (
    fp.includes('CONN') ||
    fp.includes('USB') ||
    fp.includes('FPC') ||
    fp.includes('HDR') ||
    fp.includes('HEADER') ||
    fp.includes('JST') ||
    /^J\d+/.test(des) ||
    /^CN\d+/.test(des)
  ) {
    let l = lw?.l ?? 0;
    let w = lw?.w ?? 0;
    if (!l || !w) {
      // Infer accurate footprint span from Pad 1 offset relative to component center
      if (item.pad1X !== undefined && item.pad1Y !== undefined) {
        const rad = (-item.rotation * Math.PI) / 180;
        const dxW = item.pad1X - item.x;
        const dyW = item.pad1Y - item.y;
        const lx = Math.abs(dxW * Math.cos(rad) - dyW * Math.sin(rad));
        const ly = Math.abs(dxW * Math.sin(rad) + dyW * Math.cos(rad));
        l = Math.max(2.0, lx * 2 + 0.8);
        w = Math.max(1.8, ly * 2 + 0.8);
      } else {
        l = Math.max(2.8, Math.min(14, item.pins * 0.35));
        w = 3.2;
      }
    }
    const hMatch = fp.match(/-H(\d{2})\b/);
    const h = hMatch ? Math.min(3.5, Math.max(0.8, Number(hMatch[1]) * 0.08)) : 1.45;
    return { family: 'connector', length: l, width: w, height: h, polarized: true };
  }

  // Power & SMD Inductors
  if (fp.includes('IND') || /^L\d+/.test(des)) {
    if (lw) {
      return {
        family: 'inductor',
        length: lw.l,
        width: lw.w,
        height: Math.min(2.2, Math.max(0.8, Math.min(lw.l, lw.w) * 0.58)),
        polarized: false,
      };
    }
    for (const [code, dims] of Object.entries(CHIP_CODES)) {
      if (fp.includes(code)) {
        return { family: 'inductor', length: dims[0], width: dims[1], height: dims[2] * 1.25, polarized: false };
      }
    }
    return { family: 'inductor', length: 2.0, width: 1.6, height: 1.0, polarized: false };
  }

  // QFN / WQFN / WSON / X2SON / DFN / BGA / LGA
  if (
    fp.includes('QFN') ||
    fp.includes('WSON') ||
    fp.includes('SON') ||
    fp.includes('DFN') ||
    fp.includes('BGA') ||
    fp.includes('LGA')
  ) {
    const l = lw?.l ?? Math.max(1.2, Math.sqrt(Math.max(4, item.pins)) * 0.85);
    const w = lw?.w ?? l;
    const h = l <= 1.5 ? 0.42 : l <= 3.5 ? 0.72 : 0.9;
    return { family: 'qfn', length: l, width: w, height: h, polarized: true };
  }

  // SOT packages
  if (fp.includes('SOT-223') || fp.includes('SOT223')) {
    return { family: 'sot', length: lw?.l ?? 6.5, width: lw?.w ?? 3.5, height: 1.55, polarized: true };
  }
  if (fp.includes('SOT-23') || fp.includes('SOT23') || fp.includes('SOT-323')) {
    return { family: 'sot', length: lw?.l ?? 2.9, width: lw?.w ?? 1.6, height: 1.0, polarized: true };
  }
  if (fp.includes('SOT-89') || fp.includes('SOT89')) {
    return { family: 'sot', length: lw?.l ?? 4.5, width: lw?.w ?? 2.5, height: 1.4, polarized: true };
  }

  // SOIC / SOP / SSOP / TSSOP / MSOP / QFP
  if (
    fp.includes('SOIC') ||
    fp.includes('SOP') ||
    fp.includes('SSOP') ||
    fp.includes('MSOP') ||
    fp.includes('QFP')
  ) {
    const l = lw?.l ?? Math.max(3.0, (item.pins / 2) * 0.65);
    const w = lw?.w ?? 3.9;
    return { family: 'soic', length: l, width: w, height: 1.25, polarized: true };
  }

  // LEDs & Diodes
  if (fp.includes('LED') || val.includes('LED') || /^LED\d*/.test(des)) {
    for (const [code, dims] of Object.entries(CHIP_CODES)) {
      if (fp.includes(code)) {
        return { family: 'led', length: dims[0], width: dims[1], height: dims[2] * 1.15, polarized: true };
      }
    }
    return { family: 'led', length: lw?.l ?? 1.6, width: lw?.w ?? 0.8, height: 0.6, polarized: true };
  }

  if (fp.includes('SOD') || fp.includes('SMA') || fp.includes('SMB') || /^D\d+/.test(des)) {
    for (const [code, dims] of Object.entries(CHIP_CODES)) {
      if (fp.includes(code)) {
        return { family: 'diode', length: dims[0], width: dims[1], height: dims[2] * 1.1, polarized: true };
      }
    }
    return { family: 'diode', length: lw?.l ?? 2.6, width: lw?.w ?? 1.3, height: 1.0, polarized: true };
  }

  // Chip Capacitors & Resistors
  for (const [code, dims] of Object.entries(CHIP_CODES)) {
    if (fp.includes(code)) {
      const isCap = fp.startsWith('C') || /^C\d+/.test(des);
      const isRes = fp.startsWith('R') || /^R\d+/.test(des);
      const family: ComponentVisualFamily = isCap
        ? 'capacitor'
        : isRes
          ? 'resistor'
          : 'capacitor';
      return {
        family,
        length: dims[0],
        width: dims[1],
        height: isCap ? dims[2] * 1.12 : dims[2],
        polarized: false,
      };
    }
  }

  // Fallback for ICs (U*) or generic parts
  if (/^U\d+/.test(des) || item.pins >= 4) {
    const l = lw?.l ?? Math.max(2.0, Math.sqrt(item.pins) * 0.9);
    const w = lw?.w ?? l;
    return { family: 'qfn', length: l, width: w, height: 0.85, polarized: true };
  }

  return {
    family: 'generic',
    length: lw?.l ?? 1.6,
    width: lw?.w ?? 1.0,
    height: 0.65,
    polarized: item.pins > 2,
  };
}

export interface BuiltComponentObject {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  outlineBox: THREE.LineSegments;
  solderedBadge: THREE.Mesh;
  labelSprite: THREE.Sprite;
  dims: ComponentDimensions;
  bodyMaterials: THREE.MeshStandardMaterial[];
  defaultColors: number[];
}

function createLabelSprite(text: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(12, 12, 12, 0.88)';
  ctx.strokeStyle = 'rgba(237, 237, 237, 0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(14, 16, 228, 64, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ededed';
  ctx.font = '700 40px "JetBrains Mono", Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 8), 128, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 25;
  sprite.visible = false;
  return sprite;
}

function makeMat(color: number, roughness: number, metalness: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
  });
}

function computeLocalPin1Sign(item: ComponentItem): { sx: number; sy: number } {
  if (item.pad1X === undefined || item.pad1Y === undefined) {
    return { sx: -1, sy: item.side === 'B' ? -1 : 1 };
  }
  const dx = item.pad1X - item.x;
  const dy = item.pad1Y - item.y;
  const rad = (-item.rotation * Math.PI) / 180;
  const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
  // Bottom components undergo a 180-deg X flip inside their rotation pivot, inverting local Y
  const localY = item.side === 'B' ? -ly : ly;
  return {
    sx: lx >= 0 ? 1 : -1,
    sy: localY >= 0 ? 1 : -1,
  };
}

/**
 * Builds a procedural 3D component group in local coordinates where Z >= 0 points
 * away from the PCB surface (local Z=0 sits flush on the pad surface).
 */
export function buildComponentMesh(item: ComponentItem): BuiltComponentObject {
  const dims = inferComponentDimensions(item);
  const group = new THREE.Group();
  group.name = `comp_${item.designator}`;
  group.userData = { designator: item.designator };

  const bodyMaterials: THREE.MeshStandardMaterial[] = [];
  const defaultColors: number[] = [];

  const registerMat = (mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => {
    bodyMaterials.push(mat);
    defaultColors.push(mat.color.getHex());
    return mat;
  };

  const metalMat = registerMat(makeMat(0xc8cfd6, 0.28, 0.85));
  const goldMat = registerMat(makeMat(0xdcb84e, 0.25, 0.88));
  const L = dims.length;
  const W = dims.width;
  const H = dims.height;

  if (dims.family === 'resistor' || dims.family === 'capacitor' || dims.family === 'led' || dims.family === 'diode') {
    const capLen = Math.max(0.14, L * 0.22);
    const bodyLen = Math.max(0.18, L - capLen * 1.9);

    const bodyColor =
      dims.family === 'resistor'
        ? 0x202327
        : dims.family === 'capacitor'
          ? 0x9c6e44
          : dims.family === 'diode'
            ? 0x1e2024
            : 0xe6e8e2;

    const bodyMat = registerMat(
      makeMat(bodyColor, dims.family === 'capacitor' ? 0.45 : 0.62, 0.08)
    );

    const body = new THREE.Mesh(new THREE.BoxGeometry(bodyLen, W * 0.94, H * 0.92), bodyMat);
    body.position.set(0, 0, H * 0.46);
    group.add(body);

    const capGeo = new THREE.BoxGeometry(capLen, W, H);
    const leftCap = new THREE.Mesh(capGeo, metalMat);
    leftCap.position.set(-L * 0.5 + capLen * 0.5, 0, H * 0.5);
    const rightCap = new THREE.Mesh(capGeo, metalMat);
    rightCap.position.set(L * 0.5 - capLen * 0.5, 0, H * 0.5);
    group.add(leftCap, rightCap);

    if (dims.family === 'led') {
      const val = item.value.toLowerCase();
      const lensColor = val.includes('red')
        ? 0xd64545
        : val.includes('amber') || val.includes('yellow')
          ? 0xe0a126
          : val.includes('blue')
            ? 0x3b82f6
            : 0x4db862;
      const lensMat = registerMat(makeMat(lensColor, 0.25, 0.05));
      const lens = new THREE.Mesh(
        new THREE.BoxGeometry(bodyLen * 0.72, W * 0.68, H * 0.35),
        lensMat
      );
      lens.position.set(0, 0, H * 0.96);
      group.add(lens);
    } else if (dims.family === 'diode') {
      const bandMat = registerMat(makeMat(0xd4d8dc, 0.5, 0.1));
      const band = new THREE.Mesh(new THREE.BoxGeometry(bodyLen * 0.18, W * 0.96, 0.03), bandMat);
      band.position.set(-bodyLen * 0.32, 0, H * 0.93);
      group.add(band);
    }
  } else if (dims.family === 'inductor') {
    const coreMat = registerMat(makeMat(0x2d3138, 0.58, 0.14));
    const body = new THREE.Mesh(new THREE.BoxGeometry(L * 0.96, W * 0.96, H * 0.92), coreMat);
    body.position.set(0, 0, H * 0.48);
    group.add(body);

    const termGeo = new THREE.BoxGeometry(L * 0.18, W * 0.76, H * 0.45);
    const t1 = new THREE.Mesh(termGeo, metalMat);
    t1.position.set(-L * 0.42, 0, H * 0.225);
    const t2 = new THREE.Mesh(termGeo, metalMat);
    t2.position.set(L * 0.42, 0, H * 0.225);
    group.add(t1, t2);
  } else if (dims.family === 'crystal') {
    const baseMat = registerMat(makeMat(0x25282c, 0.6, 0.12));
    const lidMat = registerMat(makeMat(0xbec6ce, 0.24, 0.88));
    const base = new THREE.Mesh(new THREE.BoxGeometry(L, W, H * 0.48), baseMat);
    base.position.set(0, 0, H * 0.24);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(L * 0.9, W * 0.88, H * 0.52), lidMat);
    lid.position.set(0, 0, H * 0.74);
    group.add(base, lid);
  } else if (dims.family === 'connector') {
    const housingMat = registerMat(makeMat(0x242629, 0.52, 0.08));
    const innerMat = registerMat(makeMat(0x16181a, 0.7, 0.05));
    const shell = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), housingMat);
    shell.position.set(0, 0, H * 0.5);
    group.add(shell);

    const recess = new THREE.Mesh(
      new THREE.BoxGeometry(L * 0.82, W * 0.52, H * 0.22),
      innerMat
    );
    recess.position.set(0, 0, H * 0.92);
    group.add(recess);

    // Gold contact pins along the longer sides
    const pinPairs = Math.min(20, Math.max(3, Math.floor(item.pins / 2)));
    const alongX = L >= W;
    const span = (alongX ? L : W) * 0.78;
    const pinGeo = new THREE.BoxGeometry(alongX ? 0.14 : 0.36, alongX ? 0.36 : 0.14, 0.14);
    for (let i = 0; i < pinPairs; i++) {
      const t = pinPairs > 1 ? i / (pinPairs - 1) - 0.5 : 0;
      const offset = t * span;
      for (const sgn of [-1, 1]) {
        const pin = new THREE.Mesh(pinGeo, goldMat);
        if (alongX) {
          pin.position.set(offset, sgn * (W * 0.5 + 0.08), 0.08);
        } else {
          pin.position.set(sgn * (L * 0.5 + 0.08), offset, 0.08);
        }
        group.add(pin);
      }
    }
  } else if (dims.family === 'testpoint') {
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(L * 0.5, L * 0.5, H, 18),
      goldMat
    );
    pad.rotation.x = Math.PI * 0.5;
    pad.position.set(0, 0, H * 0.5);
    group.add(pad);
  } else if (dims.family === 'soic' || dims.family === 'sot') {
    const bodyMat = registerMat(makeMat(0x1e2024, 0.58, 0.1));
    const body = new THREE.Mesh(new THREE.BoxGeometry(L * 0.74, W * 0.72, H * 0.84), bodyMat);
    body.position.set(0, 0, H * 0.54);
    group.add(body);

    const perSide = Math.max(2, Math.min(16, Math.ceil(item.pins / 2)));
    const leadGeo = new THREE.BoxGeometry(0.24, W * 0.24, 0.14);
    for (let i = 0; i < perSide; i++) {
      const t = perSide > 1 ? i / (perSide - 1) - 0.5 : 0;
      const lx = t * L * 0.62;
      const l1 = new THREE.Mesh(leadGeo, metalMat);
      l1.position.set(lx, -W * 0.42, 0.08);
      const l2 = new THREE.Mesh(leadGeo, metalMat);
      l2.position.set(lx, W * 0.42, 0.08);
      group.add(l1, l2);
    }
  } else {
    // QFN / WQFN / WSON / X2SON / Generic IC
    const bodyMat = registerMat(makeMat(0x1b1d21, 0.54, 0.12));
    const body = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), bodyMat);
    body.position.set(0, 0, H * 0.5);
    group.add(body);

    // Subtle metallic perimeter contact pads at bottom edge
    const edgePins = Math.min(22, Math.max(2, Math.floor(item.pins / 4)));
    const padSize = Math.max(0.12, Math.min(0.32, (Math.min(L, W) * 0.75) / (edgePins * 1.8)));
    const pGeoX = new THREE.BoxGeometry(padSize, 0.14, 0.14);
    const pGeoY = new THREE.BoxGeometry(0.14, padSize, 0.14);

    for (let i = 0; i < edgePins; i++) {
      const t = edgePins > 1 ? i / (edgePins - 1) - 0.5 : 0;
      const ox = t * L * 0.78;
      const oy = t * W * 0.78;
      const pBot = new THREE.Mesh(pGeoX, metalMat);
      pBot.position.set(ox, -W * 0.5 - 0.01, 0.07);
      const pTop = new THREE.Mesh(pGeoX, metalMat);
      pTop.position.set(ox, W * 0.5 + 0.01, 0.07);
      group.add(pBot, pTop);

      if (item.pins > 8) {
        const pLeft = new THREE.Mesh(pGeoY, metalMat);
        pLeft.position.set(-L * 0.5 - 0.01, oy, 0.07);
        const pRight = new THREE.Mesh(pGeoY, metalMat);
        pRight.position.set(L * 0.5 + 0.01, oy, 0.07);
        group.add(pLeft, pRight);
      }
    }
  }

  // Crisp Pin 1 dot indicator on top face for polarized / multi-pin components
  if (dims.polarized && dims.family !== 'testpoint') {
    const { sx, sy } = computeLocalPin1Sign(item);
    const dotR = Math.max(0.1, Math.min(0.42, Math.min(L, W) * 0.095));
    const pinDotMat = new THREE.MeshBasicMaterial({ color: 0xf5f5f5 });
    const pinDot = new THREE.Mesh(new THREE.CircleGeometry(dotR, 16), pinDotMat);
    const margin = Math.max(dotR * 1.7, Math.min(L, W) * 0.16);
    pinDot.position.set(
      sx * Math.max(0.05, L * 0.5 - margin),
      sy * Math.max(0.05, W * 0.5 - margin),
      H + 0.025
    );
    group.add(pinDot);
  }

  // Invisible hit collider with minimum 0.9mm touchable size for effortless picking of 0402 / TP
  const hitL = Math.max(0.95, L + 0.25);
  const hitW = Math.max(0.95, W + 0.25);
  const hitH = Math.max(0.55, H + 0.2);
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(hitL, hitW, hitH),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.set(0, 0, hitH * 0.5);
  hitMesh.userData = { designator: item.designator, isHitTarget: true };
  group.add(hitMesh);

  // Selection / Group Highlight Wireframe Box
  const edgesGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(L + 0.28, W + 0.28, H + 0.24));
  const outlineBox = new THREE.LineSegments(
    edgesGeo,
    new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.95 })
  );
  outlineBox.position.set(0, 0, (H + 0.16) * 0.5);
  outlineBox.visible = false;
  group.add(outlineBox);

  // Compact top green solder-status dot (shown when marked soldered)
  const badgeR = Math.max(0.14, Math.min(0.45, Math.min(L, W) * 0.22));
  const solderedBadge = new THREE.Mesh(
    new THREE.CircleGeometry(badgeR, 16),
    new THREE.MeshBasicMaterial({ color: 0x69c763, side: THREE.DoubleSide })
  );
  solderedBadge.position.set(0, 0, H + 0.045);
  solderedBadge.visible = false;
  group.add(solderedBadge);

  // Floating label sprite
  const labelSprite = createLabelSprite(item.designator);
  const labelScale = Math.max(0.85, Math.min(2.1, Math.max(L, W) * 0.45 + 0.55));
  labelSprite.scale.set(labelScale * 1.4, labelScale * 0.52, 1);
  labelSprite.position.set(0, 0, H + 0.55);
  group.add(labelSprite);

  return {
    group,
    hitMesh,
    outlineBox,
    solderedBadge,
    labelSprite,
    dims,
    bodyMaterials,
    defaultColors,
  };
}
