import * as THREE from 'three';
import type { ComponentItem } from '../pcb/types';
import { buildConnectorOrSwitchMesh } from './builders/connectorSwitchMeshes';
import type { BuilderPalette } from './builders/meshHelpers';
import { buildPassiveOrMagneticMesh } from './builders/passiveMeshes';
import { buildSemiOrIcMesh } from './builders/semiIcMeshes';
import { resolveComponentSpec, type ComponentSpec } from './footprintCatalog';
import type { PadGeometryMetrics } from './padGeometryAnalyzer';

export type ComponentDimensions = ComponentSpec;

export function formatCompactPackageSize(
  item: ComponentItem,
  padMetrics?: PadGeometryMetrics
): string {
  return resolveComponentSpec(item, padMetrics).compactLabel;
}

export function inferComponentDimensions(
  item: ComponentItem,
  padMetrics?: PadGeometryMetrics
): ComponentDimensions {
  return resolveComponentSpec(item, padMetrics);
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
 * away from the PCB surface (local Z = 0 sits flush on the pad surface).
 */
export function buildComponentMesh(
  item: ComponentItem,
  padMetrics?: PadGeometryMetrics
): BuiltComponentObject {
  const spec = resolveComponentSpec(item, padMetrics);
  const group = new THREE.Group();
  group.name = `comp_${item.designator}`;
  group.userData = { designator: item.designator };

  const bodyMaterials: THREE.MeshStandardMaterial[] = [];
  const defaultColors: number[] = [];

  const registerMat = (
    color: number,
    roughness: number,
    metalness: number,
    extra?: Partial<THREE.MeshStandardMaterialParameters>
  ): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      ...extra,
    });
    bodyMaterials.push(mat);
    defaultColors.push(mat.color.getHex());
    return mat;
  };

  const pal: BuilderPalette = {
    make: registerMat,
    silver: registerMat(0xeef2f6, 0.2, 0.86),
    gold: registerMat(0xefd06a, 0.2, 0.9),
    epoxyDark: registerMat(0x272b32, 0.44, 0.06),
    cavityDark: registerMat(0x0f1115, 0.86, 0.04),
    steel: registerMat(0xe3e8ee, 0.22, 0.9),
  };

  const { length: L, width: W, height: H } = spec;

  if (spec.style === 'none') {
    // Solder Jumper / Fiducial / NetTie / MountingHole: intentionally NO 3D block over pads!
  } else if (spec.style === 'testpoint') {
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(L * 0.5, L * 0.5, H, 18),
      pal.gold
    );
    pad.rotation.x = Math.PI * 0.5;
    pad.position.set(0, 0, H * 0.5);
    group.add(pad);
  } else {
    const built =
      buildPassiveOrMagneticMesh(group, item, spec, pal) ||
      buildSemiOrIcMesh(group, item, spec, pal) ||
      buildConnectorOrSwitchMesh(group, item, spec, pal);

    if (!built) {
      // Clean generic fallback with subtle bevel and silver edge contacts
      const body = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), pal.epoxyDark);
      body.position.set(0, 0, H * 0.5);
      group.add(body);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(L * 0.88, W * 0.88, 0.06), pal.silver);
      trim.position.set(0, 0, 0.03);
      group.add(trim);
    }
  }

  // Crisp Pin 1 dot indicator on top face for polarized IC / QFN / QFP / SOIC / DFN / BGA / RF parts
  const pin1Styles = new Set([
    'qfn',
    'dfn',
    'qfp',
    'soic',
    'bga',
    'lga',
    'sot_pkg',
    'pdfn_power',
    'xtal_smd',
    'bridge_smd',
    'b2b',
    'generic',
  ]);
  if (spec.polarized && pin1Styles.has(spec.style)) {
    const { sx, sy } = computeLocalPin1Sign(item);
    const dotR = Math.max(0.1, Math.min(0.42, Math.min(L, W) * 0.095));
    const pinDotMat = new THREE.MeshBasicMaterial({ color: 0xf5f5f5 });
    const pinDot = new THREE.Mesh(new THREE.CircleGeometry(dotR, 16), pinDotMat);
    const margin = Math.max(dotR * 1.7, Math.min(L, W) * 0.16);
    pinDot.position.set(
      sx * Math.max(0.05, L * 0.5 - margin),
      sy * Math.max(0.05, W * 0.5 - margin),
      H + 0.03
    );
    group.add(pinDot);
  }

  // Enable soft grounded contact shadows on all solid component meshes (skip invisible collider, badges, lines)
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  // Invisible hit collider with minimum 0.95mm touchable size for effortless picking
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
  const boxL = Math.max(0.8, (spec.leadAxis === 'X' && spec.leadSpan ? Math.max(L, spec.leadSpan) : L) + 0.28);
  const boxW = Math.max(0.8, (spec.leadAxis === 'Y' && spec.leadSpan ? Math.max(W, spec.leadSpan) : W) + 0.28);
  const boxH = Math.max(0.28, H + 0.24);
  const edgesGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(boxL, boxW, boxH));
  const outlineBox = new THREE.LineSegments(
    edgesGeo,
    new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.95 })
  );
  outlineBox.position.set(0, 0, boxH * 0.5);
  outlineBox.visible = false;
  group.add(outlineBox);

  // Compact top green solder-status dot (shown when marked soldered)
  const badgeR = Math.max(0.14, Math.min(0.48, Math.min(L, W) * 0.22));
  const solderedBadge = new THREE.Mesh(
    new THREE.CircleGeometry(badgeR, 16),
    new THREE.MeshBasicMaterial({ color: 0x69c763, side: THREE.DoubleSide })
  );
  solderedBadge.position.set(0, 0, H + 0.055);
  solderedBadge.visible = false;
  group.add(solderedBadge);

  // Floating label sprite
  const labelSprite = createLabelSprite(item.designator);
  const labelScale = Math.max(0.85, Math.min(2.2, Math.max(L, W) * 0.4 + 0.55));
  labelSprite.scale.set(labelScale * 1.4, labelScale * 0.52, 1);
  labelSprite.position.set(0, 0, H + 0.65);
  group.add(labelSprite);

  return {
    group,
    hitMesh,
    outlineBox,
    solderedBadge,
    labelSprite,
    dims: spec,
    bodyMaterials,
    defaultColors,
  };
}
