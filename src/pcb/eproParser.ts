import JSZip from 'jszip';
import { mergeCplAndBom } from './cplBomParser';
import { extractBoardOutline } from './gerberParser';
import type {
  ApertureDef,
  BoardSide,
  BomRecord,
  Bounds2D,
  CplRecord,
  DrillHole,
  GerberDrawOp,
  LayerRole,
  ParsedGerberLayer,
  PcbProject,
  RegionSegment,
} from './types';

const MIL_TO_MM = 0.0254;
const POURED_TO_MM = 0.254; // EasyEDA Pro V3/V4 POURED pourFill paths use 10-mil units

export interface ParsedEproArchive {
  projectName: string;
  boards: PcbProject[];
  warnings: string[];
}

interface RawRecord {
  outer: { type: string; id?: string; ticket?: number };
  inner: Record<string, unknown> | null;
}

interface CollapsedDoc {
  docType: string;
  uuid: string;
  byType: Map<string, RawRecord[]>;
}

interface PtTransform {
  (lx: number, ly: number): [number, number];
}

function emptyBounds(): Bounds2D {
  return { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
}

function expandBounds(b: Bounds2D, x: number, y: number, pad = 0): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  if (x - pad < b.minX) b.minX = x - pad;
  if (x + pad > b.maxX) b.maxX = x + pad;
  if (y - pad < b.minY) b.minY = y - pad;
  if (y + pad > b.maxY) b.maxY = y + pad;
}

function hashSignature(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 1677619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Computes arc center, radius, angles, and direction from endpoints + EasyEDA signed sweepDeg.
 * Verified on EasyEDA Pro V3/V4 .epru: sweepDeg < 0 is CW, sweepDeg > 0 is CCW (in Y-up space).
 */
function arcFromEndpointsSweep(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  sweepDeg: number
): { cx: number; cy: number; r: number; startAngle: number; endAngle: number; cw: boolean } | null {
  if (!Number.isFinite(sweepDeg) || Math.abs(sweepDeg) < 1e-4) return null;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const chord = Math.hypot(dx, dy);
  if (chord < 1e-6) return null;

  const sweepRad = (sweepDeg * Math.PI) / 180;
  const sinHalf = Math.sin(Math.abs(sweepRad) * 0.5);
  if (sinHalf < 1e-6) return null;

  const r = chord / (2 * sinHalf);
  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const nx = -dy / chord;
  const ny = dx / chord;

  // Signed distance along left normal: tan(sweepRad/2) handles minor (<180), semicircle (180), and major (>180)
  const tanHalf = Math.tan(sweepRad * 0.5);
  const h = Math.abs(tanHalf) > 1e8 ? 0 : chord / (2 * tanHalf);
  const cx = mx + nx * h;
  const cy = my + ny * h;

  const startAngle = Math.atan2(y1 - cy, x1 - cx);
  const endAngle = Math.atan2(y2 - cy, x2 - cx);
  return { cx, cy, r, startAngle, endAngle, cw: sweepDeg < 0 };
}

/**
 * Expands EasyEDA Pro ["R", x, y, w, h, angleDeg, radius] rectangle into world-space mm segments.
 * Verified on EasyEDA Pro: local rectangle spans (0,0)..(+w,-h) then rotates CCW by angleDeg around (x,y).
 */
function expandEasyRect(
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  angleDeg: number,
  cornerRadius: number,
  tx: PtTransform,
  flipArcSign: boolean
): { linesAndArcs: Array<{ kind: 'line'; x1: number; y1: number; x2: number; y2: number } | { kind: 'arc'; x1: number; y1: number; x2: number; y2: number; sweepDeg: number }> } {
  const rad = (angleDeg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const r = Math.max(0, Math.min(cornerRadius, Math.abs(rw) * 0.499, Math.abs(rh) * 0.499));

  const pt = (lx: number, ly: number): [number, number] => {
    const wx = rx + lx * c - ly * s;
    const wy = ry + lx * s + ly * c;
    return tx(wx, wy);
  };

  const out: Array<
    | { kind: 'line'; x1: number; y1: number; x2: number; y2: number }
    | { kind: 'arc'; x1: number; y1: number; x2: number; y2: number; sweepDeg: number }
  > = [];

  if (r < 1e-3) {
    const p0 = pt(0, 0);
    const p1 = pt(rw, 0);
    const p2 = pt(rw, -rh);
    const p3 = pt(0, -rh);
    out.push(
      { kind: 'line', x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1] },
      { kind: 'line', x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1] },
      { kind: 'line', x1: p2[0], y1: p2[1], x2: p3[0], y2: p3[1] },
      { kind: 'line', x1: p3[0], y1: p3[1], x2: p0[0], y2: p0[1] }
    );
    return { linesAndArcs: out };
  }

  // Clockwise loop around local (0,0)->(rw,0)->(rw,-rh)->(0,-rh) with -90 deg CW corner arcs
  const sweep = flipArcSign ? 90 : -90;
  const c0a = pt(r, 0);
  const c0b = pt(rw - r, 0);
  const c1a = pt(rw, -r);
  const c1b = pt(rw, -rh + r);
  const c2a = pt(rw - r, -rh);
  const c2b = pt(r, -rh);
  const c3a = pt(0, -rh + r);
  const c3b = pt(0, -r);

  out.push(
    { kind: 'line', x1: c0a[0], y1: c0a[1], x2: c0b[0], y2: c0b[1] },
    { kind: 'arc', x1: c0b[0], y1: c0b[1], x2: c1a[0], y2: c1a[1], sweepDeg: sweep },
    { kind: 'line', x1: c1a[0], y1: c1a[1], x2: c1b[0], y2: c1b[1] },
    { kind: 'arc', x1: c1b[0], y1: c1b[1], x2: c2a[0], y2: c2a[1], sweepDeg: sweep },
    { kind: 'line', x1: c2a[0], y1: c2a[1], x2: c2b[0], y2: c2b[1] },
    { kind: 'arc', x1: c2b[0], y1: c2b[1], x2: c3a[0], y2: c3a[1], sweepDeg: sweep },
    { kind: 'line', x1: c3a[0], y1: c3a[1], x2: c3b[0], y2: c3b[1] },
    { kind: 'arc', x1: c3b[0], y1: c3b[1], x2: c0a[0], y2: c0a[1], sweepDeg: sweep }
  );
  return { linesAndArcs: out };
}

/**
 * Parses an EasyEDA Pro path token array into RegionSegments (for filled polygons/pours)
 * or stroked lines/arcs (for outlines/silkscreen).
 * Handles:
 *   - ["R", x, y, w, h, angle, radius]
 *   - ["CIRCLE", cx, cy, r]
 *   - [x0, y0, "L", x1, y1, x2, y2, "ARC", sweepDeg, x3, y3, ...]
 */
