export type LayerRole =
  | 'topSilk'
  | 'topPaste'
  | 'topMask'
  | 'topCopper'
  | 'inner1'
  | 'inner2'
  | 'inner3'
  | 'inner4'
  | 'bottomCopper'
  | 'bottomMask'
  | 'bottomPaste'
  | 'bottomSilk'
  | 'outline'
  | 'drillPth'
  | 'drillVia'
  | 'drillNpth'
  | 'drillDrawing'
  | 'document';

export type BoardSide = 'T' | 'B';
export type SolderMaskColor = 'green' | 'black' | 'blue' | 'red' | 'white';

export interface LayerMeta {
  role: LayerRole;
  code: string;
  altiumName: string;
  labelVi: string;
  color: string;
  /** Relative Z position from -1 (bottom exterior) to +1 (top exterior). */
  zSlot: number;
  side: 'T' | 'B' | 'I' | 'M';
  defaultVisible: boolean;
  isCopper?: boolean;
  isDrill?: boolean;
}

/**
 * Canonical Altium Designer layer color palette and stackup metadata.
 * Colors match Altium's standard layer coding while remaining legible on #080808 surfaces.
 */
export const ALTIUM_LAYER_ORDER: LayerMeta[] = [
  {
    role: 'topSilk',
    code: 'GTO',
    altiumName: 'Top Overlay',
    labelVi: 'In lụa trên',
    color: '#FFFF00',
    zSlot: 1.0,
    side: 'T',
    defaultVisible: true,
  },
  {
    role: 'topPaste',
    code: 'GTP',
    altiumName: 'Top Paste',
    labelVi: 'Kem hàn trên',
    color: '#969696',
    zSlot: 0.92,
    side: 'T',
    defaultVisible: false,
  },
  {
    role: 'topMask',
    code: 'GTS',
    altiumName: 'Top Solder',
    labelVi: 'Phủ hàn trên',
    color: '#9C27B0',
    zSlot: 0.84,
    side: 'T',
    defaultVisible: true,
  },
  {
    role: 'topCopper',
    code: 'GTL',
    altiumName: 'Top Layer',
    labelVi: 'Đồng lớp trên',
    color: '#FF1A1A',
    zSlot: 0.72,
    side: 'T',
    defaultVisible: true,
    isCopper: true,
  },
  {
    role: 'inner1',
    code: 'G1',
    altiumName: 'Mid-Layer 1',
    labelVi: 'Lớp đồng nội 1',
    color: '#CC9900',
    zSlot: 0.28,
    side: 'I',
    defaultVisible: true,
    isCopper: true,
  },
  {
    role: 'inner2',
    code: 'G2',
    altiumName: 'Mid-Layer 2',
    labelVi: 'Lớp đồng nội 2',
    color: '#FF8000',
    zSlot: -0.28,
    side: 'I',
    defaultVisible: true,
    isCopper: true,
  },
  {
    role: 'inner3',
    code: 'G3',
    altiumName: 'Mid-Layer 3',
    labelVi: 'Lớp đồng nội 3',
    color: '#00BFFF',
    zSlot: -0.08,
    side: 'I',
    defaultVisible: true,
    isCopper: true,
  },
  {
    role: 'inner4',
    code: 'G4',
    altiumName: 'Mid-Layer 4',
    labelVi: 'Lớp đồng nội 4',
    color: '#00B050',
    zSlot: 0.08,
    side: 'I',
    defaultVisible: true,
    isCopper: true,
  },
  {
    role: 'bottomCopper',
    code: 'GBL',
    altiumName: 'Bottom Layer',
    labelVi: 'Đồng lớp dưới',
    color: '#1E64FF',
    zSlot: -0.72,
    side: 'B',
    defaultVisible: true,
    isCopper: true,
  },
  {
    role: 'bottomMask',
    code: 'GBS',
    altiumName: 'Bottom Solder',
    labelVi: 'Phủ hàn dưới',
    color: '#E040FB',
    zSlot: -0.84,
    side: 'B',
    defaultVisible: true,
  },
  {
    role: 'bottomPaste',
    code: 'GBP',
    altiumName: 'Bottom Paste',
    labelVi: 'Kem hàn dưới',
    color: '#9A2E2E',
    zSlot: -0.92,
    side: 'B',
    defaultVisible: false,
  },
  {
    role: 'bottomSilk',
    code: 'GBO',
    altiumName: 'Bottom Overlay',
    labelVi: 'In lụa dưới',
    color: '#A8A200',
    zSlot: -1.0,
    side: 'B',
    defaultVisible: true,
  },
  {
    role: 'outline',
    code: 'GKO',
    altiumName: 'Keep-Out / Outline',
    labelVi: 'Viền bo mạch',
    color: '#FF00FF',
    zSlot: 0.0,
    side: 'M',
    defaultVisible: true,
  },
  {
    role: 'drillPth',
    code: 'DRL',
    altiumName: 'Multi-Layer PTH',
    labelVi: 'Lỗ khoan mạ (PTH)',
    color: '#C8C8C8',
    zSlot: 0.0,
    side: 'M',
    defaultVisible: true,
    isDrill: true,
  },
  {
    role: 'drillVia',
    code: 'VIA',
    altiumName: 'Via Holes',
    labelVi: 'Lỗ Via xuyên lớp',
    color: '#B4B4B4',
    zSlot: 0.0,
    side: 'M',
    defaultVisible: true,
    isDrill: true,
  },
  {
    role: 'drillNpth',
    code: 'NPTH',
    altiumName: 'NPTH Holes',
    labelVi: 'Lỗ bắt vít (NPTH)',
    color: '#7A7A7A',
    zSlot: 0.0,
    side: 'M',
    defaultVisible: true,
    isDrill: true,
  },
  {
    role: 'drillDrawing',
    code: 'GDD',
    altiumName: 'Drill Drawing',
    labelVi: 'Bản vẽ lỗ khoan',
    color: '#FFFFFF',
    zSlot: 1.04,
    side: 'M',
    defaultVisible: false,
  },
  {
    role: 'document',
    code: 'GDL',
    altiumName: 'Mechanical / Doc',
    labelVi: 'Lớp cơ khí phụ',
    color: '#D4A0FF',
    zSlot: 1.06,
    side: 'M',
    defaultVisible: false,
  },
];

