import type {
  ApertureDef,
  BoardSide,
  ComponentItem,
  ParsedGerberLayer,
  PcbProject,
} from '../pcb/types';

export type BoardEdge = 'left' | 'right' | 'top' | 'bottom';

export interface PadPrimitive {
  x: number;
  y: number;
  w: number;
  h: number;
  area: number;
  source: 'paste' | 'mask' | 'copper' | 'pth' | 'npth';
  isSlot?: boolean;
}

export interface LocalPadSample {
  lx: number;
  ly: number;
  w: number;
  h: number;
  area: number;
  source: PadPrimitive['source'];
}

export interface PadGeometryMetrics {
  padCount: number;
  holeCount: number;
  /** Drilled plated through-hole (PTH) pin cluster stats in unflipped pivot local frame. */
  pthCount: number;
  pthSpanX: number;
  pthSpanY: number;
  pthCenterX: number;
  pthCenterY: number;
  /** Pad-edge-to-pad-edge span in unflipped pivot frame (rot undone). */
  padSpanX: number;
  padSpanY: number;
  padCenterOffsetX: number;
  padCenterOffsetY: number;
  /** Exact owned pad bounding box in unflipped pivot local frame. */
  padBounds: { minX: number; maxX: number; minY: number; maxY: number };
  /** Peripheral pad counts per edge in unflipped pivot frame (+Y = top, -Y = bottom). */
  edgeCounts: { left: number; right: number; top: number; bottom: number };
  hasLargeCenterPad: boolean;
  centerPadSize?: { w: number; h: number };
  asymmetricTabSide: BoardEdge | null;
  /** For asymmetric pin-count packages (SOT-23 1-vs-2, SOT-23-5 2-vs-3): the side with fewer pins. */
  fewPinSide: BoardEdge | null;
  /** For 3-sided modules (ESP32-WROOM / ESP32-S3-MINI): the single edge with no pads (antenna end). */
  padlessEdge: BoardEdge | null;
  /** Resolved lead distribution in unflipped pivot frame: 'X' = leads on -X/+X, 'Y' = leads on -Y/+Y, 'BOTH' = 4 sides. */
  leadAxis: 'X' | 'Y' | 'BOTH' | null;
  /** Silkscreen perpendicular cathode-bar bias along X (-1 = -X end, +1 = +X end, 0 = neutral). */
  silkBiasX: -1 | 0 | 1;
  /** Silkscreen perpendicular cathode-bar bias along Y (-1 = -Y end, +1 = +Y end, 0 = neutral). */
  silkBiasY: -1 | 0 | 1;
  /** Outward direction toward the closest PCB outline edge, transformed into unflipped pivot local frame. */
  localBoardEdge: BoardEdge | null;
  nearestBoardEdgeDist: number;
  /** Owned pad samples in unflipped pivot local frame (for exact lead placement if needed). */
  localPads: LocalPadSample[];
  confidence: number;
}

function apertureAabb(ap: ApertureDef): { w: number; h: number; area: number } {
  if (ap.kind === 'C') {
    const d = ap.diameter;
    return { w: d, h: d, area: Math.PI * d * d * 0.25 };
  }
  if (ap.kind === 'R') {
    return { w: ap.width, h: ap.height, area: ap.width * ap.height };
  }
  if (ap.kind === 'O') {
    const m = Math.min(ap.width, ap.height);
    const area = ap.width * ap.height - (4 - Math.PI) * (m * 0.5) * (m * 0.5);
    return { w: ap.width, h: ap.height, area: Math.max(0.01, area) };
  }
  if (ap.kind === 'P') {
    const d = ap.diameter;
    return { w: d, h: d, area: 0.78 * d * d };
  }
  // Macro: compute tight AABB over exposed primitives
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const expand = (px: number, py: number, rotDeg: number): void => {
    let rx = px;
    let ry = py;
    if (rotDeg) {
      const r = (rotDeg * Math.PI) / 180;
      const c = Math.cos(r);
      const s = Math.sin(r);
      rx = px * c - py * s;
      ry = px * s + py * c;
    }
    if (rx < minX) minX = rx;
    if (rx > maxX) maxX = rx;
    if (ry < minY) minY = ry;
    if (ry > maxY) maxY = ry;
  };
  for (const p of ap.primitives) {
    if (!p.exposure) continue;
    if (p.kind === 'circle' || p.kind === 'polygon') {
      const r = p.diameter * 0.5;
      expand(p.cx - r, p.cy - r, p.rot);
      expand(p.cx + r, p.cy + r, p.rot);
    } else if (p.kind === 'centerRect') {
      const hw = p.width * 0.5;
      const hh = p.height * 0.5;
      expand(p.cx - hw, p.cy - hh, p.rot);
      expand(p.cx + hw, p.cy - hh, p.rot);
      expand(p.cx + hw, p.cy + hh, p.rot);
      expand(p.cx - hw, p.cy + hh, p.rot);
    } else if (p.kind === 'lowerLeftRect') {
      expand(p.llx, p.lly, p.rot);
      expand(p.llx + p.width, p.lly, p.rot);
      expand(p.llx + p.width, p.lly + p.height, p.rot);
      expand(p.llx, p.lly + p.height, p.rot);
    } else if (p.kind === 'vectorLine') {
      const r = p.width * 0.5;
      expand(p.x1 - r, p.y1 - r, p.rot);
      expand(p.x2 + r, p.y2 + r, p.rot);
    } else if (p.kind === 'outline') {
      for (const [ox, oy] of p.points) {
        expand(ox, oy, p.rot);
      }
    }
  }
  if (!Number.isFinite(minX)) {
    const d = ap.boundRadius * 2;
    return { w: d, h: d, area: d * d * 0.7 };
  }
  const w = Math.max(0.05, maxX - minX);
  const h = Math.max(0.05, maxY - minY);
  return { w, h, area: w * h * 0.85 };
}