function parseEasyPathToSegments(
  rawPath: unknown[],
  tx: PtTransform,
  flipArcSign: boolean
): RegionSegment[] {
  if (!Array.isArray(rawPath) || rawPath.length < 3) return [];

  if (rawPath[0] === 'R' && rawPath.length >= 5) {
    const rx = Number(rawPath[1]) || 0;
    const ry = Number(rawPath[2]) || 0;
    const rw = Number(rawPath[3]) || 0;
    const rh = Number(rawPath[4]) || 0;
    const ang = Number(rawPath[5]) || 0;
    const rad = Number(rawPath[6]) || 0;
    const { linesAndArcs } = expandEasyRect(rx, ry, rw, rh, ang, rad, tx, flipArcSign);
    const segs: RegionSegment[] = [];
    for (let i = 0; i < linesAndArcs.length; i++) {
      const it = linesAndArcs[i];
      if (i === 0) segs.push({ type: 'move', x: it.x1, y: it.y1 });
      if (it.kind === 'line') {
        segs.push({ type: 'line', x: it.x2, y: it.y2 });
      } else {
        const a = arcFromEndpointsSweep(it.x1, it.y1, it.x2, it.y2, it.sweepDeg);
        if (a) segs.push({ type: 'arc', x: it.x2, y: it.y2, ...a });
        else segs.push({ type: 'line', x: it.x2, y: it.y2 });
      }
    }
    return segs;
  }

  if (rawPath[0] === 'CIRCLE' && rawPath.length >= 4) {
    const cx0 = Number(rawPath[1]) || 0;
    const cy0 = Number(rawPath[2]) || 0;
    const r0 = Math.abs(Number(rawPath[3]) || 0);
    if (r0 < 1e-6) return [];
    const pLeft = tx(cx0 - r0, cy0);
    const pRight = tx(cx0 + r0, cy0);
    const pCenter = tx(cx0, cy0);
    const rMm = Math.hypot(pRight[0] - pCenter[0], pRight[1] - pCenter[1]);
    return [
      { type: 'move', x: pLeft[0], y: pLeft[1] },
      {
        type: 'arc',
        x: pRight[0],
        y: pRight[1],
        cx: pCenter[0],
        cy: pCenter[1],
        r: rMm,
        startAngle: Math.PI,
        endAngle: 0,
        cw: false,
      },
      {
        type: 'arc',
        x: pLeft[0],
        y: pLeft[1],
        cx: pCenter[0],
        cy: pCenter[1],
        r: rMm,
        startAngle: 0,
        endAngle: Math.PI,
        cw: false,
      },
    ];
  }

  if (typeof rawPath[0] !== 'number' || typeof rawPath[1] !== 'number') return [];
  const segs: RegionSegment[] = [];
  let [curX, curY] = tx(rawPath[0], rawPath[1]);
  segs.push({ type: 'move', x: curX, y: curY });

  let mode: 'L' | 'ARC' | 'CARC' = 'L';
  let i = 2;
  while (i < rawPath.length) {
    const tok = rawPath[i];
    if (typeof tok === 'string') {
      const u = tok.toUpperCase();
      if (u === 'L') mode = 'L';
      else if (u === 'ARC') mode = 'ARC';
      else if (u === 'CARC') mode = 'CARC';
      i++;
      continue;
    }

    if (mode === 'L') {
      if (i + 1 >= rawPath.length) break;
      const nx0 = Number(rawPath[i]);
      const ny0 = Number(rawPath[i + 1]);
      i += 2;
      if (!Number.isFinite(nx0) || !Number.isFinite(ny0)) continue;
      const [nx, ny] = tx(nx0, ny0);
      segs.push({ type: 'line', x: nx, y: ny });
      curX = nx;
      curY = ny;
    } else if (mode === 'ARC' || mode === 'CARC') {
      if (i + 2 >= rawPath.length) break;
      const sweepRaw = Number(rawPath[i]);
      const nx0 = Number(rawPath[i + 1]);
      const ny0 = Number(rawPath[i + 2]);
      i += 3;
      if (!Number.isFinite(sweepRaw) || !Number.isFinite(nx0) || !Number.isFinite(ny0)) continue;
      const [nx, ny] = tx(nx0, ny0);
      const sweep = flipArcSign ? -sweepRaw : sweepRaw;
      const a = arcFromEndpointsSweep(curX, curY, nx, ny, sweep);
      if (a) {
        segs.push({ type: 'arc', x: nx, y: ny, ...a });
      } else {
        segs.push({ type: 'line', x: nx, y: ny });
      }
      curX = nx;
      curY = ny;
    } else {
      i++;
    }
  }

  return segs;
}

/** Converts RegionSegments into individual stroked line/arc GerberDrawOps (for silkscreen, outlines, tracks). */
function emitSegmentsAsStrokes(
  segs: RegionSegment[],
  widthMm: number,
  targetOps: GerberDrawOp[],
  targetBounds: Bounds2D
): void {
  const ap: ApertureDef = { kind: 'C', diameter: Math.max(0.05, widthMm) };
  const halfW = ap.diameter * 0.5;
  let cx = 0;
  let cy = 0;
  for (const s of segs) {
    if (s.type === 'move') {
      cx = s.x;
      cy = s.y;
    } else if (s.type === 'line') {
      targetOps.push({ type: 'line', x1: cx, y1: cy, x2: s.x, y2: s.y, aperture: ap, polarity: 'D' });
      expandBounds(targetBounds, cx, cy, halfW);
      expandBounds(targetBounds, s.x, s.y, halfW);
      cx = s.x;
      cy = s.y;
    } else if (s.type === 'arc') {
      targetOps.push({
        type: 'arc',
        x1: cx,
        y1: cy,
        x2: s.x,
        y2: s.y,
        cx: s.cx,
        cy: s.cy,
        r: s.r,
        startAngle: s.startAngle,
        endAngle: s.endAngle,
        cw: s.cw,
        aperture: ap,
        polarity: 'D',
      });
      expandBounds(targetBounds, s.cx, s.cy, s.r + halfW);
      cx = s.x;
      cy = s.y;
    }
  }
}

function expandBoundsFromSegments(b: Bounds2D, segs: RegionSegment[]): void {
  for (const s of segs) {
    if (s.type === 'arc') {
      expandBounds(b, s.cx, s.cy, s.r);
    } else {
      expandBounds(b, s.x, s.y);
    }
  }
}

