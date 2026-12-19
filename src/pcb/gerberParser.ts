import type {
  ApertureDef,
  BoardOutline,
  Bounds2D,
  DrillHole,
  GerberDrawOp,
  LayerRole,
  MacroPrimitive,
  ParsedGerberLayer,
  RegionSegment,
} from './types';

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

export function apertureRadius(ap: ApertureDef): number {
  switch (ap.kind) {
    case 'C':
      return ap.diameter * 0.5;
    case 'R':
    case 'O':
      return Math.hypot(ap.width, ap.height) * 0.5;
    case 'P':
      return ap.diameter * 0.5;
    case 'M':
      return ap.boundRadius;
  }
}

/**
 * Simple arithmetic expression evaluator for RS-274X Aperture Macro formulas.
 * Supports +, -, *, x, /, parentheses, unary minus, and $1..$n parameter substitutions.
 */
function evalMacroExpr(expr: string, vars: Record<number, number>): number {
  const replaced = expr
    .trim()
    .replace(/\$(\d+)/g, (_, idx: string) => {
      const val = vars[Number(idx)] ?? 0;
      return `(${val})`;
    })
    .replace(/[xX]/g, '*');

  let pos = 0;
  const s = replaced.replace(/\s+/g, '');

  function parseAddSub(): number {
    let left = parseMulDiv();
    while (pos < s.length && (s[pos] === '+' || s[pos] === '-')) {
      const op = s[pos++];
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv(): number {
    let left = parseUnary();
    while (pos < s.length && (s[pos] === '*' || s[pos] === '/')) {
      const op = s[pos++];
      const right = parseUnary();
      left = op === '*' ? left * right : right !== 0 ? left / right : 0;
    }
    return left;
  }

  function parseUnary(): number {
    if (s[pos] === '+') {
      pos++;
      return parseUnary();
    }
    if (s[pos] === '-') {
      pos++;
      return -parseUnary();
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (s[pos] === '(') {
      pos++;
      const val = parseAddSub();
      if (s[pos] === ')') pos++;
      return val;
    }
    const start = pos;
    while (pos < s.length && /[0-9.eE]/.test(s[pos])) {
      if ((s[pos] === 'e' || s[pos] === 'E') && (s[pos + 1] === '+' || s[pos + 1] === '-')) {
        pos += 2;
      } else {
        pos++;
      }
    }
    const num = Number(s.slice(start, pos));
    return Number.isFinite(num) ? num : 0;
  }

  const res = parseAddSub();
  return Number.isFinite(res) ? res : 0;
}

function instantiateMacro(
  name: string,
  bodyLines: string[],
  params: number[],
  unitScale: number
): ApertureDef {
  const vars: Record<number, number> = {};
  params.forEach((p, idx) => {
    vars[idx + 1] = p;
  });

  const primitives: MacroPrimitive[] = [];
  let maxR = 0.05;

  for (const raw of bodyLines) {
    const line = raw.trim();
    if (!line || line.startsWith('0 ')) continue;

    // Variable definition like $4=$1/2
    const varMatch = line.match(/^\$(\d+)=(.+)$/);
    if (varMatch) {
      vars[Number(varMatch[1])] = evalMacroExpr(varMatch[2], vars);
      continue;
    }

    const parts = line.split(',').map((t) => t.trim());
    const code = Number(parts[0]);
    if (!Number.isFinite(code)) continue;
    const nums = parts.slice(1).map((p) => evalMacroExpr(p, vars));

    if (code === 1 && nums.length >= 4) {
      const exposure = nums[0] !== 0;
      const diameter = nums[1] * unitScale;
      const cx = nums[2] * unitScale;
      const cy = nums[3] * unitScale;
      const rot = nums[4] ?? 0;
      primitives.push({ kind: 'circle', exposure, diameter, cx, cy, rot });
      maxR = Math.max(maxR, Math.hypot(cx, cy) + diameter * 0.5);
    } else if (code === 4 && nums.length >= 8) {
      const exposure = nums[0] !== 0;
      const nVerts = Math.max(3, Math.round(nums[1]));
      const points: Array<[number, number]> = [];
      for (let i = 0; i <= nVerts; i++) {
        const px = nums[2 + i * 2];
        const py = nums[3 + i * 2];
        if (px !== undefined && py !== undefined) {
          const sx = px * unitScale;
          const sy = py * unitScale;
          points.push([sx, sy]);
          maxR = Math.max(maxR, Math.hypot(sx, sy));
        }
      }
      const rot = nums[2 + (nVerts + 1) * 2] ?? 0;
      if (points.length >= 3) {
        primitives.push({ kind: 'outline', exposure, points, rot });
      }
    } else if (code === 5 && nums.length >= 6) {
      const exposure = nums[0] !== 0;
      const vertices = Math.max(3, Math.round(nums[1]));
      const cx = nums[2] * unitScale;
      const cy = nums[3] * unitScale;
      const diameter = nums[4] * unitScale;
      const rot = nums[5] ?? 0;
      primitives.push({ kind: 'polygon', exposure, vertices, cx, cy, diameter, rot });
      maxR = Math.max(maxR, Math.hypot(cx, cy) + diameter * 0.5);
    } else if (code === 20 && nums.length >= 7) {
      const exposure = nums[0] !== 0;
      const width = nums[1] * unitScale;
      const x1 = nums[2] * unitScale;
      const y1 = nums[3] * unitScale;
      const x2 = nums[4] * unitScale;
      const y2 = nums[5] * unitScale;
      const rot = nums[6] ?? 0;
      primitives.push({ kind: 'vectorLine', exposure, width, x1, y1, x2, y2, rot });
      maxR = Math.max(maxR, Math.hypot(x1, y1) + width * 0.5, Math.hypot(x2, y2) + width * 0.5);
    } else if (code === 21 && nums.length >= 6) {
      const exposure = nums[0] !== 0;
      const width = nums[1] * unitScale;
      const height = nums[2] * unitScale;
      const cx = nums[3] * unitScale;
      const cy = nums[4] * unitScale;
      const rot = nums[5] ?? 0;
      primitives.push({ kind: 'centerRect', exposure, width, height, cx, cy, rot });
      maxR = Math.max(maxR, Math.hypot(cx, cy) + Math.hypot(width, height) * 0.5);
    } else if (code === 22 && nums.length >= 6) {
      const exposure = nums[0] !== 0;
      const width = nums[1] * unitScale;
      const height = nums[2] * unitScale;
      const llx = nums[3] * unitScale;
      const lly = nums[4] * unitScale;
      const rot = nums[5] ?? 0;
      primitives.push({ kind: 'lowerLeftRect', exposure, width, height, llx, lly, rot });
      maxR = Math.max(maxR, Math.hypot(llx + width, lly + height));
    }
  }

  return { kind: 'M', name, primitives, boundRadius: maxR };
}

function parseGerberNumber(
  raw: string,
  intDigits: number,
  decDigits: number,
  zeroMode: 'L' | 'T',
  unitScale: number
): number {
  let sign = 1;
  let digits = raw;
  if (digits.startsWith('-')) {
    sign = -1;
    digits = digits.slice(1);
  } else if (digits.startsWith('+')) {
    digits = digits.slice(1);
  }
  if (digits.includes('.')) {
    return sign * Number(digits) * unitScale;
  }
  const totalDigits = intDigits + decDigits;
  if (zeroMode === 'T') {
    digits = digits.padEnd(totalDigits, '0');
  }
  const value = Number(digits) / Math.pow(10, decDigits);
  return sign * value * unitScale;
}

function computeArcParams(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  iOff: number,
  jOff: number,
  cw: boolean,
  multiQuadrant: boolean
): { cx: number; cy: number; r: number; startAngle: number; endAngle: number } | null {
  let cx = x1 + iOff;
  let cy = y1 + jOff;

  if (!multiQuadrant) {
    // Single quadrant: I and J are unsigned magnitudes; test 4 center candidates
    const candidates: Array<[number, number]> = [
      [x1 + iOff, y1 + jOff],
      [x1 - iOff, y1 + jOff],
      [x1 + iOff, y1 - jOff],
      [x1 - iOff, y1 - jOff],
    ];
    let bestErr = Infinity;
    for (const [tx, ty] of candidates) {
      const r1 = Math.hypot(x1 - tx, y1 - ty);
      const r2 = Math.hypot(x2 - tx, y2 - ty);
      const err = Math.abs(r1 - r2);
      if (r1 < 1e-6) continue;
      const sa = Math.atan2(y1 - ty, x1 - tx);
      const ea = Math.atan2(y2 - ty, x2 - tx);
      let sweep = cw ? sa - ea : ea - sa;
      while (sweep < 0) sweep += Math.PI * 2;
      if (sweep <= Math.PI * 0.5 + 0.02 && err < bestErr) {
        bestErr = err;
        cx = tx;
        cy = ty;
      }
    }
  }

  const r = Math.hypot(x1 - cx, y1 - cy);
  if (r < 1e-6) return null;

  const startAngle = Math.atan2(y1 - cy, x1 - cx);
  let endAngle = Math.atan2(y2 - cy, x2 - cx);

  const samePoint = Math.hypot(x2 - x1, y2 - y1) < 1e-5;
  if (samePoint) {
    if (multiQuadrant) {
      endAngle = cw ? startAngle - Math.PI * 2 : startAngle + Math.PI * 2;
    } else {
      return null;
    }
  }

  return { cx, cy, r, startAngle, endAngle };
}

export function classifyGerberFile(fileName: string, content: string): LayerRole | 'ignored' {
  const lowerName = fileName.toLowerCase();
  const baseName = lowerName.split('/').pop() ?? lowerName;
  const ext = baseName.includes('.') ? '.' + baseName.split('.').pop() : '';

  // Explicitly skip non-geometry auxiliary files
  if (
    ext === '.txt' &&
    !content.includes('M48') &&
    !content.includes('%FS') &&
    !/drill|ncd|pth|npth/i.test(baseName)
  ) {
    return 'ignored';
  }
  if (ext === '.json' || ext === '.pdf' || ext === '.png' || ext === '.jpg' || ext === '.md') {
    return 'ignored';
  }

  // Check Excellon drill files first
  const headerSlice = content.slice(0, 1500);
  const isExcellon =
    ext === '.drl' ||
    ext === '.xln' ||
    ext === '.exc' ||
    (/(^|\n)\s*M48\b/.test(headerSlice) && /(^|\n)\s*T0?\d+C/i.test(headerSlice));

  if (isExcellon) {
    if (
      /npth|non.?plated/i.test(baseName) ||
      /TYPE\s*=\s*NON_PLATED/i.test(headerSlice)
    ) {
      return 'drillNpth';
    }
    if (/via/i.test(baseName)) {
      return 'drillVia';
    }
    return 'drillPth';
  }

  // Check Gerber X2 %TF.FileFunction metadata
  const tfMatch = headerSlice.match(/%TF\.FileFunction,([^%*]+)\*%/i);
  if (tfMatch) {
    const fn = tfMatch[1].toLowerCase();
    if (fn.startsWith('copper')) {
      if (fn.includes('top')) return 'topCopper';
      if (fn.includes('bot')) return 'bottomCopper';
      const lNum = fn.match(/l(\d+)/);
      if (lNum) {
        const n = Number(lNum[1]);
        if (n === 2) return 'inner1';
        if (n === 3) return 'inner2';
        if (n === 4) return 'inner3';
        return 'inner4';
      }
    }
    if (fn.startsWith('legend') || fn.startsWith('silk')) {
      return fn.includes('bot') ? 'bottomSilk' : 'topSilk';
    }
    if (fn.startsWith('soldermask')) {
      return fn.includes('bot') ? 'bottomMask' : 'topMask';
    }
    if (fn.startsWith('paste')) {
      return fn.includes('bot') ? 'bottomPaste' : 'topPaste';
    }
    if (fn.startsWith('profile')) return 'outline';
  }

  // Check EasyEDA / Altium G04 Layer comment
  const layerComment = headerSlice.match(/G04\s+Layer:\s*([^\r\n*]+)/i)?.[1]?.toLowerCase() ?? '';
  if (layerComment) {
    if (layerComment.includes('toplayer')) return 'topCopper';
    if (layerComment.includes('bottomlayer')) return 'bottomCopper';
    if (layerComment.includes('innerlayer1')) return 'inner1';
    if (layerComment.includes('innerlayer2')) return 'inner2';
    if (layerComment.includes('innerlayer3')) return 'inner3';
    if (layerComment.includes('innerlayer4')) return 'inner4';
    if (layerComment.includes('topsilk')) return 'topSilk';
    if (layerComment.includes('bottomsilk')) return 'bottomSilk';
    if (layerComment.includes('topsoldermask')) return 'topMask';
    if (layerComment.includes('bottomsoldermask')) return 'bottomMask';
    if (layerComment.includes('toppaste')) return 'topPaste';
    if (layerComment.includes('bottompaste')) return 'bottomPaste';
    if (layerComment.includes('boardoutline') || layerComment.includes('outline')) return 'outline';
    if (layerComment.includes('drilldrawing')) return 'drillDrawing';
    if (layerComment.includes('document')) return 'document';
  }

  // Standard file extensions (Altium / EasyEDA / Protel)
  switch (ext) {
    case '.gtl':
      return 'topCopper';
    case '.gbl':
      return 'bottomCopper';
    case '.gto':
      return 'topSilk';
    case '.gbo':
      return 'bottomSilk';
    case '.gts':
      return 'topMask';
    case '.gbs':
      return 'bottomMask';
    case '.gtp':
      return 'topPaste';
    case '.gbp':
      return 'bottomPaste';
    case '.gko':
    case '.gm1':
    case '.gmr':
      return 'outline';
    case '.g1':
    case '.gp1':
    case '.gl2':
      return 'inner1';
    case '.g2':
    case '.gp2':
    case '.gl3':
      return 'inner2';
    case '.g3':
    case '.gp3':
    case '.gl4':
      return 'inner3';
    case '.g4':
    case '.gp4':
    case '.gl5':
      return 'inner4';
    case '.gdd':
      return 'drillDrawing';
    case '.gdl':
      return 'document';
  }

  // KiCad and generic naming patterns (.gbr / .pho)
  if (/edge[._-]?cuts|board[._-]?outline|outline|profile|keep[._-]?out/i.test(baseName)) {
    return 'outline';
  }
  if (/f[._-]cu|top[._-]?layer|top[._-]?copper/i.test(baseName)) return 'topCopper';
  if (/b[._-]cu|bot(tom)?[._-]?layer|bot(tom)?[._-]?copper/i.test(baseName)) return 'bottomCopper';
  if (/in1[._-]cu|inner[._-]?1|mid[._-]?1/i.test(baseName)) return 'inner1';
  if (/in2[._-]cu|inner[._-]?2|mid[._-]?2/i.test(baseName)) return 'inner2';
  if (/in3[._-]cu|inner[._-]?3|mid[._-]?3/i.test(baseName)) return 'inner3';
  if (/in4[._-]cu|inner[._-]?4|mid[._-]?4/i.test(baseName)) return 'inner4';
  if (/f[._-]silks|top[._-]?silk|top[._-]?overlay/i.test(baseName)) return 'topSilk';
  if (/b[._-]silks|bot(tom)?[._-]?silk|bot(tom)?[._-]?overlay/i.test(baseName)) return 'bottomSilk';
  if (/f[._-]mask|top[._-]?mask|top[._-]?solder/i.test(baseName)) return 'topMask';
  if (/b[._-]mask|bot(tom)?[._-]?mask|bot(tom)?[._-]?solder/i.test(baseName)) return 'bottomMask';
  if (/f[._-]paste|top[._-]?paste/i.test(baseName)) return 'topPaste';
  if (/b[._-]paste|bot(tom)?[._-]?paste/i.test(baseName)) return 'bottomPaste';
  if (/drill[._-]?draw/i.test(baseName)) return 'drillDrawing';

  return 'ignored';
}

export function parseGerberLayer(
  role: LayerRole,
  fileName: string,
  content: string
): ParsedGerberLayer {
  let xInt = 4;
  let xDec = 5;
  let yInt = 4;
  let yDec = 5;
  let zeroMode: 'L' | 'T' = 'L';
  let absMode = true;
  let unitScale = 1.0; // mm
  let polarity: 'D' | 'C' = 'D';
  let hasClearPolarity = false;

  const macros = new Map<string, string[]>();
  const apertures = new Map<number, ApertureDef>();
  let currentAperture: ApertureDef = { kind: 'C', diameter: 0.1 };

  let curX = 0;
  let curY = 0;
  let interp: 'G01' | 'G02' | 'G03' = 'G01';
  let multiQuadrant = true; // default multi-quadrant if G75 or modern Gerber
  let lastDCode = 2;

  let inRegion = false;
  let currentRegion: RegionSegment[] = [];

  const ops: GerberDrawOp[] = [];
  const bounds = emptyBounds();

  // Tokenize into extended commands (%...%) and normal commands (...*)
  const text = content.replace(/\r/g, '');
  let idx = 0;
  const len = text.length;

  while (idx < len) {
    // Skip whitespace
    while (idx < len && (text[idx] === '\n' || text[idx] === ' ' || text[idx] === '\t')) {
      idx++;
    }
    if (idx >= len) break;

    if (text[idx] === '%') {
      const end = text.indexOf('%', idx + 1);
      if (end === -1) break;
      const block = text.slice(idx + 1, end).trim();
      idx = end + 1;

      if (block.startsWith('FS')) {
        const m = block.match(/^FS([LT])([AI])X(\d)(\d)Y(\d)(\d)/);
        if (m) {
          zeroMode = m[1] as 'L' | 'T';
          absMode = m[2] === 'A';
          xInt = Number(m[3]);
          xDec = Number(m[4]);
          yInt = Number(m[5]);
          yDec = Number(m[6]);
        }
      } else if (block.startsWith('MO')) {
        if (block.startsWith('MOIN')) unitScale = 25.4;
        else if (block.startsWith('MOMM')) unitScale = 1.0;
      } else if (block.startsWith('LP')) {
        polarity = block[2] === 'C' ? 'C' : 'D';
        if (polarity === 'C') hasClearPolarity = true;
      } else if (block.startsWith('AM')) {
        const cleanBlock = block.replace(/\n/g, '');
        const starIdx = cleanBlock.indexOf('*');
        if (starIdx > 2) {
          const macroName = cleanBlock.slice(2, starIdx).trim();
          const body = cleanBlock
            .slice(starIdx + 1)
            .split('*')
            .map((l) => l.trim())
            .filter(Boolean);
          macros.set(macroName, body);
        }
      } else if (block.startsWith('ADD')) {
        const cleanBlock = block.replace(/\*/g, '').replace(/\n/g, '').trim();
        const m = cleanBlock.match(/^ADD(\d+)([A-Za-z_.$][A-Za-z0-9_.$]*)(?:,(.+))?$/);
        if (m) {
          const dNum = Number(m[1]);
          const apType = m[2];
          const params = m[3] ? m[3].split('X').map((p) => Number(p)) : [];

          if (apType === 'C') {
            apertures.set(dNum, {
              kind: 'C',
              diameter: (params[0] ?? 0.1) * unitScale,
              hole: params[1] ? params[1] * unitScale : undefined,
            });
          } else if (apType === 'R') {
            apertures.set(dNum, {
              kind: 'R',
              width: (params[0] ?? 0.1) * unitScale,
              height: (params[1] ?? params[0] ?? 0.1) * unitScale,
              hole: params[2] ? params[2] * unitScale : undefined,
            });
          } else if (apType === 'O') {
            apertures.set(dNum, {
              kind: 'O',
              width: (params[0] ?? 0.1) * unitScale,
              height: (params[1] ?? params[0] ?? 0.1) * unitScale,
              hole: params[2] ? params[2] * unitScale : undefined,
            });
          } else if (apType === 'P') {
            apertures.set(dNum, {
              kind: 'P',
              diameter: (params[0] ?? 0.2) * unitScale,
              vertices: Math.max(3, Math.round(params[1] ?? 6)),
              rotation: params[2] ?? 0,
              hole: params[3] ? params[3] * unitScale : undefined,
            });
          } else if (macros.has(apType)) {
            apertures.set(
              dNum,
              instantiateMacro(apType, macros.get(apType)!, params, unitScale)
            );
          } else {
            apertures.set(dNum, { kind: 'C', diameter: (params[0] ?? 0.2) * unitScale });
          }
        }
      }
      continue;
    }

    const star = text.indexOf('*', idx);
    if (star === -1) break;
    let cmd = text.slice(idx, star).replace(/\n/g, '').trim();
    idx = star + 1;
    if (!cmd) continue;

    // Ignore comments and end of file
    if (cmd.startsWith('G04') || cmd === 'M02' || cmd === 'M00') continue;

    // Legacy inline units
    if (cmd === 'G70') {
      unitScale = 25.4;
      continue;
    }
    if (cmd === 'G71') {
      unitScale = 1.0;
      continue;
    }
    if (cmd === 'G74') {
      multiQuadrant = false;
      continue;
    }
    if (cmd === 'G75') {
      multiQuadrant = true;
      continue;
    }
    if (cmd === 'G36') {
      inRegion = true;
      currentRegion = [];
      continue;
    }
    if (cmd === 'G37') {
      if (inRegion && currentRegion.length >= 2) {
        ops.push({ type: 'region', segments: currentRegion, polarity });
      }
      inRegion = false;
      currentRegion = [];
      continue;
    }

    // Strip leading G54 / G55
    if (cmd.startsWith('G54') || cmd.startsWith('G55')) {
      cmd = cmd.slice(3);
    }

    // Check bare aperture selection D10+
    const bareAp = cmd.match(/^D(\d+)$/);
    if (bareAp) {
      const code = Number(bareAp[1]);
      if (code >= 10 && apertures.has(code)) {
        currentAperture = apertures.get(code)!;
      }
      continue;
    }

    // Extract G01 / G02 / G03 prefix if present
    const gMatch = cmd.match(/^G0?([123])/);
    if (gMatch) {
      const gNum = Number(gMatch[1]);
      interp = gNum === 1 ? 'G01' : gNum === 2 ? 'G02' : 'G03';
      cmd = cmd.slice(gMatch[0].length);
      if (!cmd) continue;
    }

    // Extract coordinates X, Y, I, J and operation D01/D02/D03
    const xMatch = cmd.match(/X([+-]?[0-9.]+)/);
    const yMatch = cmd.match(/Y([+-]?[0-9.]+)/);
    const iMatch = cmd.match(/I([+-]?[0-9.]+)/);
    const jMatch = cmd.match(/J([+-]?[0-9.]+)/);
    const dMatch = cmd.match(/D0?(\d+)/);

    if (!xMatch && !yMatch && !iMatch && !jMatch && !dMatch) continue;

    let dCode = lastDCode;
    if (dMatch) {
      const parsedD = Number(dMatch[1]);
      if (parsedD >= 10) {
        if (apertures.has(parsedD)) {
          currentAperture = apertures.get(parsedD)!;
        }
        continue;
      }
      dCode = parsedD;
      lastDCode = dCode;
    }

    let nextX = curX;
    let nextY = curY;
    if (xMatch) {
      const v = parseGerberNumber(xMatch[1], xInt, xDec, zeroMode, unitScale);
      nextX = absMode ? v : curX + v;
    }
    if (yMatch) {
      const v = parseGerberNumber(yMatch[1], yInt, yDec, zeroMode, unitScale);
      nextY = absMode ? v : curY + v;
    }

    const iOff = iMatch ? parseGerberNumber(iMatch[1], xInt, xDec, zeroMode, unitScale) : 0;
    const jOff = jMatch ? parseGerberNumber(jMatch[1], yInt, yDec, zeroMode, unitScale) : 0;

    if (inRegion) {
      if (dCode === 2) {
        currentRegion.push({ type: 'move', x: nextX, y: nextY });
        expandBounds(bounds, nextX, nextY);
      } else if (dCode === 1) {
        if (currentRegion.length === 0) {
          currentRegion.push({ type: 'move', x: curX, y: curY });
        }
        if (interp === 'G01') {
          currentRegion.push({ type: 'line', x: nextX, y: nextY });
          expandBounds(bounds, nextX, nextY);
        } else {
          const arc = computeArcParams(
            curX,
            curY,
            nextX,
            nextY,
            iOff,
            jOff,
            interp === 'G02',
            multiQuadrant
          );
          if (arc) {
            currentRegion.push({
              type: 'arc',
              x: nextX,
              y: nextY,
              cx: arc.cx,
              cy: arc.cy,
              r: arc.r,
              startAngle: arc.startAngle,
              endAngle: arc.endAngle,
              cw: interp === 'G02',
            });
            expandBounds(bounds, curX, curY);
            expandBounds(bounds, nextX, nextY);
            expandBounds(bounds, arc.cx, arc.cy, arc.r);
          } else {
            currentRegion.push({ type: 'line', x: nextX, y: nextY });
            expandBounds(bounds, nextX, nextY);
          }
        }
      }
    } else {
      const rPad = apertureRadius(currentAperture);
      if (dCode === 3) {
        ops.push({ type: 'flash', x: nextX, y: nextY, aperture: currentAperture, polarity });
        expandBounds(bounds, nextX, nextY, rPad);
      } else if (dCode === 1) {
        if (interp === 'G01') {
          ops.push({
            type: 'line',
            x1: curX,
            y1: curY,
            x2: nextX,
            y2: nextY,
            aperture: currentAperture,
            polarity,
          });
          expandBounds(bounds, curX, curY, rPad);
          expandBounds(bounds, nextX, nextY, rPad);
        } else {
          const arc = computeArcParams(
            curX,
            curY,
            nextX,
            nextY,
            iOff,
            jOff,
            interp === 'G02',
            multiQuadrant
          );
          if (arc) {
            ops.push({
              type: 'arc',
              x1: curX,
              y1: curY,
              x2: nextX,
              y2: nextY,
              cx: arc.cx,
              cy: arc.cy,
              r: arc.r,
              startAngle: arc.startAngle,
              endAngle: arc.endAngle,
              cw: interp === 'G02',
              aperture: currentAperture,
              polarity,
            });
            expandBounds(bounds, curX, curY, rPad);
            expandBounds(bounds, nextX, nextY, rPad);
          } else {
            ops.push({
              type: 'line',
              x1: curX,
              y1: curY,
              x2: nextX,
              y2: nextY,
              aperture: currentAperture,
              polarity,
            });
            expandBounds(bounds, curX, curY, rPad);
            expandBounds(bounds, nextX, nextY, rPad);
          }
        }
      }
    }

    curX = nextX;
    curY = nextY;
  }

  return { role, fileName, ops, bounds, hasClearPolarity };
}

export function parseExcellonDrill(
  role: 'drillPth' | 'drillVia' | 'drillNpth',
  content: string
): DrillHole[] {
  const holes: DrillHole[] = [];
  const tools = new Map<number, number>(); // tool -> diameter mm
  let unitScale = 1.0; // mm default
  let zeroMode: 'L' | 'T' = 'L';
  let intDigits = 4;
  let decDigits = 4;
  let inHeader = false;
  let currentTool = 0;

  const lines = content.replace(/\r/g, '').split('\n');
  let plated = role !== 'drillNpth';
  const isVia = role === 'drillVia';

  function parseCoord(raw: string): number {
    if (raw.includes('.')) {
      return Number(raw) * unitScale;
    }
    let sign = 1;
    let digits = raw;
    if (digits.startsWith('-')) {
      sign = -1;
      digits = digits.slice(1);
    } else if (digits.startsWith('+')) {
      digits = digits.slice(1);
    }
    if (zeroMode === 'T') {
      digits = digits.padEnd(intDigits + decDigits, '0');
    }
    return sign * (Number(digits) / Math.pow(10, decDigits)) * unitScale;
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith(';')) {
      if (/NON_PLATED/i.test(line)) plated = false;
      else if (/TYPE\s*=\s*PLATED/i.test(line)) plated = true;
      continue;
    }

    if (line === 'M48') {
      inHeader = true;
      continue;
    }
    if (line === '%' || line === 'M95') {
      inHeader = false;
      continue;
    }
    if (line === 'M30') break;

    if (line.startsWith('METRIC')) {
      unitScale = 1.0;
      if (line.includes('TZ')) zeroMode = 'T';
      else if (line.includes('LZ')) zeroMode = 'L';
      const fmt = line.match(/(\d+)\.(\d+)/);
      if (fmt) {
        intDigits = fmt[1].length;
        decDigits = fmt[2].length;
      }
      continue;
    }
    if (line.startsWith('INCH')) {
      unitScale = 25.4;
      if (line.includes('TZ')) zeroMode = 'T';
      else if (line.includes('LZ')) zeroMode = 'L';
      const fmt = line.match(/(\d+)\.(\d+)/);
      if (fmt) {
        intDigits = fmt[1].length;
        decDigits = fmt[2].length;
      }
      continue;
    }

    // Tool definition: T01C0.30500 (also allow outside strict M48 header)
    const toolDef = line.match(/^T0*(\d+)(?:[FS][0-9.]+)*C([0-9.]+)/i);
    if (toolDef) {
      tools.set(Number(toolDef[1]), Number(toolDef[2]) * unitScale);
      continue;
    }

    if (inHeader) continue;

    // Tool select: T01
    const toolSel = line.match(/^T0*(\d+)$/i);
    if (toolSel) {
      currentTool = Number(toolSel[1]);
      continue;
    }

    // Routed slot: X..Y..G85X..Y..
    const slotMatch = line.match(
      /X([+-]?[0-9.]+)Y([+-]?[0-9.]+)G85X([+-]?[0-9.]+)Y([+-]?[0-9.]+)/i
    );
    if (slotMatch) {
      const diameter = tools.get(currentTool) ?? 0.8;
      holes.push({
        x: parseCoord(slotMatch[1]),
        y: parseCoord(slotMatch[2]),
        x2: parseCoord(slotMatch[3]),
        y2: parseCoord(slotMatch[4]),
        diameter,
        plated,
        isVia,
        role,
      });
      continue;
    }

    // Standard drill hit
    const hitMatch = line.match(/X([+-]?[0-9.]+)Y([+-]?[0-9.]+)/i);
    if (hitMatch) {
      const diameter = tools.get(currentTool) ?? 0.35;
      holes.push({
        x: parseCoord(hitMatch[1]),
        y: parseCoord(hitMatch[2]),
        diameter,
        plated,
        isVia,
        role,
      });
    }
  }

  return holes;
}

function discretizeArcPoints(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
  cw: boolean
): Array<[number, number]> {
  let sweep = cw ? startAngle - endAngle : endAngle - startAngle;
  while (sweep <= 1e-6) sweep += Math.PI * 2;
  if (sweep > Math.PI * 2 + 1e-4) sweep = Math.PI * 2;
  const steps = Math.max(4, Math.ceil((sweep / (Math.PI * 2)) * 48));
  const pts: Array<[number, number]> = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const a = cw ? startAngle - sweep * t : startAngle + sweep * t;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return pts;
}

function polygonAreaSigned(pts: Array<[number, number]>): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area += x1 * y2 - x2 * y1;
  }
  return area * 0.5;
}

