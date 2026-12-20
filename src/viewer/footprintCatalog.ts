import type { BoardSide, ComponentItem } from '../pcb/types';
import type { BoardEdge, PadGeometryMetrics } from './padGeometryAnalyzer';

export type ComponentVisualStyle =
  | 'none' // Solder Jumper, Fiducial, NetTie, MountingHole
  | 'testpoint'
  // Passives
  | 'res_chip'
  | 'res_shunt'
  | 'res_array'
  | 'res_axial'
  | 'cap_mlcc'
  | 'cap_tantalum'
  | 'cap_elec_smd'
  | 'cap_elec_tht'
  | 'cap_disc'
  | 'cap_film_box'
  | 'trimmer_tht'
  | 'trimmer_smd'
  | 'fuse_pptc'
  | 'fuse_ceramic'
  // Inductors, Chokes, Crystals, Buzzers
  | 'ind_molded'
  | 'ind_cdrh'
  | 'ind_nr'
  | 'ind_drum_open'
  | 'ind_chip_bead'
  | 'cmc_4p'
  | 'ind_toroid'
  | 'ind_radial'
  | 'transformer'
  | 'xtal_smd'
  | 'xtal_hc49'
  | 'xtal_cyl'
  | 'resonator_3p'
  | 'buzzer_smd'
  | 'buzzer_tht'
  // Discrete Semiconductors
  | 'sot_pkg'
  | 'pdfn_power'
  | 'to252'
  | 'to263'
  | 'to220_v'
  | 'to220_h'
  | 'to247'
  | 'to92'
  | 'diode_sod'
  | 'diode_do214'
  | 'diode_melf'
  | 'diode_axial'
  | 'bridge_smd'
  | 'bridge_tht'
  | 'led_chip'
  | 'led_3528'
  | 'led_5050'
  | 'led_tht'
  // ICs & RF Modules
  | 'soic'
  | 'qfp'
  | 'qfn'
  | 'dfn'
  | 'bga'
  | 'lga'
  | 'dip'
  | 'rf_module'
  // Connectors
  | 'usb_c'
  | 'usb_c_v'
  | 'usb_micro'
  | 'usb_mini'
  | 'usb_a'
  | 'xt_v'
  | 'xt_h'
  | 'mr30'
  | 'mt60'
  | 'ec_conn'
  | 'powerpole'
  | 'banana_pad'
  | 'dc_jack'
  | 'screw_terminal'
  | 'jst_v'
  | 'jst_ra'
  | 'pin_header_v'
  | 'pin_header_ra'
  | 'pin_socket_v'
  | 'pin_socket_ra'
  | 'fpc'
  | 'micro_sd'
  | 'audio_35'
  | 'rj45'
  | 'sma_v'
  | 'sma_edge'
  | 'ufl'
  | 'b2b'
  | 'generic_conn'
  // Switches, Encoders, Batteries
  | 'rotary_ec11'
  | 'rotary_ec05'
  | 'dip_switch'
  | 'slide_switch'
  | 'toggle_switch'
  | 'tact_switch'
  | 'tact_side'
  | 'coin_cell'
  // Generic fallback
  | 'generic';

export type SotVariant =
  | 'sot23_3'
  | 'sc59'
  | 'sot23_5'
  | 'sot23_6'
  | 'sot323'
  | 'sot353'
  | 'sot363'
  | 'sot523'
  | 'sot563'
  | 'sot723'
  | 'sot143'
  | 'sot343'
  | 'sot89_3'
  | 'sot89_5'
  | 'sot223_3'
  | 'sot223_5';

export interface ComponentSpec {
  style: ComponentVisualStyle;
  /** X dimension in mesh-local frame (mm). */
  length: number;
  /** Y dimension in mesh-local frame (mm). */
  width: number;
  /** Z height above PCB pad surface (mm). */
  height: number;
  /** Concise display package size badge for hover tooltip / HUD (e.g. "0402", "SOT-23-5", "XT60PW"). */
  compactLabel: string;
  polarized: boolean;
  /** For 2-sided ICs/DFN/DIP: 'X' = leads on -X/+X edges (pins along Y); 'Y' = leads on -Y/+Y edges (pins along X). */
  leadAxis?: 'X' | 'Y';
  /** Signal pin count (excluding Exposed Pad). */
  signalPins?: number;
  /** Total lead tip-to-tip span across opposing lead rows (mm). */
  leadSpan?: number;
  /** Pin pitch (mm). */
  pitch?: number;
  /** Number of rows / cols for headers, sockets, DIP switches, arrays, terminals. */
  rows?: number;
  cols?: number;
  /** Sub-variant tag (e.g. SOT variant, XT30/XT60/XT90, CR2032/CR1220, blue/green, Kelvin 4-term). */
  variant?: string;
  /** SOT specific descriptor. */
  sotVariant?: SotVariant;
  /** Outward facing edge in mesh-local frame (for edge connectors, side switches, tabs). */
  frontEdge?: BoardEdge;
  /** Tab or fewer-pin side in mesh-local frame (for PowerPAK / PDFN / TO-252 / SOT-223 / SOT-89 / SOT-23). */
  tabEdge?: BoardEdge;
  /** Antenna overhang edge in mesh-local frame for RF modules (ESP32-S3-MINI / ESP32-WROOM). */
  antennaEdge?: BoardEdge;
  /** Diode cathode end along canonical X axis (-1 = -X end, +1 = +X end). */
  cathodeSign?: 1 | -1;
  /** Local forward offset (mm) for edge-aligned USB receptacles (negative = toward -Y edge) or RF modules (positive = toward +Y antenna). */
  edgeShift?: number;
  /** Local XY translation (mm) to align THT connector pin rows directly over their Excellon PTH holes. */
  offsetX?: number;
  offsetY?: number;
  /** Optional diameter (for cylindrical caps, buzzers, LEDs, radial inductors, coin cells). */
  diameter?: number;
  /** Has exposed thermal center pad. */
  hasEP?: boolean;
}

export function flipEdgeForBottom(edge: BoardEdge | null, side: BoardSide): BoardEdge | null {
  if (!edge) return null;
  if (side === 'T') return edge;
  if (edge === 'top') return 'bottom';
  if (edge === 'bottom') return 'top';
  return edge;
}

function formatDim(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, '');
}

function parseExplicitLW(fp: string): { l: number; w: number; h?: number } | null {
  const m = fp.match(/L(\d+(?:\.\d+)?)\s*[-_xX]\s*W(\d+(?:\.\d+)?)(?:\s*[-_xX]\s*H(\d+(?:\.\d+)?))?/i);
  if (m) {
    const l = Number(m[1]);
    const w = Number(m[2]);
    const h = m[3] ? Number(m[3]) : undefined;
    if (l > 0.2 && w > 0.2 && l < 90 && w < 90) {
      return { l, w, h: h && h > 0.1 && h < 40 ? h : undefined };
    }
  }
  const m2 = fp.match(/(?:^|[^0-9.])(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)(?:\s*[xX×]\s*(\d+(?:\.\d+)?))?\s*mm/i);
  if (m2) {
    const l = Number(m2[1]);
    const w = Number(m2[2]);
    const h = m2[3] ? Number(m2[3]) : undefined;
    if (l > 0.2 && w > 0.2 && l < 90 && w < 90) {
      return { l, w, h: h && h > 0.1 && h < 40 ? h : undefined };
    }
  }
  return null;
}

function parseExplicitHeight(fp: string): number | null {
  const m = fp.match(/[-_]H(\d+(?:\.\d+)?)(?:MM)?(?=$|[^0-9])/i);
  if (!m) return null;
  const val = Number(m[1]);
  if (!Number.isFinite(val) || val <= 0) return null;
  // EasyEDA B2B suffixes like -H08 or -H20 are often 0.1mm units; normal -H4.5 or -H5 are mm
  if (m[1].startsWith('0') && !m[1].includes('.')) return Math.max(0.5, val * 0.1);
  if (val > 25) return null;
  return val;
}

function parsePitch(fp: string, fallback: number): number {
  const m = fp.match(/(?:^|[^A-Z0-9])P(?:ITCH)?[-_]?(\d+(?:\.\d+)?)(?:MM)?(?=$|[^0-9.])/i);
  if (m) {
    const v = Number(m[1]);
    if (v >= 0.3 && v <= 12.7) return v;
  }
  const m2 = fp.match(/(?:^|[^0-9.])(1\.0|1\.25|1\.27|1\.5|2\.0|2\.54|2\.5|3\.5|3\.81|3\.96|5\.08|5\.0|7\.62)(?:MM)?(?=$|[^0-9.])/i);
  return m2 ? Number(m2[1]) : fallback;
}

function parseRowsCols(fp: string, pins: number): { rows: number; cols: number } {
  const m = fp.match(/(?:^|[^A-Z0-9])([12])\s*[xX×]\s*0?(\d{1,2})(?=$|[^A-Z0-9])/);
  if (m) return { rows: Number(m[1]), cols: Math.max(1, Number(m[2])) };
  const p = fp.match(/(?:^|[^A-Z0-9])(\d{1,2})P(?=$|[^A-Z0-9])/i);
  const n = p ? Number(p[1]) : Math.max(1, pins);
  const isDual = /(?:^|[^A-Z0-9])(2R|DUAL)(?=$|[^A-Z0-9])/i.test(fp);
  return isDual ? { rows: 2, cols: Math.max(1, Math.ceil(n / 2)) } : { rows: 1, cols: n };
}

/**
 * Resolves whether a 2-sided IC/DFN/DIP puts its two opposing pin rows on -X/+X ('X')
 * or on -Y/+Y ('Y') in mesh-local coordinates.
 */
function resolve2SideLeadAxis(
  item: ComponentItem,
  bodyL: number,
  span: number,
  padMetrics?: PadGeometryMetrics
): 'X' | 'Y' {
  if (padMetrics && padMetrics.confidence >= 0.45 && (padMetrics.leadAxis === 'X' || padMetrics.leadAxis === 'Y')) {
    return padMetrics.leadAxis;
  }

  // Compare observed pad-cloud bounding box against expected (span across leads vs bodyL along row)
  if (
    padMetrics &&
    padMetrics.confidence >= 0.4 &&
    padMetrics.padSpanX > 0.5 &&
    padMetrics.padSpanY > 0.5 &&
    Math.abs(span - bodyL) >= 0.55
  ) {
    const errX = Math.abs(padMetrics.padSpanX - span) + Math.abs(padMetrics.padSpanY - bodyL);
    const errY = Math.abs(padMetrics.padSpanX - bodyL) + Math.abs(padMetrics.padSpanY - span);
    if (Math.abs(errX - errY) >= 0.45) {
      return errX < errY ? 'X' : 'Y';
    }
  }

  if (item.pad1X !== undefined && item.pad1Y !== undefined) {
    const dx = item.pad1X - item.x;
    const dy = item.pad1Y - item.y;
    const rad = (-item.rotation * Math.PI) / 180;
    const lx = Math.abs(dx * Math.cos(rad) - dy * Math.sin(rad));
    const ly = Math.abs(dx * Math.sin(rad) + dy * Math.cos(rad));
    const halfRow = Math.max(0.35, bodyL * 0.42);
    const halfSpan = span * 0.46;
    const errX = Math.abs(lx - halfSpan) + Math.abs(ly - halfRow);
    const errY = Math.abs(lx - halfRow) + Math.abs(ly - halfSpan);
    if (Math.abs(errX - errY) > 0.14) {
      return errX < errY ? 'X' : 'Y';
    }
  }

  // EasyEDA standard horizontal footprints (L4.9-W3.9-P1.27-LS6.0-BL) place leads on -Y/+Y ('Y');
  // KiCad / IPC-7351 default places leads on -X/+X ('X').
  if (/L\d+(?:\.\d+)?[-_]W\d+(?:\.\d+)?/i.test(item.footprint)) {
    return 'Y';
  }
  return 'X';
}

function alignRectWithPads(
  item: ComponentItem,
  l: number,
  w: number,
  padMetrics?: PadGeometryMetrics
): { length: number; width: number } {
  if (Math.abs(l - w) < 0.15) return { length: l, width: w };

  if (padMetrics && padMetrics.confidence >= 0.45 && padMetrics.padSpanX > 0.3 && padMetrics.padSpanY > 0.3) {
    const spanRatio = padMetrics.padSpanX / padMetrics.padSpanY;
    if ((l > w && spanRatio < 0.85) || (w > l && spanRatio > 1.18)) {
      return { length: w, width: l };
    }
    return { length: l, width: w };
  }

  if (item.pad1X !== undefined && item.pad1Y !== undefined) {
    const dx = item.pad1X - item.x;
    const dy = item.pad1Y - item.y;
    const rad = (-item.rotation * Math.PI) / 180;
    const lx = Math.abs(dx * Math.cos(rad) - dy * Math.sin(rad));
    const ly = Math.abs(dx * Math.sin(rad) + dy * Math.cos(rad));
    if ((l > w && ly > lx * 1.12 && ly > w * 0.48) || (w > l && lx > ly * 1.12 && lx > l * 0.48)) {
      return { length: w, width: l };
    }
  }

  return { length: l, width: w };
}

// ============================================================================
// Lookup Tables (mm)
// ============================================================================

const RESISTOR_CHIPS: Record<string, [number, number, number]> = {
  '01005': [0.4, 0.2, 0.14],
  '0201': [0.6, 0.3, 0.23],
  '0402': [1.0, 0.5, 0.35],
  '0603': [1.6, 0.8, 0.45],
  '0805': [2.0, 1.25, 0.52],
  '1206': [3.2, 1.6, 0.56],
  '1210': [3.2, 2.5, 0.6],
  '1812': [4.5, 3.2, 0.62],
  '2010': [5.0, 2.5, 0.62],
  '2512': [6.4, 3.2, 0.65],
  '2725': [6.81, 6.45, 1.3],
  '2726': [6.9, 6.6, 3.0],
  '2818': [7.1, 4.6, 1.2],
  '4527': [11.56, 6.98, 2.45],
};

const MLCC_CHIPS: Record<string, [number, number, number, number]> = {
  // [L, W, H_std, H_highCap]
  '01005': [0.4, 0.2, 0.2, 0.2],
  '0201': [0.6, 0.3, 0.3, 0.35],
  '0402': [1.0, 0.5, 0.5, 0.56],
  '0603': [1.6, 0.8, 0.8, 0.92],
  '0805': [2.0, 1.25, 0.9, 1.3],
  '1206': [3.2, 1.6, 1.1, 1.65],
  '1210': [3.2, 2.5, 1.35, 2.2],
  '1812': [4.5, 3.2, 1.5, 2.2],
  '2220': [5.7, 5.0, 1.8, 2.6],
};

const TANTALUM_CASES: Record<string, [number, number, number]> = {
  P: [2.0, 1.25, 1.35],
  R: [2.0, 1.25, 1.2],
  A: [3.2, 1.6, 1.7],
  B: [3.5, 2.8, 2.0],
  C: [6.0, 3.2, 2.65],
  D: [7.3, 4.3, 2.95],
  E: [7.3, 4.3, 4.2],
  X: [7.3, 4.3, 4.2],
};

const MOLDED_IND_CODES: Record<string, [number, number, number]> = {
  '0420': [4.1, 4.1, 2.0],
  '0520': [5.2, 5.0, 2.0],
  '0530': [5.5, 5.2, 3.0],
  '0630': [6.6, 6.6, 3.0],
  '0650': [6.6, 6.6, 5.0],
  '0730': [7.3, 7.3, 3.0],
  '0840': [8.0, 8.0, 4.0],
  '1040': [10.2, 10.0, 4.0],
  '1050': [10.2, 10.0, 5.0],
  '1250': [12.6, 12.6, 5.0],
  '1260': [12.6, 12.6, 6.0],
  '1265': [12.6, 12.6, 6.5],
  '1365': [13.5, 13.5, 6.5],
  '1770': [17.5, 17.5, 7.0],
};

const IHLP_TABLE: Record<string, [number, number, number]> = {
  '2525': [6.86, 6.47, 3.0],
  '4040': [10.9, 10.2, 4.0],
  '5050': [13.5, 12.9, 5.5],
  '6767': [17.15, 17.15, 7.0],
};

const SRP_TABLE: Record<string, [number, number, number]> = {
  '5030': [5.5, 5.3, 3.0],
  '6030': [6.3, 6.3, 3.0],
  '6540': [7.2, 6.5, 4.0],
  '7030': [7.3, 6.6, 3.2],
  '1038': [11.0, 10.0, 4.0],
  '1245': [13.5, 12.6, 5.0],
  '1265': [13.5, 12.5, 6.5],
  '1770': [16.9, 16.9, 7.0],
};

const XAL_TABLE: Record<string, [number, number, number]> = {
  '4020': [4.3, 4.3, 2.1],
  '4030': [4.3, 4.3, 3.1],
  '5030': [5.68, 5.48, 3.1],
  '6030': [6.76, 6.56, 3.1],
  '6060': [6.76, 6.56, 6.0],
  '7030': [8.0, 8.0, 3.1],
  '1010': [11.8, 10.5, 10.0],
};

