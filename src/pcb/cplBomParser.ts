import * as XLSX from 'xlsx';
import {
  COMPONENT_CATEGORY_META,
  type BoardSide,
  type BomGroup,
  type BomRecord,
  type ComponentCategory,
  type ComponentItem,
  type CplRecord,
} from './types';

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u00a0\s_-]+/g, ' ')
    .replace(/[()[\]]/g, '')
    .trim();
}

export function naturalCompare(a: string, b: string): number {
  const re = /(\d+)|(\D+)/g;
  const ax = a.match(re) ?? [a];
  const bx = b.match(re) ?? [b];
  const len = Math.min(ax.length, bx.length);
  for (let i = 0; i < len; i++) {
    const na = Number(ax[i]);
    const nb = Number(bx[i]);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) {
      if (na !== nb) return na - nb;
    } else if (ax[i] !== bx[i]) {
      return ax[i].localeCompare(bx[i], 'en', { sensitivity: 'base' });
    }
  }
  return ax.length - bx.length;
}

function parseCoordValue(raw: unknown, headerHint = ''): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const h = headerHint.toLowerCase();
    if (h.includes('mil')) return raw * 0.0254;
    if (h.includes('inch') || h.includes('(in)')) return raw * 25.4;
    return raw;
  }
  const str = String(raw).trim();
  if (!str) return null;
  const m = str.match(/^([+-]?\d+(?:\.\d+)?)\s*(mm|mil|in|inch)?$/i);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return null;
  const unit = (m[2] ?? '').toLowerCase();
  if (unit === 'mil') return num * 0.0254;
  if (unit === 'in' || unit === 'inch') return num * 25.4;
  if (!unit) {
    const h = headerHint.toLowerCase();
    if (h.includes('mil')) return num * 0.0254;
    if (h.includes('inch') || h.includes('(in)')) return num * 25.4;
  }
  return num;
}

function parseRotation(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return ((raw % 360) + 360) % 360;
  const s = String(raw ?? '').replace(/[°deg\s]/gi, '').trim();
  const n = Number(s);
  if (!Number.isFinite(n)) return 0;
  return ((n % 360) + 360) % 360;
}

function parseSide(raw: unknown): BoardSide {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'b' || s.startsWith('bot') || s.startsWith('back') || s.includes('b.cu')) {
    return 'B';
  }
  return 'T';
}

