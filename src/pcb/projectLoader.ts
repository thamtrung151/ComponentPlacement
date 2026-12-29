import JSZip from 'jszip';
import {
  detectTableKind,
  mergeCplAndBom,
  parseBomFile,
  parseCplFile,
} from './cplBomParser';
import { parseEproArchive } from './eproParser';
import {
  classifyGerberFile,
  extractBoardOutline,
  parseExcellonDrill,
  parseGerberLayer,
} from './gerberParser';
import type {
  BomRecord,
  Bounds2D,
  CplRecord,
  DrillHole,
  LayerRole,
  LoadedFilesSummary,
  ParsedGerberLayer,
  PcbProject,
} from './types';

export interface RawUploadState {
  projectName: string;
  sourceKind: 'gerber' | 'epro';
  gerberSources: Array<{ fileName: string; content: string }>;
  cplSource?: { fileName: string; buffer: ArrayBuffer };
  bomSource?: { fileName: string; buffer: ArrayBuffer };
  eproFileName?: string;
  eproBoards?: PcbProject[];
  activeBoardIndex?: number;
}

export function createEmptyUploadState(): RawUploadState {
  return {
    projectName: 'PCB Project',
    sourceKind: 'gerber',
    gerberSources: [],
  };
}

function isEproFile(name: string): boolean {
  const l = name.toLowerCase();
  return l.endsWith('.epro2') || l.endsWith('.epro');
}

function isArchiveFile(name: string): boolean {
  return name.toLowerCase().endsWith('.zip');
}

function isTableFile(name: string): boolean {
  const l = name.toLowerCase();
  return l.endsWith('.xlsx') || l.endsWith('.xls') || l.endsWith('.csv') || l.endsWith('.tsv');
}

function isLikelyTextTable(name: string, text: string): boolean {
  const l = name.toLowerCase();
  if (!l.endsWith('.txt')) return false;
  if (text.includes('%FS') || /(^|\n)\s*M48\b/.test(text.slice(0, 1200))) return false;
  return /designator|mid\s*x|center.?x|footprint|quantity/i.test(text.slice(0, 2000));
}

export async function ingestUploadedFiles(
  files: File[],
  prevState: RawUploadState,
  slotHint?: 'auto' | 'epro' | 'gerber' | 'cpl' | 'bom'
): Promise<{ state: RawUploadState; warnings: string[] }> {
  const eproFile =
    slotHint === 'epro'
      ? files[0]
      : files.find((f) => isEproFile(f.name));

  if (eproFile) {
    const parsed = await parseEproArchive(eproFile, eproFile.name);
    return {
      state: {
        projectName: parsed.projectName,
        sourceKind: 'epro',
        gerberSources: [],
        eproFileName: eproFile.name,
        eproBoards: parsed.boards,
        activeBoardIndex: 0,
      },
      warnings: parsed.warnings,
    };
  }

  const baseFromGerber = prevState.sourceKind === 'gerber';
  const state: RawUploadState = {
    projectName: baseFromGerber ? prevState.projectName : 'PCB Project',
    sourceKind: 'gerber',
    gerberSources: baseFromGerber ? [...prevState.gerberSources] : [],
    cplSource: baseFromGerber ? prevState.cplSource : undefined,
    bomSource: baseFromGerber ? prevState.bomSource : undefined,
  };
  const warnings: string[] = [];

  let replaceGerber = false;
  const incomingGerbers: Array<{ fileName: string; content: string }> = [];

  for (const file of files) {
    const lower = file.name.toLowerCase();

    if (isArchiveFile(lower)) {
      const zip = await JSZip.loadAsync(file);
      replaceGerber = true;
      state.projectName = file.name
        .replace(/\.zip$/i, '')
        .replace(/^gerber[_\s-]*/i, '') || 'PCB Project';

      const entries = Object.values(zip.files).filter((e) => !e.dir);
      for (const entry of entries) {
        const base = entry.name.split('/').pop() ?? entry.name;
        if (base.startsWith('.') || entry.name.includes('__MACOSX')) continue;
        const content = await entry.async('string');
        incomingGerbers.push({ fileName: base, content });
      }
      continue;
    }

    if (slotHint === 'cpl') {
      const buf = await file.arrayBuffer();
      state.cplSource = { fileName: file.name, buffer: buf };
      continue;
    }
    if (slotHint === 'bom') {
      const buf = await file.arrayBuffer();
      state.bomSource = { fileName: file.name, buffer: buf };
      continue;
    }
    if (slotHint === 'gerber') {
      incomingGerbers.push({ fileName: file.name, content: await file.text() });
      continue;
    }

    // Auto-detect file role
    if (isTableFile(lower)) {
      const buf = await file.arrayBuffer();
      const kind = detectTableKind(file.name, buf);
      if (kind === 'cpl') {
        state.cplSource = { fileName: file.name, buffer: buf };
      } else if (kind === 'bom') {
        state.bomSource = { fileName: file.name, buffer: buf };
      } else {
        warnings.push(`Không nhận diện được cột CPL/BOM trong tệp ${file.name}`);
      }
      continue;
    }

    const text = await file.text();
    if (isLikelyTextTable(lower, text)) {
      const buf = await file.arrayBuffer();
      const kind = detectTableKind(file.name, buf);
      if (kind === 'cpl') {
        state.cplSource = { fileName: file.name, buffer: buf };
        continue;
      }
      if (kind === 'bom') {
        state.bomSource = { fileName: file.name, buffer: buf };
        continue;
      }
    }

    incomingGerbers.push({ fileName: file.name, content: text });
  }

  if (incomingGerbers.length > 0) {
    if (replaceGerber || slotHint === 'gerber') {
      state.gerberSources = incomingGerbers;
    } else {
      // Merge by filename
      const byName = new Map(state.gerberSources.map((g) => [g.fileName, g]));
      for (const g of incomingGerbers) {
        byName.set(g.fileName, g);
      }
      state.gerberSources = Array.from(byName.values());
    }
  }

  return { state, warnings };
}