/** Creates a rotated rounded-rectangle / stadium / ellipse / polygon region for an SMD or THT pad. */
function buildPadRegionSegments(
  cxMm: number,
  cyMm: number,
  padType: string,
  wMm: number,
  hMm: number,
  rotDeg: number,
  cornerRadiusPct: number,
  polyPath: unknown[] | undefined,
  txRaw: PtTransform,
  flipArcSign: boolean
): RegionSegment[] {
  if (padType === 'POLYGON' && Array.isArray(polyPath) && polyPath.length >= 3) {
    return parseEasyPathToSegments(polyPath, txRaw, flipArcSign);
  }

  const rad = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const pt = (lx: number, ly: number): [number, number] => [
    cxMm + lx * cos - ly * sin,
    cyMm + lx * sin + ly * cos,
  ];

  if (padType === 'ELLIPSE') {
    const rx = wMm * 0.5;
    const ry = hMm * 0.5;
    const steps = 20;
    const segs: RegionSegment[] = [];
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const [px, py] = pt(Math.cos(a) * rx, Math.sin(a) * ry);
      segs.push(i === 0 ? { type: 'move', x: px, y: py } : { type: 'line', x: px, y: py });
    }
    return segs;
  }

  // RECT or OVAL (OVAL = 100% corner radius; RECT has optional radius in % of min(w,h)/2 or mm)
  const hw = wMm * 0.5;
  const hh = hMm * 0.5;
  const minHalf = Math.min(hw, hh);
  let r = 0;
  if (padType === 'OVAL') {
    r = minHalf * 0.995;
  } else if (cornerRadiusPct > 0) {
    // EasyEDA Pro RECT radius is percentage (0..100) of half the shorter side
    r = Math.min(minHalf * 0.99, (Math.min(100, cornerRadiusPct) / 100) * minHalf);
  }

  if (r < 0.015) {
    const p0 = pt(-hw, -hh);
    const p1 = pt(hw, -hh);
    const p2 = pt(hw, hh);
    const p3 = pt(-hw, hh);
    return [
      { type: 'move', x: p0[0], y: p0[1] },
      { type: 'line', x: p1[0], y: p1[1] },
      { type: 'line', x: p2[0], y: p2[1] },
      { type: 'line', x: p3[0], y: p3[1] },
    ];
  }

  // 4-corner rounded rectangle (CCW)
  const corners: Array<{ cx: number; cy: number; a0: number; a1: number }> = [
    { cx: hw - r, cy: -hh + r, a0: -Math.PI * 0.5, a1: 0 },
    { cx: hw - r, cy: hh - r, a0: 0, a1: Math.PI * 0.5 },
    { cx: -hw + r, cy: hh - r, a0: Math.PI * 0.5, a1: Math.PI },
    { cx: -hw + r, cy: -hh + r, a0: Math.PI, a1: Math.PI * 1.5 },
  ];
  const segs: RegionSegment[] = [];
  const segPerCorner = 4;
  let first = true;
  for (const cn of corners) {
    for (let k = 0; k <= segPerCorner; k++) {
      const a = cn.a0 + ((cn.a1 - cn.a0) * k) / segPerCorner;
      const [px, py] = pt(cn.cx + Math.cos(a) * r, cn.cy + Math.sin(a) * r);
      segs.push(first ? { type: 'move', x: px, y: py } : { type: 'line', x: px, y: py });
      first = false;
    }
  }
  return segs;
}

/** Parses an EasyEDA Pro V3/V4 single-stream .epru (or individual .epcb/.efoo) `outer||inner|` document list. */
function parsePipeLogStream(text: string): CollapsedDoc[] {
  const rawDocs: Array<{ docType: string; uuid: string; records: RawRecord[] }> = [];
  let cur: { docType: string; uuid: string; records: RawRecord[] } | null = null;

  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.length < 4) continue;
    const sep = line.indexOf('||');
    if (sep === -1) continue;

    let outer: { type: string; id?: string; ticket?: number };
    let inner: Record<string, unknown> | null = null;
    try {
      outer = JSON.parse(line.slice(0, sep));
      let rhs = line.slice(sep + 2);
      if (rhs.endsWith('|')) rhs = rhs.slice(0, -1);
      if (rhs && rhs !== 'null') {
        inner = JSON.parse(rhs);
      }
    } catch {
      continue;
    }

    if (outer.type === 'DOCHEAD') {
      cur = {
        docType: String(inner?.docType ?? ''),
        uuid: String(inner?.uuid ?? ''),
        records: [],
      };
      rawDocs.push(cur);
    } else if (cur) {
      cur.records.push({ outer, inner });
    }
  }

  // Collapse eventual-consistency ticket log per (type, id): highest ticket wins; inner === null means deleted
  return rawDocs.map((d) => {
    const latest = new Map<string, { ticket: number; rec: RawRecord }>();
    for (const rec of d.records) {
      const key = `${rec.outer.type}\0${rec.outer.id ?? ''}`;
      const tkt = typeof rec.outer.ticket === 'number' ? rec.outer.ticket : 0;
      const prev = latest.get(key);
      if (!prev || tkt >= prev.ticket) {
        latest.set(key, { ticket: tkt, rec });
      }
    }
    const byType = new Map<string, RawRecord[]>();
    for (const { rec } of latest.values()) {
      if (rec.inner === null) continue;
      let arr = byType.get(rec.outer.type);
      if (!arr) {
        arr = [];
        byType.set(rec.outer.type, arr);
      }
      arr.push(rec);
    }
    return { docType: d.docType, uuid: d.uuid, byType };
  });
}

function resolveTemplateValue(raw: string, attrs: Record<string, unknown>): string {
  const s = raw.trim();
  if (!s) return '';
  const m = s.match(/^=\{([^}]+)\}$/);
  if (m) {
    const v = attrs[m[1]];
    return v !== undefined && v !== null ? String(v).trim() : '';
  }
  return s;
}