function extractLayerPads(
  layer: ParsedGerberLayer | undefined,
  source: 'paste' | 'mask' | 'copper',
  boardArea: number
): PadPrimitive[] {
  if (!layer || layer.ops.length === 0) return [];

  // Polarity guard: skip inverted negative mask layers whose dark region covers > 72% of board
  for (const op of layer.ops) {
    if (op.type === 'region' && op.polarity === 'D') {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const seg of op.segments) {
        if (seg.x < minX) minX = seg.x;
        if (seg.x > maxX) maxX = seg.x;
        if (seg.y < minY) minY = seg.y;
        if (seg.y > maxY) maxY = seg.y;
      }
      if ((maxX - minX) * (maxY - minY) > boardArea * 0.72) {
        return [];
      }
    }
  }

  const out: PadPrimitive[] = [];
  for (const op of layer.ops) {
    if (op.polarity !== 'D') continue;

    if (op.type === 'flash') {
      const { w, h, area } = apertureAabb(op.aperture);
      if (w >= 0.08 && h >= 0.08 && w <= 18 && h <= 18) {
        out.push({ x: op.x, y: op.y, w, h, area, source });
      }
    } else if (op.type === 'region') {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const seg of op.segments) {
        if (seg.x < minX) minX = seg.x;
        if (seg.x > maxX) maxX = seg.x;
        if (seg.y < minY) minY = seg.y;
        if (seg.y > maxY) maxY = seg.y;
        if (seg.type === 'arc') {
          if (seg.cx - seg.r < minX) minX = seg.cx - seg.r;
          if (seg.cx + seg.r > maxX) maxX = seg.cx + seg.r;
          if (seg.cy - seg.r < minY) minY = seg.cy - seg.r;
          if (seg.cy + seg.r > maxY) maxY = seg.cy + seg.r;
        }
      }
      if (!Number.isFinite(minX)) continue;
      const w = maxX - minX;
      const h = maxY - minY;
      const area = w * h;
      if (w >= 0.12 && h >= 0.12 && w <= 15 && h <= 15 && area <= 105) {
        out.push({
          x: (minX + maxX) * 0.5,
          y: (minY + maxY) * 0.5,
          w,
          h,
          area,
          source,
        });
      }
    } else if (op.type === 'line' && source !== 'copper') {
      // Drawn oblong pads in paste/mask layers only (skip copper routing traces)
      const ap = apertureAabb(op.aperture);
      const len = Math.hypot(op.x2 - op.x1, op.y2 - op.y1);
      const thick = Math.max(ap.w, ap.h);
      if (thick >= 0.14 && len <= Math.max(4.5, thick * 4.5)) {
        const w = Math.abs(op.x2 - op.x1) + ap.w;
        const h = Math.abs(op.y2 - op.y1) + ap.h;
        if (w <= 15 && h <= 15) {
          out.push({
            x: (op.x1 + op.x2) * 0.5,
            y: (op.y1 + op.y2) * 0.5,
            w,
            h,
            area: w * h * 0.85,
            source,
          });
        }
      }
    }
  }
  return out;
}

function buildSidePrimitives(project: PcbProject, side: BoardSide): PadPrimitive[] {
  const boardArea = Math.max(1, project.width * project.height);
  const pasteLayer = side === 'T' ? project.layers.topPaste : project.layers.bottomPaste;
  const maskLayer = side === 'T' ? project.layers.topMask : project.layers.bottomMask;
  const copperLayer = side === 'T' ? project.layers.topCopper : project.layers.bottomCopper;

  // Prefer paste (cleanest SMD pad set, no vias/pours), supplement with mask if sparse
  let smdPads = extractLayerPads(pasteLayer, 'paste', boardArea);
  if (smdPads.length < 8) {
    const maskPads = extractLayerPads(maskLayer, 'mask', boardArea);
    if (maskPads.length > smdPads.length) {
      smdPads = maskPads;
    }
  }
  if (smdPads.length < 4) {
    const cuPads = extractLayerPads(copperLayer, 'copper', boardArea);
    if (cuPads.length > smdPads.length) {
      smdPads = cuPads;
    }
  }

  // Add non-via PTH drills (THT pins, USB-C shield legs, XT60 legs, EC11 mounting tabs)
  const drillPads: PadPrimitive[] = [];
  for (const d of project.drills) {
    if (d.isVia) continue;
    if (d.plated) {
      if (d.x2 !== undefined && d.y2 !== undefined) {
        const w = Math.abs(d.x2 - d.x) + d.diameter;
        const h = Math.abs(d.y2 - d.y) + d.diameter;
        drillPads.push({
          x: (d.x + d.x2) * 0.5,
          y: (d.y + d.y2) * 0.5,
          w,
          h,
          area: w * h * 0.85,
          source: 'pth',
          isSlot: true,
        });
      } else {
        const dia = Math.max(0.3, d.diameter + 0.35); // include typical annular ring
        drillPads.push({
          x: d.x,
          y: d.y,
          w: dia,
          h: dia,
          area: Math.PI * dia * dia * 0.25,
          source: 'pth',
        });
      }
    } else if (d.diameter >= 0.5 && d.diameter <= 3.2 && d.x2 === undefined) {
      // Alignment pegs (USB-C, switches, connectors)
      drillPads.push({
        x: d.x,
        y: d.y,
        w: d.diameter,
        h: d.diameter,
        area: Math.PI * d.diameter * d.diameter * 0.25,
        source: 'npth',
      });
    }
  }

  // Deduplicate SMD pads sitting directly on top of a PTH drill center
  if (drillPads.length > 0 && smdPads.length > 0) {
    const filteredSmd = smdPads.filter((sp) => {
      for (const dp of drillPads) {
        if (Math.abs(sp.x - dp.x) < 0.2 && Math.abs(sp.y - dp.y) < 0.2) {
          return false;
        }
      }
      return true;
    });
    return [...filteredSmd, ...drillPads];
  }
  return [...smdPads, ...drillPads];
}