function expandDesignatorList(raw: string): string[] {
  const out: string[] = [];
  const tokens = raw
    .split(/[,;\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const tok of tokens) {
    const rangeMatch = tok.match(/^([A-Za-z]+)(\d+)\s*-\s*([A-Za-z]*)(\d+)$/);
    if (rangeMatch) {
      const prefix = rangeMatch[1];
      const prefix2 = rangeMatch[3] || prefix;
      const start = Number(rangeMatch[2]);
      const end = Number(rangeMatch[4]);
      if (prefix.toUpperCase() === prefix2.toUpperCase() && end >= start && end - start <= 500) {
        for (let i = start; i <= end; i++) {
          out.push(`${prefix}${i}`);
        }
        continue;
      }
    }
    out.push(tok);
  }
  return out;
}

function readSpreadsheetRows(fileName: string, data: ArrayBuffer): string[][] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
    const wb = XLSX.read(data, { type: 'array' });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) return [];
    const sheet = wb.Sheets[firstSheet];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    return rows.map((row) => row.map((cell) => String(cell ?? '').trim()));
  }

  // CSV / TSV / TXT fallback (handle UTF-8 BOM & KiCad .pos whitespace format)
  const text = new TextDecoder('utf-8').decode(data).replace(/^\uFEFF/, '');
  const lines = text
    .replace(/\r/g, '')
    .split('\n')
    .filter((l) => l.trim().length > 0 && !l.trim().startsWith('#'));

  if (lines.length === 0) return [];

  // Detect delimiter: tab, semicolon, comma, or fixed whitespace
  const sample = lines.slice(0, Math.min(8, lines.length)).join('\n');
  let delimiter: string | RegExp = ',';
  if ((sample.match(/\t/g)?.length ?? 0) >= lines.length) {
    delimiter = '\t';
  } else if ((sample.match(/,/g)?.length ?? 0) >= lines.length) {
    delimiter = ',';
  } else if ((sample.match(/;/g)?.length ?? 0) >= lines.length) {
    delimiter = ';';
  } else {
    delimiter = /\s{2,}/;
  }

  if (delimiter === ',') {
    const wb = XLSX.read(text, { type: 'string' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    if (sheet) {
      const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
      return rows.map((row) => row.map((cell) => String(cell ?? '').trim()));
    }
  }

  return lines.map((line) =>
    line.split(delimiter).map((cell) => cell.trim().replace(/^"(.*)"$/, '$1'))
  );
}

function findColumnIndex(headers: string[], aliases: string[]): number {
  const normHeaders = headers.map(normalizeHeader);
  for (const alias of aliases) {
    const exact = normHeaders.findIndex((h) => h === alias);
    if (exact !== -1) return exact;
  }
  for (const alias of aliases) {
    const partial = normHeaders.findIndex((h) => h.includes(alias));
    if (partial !== -1) return partial;
  }
  return -1;
}

function findHeaderRow(rows: string[][], kind: 'cpl' | 'bom'): number {
  const limit = Math.min(25, rows.length);
  for (let i = 0; i < limit; i++) {
    const row = rows[i];
    if (row.length < 3) continue;
    const norm = row.map(normalizeHeader);
    const hasDes = norm.some((h) =>
      ['designator', 'ref', 'refdes', 'reference', 'part'].includes(h)
    );
    if (!hasDes) continue;

    if (kind === 'cpl') {
      const hasX = norm.some((h) =>
        ['mid x', 'center x', 'center xmm', 'posx', 'pos x', 'x', 'ref x'].includes(h) ||
        h.startsWith('mid x') ||
        h.startsWith('center x')
      );
      const hasY = norm.some((h) =>
        ['mid y', 'center y', 'center ymm', 'posy', 'pos y', 'y', 'ref y'].includes(h) ||
        h.startsWith('mid y') ||
        h.startsWith('center y')
      );
      if (hasX && hasY) return i;
    } else {
      const hasBomCol = norm.some((h) =>
        ['quantity', 'qty', 'comment', 'value', 'manufacturer part', 'supplier part', 'lcsc', 'mpn', 'footprint'].includes(h)
      );
      if (hasBomCol) return i;
    }
  }
  return -1;
}

export function detectTableKind(fileName: string, data: ArrayBuffer): 'cpl' | 'bom' | 'unknown' {
  const rows = readSpreadsheetRows(fileName, data);
  if (rows.length < 2) return 'unknown';
  if (findHeaderRow(rows, 'cpl') !== -1) return 'cpl';
  if (findHeaderRow(rows, 'bom') !== -1) return 'bom';
  const lower = fileName.toLowerCase();
  if (/pick|place|cpl|pos|centroid/i.test(lower)) return 'cpl';
  if (/bom/i.test(lower)) return 'bom';
  return 'unknown';
}

export function parseCplFile(fileName: string, data: ArrayBuffer): CplRecord[] {
  const rows = readSpreadsheetRows(fileName, data);
  if (rows.length < 2) return [];
  const headerIdx = findHeaderRow(rows, 'cpl');
  if (headerIdx === -1) return [];

  const headers = rows[headerIdx];
  const desCol = findColumnIndex(headers, ['designator', 'ref', 'refdes', 'reference', 'part']);
  const xCol = findColumnIndex(headers, ['mid x', 'center xmm', 'center x', 'posx', 'pos x', 'ref x', 'x']);
  const yCol = findColumnIndex(headers, ['mid y', 'center ymm', 'center y', 'posy', 'pos y', 'ref y', 'y']);
  const padXCol = findColumnIndex(headers, ['pad x', 'pad1 x', 'pin1 x']);
  const padYCol = findColumnIndex(headers, ['pad y', 'pad1 y', 'pin1 y']);
  const layerCol = findColumnIndex(headers, ['layer', 'side', 'tb']);
  const rotCol = findColumnIndex(headers, ['rotation', 'rot', 'angle']);
  const fpCol = findColumnIndex(headers, ['footprint', 'package', 'pattern']);
  const commentCol = findColumnIndex(headers, ['comment', 'value', 'val', 'name']);
  const deviceCol = findColumnIndex(headers, ['device', 'manufacturer part', 'mpn']);
  const pinsCol = findColumnIndex(headers, ['pins', 'pin count']);
  const smdCol = findColumnIndex(headers, ['smd', 'mounting style']);

  if (desCol === -1 || xCol === -1 || yCol === -1) return [];

  const records: CplRecord[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const designator = (r[desCol] ?? '').trim();
    if (!designator) continue;

    const x = parseCoordValue(r[xCol], headers[xCol]);
    const y = parseCoordValue(r[yCol], headers[yCol]);
    if (x === null || y === null) continue;

    const pad1X = padXCol !== -1 ? parseCoordValue(r[padXCol], headers[padXCol]) ?? undefined : undefined;
    const pad1Y = padYCol !== -1 ? parseCoordValue(r[padYCol], headers[padYCol]) ?? undefined : undefined;
    const pinsRaw = pinsCol !== -1 ? Number(r[pinsCol]) : NaN;
    const smdStr = smdCol !== -1 ? (r[smdCol] ?? '').trim().toLowerCase() : 'yes';

    records.push({
      designator,
      side: layerCol !== -1 ? parseSide(r[layerCol]) : 'T',
      x,
      y,
      pad1X,
      pad1Y,
      rotation: rotCol !== -1 ? parseRotation(r[rotCol]) : 0,
      footprint: fpCol !== -1 ? (r[fpCol] ?? '').trim() : '',
      comment: commentCol !== -1 ? (r[commentCol] ?? '').trim() : '',
      device: deviceCol !== -1 ? (r[deviceCol] ?? '').trim() : '',
      pins: Number.isFinite(pinsRaw) && pinsRaw > 0 ? Math.round(pinsRaw) : 2,
      smd: smdStr !== 'no' && smdStr !== 'false' && smdStr !== 'tht',
    });
  }

  return records;
}

export function parseBomFile(fileName: string, data: ArrayBuffer): BomRecord[] {
  const rows = readSpreadsheetRows(fileName, data);
  if (rows.length < 2) return [];
  const headerIdx = findHeaderRow(rows, 'bom');
  if (headerIdx === -1) return [];

  const headers = rows[headerIdx];
  const desCol = findColumnIndex(headers, ['designator', 'ref', 'refdes', 'reference', 'parts']);
  const valCol = findColumnIndex(headers, ['value', 'val']);
  const commentCol = findColumnIndex(headers, ['comment', 'name']);
  const fpCol = findColumnIndex(headers, ['footprint', 'package', 'supplier footprint']);
  const mpnCol = findColumnIndex(headers, ['manufacturer part', 'mpn', 'mfr part', 'part number', 'device']);
  const mfrCol = findColumnIndex(headers, ['manufacturer', 'mfr', 'brand']);
  const supPartCol = findColumnIndex(headers, ['supplier part', 'lcsc part', 'lcsc', 'jlcpcb part']);
  const supCol = findColumnIndex(headers, ['supplier', 'vendor']);
  const descCol = findColumnIndex(headers, ['description', 'desc']);

  if (desCol === -1) return [];

  const records: BomRecord[] = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const desRaw = (r[desCol] ?? '').trim();
    if (!desRaw) continue;
    const designators = expandDesignatorList(desRaw);
    if (designators.length === 0) continue;

    records.push({
      designators,
      value: valCol !== -1 ? (r[valCol] ?? '').trim() : '',
      comment: commentCol !== -1 ? (r[commentCol] ?? '').trim() : '',
      footprint: fpCol !== -1 ? (r[fpCol] ?? '').trim() : '',
      mpn: mpnCol !== -1 ? (r[mpnCol] ?? '').trim() : '',
      manufacturer: mfrCol !== -1 ? (r[mfrCol] ?? '').trim() : '',
      supplierPart: supPartCol !== -1 ? (r[supPartCol] ?? '').trim() : '',
      supplier: supCol !== -1 ? (r[supCol] ?? '').trim() : '',
      description: descCol !== -1 ? (r[descCol] ?? '').trim() : '',
    });
  }

  return records;
}