function buildLayerIdMap(pcbDoc: CollapsedDoc): {
  idToRole: Map<number, LayerRole>;
  copperLayerCount: number;
  thicknessMm: number;
} {
  const idToRole = new Map<number, LayerRole>();
  const innerIds: number[] = [];

  const layerRecs = pcbDoc.byType.get('LAYER') ?? [];
  for (const rec of layerRecs) {
    const inn = rec.inner;
    if (!inn) continue;
    let lid = -1;
    try {
      const parsedId = JSON.parse(String(rec.outer.id ?? ''));
      if (Array.isArray(parsedId) && parsedId.length >= 2) lid = Number(parsedId[1]);
    } catch {
      continue;
    }
    if (!Number.isFinite(lid)) continue;
    const lt = String(inn.layerType ?? '');
    const used = Boolean(inn.use);

    if (lt === 'TOP') idToRole.set(lid, 'topCopper');
    else if (lt === 'BOTTOM') idToRole.set(lid, 'bottomCopper');
    else if (lt === 'TOP_SILK') idToRole.set(lid, 'topSilk');
    else if (lt === 'BOT_SILK') idToRole.set(lid, 'bottomSilk');
    else if (lt === 'TOP_SOLDER_MASK') idToRole.set(lid, 'topMask');
    else if (lt === 'BOT_SOLDER_MASK') idToRole.set(lid, 'bottomMask');
    else if (lt === 'TOP_PASTE_MASK') idToRole.set(lid, 'topPaste');
    else if (lt === 'BOT_PASTE_MASK') idToRole.set(lid, 'bottomPaste');
    else if (lt === 'OUTLINE') idToRole.set(lid, 'outline');
    else if ((lt === 'SIGNAL' || lt === 'PLANE') && used && lid >= 15) {
      innerIds.push(lid);
    }
  }

  // Fallback standard EasyEDA Pro IDs if LAYER table omitted
  if (!idToRole.has(1)) idToRole.set(1, 'topCopper');
  if (!idToRole.has(2)) idToRole.set(2, 'bottomCopper');
  if (!idToRole.has(3)) idToRole.set(3, 'topSilk');
  if (!idToRole.has(4)) idToRole.set(4, 'bottomSilk');
  if (!idToRole.has(5)) idToRole.set(5, 'topMask');
  if (!idToRole.has(6)) idToRole.set(6, 'bottomMask');
  if (!idToRole.has(7)) idToRole.set(7, 'topPaste');
  if (!idToRole.has(8)) idToRole.set(8, 'bottomPaste');
  if (!idToRole.has(11)) idToRole.set(11, 'outline');

  innerIds.sort((a, b) => a - b);
  const innerRoles: LayerRole[] = ['inner1', 'inner2', 'inner3', 'inner4'];
  innerIds.forEach((lid, idx) => {
    if (idx < innerRoles.length) idToRole.set(lid, innerRoles[idx]);
  });

  // Compute physical board thickness from LAYER_PHYS (mil -> mm), defaulting to 1.6mm if invalid
  let totalMil = 0;
  for (const rec of pcbDoc.byType.get('LAYER_PHYS') ?? []) {
    const t = Number(rec.inner?.thickness ?? 0);
    if (Number.isFinite(t) && t > 0) totalMil += t;
  }
  const rawMm = totalMil * MIL_TO_MM;
  const thicknessMm = rawMm >= 0.4 && rawMm <= 3.5 ? Number(rawMm.toFixed(2)) : 1.6;

  return {
    idToRole,
    copperLayerCount: 2 + innerIds.length,
    thicknessMm,
  };
}

function flipSideLayerId(layerId: number, isBot: boolean): number {
  if (!isBot) return layerId;
  if (layerId === 1) return 2;
  if (layerId === 2) return 1;
  if (layerId === 3) return 4;
  if (layerId === 4) return 3;
  if (layerId === 5) return 6;
  if (layerId === 6) return 5;
  if (layerId === 7) return 8;
  if (layerId === 8) return 7;
  if (layerId === 9) return 10;
  if (layerId === 10) return 9;
  return layerId;
}