function hashSignature(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export function buildProjectFromRaw(
  raw: RawUploadState,
  extraWarnings: string[] = []
): PcbProject {
  const layers: Partial<Record<LayerRole, ParsedGerberLayer>> = {};
  const drills: DrillHole[] = [];
  const summary: LoadedFilesSummary = {
    gerberFiles: [],
    cplFileName: raw.cplSource?.fileName,
    bomFileName: raw.bomSource?.fileName,
    warnings: [...extraWarnings],
  };

  for (const src of raw.gerberSources) {
    const role = classifyGerberFile(src.fileName, src.content);
    summary.gerberFiles.push({ fileName: src.fileName, role });
    if (role === 'ignored') continue;

    if (role === 'drillPth' || role === 'drillVia' || role === 'drillNpth') {
      const parsedDrills = parseExcellonDrill(role, src.content);
      drills.push(...parsedDrills);
    } else {
      const parsed = parseGerberLayer(role, src.fileName, src.content);
      // If multiple files map to same role, merge ops
      const existing = layers[role];
      if (existing) {
        existing.ops.push(...parsed.ops);
        existing.hasClearPolarity = existing.hasClearPolarity || parsed.hasClearPolarity;
        existing.bounds.minX = Math.min(existing.bounds.minX, parsed.bounds.minX);
        existing.bounds.maxX = Math.max(existing.bounds.maxX, parsed.bounds.maxX);
        existing.bounds.minY = Math.min(existing.bounds.minY, parsed.bounds.minY);
        existing.bounds.maxY = Math.max(existing.bounds.maxY, parsed.bounds.maxY);
      } else {
        layers[role] = parsed;
      }
    }
  }

  let cplRecords: CplRecord[] = [];
  let bomRecords: BomRecord[] = [];

  if (raw.cplSource) {
    cplRecords = parseCplFile(raw.cplSource.fileName, raw.cplSource.buffer);
    if (cplRecords.length === 0) {
      summary.warnings.push(`Không đọc được dòng tọa độ linh kiện nào từ ${raw.cplSource.fileName}`);
    }
  }

  if (raw.bomSource) {
    bomRecords = parseBomFile(raw.bomSource.fileName, raw.bomSource.buffer);
    if (bomRecords.length === 0) {
      summary.warnings.push(`Không đọc được danh mục BOM từ ${raw.bomSource.fileName}`);
    }
  }

  const { components, bomGroups } = mergeCplAndBom(cplRecords, bomRecords);

  // Compute fallback bounds across copper, drills, and components
  const fallbackBounds: Bounds2D = {
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity,
  };

  for (const layer of Object.values(layers)) {
    if (!layer || layer.role === 'drillDrawing' || layer.role === 'document') continue;
    if (Number.isFinite(layer.bounds.minX)) {
      fallbackBounds.minX = Math.min(fallbackBounds.minX, layer.bounds.minX);
      fallbackBounds.maxX = Math.max(fallbackBounds.maxX, layer.bounds.maxX);
      fallbackBounds.minY = Math.min(fallbackBounds.minY, layer.bounds.minY);
      fallbackBounds.maxY = Math.max(fallbackBounds.maxY, layer.bounds.maxY);
    }
  }
  for (const c of components) {
    fallbackBounds.minX = Math.min(fallbackBounds.minX, c.x - 1.5);
    fallbackBounds.maxX = Math.max(fallbackBounds.maxX, c.x + 1.5);
    fallbackBounds.minY = Math.min(fallbackBounds.minY, c.y - 1.5);
    fallbackBounds.maxY = Math.max(fallbackBounds.maxY, c.y + 1.5);
  }

  const outline = extractBoardOutline(layers.outline, fallbackBounds);
  const width = Math.max(1, outline.bounds.maxX - outline.bounds.minX);
  const height = Math.max(1, outline.bounds.maxY - outline.bounds.minY);

  const copperRoles: LayerRole[] = [
    'topCopper',
    'inner1',
    'inner2',
    'inner3',
    'inner4',
    'bottomCopper',
  ];
  const copperLayerCount = Math.max(
    1,
    copperRoles.filter((r) => Boolean(layers[r])).length
  );

  const sigSeed = [
    width.toFixed(1),
    height.toFixed(1),
    components.map((c) => c.designator).join(','),
    raw.projectName,
  ].join('#');

  return {
    name: raw.projectName,
    signature: `pcb_${hashSignature(sigSeed)}`,
    isSyntheticDemo: false,
    width,
    height,
    thickness: 1.6,
    copperLayerCount,
    bounds: outline.bounds,
    outline,
    layers,
    drills,
    components,
    bomGroups,
    filesSummary: summary,
  };
}