const CATEGORY_ORDER: Record<ComponentCategory, number> = Object.fromEntries(
  COMPONENT_CATEGORY_META.map((m) => [m.id, m.order])
) as Record<ComponentCategory, number>;

export function classifyComponentCategory(
  designator: string,
  footprint: string,
  value: string
): ComponentCategory {
  const des = designator.trim().toUpperCase();
  const fp = footprint.trim().toUpperCase();
  const val = value.trim();
  const hay = `${fp} ${val.toUpperCase()}`;

  if (
    /^(SW|KEY|BTN|PB|ENC|RE)\d+/.test(des) ||
    /(?:^|[^A-Z0-9])(EC11|EC12|EC05|PEC11|ROTARY|SW[-_ ]?(?:PUSH|TACT|DIP|SLIDE|TOGGLE|SPST|SPDT)|KEY[-_ ]?(?:SMD|TH)|TS[-_ ]?1\d{3}|K2[-_ ]?1\d{3}|PTS810)(?=$|[^A-Z0-9])/i.test(
      hay
    )
  ) {
    return 'switch';
  }

  if (
    fp.includes('CONN') ||
    fp.includes('USB') ||
    fp.includes('TYPE-C') ||
    fp.includes('FPC') ||
    fp.includes('HDR') ||
    fp.includes('HEADER') ||
    fp.includes('JST') ||
    fp.includes('XT30') ||
    fp.includes('XT60') ||
    fp.includes('XT90') ||
    fp.includes('KF301') ||
    fp.includes('KF128') ||
    fp.includes('TERMINAL') ||
    fp.includes('TEST-POINT') ||
    fp.includes('TESTPOINT') ||
    /^(J|CN|CON|TP|P|H)\d+/.test(des) ||
    /(?:^|[^A-Z0-9])(XT30|XT60|XT90|USB[-_ ]?C|TYPE[-_ ]?C|MICRO[-_ ]?SD|RJ45|DC[-_ ]?005|U\.?FL|SMA[-_ ]?[JK])(?=$|[^A-Z0-9])/i.test(
      hay
    )
  ) {
    return 'connector';
  }

  if (/^(X|Y)\d+/.test(des) || fp.includes('OSC') || fp.includes('XTAL') || fp.includes('CRYSTAL') || /HC[-_]?49|CSTCE|CSTCR/i.test(hay)) {
    return 'crystal';
  }

  if (
    /^(LED|D|ZD|TVS)\d*/.test(des) ||
    fp.includes('LED') ||
    fp.includes('SOD') ||
    fp.includes('SMB') ||
    fp.includes('SMC') ||
    /(?:^|[^A-Z0-9])(?:D[-_ ]?SMA|SMAF?|DO[-_ ]?214|DO[-_ ]?41|DO[-_ ]?35|MELF|MB10[FS]|DB107)(?=$|[^A-Z0-9])/i.test(hay)
  ) {
    return 'diode';
  }

  if (
    /^(L|FB|FL|CH)\d+/.test(des) ||
    fp.includes('IND') ||
    /(?:IHLP|SRP\d|XAL\d|XEL\d|CDRH|SWPA|NR\d{4}|CMC|FERRITE|BEAD)/i.test(hay) ||
    /\d\s*[pnuµμm]?H(?=$|[^A-Za-z0-9])/i.test(val)
  ) {
    return 'inductor';
  }

  if (
    /^C\d+/.test(des) ||
    /^C0\d{3}|^CP[-_]|^CAP[-_]/i.test(fp) ||
    /\d\s*[pnuµμm]F(?=$|[^A-Za-z0-9])/i.test(val)
  ) {
    return 'capacitor';
  }

  if (
    /^(R|RN|RT|RV)\d+/.test(des) ||
    /^R0\d{3}|^RES[-_]/i.test(fp) ||
    /Ω|Ω|ohm/i.test(val)
  ) {
    return 'resistor';
  }

  if (/^(U|IC|Q|M)\d+/.test(des) || /(?:SOT[-_ ]?\d|TO[-_ ]?(?:252|263|220|92|247)|PDFN|QFN|QFP|SOIC|TSSOP|MSOP|DFN|WSON|BGA|ESP32)/i.test(hay)) {
    return 'ic';
  }

  return 'other';
}