const CDRH_TABLE: Record<string, [number, number, number]> = {
  '2D18': [3.2, 3.2, 2.0],
  '3D16': [4.0, 4.0, 1.8],
  '4D28': [5.0, 5.0, 3.0],
  '5D28': [6.0, 6.0, 3.0],
  '6D28': [6.5, 6.5, 3.0],
  '74': [7.5, 7.5, 4.5],
  '104R': [10.5, 10.3, 4.0],
  '104': [10.5, 10.3, 5.0],
  '127': [12.3, 12.3, 8.0],
};

const CD_DRUM_TABLE: Record<string, [number, number, number]> = {
  '32': [3.5, 3.0, 2.1],
  '43': [4.5, 4.0, 3.2],
  '54': [5.8, 5.2, 4.5],
  '75': [7.8, 7.0, 5.0],
  '105': [10.0, 9.0, 5.4],
};

const XTAL_SMD_TABLE: Record<string, [number, number, number]> = {
  '1612': [1.6, 1.2, 0.65],
  '2016': [2.0, 1.6, 0.7],
  '2520': [2.5, 2.0, 0.85],
  '3215': [3.2, 1.5, 0.8],
  '3225': [3.2, 2.5, 1.05],
  '5032': [5.0, 3.2, 1.15],
  '7050': [7.0, 5.0, 1.4],
};

const SOT_TABLE: Record<SotVariant, { l: number; w: number; h: number; span: number; label: string }> = {
  sot23_3: { l: 2.9, w: 1.3, h: 1.0, span: 2.4, label: 'SOT-23' },
  sc59: { l: 2.9, w: 1.5, h: 1.1, span: 2.8, label: 'SC-59' },
  sot23_5: { l: 2.9, w: 1.6, h: 1.15, span: 2.8, label: 'SOT-23-5' },
  sot23_6: { l: 2.9, w: 1.6, h: 1.15, span: 2.8, label: 'SOT-23-6' },
  sot323: { l: 2.0, w: 1.25, h: 0.95, span: 2.1, label: 'SOT-323' },
  sot353: { l: 2.0, w: 1.25, h: 0.95, span: 2.1, label: 'SOT-353' },
  sot363: { l: 2.0, w: 1.25, h: 0.95, span: 2.1, label: 'SOT-363' },
  sot523: { l: 1.6, w: 0.8, h: 0.75, span: 1.6, label: 'SOT-523' },
  sot563: { l: 1.6, w: 1.2, h: 0.55, span: 1.6, label: 'SOT-563' },
  sot723: { l: 1.2, w: 0.8, h: 0.5, span: 1.2, label: 'SOT-723' },
  sot143: { l: 2.9, w: 1.3, h: 1.0, span: 2.4, label: 'SOT-143' },
  sot343: { l: 2.0, w: 1.25, h: 0.95, span: 2.1, label: 'SOT-343' },
  sot89_3: { l: 4.5, w: 2.5, h: 1.5, span: 4.1, label: 'SOT-89' },
  sot89_5: { l: 4.5, w: 2.5, h: 1.5, span: 4.1, label: 'SOT-89-5' },
  sot223_3: { l: 6.5, w: 3.5, h: 1.6, span: 7.0, label: 'SOT-223' },
  sot223_5: { l: 6.5, w: 3.5, h: 1.6, span: 7.0, label: 'SOT-223-5' },
};

const QFP_SIZE_TABLE: Record<number, number> = {
  32: 7.0,
  44: 10.0,
  48: 7.0,
  64: 10.0,
  80: 12.0,
  100: 14.0,
  144: 20.0,
  176: 24.0,
};

const QFN_SIZE_TABLE: Record<number, number> = {
  12: 2.0,
  16: 3.0,
  20: 3.5,
  24: 4.0,
  28: 4.5,
  32: 5.0,
  40: 5.5,
  48: 7.0,
  56: 7.5,
  64: 8.5,
  88: 9.5,
};

function estimatePowerInductorHeight(l: number, w: number, explicitH?: number | null): number {
  if (explicitH && explicitH >= 0.4 && explicitH <= 18) return explicitH;
  const s = Math.min(l, w);
  if (s >= 12.0) return Math.min(7.5, Math.max(5.0, s * 0.5));
  if (s >= 8.0) return Math.min(5.8, Math.max(3.8, s * 0.46));
  if (s >= 4.0) return Math.min(4.5, Math.max(2.0, s * 0.48));
  if (s >= 2.0) return Math.min(2.4, Math.max(1.0, s * 0.55));
  return Math.max(0.55, s * 0.6);
}

function resolveConnectorFrontEdge(
  item: ComponentItem,
  padMetrics?: PadGeometryMetrics
): BoardEdge {
  if (padMetrics && padMetrics.localBoardEdge && padMetrics.nearestBoardEdgeDist <= 10) {
    return flipEdgeForBottom(padMetrics.localBoardEdge, item.side) ?? 'bottom';
  }
  return 'bottom';
}

function computeUsbEdgeShift(
  depth: number,
  overhang: number,
  padMetrics?: PadGeometryMetrics
): number {
  if (!padMetrics || !padMetrics.localBoardEdge || padMetrics.nearestBoardEdgeDist > 6.8) {
    return 0;
  }
  // Canonical horizontal USB shell spans [-depth/2, +depth/2] along Y with open mouth at -Y.
  // Shift along -Y so front lip sits ~overhang mm proud of the PCB edge and clears rear SMD parts.
  const targetFrontY = -(padMetrics.nearestBoardEdgeDist + overhang);
  const shift = targetFrontY + depth * 0.5;
  return Math.max(-3.2, Math.min(0.6, shift));
}

function computeRfAntennaShift(
  mL: number,
  antennaEdge: BoardEdge,
  side: BoardSide,
  padMetrics?: PadGeometryMetrics
): number {
  if (!padMetrics || padMetrics.padCount < 10) return 0;
  const antPivot = flipEdgeForBottom(antennaEdge, side) ?? antennaEdge;
  const alongY = antPivot === 'top' || antPivot === 'bottom';
  const padSpanAlong = alongY ? padMetrics.padSpanY : padMetrics.padSpanX;
  const padCenterAlong =
    antPivot === 'top'
      ? padMetrics.padCenterOffsetY
      : antPivot === 'bottom'
        ? -padMetrics.padCenterOffsetY
        : antPivot === 'right'
          ? padMetrics.padCenterOffsetX
          : -padMetrics.padCenterOffsetX;

  // EasyEDA / KiCad full-body-centered RF modules ALREADY have padCenterAlong < -1.0 (pads sit in the back ~75%
  // while CPL origin is at full module center -> shift MUST stay 0!).
  // ONLY shift forward (> 0 toward antenna) when CPL origin was placed at the pad-area centroid
  // (padCenterAlong ≈ 0 AND padSpanAlong is noticeably shorter than mL by the antenna overhang!).
  if (padCenterAlong < -0.9 || padSpanAlong >= mL - 2.8) {
    return 0;
  }
  const pb = padMetrics.padBounds;
  let bodyCenter = 0;
  if (antPivot === 'top') bodyCenter = pb.minY + mL * 0.5;
  else if (antPivot === 'bottom') bodyCenter = -pb.maxY + mL * 0.5;
  else if (antPivot === 'right') bodyCenter = pb.minX + mL * 0.5;
  else bodyCenter = -pb.maxX + mL * 0.5;
  // Never shift backwards into neighboring components behind the module
  return Math.max(0, Math.min(3.2, bodyCenter));
}

function resolveAsymmetricTabEdge(
  item: ComponentItem,
  leadAxisFallback: 'X' | 'Y',
  padMetrics?: PadGeometryMetrics
): { tabEdge: BoardEdge; leadAxis: 'X' | 'Y'; detected: boolean } {
  const detectedEdge = flipEdgeForBottom(
    padMetrics?.asymmetricTabSide ?? padMetrics?.fewPinSide ?? null,
    item.side
  );
  if (detectedEdge) {
    return {
      tabEdge: detectedEdge,
      leadAxis: detectedEdge === 'left' || detectedEdge === 'right' ? 'X' : 'Y',
      detected: true,
    };
  }

  // Fallback 1: Pad1 is always on the multi-pin side, strictly opposite the tab/few-pin side
  if (item.pad1X !== undefined && item.pad1Y !== undefined) {
    const dx = item.pad1X - item.x;
    const dy = item.pad1Y - item.y;
    const rad = (-item.rotation * Math.PI) / 180;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const lyRaw = dx * Math.sin(rad) + dy * Math.cos(rad);
    const ly = item.side === 'B' ? -lyRaw : lyRaw;
    if (leadAxisFallback === 'X' && Math.abs(lx) > 0.15) {
      return { tabEdge: lx < 0 ? 'right' : 'left', leadAxis: 'X', detected: false };
    }
    if (leadAxisFallback === 'Y' && Math.abs(ly) > 0.15) {
      return { tabEdge: ly < 0 ? 'top' : 'bottom', leadAxis: 'Y', detected: false };
    }
  }

  // Fallback 2: EasyEDA / LCSC Pin-1 corner suffix (-BL / -BR / -TL / -TR)
  const fp = item.footprint.toUpperCase();
  const bottomFlip = (e: BoardEdge): BoardEdge => flipEdgeForBottom(e, item.side) ?? e;
  if (/(?:^|[-_])(BR|TR)(?:$|[-_])/i.test(fp) && leadAxisFallback === 'X') {
    return { tabEdge: 'left', leadAxis: 'X', detected: false };
  }
  if (/(?:^|[-_])(BL|TL)(?:$|[-_])/i.test(fp) && leadAxisFallback === 'X') {
    return { tabEdge: 'right', leadAxis: 'X', detected: false };
  }
  if (/(?:^|[-_])(TL|TR)(?:$|[-_])/i.test(fp) && leadAxisFallback === 'Y') {
    return { tabEdge: bottomFlip('bottom'), leadAxis: 'Y', detected: false };
  }
  if (/(?:^|[-_])(BL|BR)(?:$|[-_])/i.test(fp) && leadAxisFallback === 'Y') {
    return { tabEdge: bottomFlip('top'), leadAxis: 'Y', detected: false };
  }

  return {
    tabEdge: leadAxisFallback === 'X' ? 'right' : 'top',
    leadAxis: leadAxisFallback,
    detected: false,
  };
}

function resolveDiodeOrientation(
  item: ComponentItem,
  l: number,
  w: number,
  padMetrics?: PadGeometryMetrics
): { length: number; width: number; leadAxis: 'X' | 'Y'; cathodeSign: 1 | -1 } {
  const isVertical =
    Boolean(
      padMetrics &&
        padMetrics.confidence >= 0.4 &&
        padMetrics.padSpanX > 0.3 &&
        padMetrics.padSpanY > padMetrics.padSpanX * 1.18
    );
  const leadAxis: 'X' | 'Y' = isVertical ? 'Y' : 'X';
  const length = isVertical ? w : l;
  const width = isVertical ? l : w;

  // Priority 1: CPL Pad 1 coordinates (Pin 1 = Cathode across IPC-7351 / KiCad / EasyEDA / Altium)
  if (item.pad1X !== undefined && item.pad1Y !== undefined) {
    const dx = item.pad1X - item.x;
    const dy = item.pad1Y - item.y;
    const rad = (-item.rotation * Math.PI) / 180;
    const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    const lyRaw = dx * Math.sin(rad) + dy * Math.cos(rad);
    const ly = item.side === 'B' ? -lyRaw : lyRaw;
    if (leadAxis === 'X' && Math.abs(lx) > 0.15) {
      return { length, width, leadAxis, cathodeSign: lx >= 0 ? 1 : -1 };
    }
    if (leadAxis === 'Y' && Math.abs(ly) > 0.15) {
      return { length, width, leadAxis, cathodeSign: ly >= 0 ? 1 : -1 };
    }
  }

  // Priority 2: Explicit EasyEDA / LCSC polarity suffix (-RD = Right Cathode +X, -LD = Left Cathode -X)
  const fp = item.footprint.toUpperCase();
  if (/(?:^|[-_])RD(?:$|[-_])/i.test(fp)) {
    return { length, width, leadAxis, cathodeSign: 1 };
  }
  if (/(?:^|[-_])LD(?:$|[-_])/i.test(fp)) {
    return { length, width, leadAxis, cathodeSign: -1 };
  }
  if (leadAxis === 'Y' && /(?:^|[-_])TD(?:$|[-_])/i.test(fp)) {
    return { length, width, leadAxis, cathodeSign: item.side === 'B' ? -1 : 1 };
  }
  if (leadAxis === 'Y' && /(?:^|[-_])BD(?:$|[-_])/i.test(fp)) {
    return { length, width, leadAxis, cathodeSign: item.side === 'B' ? 1 : -1 };
  }

  // Priority 3: Gerber silkscreen perpendicular cathode bar weight
  if (padMetrics) {
    if (leadAxis === 'X' && padMetrics.silkBiasX !== 0) {
      return { length, width, leadAxis, cathodeSign: padMetrics.silkBiasX };
    }
    if (leadAxis === 'Y' && padMetrics.silkBiasY !== 0) {
      const sy = item.side === 'B' ? (-padMetrics.silkBiasY as 1 | -1) : padMetrics.silkBiasY;
      return { length, width, leadAxis, cathodeSign: sy };
    }
  }

  return { length, width, leadAxis, cathodeSign: -1 };
}

function isZeroBodyComponent(item: ComponentItem): boolean {
  const fp = item.footprint.toUpperCase();
  const des = item.designator.toUpperCase();
  const val = `${item.value} ${item.comment}`.toUpperCase();

  if (
    /(?:^|[^A-Z0-9])(SOLDER[-_]?JUMPER|NET[-_]?TIE|FIDUCIAL|MOUNTING[-_]?HOLE|MTG[-_]?HOLE|MECH[-_]?HOLE|OPTICAL[-_]?MARK|OSHW|SILKSCREEN[-_]?LOGO|KICAD[-_]?LOGO)(?=$|[^A-Z0-9])/i.test(
      fp
    )
  ) {
    return true;
  }

  // JP* / SJ* / SB* solder jumpers (guard against actual 2.54mm pin headers named JP1!)
  const isHeaderFp = /(HEADER|HDR|CONN|PIN[-_ ]?(?:HEADER|SOCKET)|MALE|FEMALE|JST|2\.54|1\.27)/i.test(fp);
  if (!isHeaderFp) {
    if (/^(SJ|SB|JP)\d+$/i.test(des) && (/JUMPER|BRIDGE|SHORT|PAD|OPEN|SJ|SB|JP/i.test(fp) || !fp || item.pins <= 3)) {
      if (!/2\.54|2\.0|1\.27|PIN|HDR|CONN/i.test(fp + ' ' + val)) {
        return true;
      }
    }
    if (/^(FID|NT|MH|LOGO)\d*$/i.test(des)) return true;
  }

  // Mounting hole H1..H4 (guard against H5 pin header!)
  if (/^H\d+$/i.test(des) && /(HOLE|MTG|MOUNT|NPTH|M[2-6](?:[-_]|$))/i.test(fp + ' ' + val)) {
    return true;
  }

  return false;
}

function extractPkgPinCount(fp: string, cplPins: number, sides: 2 | 4): {
  signalPins: number;
  hasEP: boolean;
} {
  const m = fp.match(
    /(?:QFN|DFN|SON|MLF|QFP|SOIC|SOP|SSOP|TSSOP|MSOP|VSSOP|QSOP|ESOP|HSOP|DIP|BGA|LGA|WLCSP)[-_ ]?(\d+)/i
  );
  const pkgPins = m ? Number(m[1]) : 0;
  const fpMentionsEP = /(?:^|[-_])(EP|EXP|PAD|THERMAL|HSOP|ESOP|HTSSOP)(?:$|[-_0-9])/i.test(fp);

  if (sides === 4) {
    const hasEP = fpMentionsEP || cplPins % 4 === 1 || (pkgPins > 0 && cplPins === pkgPins + 1);
    const signalPins =
      pkgPins >= 4 && pkgPins % 4 === 0
        ? pkgPins
        : hasEP && cplPins > 4
          ? cplPins - 1
          : Math.max(4, cplPins);
    return { signalPins, hasEP };
  }

  const hasEP = fpMentionsEP || cplPins % 2 === 1 || (pkgPins > 0 && cplPins === pkgPins + 1);
  const signalPins =
    pkgPins >= 2 && pkgPins % 2 === 0
      ? pkgPins
      : hasEP && cplPins > 2
        ? cplPins - 1
        : Math.max(2, cplPins);
  return { signalPins, hasEP };
}

/**
 * Resolves full 3D visual style, physical dimensions, pin orientation, and concise display badge
 * for any PCB component across EasyEDA Pro, JLCPCB/LCSC, KiCad 7/8/9, Altium Designer, and IPC-7351.
 */