export const ALTIUM_LAYER_MAP: Record<LayerRole, LayerMeta> = Object.fromEntries(
  ALTIUM_LAYER_ORDER.map((m) => [m.role, m])
) as Record<LayerRole, LayerMeta>;

export interface Bounds2D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export type MacroPrimitive =
  | { kind: 'circle'; exposure: boolean; diameter: number; cx: number; cy: number; rot: number }
  | { kind: 'outline'; exposure: boolean; points: Array<[number, number]>; rot: number }
  | { kind: 'polygon'; exposure: boolean; vertices: number; cx: number; cy: number; diameter: number; rot: number }
  | { kind: 'vectorLine'; exposure: boolean; width: number; x1: number; y1: number; x2: number; y2: number; rot: number }
  | { kind: 'centerRect'; exposure: boolean; width: number; height: number; cx: number; cy: number; rot: number }
  | { kind: 'lowerLeftRect'; exposure: boolean; width: number; height: number; llx: number; lly: number; rot: number };

export type ApertureDef =
  | { kind: 'C'; diameter: number; hole?: number }
  | { kind: 'R'; width: number; height: number; hole?: number }
  | { kind: 'O'; width: number; height: number; hole?: number }
  | { kind: 'P'; diameter: number; vertices: number; rotation: number; hole?: number }
  | { kind: 'M'; name: string; primitives: MacroPrimitive[]; boundRadius: number };

export type RegionSegment =
  | { type: 'move'; x: number; y: number }
  | { type: 'line'; x: number; y: number }
  | { type: 'arc'; x: number; y: number; cx: number; cy: number; r: number; startAngle: number; endAngle: number; cw: boolean };