/**
 * Extracts closed 2D board outline polygon(s) from the Board Outline Gerber layer.
 * Handles straight edges, rounded corners (G02/G03), and internal cutouts.
 */
export function extractBoardOutline(
  outlineLayer: ParsedGerberLayer | undefined,
  fallbackBounds: Bounds2D
): BoardOutline {
  interface PolySeg {
    points: Array<[number, number]>;
    used: boolean;
  }

  const segs: PolySeg[] = [];
  if (outlineLayer) {
    for (const op of outlineLayer.ops) {
      if (op.type === 'line') {
        if (Math.hypot(op.x2 - op.x1, op.y2 - op.y1) > 1e-4) {
          segs.push({
            points: [
              [op.x1, op.y1],
              [op.x2, op.y2],
            ],
            used: false,
          });
        }
      } else if (op.type === 'arc') {
        const arcPts = discretizeArcPoints(
          op.cx,
          op.cy,
          op.r,
          op.startAngle,
          op.endAngle,
          op.cw
        );
        segs.push({
          points: [[op.x1, op.y1], ...arcPts],
          used: false,
        });
      }
    }
  }

  const loops: Array<Array<[number, number]>> = [];
  const tol = 0.08;

  for (let i = 0; i < segs.length; i++) {
    if (segs[i].used) continue;
    segs[i].used = true;
    const chain: Array<[number, number]> = [...segs[i].points];

    let extended = true;
    while (extended) {
      extended = false;
      const tail = chain[chain.length - 1];
      for (let j = 0; j < segs.length; j++) {
        if (segs[j].used) continue;
        const pts = segs[j].points;
        const first = pts[0];
        const last = pts[pts.length - 1];
        if (Math.hypot(tail[0] - first[0], tail[1] - first[1]) <= tol) {
          segs[j].used = true;
          chain.push(...pts.slice(1));
          extended = true;
          break;
        }
        if (Math.hypot(tail[0] - last[0], tail[1] - last[1]) <= tol) {
          segs[j].used = true;
          chain.push(...pts.slice(0, -1).reverse());
          extended = true;
          break;
        }
      }
    }

    if (chain.length >= 4) {
      const head = chain[0];
      const tail = chain[chain.length - 1];
      if (Math.hypot(head[0] - tail[0], head[1] - tail[1]) <= tol * 2) {
        chain.pop();
        loops.push(chain);
      }
    }
  }

  if (loops.length > 0) {
    loops.sort((a, b) => Math.abs(polygonAreaSigned(b)) - Math.abs(polygonAreaSigned(a)));
    const outerLoop = loops[0];
    // Ensure outer loop is CCW
    if (polygonAreaSigned(outerLoop) < 0) {
      outerLoop.reverse();
    }
    const cutouts = loops.slice(1).map((loop) => {
      const copy = [...loop];
      if (polygonAreaSigned(copy) > 0) copy.reverse();
      return copy;
    });
    const b = emptyBounds();
    for (const [x, y] of outerLoop) {
      expandBounds(b, x, y);
    }
    return { outerLoop, cutouts, bounds: b };
  }

  // Fallback rectangle from bounds
  const b = Number.isFinite(fallbackBounds.minX)
    ? {
        minX: fallbackBounds.minX - 0.5,
        maxX: fallbackBounds.maxX + 0.5,
        minY: fallbackBounds.minY - 0.5,
        maxY: fallbackBounds.maxY + 0.5,
      }
    : { minX: 0, maxX: 30, minY: 0, maxY: 20 };

  return {
    outerLoop: [
      [b.minX, b.minY],
      [b.maxX, b.minY],
      [b.maxX, b.maxY],
      [b.minX, b.maxY],
    ],
    cutouts: [],
    bounds: b,
  };
}