function buildPcbProjectFromDoc(
  projectTitle: string,
  archiveFileName: string,
  pcbDoc: CollapsedDoc,
  boardTitle: string,
  devices: Map<string, Record<string, unknown>>,
  footprints: Map<string, CollapsedDoc>
): PcbProject {
  const pcbMeta = pcbDoc.byType.get('META')?.[0]?.inner ?? {};
  const pcbTitle = String(pcbMeta.title ?? boardTitle ?? 'PCB');
  const displayBoardTitle =
    boardTitle && !pcbTitle.toLowerCase().startsWith(boardTitle.toLowerCase())
      ? `${boardTitle} - ${pcbTitle}`
      : pcbTitle;

  const { idToRole, copperLayerCount, thicknessMm } = buildLayerIdMap(pcbDoc);
  const layers: Partial<Record<LayerRole, ParsedGerberLayer>> = {};
  const drills: DrillHole[] = [];
  const warnings: string[] = [];

  const getLayer = (role: LayerRole): ParsedGerberLayer => {
    let layer = layers[role];
    if (!layer) {
      layer = {
        role,
        fileName: `${pcbTitle}.${role}`,
        ops: [],
        bounds: emptyBounds(),
        hasClearPolarity: false,
      };
      layers[role] = layer;
    }
    return layer;
  };

  const addRegion = (role: LayerRole, segments: RegionSegment[], evenOdd = false): void => {
    if (segments.length < 3) return;
    const layer = getLayer(role);
    layer.ops.push({ type: 'region', segments, polarity: 'D', evenOdd });
    expandBoundsFromSegments(layer.bounds, segments);
  };

  const emitPad = (
    pad: Record<string, unknown>,
    tx: PtTransform,
    compAngleDeg: number,
    isBot: boolean
  ): { wx: number; wy: number; isPth: boolean } => {
    const rawLid = Number(pad.layerId ?? 1);
    const lid = rawLid === 12 ? 12 : flipSideLayerId(rawLid, isBot);
    const lx = Number(pad.centerX ?? 0);
    const ly = Number(pad.centerY ?? 0);
    const [wx, wy] = tx(lx, ly);

    const dp = (pad.defaultPad ?? {}) as Record<string, unknown>;
    const padType = String(dp.padType ?? 'RECT').toUpperCase();
    const wMm = Number(dp.width ?? 0) * MIL_TO_MM;
    const hMm = Number(dp.height ?? wMm / MIL_TO_MM) * MIL_TO_MM;
    const radiusPct = Number(dp.radius ?? 0);
    const localAngle = Number(pad.padAngle ?? 0);
    const worldAngle = (isBot ? -localAngle : localAngle) + compAngleDeg;

    const polyPath = Array.isArray(dp.path) ? (dp.path as unknown[]) : undefined;
    const copperSegs = buildPadRegionSegments(
      wx,
      wy,
      padType,
      wMm,
      hMm,
      worldAngle,
      radiusPct,
      polyPath,
      tx,
      isBot
    );

    const holeObj = pad.hole as Record<string, unknown> | null | undefined;
    const hasHole = Boolean(holeObj && Number(holeObj.width ?? 0) > 0);
    const plated = pad.plated !== false;

    const maskExpTop =
      pad.topSolderExpansion !== null && pad.topSolderExpansion !== undefined
        ? Number(pad.topSolderExpansion) * MIL_TO_MM
        : 0.05;
    const maskExpBot =
      pad.bottomSolderExpansion !== null && pad.bottomSolderExpansion !== undefined
        ? Number(pad.bottomSolderExpansion) * MIL_TO_MM
        : 0.05;

    const emitOnSide = (side: 'T' | 'B'): void => {
      const cuRole: LayerRole = side === 'T' ? 'topCopper' : 'bottomCopper';
      const maskRole: LayerRole = side === 'T' ? 'topMask' : 'bottomMask';
      const pasteRole: LayerRole = side === 'T' ? 'topPaste' : 'bottomPaste';
      addRegion(cuRole, copperSegs);

      const exp = side === 'T' ? maskExpTop : maskExpBot;
      if (padType === 'POLYGON') {
        addRegion(maskRole, copperSegs);
      } else {
        const maskSegs = buildPadRegionSegments(
          wx,
          wy,
          padType,
          Math.max(0.05, wMm + exp * 2),
          Math.max(0.05, hMm + exp * 2),
          worldAngle,
          radiusPct,
          undefined,
          tx,
          isBot
        );
        addRegion(maskRole, maskSegs);
      }

      if (!hasHole) {
        addRegion(pasteRole, copperSegs);
      }
    };

    if (lid === 12) {
      emitOnSide('T');
      emitOnSide('B');
    } else if (lid === 1) {
      emitOnSide('T');
    } else if (lid === 2) {
      emitOnSide('B');
    }

    if (hasHole && holeObj) {
      const holeType = String(holeObj.holeType ?? 'ROUND').toUpperCase();
      const hw = Number(holeObj.width ?? 0) * MIL_TO_MM;
      const hh = Number(holeObj.height ?? holeObj.width ?? 0) * MIL_TO_MM;
      const role: DrillHole['role'] = plated ? 'drillPth' : 'drillNpth';

      if (holeType === 'SLOT' && Math.abs(hw - hh) > 0.05) {
        const dia = Math.min(hw, hh);
        const halfSlot = Math.max(0, Math.max(hw, hh) - dia) * 0.5;
        const slotAngle = ((worldAngle + (hh > hw ? 90 : 0)) * Math.PI) / 180;
        const dx = Math.cos(slotAngle) * halfSlot;
        const dy = Math.sin(slotAngle) * halfSlot;
        drills.push({
          x: wx - dx,
          y: wy - dy,
          x2: wx + dx,
          y2: wy + dy,
          diameter: dia,
          plated,
          isVia: false,
          role,
        });
      } else {
        drills.push({
          x: wx,
          y: wy,
          diameter: Math.max(hw, hh),
          plated,
          isVia: false,
          role,
        });
      }
    }

    return { wx, wy, isPth: hasHole && plated };
  };

  const identityTx: PtTransform = (x, y) => [x * MIL_TO_MM, y * MIL_TO_MM];
  const pouredTx: PtTransform = (x, y) => [x * POURED_TO_MM, y * POURED_TO_MM];

  // 1. Standalone PCB LINEs (copper tracks, silkscreen, outline)
  for (const rec of pcbDoc.byType.get('LINE') ?? []) {
    const inn = rec.inner;
    if (!inn) continue;
    const role = idToRole.get(Number(inn.layerId ?? 0));
    if (!role) continue;
    const x1 = Number(inn.startX ?? 0) * MIL_TO_MM;
    const y1 = Number(inn.startY ?? 0) * MIL_TO_MM;
    const x2 = Number(inn.endX ?? 0) * MIL_TO_MM;
    const y2 = Number(inn.endY ?? 0) * MIL_TO_MM;
    const w = Math.max(0.05, Number(inn.width ?? 6) * MIL_TO_MM);
    const layer = getLayer(role);
    layer.ops.push({ type: 'line', x1, y1, x2, y2, aperture: { kind: 'C', diameter: w }, polarity: 'D' });
    expandBounds(layer.bounds, x1, y1, w * 0.5);
    expandBounds(layer.bounds, x2, y2, w * 0.5);
  }

  // 2. Standalone PCB ARCs
  for (const rec of pcbDoc.byType.get('ARC') ?? []) {
    const inn = rec.inner;
    if (!inn) continue;
    const role = idToRole.get(Number(inn.layerId ?? 0));
    if (!role) continue;
    const x1 = Number(inn.startX ?? 0) * MIL_TO_MM;
    const y1 = Number(inn.startY ?? 0) * MIL_TO_MM;
    const x2 = Number(inn.endX ?? 0) * MIL_TO_MM;
    const y2 = Number(inn.endY ?? 0) * MIL_TO_MM;
    const sweepDeg = Number(inn.angle ?? 0);
    const w = Math.max(0.05, Number(inn.width ?? 6) * MIL_TO_MM);
    const a = arcFromEndpointsSweep(x1, y1, x2, y2, sweepDeg);
    const layer = getLayer(role);
    if (a) {
      layer.ops.push({
        type: 'arc',
        x1,
        y1,
        x2,
        y2,
        ...a,
        aperture: { kind: 'C', diameter: w },
        polarity: 'D',
      });
      expandBounds(layer.bounds, a.cx, a.cy, a.r + w * 0.5);
    } else {
      layer.ops.push({ type: 'line', x1, y1, x2, y2, aperture: { kind: 'C', diameter: w }, polarity: 'D' });
    }
  }

  // 3. Standalone PCB POLYs (including BOARD_OUTLINE on layer 11 & silkscreen frames)
  for (const rec of pcbDoc.byType.get('POLY') ?? []) {
    const inn = rec.inner;
    if (!inn || !Array.isArray(inn.path)) continue;
    const lid = Number(inn.layerId ?? 0);
    const role = idToRole.get(lid);
    if (!role) continue;
    const w = Math.max(0.05, Number(inn.width ?? 6) * MIL_TO_MM);
    const segs = parseEasyPathToSegments(inn.path as unknown[], identityTx, false);
    const layer = getLayer(role);
    emitSegmentsAsStrokes(segs, w, layer.ops, layer.bounds);
  }

  // 4. Standalone PCB FILLs and TEARDROPs
  for (const rec of pcbDoc.byType.get('FILL') ?? []) {
    const inn = rec.inner;
    if (!inn || !Array.isArray(inn.path)) continue;
    const role = idToRole.get(Number(inn.layerId ?? 0));
    if (!role) continue;
    const allSegs: RegionSegment[] = [];
    for (const sub of inn.path as unknown[]) {
      if (Array.isArray(sub)) {
        allSegs.push(...parseEasyPathToSegments(sub, identityTx, false));
      }
    }
    addRegion(role, allSegs, (inn.path as unknown[]).length > 1);
  }

  for (const rec of pcbDoc.byType.get('TEARDROP') ?? []) {
    const inn = rec.inner;
    if (!inn || !Array.isArray(inn.path)) continue;
    const role = idToRole.get(Number(inn.layerId ?? 0));
    if (!role) continue;
    const segs = parseEasyPathToSegments(inn.path as unknown[], identityTx, false);
    addRegion(role, segs, false);
  }

  // 5. Pre-computed Copper Pours (POURED linked to active POUR -> exact Gerber-grade clipped copper zones!)
  const activePours = new Map<string, Record<string, unknown>>();
  for (const rec of pcbDoc.byType.get('POUR') ?? []) {
    if (rec.outer.id && rec.inner) {
      activePours.set(rec.outer.id, rec.inner);
    }
  }
  for (const rec of pcbDoc.byType.get('POURED') ?? []) {
    const inn = rec.inner;
    if (!inn) continue;
    let pourId = '';
    try {
      const idArr = JSON.parse(String(rec.outer.id ?? ''));
      if (Array.isArray(idArr) && idArr.length >= 2) pourId = String(idArr[1]);
    } catch {
      pourId = String(rec.outer.id ?? '');
    }
    const pour = activePours.get(pourId);
    if (!pour) continue;
    const role = idToRole.get(Number(pour.layerId ?? 0));
    if (!role) continue;

    const fills = Array.isArray(inn.pourFill) ? (inn.pourFill as Array<Record<string, unknown>>) : [];
    for (const pf of fills) {
      const paths = Array.isArray(pf.path) ? (pf.path as unknown[]) : [];
      if (paths.length === 0) continue;
      const allSegs: RegionSegment[] = [];
      for (const sp of paths) {
        if (Array.isArray(sp)) {
          allSegs.push(...parseEasyPathToSegments(sp, pouredTx, false));
        }
      }
      if (allSegs.length >= 3) {
        addRegion(role, allSegs, true);
      }
    }
  }

  // 6. Standalone PCB VIAs
  for (const rec of pcbDoc.byType.get('VIA') ?? []) {
    const inn = rec.inner;
    if (!inn) continue;
    const vx = Number(inn.centerX ?? 0) * MIL_TO_MM;
    const vy = Number(inn.centerY ?? 0) * MIL_TO_MM;
    const holeDia = Math.max(0.15, Number(inn.holeDiameter ?? 12) * MIL_TO_MM);
    const viaDia = Math.max(holeDia + 0.08, Number(inn.viaDiameter ?? 20) * MIL_TO_MM);

    drills.push({
      x: vx,
      y: vy,
      diameter: holeDia,
      plated: true,
      isVia: true,
      role: 'drillVia',
    });

    const cuAp: ApertureDef = { kind: 'C', diameter: viaDia };
    for (const r of ['topCopper', 'bottomCopper'] as const) {
      const l = getLayer(r);
      l.ops.push({ type: 'flash', x: vx, y: vy, aperture: cuAp, polarity: 'D' });
      expandBounds(l.bounds, vx, vy, viaDia * 0.5);
    }
    // Untented via mask openings unless explicitly tented
    const topExp = inn.topSolderExpansion;
    const botExp = inn.bottomSolderExpansion;
    if (topExp === null || topExp === undefined || Number(topExp) > -viaDia / MIL_TO_MM * 0.4) {
      const l = getLayer('topMask');
      l.ops.push({ type: 'flash', x: vx, y: vy, aperture: cuAp, polarity: 'D' });
      expandBounds(l.bounds, vx, vy, viaDia * 0.5);
    }
    if (botExp === null || botExp === undefined || Number(botExp) > -viaDia / MIL_TO_MM * 0.4) {
      const l = getLayer('bottomMask');
      l.ops.push({ type: 'flash', x: vx, y: vy, aperture: cuAp, polarity: 'D' });
      expandBounds(l.bounds, vx, vy, viaDia * 0.5);
    }
  }

  // 7. Standalone PCB PADs (mounting holes, fiducials, test pads)
  for (const rec of pcbDoc.byType.get('PAD') ?? []) {
    if (rec.inner) emitPad(rec.inner, identityTx, 0, false);
  }

  // 8. Standalone PCB Silkscreen STRINGs
  for (const rec of pcbDoc.byType.get('STRING') ?? []) {
    const inn = rec.inner;
    if (!inn) continue;
    const lid = Number(inn.layerId ?? 0);
    const role = idToRole.get(lid);
    if (role !== 'topSilk' && role !== 'bottomSilk') continue;
    const txt = String(inn.text ?? '').trim();
    if (!txt) continue;
    const x = Number(inn.x ?? 0) * MIL_TO_MM;
    const y = Number(inn.y ?? 0) * MIL_TO_MM;
    const fontSize = Math.max(0.45, Number(inn.fontSize ?? 40) * MIL_TO_MM * 0.88);
    const angle = ((Number(inn.angle ?? 0) % 360) + 360) % 360;
    const layer = getLayer(role);
    layer.ops.push({
      type: 'text',
      x,
      y,
      text: txt,
      fontSize,
      angle,
      mirror: Boolean(inn.mirror) || role === 'bottomSilk',
      polarity: 'D',
    });
    expandBounds(layer.bounds, x, y, fontSize);
  }

  // 9. COMPONENT instances + Footprint expansion + BOM extraction
  const attrsByParent = new Map<string, Map<string, { value: string; rec: Record<string, unknown> }>>();
  for (const rec of pcbDoc.byType.get('ATTR') ?? []) {
    const inn = rec.inner;
    if (!inn) continue;
    const pid = String(inn.parentId ?? '');
    const key = String(inn.key ?? '');
    if (!pid || !key) continue;
    let map = attrsByParent.get(pid);
    if (!map) {
      map = new Map();
      attrsByParent.set(pid, map);
    }
    map.set(key, { value: String(inn.value ?? ''), rec: inn });
  }

  const cplRecords: CplRecord[] = [];
  const bomRecords: BomRecord[] = [];
  const usedDesignators = new Set<string>();
  let anonCounter = 1;

  for (const rec of pcbDoc.byType.get('COMPONENT') ?? []) {
    const comp = rec.inner;
    const cid = rec.outer.id ?? '';
    if (!comp || !cid) continue;

    const attrMap = attrsByParent.get(cid);
    const getAttr = (k: string): string => attrMap?.get(k)?.value?.trim() ?? '';

    const isBot = Number(comp.layerId ?? 1) === 2;
    const side: BoardSide = isBot ? 'B' : 'T';
    const cxMil = Number(comp.x ?? 0);
    const cyMil = Number(comp.y ?? 0);
    const angleDeg = Number(comp.angle ?? 0);
    const normAngle = ((angleDeg % 360) + 360) % 360;
    const rad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    // Exact verified transform (0.0007mm max error on Top & Bottom!): mirror Y for bottom, rotate CCW by angle, translate
    const compTx: PtTransform = (lx, ly) => {
      const my = isBot ? -ly : ly;
      const wx = cxMil + lx * cos - my * sin;
      const wy = cyMil + lx * sin + my * cos;
      return [wx * MIL_TO_MM, wy * MIL_TO_MM];
    };

    const fpUuid = getAttr('Footprint');
    const devUuid = getAttr('Device');
    const fpDoc = footprints.get(fpUuid);
    const devMeta = devices.get(devUuid);
    const devAttrs = (devMeta?.attributes ?? {}) as Record<string, unknown>;

    const fpTitle = String(fpDoc?.byType.get('META')?.[0]?.inner?.title ?? devAttrs['Supplier Footprint'] ?? '').trim();
    const devTitle = String(devMeta?.title ?? '').trim();

    let designator = getAttr('Designator');
    if (!designator) {
      designator = `P${anonCounter++}`;
    }
    if (usedDesignators.has(designator)) {
      let suffix = 2;
      while (usedDesignators.has(`${designator}_${suffix}`)) suffix++;
      designator = `${designator}_${suffix}`;
    }

    // Expand footprint PADs + silkscreen/copper/mask graphics onto board layers
    let padCount = 0;
    let hasPth = false;
    let pad1X: number | undefined;
    let pad1Y: number | undefined;
    let firstPadPos: [number, number] | null = null;

    if (fpDoc) {
      for (const pRec of fpDoc.byType.get('PAD') ?? []) {
        if (!pRec.inner) continue;
        padCount++;
        const { wx, wy, isPth } = emitPad(pRec.inner, compTx, angleDeg, isBot);
        if (isPth) hasPth = true;
        if (!firstPadPos) firstPadPos = [wx, wy];
        const num = String(pRec.inner.num ?? '').trim().toUpperCase();
        if (num === '1' || (pad1X === undefined && (num === 'K' || num === 'C'))) {
          pad1X = wx;
          pad1Y = wy;
        }
      }
      if (pad1X === undefined && firstPadPos) {
        pad1X = firstPadPos[0];
        pad1Y = firstPadPos[1];
      }

      // Footprint silkscreen / copper / mask / outline POLY & LINE & FILL
      for (const polyRec of fpDoc.byType.get('POLY') ?? []) {
        const inn = polyRec.inner;
        if (!inn || !Array.isArray(inn.path)) continue;
        const rawLid = Number(inn.layerId ?? 0);
        const lid = flipSideLayerId(rawLid, isBot);
        const role = idToRole.get(lid);
        if (!role) continue;
        const w = Math.max(0.05, Number(inn.width ?? 6) * MIL_TO_MM);
        const segs = parseEasyPathToSegments(inn.path as unknown[], compTx, isBot);
        const layer = getLayer(role);
        emitSegmentsAsStrokes(segs, w, layer.ops, layer.bounds);
      }

      for (const lineRec of fpDoc.byType.get('LINE') ?? []) {
        const inn = lineRec.inner;
        if (!inn) continue;
        const lid = flipSideLayerId(Number(inn.layerId ?? 0), isBot);
        const role = idToRole.get(lid);
        if (!role) continue;
        const [x1, y1] = compTx(Number(inn.startX ?? 0), Number(inn.startY ?? 0));
        const [x2, y2] = compTx(Number(inn.endX ?? 0), Number(inn.endY ?? 0));
        const w = Math.max(0.05, Number(inn.width ?? 6) * MIL_TO_MM);
        const layer = getLayer(role);
        layer.ops.push({ type: 'line', x1, y1, x2, y2, aperture: { kind: 'C', diameter: w }, polarity: 'D' });
        expandBounds(layer.bounds, x1, y1, w * 0.5);
        expandBounds(layer.bounds, x2, y2, w * 0.5);
      }

      for (const fillRec of fpDoc.byType.get('FILL') ?? []) {
        const inn = fillRec.inner;
        if (!inn || !Array.isArray(inn.path)) continue;
        const lid = flipSideLayerId(Number(inn.layerId ?? 0), isBot);
        const role = idToRole.get(lid);
        if (!role) continue;
        const allSegs: RegionSegment[] = [];
        for (const sub of inn.path as unknown[]) {
          if (Array.isArray(sub)) allSegs.push(...parseEasyPathToSegments(sub, compTx, isBot));
        }
        addRegion(role, allSegs, (inn.path as unknown[]).length > 1);
      }
    }

    // Visible Designator silkscreen text on PCB
    const desAttr = attrMap?.get('Designator')?.rec;
    if (desAttr && desAttr.valueVisible && desAttr.x !== null && desAttr.y !== null) {
      const role = idToRole.get(Number(desAttr.layerId ?? (isBot ? 4 : 3)));
      if (role === 'topSilk' || role === 'bottomSilk') {
        const l = getLayer(role);
        const txX = Number(desAttr.x) * MIL_TO_MM;
        const txY = Number(desAttr.y) * MIL_TO_MM;
        const fs = Math.max(0.45, Number(desAttr.fontSize ?? 39) * MIL_TO_MM * 0.85);
        const ang = ((Number(desAttr.angle ?? 0) % 360) + 360) % 360;
        l.ops.push({
          type: 'text',
          x: txX,
          y: txY,
          text: designator,
          fontSize: fs,
          angle: ang,
          mirror: Boolean(desAttr.mirror) || role === 'bottomSilk',
          polarity: 'D',
        });
        expandBounds(l.bounds, txX, txY, fs);
      }
    }

    // Skip purely decorative/mechanical components with 0 pads and no electrical designator
    if (padCount === 0 && !/^(?:R|C|L|U|Q|D|J|SW|TP|X|Y|F|FB|BZ|LED)\d/i.test(designator)) {
      continue;
    }

    usedDesignators.add(designator);

    const resolvedName =
      getAttr('Name') ||
      resolveTemplateValue(String(devAttrs['Name'] ?? ''), devAttrs);
    const rawVal =
      getAttr('Value') ||
      String(devAttrs['Value'] ?? '').trim() ||
      resolvedName ||
      devTitle;
    const mpn = String(devAttrs['Manufacturer Part'] ?? devTitle ?? '').trim();
    const manufacturer = String(devAttrs['Manufacturer'] ?? '').trim();
    const supplierPart = String(devAttrs['Supplier Part'] ?? '').trim();
    const supplier = String(devAttrs['Supplier'] ?? '').trim();
    const description = String(devAttrs['Description'] ?? devAttrs['LCSC Part Name'] ?? '').trim();

    cplRecords.push({
      designator,
      side,
      x: cxMil * MIL_TO_MM,
      y: cyMil * MIL_TO_MM,
      pad1X,
      pad1Y,
      rotation: normAngle,
      footprint: fpTitle || String(devAttrs['Supplier Footprint'] ?? ''),
      comment: rawVal,
      device: devTitle || rawVal,
      pins: Math.max(1, padCount),
      smd: !hasPth,
    });

    bomRecords.push({
      designators: [designator],
      value: rawVal,
      comment: rawVal,
      footprint: fpTitle || String(devAttrs['Supplier Footprint'] ?? ''),
      mpn,
      manufacturer,
      supplierPart,
      supplier,
      description,
    });
  }

  const { components, bomGroups } = mergeCplAndBom(cplRecords, bomRecords);

  // Fallback bounds across copper, drills, and components
  const fallbackBounds = emptyBounds();
  for (const layer of Object.values(layers)) {
    if (!layer || layer.role === 'drillDrawing' || layer.role === 'document') continue;
    if (Number.isFinite(layer.bounds.minX)) {
      expandBounds(fallbackBounds, layer.bounds.minX, layer.bounds.minY);
      expandBounds(fallbackBounds, layer.bounds.maxX, layer.bounds.maxY);
    }
  }
  for (const c of components) {
    expandBounds(fallbackBounds, c.x, c.y, 1.5);
  }

  const outline = extractBoardOutline(layers.outline, fallbackBounds);
  const width = Math.max(1, outline.bounds.maxX - outline.bounds.minX);
  const height = Math.max(1, outline.bounds.maxY - outline.bounds.minY);

  const sigSeed = [
    projectTitle,
    pcbDoc.uuid,
    displayBoardTitle,
    width.toFixed(1),
    height.toFixed(1),
    components.map((c) => c.designator).join(','),
  ].join('#');

  const layerSummary = Object.values(layers)
    .filter((l): l is ParsedGerberLayer => Boolean(l))
    .map((l) => ({ fileName: l.fileName, role: l.role }));

  return {
    name: projectTitle,
    boardId: pcbDoc.uuid,
    boardTitle: displayBoardTitle,
    signature: `epro_${hashSignature(sigSeed)}`,
    isSyntheticDemo: false,
    width,
    height,
    thickness: thicknessMm,
    copperLayerCount,
    bounds: outline.bounds,
    outline,
    layers,
    drills,
    components,
    bomGroups,
    filesSummary: {
      gerberFiles: layerSummary,
      eproFileName: archiveFileName,
      warnings,
    },
  };
}

