import type {
  ApertureDef,
  BoardOutline,
  Bounds2D,
  DrillHole,
  GerberDrawOp,
  ParsedGerberLayer,
  SolderMaskColor,
} from '../pcb/types';

export interface RasterConfig {
  bounds: Bounds2D;
  widthPx: number;
  heightPx: number;
  scale: number; // px per mm
}

export function computeRasterConfig(bounds: Bounds2D, maxDimPx = 2048): RasterConfig {
  const bw = Math.max(0.5, bounds.maxX - bounds.minX);
  const bh = Math.max(0.5, bounds.maxY - bounds.minY);
  const scale = Math.min(maxDimPx / bw, maxDimPx / bh);
  const widthPx = Math.max(64, Math.round(bw * scale));
  const heightPx = Math.max(64, Math.round(bh * scale));
  return { bounds, widthPx, heightPx, scale };
}

function toPxX(x: number, cfg: RasterConfig): number {
  return (x - cfg.bounds.minX) * cfg.scale;
}

function toPxY(y: number, cfg: RasterConfig): number {
  return (cfg.bounds.maxY - y) * cfg.scale;
}

function drawPolygonPath(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  cfg: RasterConfig
): void {
  if (pts.length < 3) return;
  ctx.moveTo(toPxX(pts[0][0], cfg), toPxY(pts[0][1], cfg));
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(toPxX(pts[i][0], cfg), toPxY(pts[i][1], cfg));
  }
  ctx.closePath();
}

function clipToOutline(
  ctx: CanvasRenderingContext2D,
  outline: BoardOutline,
  cfg: RasterConfig
): void {
  ctx.beginPath();
  drawPolygonPath(ctx, outline.outerLoop, cfg);
  for (const cut of outline.cutouts) {
    drawPolygonPath(ctx, cut, cfg);
  }
  ctx.clip('evenodd');
}