function estimateRoughHalfBox(item: ComponentItem): { ex: number; ey: number; margin: number; allowPth: boolean } {
  const fp = item.footprint.toUpperCase();
  const des = item.designator.toUpperCase();

  // Explicit LxW
  const lw = fp.match(/L(\d+(?:\.\d+)?)\s*[-_xX]\s*W(\d+(?:\.\d+)?)/i);
  if (lw) {
    const l = Number(lw[1]);
    const w = Number(lw[2]);
    if (l > 0.2 && w > 0.2 && l < 70 && w < 70) {
      const m = Math.max(0.6, Math.min(2.2, Math.max(l, w) * 0.3));
      return { ex: l * 0.5, ey: w * 0.5, margin: m, allowPth: !item.smd || /CONN|USB|SW|KEY|ENC|EC11|HDR|XT|DC|KF|IND|T\d/i.test(fp + ' ' + des) };
    }
  }

  if (/TEST[-_]?POINT|^TP\d*/i.test(fp + ' ' + des)) {
    return { ex: 0.35, ey: 0.35, margin: 0.25, allowPth: false };
  }

  // Chip sizes
  const chipMap: Record<string, [number, number]> = {
    '01005': [0.22, 0.12],
    '0201': [0.32, 0.16],
    '0402': [0.55, 0.28],
    '0603': [0.85, 0.45],
    '0805': [1.05, 0.65],
    '1206': [1.65, 0.85],
    '1210': [1.65, 1.3],
    '1812': [2.3, 1.65],
    '2010': [2.55, 1.3],
    '2512': [3.25, 1.65],
  };
  for (const [code, [ex, ey]] of Object.entries(chipMap)) {
    if (new RegExp(`(^|[^0-9])${code}([^0-9]|$)`).test(fp)) {
      return { ex, ey, margin: 0.45, allowPth: false };
    }
  }

  if (/ESP32[-_ ]?(?:S[23][-_ ]?)?MINI/i.test(fp)) return { ex: 7.9, ey: 10.4, margin: 0.75, allowPth: false };
  if (/ESP32[-_ ]?(?:S[23][-_ ]?)?WROOM|ESP[-_ ]?12/i.test(fp)) return { ex: 9.2, ey: 13.0, margin: 0.9, allowPth: false };
  if (/EC11|EC12|PEC11|ROTARY/i.test(fp)) return { ex: 6.5, ey: 6.5, margin: 2.2, allowPth: true };
  if (/XT90/i.test(fp)) return { ex: 10.5, ey: 6.0, margin: 2.5, allowPth: true };
  if (/XT60/i.test(fp)) return { ex: 8.5, ey: 5.5, margin: 2.5, allowPth: true };
  if (/XT30/i.test(fp)) return { ex: 5.5, ey: 4.0, margin: 2.0, allowPth: true };
  if (/JST[-_ ]?XH|\bXH2\.54?\b|[BS]\d+B[-_ ]?XH/i.test(fp + ' ' + item.value)) {
    const n = Math.max(2, item.pins);
    const halfSpan = ((n - 1) * 2.54) * 0.5 + 1.8;
    return { ex: halfSpan, ey: halfSpan, margin: 1.5, allowPth: true };
  }
  if (/JST[-_ ]?(?:PH|ZH|GH|SH)|\b(?:PH2\.0|ZH1\.5|GH1\.25|SH1\.0)\b/i.test(fp + ' ' + item.value)) {
    const n = Math.max(2, item.pins);
    const pitch = /PH2\.0|PH/i.test(fp + ' ' + item.value) ? 2.0 : /ZH/i.test(fp) ? 1.5 : 1.25;
    const halfSpan = ((n - 1) * pitch) * 0.5 + 1.5;
    return { ex: halfSpan, ey: halfSpan, margin: 1.2, allowPth: true };
  }
  if (/USB|TYPE[-_]?C/i.test(fp)) return { ex: 5.2, ey: 5.0, margin: 2.2, allowPth: true };
  if (/BUZZER|BEEPER|SPK|PIEZO/i.test(fp + ' ' + des)) return { ex: 6.5, ey: 6.5, margin: 2.2, allowPth: true };
  if (/CR2032/i.test(fp)) return { ex: 12.5, ey: 8.5, margin: 2.2, allowPth: true };
  if (/SOT[-_]?223/i.test(fp)) return { ex: 4.0, ey: 4.0, margin: 1.2, allowPth: false };
  if (/SOT[-_]?89/i.test(fp)) return { ex: 2.8, ey: 2.8, margin: 1.0, allowPth: false };
  if (/SOT[-_]?23|SC[-_]?70|SOT[-_]?323/i.test(fp)) return { ex: 1.7, ey: 1.7, margin: 0.75, allowPth: false };
  if (/TO[-_]?252|DPAK/i.test(fp)) return { ex: 5.4, ey: 5.4, margin: 1.4, allowPth: false };
  if (/TO[-_]?263|D2PAK/i.test(fp)) return { ex: 7.8, ey: 7.8, margin: 1.8, allowPth: false };
  if (/PDFN5|DFN5|POWERPAK|LFPAK56|TDSON/i.test(fp)) return { ex: 3.4, ey: 3.4, margin: 1.2, allowPth: false };
  if (/SOP[-_ ]?8|SOIC[-_ ]?8|ESOP[-_ ]?8/i.test(fp)) return { ex: 3.6, ey: 3.6, margin: 1.0, allowPth: false };
  if (/SW[-_ ]?(?:SMD|TH|TACT|PUSH)/i.test(fp)) return { ex: 3.6, ey: 3.6, margin: 1.2, allowPth: true };

  // Pad1-assisted span hint when available
  if (item.pad1X !== undefined && item.pad1Y !== undefined) {
    const rad = (-item.rotation * Math.PI) / 180;
    const dx = item.pad1X - item.x;
    const dy = item.pad1Y - item.y;
    const lx = Math.abs(dx * Math.cos(rad) - dy * Math.sin(rad));
    const ly = Math.abs(dx * Math.sin(rad) + dy * Math.cos(rad));
    const ex = Math.max(1.2, lx + 0.6);
    const ey = Math.max(1.2, ly + 0.6);
    return {
      ex,
      ey,
      margin: Math.max(0.8, Math.min(2.5, Math.max(ex, ey) * 0.35)),
      allowPth: !item.smd || /CONN|HDR|JST|SW|KEY|IND|KF|DC|XT|RJ45|SMA|AUDIO|DIP|^J\d|^CN\d|^H\d|^SW\d/i.test(fp + ' ' + des),
    };
  }

  // Generic size scaled by pin count
  const side = Math.max(1.5, Math.min(10, Math.sqrt(Math.max(2, item.pins)) * 0.95));
  return {
    ex: side,
    ey: side,
    margin: Math.max(0.9, Math.min(2.4, side * 0.4)),
    allowPth: !item.smd || /CONN|HDR|JST|SW|KEY|IND|KF|DC|XT|RJ45|SMA|AUDIO|DIP|^J\d|^CN\d|^H\d|^SW\d|^L\d/i.test(fp + ' ' + des),
  };
}