function prefixMultiplier(prefix: string, category: ComponentCategory): number {
  switch (prefix) {
    case 'p':
    case 'P':
      return 1e-12;
    case 'n':
    case 'N':
      return 1e-9;
    case 'u':
    case 'U':
    case 'µ':
    case 'μ':
      return 1e-6;
    case 'm':
      return 1e-3;
    case 'M':
      return category === 'capacitor' ? 1e-3 : 1e6;
    case 'k':
    case 'K':
      return 1e3;
    case 'g':
    case 'G':
      return 1e9;
    case 'r':
    case 'R':
      return 1;
    default:
      return 1;
  }
}

/**
 * Parses electronic component values into canonical SI base units (Ohm, Farad, Henry, Hz)
 * for accurate ascending sorting (e.g. 200Ω < 4.7kΩ < 100kΩ; 18pF < 100nF < 1uF < 22uF).
 */
export function parseEngineeringValue(
  rawValue: string,
  category: ComponentCategory
): number | null {
  const s = rawValue.trim().replace(/,/g, '.');
  if (!s) return null;

  // RKM shorthand like 4K7, 2R2, 1M5, 4u7, 2n2, 100R, 0R
  const rkm = s.match(/^(\d+(?:\.\d+)?)\s*([pnuµμmkKMRrG])(\d+)(?:\s*(?:Ω|Ω|ohm|F|H|Hz))?$/i);
  if (rkm) {
    const num = Number(`${rkm[1]}.${rkm[3]}`);
    if (Number.isFinite(num)) {
      return num * prefixMultiplier(rkm[2], category);
    }
  }

  // Standard value + optional SI prefix + optional unit (handles Unicode Ω / Ω cleanly without ASCII \b failure)
  const std = s.match(
    /(\d+(?:\.\d+)?)\s*([pnuµμmkKMG])?\s*(Ω|Ω|ohms?|F|H|Hz|R)?(?=$|[^A-Za-z0-9])/i
  );
  if (std) {
    const num = Number(std[1]);
    const pref = std[2] ?? '';
    const unit = std[3] ?? '';
    if (Number.isFinite(num)) {
      if (category === 'resistor' || category === 'capacitor' || category === 'inductor' || category === 'crystal') {
        if (pref || unit || /^\d+(?:\.\d+)?$/.test(s)) {
          return num * prefixMultiplier(pref, category);
        }
      }
    }
  }

  return null;
}