export type GerberDrawOp =
  | { type: 'flash'; x: number; y: number; aperture: ApertureDef; polarity: 'D' | 'C' }
  | { type: 'line'; x1: number; y1: number; x2: number; y2: number; aperture: ApertureDef; polarity: 'D' | 'C' }
  | {
      type: 'arc';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      cx: number;
      cy: number;
      r: number;
      startAngle: number;
      endAngle: number;
      cw: boolean;
      aperture: ApertureDef;
      polarity: 'D' | 'C';
    }
  | { type: 'region'; segments: RegionSegment[]; polarity: 'D' | 'C'; evenOdd?: boolean }
  | {
      type: 'text';
      x: number;
      y: number;
      text: string;
      fontSize: number;
      angle: number;
      mirror: boolean;
      polarity: 'D' | 'C';
    };

export interface ParsedGerberLayer {
  role: LayerRole;
  fileName: string;
  ops: GerberDrawOp[];
  bounds: Bounds2D;
  hasClearPolarity: boolean;
}

export interface DrillHole {
  x: number;
  y: number;
  diameter: number;
  plated: boolean;
  isVia: boolean;
  role: 'drillPth' | 'drillVia' | 'drillNpth';
  x2?: number;
  y2?: number;
}

export interface BoardOutline {
  outerLoop: Array<[number, number]>;
  cutouts: Array<Array<[number, number]>>;
  bounds: Bounds2D;
}

export interface CplRecord {
  designator: string;
  side: BoardSide;
  x: number;
  y: number;
  pad1X?: number;
  pad1Y?: number;
  rotation: number;
  footprint: string;
  comment: string;
  device: string;
  pins: number;
  smd: boolean;
}

export interface BomRecord {
  designators: string[];
  value: string;
  comment: string;
  footprint: string;
  mpn: string;
  manufacturer: string;
  supplierPart: string;
  supplier: string;
  description: string;
}

export type ComponentCategory =
  | 'resistor'
  | 'capacitor'
  | 'inductor'
  | 'diode'
  | 'crystal'
  | 'ic'
  | 'switch'
  | 'connector'
  | 'other';

export const COMPONENT_CATEGORY_META: Array<{
  id: ComponentCategory;
  labelVi: string;
  order: number;
}> = [
  { id: 'resistor', labelVi: 'Điện trở', order: 1 },
  { id: 'capacitor', labelVi: 'Tụ điện', order: 2 },
  { id: 'inductor', labelVi: 'Cuộn cảm', order: 3 },
  { id: 'diode', labelVi: 'Diode và LED', order: 4 },
  { id: 'crystal', labelVi: 'Thạch anh', order: 5 },
  { id: 'ic', labelVi: 'IC và Bán dẫn', order: 6 },
  { id: 'switch', labelVi: 'Công tắc và Nút nhấn', order: 7 },
  { id: 'connector', labelVi: 'Đầu nối và Test Point', order: 8 },
  { id: 'other', labelVi: 'Linh kiện khác', order: 9 },
];

export interface ComponentItem {
  designator: string;
  side: BoardSide;
  x: number;
  y: number;
  pad1X?: number;
  pad1Y?: number;
  rotation: number;
  footprint: string;
  value: string;
  comment: string;
  device: string;
  pins: number;
  smd: boolean;
  mpn: string;
  manufacturer: string;
  supplierPart: string;
  supplier: string;
  description: string;
  category: ComponentCategory;
  numericValue: number | null;
  bomGroupKey: string;
  hasBomMatch: boolean;
}

export interface BomGroup {
  key: string;
  category: ComponentCategory;
  numericValue: number | null;
  value: string;
  footprint: string;
  mpn: string;
  manufacturer: string;
  supplierPart: string;
  supplier: string;
  designators: string[];
}

export interface LoadedFilesSummary {
  gerberFiles: Array<{ fileName: string; role: LayerRole | 'ignored' }>;
  cplFileName?: string;
  bomFileName?: string;
  eproFileName?: string;
  warnings: string[];
}

export interface PcbProject {
  name: string;
  boardId?: string;
  boardTitle?: string;
  signature: string;
  isSyntheticDemo: boolean;
  width: number;
  height: number;
  thickness: number;
  copperLayerCount: number;
  bounds: Bounds2D;
  outline: BoardOutline;
  layers: Partial<Record<LayerRole, ParsedGerberLayer>>;
  drills: DrillHole[];
  components: ComponentItem[];
  bomGroups: BomGroup[];
  filesSummary: LoadedFilesSummary;
}