function cellKey(ix: number, iy: number): number {
  return ((ix + 32768) << 16) | ((iy + 32768) & 0xffff);
}

function countClusters(values: number[], tol: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  let count = 1;
  let anchor = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - anchor > tol) {
      count++;
      anchor = sorted[i];
    }
  }
  return count;
}

function computeLocalBoardEdge(
  item: ComponentItem,
  project: PcbProject
): { localBoardEdge: BoardEdge | null; nearestBoardEdgeDist: number } {
  const b = project.bounds;
  const dists: Array<{ edge: BoardEdge; d: number; nx: number; ny: number }> = [
    { edge: 'left', d: Math.abs(item.x - b.minX), nx: -1, ny: 0 },
    { edge: 'right', d: Math.abs(b.maxX - item.x), nx: 1, ny: 0 },
    { edge: 'bottom', d: Math.abs(item.y - b.minY), nx: 0, ny: -1 },
    { edge: 'top', d: Math.abs(b.maxY - item.y), nx: 0, ny: 1 },
  ];

  // Refine against exact outerLoop segments if non-rectangular
  const loop = project.outline.outerLoop;
  let bestDist = Infinity;
  let bestNx = 0;
  let bestNy = -1;

  if (loop.length >= 4 && loop.length <= 400) {
    for (let i = 0; i < loop.length; i++) {
      const [ax, ay] = loop[i];
      const [bx, by] = loop[(i + 1) % loop.length];
      const vx = bx - ax;
      const vy = by - ay;
      const lenSq = vx * vx + vy * vy;
      if (lenSq < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((item.x - ax) * vx + (item.y - ay) * vy) / lenSq));
      const cx = ax + t * vx;
      const cy = ay + t * vy;
      const dist = Math.hypot(item.x - cx, item.y - cy);
      if (dist < bestDist) {
        bestDist = dist;
        // Outward normal for CCW outer loop is (+vy, -vx)
        const len = Math.sqrt(lenSq);
        bestNx = vy / len;
        bestNy = -vx / len;
      }
    }
  }

  if (!Number.isFinite(bestDist)) {
    dists.sort((a, b2) => a.d - b2.d);
    bestDist = dists[0].d;
    bestNx = dists[0].nx;
    bestNy = dists[0].ny;
  }

  // Rotate world outward normal into component's unflipped pivot local frame
  const rad = (-item.rotation * Math.PI) / 180;
  const lnx = bestNx * Math.cos(rad) - bestNy * Math.sin(rad);
  const lny = bestNx * Math.sin(rad) + bestNy * Math.cos(rad);

  const localBoardEdge: BoardEdge =
    Math.abs(lnx) >= Math.abs(lny)
      ? lnx >= 0
        ? 'right'
        : 'left'
      : lny >= 0
        ? 'top'
        : 'bottom';

  return { localBoardEdge, nearestBoardEdgeDist: bestDist };
}

/**
 * Analyzes Gerber pad/drill clouds around every component using a uniform spatial hash
 * and Two-Pass Box-Distance Voronoi ownership so neighbor pads never pollute IC footprints.
 */
