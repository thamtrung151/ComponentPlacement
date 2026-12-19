import { mergeCplAndBom } from './cplBomParser';
import { extractBoardOutline, parseExcellonDrill, parseGerberLayer } from './gerberParser';
import type { BomRecord, CplRecord, DrillHole, LayerRole, ParsedGerberLayer, PcbProject } from './types';

function coord(v: number): string {
  return Math.round(v * 100000).toString();
}

/**
 * Generates a fully synthetic generic 4-layer MCU demo board (34 x 24 mm) purely in code
 * so public builds can demonstrate the viewer without exposing any private workspace PCB files.
 */
export function createSyntheticDemoProject(): PcbProject {
  const W = 34;
  const H = 24;
  const R = 1.5;

  const outlineGko = [
    '%FSLAX45Y45*%',
    '%MOMM*%',
    '%ADD10C,0.2*%',
    'G75*',
    'D10*',
    `G01X${coord(R)}Y${coord(0)}D02*`,
    `G01X${coord(W - R)}Y${coord(0)}D01*`,
    `G03X${coord(W)}Y${coord(R)}I0J${coord(R)}D01*`,
    `G01X${coord(W)}Y${coord(H - R)}D01*`,
    `G03X${coord(W - R)}Y${coord(H)}I${coord(-R)}J0D01*`,
    `G01X${coord(R)}Y${coord(H)}D01*`,
    `G03X${coord(0)}Y${coord(H - R)}I0J${coord(-R)}D01*`,
    `G01X${coord(0)}Y${coord(R)}D01*`,
    `G03X${coord(R)}Y${coord(0)}I${coord(R)}J0D01*`,
    'M02*',
  ].join('\n');

  const topLines: string[] = [
    '%FSLAX45Y45*%',
    '%MOMM*%',
    '%ADD10C,0.22*%', // trace
    '%ADD11R,0.65X0.85*%', // 0603 pad V
    '%ADD12R,0.85X0.65*%', // 0603 pad H
    '%ADD13R,0.28X0.72*%', // QFN pad V
    '%ADD14R,0.72X0.28*%', // QFN pad H
    '%ADD15R,3.1X3.1*%', // QFN thermal pad
    '%ADD16R,1.2X1.6*%', // SOT-223 pad
    '%ADD17R,3.2X1.6*%', // SOT-223 tab
    '%ADD18C,0.65*%', // via pad
    '%ADD19R,0.9X0.8*%', // crystal pad
    '%ADD20R,0.45X1.2*%', // USB pad
    'G75*',
  ];

  const maskTopLines: string[] = [
    '%FSLAX45Y45*%',
    '%MOMM*%',
    '%ADD11R,0.75X0.95*%',
    '%ADD12R,0.95X0.75*%',
    '%ADD13R,0.36X0.82*%',
    '%ADD14R,0.82X0.36*%',
    '%ADD15R,3.2X3.2*%',
    '%ADD16R,1.3X1.7*%',
    '%ADD17R,3.3X1.7*%',
    '%ADD19R,1.0X0.9*%',
    '%ADD20R,0.52X1.3*%',
    'G75*',
  ];

  const pasteTopLines: string[] = [
    '%FSLAX45Y45*%',
    '%MOMM*%',
    '%ADD11R,0.60X0.80*%',
    '%ADD12R,0.80X0.60*%',
    '%ADD13R,0.25X0.68*%',
    '%ADD14R,0.68X0.25*%',
    '%ADD15R,2.4X2.4*%',
    '%ADD16R,1.1X1.5*%',
    '%ADD17R,2.9X1.4*%',
    '%ADD19R,0.85X0.75*%',
    '%ADD20R,0.40X1.1*%',
    'G75*',
  ];

  const silkTopLines: string[] = ['%FSLAX45Y45*%', '%MOMM*%', '%ADD10C,0.14*%', 'G75*', 'D10*'];

  function addBox(lines: string[], cx: number, cy: number, w: number, h: number): void {
    const x0 = cx - w / 2;
    const x1 = cx + w / 2;
    const y0 = cy - h / 2;
    const y1 = cy + h / 2;
    lines.push(`G01X${coord(x0)}Y${coord(y0)}D02*`);
    lines.push(`G01X${coord(x1)}Y${coord(y0)}D01*`);
    lines.push(`G01X${coord(x1)}Y${coord(y1)}D01*`);
    lines.push(`G01X${coord(x0)}Y${coord(y1)}D01*`);
    lines.push(`G01X${coord(x0)}Y${coord(y0)}D01*`);
  }

  function addPadAll(ap: string, x: number, y: number): void {
    topLines.push(`${ap}*`, `X${coord(x)}Y${coord(y)}D03*`);
    maskTopLines.push(`${ap}*`, `X${coord(x)}Y${coord(y)}D03*`);
    pasteTopLines.push(`${ap}*`, `X${coord(x)}Y${coord(y)}D03*`);
  }

  // U1 QFN-32 at (18, 12)
  const ux = 18;
  const uy = 12;
  addPadAll('D15', ux, uy);
  for (let i = 0; i < 8; i++) {
    const off = (i - 3.5) * 0.5;
    addPadAll('D13', ux + off, uy - 2.45);
    addPadAll('D13', ux + off, uy + 2.45);
    addPadAll('D14', ux - 2.45, uy + off);
    addPadAll('D14', ux + 2.45, uy + off);
  }
  addBox(silkTopLines, ux, uy, 5.4, 5.4);

  // U2 SOT-223 LDO at (9.5, 17.5)
  addPadAll('D17', 9.5, 20.5);
  addPadAll('D16', 7.2, 14.5);
  addPadAll('D16', 9.5, 14.5);
  addPadAll('D16', 11.8, 14.5);
  addBox(silkTopLines, 9.5, 17.5, 6.7, 3.8);

  // X1 Crystal 3.2x2.5 at (26.5, 16)
  addPadAll('D19', 25.4, 15.1);
  addPadAll('D19', 27.6, 15.1);
  addPadAll('D19', 27.6, 16.9);
  addPadAll('D19', 25.4, 16.9);
  addBox(silkTopLines, 26.5, 16, 3.4, 2.7);

  // J1 6-pin Header / USB-like connector at (3.2, 12)
  for (let i = 0; i < 6; i++) {
    const py = 9.0 + i * 1.2;
    addPadAll('D20', 4.6, py);
  }
  addBox(silkTopLines, 3.2, 12, 4.0, 8.2);

  // 0603 passives on Top
  const topChips: Array<{
    des: string;
    x: number;
    y: number;
    rot: number;
    val: string;
    fp: string;
    mpn: string;
    lcsc: string;
  }> = [
    { des: 'C1', x: 13.5, y: 12.0, rot: 90, val: '100nF', fp: 'C0603', mpn: 'CL10B104KB8NNNC', lcsc: 'C1591' },
    { des: 'C2', x: 22.5, y: 12.0, rot: 90, val: '100nF', fp: 'C0603', mpn: 'CL10B104KB8NNNC', lcsc: 'C1591' },
    { des: 'C3', x: 18.0, y: 17.6, rot: 0, val: '100nF', fp: 'C0603', mpn: 'CL10B104KB8NNNC', lcsc: 'C1591' },
    { des: 'C4', x: 18.0, y: 6.4, rot: 0, val: '100nF', fp: 'C0603', mpn: 'CL10B104KB8NNNC', lcsc: 'C1591' },
    { des: 'C5', x: 5.5, y: 18.5, rot: 90, val: '10uF', fp: 'C0603', mpn: 'CL10A106KP8NNNC', lcsc: 'C19702' },
    { des: 'C6', x: 13.5, y: 18.5, rot: 90, val: '10uF', fp: 'C0603', mpn: 'CL10A106KP8NNNC', lcsc: 'C19702' },
    { des: 'C7', x: 25.0, y: 12.5, rot: 0, val: '18pF', fp: 'C0603', mpn: 'CL10C180JB8NNNC', lcsc: 'C1647' },
    { des: 'C8', x: 28.0, y: 12.5, rot: 0, val: '18pF', fp: 'C0603', mpn: 'CL10C180JB8NNNC', lcsc: 'C1647' },
    { des: 'R1', x: 9.5, y: 8.5, rot: 0, val: '10kΩ', fp: 'R0603', mpn: 'RC0603FR-0710KL', lcsc: 'C25804' },
    { des: 'R2', x: 9.5, y: 6.2, rot: 0, val: '10kΩ', fp: 'R0603', mpn: 'RC0603FR-0710KL', lcsc: 'C25804' },
    { des: 'R3', x: 25.5, y: 7.5, rot: 90, val: '1kΩ', fp: 'R0603', mpn: 'RC0603FR-071KL', lcsc: 'C21190' },
    { des: 'R4', x: 28.2, y: 7.5, rot: 90, val: '1kΩ', fp: 'R0603', mpn: 'RC0603FR-071KL', lcsc: 'C21190' },
    { des: 'D1', x: 25.5, y: 4.5, rot: 0, val: 'LED Green', fp: 'LED-0603', mpn: '19-217/GHC-YR1S2/3T', lcsc: 'C72043' },
    { des: 'D2', x: 28.2, y: 4.5, rot: 0, val: 'LED Amber', fp: 'LED-0603', mpn: '19-217/Y2C-CN2P2/3T', lcsc: 'C72038' },
  ];

  for (const ch of topChips) {
    const horiz = ch.rot === 0 || ch.rot === 180;
    const dx = horiz ? 0.78 : 0;
    const dy = horiz ? 0 : 0.78;
    const ap = horiz ? 'D11' : 'D12';
    addPadAll(ap, ch.x - dx, ch.y - dy);
    addPadAll(ap, ch.x + dx, ch.y + dy);
    addBox(silkTopLines, ch.x, ch.y, horiz ? 2.2 : 1.1, horiz ? 1.1 : 2.2);
  }

  // Top Copper Routing Traces
  topLines.push('D10*');
  const traces: Array<Array<[number, number]>> = [
    [[4.6, 12.6], [8.0, 12.6], [11.0, 14.5], [11.8, 14.5]],
    [[4.6, 11.4], [11.5, 11.4], [13.5, 11.4], [15.55, 11.75]],
    [[4.6, 10.2], [11.5, 10.2], [13.5, 10.8], [15.55, 11.25]],
    [[9.5, 14.5], [9.5, 11.0], [11.0, 9.5], [15.55, 10.75]],
    [[20.45, 13.75], [23.0, 13.75], [25.4, 15.1]],
    [[20.45, 13.25], [23.4, 13.25], [25.0, 12.5]],
    [[20.45, 11.25], [23.0, 11.25], [25.5, 8.3]],
    [[20.45, 10.75], [24.0, 10.75], [28.2, 8.3]],
    [[25.5, 6.7], [25.5, 4.5]],
    [[28.2, 6.7], [28.2, 4.5]],
    [[18.0, 14.45], [18.0, 17.6]],
    [[18.0, 9.55], [18.0, 6.4]],
    [[13.5, 18.5], [11.8, 18.5], [11.8, 14.5]],
  ];
  for (const t of traces) {
    topLines.push(`G01X${coord(t[0][0])}Y${coord(t[0][1])}D02*`);
    for (let i = 1; i < t.length; i++) {
      topLines.push(`G01X${coord(t[i][0])}Y${coord(t[i][1])}D01*`);
    }
  }

  // Via pads on Top and Bottom
  const vias: Array<[number, number]> = [
    [13.5, 14.0],
    [22.5, 14.0],
    [16.0, 17.6],
    [20.0, 6.4],
    [7.2, 16.8],
    [23.5, 9.0],
    [11.5, 7.2],
    [29.8, 14.5],
  ];
  topLines.push('D18*');
  for (const [vx, vy] of vias) {
    topLines.push(`X${coord(vx)}Y${coord(vy)}D03*`);
  }

  topLines.push('M02*');
  maskTopLines.push('M02*');
  pasteTopLines.push('M02*');
  silkTopLines.push('M02*');

  // Bottom Copper + Mask + Silk (4 bottom passives + routing)
  const botLines: string[] = [
    '%FSLAX45Y45*%',
    '%MOMM*%',
    '%ADD10C,0.22*%',
    '%ADD11R,0.65X0.85*%',
    '%ADD12R,0.85X0.65*%',
    '%ADD18C,0.65*%',
    'G75*',
  ];
  const maskBotLines: string[] = [
    '%FSLAX45Y45*%',
    '%MOMM*%',
    '%ADD11R,0.75X0.95*%',
    '%ADD12R,0.95X0.75*%',
    'G75*',
  ];
  const silkBotLines: string[] = ['%FSLAX45Y45*%', '%MOMM*%', '%ADD10C,0.14*%', 'G75*', 'D10*'];

  const botChips = [
    { des: 'C9', x: 16.5, y: 12.0, rot: 90, val: '100nF', fp: 'C0603', mpn: 'CL10B104KB8NNNC', lcsc: 'C1591' },
    { des: 'C10', x: 19.5, y: 12.0, rot: 90, val: '100nF', fp: 'C0603', mpn: 'CL10B104KB8NNNC', lcsc: 'C1591' },
    { des: 'R5', x: 13.0, y: 6.5, rot: 0, val: '4.7kΩ', fp: 'R0603', mpn: 'RC0603FR-074K7L', lcsc: 'C23162' },
    { des: 'R6', x: 13.0, y: 4.5, rot: 0, val: '4.7kΩ', fp: 'R0603', mpn: 'RC0603FR-074K7L', lcsc: 'C23162' },
  ];
  for (const ch of botChips) {
    const horiz = ch.rot === 0 || ch.rot === 180;
    const dx = horiz ? 0.78 : 0;
    const dy = horiz ? 0 : 0.78;
    const ap = horiz ? 'D11' : 'D12';
    botLines.push(`${ap}*`, `X${coord(ch.x - dx)}Y${coord(ch.y - dy)}D03*`, `X${coord(ch.x + dx)}Y${coord(ch.y + dy)}D03*`);
    maskBotLines.push(`${ap}*`, `X${coord(ch.x - dx)}Y${coord(ch.y - dy)}D03*`, `X${coord(ch.x + dx)}Y${coord(ch.y + dy)}D03*`);
    addBox(silkBotLines, ch.x, ch.y, horiz ? 2.2 : 1.1, horiz ? 1.1 : 2.2);
  }
  botLines.push('D18*');
  for (const [vx, vy] of vias) {
    botLines.push(`X${coord(vx)}Y${coord(vy)}D03*`);
  }
  botLines.push('D10*');
  botLines.push(`G01X${coord(13.5)}Y${coord(14.0)}D02*`, `G01X${coord(16.5)}Y${coord(12.8)}D01*`);
  botLines.push(`G01X${coord(22.5)}Y${coord(14.0)}D02*`, `G01X${coord(19.5)}Y${coord(12.8)}D01*`);
  botLines.push(`G01X${coord(11.5)}Y${coord(7.2)}D02*`, `G01X${coord(12.2)}Y${coord(6.5)}D01*`);
  botLines.push(`G01X${coord(12.2)}Y${coord(4.5)}D02*`, `G01X${coord(20.0)}Y${coord(6.4)}D01*`);
  botLines.push('M02*');
  maskBotLines.push('M02*');
  silkBotLines.push('M02*');

  // Inner1 (GND pour outline + rails) & Inner2 (3V3 power polygon)
  const inner1G1 = [
    '%FSLAX45Y45*%',
    '%MOMM*%',
    '%ADD10C,0.4*%',
    'G75*',
    'G36*',
    `G01X${coord(2.2)}Y${coord(2.2)}D02*`,
    `G01X${coord(31.8)}Y${coord(2.2)}D01*`,
    `G01X${coord(31.8)}Y${coord(21.8)}D01*`,
    `G01X${coord(2.2)}Y${coord(21.8)}D01*`,
    `G01X${coord(2.2)}Y${coord(2.2)}D01*`,
    'G37*',
    'M02*',
  ].join('\n');

  const inner2G2 = [
    '%FSLAX45Y45*%',
    '%MOMM*%',
    '%ADD10C,0.6*%',
    'G75*',
    'D10*',
    `G01X${coord(6.0)}Y${coord(17.5)}D02*`,
    `G01X${coord(28.0)}Y${coord(17.5)}D01*`,
    `G01X${coord(28.0)}Y${coord(6.5)}D01*`,
    `G01X${coord(10.0)}Y${coord(6.5)}D01*`,
    `G01X${coord(18.0)}Y${coord(17.5)}D02*`,
    `G01X${coord(18.0)}Y${coord(6.5)}D01*`,
    'M02*',
  ].join('\n');

  const viaDrl = [
    ';TYPE=PLATED',
    'M48',
    'METRIC,LZ,0000.00000',
    'T01C0.30000',
    '%',
    'G90',
    'T01',
    ...vias.map(([x, y]) => `X${x.toFixed(4)}Y${y.toFixed(4)}`),
    'M30',
  ].join('\n');

  const npthDrl = [
    ';TYPE=NON_PLATED',
    'M48',
    'METRIC,LZ,0000.00000',
    'T01C2.20000',
    '%',
    'G90',
    'T01',
    'X2.4000Y2.4000',
    'X31.6000Y2.4000',
    'X31.6000Y21.6000',
    'X2.4000Y21.6000',
    'M30',
  ].join('\n');

  const layers: Partial<Record<LayerRole, ParsedGerberLayer>> = {
    outline: parseGerberLayer('outline', 'Demo_Outline.GKO', outlineGko),
    topCopper: parseGerberLayer('topCopper', 'Demo_TopLayer.GTL', topLines.join('\n')),
    bottomCopper: parseGerberLayer('bottomCopper', 'Demo_BottomLayer.GBL', botLines.join('\n')),
    inner1: parseGerberLayer('inner1', 'Demo_Inner1_GND.G1', inner1G1),
    inner2: parseGerberLayer('inner2', 'Demo_Inner2_PWR.G2', inner2G2),
    topMask: parseGerberLayer('topMask', 'Demo_TopMask.GTS', maskTopLines.join('\n')),
    bottomMask: parseGerberLayer('bottomMask', 'Demo_BottomMask.GBS', maskBotLines.join('\n')),
    topPaste: parseGerberLayer('topPaste', 'Demo_TopPaste.GTP', pasteTopLines.join('\n')),
    topSilk: parseGerberLayer('topSilk', 'Demo_TopSilk.GTO', silkTopLines.join('\n')),
    bottomSilk: parseGerberLayer('bottomSilk', 'Demo_BottomSilk.GBO', silkBotLines.join('\n')),
  };

  const drills: DrillHole[] = [
    ...parseExcellonDrill('drillVia', viaDrl),
    ...parseExcellonDrill('drillNpth', npthDrl),
  ];

  const cpl: CplRecord[] = [
    {
      designator: 'U1',
      side: 'T',
      x: ux,
      y: uy,
      pad1X: ux - 2.45,
      pad1Y: uy + 1.75,
      rotation: 0,
      footprint: 'QFN-32_L5.0-W5.0-P0.50-EP',
      comment: 'MCU-QFN32',
      device: 'STM32G031K8U6',
      pins: 33,
      smd: true,
    },
    {
      designator: 'U2',
      side: 'T',
      x: 9.5,
      y: 17.5,
      pad1X: 7.2,
      pad1Y: 14.5,
      rotation: 0,
      footprint: 'SOT-223-3_L6.5-W3.5',
      comment: 'AMS1117-3.3',
      device: 'AMS1117-3.3',
      pins: 4,
      smd: true,
    },
    {
      designator: 'X1',
      side: 'T',
      x: 26.5,
      y: 16.0,
      pad1X: 25.4,
      pad1Y: 15.1,
      rotation: 0,
      footprint: 'OSC-SMD_4P-L3.2-W2.5',
      comment: '8MHz',
      device: 'X32258MSB4SI',
      pins: 4,
      smd: true,
    },
    {
      designator: 'J1',
      side: 'T',
      x: 3.2,
      y: 12.0,
      pad1X: 4.6,
      pad1Y: 9.0,
      rotation: 0,
      footprint: 'CONN-SMD_6P-L3.8-W7.8',
      comment: 'UART-6P',
      device: 'SH1.0-6P-SMD',
      pins: 6,
      smd: true,
    },
    ...topChips.map((c): CplRecord => ({
      designator: c.des,
      side: 'T',
      x: c.x,
      y: c.y,
      pad1X: c.rot === 0 ? c.x - 0.78 : c.x,
      pad1Y: c.rot === 0 ? c.y : c.y - 0.78,
      rotation: c.rot,
      footprint: c.fp,
      comment: c.val,
      device: c.mpn,
      pins: 2,
      smd: true,
    })),
    ...botChips.map((c): CplRecord => ({
      designator: c.des,
      side: 'B',
      x: c.x,
      y: c.y,
      pad1X: c.rot === 0 ? c.x - 0.78 : c.x,
      pad1Y: c.rot === 0 ? c.y : c.y - 0.78,
      rotation: c.rot,
      footprint: c.fp,
      comment: c.val,
      device: c.mpn,
      pins: 2,
      smd: true,
    })),
  ];

  const bom: BomRecord[] = [
    {
      designators: ['U1'],
      value: 'STM32G031K8U6',
      comment: 'MCU-QFN32',
      footprint: 'QFN-32_L5.0-W5.0-P0.50-EP',
      mpn: 'STM32G031K8U6',
      manufacturer: 'STMicroelectronics',
      supplierPart: 'C529332',
      supplier: 'LCSC',
      description: 'ARM Cortex-M0+ MCU 64KB Flash',
    },
    {
      designators: ['U2'],
      value: 'AMS1117-3.3',
      comment: 'AMS1117-3.3',
      footprint: 'SOT-223-3_L6.5-W3.5',
      mpn: 'AMS1117-3.3',
      manufacturer: 'AMS',
      supplierPart: 'C6186',
      supplier: 'LCSC',
      description: '3.3V 1A LDO Voltage Regulator',
    },
    {
      designators: ['X1'],
      value: '8MHz',
      comment: '8MHz',
      footprint: 'OSC-SMD_4P-L3.2-W2.5',
      mpn: 'X32258MSB4SI',
      manufacturer: 'YXC',
      supplierPart: 'C115962',
      supplier: 'LCSC',
      description: 'SMD Crystal 8MHz 20pF',
    },
    {
      designators: ['J1'],
      value: 'UART-6P',
      comment: 'UART-6P',
      footprint: 'CONN-SMD_6P-L3.8-W7.8',
      mpn: 'SH1.0-6P-SMD',
      manufacturer: 'JST-Compat',
      supplierPart: 'C160404',
      supplier: 'LCSC',
      description: '6-Pin 1.0mm SMD Header',
    },
    {
      designators: ['C1', 'C2', 'C3', 'C4', 'C9', 'C10'],
      value: '100nF',
      comment: '100nF',
      footprint: 'C0603',
      mpn: 'CL10B104KB8NNNC',
      manufacturer: 'Samsung',
      supplierPart: 'C1591',
      supplier: 'LCSC',
      description: '100nF 50V X7R 0603',
    },
    {
      designators: ['C5', 'C6'],
      value: '10uF',
      comment: '10uF',
      footprint: 'C0603',
      mpn: 'CL10A106KP8NNNC',
      manufacturer: 'Samsung',
      supplierPart: 'C19702',
      supplier: 'LCSC',
      description: '10uF 10V X5R 0603',
    },
    {
      designators: ['C7', 'C8'],
      value: '18pF',
      comment: '18pF',
      footprint: 'C0603',
      mpn: 'CL10C180JB8NNNC',
      manufacturer: 'Samsung',
      supplierPart: 'C1647',
      supplier: 'LCSC',
      description: '18pF 50V C0G 0603',
    },
    {
      designators: ['R1', 'R2'],
      value: '10kΩ',
      comment: '10kΩ',
      footprint: 'R0603',
      mpn: 'RC0603FR-0710KL',
      manufacturer: 'YAGEO',
      supplierPart: 'C25804',
      supplier: 'LCSC',
      description: '10k 1% 0603',
    },
    {
      designators: ['R3', 'R4'],
      value: '1kΩ',
      comment: '1kΩ',
      footprint: 'R0603',
      mpn: 'RC0603FR-071KL',
      manufacturer: 'YAGEO',
      supplierPart: 'C21190',
      supplier: 'LCSC',
      description: '1k 1% 0603',
    },
    {
      designators: ['R5', 'R6'],
      value: '4.7kΩ',
      comment: '4.7kΩ',
      footprint: 'R0603',
      mpn: 'RC0603FR-074K7L',
      manufacturer: 'YAGEO',
      supplierPart: 'C23162',
      supplier: 'LCSC',
      description: '4.7k 1% 0603',
    },
    {
      designators: ['D1'],
      value: 'LED Green',
      comment: 'LED Green',
      footprint: 'LED-0603',
      mpn: '19-217/GHC-YR1S2/3T',
      manufacturer: 'Everlight',
      supplierPart: 'C72043',
      supplier: 'LCSC',
      description: '0603 Green LED',
    },
    {
      designators: ['D2'],
      value: 'LED Amber',
      comment: 'LED Amber',
      footprint: 'LED-0603',
      mpn: '19-217/Y2C-CN2P2/3T',
      manufacturer: 'Everlight',
      supplierPart: 'C72038',
      supplier: 'LCSC',
      description: '0603 Amber LED',
    },
  ];

  const { components, bomGroups } = mergeCplAndBom(cpl, bom);
  const outline = extractBoardOutline(layers.outline, {
    minX: 0,
    maxX: W,
    minY: 0,
    maxY: H,
  });

  return {
    name: 'Mạch mẫu tổng hợp 4 lớp',
    signature: 'synthetic_demo_mcu4l_v1',
    isSyntheticDemo: true,
    width: W,
    height: H,
    thickness: 1.6,
    copperLayerCount: 4,
    bounds: outline.bounds,
    outline,
    layers,
    drills,
    components,
    bomGroups,
    filesSummary: {
      gerberFiles: Object.values(layers).map((l) => ({
        fileName: l!.fileName,
        role: l!.role,
      })),
      cplFileName: 'Demo_CPL_Synthetic.csv',
      bomFileName: 'Demo_BOM_Synthetic.csv',
      warnings: [],
    },
  };
}