function drawApertureFlash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ap: ApertureDef,
  cfg: RasterConfig,
  color: string,
  polarity: 'D' | 'C'
): void {
  const px = toPxX(x, cfg);
  const py = toPxY(y, cfg);
  const s = cfg.scale;

  ctx.save();
  ctx.translate(px, py);
  const mainOp = polarity === 'C' ? 'destination-out' : 'source-over';
  ctx.globalCompositeOperation = mainOp;
  ctx.fillStyle = color;
  ctx.strokeStyle = color;

  if (ap.kind === 'C') {
    const r = Math.max(0.5, ap.diameter * 0.5 * s);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    if (ap.hole && ap.hole > 0) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(0, 0, ap.hole * 0.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (ap.kind === 'R') {
    const w = Math.max(1, ap.width * s);
    const h = Math.max(1, ap.height * s);
    ctx.fillRect(-w * 0.5, -h * 0.5, w, h);
    if (ap.hole && ap.hole > 0) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(0, 0, ap.hole * 0.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (ap.kind === 'O') {
    const w = Math.max(1, ap.width * s);
    const h = Math.max(1, ap.height * s);
    const r = Math.min(w, h) * 0.5;
    ctx.beginPath();
    ctx.roundRect(-w * 0.5, -h * 0.5, w, h, r);
    ctx.fill();
    if (ap.hole && ap.hole > 0) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(0, 0, ap.hole * 0.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (ap.kind === 'P') {
    const r = Math.max(0.5, ap.diameter * 0.5 * s);
    const rotRad = (-ap.rotation * Math.PI) / 180;
    ctx.beginPath();
    for (let i = 0; i < ap.vertices; i++) {
      const a = rotRad + (i * Math.PI * 2) / ap.vertices;
      const vx = Math.cos(a) * r;
      const vy = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.fill();
    if (ap.hole && ap.hole > 0) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.arc(0, 0, ap.hole * 0.5 * s, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (ap.kind === 'M') {
    for (const prim of ap.primitives) {
      ctx.save();
      const exposed = polarity === 'D' ? prim.exposure : !prim.exposure;
      ctx.globalCompositeOperation = exposed ? 'source-over' : 'destination-out';
      ctx.fillStyle = color;
      ctx.strokeStyle = color;

      if (prim.rot) {
        ctx.rotate((-prim.rot * Math.PI) / 180);
      }

      if (prim.kind === 'circle') {
        ctx.beginPath();
        ctx.arc(prim.cx * s, -prim.cy * s, Math.max(0.5, prim.diameter * 0.5 * s), 0, Math.PI * 2);
        ctx.fill();
      } else if (prim.kind === 'outline') {
        if (prim.points.length >= 3) {
          ctx.beginPath();
          ctx.moveTo(prim.points[0][0] * s, -prim.points[0][1] * s);
          for (let i = 1; i < prim.points.length; i++) {
            ctx.lineTo(prim.points[i][0] * s, -prim.points[i][1] * s);
          }
          ctx.closePath();
          ctx.fill();
        }
      } else if (prim.kind === 'polygon') {
        const r = Math.max(0.5, prim.diameter * 0.5 * s);
        const cx = prim.cx * s;
        const cy = -prim.cy * s;
        ctx.beginPath();
        for (let i = 0; i < prim.vertices; i++) {
          const a = (i * Math.PI * 2) / prim.vertices;
          const vx = cx + Math.cos(a) * r;
          const vy = cy - Math.sin(a) * r;
          if (i === 0) ctx.moveTo(vx, vy);
          else ctx.lineTo(vx, vy);
        }
        ctx.closePath();
        ctx.fill();
      } else if (prim.kind === 'vectorLine') {
        ctx.lineWidth = Math.max(0.8, prim.width * s);
        ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(prim.x1 * s, -prim.y1 * s);
        ctx.lineTo(prim.x2 * s, -prim.y2 * s);
        ctx.stroke();
      } else if (prim.kind === 'centerRect') {
        const w = Math.max(0.8, prim.width * s);
        const h = Math.max(0.8, prim.height * s);
        ctx.fillRect(prim.cx * s - w * 0.5, -prim.cy * s - h * 0.5, w, h);
      } else if (prim.kind === 'lowerLeftRect') {
        const w = Math.max(0.8, prim.width * s);
        const h = Math.max(0.8, prim.height * s);
        ctx.fillRect(prim.llx * s, -prim.lly * s - h, w, h);
      }
      ctx.restore();
    }
  }

  ctx.restore();
}

function strokeWidthForAperture(ap: ApertureDef, scale: number): number {
  let mm = 0.15;
  if (ap.kind === 'C') mm = ap.diameter;
  else if (ap.kind === 'R' || ap.kind === 'O') mm = Math.max(ap.width, ap.height);
  else if (ap.kind === 'P') mm = ap.diameter;
  else if (ap.kind === 'M') mm = ap.boundRadius * 2;
  return Math.max(0.9, mm * scale);
}

function drawGerberOps(
  ctx: CanvasRenderingContext2D,
  ops: GerberDrawOp[],
  cfg: RasterConfig,
  color: string
): void {
  ctx.lineJoin = 'round';

  for (const op of ops) {
    if (op.type === 'flash') {
      drawApertureFlash(ctx, op.x, op.y, op.aperture, cfg, color, op.polarity);
      continue;
    }

    ctx.save();
    ctx.globalCompositeOperation = op.polarity === 'C' ? 'destination-out' : 'source-over';
    ctx.fillStyle = color;
    ctx.strokeStyle = color;

    if (op.type === 'line') {
      ctx.lineWidth = strokeWidthForAperture(op.aperture, cfg.scale);
      ctx.lineCap = op.aperture.kind === 'R' ? 'square' : 'round';
      ctx.beginPath();
      ctx.moveTo(toPxX(op.x1, cfg), toPxY(op.y1, cfg));
      ctx.lineTo(toPxX(op.x2, cfg), toPxY(op.y2, cfg));
      ctx.stroke();
    } else if (op.type === 'arc') {
      ctx.lineWidth = strokeWidthForAperture(op.aperture, cfg.scale);
      ctx.lineCap = 'round';
      ctx.beginPath();
      // Board Y is inverted to Canvas Y, so start/end angles negate, and visual CW/CCW stays identical
      ctx.arc(
        toPxX(op.cx, cfg),
        toPxY(op.cy, cfg),
        op.r * cfg.scale,
        -op.startAngle,
        -op.endAngle,
        !op.cw
      );
      ctx.stroke();
    } else if (op.type === 'region') {
      ctx.beginPath();
      let hasSubpath = false;
      for (const seg of op.segments) {
        if (seg.type === 'move') {
          if (hasSubpath) ctx.closePath();
          ctx.moveTo(toPxX(seg.x, cfg), toPxY(seg.y, cfg));
          hasSubpath = true;
        } else if (seg.type === 'line') {
          ctx.lineTo(toPxX(seg.x, cfg), toPxY(seg.y, cfg));
        } else if (seg.type === 'arc') {
          ctx.arc(
            toPxX(seg.cx, cfg),
            toPxY(seg.cy, cfg),
            seg.r * cfg.scale,
            -seg.startAngle,
            -seg.endAngle,
            !seg.cw
          );
        }
      }
      if (hasSubpath) ctx.closePath();
      ctx.fill(op.evenOdd ? 'evenodd' : 'nonzero');
    } else if (op.type === 'text') {
      const px = toPxX(op.x, cfg);
      const py = toPxY(op.y, cfg);
      const fontPx = Math.max(6, op.fontSize * cfg.scale);
      ctx.translate(px, py);
      ctx.rotate((-op.angle * Math.PI) / 180);
      if (op.mirror) ctx.scale(-1, 1);
      ctx.font = `600 ${fontPx.toFixed(1)}px "JetBrains Mono", Consolas, sans-serif`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(op.text, 0, 0);
    }

    ctx.restore();
  }
}

export function rasterizeGerberLayer(
  layer: ParsedGerberLayer,
  cfg: RasterConfig,
  color: string,
  outline?: BoardOutline,
  clipOutside = true
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = cfg.widthPx;
  canvas.height = cfg.heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  if (outline && clipOutside && layer.role !== 'outline' && layer.role !== 'drillDrawing') {
    ctx.save();
    clipToOutline(ctx, outline, cfg);
    drawGerberOps(ctx, layer.ops, cfg, color);
    ctx.restore();
  } else {
    drawGerberOps(ctx, layer.ops, cfg, color);
  }

  return canvas;
}

const SOLDER_MASK_PALETTES: Record<
  SolderMaskColor,
  { maskBase: string; maskedCopper: string; silk: string; padFinish: string }
> = {
  green: {
    maskBase: '#124e2b',
    maskedCopper: '#1e7041',
    silk: '#f0f3ee',
    padFinish: '#e2bf52',
  },
  black: {
    maskBase: '#181b1f',
    maskedCopper: '#2a3038',
    silk: '#eef0ec',
    padFinish: '#e2bf52',
  },
  blue: {
    maskBase: '#123b6e',
    maskedCopper: '#1f5ba0',
    silk: '#f0f3f7',
    padFinish: '#e2bf52',
  },
  red: {
    maskBase: '#7a181d',
    maskedCopper: '#a4262c',
    silk: '#f3f1ee',
    padFinish: '#e2bf52',
  },
  white: {
    maskBase: '#d4d7d0',
    maskedCopper: '#bcc2b5',
    silk: '#1a1d1b',
    padFinish: '#d8b448',
  },
};

export interface RealisticSurfaceMaps {
  albedoCanvas: HTMLCanvasElement;
  /** Packed PBR map: Green channel = roughness, Blue channel = metalness (Three.js glTF convention). */
  mrCanvas: HTMLCanvasElement;
  /** Grayscale micro-relief height map for copper traces under mask, raised pads, silkscreen, and recessed drills. */
  bumpCanvas: HTMLCanvasElement;
}

/**
 * Composites realistic PBR surface maps (Albedo + Roughness/Metalness + Bump)
 * for either the Top or Bottom face of the board.
 */
export function buildRealisticSurfaceMaps(
  cfg: RasterConfig,
  outline: BoardOutline,
  maskColor: SolderMaskColor,
  copperLayer: ParsedGerberLayer | undefined,
  maskLayer: ParsedGerberLayer | undefined,
  silkLayer: ParsedGerberLayer | undefined,
  drills: DrillHole[],
  showSilkscreen = true
): RealisticSurfaceMaps {
  const palette = SOLDER_MASK_PALETTES[maskColor];

  const makeCanvas = (): [HTMLCanvasElement, CanvasRenderingContext2D | null] => {
    const c = document.createElement('canvas');
    c.width = cfg.widthPx;
    c.height = cfg.heightPx;
    return [c, c.getContext('2d')];
  };

  const [albedoCanvas, aCtx] = makeCanvas();
  const [mrCanvas, mrCtx] = makeCanvas();
  const [bumpCanvas, bCtx] = makeCanvas();

  if (!aCtx || !mrCtx || !bCtx) {
    return { albedoCanvas, mrCanvas, bumpCanvas };
  }

  // Helper to clip all 3 maps identically to board outline
  for (const ctx of [aCtx, mrCtx, bCtx]) {
    ctx.save();
    clipToOutline(ctx, outline, cfg);
  }

  // 1. Base solder mask coat
  aCtx.fillStyle = palette.maskBase;
  aCtx.fillRect(0, 0, cfg.widthPx, cfg.heightPx);

  // Solder mask lacquer: realistic satin-matte (prevents white mirror glare while keeping subtle sheen)
  const maskRough = maskColor === 'black' ? 178 : maskColor === 'white' ? 168 : 148;
  mrCtx.fillStyle = `rgb(0, ${maskRough}, 4)`;
  mrCtx.fillRect(0, 0, cfg.widthPx, cfg.heightPx);

  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, cfg.widthPx, cfg.heightPx);

  // Pre-rasterize mask openings once if available
  const maskOpen = maskLayer
    ? rasterizeGerberLayer(maskLayer, cfg, '#ffffff', outline, false)
    : null;

  // 2. Copper traces underneath solder mask (albedo lift + subtle physical 1oz copper bump relief)
  if (copperLayer) {
    const cuAlbedo = rasterizeGerberLayer(copperLayer, cfg, palette.maskedCopper, outline, false);
    aCtx.drawImage(cuAlbedo, 0, 0);

    const cuBump = rasterizeGerberLayer(copperLayer, cfg, '#a4a4a4', outline, false);
    bCtx.drawImage(cuBump, 0, 0);

    // Slightly smoother satin lacquer over flat copper pours
    const cuMr = rasterizeGerberLayer(
      copperLayer,
      cfg,
      `rgb(0, ${Math.max(122, maskRough - 16)}, 8)`,
      outline,
      false
    );
    mrCtx.drawImage(cuMr, 0, 0);
  }

  // 3. Exposed copper pads inside solder mask openings (metallic shiny ENIG Gold: roughness 0.23, metalness 0.86)
  const drawExposedLayer = (targetCtx: CanvasRenderingContext2D, color: string): void => {
    if (copperLayer && maskOpen) {
      const layerC = rasterizeGerberLayer(copperLayer, cfg, color, outline, false);
      const lCtx = layerC.getContext('2d');
      if (lCtx) {
        lCtx.globalCompositeOperation = 'destination-in';
        lCtx.drawImage(maskOpen, 0, 0);
      }
      targetCtx.drawImage(layerC, 0, 0);
    } else if (maskLayer) {
      const layerC = rasterizeGerberLayer(maskLayer, cfg, color, outline, false);
      targetCtx.drawImage(layerC, 0, 0);
    }
  };

  drawExposedLayer(aCtx, palette.padFinish);
  drawExposedLayer(mrCtx, 'rgb(0, 58, 220)'); // roughness ~0.23, metalness ~0.86
  drawExposedLayer(bCtx, '#cccccc');

  // 4. Matte silkscreen clipped cleanly out of solder mask openings
  if (showSilkscreen && silkLayer) {
    const drawSilk = (targetCtx: CanvasRenderingContext2D, color: string): void => {
      const sCanvas = rasterizeGerberLayer(silkLayer, cfg, color, outline, false);
      if (maskOpen) {
        const sCtx = sCanvas.getContext('2d');
        if (sCtx) {
          sCtx.globalCompositeOperation = 'destination-out';
          sCtx.drawImage(maskOpen, 0, 0);
        }
      }
      targetCtx.drawImage(sCanvas, 0, 0);
    };

    drawSilk(aCtx, palette.silk);
    drawSilk(mrCtx, 'rgb(0, 196, 0)'); // matte ink: roughness ~0.77, metalness 0
    drawSilk(bCtx, '#e8e8e8');
  }

  // 5. Drill holes (metallic gold annular plating ring + recessed dark bore)
  for (const d of drills) {
    const px = toPxX(d.x, cfg);
    const py = toPxY(d.y, cfg);
    const r = Math.max(0.8, d.diameter * 0.5 * cfg.scale);
    if (d.plated) {
      const ringR = r + Math.max(0.8, 0.08 * cfg.scale);
      aCtx.fillStyle = palette.padFinish;
      aCtx.beginPath();
      aCtx.arc(px, py, ringR, 0, Math.PI * 2);
      aCtx.fill();

      mrCtx.fillStyle = 'rgb(0, 58, 220)';
      mrCtx.beginPath();
      mrCtx.arc(px, py, ringR, 0, Math.PI * 2);
      mrCtx.fill();

      bCtx.fillStyle = '#d4d4d4';
      bCtx.beginPath();
      bCtx.arc(px, py, ringR, 0, Math.PI * 2);
      bCtx.fill();
    }

    aCtx.fillStyle = '#08090a';
    aCtx.beginPath();
    aCtx.arc(px, py, r, 0, Math.PI * 2);
    aCtx.fill();

    mrCtx.fillStyle = 'rgb(0, 245, 0)';
    mrCtx.beginPath();
    mrCtx.arc(px, py, r, 0, Math.PI * 2);
    mrCtx.fill();

    bCtx.fillStyle = '#000000';
    bCtx.beginPath();
    bCtx.arc(px, py, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  for (const ctx of [aCtx, mrCtx, bCtx]) {
    ctx.restore();
  }

  return { albedoCanvas, mrCanvas, bumpCanvas };
}