export function resolveComponentSpec(
  item: ComponentItem,
  padMetrics?: PadGeometryMetrics
): ComponentSpec {
  const fp = item.footprint.toUpperCase();
  const des = item.designator.toUpperCase();
  const val = `${item.value} ${item.comment} ${item.device} ${item.mpn}`.toUpperCase();
  const hay = `${fp} ${val} ${item.description.toUpperCase()}`;
  const lw = parseExplicitLW(item.footprint);
  const expH = lw?.h ?? parseExplicitHeight(item.footprint);

  // =========================================================================
  // 1. ZERO-BODY / PAD-ONLY (Solder Jumpers, Fiducials, Net Ties, Mounting Holes)
  // =========================================================================
  if (isZeroBodyComponent(item)) {
    const sz = padMetrics && padMetrics.padSpanX > 0.3 ? Math.max(padMetrics.padSpanX, padMetrics.padSpanY) : 1.6;
    return {
      style: 'none',
      length: Math.min(5, sz),
      width: Math.min(5, sz),
      height: 0.06,
      compactLabel: /FID/i.test(fp + des) ? 'Fiducial' : /HOLE|MH/i.test(fp + des) ? 'Hole' : 'Jumper',
      polarized: false,
    };
  }

  // =========================================================================
  // 2. TEST POINTS
  // =========================================================================
  if (fp.includes('TEST-POINT') || fp.includes('TESTPOINT') || /^TP\d*/.test(des)) {
    const dMatch = fp.match(/(\d+(?:\.\d+)?)\s*MM/i);
    const d = dMatch ? Math.max(0.45, Math.min(2.5, Number(dMatch[1]))) : 0.65;
    return {
      style: 'testpoint',
      length: d,
      width: d,
      height: 0.09,
      diameter: d,
      compactLabel: `${formatDim(d)}mm`,
      polarized: false,
    };
  }

  // =========================================================================
  // 3. SWITCHES, ROTARY ENCODERS, DIP SWITCHES, COIN CELL HOLDERS
  // =========================================================================
  if (
    /(?:^|[^A-Z0-9])(EC11[A-Z0-9-]*|EC12[A-Z0-9-]*|PEC11[A-Z0-9-]*|ROTARY[-_ ]?ENCODER|ALPS[-_ ]?EC11)(?=$|[^A-Z0-9])/i.test(
      hay
    ) ||
    (/^(ENC|RE|ROT)\d+/.test(des) && !/EC05|EVQ/.test(hay))
  ) {
    return {
      style: 'rotary_ec11',
      length: 11.7,
      width: 12.0,
      height: 16.5, // 6.5 base + 5 bushing + 5 rendered shaft tip
      compactLabel: 'EC11',
      polarized: false,
    };
  }

  if (/(?:^|[^A-Z0-9])(EC05[A-Z0-9-]*|EC06[A-Z0-9-]*|ENCODER[-_ ]?SMD)(?=$|[^A-Z0-9])/i.test(hay)) {
    return {
      style: 'rotary_ec05',
      length: 5.7,
      width: 7.0,
      height: 4.5,
      compactLabel: 'EC05',
      polarized: false,
    };
  }

  if (/(?:^|[^A-Z0-9])(SW[-_ ]?DIP|DIP[-_ ]?SW|DIP[-_ ]?SWITCH|DSHP|DSIC|SW_DIP_SPST)(?=$|[^A-Z0-9])/i.test(hay)) {
    const nMatch = hay.match(/(?:DIP|SPST|SW)[-_ ]?(?:X|P)?(\d{1,2})(?=$|[^0-9])/i);
    const n = Math.max(1, Math.min(12, nMatch ? Number(nMatch[1]) : Math.max(2, Math.round(item.pins / 2))));
    const pitch = /1\.27|HALF[-_ ]?PITCH/.test(hay) ? 1.27 : 2.54;
    const len = (n - 1) * pitch + (pitch < 2 ? 3.8 : 5.08);
    const wid = pitch < 2 ? 6.5 : 8.6;
    const h = pitch < 2 ? 2.0 : 3.8;
    const oriented = alignRectWithPads(item, len, wid, padMetrics);
    return {
      style: 'dip_switch',
      length: oriented.length,
      width: oriented.width,
      height: h,
      cols: n,
      pitch,
      compactLabel: `DIP-${n}`,
      polarized: false,
    };
  }

  if (
    /(?:^|[^A-Z0-9])(SW[-_ ]?TOGGLE|TOGGLE[-_ ]?SW|MTS[-_ ]?10\d|MTS[-_ ]?20\d)(?=$|[^A-Z0-9])/i.test(hay)
  ) {
    return {
      style: 'toggle_switch',
      length: lw?.l ?? 12.8,
      width: lw?.w ?? 7.0,
      height: 15.0,
      compactLabel: 'Toggle',
      polarized: false,
    };
  }

  if (
    /(?:^|[^A-Z0-9])(MSK[-_ ]?12[A-Z0-9-]*|PCM12[A-Z0-9-]*|SK[-_ ]?12[A-Z0-9-]*|SS[-_ ]?12[A-Z0-9-]*|SS12D00[A-Z0-9-]*|SLIDE[-_ ]?SW|SW[-_ ]?SLIDE|SW[-_ ]?SPDT|JS102011|EG1218)(?=$|[^A-Z0-9])/i.test(
      hay
    )
  ) {
    const isMicroSmd = /PCM12|MSK[-_ ]?12|JS102011/i.test(hay);
    const l = lw?.l ?? (isMicroSmd ? 7.0 : 8.5);
    const w = lw?.w ?? (isMicroSmd ? 2.7 : 4.1);
    const h = isMicroSmd ? 1.5 : 4.2;
    const oriented = alignRectWithPads(item, l, w, padMetrics);
    return {
      style: 'slide_switch',
      length: oriented.length,
      width: oriented.width,
      height: h,
      frontEdge: resolveConnectorFrontEdge(item, padMetrics),
      compactLabel: isMicroSmd ? 'Slide SMD' : 'Slide SW',
      polarized: false,
    };
  }

  if (
    /(?:^|[^A-Z0-9])(CR2032|CR2025|CR2016|CR1632|CR1220|CR1216|BH[-_ ]?(?:2032|1220)|BAT[-_ ]?HOLDER|COIN[-_ ]?CELL|BATTERY[-_ ]?HOLDER)(?=$|[^A-Z0-9])/i.test(
      hay
    ) ||
    (/^(BT|BAT)\d+/.test(des) && !/CONN|JST|XT|HDR/i.test(fp))
  ) {
    const is1220 = /1220|1216/.test(hay);
    const is1632 = /1632/.test(hay);
    const dia = is1220 ? 12.0 : is1632 ? 16.0 : 20.0;
    const l = is1220 ? 15.5 : is1632 ? 20.0 : 24.5;
    const w = is1220 ? 12.6 : is1632 ? 14.0 : 16.5;
    const h = is1220 ? 3.2 : 4.6;
    const oriented = alignRectWithPads(item, l, w, padMetrics);
    return {
      style: 'coin_cell',
      length: oriented.length,
      width: oriented.width,
      height: h,
      diameter: dia,
      compactLabel: is1220 ? 'CR1220' : is1632 ? 'CR1632' : 'CR2032',
      polarized: true,
    };
  }

  // Tactile Push Buttons (guard against SWD headers, relays, and semiconductors)
  const isTactSwitch =
    /(?:^|[^A-Z0-9])(SW[-_ ]?(?:PUSH|TACT|SPST|SMD|TH|SMT|4P|2P)|KEY[-_ ]?(?:SMD|TH|SMT)|TS[-_ ]?1\d{3}[A-Z0-9-]*|K2[-_ ]?1\d{3}[A-Z0-9-]*|PTS810|PTS645|PTS526|B3U[-_ ]?1000|B3F|TL3305|SKRP|TACT(?:ILE)?)(?=$|[^A-Z0-9])/i.test(
      hay
    ) ||
    (/^(?:SW|KEY|BTN|PB|K)\d+$|^(?:RST|RESET|BOOT)\d*$/i.test(des) &&
      item.pins <= 6 &&
      !/SWD|HDR|CONN|JST|DIP|SLIDE|TOGGLE|ENC|EC11|EC12|RELAY|RLY|SOT|QFN|SOIC/i.test(fp + ' ' + val));

  if (isTactSwitch) {
    // Rotary encoder fallback if a SW* has huge ~11-13mm pad span and >= 5 holes (like SW4 EC11!)
    if (
      padMetrics &&
      padMetrics.holeCount >= 5 &&
      Math.max(padMetrics.padSpanX, padMetrics.padSpanY) >= 10.0 &&
      Math.min(padMetrics.padSpanX, padMetrics.padSpanY) >= 9.0
    ) {
      return {
        style: 'rotary_ec11',
        length: 11.7,
        width: 12.0,
        height: 16.5,
        compactLabel: 'EC11',
        polarized: false,
      };
    }

    const isSide = /SIDE|RIGHT[-_ ]?ANGLE|_RA\b|[_-]RA[_-]|HORIZONTAL|EVQP7|B3U-3000|TS-1003/i.test(hay);
    let l = lw?.l ?? 4.2;
    let w = lw?.w ?? 4.2;
    let h = expH ?? 2.2;

    if (/TS[-_ ]?1088|3\s*[xX]\s*4|4(?:\.0)?\s*[xX]\s*3(?:\.0)?/.test(hay)) {
      l = 4.0; w = 3.0; h = expH ?? 2.0;
    } else if (/PTS810/.test(hay)) {
      l = 4.2; w = 3.2; h = expH ?? 2.5;
    } else if (/3\s*[xX]\s*6|6(?:\.0)?\s*[xX]\s*3(?:\.[05])?/.test(hay)) {
      l = 6.0; w = 3.5; h = expH ?? 2.5;
    } else if (/TS[-_ ]?1187|5\.[12]\s*[xX]\s*5\.[12]/.test(hay)) {
      l = 5.1; w = 5.1; h = expH ?? 1.8;
    } else if (/6(?:\.0)?\s*[xX]\s*6(?:\.0)?|TS[-_ ]?1102|K2[-_ ]?1102/.test(hay)) {
      l = 6.0; w = 6.0; h = expH ?? 4.3;
    } else if (!lw && padMetrics && padMetrics.confidence >= 0.5 && padMetrics.padSpanX > 1.5 && padMetrics.padSpanY > 1.5) {
      l = Math.min(7.5, Math.max(2.6, padMetrics.padSpanX * 0.85));
      w = Math.min(7.5, Math.max(2.6, padMetrics.padSpanY * 0.85));
      h = l >= 5.5 ? 4.0 : 2.1;
    }

    const oriented = alignRectWithPads(item, l, w, padMetrics);
    return {
      style: isSide ? 'tact_side' : 'tact_switch',
      length: oriented.length,
      width: oriented.width,
      height: Math.min(9.5, Math.max(1.4, h)),
      frontEdge: resolveConnectorFrontEdge(item, padMetrics),
      compactLabel: `SW ${formatDim(oriented.length)}x${formatDim(oriented.width)}`,
      polarized: false,
    };
  }

  // =========================================================================
  // 4. CONNECTORS (MUST RUN BEFORE DIODES SO RF SMA NEVER COLLIDES WITH DIODE SMA!)
  // =========================================================================
  // 4a. USB
  if (/(?:TYPE[-_ ]?C|USB[-_ ]?C|USBC).*(?:VERT|TOP[-_ ]?ENTRY|UPRIGHT)|(?:VERT|UPRIGHT).*TYPE[-_ ]?C/i.test(hay)) {
    return {
      style: 'usb_c_v',
      length: 8.94,
      width: 3.3,
      height: 9.3,
      compactLabel: 'USB-C V',
      polarized: false,
    };
  }
  if (/(?:TYPE[-_ ]?C|KH[-_ ]?TYPE[-_ ]?C|USB[-_ ]?C|USB_C_RECEPTACLE|\bUSBC\b|GCT[-_ ]?USB4\d+)/i.test(hay)) {
    const frontEdge = resolveConnectorFrontEdge(item, padMetrics);
    const sideways = frontEdge === 'left' || frontEdge === 'right';
    return {
      style: 'usb_c',
      length: sideways ? 7.35 : 8.94,
      width: sideways ? 8.94 : 7.35,
      height: 3.22,
      frontEdge,
      edgeShift: computeUsbEdgeShift(7.35, 0.85, padMetrics),
      compactLabel: 'USB-C',
      polarized: false,
    };
  }
  if (/(?:MICRO[-_ ]?USB|USB[-_ ]?MICRO|UX60|ZX62)/i.test(hay)) {
    const frontEdge = resolveConnectorFrontEdge(item, padMetrics);
    const sideways = frontEdge === 'left' || frontEdge === 'right';
    return {
      style: 'usb_micro',
      length: sideways ? 5.0 : 7.5,
      width: sideways ? 7.5 : 5.0,
      height: 2.6,
      frontEdge,
      edgeShift: computeUsbEdgeShift(5.0, 0.7, padMetrics),
      compactLabel: 'Micro-USB',
      polarized: false,
    };
  }
  if (/(?:MINI[-_ ]?USB|USB[-_ ]?MINI)/i.test(hay)) {
    const frontEdge = resolveConnectorFrontEdge(item, padMetrics);
    const sideways = frontEdge === 'left' || frontEdge === 'right';
    return {
      style: 'usb_mini',
      length: sideways ? 9.2 : 7.7,
      width: sideways ? 7.7 : 9.2,
      height: 3.9,
      frontEdge,
      edgeShift: computeUsbEdgeShift(9.2, 0.8, padMetrics),
      compactLabel: 'Mini-USB',
      polarized: false,
    };
  }
  if (/(?:USB[-_ ]?A(?:[-_ ]?(?:F|M|SMD|TH|RECEPTACLE|VERT|HORIZ))?|USB_A(?:_|$))/i.test(hay)) {
    const frontEdge = resolveConnectorFrontEdge(item, padMetrics);
    const sideways = frontEdge === 'left' || frontEdge === 'right';
    return {
      style: 'usb_a',
      length: sideways ? 14.2 : 13.1,
      width: sideways ? 13.1 : 14.2,
      height: 5.7,
      frontEdge,
      variant: /USB3|3\.0|BLUE/i.test(hay) ? 'blue' : /BLK|BLACK/i.test(hay) ? 'black' : 'white',
      compactLabel: 'USB-A',
      polarized: false,
    };
  }

  // 4b. High-Current RC & Power Connectors (XT90, XT60, XT30, MR30, MT60, EC3, EC5, Powerpole)
  const xtMatch = hay.match(/(?:^|[^A-Z0-9])XT[-_ ]?(30|60|90)(?:(PW)|[UHSFMPB-]*)/i);
  if (xtMatch) {
    const series = xtMatch[1]; // '30' | '60' | '90'
    const isHoriz = Boolean(xtMatch[2]) || /(?:PW|HORIZ|ANGLED|RIGHT[-_ ]?ANGLE|_RA\b)/i.test(hay);
    const frontEdge = resolveConnectorFrontEdge(item, padMetrics);
    const sideways = frontEdge === 'left' || frontEdge === 'right';
    if (isHoriz) {
      const wSpan = series === '90' ? 21.0 : series === '60' ? 15.8 : 10.2;
      const depth = series === '90' ? 22.0 : series === '60' ? 16.2 : 11.5;
      const h = series === '90' ? 10.8 : series === '60' ? 8.3 : 5.5;
      return {
        style: 'xt_h',
        length: sideways ? depth : wSpan,
        width: sideways ? wSpan : depth,
        height: h,
        variant: `XT${series}`,
        frontEdge,
        compactLabel: `XT${series}PW`,
        polarized: true,
      };
    }
    const l = series === '90' ? 21.0 : series === '60' ? 15.8 : 10.2;
    const w = series === '90' ? 10.5 : series === '60' ? 8.1 : 5.2;
    const h = series === '90' ? 22.0 : series === '60' ? 16.5 : 11.5;
    const oriented = alignRectWithPads(item, l, w, padMetrics);
    return {
      style: 'xt_v',
      length: oriented.length,
      width: oriented.width,
      height: h,
      variant: `XT${series}`,
      compactLabel: `XT${series}`,
      polarized: true,
    };
  }

  if (/(?:^|[^A-Z0-9])MR[-_ ]?30(?=$|[^A-Z0-9])/i.test(hay)) {
    return { style: 'mr30', length: 11.9, width: 5.0, height: 14.4, compactLabel: 'MR30', polarized: true };
  }
  if (/(?:^|[^A-Z0-9])MT[-_ ]?60(?=$|[^A-Z0-9])/i.test(hay)) {
    return { style: 'mt60', length: 12.0, width: 12.5, height: 15.0, compactLabel: 'MT60', polarized: true };
  }
  if (/(?:^|[^A-Z0-9])EC[-_ ]?([35])(?=$|[^A-Z0-9])/i.test(hay)) {
    const is5 = /EC[-_ ]?5/i.test(hay);
    return {
      style: 'ec_conn',
      length: is5 ? 17.5 : 13.0,
      width: is5 ? 9.0 : 6.5,
      height: is5 ? 14.5 : 11.5,
      variant: is5 ? 'EC5' : 'EC3',
      compactLabel: is5 ? 'EC5' : 'EC3',
      polarized: true,
    };
  }
  if (/(?:POWER[-_ ]?POLE|\bPP(?:15|30|45)\b|ANDERSON)/i.test(hay)) {
    const poles = Math.max(1, Math.min(4, item.pins));
    return {
      style: 'powerpole',
      length: poles * 7.9,
      width: 24.6,
      height: 7.9,
      cols: poles,
      frontEdge: resolveConnectorFrontEdge(item, padMetrics),
      compactLabel: `PP-${poles}`,
      polarized: true,
    };
  }
  if (/(?:BANANA|4MM[-_ ]?(?:JACK|PAD|SOCKET)|POWER[-_ ]?PAD)/i.test(hay)) {
    const isJack = /JACK|SOCKET/i.test(hay);
    return {
      style: 'banana_pad',
      length: isJack ? 10.0 : 7.0,
      width: isJack ? 10.0 : 7.0,
      height: isJack ? 12.0 : 0.8,
      variant: isJack ? 'jack' : 'pad',
      compactLabel: 'Banana',
      polarized: false,
    };
  }

  // 4c. DC Barrel Jack & Screw Terminal Blocks
  if (/(?:DC[-_ ]?0(?:02|05|44|99)|PJ[-_ ]?002A?|BARREL[-_ ]?JACK|DC[-_ ]?JACK|DC[-_ ]?POWER)/i.test(hay)) {
    const frontEdge = resolveConnectorFrontEdge(item, padMetrics);
    const sideways = frontEdge === 'left' || frontEdge === 'right';
    return {
      style: 'dc_jack',
      length: sideways ? 14.4 : 9.0,
      width: sideways ? 9.0 : 14.4,
      height: 11.0,
      frontEdge,
      compactLabel: 'DC-Jack',
      polarized: false,
    };
  }

  if (
    /(?:KF(?:301|128|350|2EDGK|1000|141|142)|HT(?:3\.96|5\.08|3\.81)|EDGK|TERMINAL[-_ ]?BLOCK|PHOENIX|MKDS|DG301|WJ301|SCREW[-_ ]?TERM)/i.test(
      hay
    )
  ) {
    const pitch = /KF350|3\.5/.test(hay)
      ? 3.5
      : /3\.81/.test(hay)
        ? 3.81
        : /3\.96/.test(hay)
          ? 3.96
          : /5\.08|KF128|PHOENIX|MKDS/.test(hay)
            ? 5.08
            : parsePitch(hay, 5.0);
    const { cols } = parseRowsCols(fp, Math.max(2, item.pins));
    const n = Math.max(2, Math.min(16, cols));
    const l = n * pitch + 0.6;
    const w = pitch <= 3.5 ? 7.0 : 8.2;
    const h = pitch <= 3.5 ? 8.8 : 10.2;
    const oriented = alignRectWithPads(item, l, w, padMetrics);
    return {
      style: 'screw_terminal',
      length: oriented.length,
      width: oriented.width,
      height: h,
      cols: n,
      pitch,
      variant: /BLUE|\bBL\b/i.test(hay) ? 'blue' : 'green',
      frontEdge: resolveConnectorFrontEdge(item, padMetrics),
      compactLabel: `TB-${n}P`,
      polarized: false,
    };
  }

  // 4d. JST Shrouded Wire-to-Board (SH / GH / ZH / PH / XH)
  const jstSpecs: Array<{ re: RegExp; pitch: number; addL: number; w: number; h: number; label: string }> = [
    { re: /(?:JST[-_ ]?SH|\bSH1\.0\b|[BS]M\d{2}B[-_ ]?SRSS)/i, pitch: 1.0, addL: 3.0, w: 4.3, h: 2.9, label: 'JST-SH' },
    { re: /(?:JST[-_ ]?GH|\bGH1\.25\b|\bMX1\.25\b|PICOBLADE|[BS]M\d{2}B[-_ ]?GHS)/i, pitch: 1.25, addL: 3.5, w: 4.5, h: 4.2, label: 'JST-GH' },
    { re: /(?:JST[-_ ]?ZH|\bZH1\.5\b|[BS]\d+B[-_ ]?ZR)/i, pitch: 1.5, addL: 3.0, w: 4.5, h: 4.6, label: 'JST-ZH' },
    { re: /(?:JST[-_ ]?PH|\bPH2\.0\b|\bHY2\.0\b|[BS]\d+B[-_ ]?PH)/i, pitch: 2.0, addL: 4.0, w: 4.5, h: 6.0, label: 'JST-PH' },
    { re: /(?:JST[-_ ]?XH|\bXH2\.54?\b|[BS]\d+B[-_ ]?XH)/i, pitch: 2.5, addL: 4.9, w: 5.75, h: 7.0, label: 'JST-XH' },
  ];
  for (const js of jstSpecs) {
    if (js.re.test(hay)) {
      const { cols } = parseRowsCols(fp, Math.max(2, item.pins));
      // Subtract 2 mounting bosses if EasyEDA counted shield pads in Pins (e.g. 4P JST-SH with 2 MP = 6 pins)
      const n = Math.max(2, Math.min(20, cols));
      const isRa = /(?:SM\d+B|S\d+B[-_]|HORIZ|ANGLED|SIDE[-_ ]?ENTRY|RA\b)/i.test(hay);
      const l = (n - 1) * js.pitch + js.addL;
      const w = isRa ? js.h : js.w;
      const h = isRa ? js.w : js.h;
      let oriented = alignRectWithPads(item, l, w, padMetrics);
      let offsetX = 0;
      let offsetY = 0;
      if (padMetrics && padMetrics.pthCount >= 2) {
        // Align pin row directly along actual drilled PTH holes and center pins dead-center on them
        if (Math.abs(padMetrics.pthSpanX - padMetrics.pthSpanY) > 0.5) {
          const pthAlongX = padMetrics.pthSpanX >= padMetrics.pthSpanY;
          oriented = pthAlongX
            ? { length: Math.max(l, w), width: Math.min(l, w) }
            : { length: Math.min(l, w), width: Math.max(l, w) };
        }
        const maxShift = padMetrics.pthCount === n ? 5.5 : 2.0;
        const rawOffY = item.side === 'B' ? -padMetrics.pthCenterY : padMetrics.pthCenterY;
        offsetX = Math.max(-maxShift, Math.min(maxShift, padMetrics.pthCenterX));
        offsetY = Math.max(-maxShift, Math.min(maxShift, rawOffY));
      }
      return {
        style: isRa ? 'jst_ra' : 'jst_v',
        length: oriented.length,
        width: oriented.width,
        height: h,
        cols: n,
        pitch: js.pitch,
        offsetX,
        offsetY,
        frontEdge: resolveConnectorFrontEdge(item, padMetrics),
        compactLabel: `${js.label}-${n}P`,
        polarized: true,
      };
    }
  }

  // 4e. RF Coax (U.FL / IPEX, SMA Edge, SMA Vertical — NEVER capture D* SMA/DO-214AC diodes!)
  const isDiodePart =
    /^D\d+/i.test(des) ||
    /(?:DIODE|SCHOTTKY|TVS|ZENER|RECTIFIER|SS\d{2}|SMAJ|SMBJ|US1M|B5819|1N58|M7\b|S1M\b)/i.test(val);
  if (/(?:U\.?FL|\bIPEX\b|\bIPX\b|MHF\d?|W\.?FL)/i.test(hay)) {
    return { style: 'ufl', length: 3.0, width: 3.0, height: 1.25, compactLabel: 'U.FL', polarized: false };
  }
  if (
    !isDiodePart &&
    /SMA[-_ ]?(?:EDGE|END[-_ ]?LAUNCH|PCB[-_ ]?EDGE|SIDE|RA|KE|KH|J[-_ ]?P[-_ ]?H)/i.test(hay)
  ) {
    const frontEdge = resolveConnectorFrontEdge(item, padMetrics);
    const sideways = frontEdge === 'left' || frontEdge === 'right';
    return {
      style: 'sma_edge',
      length: sideways ? 14.0 : 6.35,
      width: sideways ? 6.35 : 14.0,
      height: 6.35,
      frontEdge,
      compactLabel: 'SMA Edge',
      polarized: false,
    };
  }
  if (
    !isDiodePart &&
    (/(?:CONN[-_ ]?(?:TH|SMD)[-_ ]?SMA|SMA[-_ ]?[JK](?:[-_ ]|$)|SMA[-_ ]?(?:VERT|TH|STR|COAX|RF|ANT|JACK|PLUG)|COAX.*SMA|RF[-_ ]?SMA)/i.test(
      hay
    ) ||
      (/^(?:J|CN|P|RF|ANT)\d+/i.test(des) && /(?:^|[^A-Z0-9])SMA(?=$|[^A-Z0-9])/i.test(fp)))
  ) {
    return { style: 'sma_v', length: 6.35, width: 6.35, height: 9.5, compactLabel: 'SMA', polarized: false };
  }

  // 4f. FPC / MicroSD / Audio / RJ45
  if (/(?:^|[^A-Z0-9])(FPC|FFC|ZIF|FH34|AFC07)(?=$|[^A-Z0-9])/i.test(hay)) {
    const pitch = /1\.0/.test(hay) ? 1.0 : parsePitch(hay, 0.5);
    const { cols } = parseRowsCols(fp, Math.max(4, item.pins));
    const n = Math.max(4, Math.min(60, cols));
    const l = lw?.l ?? (n - 1) * pitch + (pitch >= 1.0 ? 5.2 : 3.6);
    const w = lw?.w ?? (pitch >= 1.0 ? 5.8 : 3.8);
    const h = pitch >= 1.0 ? 2.4 : 1.8;
    const oriented = alignRectWithPads(item, l, w, padMetrics);
    return {
      style: 'fpc',
      length: oriented.length,
      width: oriented.width,
      height: h,
      cols: n,
      pitch,
      compactLabel: `FPC-${n}P`,
      polarized: true,
    };
  }
  if (/(?:MICRO[-_ ]?SD|TF[-_ ]?(?:CARD|SMD|01A|PUSH)|TRANSFLASH|SD[-_ ]?CARD)/i.test(hay)) {
    const frontEdge = resolveConnectorFrontEdge(item, padMetrics);
    const sideways = frontEdge === 'left' || frontEdge === 'right';
    return {
      style: 'micro_sd',
      length: sideways ? 15.0 : 14.5,
      width: sideways ? 14.5 : 15.0,
      height: 1.9,
      frontEdge,
      compactLabel: 'MicroSD',
      polarized: false,
    };
  }
  if (/(?:PJ[-_ ]?320|SJ1[-_ ]?3525|AUDIO[-_ ]?JACK|3\.5[-_ ]?MM[-_ ]?(?:JACK|AUDIO)|PHONE[-_ ]?JACK)/i.test(hay)) {
    const frontEdge = resolveConnectorFrontEdge(item, padMetrics);
    const sideways = frontEdge === 'left' || frontEdge === 'right';
    return {
      style: 'audio_35',
      length: sideways ? 12.5 : 6.0,
      width: sideways ? 6.0 : 12.5,
      height: 5.0,
      frontEdge,
      compactLabel: 'Audio 3.5',
      polarized: false,
    };
  }
  if (/(?:RJ[-_ ]?45|HR911105|8P8C|ETHERNET|MAGJACK)/i.test(hay)) {
    const frontEdge = resolveConnectorFrontEdge(item, padMetrics);
    const sideways = frontEdge === 'left' || frontEdge === 'right';
    return {
      style: 'rj45',
      length: sideways ? 21.3 : 16.0,
      width: sideways ? 16.0 : 21.3,
      height: 13.5,
      frontEdge,
      compactLabel: 'RJ45',
      polarized: false,
    };
  }

  // 4g. Pin Headers & Pin Sockets
  const isSocket = /(?:PIN[-_ ]?SOCKET|HDR[-_ ]?F|FEMALE[-_ ]?HDR|SOCKET[-_ ]?(?:HDR|STRIP)|RECEPTACLE[-_ ]?HDR)/i.test(hay);
  const isHeader =
    !isSocket &&
    /(?:PIN[-_ ]?HEADER|HDR[-_ ]?M|HDR[-_ ]?TH|HDR[-_ ]?SMD|\bHDR\d+X\d+\b|\bHEADER\s*\d+\b|MALE[-_ ]?HDR|SWD[-_ ]?HDR)/i.test(
      hay
    );
  if (isSocket || isHeader) {
    const pitch = parsePitch(hay, 2.54);
    const { rows, cols } = parseRowsCols(fp, Math.max(1, item.pins));
    const isRa = /(?:HORIZ|ANGLED|RIGHT[-_ ]?ANGLE|90DEG|_RA\b)/i.test(hay);
    const l = Math.max(pitch, cols * pitch);
    const w = Math.max(pitch, rows * pitch);
    const h =
      pitch <= 1.3
        ? isSocket
          ? 3.5
          : 4.0
        : pitch <= 2.1
          ? isSocket
            ? 4.5
            : 5.5
          : 8.5;
    const oriented = alignRectWithPads(item, l, w, padMetrics);
    return {
      style: isSocket
        ? isRa
          ? 'pin_socket_ra'
          : 'pin_socket_v'
        : isRa
          ? 'pin_header_ra'
          : 'pin_header_v',
      length: oriented.length,
      width: oriented.width,
      height: isRa ? Math.max(2.6, rows * pitch + 0.6) : h,
      rows,
      cols,
      pitch,
      compactLabel: `${isSocket ? 'Socket' : 'HDR'} ${rows}x${cols}`,
      polarized: false,
    };
  }

  // 4h. Board-to-Board (SGDBM / DF40 / BTB)
  if (/(?:SGDBM|DF40|BTB|B2B|BOARD[-_ ]?TO[-_ ]?BOARD)/i.test(hay)) {
    const pitch = parsePitch(hay, 0.5);
    const pairs = Math.max(3, Math.ceil(item.pins / 2));
    const l = lw?.l ?? Math.max(3.0, (pairs - 1) * pitch + 2.2);
    const w = lw?.w ?? 3.6;
    const mpnH = parseExplicitHeight(val) ?? expH ?? 1.2;
    const oriented = alignRectWithPads(item, l, w, padMetrics);
    return {
      style: 'b2b',
      length: oriented.length,
      width: oriented.width,
      height: Math.min(3.0, Math.max(0.75, mpnH)),
      cols: pairs,
      pitch,
      compactLabel: `B2B-${item.pins}P`,
      polarized: true,
    };
  }

  // =========================================================================
  // 5. BUZZERS
  // =========================================================================
  if (
    /(?:^|[^A-Z0-9])(?:BUZZER|BEEPER|PIEZO|SPEAKER|SPK)\d*(?=$|[^A-Z0-9])/i.test(hay) ||
    /^(?:BZ|LS|SPK|BUZZER|BEEPER|BELL|PIEZO)\d*$/i.test(des)
  ) {
    const smdSz = hay.match(/(?:^|[^0-9])(5050|7575|8585)(?=$|[^0-9])/);
    if (smdSz || (/SMD/i.test(fp) && !(padMetrics && padMetrics.holeCount >= 2))) {
      const code = smdSz?.[1] ?? '7575';
      const side = code === '5050' ? 5.0 : code === '8585' ? 8.5 : 7.5;
      const h = code === '5050' ? 2.0 : code === '8585' ? 4.0 : 3.0;
      return {
        style: 'buzzer_smd',
        length: side,
        width: side,
        height: expH ?? h,
        compactLabel: `Buzzer ${code}`,
        polarized: true,
      };
    }
    const diaMatch = hay.match(/(?:D|DIA|BD)(\d{1,2}(?:\.\d+)?)(?:MM)?(?=$|[^0-9])/i);
    const padSpan = padMetrics ? Math.max(padMetrics.padSpanX, padMetrics.padSpanY) : 0;
    const dia = diaMatch
      ? Math.min(18, Math.max(6, Number(diaMatch[1])))
      : padSpan >= 5.0
        ? Math.min(16, Math.max(9.0, Math.round(padSpan * 1.05 * 2) / 2))
        : 12.0;
    return {
      style: 'buzzer_tht',
      length: dia,
      width: dia,
      height: expH ?? (dia <= 9.5 ? 5.2 : 6.5),
      diameter: dia,
      compactLabel: `Buzzer ${formatDim(dia)}mm`,
      polarized: true,
    };
  }

  // =========================================================================
  // 6. CRYSTALS, OSCILLATORS & CERAMIC RESONATORS
  // =========================================================================
  if (/(?:^|[^A-Z0-9])(CSTCE|CSTCR|CERALOCK)(?=$|[^A-Z0-9])/i.test(hay)) {
    const isCr = /CSTCR/i.test(hay);
    const oriented = alignRectWithPads(item, isCr ? 4.5 : 3.2, isCr ? 2.0 : 1.3, padMetrics);
    return {
      style: 'resonator_3p',
      length: oriented.length,
      width: oriented.width,
      height: isCr ? 1.2 : 0.9,
      compactLabel: isCr ? 'CSTCR' : 'CSTCE',
      polarized: false,
    };
  }

  if (/HC[-_]?49/i.test(hay)) {
    const isSmd = /4H|SMD|SMX/i.test(hay);
    const oriented = alignRectWithPads(item, 11.4, 4.8, padMetrics);
    return {
      style: 'xtal_hc49',
      length: oriented.length,
      width: oriented.width,
      height: isSmd ? 4.2 : 3.7,
      variant: isSmd ? 'smd' : 'tht',
      compactLabel: 'HC-49S',
      polarized: false,
    };
  }

  const isXtal =
    /(?:^|[^A-Z0-9])(XTAL|CRYSTAL|OSC|SPXO|TCXO|VCXO|RESONATOR)(?=$|[^A-Z0-9])/i.test(fp) ||
    /^[XY]\d+/i.test(des);
  if (isXtal) {
    if (/(?:2\s*[xX]\s*6|3\s*[xX]\s*8|VT[-_]?200|CYL)/i.test(hay)) {
      const is38 = /3\s*[xX]\s*8/.test(hay);
      const oriented = alignRectWithPads(item, is38 ? 8.0 : 6.0, is38 ? 3.0 : 2.0, padMetrics);
      return {
        style: 'xtal_cyl',
        length: oriented.length,
        width: oriented.width,
        height: is38 ? 3.0 : 2.0,
        diameter: is38 ? 3.0 : 2.0,
        compactLabel: is38 ? 'Cyl 3x8' : 'Cyl 2x6',
        polarized: false,
      };
    }
    const szMatch = hay.match(/(?:^|[^0-9])(1612|2016|2520|3215|3225|5032|7050)(?=$|[^0-9])/);
    const [l0, w0, h0] = szMatch
      ? XTAL_SMD_TABLE[szMatch[1]]
      : lw
        ? [lw.l, lw.w, 0.95]
        : [3.2, 2.5, 1.0];
    const oriented = alignRectWithPads(item, l0, w0, padMetrics);
    return {
      style: 'xtal_smd',
      length: oriented.length,
      width: oriented.width,
      height: expH ?? h0,
      signalPins: item.pins <= 2 || szMatch?.[1] === '3215' ? 2 : 4,
      compactLabel: `${formatDim(l0)}x${formatDim(w0)}mm`,
      polarized: item.pins >= 4 && szMatch?.[1] !== '3215',
    };
  }

  // =========================================================================
  // 7. TRANSFORMERS, COMMON-MODE CHOKES & ALL INDUCTORS (BEFORE QFN & CHIP_CODES!)
  // =========================================================================
  if (
    (/(?:^|[^A-Z0-9])(TRANSF(?:ORMER)?|XFMR|EE\d{2}|EFD\d{2}|PQ\d{2}|RM\d{1,2})(?=$|[^A-Z0-9])/i.test(fp) ||
      /^T\d+/i.test(des)) &&
    !/^TP\d*/i.test(des) &&
    !/SOT|TSOT|TSSOP|TQFP|TO[-_]/i.test(fp)
  ) {
    const l = lw?.l ?? (padMetrics && padMetrics.padSpanX > 3 ? padMetrics.padSpanX : 12.0);
    const w = lw?.w ?? (padMetrics && padMetrics.padSpanY > 3 ? padMetrics.padSpanY : 10.0);
    return {
      style: 'transformer',
      length: l,
      width: w,
      height: expH ?? Math.min(18, Math.max(6.0, Math.min(l, w) * 0.68)),
      compactLabel: `XFMR ${formatDim(l)}x${formatDim(w)}`,
      polarized: true,
    };
  }

  // Common-Mode Chokes (4-pin)
  if (
    /(?:^|[^A-Z0-9])(CMC|COMMON[-_]?MODE|DLW\d+|ACM\d+|SRF\d+|WCM\d+|MCMV\d+)(?=$|[^A-Z0-9])/i.test(hay) ||
    /^FL\d+/i.test(des)
  ) {
    const cmcSizes: Record<string, [number, number, number]> = {
      '0805': [2.0, 1.2, 1.3],
      '2012': [2.0, 1.2, 1.3],
      '1206': [3.2, 1.6, 1.8],
      '3216': [3.2, 1.6, 1.8],
      '1812': [4.5, 3.2, 2.8],
      '4532': [4.5, 3.2, 2.8],
      '9070': [9.0, 7.0, 4.5],
    };
    const m = hay.match(/(?:^|[^0-9])(0805|2012|1206|3216|1812|4532|9070)(?=$|[^0-9])/);
    const [l0, w0, h0] = m ? cmcSizes[m[1]] : lw ? [lw.l, lw.w, Math.max(1.5, Math.min(lw.l, lw.w) * 0.65)] : [3.2, 1.6, 1.8];
    const oriented = alignRectWithPads(item, l0, w0, padMetrics);
    return {
      style: 'cmc_4p',
      length: oriented.length,
      width: oriented.width,
      height: expH ?? h0,
      compactLabel: `CMC ${formatDim(l0)}x${formatDim(w0)}`,
      polarized: false,
    };
  }

  // Specific Power Inductor Families (CDRH, NR/SWPA, CD open drum, IHLP, SRP, XAL/XEL, Toroid, Radial)
  const cdrhMatch = hay.match(/CDRH(2D18|3D16|4D28|5D28|6D28|74|104R|104|127)/i);
  if (cdrhMatch) {
    const [l, w, h] = CDRH_TABLE[cdrhMatch[1].toUpperCase()];
    return {
      style: 'ind_cdrh',
      length: l,
      width: w,
      height: expH ?? h,
      compactLabel: `CDRH${cdrhMatch[1]}`,
      polarized: false,
    };
  }

  const nrMatch = hay.match(
    /(?:SWPA|NRS|NRH|NRV|NR)[-_]?(2520|3010|3012|3015|4010|4012|4018|4030|5012|5020|5040|6020|6028|6040|6045|8030|8040|8050|8060|8065)(\d{2})?/i
  );
  if (nrMatch) {
    const code = nrMatch[1];
    const side = Number(code.slice(0, 2)) / 10;
    const hFromCode = Number(code.slice(2, 4)) / 10;
    const h = nrMatch[2] ? Number(nrMatch[2]) / 10 : hFromCode;
    const l = code === '2520' ? 2.5 : side;
    const w = code === '2520' ? 2.0 : side;
    return {
      style: 'ind_nr',
      length: l,
      width: w,
      height: expH ?? h,
      compactLabel: `NR${code}`,
      polarized: false,
    };
  }

  const cdMatch = hay.match(/(?:^|[^A-Z0-9])CD(32|43|54|75|105)(?=$|[^A-Z0-9])/i);
  if (cdMatch && (/(?:IND|CHOKE|^L\d+)/i.test(fp + ' ' + des) || /uH|mH|nH/i.test(val))) {
    const [l, w, h] = CD_DRUM_TABLE[cdMatch[1]];
    return {
      style: 'ind_drum_open',
      length: l,
      width: w,
      height: expH ?? h,
      compactLabel: `CD${cdMatch[1]}`,
      polarized: false,
    };
  }

  const ihlpMatch = hay.match(/IHLP[-_]?(2525|4040|5050|6767)([A-Z]{2})?/i);
  if (ihlpMatch) {
    const [l, w, defH] = IHLP_TABLE[ihlpMatch[1]];
    const hMap: Record<string, number> = { AH: 1.8, BD: 2.4, CZ: 3.0, CE: 3.5, DZ: 4.0, EZ: 5.0, FD: 6.5, GZ: 7.0 };
    const h = (ihlpMatch[2] ? hMap[ihlpMatch[2].toUpperCase()] : undefined) ?? expH ?? defH;
    const oriented = alignRectWithPads(item, l, w, padMetrics);
    return {
      style: 'ind_molded',
      length: oriented.length,
      width: oriented.width,
      height: h,
      compactLabel: `IHLP${ihlpMatch[1]}`,
      polarized: false,
    };
  }

  const srpMatch = hay.match(/SRP(5030|6030|6540|7030|1038|1245|1265|1770)/i);
  if (srpMatch) {
    const [l, w, h] = SRP_TABLE[srpMatch[1]];
    const oriented = alignRectWithPads(item, l, w, padMetrics);
    return {
      style: 'ind_molded',
      length: oriented.length,
      width: oriented.width,
      height: expH ?? h,
      compactLabel: `SRP${srpMatch[1]}`,
      polarized: false,
    };
  }

  const xalMatch = hay.match(/(?:XAL|XEL)(4020|4030|5030|6030|6060|7030|1010)/i);
  if (xalMatch) {
    const [l, w, h] = XAL_TABLE[xalMatch[1]];
    const oriented = alignRectWithPads(item, l, w, padMetrics);
    return {
      style: 'ind_molded',
      length: oriented.length,
      width: oriented.width,
      height: expH ?? h,
      compactLabel: `XAL${xalMatch[1]}`,
      polarized: false,
    };
  }

  if (/(?:TOROID|IND[-_]?TOR|L[-_]?TOR)/i.test(hay)) {
    const dM = hay.match(/(?:D|OD)(\d+(?:\.\d+)?)/i);
    const od = dM ? Math.min(30, Math.max(6, Number(dM[1]))) : 12.0;
    return {
      style: 'ind_toroid',
      length: od,
      width: od,
      height: expH ?? Math.min(14, Math.max(4.5, od * 0.48)),
      diameter: od,
      compactLabel: `Toroid ${formatDim(od)}mm`,
      polarized: false,
    };
  }

  if (/(?:IND[-_]?RAD|L[-_]?RADIAL|IND[-_]?TH)/i.test(hay)) {
    const dM = hay.match(/(?:BD|D)(\d+(?:\.\d+)?)/i);
    const d = dM ? Math.min(20, Math.max(4, Number(dM[1]))) : 8.0;
    return {
      style: 'ind_radial',
      length: d,
      width: d,
      height: expH ?? Math.min(15, Math.max(6.0, d * 1.15)),
      diameter: d,
      compactLabel: `IND Ø${formatDim(d)}`,
      polarized: false,
    };
  }

  // Ferrite Beads & Generic Inductors (including large power inductors without vendor series!)
  const isFerrite =
    /(?:^|[^A-Z0-9])(FERRITE|BEAD|BLM\d+|MPZ\d+)(?=$|[^A-Z0-9])/i.test(hay) ||
    /^FB\d*/i.test(des);
  const isGenericInd =
    isFerrite ||
    /(?:^|[^A-Z0-9])(IND(?:[-_]?SMD)?|CHOKE|WE[-_]?(?:LHMI|HCI|MAPI|PD|TPC)|L_WURTH|L_WUERTH|L_VISHAY|L_BOURNS|L_COILCRAFT|L_SUNLORD|L_TAIYO)(?=$|[^A-Z0-9])/i.test(
      fp
    ) ||
    /^(?:L|CH)\d+/i.test(des) ||
    (!/^(C|R|U|Q|D|J|SW|TP|X|Y)\d+/i.test(des) && /\d\s*[nuµμm]H(?=$|[^A-Za-z0-9])/i.test(item.value));

  if (isGenericInd) {
    // Check 4-digit molded power inductor metric code (0420, 0630, 1040, 1260, ...)
    const mCode = hay.match(/(?:^|[^0-9])(0420|0520|0530|0630|0650|0730|0840|1040|1050|1250|1260|1265|1365|1770)(?=$|[^0-9])/);
    if (mCode && !isFerrite) {
      const [l, w, h] = MOLDED_IND_CODES[mCode[1]];
      const oriented = alignRectWithPads(item, l, w, padMetrics);
      return {
        style: 'ind_molded',
        length: oriented.length,
        width: oriented.width,
        height: expH ?? h,
        compactLabel: `IND ${mCode[1]}`,
        polarized: false,
      };
    }

    // Small chip ferrite bead / chip inductor (0402, 0603, 0805, 1206, 1806)
    const beadTable: Record<string, [number, number, number]> = {
      '0402': [1.0, 0.5, 0.5],
      '0603': [1.6, 0.8, 0.8],
      '0805': [2.0, 1.25, 0.9],
      '1206': [3.2, 1.6, 1.15],
      '1806': [4.5, 1.6, 1.5],
    };
    for (const [code, [l, w, h]] of Object.entries(beadTable)) {
      if (new RegExp(`(^|[^0-9])${code}([^0-9]|$)`).test(fp)) {
        return {
          style: 'ind_chip_bead',
          length: l,
          width: w,
          height: h,
          variant: isFerrite ? 'bead' : 'chip',
          compactLabel: code,
          polarized: false,
        };
      }
    }

    // Explicit LxW or Gerber pad-span molded power inductor (NEVER capped at 2.2mm!)
    let l = lw?.l ?? 0;
    let w = lw?.w ?? 0;
    if (!l || !w) {
      if (padMetrics && padMetrics.confidence >= 0.4 && Math.max(padMetrics.padSpanX, padMetrics.padSpanY) >= 2.2) {
        l = padMetrics.padSpanX;
        w = Math.max(padMetrics.padSpanY, padMetrics.padSpanX * 0.72);
      } else {
        l = 4.0;
        w = 4.0;
      }
    }
    const oriented = alignRectWithPads(item, l, w, padMetrics);
    const h = estimatePowerInductorHeight(oriented.length, oriented.width, expH);
    return {
      style: 'ind_molded',
      length: oriented.length,
      width: oriented.width,
      height: h,
      compactLabel: `${formatDim(oriented.length)}x${formatDim(oriented.width)}mm`,
      polarized: false,
    };
  }

  // =========================================================================
  // 8. TRIMMERS & FUSES
  // =========================================================================
  if (/(3296[WXYPZ]?|3362[PWSX]?|3386[PFXWT]?|3224[WGJX]?|TC33[X]?|POT[-_]?TRIM|RES[-_]?ADJ|TRIMMER)/i.test(hay)) {
    if (/TC33|SMD[-_]?3[xX]3/i.test(hay)) {
      return { style: 'trimmer_smd', length: 3.8, width: 3.6, height: 1.2, variant: 'tc33', compactLabel: 'TC33', polarized: false };
    }
    if (/3224/i.test(hay)) {
      return { style: 'trimmer_smd', length: 4.8, width: 3.5, height: 5.3, variant: '3224', compactLabel: '3224W', polarized: false };
    }
    if (/3362/i.test(hay)) {
      return { style: 'trimmer_tht', length: 6.6, width: 7.0, height: 4.8, variant: '3362', compactLabel: '3362P', polarized: false };
    }
    if (/3386/i.test(hay)) {
      return { style: 'trimmer_tht', length: 9.53, width: 9.53, height: 4.83, variant: '3386', compactLabel: '3386P', polarized: false };
    }
    return { style: 'trimmer_tht', length: 9.53, width: 4.83, height: 10.1, variant: '3296', compactLabel: '3296W', polarized: false };
  }

  if (/(?:^|[^A-Z0-9])(FUSE|PPTC|POLYFUSE|NANO2)(?=$|[^A-Z0-9])/i.test(fp) || /^F\d+/i.test(des)) {
    if (/2410|6125|NANO2|0451|0452/i.test(hay)) {
      return { style: 'fuse_ceramic', length: 6.1, width: 2.69, height: 2.69, compactLabel: '2410 Fuse', polarized: false };
    }
    const fuseSizes: Record<string, [number, number, number]> = {
      '0603': [1.6, 0.8, 0.7],
      '0805': [2.0, 1.25, 0.85],
      '1206': [3.2, 1.6, 1.0],
      '1812': [4.5, 3.2, 1.2],
      '2920': [7.3, 5.1, 2.0],
    };
    for (const [code, [l, w, h]] of Object.entries(fuseSizes)) {
      if (new RegExp(`(^|[^0-9])${code}([^0-9]|$)`).test(hay)) {
        return { style: 'fuse_pptc', length: l, width: w, height: h, compactLabel: `${code} Fuse`, polarized: false };
      }
    }
    return { style: 'fuse_pptc', length: 3.2, width: 1.6, height: 1.0, compactLabel: 'Fuse', polarized: false };
  }

  // =========================================================================
  // 9. RF / WIRELESS MCU MODULES
  // =========================================================================
  if (
    /(?:^|[^A-Z0-9])(ESP32[-_ ]?(?:S2|S3|C2|C3|C6|H2)?[-_ ]?(?:WROOM|WROVER|MINI)(?:[-_ ]?\d+[A-Z0-9]*)?|ESP[-_ ]?12[EF]?|RA[-_ ]?0[12]|MDBT(?:42|50)Q|NRF52\d*[-_ ]?MOD)(?=$|[^A-Z0-9])/i.test(
      hay
    )
  ) {
    let mW = 18.0; let mL = 25.5; let h = 3.1; let label = 'ESP32-WROOM';
    const isExtAnt = /[-_ ]?(?:1U|2U|UE|U)\b/i.test(hay);
    if (/MINI/i.test(hay)) {
      const padWide = padMetrics ? Math.min(padMetrics.padSpanX, padMetrics.padSpanY) : 0;
      const isS2S3 = /S[23][-_ ]?MINI/i.test(hay) || (!/C[236]|H2|8684/i.test(hay) && padWide >= 14.2);
      if (isS2S3) {
        mW = 15.4;
        mL = isExtAnt ? 15.4 : 20.5;
        h = 2.4;
        label = /S2/i.test(hay) ? 'ESP32-S2-MINI' : 'ESP32-S3-MINI';
      } else {
        mW = 13.2;
        mL = isExtAnt ? 13.2 : 16.6;
        h = 2.4;
        label = 'ESP32-MINI';
      }
    } else if (/WROVER/i.test(hay)) {
      mW = 18.0; mL = 31.4; h = 3.3; label = 'ESP32-WROVER';
    } else if (/WROOM/i.test(hay)) {
      mW = 18.0; mL = isExtAnt ? 19.2 : 25.5; h = 3.1; label = 'ESP32-WROOM';
    } else if (/ESP[-_ ]?12/i.test(hay)) {
      mW = 16.0; mL = 24.0; h = 3.0; label = 'ESP-12F';
    } else if (/RA[-_ ]?0[12]/i.test(hay)) {
      mW = 16.0; mL = 17.0; h = 3.2; label = 'Ra-02';
    } else if (/MDBT/i.test(hay)) {
      mW = 10.5; mL = 15.8; h = 2.1; label = 'nRF52 Mod';
    }

    const antennaEdge: BoardEdge =
      flipEdgeForBottom(padMetrics?.padlessEdge ?? null, item.side) ??
      (padMetrics && padMetrics.localBoardEdge && padMetrics.nearestBoardEdgeDist <= 16
        ? flipEdgeForBottom(padMetrics.localBoardEdge, item.side) ?? 'top'
        : 'top');
    const sideways = antennaEdge === 'left' || antennaEdge === 'right';
    const edgeShift = computeRfAntennaShift(mL, antennaEdge, item.side, padMetrics);

    return {
      style: 'rf_module',
      length: sideways ? mL : mW,
      width: sideways ? mW : mL,
      height: h,
      antennaEdge,
      edgeShift,
      variant: /RA[-_ ]?0[12]/i.test(hay) ? 'ra02' : isExtAnt ? 'ext_ant' : 'pcb_ant',
      compactLabel: label,
      polarized: true,
    };
  }

  // =========================================================================
  // 10. DISCRETE SEMICONDUCTORS (SOT, POWER MOSFET, TO, DIODES, BRIDGES, LEDs)
  // =========================================================================
  // 10a. Power MOSFETs (PDFN5x6 / PowerPAK SO-8 / TDSON-8 / LFPAK56 / PDFN3x3)
  if (
    /(?:^|[^A-Z0-9])(?:P?DFN[-_ ]?(?:8[-_ ]?)?5[._]?0?\s*[xX_-]\s*6[._]?0?|DFN[-_ ]?8[-_ ]L(?:5|5\.0|5\.1|5\.2)[-_ ]W(?:6|6\.0|6\.1)|POWERPAK[-_ ]?SO[-_ ]?8|T?DSON[-_ ]?8|SUPERSO8|LFPAK56|SO[-_ ]?8[-_ ]?FL|PQFN[-_ ]?(?:8[-_ ]?)?5[xX]6|PG[-_ ]?TDSON[-_ ]?8)(?=$|[^A-Z0-9])/i.test(
      hay
    )
  ) {
    const { tabEdge } = resolveAsymmetricTabEdge(item, 'Y', padMetrics);
    const sideways = tabEdge === 'left' || tabEdge === 'right';
    return {
      style: 'pdfn_power',
      length: sideways ? 6.0 : 5.0,
      width: sideways ? 5.0 : 6.0,
      height: 1.0,
      tabEdge,
      hasEP: true,
      compactLabel: 'PDFN5x6',
      polarized: true,
    };
  }
  if (
    /(?:^|[^A-Z0-9])(?:P?DFN[-_ ]?(?:8[-_ ]?)?3[._]?[03]?\s*[xX_-]\s*3[._]?[03]?|DFN[-_ ]?8[-_ ]L(?:3\.0|3\.3)[-_ ]W(?:3\.0|3\.3)|POWERPAK[-_ ]?1212|TSDSON[-_ ]?8|LFPAK33|PQFN[-_ ]?(?:8[-_ ]?)?3[xX]3)(?=$|[^A-Z0-9])/i.test(
      hay
    )
  ) {
    const { tabEdge } = resolveAsymmetricTabEdge(item, 'Y', padMetrics);
    return {
      style: 'pdfn_power',
      length: 3.3,
      width: 3.3,
      height: 0.82,
      tabEdge,
      hasEP: true,
      compactLabel: 'PDFN3x3',
      polarized: true,
    };
  }

  // 10b. TO Power & THT Transistors (TO-252, TO-263, TO-247, TO-220, TO-92)
  if (/(?:^|[^A-Z0-9])(?:TO[-_ ]?252|D[-_ ]?PAK)(?:[-_ ]?[235]L?|AA|AB|AD)?(?=$|[^A-Z0-9])/i.test(hay)) {
    const is5 = /252[-_ ]?5|D[-_ ]?PAK[-_ ]?5/i.test(hay) || item.pins >= 5;
    const { tabEdge } = resolveAsymmetricTabEdge(item, 'Y', padMetrics);
    const sideways = tabEdge === 'left' || tabEdge === 'right';
    return {
      style: 'to252',
      length: sideways ? 6.1 : 6.6,
      width: sideways ? 6.6 : 6.1,
      height: 2.3,
      signalPins: is5 ? 5 : 3,
      tabEdge,
      compactLabel: is5 ? 'TO-252-5' : 'TO-252',
      polarized: false,
    };
  }
  if (/(?:^|[^A-Z0-9])(?:TO[-_ ]?263|D2[-_ ]?PAK|DDPAK)(?:[-_ ]?[2357]L?|AA|AB)?(?=$|[^A-Z0-9])/i.test(hay)) {
    const is7 = /263[-_ ]?7|D2PAK[-_ ]?7/i.test(hay) || item.pins >= 7;
    const is5 = !is7 && (/263[-_ ]?5|D2PAK[-_ ]?5/i.test(hay) || item.pins >= 5);
    const { tabEdge } = resolveAsymmetricTabEdge(item, 'Y', padMetrics);
    const sideways = tabEdge === 'left' || tabEdge === 'right';
    return {
      style: 'to263',
      length: sideways ? 9.2 : 10.1,
      width: sideways ? 10.1 : 9.2,
      height: 4.5,
      signalPins: is7 ? 7 : is5 ? 5 : 3,
      tabEdge,
      compactLabel: is7 ? 'TO-263-7' : is5 ? 'TO-263-5' : 'TO-263',
      polarized: false,
    };
  }
  if (/(?:^|[^A-Z0-9])(?:TO[-_ ]?247|SOT[-_ ]?429)(?=$|[^A-Z0-9])/i.test(hay)) {
    return { style: 'to247', length: 15.6, width: 5.0, height: 20.2, signalPins: Math.max(3, item.pins), compactLabel: 'TO-247', polarized: false };
  }
  if (/(?:^|[^A-Z0-9])TO[-_ ]?220(?:[-_ ]?[235]L?|AB|AC|F|FP)?(?:[-_ ]?(?:V|H|VERT|HORIZ|VERTICAL|HORIZONTAL))?(?=$|[^A-Z0-9])/i.test(hay)) {
    const isHoriz = /(?:HORIZ|HORIZONTAL|FLAT|_H\b|-H\b)/i.test(hay);
    const pins = /220[-_ ]?5/.test(hay) || item.pins >= 5 ? 5 : 3;
    return isHoriz
      ? { style: 'to220_h', length: 10.2, width: 15.6, height: 4.5, signalPins: pins, compactLabel: 'TO-220 H', polarized: false }
      : { style: 'to220_v', length: 10.2, width: 4.5, height: 15.6, signalPins: pins, compactLabel: 'TO-220', polarized: false };
  }
  if (/(?:^|[^A-Z0-9])(?:TO[-_ ]?92|TO[-_ ]?226)(?=$|[^A-Z0-9])/i.test(hay)) {
    return { style: 'to92', length: 4.6, width: 3.6, height: 6.2, compactLabel: 'TO-92', polarized: false };
  }

  // 10c. Small-Signal & Medium-Power SOT / SC Packages (longest/specific first!)
  const sotMatchers: Array<[SotVariant, RegExp]> = [
    ['sot223_5', /(?:^|[^A-Z0-9])(?:T?SOT[-_ ]?223[-_ ]?5L?|TO[-_ ]?261[-_ ]?5)(?=$|[^A-Z0-9])/i],
    ['sot223_3', /(?:^|[^A-Z0-9])(?:T?SOT[-_ ]?223(?:[-_ ]?[34]L?)?|TO[-_ ]?261(?:AA|[-_ ]?[34])?|SC[-_ ]?73)(?=$|[^A-Z0-9])/i],
    ['sot89_5', /(?:^|[^A-Z0-9])(?:SOT[-_ ]?89[-_ ]?5L?|TO[-_ ]?243[-_ ]?5)(?=$|[^A-Z0-9])/i],
    ['sot89_3', /(?:^|[^A-Z0-9])(?:SOT[-_ ]?89(?:[-_ ]?3L?)?|TO[-_ ]?243(?:AA)?|SC[-_ ]?62)(?=$|[^A-Z0-9])/i],
    ['sot23_6', /(?:^|[^A-Z0-9])(?:T?SOT[-_ ]?23[-_ ]?6L?|SOT[-_ ]?26|SC[-_ ]?74R?|SOT[-_ ]?457)(?=$|[^A-Z0-9])/i],
    ['sot23_5', /(?:^|[^A-Z0-9])(?:T?SOT[-_ ]?23[-_ ]?5L?|SOT[-_ ]?25|SOT[-_ ]?753|SC[-_ ]?74A)(?=$|[^A-Z0-9])/i],
    ['sot143', /(?:^|[^A-Z0-9])(?:SOT[-_ ]?143[BR]?|TO[-_ ]?253)(?=$|[^A-Z0-9])/i],
    ['sc59', /(?:^|[^A-Z0-9])(?:SC[-_ ]?59|SOT[-_ ]?346)(?=$|[^A-Z0-9])/i],
    ['sot23_3', /(?:^|[^A-Z0-9])(?:T?SOT[-_ ]?23(?:[-_ ]?3L?)?|TO[-_ ]?236(?:AB)?)(?=$|[^A-Z0-9])/i],
    ['sot363', /(?:^|[^A-Z0-9])(?:SOT[-_ ]?363|SC[-_ ]?70[-_ ]?6|SC[-_ ]?88(?![A-Z])|UMT6)(?=$|[^A-Z0-9])/i],
    ['sot353', /(?:^|[^A-Z0-9])(?:SOT[-_ ]?353|SC[-_ ]?70[-_ ]?5|SC[-_ ]?88A|UMT5)(?=$|[^A-Z0-9])/i],
    ['sot343', /(?:^|[^A-Z0-9])(?:SOT[-_ ]?343[NR]?|SC[-_ ]?82(?:AB)?)(?=$|[^A-Z0-9])/i],
    ['sot323', /(?:^|[^A-Z0-9])(?:SOT[-_ ]?323|SC[-_ ]?70(?:[-_ ]?3)?|UMT3)(?=$|[^A-Z0-9])/i],
    ['sot563', /(?:^|[^A-Z0-9])(?:SOT[-_ ]?563|SC[-_ ]?107C|ES6)(?=$|[^A-Z0-9])/i],
    ['sot523', /(?:^|[^A-Z0-9])(?:SOT[-_ ]?523|SOT[-_ ]?416|SC[-_ ]?75A?|EMT3)(?=$|[^A-Z0-9])/i],
    ['sot723', /(?:^|[^A-Z0-9])(?:SOT[-_ ]?723|VMT3)(?=$|[^A-Z0-9])/i],
  ];
  for (const [sv, re] of sotMatchers) {
    if (re.test(fp)) {
      const t = SOT_TABLE[sv];
      const axisFallback = resolve2SideLeadAxis(item, t.l, t.span, padMetrics);
      const { tabEdge, leadAxis } = resolveAsymmetricTabEdge(item, axisFallback, padMetrics);
      return {
        style: 'sot_pkg',
        sotVariant: sv,
        length: leadAxis === 'X' ? t.w : t.l,
        width: leadAxis === 'X' ? t.l : t.w,
        height: /TSOT/i.test(fp) ? Math.min(0.95, t.h) : t.h,
        leadSpan: t.span,
        leadAxis,
        tabEdge,
        compactLabel: t.label,
        polarized: sv !== 'sot23_3' && sv !== 'sot323' && sv !== 'sot523' && sv !== 'sot723' && sv !== 'sc59',
      };
    }
  }

  // 10d. Diodes & Bridge Rectifiers
  const sodTable: Array<[RegExp, number, number, number, number, string]> = [
    [/(?:^|[^A-Z0-9])SOD[-_ ]?123F[LW]?|SOD[-_ ]?123HE(?=$|[^A-Z0-9])/i, 2.8, 1.8, 1.0, 3.7, 'SOD-123FL'],
    [/(?:^|[^A-Z0-9])SOD[-_ ]?123(?=$|[^A-Z0-9])/i, 2.7, 1.6, 1.1, 3.7, 'SOD-123'],
    [/(?:^|[^A-Z0-9])(?:SOD[-_ ]?323F?|SC[-_ ]?76|SC[-_ ]?90)(?=$|[^A-Z0-9])/i, 1.7, 1.25, 0.9, 2.5, 'SOD-323'],
    [/(?:^|[^A-Z0-9])(?:SOD[-_ ]?523F?|SC[-_ ]?79)(?=$|[^A-Z0-9])/i, 1.2, 0.8, 0.6, 1.6, 'SOD-523'],
    [/(?:^|[^A-Z0-9])SOD[-_ ]?723(?=$|[^A-Z0-9])/i, 1.0, 0.6, 0.5, 1.4, 'SOD-723'],
    [/(?:^|[^A-Z0-9])SOD[-_ ]?923(?=$|[^A-Z0-9])/i, 0.8, 0.6, 0.4, 1.0, 'SOD-923'],
  ];
  for (const [re, l, w, h, span, label] of sodTable) {
    if (re.test(fp)) {
      const dOri = resolveDiodeOrientation(item, l, w, padMetrics);
      return {
        style: 'diode_sod',
        length: dOri.length,
        width: dOri.width,
        height: h,
        leadSpan: span,
        leadAxis: dOri.leadAxis,
        cathodeSign: dOri.cathodeSign,
        compactLabel: label,
        polarized: true,
      };
    }
  }

  if (/(?:^|[^A-Z0-9])(?:D[-_ ]?SMC|SMCF?|DO[-_ ]?214AB)(?=$|[^A-Z0-9])/i.test(fp)) {
    const dOri = resolveDiodeOrientation(item, 7.0, 5.9, padMetrics);
    return {
      style: 'diode_do214',
      length: dOri.length,
      width: dOri.width,
      height: 2.4,
      leadSpan: 8.0,
      leadAxis: dOri.leadAxis,
      cathodeSign: dOri.cathodeSign,
      variant: 'SMC',
      compactLabel: 'SMC',
      polarized: true,
    };
  }
  if (/(?:^|[^A-Z0-9])(?:D[-_ ]?SMB|SMBF?|DO[-_ ]?214AA)(?=$|[^A-Z0-9])/i.test(fp)) {
    const dOri = resolveDiodeOrientation(item, 4.6, 3.6, padMetrics);
    return {
      style: 'diode_do214',
      length: dOri.length,
      width: dOri.width,
      height: 2.3,
      leadSpan: 5.4,
      leadAxis: dOri.leadAxis,
      cathodeSign: dOri.cathodeSign,
      variant: 'SMB',
      compactLabel: 'SMB',
      polarized: true,
    };
  }
  if (/(?:^|[^A-Z0-9])(?:D[-_ ]?SMA|SMAF?|DO[-_ ]?214AC)(?=$|[^A-Z0-9])/i.test(fp) && !/(?:COAX|RF|CONN|JACK|EDGE)/i.test(hay)) {
    const dOri = resolveDiodeOrientation(item, 4.5, 2.6, padMetrics);
    return {
      style: 'diode_do214',
      length: dOri.length,
      width: dOri.width,
      height: 2.2,
      leadSpan: 5.0,
      leadAxis: dOri.leadAxis,
      cathodeSign: dOri.cathodeSign,
      variant: 'SMA',
      compactLabel: 'SMA',
      polarized: true,
    };
  }
  if (/(?:^|[^A-Z0-9])(?:MINI[-_ ]?MELF|LL[-_ ]?34|SOD[-_ ]?80C?|DO[-_ ]?213AC)(?=$|[^A-Z0-9])/i.test(fp)) {
    const dOri = resolveDiodeOrientation(item, 3.5, 1.5, padMetrics);
    return {
      style: 'diode_melf',
      length: dOri.length,
      width: dOri.width,
      height: 1.5,
      diameter: 1.5,
      leadAxis: dOri.leadAxis,
      cathodeSign: dOri.cathodeSign,
      compactLabel: 'MiniMELF',
      polarized: true,
    };
  }
  if (/(?:^|[^A-Z0-9])(?:MELF|LL[-_ ]?41|DO[-_ ]?213AB)(?=$|[^A-Z0-9])/i.test(fp)) {
    const dOri = resolveDiodeOrientation(item, 5.2, 2.5, padMetrics);
    return {
      style: 'diode_melf',
      length: dOri.length,
      width: dOri.width,
      height: 2.5,
      diameter: 2.5,
      leadAxis: dOri.leadAxis,
      cathodeSign: dOri.cathodeSign,
      compactLabel: 'MELF',
      polarized: true,
    };
  }
  const axialDiode: Array<[RegExp, number, number, number, string, string]> = [
    [/(?:^|[^A-Z0-9])(?:DO[-_ ]?35|DO[-_ ]?204AH)(?=$|[^A-Z0-9])/i, 3.6, 1.8, 7.62, 'glass', 'DO-35'],
    [/(?:^|[^A-Z0-9])(?:DO[-_ ]?41|DO[-_ ]?204AL)(?=$|[^A-Z0-9])/i, 4.8, 2.4, 10.16, 'epoxy', 'DO-41'],
    [/(?:^|[^A-Z0-9])(?:DO[-_ ]?15|DO[-_ ]?204AC)(?=$|[^A-Z0-9])/i, 6.8, 3.1, 10.16, 'epoxy', 'DO-15'],
    [/(?:^|[^A-Z0-9])DO[-_ ]?201(?:AD|AE)?(?=$|[^A-Z0-9])/i, 8.5, 5.1, 12.7, 'epoxy', 'DO-201AD'],
  ];
  for (const [re, l, d, p, variant, label] of axialDiode) {
    if (re.test(fp)) {
      const dOri = resolveDiodeOrientation(item, l, d, padMetrics);
      return {
        style: 'diode_axial',
        length: dOri.length,
        width: dOri.width,
        height: d + 0.15,
        diameter: d,
        pitch: p,
        leadAxis: dOri.leadAxis,
        cathodeSign: dOri.cathodeSign,
        variant,
        compactLabel: label,
        polarized: true,
      };
    }
  }

  // Bridge Rectifiers
  if (/(?:^|[^A-Z0-9])(?:ABS(?:[-_ ]?\d+)?|MBF|MB\d+[FS]|MBS|TO[-_ ]?269)(?=$|[^A-Z0-9])/i.test(fp)) {
    const isMbs = /MBS|MB\d+S/i.test(fp);
    const leadAxis = resolve2SideLeadAxis(item, 4.9, 6.4, padMetrics);
    return {
      style: 'bridge_smd',
      length: leadAxis === 'X' ? 4.3 : 4.9,
      width: leadAxis === 'X' ? 4.9 : 4.3,
      height: isMbs ? 2.5 : 1.4,
      leadSpan: 6.4,
      leadAxis,
      compactLabel: isMbs ? 'MBS' : /MBF|MB\d+F/i.test(fp) ? 'MBF' : 'ABS',
      polarized: true,
    };
  }
  if (/(?:^|[^A-Z0-9])(?:DB[-_ ]?10[1-7]|DBS|KBP\d*|GBU\d*)(?=$|[^A-Z0-9])/i.test(fp)) {
    const isKbp = /KBP|GBU/i.test(fp);
    return {
      style: 'bridge_tht',
      length: isKbp ? 14.2 : 8.3,
      width: isKbp ? 4.5 : 6.3,
      height: isKbp ? 11.7 : 3.2,
      variant: isKbp ? 'kbp' : 'db',
      compactLabel: isKbp ? 'KBP' : 'DB107',
      polarized: true,
    };
  }

  // 10e. LEDs
  const isLed = /LED|WS2812|SK6812|PLCC[-_ ]?[246]/i.test(fp + ' ' + val) || /^LED\d*/.test(des);
  if (isLed) {
    if (/(?:PLCC[-_ ]?[46]|5050|WS2812|SK6812)/i.test(hay)) {
      return { style: 'led_5050', length: 5.0, width: 5.0, height: 1.6, compactLabel: 'LED 5050', polarized: true };
    }
    if (/(?:PLCC[-_ ]?2|3528|2835)/i.test(hay)) {
      const is2835 = /2835/.test(hay);
      return { style: 'led_3528', length: 3.5, width: 2.8, height: is2835 ? 0.75 : 1.9, compactLabel: is2835 ? 'LED 2835' : 'LED 3528', polarized: true };
    }
    if (/(?:D?5(?:\.0)?MM|T1[-_ ]?3\/4|ROUND[-_ ]?5MM)/i.test(fp)) {
      return { style: 'led_tht', length: 5.0, width: 5.0, height: 8.6, diameter: 5.0, compactLabel: 'LED 5mm', polarized: true };
    }
    if (/(?:D?3(?:\.0)?MM|ROUND[-_ ]?3MM)/i.test(fp)) {
      return { style: 'led_tht', length: 3.0, width: 3.0, height: 5.2, diameter: 3.0, compactLabel: 'LED 3mm', polarized: true };
    }
    for (const [code, [l, w, h]] of Object.entries(RESISTOR_CHIPS)) {
      if (new RegExp(`(^|[^0-9])${code}([^0-9]|$)`).test(fp)) {
        return { style: 'led_chip', length: l, width: w, height: Math.max(0.4, h * 1.25), compactLabel: `LED ${code}`, polarized: true };
      }
    }
    return { style: 'led_chip', length: lw?.l ?? 1.6, width: lw?.w ?? 0.8, height: 0.6, compactLabel: 'LED', polarized: true };
  }

  // =========================================================================
  // 11. IC PACKAGES (BGA, LGA, QFP 4-SIDED, QFN 4-SIDED, DFN/WSON 2-SIDED, DIP, SOIC/TSSOP/MSOP 2-SIDED)
  // =========================================================================
  if (/(?:^|[^A-Z0-9])(?:(?:TF|U|VF|W|F|L|PB|CB)?BGA[-_ ]?\d+|WLCSP[-_ ]?\d+|CSP[-_ ]?\d+)(?=$|[^A-Z0-9])/i.test(fp)) {
    const s = lw ? lw.l : Math.max(1.5, Math.ceil(Math.sqrt(Math.max(4, item.pins))) * 0.65);
    const w = lw ? lw.w : s;
    const h = /WLCSP/i.test(fp) ? 0.5 : /UFBGA/i.test(fp) ? 0.6 : 1.1;
    return {
      style: 'bga',
      length: s,
      width: w,
      height: expH ?? h,
      signalPins: item.pins,
      compactLabel: `BGA ${formatDim(s)}x${formatDim(w)}`,
      polarized: true,
    };
  }

  if (/(?:^|[^A-Z0-9])LGA[-_ ]?\d+(?=$|[^A-Z0-9])/i.test(fp)) {
    const l = lw?.l ?? Math.max(2.0, Math.sqrt(Math.max(4, item.pins)) * 0.85);
    const w = lw?.w ?? l;
    return {
      style: 'lga',
      length: l,
      width: w,
      height: expH ?? 0.9,
      compactLabel: `LGA ${formatDim(l)}x${formatDim(w)}`,
      polarized: true,
    };
  }

  // 4-sided Gull-Wing (LQFP / TQFP / QFP)
  if (/(?:^|[^A-Z0-9])(?:L|T|H|P|S|M)?QFP[-_ ]?\d+(?=$|[^A-Z0-9])/i.test(fp)) {
    const { signalPins } = extractPkgPinCount(fp, item.pins, 4);
    const body = lw?.l ?? QFP_SIZE_TABLE[signalPins] ?? Math.max(5.0, (signalPins / 4) * 0.5 + 2.2);
    const bodyW = lw?.w ?? body;
    const isTqfp = /TQFP/i.test(fp);
    return {
      style: 'qfp',
      length: body,
      width: bodyW,
      height: expH ?? (isTqfp ? 1.15 : 1.55),
      leadSpan: body + 2.0,
      signalPins,
      compactLabel: `${isTqfp ? 'TQFP' : 'LQFP'}-${signalPins}`,
      polarized: true,
    };
  }

  // 4-sided Leadless (QFN / WQFN / VQFN / VQFN-HR / HotRod / UQFN / HVQFN / MLF)
  if (
    /(?:^|[^A-Z0-9])(?:(?:W|V|U|UQ|UW|HV|T|L)?QFN(?:[-_ ]?(?:HR|EP|N|W|R))*[-_ ]?\d+|MLF[-_ ]?\d+|VQFN[-_ ]?HR|HOTROD|RNN00\d+|RGT00\d+|RGE00\d+)(?=$|[^A-Z0-9])/i.test(
      fp
    ) ||
    (/^U\d+/i.test(des) && /(?:TPS56\w*RNN|VQFN[-_ ]?HR|HOTROD)/i.test(val))
  ) {
    const { signalPins, hasEP } = extractPkgPinCount(fp, item.pins, 4);
    let l = lw?.l ?? QFN_SIZE_TABLE[signalPins] ?? Math.max(2.0, (signalPins / 4) * 0.48 + 0.8);
    let w = lw?.w ?? l;
    if (!lw && padMetrics && padMetrics.confidence >= 0.5 && padMetrics.padSpanX > 1.5 && padMetrics.padSpanY > 1.5) {
      l = padMetrics.padSpanX * 0.94;
      w = padMetrics.padSpanY * 0.94;
    }
    const h = /UQFN/i.test(fp) ? 0.55 : /WQFN/i.test(fp) ? 0.78 : l <= 1.8 ? 0.55 : 0.88;
    return {
      style: 'qfn',
      length: l,
      width: w,
      height: expH ?? h,
      signalPins,
      hasEP,
      compactLabel: `QFN-${signalPins} ${formatDim(l)}x${formatDim(w)}mm`,
      polarized: true,
    };
  }

  // 2-sided Leadless (DFN / WSON / USON / SON / X2SON / TDFN / UDFN)
  if (/(?:^|[^A-Z0-9])(?:W|U|X2|V|T|E|P)?(?:DFN|SON)[-_ ]?\d+(?=$|[^A-Z0-9])/i.test(fp)) {
    const { signalPins, hasEP } = extractPkgPinCount(fp, item.pins, 2);
    const isX2 = /X2SON/i.test(fp);
    const isWson = /WSON/i.test(fp);
    const rawL = lw?.l ?? (isX2 ? 1.0 : isWson ? 6.0 : 3.0);
    const rawW = lw?.w ?? (isX2 ? 1.0 : isWson ? 5.0 : 3.0);
    const oriented = alignRectWithPads(item, rawL, rawW, padMetrics);
    const leadAxis = resolve2SideLeadAxis(
      item,
      Math.min(oriented.length, oriented.width),
      Math.max(oriented.length, oriented.width),
      padMetrics
    );
    const h = isX2 ? 0.42 : 0.8;
    const prefix = isX2 ? 'X2SON' : isWson ? 'WSON' : 'DFN';
    return {
      style: 'dfn',
      length: oriented.length,
      width: oriented.width,
      height: expH ?? h,
      signalPins,
      hasEP,
      leadAxis,
      compactLabel: `${prefix}-${signalPins} ${formatDim(oriented.length)}x${formatDim(oriented.width)}mm`,
      polarized: true,
    };
  }

  // THT DIP / PDIP / CDIP
  if (/(?:^|[^A-Z0-9])(?:P|C|CER|S)?DIP[-_ ]?\d+(?=$|[^A-Z0-9])/i.test(fp)) {
    const { signalPins } = extractPkgPinCount(fp, item.pins, 2);
    const perSide = Math.max(2, Math.floor(signalPins / 2));
    const isWide =
      signalPins >= 40 ||
      /(?:W\b|600MIL|15\.24)/i.test(fp) ||
      (signalPins === 28 && !/(?:N\b|300MIL|7\.62|SKINNY)/i.test(fp));
    const bodyL = perSide * 2.54 - 0.5;
    const bodyW = isWide ? 13.8 : 6.35;
    const span = isWide ? 15.24 : 7.62;
    const leadAxis = resolve2SideLeadAxis(item, bodyL, span, padMetrics);
    return {
      style: 'dip',
      length: leadAxis === 'X' ? bodyW : bodyL,
      width: leadAxis === 'X' ? bodyL : bodyW,
      height: 3.6,
      leadSpan: span,
      pitch: 2.54,
      signalPins,
      leadAxis,
      compactLabel: `DIP-${signalPins}`,
      polarized: true,
    };
  }

  // 2-sided Gull-Wing (SOIC / SOP / ESOP / HSOP / TSSOP / HTSSOP / MSOP / VSSOP / SSOP / QSOP)
  if (
    /(?:^|[^A-Z0-9])(?:SOIC|ESOP|HSOP|HTSSOP|TSSOP|VSSOP|MSOP|SSOP|QSOP|TSOP|SOP|SO)[-_ ]?\d+W?(?=$|[^A-Z0-9])/i.test(
      fp
    )
  ) {
    const { signalPins, hasEP } = extractPkgPinCount(fp, item.pins, 2);
    const perSide = Math.max(2, Math.floor(signalPins / 2));
    let pitch = 1.27;
    let bodyW = 3.9;
    let span = 6.0;
    let h = 1.65;
    let pkgTag = 'SOIC';

    if (/MSOP|VSSOP/i.test(fp)) {
      pkgTag = /VSSOP/i.test(fp) ? 'VSSOP' : 'MSOP';
      pitch = signalPins >= 10 ? 0.5 : 0.65;
      bodyW = 3.0; span = 4.9; h = 1.05;
    } else if (/TSSOP|HTSSOP/i.test(fp)) {
      pkgTag = 'TSSOP';
      pitch = signalPins >= 48 ? 0.5 : parsePitch(fp, 0.65);
      bodyW = signalPins >= 48 ? 6.1 : 4.4;
      span = signalPins >= 48 ? 8.1 : 6.4;
      h = 1.15;
    } else if (/QSOP/i.test(fp)) {
      pkgTag = 'QSOP';
      pitch = 0.635; bodyW = 3.9; span = 6.0; h = 1.6;
    } else if (/SSOP/i.test(fp)) {
      pkgTag = 'SSOP';
      pitch = parsePitch(fp, 0.65);
      bodyW = lw && lw.w <= 4.3 ? 3.9 : 5.3;
      span = bodyW <= 4.3 ? 6.0 : 7.8;
      h = 1.85;
    } else if (/SOP[-_ ]?4/i.test(fp)) {
      pkgTag = 'SOP';
      pitch = 2.54;
      const isLargeOpto = (padMetrics && Math.max(padMetrics.padSpanX, padMetrics.padSpanY) > 8.5) || (lw && lw.w > 5.5);
      bodyW = isLargeOpto ? 6.5 : 4.4;
      span = isLargeOpto ? 9.8 : 7.0;
      h = isLargeOpto ? 3.4 : 2.1;
    } else {
      // Guard: EasyEDA footprints contain "-W3.9" (width 3.9mm); NEVER let "-W3.9" trigger 300mil Wide SOIC!
      const isWide =
        /(?:SOIC|SOP|SO)[-_ ]?\d+W(?=$|[^A-Z0-9])|300MIL|W7\.[4-8]|W8\.0|WIDE/i.test(fp) ||
        (lw !== null && Math.min(lw.l, lw.w) >= 6.8);
      const lsMatch = fp.match(/(?:^|[-_])LS(\d+(?:\.\d+)?)(?=$|[^0-9.])/i);
      const explicitSpan = lsMatch ? Number(lsMatch[1]) : null;
      pkgTag = /ESOP/i.test(fp) ? 'ESOP' : /HSOP/i.test(fp) ? 'HSOP' : /SOP/i.test(fp) ? 'SOP' : isWide ? 'SOIC-W' : 'SOIC';
      pitch = 1.27;
      bodyW =
        lw !== null && Math.min(lw.l, lw.w) >= 2.8 && Math.min(lw.l, lw.w) <= 8.5
          ? Math.min(lw.l, lw.w)
          : isWide
            ? 7.5
            : 3.9;
      span =
        explicitSpan && explicitSpan >= bodyW + 1.0 && explicitSpan <= bodyW + 4.5
          ? explicitSpan
          : isWide
            ? 10.3
            : 6.0;
      h = isWide ? 2.45 : 1.65;
    }

    const bodyL = lw ? Math.max(lw.l, lw.w) : (perSide - 1) * pitch + (pitch >= 1.2 ? 1.1 : 0.9);
    const leadAxis = resolve2SideLeadAxis(item, bodyL, span, padMetrics);
    return {
      style: 'soic',
      length: leadAxis === 'X' ? bodyW : bodyL,
      width: leadAxis === 'X' ? bodyL : bodyW,
      height: expH ?? h,
      leadSpan: span,
      pitch,
      signalPins,
      hasEP,
      leadAxis,
      compactLabel: `${pkgTag}-${signalPins}`,
      polarized: true,
    };
  }

  // =========================================================================
  // 12. SPECIALIZED CAPACITORS & RESISTORS (TANTALUM, ELECTROLYTIC, SHUNTS, ARRAYS, AXIAL, CHIPS)
  // =========================================================================
  // 12a. SMD Tantalum Molded Capacitors (check BEFORE electrolytic so TANTALUM never hits ALU!)
  const tantMatch =
    fp.match(/CP[-_]?(?:TANTALUM[-_]?CASE|EIA-\d{4}-\d{2}[-_]?KEMET)[-_]?([ABCDERPX])/i) ??
    fp.match(/(?:CASE|TANT)[-_ ]?([ABCDERPX])(?=$|[^A-Z0-9])/i) ??
    (/(?:^|[^A-Z])(?:TAN|TANTALUM|POSCAP|KOCAP|KO-CAP|POLYMER)(?=$|[^A-Z])/i.test(hay)
      ? fp.match(/[-_]([ABCDERPX])(?=$|[^A-Z0-9])/)
      : null);
  if (tantMatch && (/^C\d+/i.test(des) || /CAP|CP_|TAN|TANT|POSCAP/i.test(fp))) {
    const cKey = tantMatch[1].toUpperCase();
    const [l, w, h] = TANTALUM_CASES[cKey] ?? [3.5, 2.8, 2.0];
    return {
      style: 'cap_tantalum',
      length: l,
      width: w,
      height: h,
      variant: /POLYMER|POSCAP|KO[-_]?CAP|T520|T530|BLACK/i.test(hay) ? 'black' : 'yellow',
      compactLabel: `Case-${cKey}`,
      polarized: true,
    };
  }

  // 12b. SMD Aluminum Electrolytic Cans (V-Chip)
  const elecSmdMatch =
    fp.match(/CP[-_]?ELEC[-_]?([\d.]+)[xX]([\d.]+)/i) ??
    fp.match(/CAP[-_]?SMD[-_]?BD([\d.]+)[-_]L([\d.]+)[-_]W([\d.]+)/i) ??
    fp.match(/CAPAE(\d{3,4})X(\d{3,4})/i) ??
    (/(?:^|[^A-Z])(?:ECAP|ALU(?:M|MINUM)?|CAP[-_]?AL|ELECTROL)/i.test(hay)
      ? fp.match(/D?([\d.]+)[xX_-]([\d.]+)/i)
      : null);
  if (elecSmdMatch) {
    let dia = 6.3;
    let h = 5.4;
    if (/CAPAE/i.test(fp)) {
      dia = Number(elecSmdMatch[1]) / 100 - 0.3;
      h = Number(elecSmdMatch[2]) / 100;
    } else if (/BD/i.test(fp)) {
      dia = Number(elecSmdMatch[1]);
      h = expH ?? (dia <= 5.5 ? 5.4 : dia <= 6.8 ? 7.7 : 10.2);
    } else {
      dia = Number(elecSmdMatch[1]);
      h = Number(elecSmdMatch[2]);
    }
    dia = Math.max(3.5, Math.min(18, dia));
    h = Math.max(4.0, Math.min(20, h));
    const base = dia + 0.35;
    return {
      style: 'cap_elec_smd',
      length: base,
      width: base,
      height: h,
      diameter: dia,
      compactLabel: `D${formatDim(dia)}x${formatDim(h)}`,
      polarized: true,
    };
  }

  // 12c. THT Radial Aluminum Electrolytic
  const elecThtMatch =
    fp.match(/CP[-_]?RADIAL[-_]?D([\d.]+)MM[-_]?P([\d.]+)MM/i) ??
    fp.match(/CAP[-_]?TH[-_]?(?:RADIAL[-_]?)?BD([\d.]+)[-_].*P([\d.]+)/i);
  if (elecThtMatch) {
    const dia = Math.max(4, Math.min(25, Number(elecThtMatch[1])));
    const pitch = Number(elecThtMatch[2]) || 2.5;
    const h = expH ?? (dia <= 6.5 ? 11.0 : dia <= 8.5 ? 11.5 : dia <= 10.5 ? 16.0 : dia <= 13 ? 20.0 : 25.0);
    return {
      style: 'cap_elec_tht',
      length: dia,
      width: dia,
      height: h,
      diameter: dia,
      pitch,
      compactLabel: `Rad D${formatDim(dia)}`,
      polarized: true,
    };
  }

  // 12d. Ceramic Disc & Box Film Capacitors
  const discMatch = fp.match(/C[-_]?DISC[-_]?D([\d.]+)MM[-_]?W([\d.]+)MM[-_]?P([\d.]+)MM/i);
  if (discMatch) {
    const d = Number(discMatch[1]);
    const w = Number(discMatch[2]);
    return {
      style: 'cap_disc',
      length: d,
      width: w,
      height: d + 1.2,
      diameter: d,
      pitch: Number(discMatch[3]),
      compactLabel: `Disc D${formatDim(d)}`,
      polarized: false,
    };
  }
  const filmMatch = fp.match(/C[-_]?RECT[-_]?L([\d.]+)MM[-_]?W([\d.]+)MM[-_]?P([\d.]+)MM/i);
  if (filmMatch) {
    const l = Number(filmMatch[1]);
    const w = Number(filmMatch[2]);
    const p = Number(filmMatch[3]);
    return {
      style: 'cap_film_box',
      length: l,
      width: w,
      height: expH ?? Math.max(6.5, l * 0.95),
      pitch: p,
      variant: /X2/i.test(hay) ? 'x2_yellow' : 'wima_red',
      compactLabel: `Film ${formatDim(l)}x${formatDim(w)}`,
      polarized: false,
    };
  }

  // 12e. SMD Resistor Arrays (8P4R / 4P2R / 0402x4 / 0603x4 / 1206x4)
  const arrayMatch = hay.match(/(?:RES[-_ ]?ARRAY|R[-_ ]?ARRAY|8P4R|4P2R|(0402|0603|1206)\s*[xX*]\s*([24])|YC(?:122|124|162|164|324)|EXB[-_]?[23]8V)/i);
  if (arrayMatch) {
    const is2 = /4P2R|YC122|YC162|x2/i.test(hay);
    const is1206 = /1206|YC324/i.test(hay);
    const is0402 = /0402|YC12[24]|EXB28/i.test(hay);
    const l = lw?.l ?? (is1206 ? 5.08 : is0402 ? (is2 ? 1.0 : 2.0) : is2 ? 1.6 : 3.2);
    const w = lw?.w ?? (is1206 ? 3.2 : is0402 ? 1.0 : 1.6);
    const h = is0402 ? 0.42 : 0.58;
    const oriented = alignRectWithPads(item, l, w, padMetrics);
    return {
      style: 'res_array',
      length: oriented.length,
      width: oriented.width,
      height: h,
      cols: is2 ? 2 : 4,
      compactLabel: is2 ? '4P2R' : '8P4R',
      polarized: false,
    };
  }

  // 12f. Axial THT Resistors
  const axialResMatch =
    fp.match(/R[-_]?AXIAL[-_]?DIN\d{4}[-_]?L([\d.]+)MM[-_]?D([\d.]+)MM[-_]?P([\d.]+)MM/i) ??
    fp.match(/AXIAL[-_]?0?\.(\d+)/i);
  if (axialResMatch && (/^R\d+|RES|AXIAL/i.test(des + ' ' + fp))) {
    let l = 6.3; let d = 2.4; let p = 10.16;
    if (axialResMatch.length >= 4 && axialResMatch[3]) {
      l = Number(axialResMatch[1]);
      d = Number(axialResMatch[2]);
      p = Number(axialResMatch[3]);
    } else {
      const inchTenths = Number(axialResMatch[1]);
      p = inchTenths === 3 ? 7.62 : inchTenths === 5 ? 12.7 : inchTenths === 6 ? 15.24 : 10.16;
    }
    return {
      style: 'res_axial',
      length: l,
      width: d,
      height: d + 0.15,
      diameter: d,
      pitch: p,
      variant: /1%|MF|METAL/i.test(hay) ? 'blue' : 'beige',
      compactLabel: 'Axial R',
      polarized: false,
    };
  }

  // 12g. IPC-7351 Metric Chip Codes (RESC1005X35 / CAPC1608X80)
  const ipcChip = fp.match(/^(RESC|CAPC)(\d{2})(\d{2})X(\d{2,3})[MNL]?$/i);
  if (ipcChip) {
    const isCap = ipcChip[1].toUpperCase() === 'CAPC';
    const l = Number(ipcChip[2]) / 10;
    const w = Number(ipcChip[3]) / 10;
    const h = Number(ipcChip[4]) / 100;
    return {
      style: isCap ? 'cap_mlcc' : 'res_chip',
      length: l,
      width: w,
      height: Math.max(0.15, h),
      compactLabel: `${ipcChip[2]}${ipcChip[3]}M`,
      polarized: false,
    };
  }

  // 12h. Standard SMD Chip Resistors, Shunts & MLCC Capacitors
  const isShunt =
    /(?:SHUNT|WSL|WSR|WSK|WSH|WSC|CSS[24]|PMR|BVT|2725|2726|2818|4527|4026|KELVIN)/i.test(hay) ||
    (/^R\d+/i.test(des) && /(?:^R0{1,2}\d+|^0\.0\d+|^\d+\s*m(?:Ω|ohm))/i.test(item.value.trim()));

  for (const [code, [l, w, hR]] of Object.entries(RESISTOR_CHIPS)) {
    if (new RegExp(`(^|[^0-9])${code}([^0-9]|$)`).test(fp)) {
      const isCap = !isShunt && (fp.startsWith('C') || /^C\d+/.test(des) || /CAP/i.test(fp));
      if (isCap && MLCC_CHIPS[code]) {
        const [cl, cw, chStd, chHigh] = MLCC_CHIPS[code];
        const highCap =
          (code === '0805' && /10U|22U|47U/i.test(val)) ||
          (code === '1206' && /22U|47U|100U/i.test(val)) ||
          (code === '1210' && /22U|47U|100U/i.test(val));
        return {
          style: 'cap_mlcc',
          length: cl,
          width: cw,
          height: highCap ? chHigh : chStd,
          compactLabel: code,
          polarized: false,
        };
      }
      const isKelvin = isShunt && (item.pins >= 4 || /4P|4T|KELVIN|WSLP|WSK|CSS4J/i.test(hay));
      return {
        style: isShunt || code === '2512' && /mΩ|R0/i.test(val) ? 'res_shunt' : 'res_chip',
        length: l,
        width: w,
        height: hR,
        variant: isKelvin ? 'kelvin4' : 'strip2',
        compactLabel: code,
        polarized: false,
      };
    }
  }

  // =========================================================================
  // 13. GENERIC CONNECTOR FALLBACK (after checking specialized parts)
  // =========================================================================
  if (/(?:^|[^A-Z0-9])(CONN|CN|MOLEX|WAGO)(?=$|[^A-Z0-9])/i.test(fp) || /^(?:J|CN)\d+/i.test(des)) {
    const l = lw?.l ?? (padMetrics && padMetrics.padSpanX > 1.5 ? padMetrics.padSpanX + 0.8 : Math.max(3.0, item.pins * 0.8));
    const w = lw?.w ?? (padMetrics && padMetrics.padSpanY > 1.5 ? padMetrics.padSpanY + 0.8 : 3.6);
    const oriented = alignRectWithPads(item, l, w, padMetrics);
    return {
      style: 'generic_conn',
      length: oriented.length,
      width: oriented.width,
      height: expH ?? Math.min(6.0, Math.max(2.0, Math.min(oriented.length, oriented.width) * 0.55)),
      compactLabel: `CONN-${item.pins}P`,
      polarized: true,
    };
  }

  // =========================================================================
  // 14. SMART GERBER-PAD-DRIVEN FALLBACK (Eliminates ugly random flat black cubes!)
  // =========================================================================
  if (padMetrics && padMetrics.confidence >= 0.45 && padMetrics.padSpanX > 0.4 && padMetrics.padSpanY > 0.4) {
    const sx = padMetrics.padSpanX;
    const sy = padMetrics.padSpanY;

    // 14a. Asymmetric wide tab detected -> Power MOSFET / regulator (like Q7/Q8/U4)
    if (padMetrics.asymmetricTabSide && (sx >= 2.5 || sy >= 2.5)) {
      const tabEdge = flipEdgeForBottom(padMetrics.asymmetricTabSide, item.side) ?? 'top';
      return {
        style: 'pdfn_power',
        length: sx * 0.94,
        width: sy * 0.94,
        height: Math.min(2.2, Math.max(0.85, Math.min(sx, sy) * 0.22)),
        tabEdge,
        hasEP: padMetrics.hasLargeCenterPad,
        compactLabel: `${formatDim(sx)}x${formatDim(sy)}mm`,
        polarized: true,
      };
    }

    // 14b. 4-sided pad cluster -> QFN sized accurately to pad cloud
    if (padMetrics.leadAxis === 'BOTH') {
      const { signalPins, hasEP } = extractPkgPinCount(fp, item.pins, 4);
      return {
        style: 'qfn',
        length: sx * 0.92,
        width: sy * 0.92,
        height: expH ?? 0.88,
        signalPins,
        hasEP: hasEP || padMetrics.hasLargeCenterPad,
        compactLabel: `IC ${formatDim(sx)}x${formatDim(sy)}mm`,
        polarized: true,
      };
    }

    // 14c. 2-sided multi-pin cluster -> DFN/QFN for compact square/leadless chips, SOIC for gull-wing ICs
    if ((padMetrics.leadAxis === 'X' || padMetrics.leadAxis === 'Y') && padMetrics.padCount >= 4) {
      const span = padMetrics.leadAxis === 'X' ? sx : sy;
      const rowLen = padMetrics.leadAxis === 'X' ? sy : sx;
      const aspect = Math.max(sx, sy) / Math.max(0.2, Math.min(sx, sy));
      const looksLeadless =
        padMetrics.hasLargeCenterPad ||
        (padMetrics.padCount >= 10 && aspect <= 1.28 && Math.min(sx, sy) <= 5.2);
      if (looksLeadless) {
        return {
          style: padMetrics.padCount >= 12 && aspect <= 1.18 ? 'qfn' : 'dfn',
          length: sx * 0.92,
          width: sy * 0.92,
          height: expH ?? 0.85,
          signalPins: Math.max(4, padMetrics.padCount - (padMetrics.hasLargeCenterPad ? 1 : 0)),
          hasEP: padMetrics.hasLargeCenterPad,
          leadAxis: padMetrics.leadAxis,
          compactLabel: `${formatDim(sx)}x${formatDim(sy)}mm`,
          polarized: true,
        };
      }
      const bodyW = Math.max(1.0, span * 0.68);
      return {
        style: 'soic',
        length: padMetrics.leadAxis === 'X' ? bodyW : rowLen * 0.95,
        width: padMetrics.leadAxis === 'X' ? rowLen * 0.95 : bodyW,
        height: expH ?? Math.min(1.25, Math.max(0.55, Math.min(sx, sy) * 0.36)),
        leadSpan: span,
        signalPins: Math.max(4, padMetrics.padCount - (padMetrics.hasLargeCenterPad ? 1 : 0)),
        leadAxis: padMetrics.leadAxis,
        compactLabel: `${formatDim(sx)}x${formatDim(sy)}mm`,
        polarized: true,
      };
    }

    // 14d. 2-pad passive / diode / large power inductor fallback
    if (padMetrics.padCount === 2) {
      if (/^D\d+/i.test(des)) {
        const dOri = resolveDiodeOrientation(item, Math.max(sx, sy) * 0.88, Math.min(sx, sy) * 0.9, padMetrics);
        return {
          style: 'diode_do214',
          length: dOri.length,
          width: dOri.width,
          height: Math.min(2.4, Math.max(0.8, Math.min(sx, sy) * 0.55)),
          leadSpan: Math.max(sx, sy),
          leadAxis: dOri.leadAxis,
          cathodeSign: dOri.cathodeSign,
          compactLabel: `${formatDim(sx)}x${formatDim(sy)}mm`,
          polarized: true,
        };
      }
      if (/^C\d+/i.test(des)) {
        return {
          style: 'cap_mlcc',
          length: sx * 0.92,
          width: sy * 0.92,
          height: Math.min(2.6, Math.max(0.45, Math.min(sx, sy) * 0.85)),
          compactLabel: `${formatDim(sx)}x${formatDim(sy)}mm`,
          polarized: false,
        };
      }
      if (/^R\d+/i.test(des)) {
        return {
          style: 'res_chip',
          length: sx * 0.92,
          width: sy * 0.92,
          height: Math.min(0.8, Math.max(0.35, Math.min(sx, sy) * 0.45)),
          compactLabel: `${formatDim(sx)}x${formatDim(sy)}mm`,
          polarized: false,
        };
      }
    }

    return {
      style: 'generic',
      length: sx * 0.92,
      width: sy * 0.92,
      height: expH ?? Math.min(3.0, Math.max(0.7, Math.min(sx, sy) * 0.35)),
      compactLabel: `${formatDim(sx)}x${formatDim(sy)}mm`,
      polarized: item.pins > 2,
    };
  }

  // Final name-only fallback
  if (/^U\d+/i.test(des) || item.pins >= 6) {
    const s = lw?.l ?? Math.max(2.2, Math.sqrt(item.pins) * 0.88);
    const w = lw?.w ?? s;
    return {
      style: 'qfn',
      length: s,
      width: w,
      height: expH ?? 0.85,
      signalPins: Math.max(4, item.pins),
      compactLabel: `${formatDim(s)}x${formatDim(w)}mm`,
      polarized: true,
    };
  }

  const gl = lw?.l ?? 1.6;
  const gw = lw?.w ?? 1.0;
  return {
    style: 'generic',
    length: gl,
    width: gw,
    height: expH ?? 0.65,
    compactLabel: `${formatDim(gl)}x${formatDim(gw)}mm`,
    polarized: item.pins > 2,
  };
}
