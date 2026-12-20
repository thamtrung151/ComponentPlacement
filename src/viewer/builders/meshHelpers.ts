import * as THREE from 'three';
import type { BoardEdge } from '../padGeometryAnalyzer';

export type MaterialFactory = (
  color: number,
  roughness: number,
  metalness: number,
  extra?: Partial<THREE.MeshStandardMaterialParameters>
) => THREE.MeshStandardMaterial;

export interface BuilderPalette {
  make: MaterialFactory;
  silver: THREE.MeshStandardMaterial;
  gold: THREE.MeshStandardMaterial;
  epoxyDark: THREE.MeshStandardMaterial;
  cavityDark: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
}

/**
 * Maps a mesh-local outward edge ('bottom' = -Y canonical front) to a Z rotation angle.
 * Rotating local (0, -1) by the returned angle points directly along that edge:
 * - 'bottom' (-Y): 0
 * - 'right'  (+X): +PI/2
 * - 'top'    (+Y): PI
 * - 'left'   (-X): -PI/2
 */
export function edgeToRotZ(edge: BoardEdge | undefined): number {
  switch (edge) {
    case 'right':
      return Math.PI * 0.5;
    case 'top':
      return Math.PI;
    case 'left':
      return -Math.PI * 0.5;
    case 'bottom':
    default:
      return 0;
  }
}

/**
 * Adds a 3-segment realistic gull-wing lead emerging along +Y or -Y (dirY = ±1)
 * from bodyHalfY out to spanHalfY at position x.
 */
export function addGullWingLeadY(
  parent: THREE.Object3D,
  mat: THREE.Material,
  x: number,
  dirY: 1 | -1,
  leadW: number,
  bodyHalfY: number,
  spanHalfY: number,
  bodyH: number
): void {
  const reach = Math.max(0.28, spanHalfY - bodyHalfY);
  const footLen = Math.min(reach * 0.55, Math.max(0.22, reach * 0.48));
  const kneeY = bodyHalfY + reach * 0.36;
  const topZ = Math.min(bodyH * 0.46, Math.max(0.24, bodyH * 0.38));
  const thick = Math.min(0.18, Math.max(0.09, bodyH * 0.12));

  // Shoulder exiting body
  const shoulderLen = Math.max(0.12, kneeY - bodyHalfY + 0.08);
  const shoulder = new THREE.Mesh(new THREE.BoxGeometry(leadW, shoulderLen, thick), mat);
  shoulder.position.set(x, dirY * (bodyHalfY + shoulderLen * 0.5 - 0.04), topZ);
  parent.add(shoulder);

  // Slanted knee riser
  const riserH = Math.max(0.12, topZ - thick * 0.5);
  const riser = new THREE.Mesh(new THREE.BoxGeometry(leadW, thick * 1.15, riserH), mat);
  riser.position.set(x, dirY * (kneeY + 0.04), thick * 0.5 + riserH * 0.5);
  parent.add(riser);

  // Flat solder foot flush on pad
  const foot = new THREE.Mesh(new THREE.BoxGeometry(leadW, footLen, thick), mat);
  foot.position.set(x, dirY * (spanHalfY - footLen * 0.5), thick * 0.5);
  parent.add(foot);
}

/** Creates a 2D rounded rectangle THREE.Shape centered at (0, 0). */
export function makeRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rad = Math.min(r, hw * 0.9, hh * 0.9);
  const s = new THREE.Shape();
  s.moveTo(-hw + rad, -hh);
  s.lineTo(hw - rad, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rad);
  s.lineTo(hw, hh - rad);
  s.quadraticCurveTo(hw, hh, hw - rad, hh);
  s.lineTo(-hw + rad, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rad);
  s.lineTo(-hw, -hh + rad);
  s.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
  return s;
}

/** Creates a 2D rounded rectangle THREE.Path (CW hole) centered at (0, 0). */
export function makeRoundedRectHole(w: number, h: number, r: number): THREE.Path {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rad = Math.min(r, hw * 0.9, hh * 0.9);
  const p = new THREE.Path();
  p.moveTo(-hw + rad, -hh);
  p.quadraticCurveTo(-hw, -hh, -hw, -hh + rad);
  p.lineTo(-hw, hh - rad);
  p.quadraticCurveTo(-hw, hh, -hw + rad, hh);
  p.lineTo(hw - rad, hh);
  p.quadraticCurveTo(hw, hh, hw, hh - rad);
  p.lineTo(hw, -hh + rad);
  p.quadraticCurveTo(hw, -hh, hw - rad, -hh);
  p.lineTo(-hw + rad, -hh);
  return p;
}