export function analyzeProjectPadGeometry(
  project: PcbProject
): Map<string, PadGeometryMetrics> {
  const result = new Map<string, PadGeometryMetrics>();
  if (project.components.length === 0) return result;

  const cellSize = Math.max(2.0, Math.max(project.width, project.height) / 120);

  for (const side of ['T', 'B'] as const) {
    const sideComps = project.components.filter((c) => c.side === side);
    if (sideComps.length === 0) continue;

    const pads = buildSidePrimitives(project, side);
    const silkLayer = side === 'T' ? project.layers.topSilk : project.layers.bottomSilk;

    // Extract silkscreen stroke samples (position + direction vector) for diode cathode-bar detection
    const silkPts: Array<{ x: number; y: number; ux: number; uy: number; weight: number; isFill: boolean }> = [];
    if (silkLayer) {
      for (const op of silkLayer.ops) {
        if (op.polarity !== 'D') continue;
        if (op.type === 'line') {
          const dx = op.x2 - op.x1;
          const dy = op.y2 - op.y1;
          const len = Math.hypot(dx, dy);
          if (len > 0.08 && len <= 10) {
            silkPts.push({
              x: (op.x1 + op.x2) * 0.5,
              y: (op.y1 + op.y2) * 0.5,
              ux: dx / len,
              uy: dy / len,
              weight: len,
              isFill: false,
            });
          }
        } else if (op.type === 'region') {
          let sx = 0; let sy = 0; let n = 0;
          for (const seg of op.segments) {
            sx += seg.x; sy += seg.y; n++;
          }
          if (n >= 3) silkPts.push({ x: sx / n, y: sy / n, ux: 0, uy: 0, weight: 2.4, isFill: true });
        }
      }
    }
    const silkGrid = new Map<number, number[]>();
    silkPts.forEach((pt, sIdx) => {
      const k = cellKey(Math.floor(pt.x / cellSize), Math.floor(pt.y / cellSize));
      let arr = silkGrid.get(k);
      if (!arr) {
        arr = [];
        silkGrid.set(k, arr);
      }
      arr.push(sIdx);
    });

    // Precompute component search boxes & transforms
    const compBoxes = sideComps.map((c) => {
      const box = estimateRoughHalfBox(c);
      const rad = (-c.rotation * Math.PI) / 180;
      return {
        item: c,
        cos: Math.cos(rad),
        sin: Math.sin(rad),
        ex: box.ex,
        ey: box.ey,
        margin: box.margin,
        allowPth: box.allowPth,
        searchR: Math.hypot(box.ex + box.margin, box.ey + box.margin),
      };
    });

    // Build spatial hash of components by their world AABB search boxes
    const compGrid = new Map<number, number[]>();
    compBoxes.forEach((cb, cIdx) => {
      const ix0 = Math.floor((cb.item.x - cb.searchR) / cellSize);
      const ix1 = Math.floor((cb.item.x + cb.searchR) / cellSize);
      const iy0 = Math.floor((cb.item.y - cb.searchR) / cellSize);
      const iy1 = Math.floor((cb.item.y + cb.searchR) / cellSize);
      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iy = iy0; iy <= iy1; iy++) {
          const k = cellKey(ix, iy);
          let arr = compGrid.get(k);
          if (!arr) {
            arr = [];
            compGrid.set(k, arr);
          }
          arr.push(cIdx);
        }
      }
    });

    // Two-pass Box-Distance Voronoi assignment: each pad belongs to at most ONE component
    const ownedByComp: LocalPadSample[][] = sideComps.map(() => []);

    for (const pad of pads) {
      const ix = Math.floor(pad.x / cellSize);
      const iy = Math.floor(pad.y / cellSize);
      const candidates = compGrid.get(cellKey(ix, iy));
      if (!candidates || candidates.length === 0) continue;

      let bestComp = -1;
      let bestScore = Infinity;
      let bestLx = 0;
      let bestLy = 0;

      for (const cIdx of candidates) {
        const cb = compBoxes[cIdx];
        if ((pad.source === 'pth' || pad.source === 'npth') && !cb.allowPth) continue;

        const dx = pad.x - cb.item.x;
        const dy = pad.y - cb.item.y;
        const lx = dx * cb.cos - dy * cb.sin;
        const ly = dx * cb.sin + dy * cb.cos;

        const ox = Math.max(0, Math.abs(lx) - cb.ex);
        const oy = Math.max(0, Math.abs(ly) - cb.ey);
        const outsideDist = Math.hypot(ox, oy);
        if (outsideDist > cb.margin) continue;

        const insideBias =
          outsideDist === 0
            ? Math.max(Math.abs(lx) / Math.max(0.2, cb.ex), Math.abs(ly) / Math.max(0.2, cb.ey)) *
              0.12
            : 0;
        const score = outsideDist + insideBias;
        if (score < bestScore) {
          bestScore = score;
          bestComp = cIdx;
          bestLx = lx;
          bestLy = ly;
        }
      }

      if (bestComp !== -1) {
        const cb = compBoxes[bestComp];
        // Rotate pad AABB dimensions approximately into local frame
        const absCos = Math.abs(cb.cos);
        const absSin = Math.abs(cb.sin);
        const pw = pad.w * absCos + pad.h * absSin;
        const ph = pad.w * absSin + pad.h * absCos;
        ownedByComp[bestComp].push({
          lx: bestLx,
          ly: bestLy,
          w: pw,
          h: ph,
          area: pad.area,
          source: pad.source,
        });
      }
    }

    // Derive PadGeometryMetrics for each component
    compBoxes.forEach((cb, cIdx) => {
      const item = cb.item;
      const samples = ownedByComp[cIdx];
      const { localBoardEdge, nearestBoardEdgeDist } = computeLocalBoardEdge(item, project);

      const electrical = samples.filter((s) => s.source !== 'npth');
      const holeCount = samples.filter((s) => s.source === 'pth' || s.source === 'npth').length;

      if (samples.length === 0) {
        result.set(item.designator, {
          padCount: 0,
          holeCount: 0,
          pthCount: 0,
          pthSpanX: 0,
          pthSpanY: 0,
          pthCenterX: 0,
          pthCenterY: 0,
          padSpanX: 0,
          padSpanY: 0,
          padCenterOffsetX: 0,
          padCenterOffsetY: 0,
          padBounds: { minX: 0, maxX: 0, minY: 0, maxY: 0 },
          edgeCounts: { left: 0, right: 0, top: 0, bottom: 0 },
          hasLargeCenterPad: false,
          asymmetricTabSide: null,
          fewPinSide: null,
          padlessEdge: null,
          leadAxis: null,
          silkBiasX: 0,
          silkBiasY: 0,
          localBoardEdge,
          nearestBoardEdgeDist,
          localPads: [],
          confidence: 0,
        });
        return;
      }

      const pthSamples = samples.filter((s) => s.source === 'pth');
      let pthSpanX = 0;
      let pthSpanY = 0;
      let pthCenterX = 0;
      let pthCenterY = 0;
      if (pthSamples.length > 0) {
        let pMinX = Infinity;
        let pMaxX = -Infinity;
        let pMinY = Infinity;
        let pMaxY = -Infinity;
        for (const p of pthSamples) {
          if (p.lx < pMinX) pMinX = p.lx;
          if (p.lx > pMaxX) pMaxX = p.lx;
          if (p.ly < pMinY) pMinY = p.ly;
          if (p.ly > pMaxY) pMaxY = p.ly;
        }
        pthSpanX = pMaxX - pMinX;
        pthSpanY = pMaxY - pMinY;
        pthCenterX = (pMinX + pMaxX) * 0.5;
        pthCenterY = (pMinY + pMaxY) * 0.5;
      }

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of samples) {
        if (p.lx - p.w * 0.5 < minX) minX = p.lx - p.w * 0.5;
        if (p.lx + p.w * 0.5 > maxX) maxX = p.lx + p.w * 0.5;
        if (p.ly - p.h * 0.5 < minY) minY = p.ly - p.h * 0.5;
        if (p.ly + p.h * 0.5 > maxY) maxY = p.ly + p.h * 0.5;
      }
      const padSpanX = Math.max(0, maxX - minX);
      const padSpanY = Math.max(0, maxY - minY);
      const padCenterOffsetX = (minX + maxX) * 0.5;
      const padCenterOffsetY = (minY + maxY) * 0.5;
      const cx = padCenterOffsetX;
      const cy = padCenterOffsetY;
      const halfX = Math.max(0.25, padSpanX * 0.5);
      const halfY = Math.max(0.25, padSpanY * 0.5);

      // Separate strictly interior thermal/windowpane paste pads from true outer peripheral pads.
      // CRITICAL: A PDFN5x6 / TO-252 / SOT-89 / SOT-223 heatsink drain tab TOUCHES an outer perimeter edge
      // (minX/maxX/minY/maxY), whereas a QFN / ESOP center thermal pad (solid or 2x2 paste windowpanes) sits
      // strictly INSIDE the outer pin ring!
      const areas = electrical.map((p) => p.area).sort((a, b) => a - b);
      const medianArea = areas.length > 0 ? areas[Math.floor(areas.length * 0.5)] : 0;

      let hasLargeCenterPad = false;
      let centerPadSize: { w: number; h: number } | undefined;
      let interiorAreaSum = 0;
      const peripheral: LocalPadSample[] = [];
      const edgeMargin = Math.min(0.42, Math.min(halfX, halfY) * 0.22);

      for (const p of electrical) {
        const touchesOuterEdge =
          p.lx - p.w * 0.5 <= minX + edgeMargin ||
          p.lx + p.w * 0.5 >= maxX - edgeMargin ||
          p.ly - p.h * 0.5 <= minY + edgeMargin ||
          p.ly + p.h * 0.5 >= maxY - edgeMargin;

        const strictlyInterior =
          electrical.length >= 5 &&
          !touchesOuterEdge &&
          Math.abs(p.lx - cx) < halfX * 0.58 &&
          Math.abs(p.ly - cy) < halfY * 0.58;

        const isLargeCenterOnly =
          electrical.length >= 4 &&
          !touchesOuterEdge &&
          Math.abs(p.lx - cx) <= Math.max(0.35, padSpanX * 0.22) &&
          Math.abs(p.ly - cy) <= Math.max(0.35, padSpanY * 0.22) &&
          (p.area >= Math.max(0.6, medianArea * 2.8) || p.area >= padSpanX * padSpanY * 0.14);

        if (isLargeCenterOnly || strictlyInterior) {
          interiorAreaSum += p.area;
          if (isLargeCenterOnly || interiorAreaSum >= 0.45) {
            hasLargeCenterPad = true;
            if (!centerPadSize || p.area > centerPadSize.w * centerPadSize.h) {
              centerPadSize = { w: p.w, h: p.h };
            }
          }
        } else {
          peripheral.push(p);
        }
      }

      // --- Robust Cluster & Band Analysis (immune to ESOP-8 2x2/2x3 thermal windowpanes & rectangular pads!) ---
      const clustersX = countClusters(peripheral.map((p) => p.lx), 0.35);
      const clustersY = countClusters(peripheral.map((p) => p.ly), 0.35);

      // Require outer coordinate >= 0.62*half so ESOP-8 interior thermal paste grids never trigger fake 4-sided BOTH
      const midBandX = peripheral.filter(
        (p) => Math.abs(p.lx - cx) < halfX * 0.45 && Math.abs(p.ly - cy) > halfY * 0.62
      );
      const midBandY = peripheral.filter(
        (p) => Math.abs(p.ly - cy) < halfY * 0.45 && Math.abs(p.lx - cx) > halfX * 0.62
      );

      let leadAxis: 'X' | 'Y' | 'BOTH' | null = null;
      if (clustersX === 2 && clustersY >= 2 && clustersY > clustersX) {
        leadAxis = 'X';
      } else if (clustersY === 2 && clustersX >= 2 && clustersX > clustersY) {
        leadAxis = 'Y';
      } else if (clustersX === 2 && clustersY === 2 && peripheral.length >= 3) {
        const avgW = peripheral.reduce((s, p) => s + p.w, 0) / peripheral.length;
        const avgH = peripheral.reduce((s, p) => s + p.h, 0) / peripheral.length;
        if (Math.abs(avgW - avgH) > 0.15) {
          leadAxis = avgW > avgH ? 'X' : 'Y';
        } else {
          leadAxis = padSpanX >= padSpanY ? 'X' : 'Y';
        }
      } else if (clustersX >= 3 && clustersY >= 3) {
        const hasTop = midBandX.some((p) => p.ly > cy);
        const hasBot = midBandX.some((p) => p.ly < cy);
        const hasRight = midBandY.some((p) => p.lx > cx);
        const hasLeft = midBandY.some((p) => p.lx < cx);
        if (hasTop && hasBot && hasLeft && hasRight) {
          leadAxis = 'BOTH';
        } else if ((hasLeft || hasRight) && !(hasTop && hasBot)) {
          leadAxis = 'X';
        } else if ((hasTop || hasBot) && !(hasLeft && hasRight)) {
          leadAxis = 'Y';
        } else {
          leadAxis = 'BOTH';
        }
      }

      // Compute clean per-edge counts using resolved axis when 2-sided
      const edgeCounts = { left: 0, right: 0, top: 0, bottom: 0 };
      if (leadAxis === 'X') {
        for (const p of peripheral) {
          edgeCounts[p.lx < cx ? 'left' : 'right']++;
        }
      } else if (leadAxis === 'Y') {
        for (const p of peripheral) {
          edgeCounts[p.ly < cy ? 'bottom' : 'top']++;
        }
      } else {
        for (const p of peripheral) {
          const nx = (p.lx - cx) / halfX;
          const ny = (p.ly - cy) / halfY;
          if (Math.max(Math.abs(nx), Math.abs(ny)) < 0.42) continue;
          if (Math.abs(nx) >= Math.abs(ny)) {
            edgeCounts[nx < 0 ? 'left' : 'right']++;
          } else {
            edgeCounts[ny < 0 ? 'bottom' : 'top']++;
          }
        }
      }

      // Detect asymmetric large tab (SOT-223 / AMS1117, SOT-89, TO-252, PDFN5x6) & fewer-pin side (SOT-23-3, SOT-23-5)
      let asymmetricTabSide: BoardEdge | null = null;
      let fewPinSide: BoardEdge | null = null;

      const checkOpposite = (
        aEdge: BoardEdge,
        bEdge: BoardEdge,
        aPads: LocalPadSample[],
        bPads: LocalPadSample[]
      ): void => {
        // Case 1: One-sided pins with large center/drain pad on opposite side (PDFN5x6 / TO-252 fallback)
        if (!asymmetricTabSide && hasLargeCenterPad) {
          if (aPads.length === 0 && bPads.length >= 2) {
            asymmetricTabSide = aEdge;
            return;
          }
          if (bPads.length === 0 && aPads.length >= 2) {
            asymmetricTabSide = bEdge;
            return;
          }
        }
        if (aPads.length === 0 || bPads.length === 0) return;

        const aMax = Math.max(...aPads.map((p) => p.area));
        const bMax = Math.max(...bPads.map((p) => p.area));
        const aSum = aPads.reduce((s, p) => s + p.area, 0);
        const bSum = bPads.reduce((s, p) => s + p.area, 0);
        const aAreas = aPads.map((p) => p.area).sort((u, v) => u - v);
        const bAreas = bPads.map((p) => p.area).sort((u, v) => u - v);
        const aMed = aAreas[Math.floor(aAreas.length * 0.5)] || 0.05;
        const bMed = bAreas[Math.floor(bAreas.length * 0.5)] || 0.05;

        if (!asymmetricTabSide) {
          if (
            (aPads.length <= 2 && bPads.length >= 2 && aMax >= bMed * 1.6) ||
            (aPads.length <= bPads.length && bPads.length >= 2 && aSum >= bSum * 1.75 && aMax >= bMed * 1.5)
          ) {
            asymmetricTabSide = aEdge;
          } else if (
            (bPads.length <= 2 && aPads.length >= 2 && bMax >= aMed * 1.6) ||
            (bPads.length <= aPads.length && aPads.length >= 2 && bSum >= aSum * 1.75 && bMax >= aMed * 1.5)
          ) {
            asymmetricTabSide = bEdge;
          }
        }
        if (!fewPinSide) {
          if (aPads.length < bPads.length && aPads.length >= 1 && bPads.length >= 2) {
            fewPinSide = aEdge;
          } else if (bPads.length < aPads.length && bPads.length >= 1 && aPads.length >= 2) {
            fewPinSide = bEdge;
          }
        }
      };

      // Assign each peripheral pad to left/right and bottom/top using edge reach for large drain tabs
      // (a PDFN5x6 drain pad spans far toward minY/maxY even if its center is only 0.1*halfY from cy!)
      const leftPads = peripheral.filter(
        (p) => p.lx < cx - halfX * 0.14 || (p.lx - p.w * 0.5 <= minX + edgeMargin && p.lx + p.w * 0.5 < maxX - halfX * 0.35)
      );
      const rightPads = peripheral.filter(
        (p) => p.lx > cx + halfX * 0.14 || (p.lx + p.w * 0.5 >= maxX - edgeMargin && p.lx - p.w * 0.5 > minX + halfX * 0.35)
      );
      const botPads = peripheral.filter(
        (p) => p.ly < cy - halfY * 0.14 || (p.ly - p.h * 0.5 <= minY + edgeMargin && p.ly + p.h * 0.5 < maxY - halfY * 0.35)
      );
      const topPads = peripheral.filter(
        (p) => p.ly > cy + halfY * 0.14 || (p.ly + p.h * 0.5 >= maxY - edgeMargin && p.ly - p.h * 0.5 > minY + halfY * 0.35)
      );

      if (leadAxis === 'X') {
        checkOpposite('left', 'right', leftPads, rightPads);
      } else if (leadAxis === 'Y') {
        checkOpposite('bottom', 'top', botPads, topPads);
      } else {
        checkOpposite('left', 'right', leftPads, rightPads);
        checkOpposite('bottom', 'top', botPads, topPads);
      }

      // Detect padless edge on 3-sided RF modules (ESP32-WROOM / ESP32-S3-MINI antenna end)
      let padlessEdge: BoardEdge | null = null;
      if (peripheral.length >= 10) {
        const outerLeft = peripheral.filter((p) => p.lx < cx - halfX * 0.65).length;
        const outerRight = peripheral.filter((p) => p.lx > cx + halfX * 0.65).length;
        const outerBot = peripheral.filter((p) => p.ly < cy - halfY * 0.65).length;
        const outerTop = peripheral.filter((p) => p.ly > cy + halfY * 0.65).length;
        const edgesArr: Array<[BoardEdge, number]> = [
          ['left', outerLeft],
          ['right', outerRight],
          ['bottom', outerBot],
          ['top', outerTop],
        ];
        edgesArr.sort((a, b) => a[1] - b[1]);
        if (edgesArr[0][1] <= 1 && edgesArr[1][1] >= 3) {
          padlessEdge = edgesArr[0][0];
        }
      }

      // Silkscreen perpendicular cathode-bar bias along X and Y for 2-pin diodes
      let silkBiasX: -1 | 0 | 1 = 0;
      let silkBiasY: -1 | 0 | 1 = 0;
      if (silkPts.length > 0 && peripheral.length <= 4 && padSpanX <= 11 && padSpanY <= 11) {
        const rSilk = Math.max(halfX, halfY) + 1.1;
        const ix0 = Math.floor((item.x - rSilk) / cellSize);
        const ix1 = Math.floor((item.x + rSilk) / cellSize);
        const iy0 = Math.floor((item.y - rSilk) / cellSize);
        const iy1 = Math.floor((item.y + rSilk) / cellSize);
        let negX = 0;
        let posX = 0;
        let negY = 0;
        let posY = 0;
        const boundX = halfX + 0.85;
        const boundY = halfY + 0.85;
        for (let ix = ix0; ix <= ix1; ix++) {
          for (let iy = iy0; iy <= iy1; iy++) {
            const bucket = silkGrid.get(cellKey(ix, iy));
            if (!bucket) continue;
            for (const sIdx of bucket) {
              const sp = silkPts[sIdx];
              const dx = sp.x - item.x;
              const dy = sp.y - item.y;
              const slx = dx * cb.cos - dy * cb.sin;
              const sly = dx * cb.sin + dy * cb.cos;
              if (Math.abs(slx) > boundX || Math.abs(sly) > boundY) continue;

              // Transform stroke unit vector into local frame to boost perpendicular cathode bars by 3x
              const lux = sp.ux * cb.cos - sp.uy * cb.sin;
              const luy = sp.ux * cb.sin + sp.uy * cb.cos;
              const wPerpX = sp.isFill ? sp.weight * 3 : sp.weight * (Math.abs(luy) > Math.abs(lux) * 1.4 ? 3.0 : 1.0);
              const wPerpY = sp.isFill ? sp.weight * 3 : sp.weight * (Math.abs(lux) > Math.abs(luy) * 1.4 ? 3.0 : 1.0);

              if (slx < -0.25) negX += wPerpX;
              else if (slx > 0.25) posX += wPerpX;
              if (sly < -0.25) negY += wPerpY;
              else if (sly > 0.25) posY += wPerpY;
            }
          }
        }
        if (negX > posX * 1.32 && negX - posX > 0.5) silkBiasX = -1;
        else if (posX > negX * 1.32 && posX - negX > 0.5) silkBiasX = 1;
        if (negY > posY * 1.32 && negY - posY > 0.5) silkBiasY = -1;
        else if (posY > negY * 1.32 && posY - negY > 0.5) silkBiasY = 1;
      }

      const sourceQuality =
        samples[0].source === 'paste' ? 1.0 : samples[0].source === 'mask' ? 0.9 : 0.78;
      const expected = Math.max(2, item.pins);
      const confidence = Math.min(1, (samples.length / expected) * sourceQuality);

      result.set(item.designator, {
        padCount: electrical.length,
        holeCount,
        pthCount: pthSamples.length,
        pthSpanX,
        pthSpanY,
        pthCenterX,
        pthCenterY,
        padSpanX,
        padSpanY,
        padCenterOffsetX,
        padCenterOffsetY,
        padBounds: { minX, maxX, minY, maxY },
        edgeCounts,
        hasLargeCenterPad,
        centerPadSize,
        asymmetricTabSide,
        fewPinSide,
        padlessEdge,
        leadAxis,
        silkBiasX,
        silkBiasY,
        localBoardEdge,
        nearestBoardEdgeDist,
        localPads: samples,
        confidence,
      });
    });
  }

  return result;
}