/**
 * Parses an EasyEDA Pro .epro2 (V3/V4 with project2.json + *.epru) or .epro (multi-file ZIP) archive
 * completely client-side and returns every PCB board in the project ready for 3D rendering.
 */
export async function parseEproArchive(
  data: File | ArrayBuffer | Uint8Array,
  fileName: string
): Promise<ParsedEproArchive> {
  const zip = await JSZip.loadAsync(data);
  const warnings: string[] = [];

  let projectName = fileName
    .replace(/\.epro2?$/i, '')
    .replace(/^ProPrj[_ -]*/i, '')
    .trim() || 'EasyEDA Pro Project';

  // Read project2.json (V3/V4) or project.json (V2)
  const project2Entry = zip.file('project2.json') ?? zip.file(/project2\.json$/i)[0];
  const project1Entry = zip.file('project.json') ?? zip.file(/project\.json$/i)[0];

  if (project2Entry) {
    try {
      const meta = JSON.parse(await project2Entry.async('string')) as Record<string, unknown>;
      if (meta.title) projectName = String(meta.title).trim();
    } catch {
      // keep filename fallback
    }
  } else if (project1Entry) {
    try {
      const meta = JSON.parse(await project1Entry.async('string')) as Record<string, unknown>;
      if (meta.title) projectName = String(meta.title).trim();
    } catch {
      // keep filename fallback
    }
  }

  const allDocs: CollapsedDoc[] = [];

  // Path A: EasyEDA Pro V3/V4 single-stream *.epru inside .epro2
  const epruEntries = zip.file(/\.epru$/i);
  if (epruEntries.length > 0) {
    for (const entry of epruEntries) {
      const text = await entry.async('string');
      allDocs.push(...parsePipeLogStream(text));
    }
  } else {
    // Path B: EasyEDA Pro V2/V3 multi-file archive (PCB/*.epcb, FOOTPRINT/*.efoo, DEVICE/*)
    const pipeEntries = Object.values(zip.files).filter(
      (f) => !f.dir && /\.(?:epcb|efoo|edev)$/i.test(f.name)
    );
    for (const entry of pipeEntries) {
      const text = await entry.async('string');
      if (text.includes('||')) {
        const parsed = parsePipeLogStream(text);
        if (parsed.length > 0) {
          allDocs.push(...parsed);
        }
      }
    }
  }

  if (allDocs.length === 0) {
    warnings.push(
      `Không tìm thấy dữ liệu PCB dạng EasyEDA Pro (.epru / .epcb) bên trong tệp ${fileName}`
    );
    return { projectName, boards: [], warnings };
  }

  const devices = new Map<string, Record<string, unknown>>();
  const footprints = new Map<string, CollapsedDoc>();
  const boardMetaMap = new Map<string, { title: string; zIndex: number }>();
  const pcbDocs: CollapsedDoc[] = [];

  for (const doc of allDocs) {
    if (doc.docType === 'DEVICE') {
      const meta = doc.byType.get('META')?.[0]?.inner;
      if (meta) devices.set(doc.uuid, meta);
    } else if (doc.docType === 'FOOTPRINT') {
      footprints.set(doc.uuid, doc);
    } else if (doc.docType === 'BOARD') {
      const meta = doc.byType.get('META')?.[0]?.inner ?? {};
      boardMetaMap.set(doc.uuid, {
        title: String(meta.title ?? '').trim(),
        zIndex: Number(meta.zIndex ?? 999),
      });
    } else if (doc.docType === 'PCB') {
      pcbDocs.push(doc);
    }
  }

  if (pcbDocs.length === 0) {
    warnings.push(`Tệp ${fileName} không chứa bo mạch PCB nào.`);
    return { projectName, boards: [], warnings };
  }

  // Sort PCBs by their parent BOARD zIndex ascending (e.g. Main zIndex=1 before Sensor zIndex=2)
  const annotatedPcbs = pcbDocs.map((pcb, idx) => {
    const meta = pcb.byType.get('META')?.[0]?.inner ?? {};
    const boardUuid = String(meta.board ?? '');
    const bMeta = boardMetaMap.get(boardUuid);
    return {
      pcb,
      boardTitle: bMeta?.title ?? '',
      order: bMeta ? bMeta.zIndex : 1000 + idx,
    };
  });
  annotatedPcbs.sort((a, b) => a.order - b.order);

  const boards = annotatedPcbs.map(({ pcb, boardTitle }) =>
    buildPcbProjectFromDoc(projectName, fileName, pcb, boardTitle, devices, footprints)
  );

  return { projectName, boards, warnings };
}