function compareByCategoryAndValue(
  a: { category: ComponentCategory; numericValue: number | null; value: string; designatorHint: string },
  b: { category: ComponentCategory; numericValue: number | null; value: string; designatorHint: string }
): number {
  const catDiff = CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
  if (catDiff !== 0) return catDiff;

  if (a.numericValue !== null && b.numericValue !== null) {
    if (Math.abs(a.numericValue - b.numericValue) > 1e-18) {
      return a.numericValue - b.numericValue;
    }
  } else if (a.numericValue !== null) {
    return -1;
  } else if (b.numericValue !== null) {
    return 1;
  }

  const valDiff = naturalCompare(a.value, b.value);
  if (valDiff !== 0) return valDiff;

  return naturalCompare(a.designatorHint, b.designatorHint);
}

export function mergeCplAndBom(
  cpl: CplRecord[],
  bom: BomRecord[]
): { components: ComponentItem[]; bomGroups: BomGroup[] } {
  const bomByDes = new Map<string, BomRecord>();
  for (const row of bom) {
    for (const des of row.designators) {
      bomByDes.set(des.toUpperCase(), row);
    }
  }

  const components: ComponentItem[] = cpl.map((item) => {
    const b = bomByDes.get(item.designator.toUpperCase());
    const value = (b?.value || b?.comment || item.comment || item.device || item.designator).trim();
    const footprint = (item.footprint || b?.footprint || 'SMD').trim();
    const mpn = (b?.mpn || item.device || '').trim();
    const supplierPart = (b?.supplierPart || '').trim();
    const category = classifyComponentCategory(item.designator, footprint, value);
    const numericValue = parseEngineeringValue(value, category);
    const groupKey = [category, value, footprint, mpn || supplierPart]
      .map((s) => s.toLowerCase().trim())
      .join('|');

    return {
      designator: item.designator,
      side: item.side,
      x: item.x,
      y: item.y,
      pad1X: item.pad1X,
      pad1Y: item.pad1Y,
      rotation: item.rotation,
      footprint,
      value,
      comment: b?.comment || item.comment || value,
      device: item.device || mpn,
      pins: item.pins,
      smd: item.smd,
      mpn,
      manufacturer: b?.manufacturer || '',
      supplierPart,
      supplier: b?.supplier || '',
      description: b?.description || '',
      category,
      numericValue,
      bomGroupKey: groupKey,
      hasBomMatch: Boolean(b),
    };
  });

  // Sort components by category (R -> C -> L -> ...) then ascending engineering value then natural designator
  components.sort((a, b) =>
    compareByCategoryAndValue(
      { category: a.category, numericValue: a.numericValue, value: a.value, designatorHint: a.designator },
      { category: b.category, numericValue: b.numericValue, value: b.value, designatorHint: b.designator }
    )
  );

  // Build BOM groups directly from matched placed components so counts always match 3D board
  const groupMap = new Map<string, BomGroup>();
  for (const c of components) {
    let g = groupMap.get(c.bomGroupKey);
    if (!g) {
      g = {
        key: c.bomGroupKey,
        category: c.category,
        numericValue: c.numericValue,
        value: c.value,
        footprint: c.footprint,
        mpn: c.mpn,
        manufacturer: c.manufacturer,
        supplierPart: c.supplierPart,
        supplier: c.supplier,
        designators: [],
      };
      groupMap.set(c.bomGroupKey, g);
    }
    g.designators.push(c.designator);
  }

  for (const g of groupMap.values()) {
    g.designators.sort(naturalCompare);
  }

  const bomGroups = Array.from(groupMap.values()).sort((a, b) =>
    compareByCategoryAndValue(
      { category: a.category, numericValue: a.numericValue, value: a.value, designatorHint: a.designators[0] ?? '' },
      { category: b.category, numericValue: b.numericValue, value: b.value, designatorHint: b.designators[0] ?? '' }
    )
  );

  return { components, bomGroups };
}
