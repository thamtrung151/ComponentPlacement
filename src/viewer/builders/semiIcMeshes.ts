import * as THREE from 'three';
import type { ComponentItem } from '../../pcb/types';
import type { ComponentSpec, SotVariant } from '../footprintCatalog';
import {
  addGullWingLeadY,
  edgeToRotZ,
  type BuilderPalette,
} from './meshHelpers';

function ledLensColor(item: ComponentItem): number {
  const v = `${item.value} ${item.comment} ${item.description}`.toLowerCase();
  if (v.includes('red') || v.includes('đỏ')) return 0xd64545;
  if (v.includes('amber') || v.includes('orange') || v.includes('cam')) return 0xe88b25;
  if (v.includes('yellow') || v.includes('vàng')) return 0xe8c431;
  if (v.includes('blue') || v.includes('xanh dương')) return 0x3b82f6;
  if (v.includes('white') || v.includes('trắng')) return 0xfaf7eb;
  if (v.includes('ir')) return 0x2d1b24;
  return 0x4db862;
}

/** Exact asymmetric pin coordinates (x along body length) for SOT/SC variants at canonical orientation (-Y multi-pin side, +Y tab/opposite side). */
function sotLeadLayout(sv: SotVariant, bodyL: number): {
  negY: Array<{ x: number; w: number }>;
  posY: Array<{ x: number; w: number }>;
  posTabW?: number;
} {
  switch (sv) {
    case 'sot23_3':
    case 'sc59':
      return {
        negY: [{ x: -0.95, w: 0.4 }, { x: 0.95, w: 0.4 }],
        posY: [{ x: 0, w: 0.4 }],
      };
    case 'sot23_5':
      return {
        negY: [{ x: -0.95, w: 0.38 }, { x: 0, w: 0.38 }, { x: 0.95, w: 0.38 }],
        posY: [{ x: -0.95, w: 0.38 }, { x: 0.95, w: 0.38 }], // NO center pin!
      };
    case 'sot23_6':
      return {
        negY: [{ x: -0.95, w: 0.38 }, { x: 0, w: 0.38 }, { x: 0.95, w: 0.38 }],
        posY: [{ x: -0.95, w: 0.38 }, { x: 0, w: 0.38 }, { x: 0.95, w: 0.38 }],
      };
    case 'sot323':
      return {
        negY: [{ x: -0.65, w: 0.3 }, { x: 0.65, w: 0.3 }],
        posY: [{ x: 0, w: 0.3 }],
      };
    case 'sot353':
      return {
        negY: [{ x: -0.65, w: 0.25 }, { x: 0, w: 0.25 }, { x: 0.65, w: 0.25 }],
        posY: [{ x: -0.65, w: 0.25 }, { x: 0.65, w: 0.25 }],
      };
    case 'sot363':
      return {
        negY: [{ x: -0.65, w: 0.25 }, { x: 0, w: 0.25 }, { x: 0.65, w: 0.25 }],
        posY: [{ x: -0.65, w: 0.25 }, { x: 0, w: 0.25 }, { x: 0.65, w: 0.25 }],
      };
    case 'sot523':
      return {
        negY: [{ x: -0.5, w: 0.25 }, { x: 0.5, w: 0.25 }],
        posY: [{ x: 0, w: 0.25 }],
      };
    case 'sot563':
      return {
        negY: [{ x: -0.5, w: 0.22 }, { x: 0, w: 0.22 }, { x: 0.5, w: 0.22 }],
        posY: [{ x: -0.5, w: 0.22 }, { x: 0, w: 0.22 }, { x: 0.5, w: 0.22 }],
      };
    case 'sot723':
      return {
        negY: [{ x: -0.4, w: 0.22 }, { x: 0.4, w: 0.22 }],
        posY: [{ x: 0, w: 0.22 }],
      };
    case 'sot143':
      return {
        negY: [{ x: -0.75, w: 0.8 }, { x: 0.95, w: 0.4 }],
        posY: [{ x: -0.95, w: 0.4 }, { x: 0.95, w: 0.4 }],
      };
    case 'sot343':
      return {
        negY: [{ x: -0.65, w: 0.45 }, { x: 0.65, w: 0.25 }],
        posY: [{ x: -0.65, w: 0.25 }, { x: 0.65, w: 0.25 }],
      };
    case 'sot89_3':
      return {
        negY: [{ x: -1.5, w: 0.42 }, { x: 0, w: 0.5 }, { x: 1.5, w: 0.42 }],
        posY: [],
        posTabW: 1.7,
      };
    case 'sot89_5':
      return {
        negY: [{ x: -1.5, w: 0.4 }, { x: 0, w: 0.4 }, { x: 1.5, w: 0.4 }],
        posY: [{ x: -1.5, w: 0.4 }, { x: 1.5, w: 0.4 }],
        posTabW: 1.6,
      };
    case 'sot223_3':
      return {
        negY: [{ x: -2.3, w: 0.72 }, { x: 0, w: 0.72 }, { x: 2.3, w: 0.72 }],
        posY: [],
        posTabW: 3.0,
      };
    case 'sot223_5':
      return {
        negY: [
          { x: -2.54, w: 0.48 },
          { x: -1.27, w: 0.48 },
          { x: 0, w: 0.48 },
          { x: 1.27, w: 0.48 },
          { x: 2.54, w: 0.48 },
        ],
        posY: [],
        posTabW: 3.0,
      };
    default:
      return {
        negY: [{ x: -bodyL * 0.32, w: 0.38 }, { x: bodyL * 0.32, w: 0.38 }],
        posY: [{ x: 0, w: 0.38 }],
      };
  }
}

/**
 * Builds 3D meshes for Discrete Semiconductors (SOT/SC, MOSFETs, TO, Diodes, Bridges, LEDs)
 * and IC Packages (SOIC/TSSOP/MSOP, LQFP/TQFP, QFN, DFN/WSON, BGA/LGA, DIP, RF Modules).
 */
export function buildSemiOrIcMesh(
  group: THREE.Group,
  item: ComponentItem,
  spec: ComponentSpec,
  pal: BuilderPalette
): boolean {
  const { length: L, width: W, height: H } = spec;

  switch (spec.style) {
    // =========================================================================
    // SMALL-SIGNAL & MEDIUM-POWER SOT / SC
    // =========================================================================
    case 'sot_pkg': {
      const sv = spec.sotVariant ?? 'sot23_3';
      const leadAxis = spec.leadAxis ?? 'Y';
      const bodyL = leadAxis === 'X' ? W : L;
      const bodyW = leadAxis === 'X' ? L : W;
      const span = spec.leadSpan ?? bodyW + 1.1;

      const sub = new THREE.Group();
      // Canonical sub-group has multi-pin side on -Y, tab/opposite on +Y.
      // If tabEdge is set to left/right/bottom/top, rotate canonical +Y to tabEdge.
      if (spec.tabEdge) {
        // Canonical +Y corresponds to 'top' -> rot 0; 'bottom' -> PI; 'left' -> +PI/2; 'right' -> -PI/2
        const tabRot =
          spec.tabEdge === 'top'
            ? 0
            : spec.tabEdge === 'bottom'
              ? Math.PI
              : spec.tabEdge === 'left'
                ? Math.PI * 0.5
                : -Math.PI * 0.5;
        sub.rotation.z = tabRot;
      } else if (leadAxis === 'X') {
        sub.rotation.z = -Math.PI * 0.5;
      }

      const body = new THREE.Mesh(
        new THREE.BoxGeometry(bodyL, bodyW, H * 0.88),
        pal.epoxyDark
      );
      body.position.set(0, 0, H * 0.1 + H * 0.44);
      sub.add(body);

      const layout = sotLeadLayout(sv, bodyL);
      for (const p of layout.negY) {
        addGullWingLeadY(sub, pal.silver, p.x, -1, p.w, bodyW * 0.5, span * 0.5, H);
      }
      for (const p of layout.posY) {
        addGullWingLeadY(sub, pal.silver, p.x, 1, p.w, bodyW * 0.5, span * 0.5, H);
      }
      if (layout.posTabW) {
        const tabDepth = Math.max(0.45, (span - bodyW) * 0.5 + 0.35);
        const tab = new THREE.Mesh(new THREE.BoxGeometry(layout.posTabW, tabDepth, 0.25), pal.silver);
        tab.position.set(0, bodyW * 0.5 + (span - bodyW) * 0.25 - 0.1, 0.125);
        sub.add(tab);
      }

      group.add(sub);
      return true;
    }

    // =========================================================================
    // POWER MOSFETs & TO PACKAGES
    // =========================================================================
    case 'pdfn_power': {
      const tabEdge = spec.tabEdge ?? 'top';
      const sideways = tabEdge === 'left' || tabEdge === 'right';
      const bL = sideways ? W : L;
      const bW = sideways ? L : W;

      const sub = new THREE.Group();
      const tabRot =
        tabEdge === 'top'
          ? 0
          : tabEdge === 'bottom'
            ? Math.PI
            : tabEdge === 'left'
              ? Math.PI * 0.5
              : -Math.PI * 0.5;
      sub.rotation.z = tabRot;

      // Molded epoxy body
      const body = new THREE.Mesh(new THREE.BoxGeometry(bL, bW * 0.9, H), pal.epoxyDark);
      body.position.set(0, -bW * 0.03, H * 0.5);
      sub.add(body);

      // Large exposed metallic drain tab along +Y edge
      const drainLip = new THREE.Mesh(
        new THREE.BoxGeometry(bL * 0.84, bW * 0.16, Math.min(0.32, H * 0.35)),
        pal.silver
      );
      drainLip.position.set(0, bW * 0.45, Math.min(0.16, H * 0.175));
      sub.add(drainLip);

      // 4 Source/Gate flat leads along -Y edge
      const pitch = bL * 0.254;
      const leadW = Math.max(0.28, bL * 0.088);
      const leadGeo = new THREE.BoxGeometry(leadW, bW * 0.14, Math.min(0.26, H * 0.3));
      for (let i = 0; i < 4; i++) {
        const lx = (i - 1.5) * pitch;
        const lead = new THREE.Mesh(leadGeo, pal.silver);
        lead.position.set(lx, -bW * 0.48, Math.min(0.13, H * 0.15));
        sub.add(lead);
      }

      group.add(sub);
      return true;
    }

    case 'to252':
    case 'to263': {
      const isD2 = spec.style === 'to263';
      const tabEdge = spec.tabEdge ?? 'top';
      const sideways = tabEdge === 'left' || tabEdge === 'right';
      const bL = sideways ? W : L;
      const bW = sideways ? L : W;
      const pins = spec.signalPins ?? 3;

      const sub = new THREE.Group();
      const tabRot =
        tabEdge === 'top'
          ? 0
          : tabEdge === 'bottom'
            ? Math.PI
            : tabEdge === 'left'
              ? Math.PI * 0.5
              : -Math.PI * 0.5;
      sub.rotation.z = tabRot;

      // Silver drain heatsink plate extending toward +Y
      const tabW = bL * 0.82;
      const tabH = isD2 ? 1.25 : 0.55;
      const tabOverhang = isD2 ? 1.5 : 1.15;
      const plate = new THREE.Mesh(
        new THREE.BoxGeometry(tabW, bW * 0.65 + tabOverhang, tabH),
        pal.silver
      );
      plate.position.set(0, bW * 0.18 + tabOverhang * 0.5, tabH * 0.5);
      sub.add(plate);

      // Black molded body
      const body = new THREE.Mesh(new THREE.BoxGeometry(bL, bW, H - 0.15), pal.epoxyDark);
      body.position.set(0, 0, 0.15 + (H - 0.15) * 0.5);
      sub.add(body);

      // Bent legs on -Y
      const legReach = isD2 ? 4.4 : 2.6;
      const spanHalf = bW * 0.5 + legReach;
      if (pins <= 3) {
        const outerX = isD2 ? 2.54 : 2.29;
        addGullWingLeadY(sub, pal.silver, -outerX, -1, isD2 ? 0.85 : 0.76, bW * 0.5, spanHalf, H);
        addGullWingLeadY(sub, pal.silver, outerX, -1, isD2 ? 0.85 : 0.76, bW * 0.5, spanHalf, H);
        // Trimmed center stub
        const stub = new THREE.Mesh(new THREE.BoxGeometry(isD2 ? 1.2 : 0.9, 0.65, 0.45), pal.silver);
        stub.position.set(0, -bW * 0.5 - 0.3, H * 0.28);
        sub.add(stub);
      } else {
        const pitch = isD2 ? (pins >= 7 ? 1.27 : 1.7) : 1.27;
        for (let i = 0; i < pins; i++) {
          const lx = (i - (pins - 1) * 0.5) * pitch;
          addGullWingLeadY(sub, pal.silver, lx, -1, 0.52, bW * 0.5, spanHalf, H);
        }
      }

      group.add(sub);
      return true;
    }

    case 'to220_v':
    case 'to220_h':
    case 'to247': {
      const is247 = spec.style === 'to247';
      const isHoriz = spec.style === 'to220_h';
      const pins = spec.signalPins ?? 3;
      const pitch = is247 ? 5.45 : pins >= 5 ? 1.7 : 2.54;

      const sub = new THREE.Group();
      // Punched silver heatsink tab with circular M3 mounting hole
      const tabW = is247 ? 15.6 : 10.2;
      const tabH = is247 ? 19.8 : 15.6;
      const tabT = 1.3;
      const tabShape = new THREE.Shape();
      tabShape.moveTo(-tabW * 0.5, 0);
      tabShape.lineTo(tabW * 0.5, 0);
      tabShape.lineTo(tabW * 0.5, tabH);
      tabShape.lineTo(-tabW * 0.5, tabH);
      tabShape.closePath();
      const hole = new THREE.Path();
      hole.absarc(0, tabH - (is247 ? 5.5 : 2.8), 1.8, 0, Math.PI * 2, true);
      tabShape.holes.push(hole);

      const tabGeo = new THREE.ExtrudeGeometry(tabShape, { depth: tabT, bevelEnabled: false });
      const tabMesh = new THREE.Mesh(tabGeo, pal.steel);

      const bodyH = is247 ? 14.5 : 9.2;
      const bodyThick = is247 ? 3.7 : 3.2;
      const body = new THREE.Mesh(new THREE.BoxGeometry(tabW, bodyThick, bodyH), pal.epoxyDark);

      if (isHoriz) {
        // Lying flat on PCB
        tabMesh.position.set(0, -4.6, 0);
        sub.add(tabMesh);
        body.rotation.x = Math.PI * 0.5;
        body.position.set(0, 0, tabT + bodyThick * 0.5);
        sub.add(body);
        const legGeo = new THREE.BoxGeometry(0.8, 3.0, 0.5);
        for (let i = 0; i < pins; i++) {
          const lx = (i - (pins - 1) * 0.5) * pitch;
          const leg = new THREE.Mesh(legGeo, pal.silver);
          leg.position.set(lx, -6.1, 1.0);
          sub.add(leg);
        }
      } else {
        // Standing vertically above pins
        tabMesh.rotation.x = Math.PI * 0.5;
        tabMesh.position.set(0, 1.8, 2.0);
        sub.add(tabMesh);
        body.position.set(0, 1.8 - tabT - bodyThick * 0.5 + 1.2, 2.0 + bodyH * 0.5);
        sub.add(body);
        const legGeo = new THREE.BoxGeometry(is247 ? 1.15 : 0.8, 0.5, 2.4);
        for (let i = 0; i < pins; i++) {
          const lx = (i - (pins - 1) * 0.5) * pitch;
          const leg = new THREE.Mesh(legGeo, pal.silver);
          leg.position.set(lx, 0, 1.2);
          sub.add(leg);
        }
      }
      group.add(sub);
      return true;
    }

    case 'to92': {
      // D-shaped black body sitting on 3 silver legs
      const r = 2.3;
      const s = new THREE.Shape();
      s.absarc(0, 0, r, -0.35, Math.PI + 0.35, false);
      s.closePath();
      const bodyGeo = new THREE.ExtrudeGeometry(s, { depth: 4.5, bevelEnabled: false });
      bodyGeo.translate(0, 0, 1.7);
      group.add(new THREE.Mesh(bodyGeo, pal.epoxyDark));

      const legGeo = new THREE.BoxGeometry(0.42, 0.42, 1.8);
      for (const lx of [-1.27, 0, 1.27]) {
        const leg = new THREE.Mesh(legGeo, pal.silver);
        leg.position.set(lx, 0, 0.9);
        group.add(leg);
      }
      return true;
    }

    // =========================================================================
    // DIODES & BRIDGE RECTIFIERS
    // =========================================================================
    case 'diode_sod': {
      const vertical = spec.leadAxis === 'Y';
      const dL = vertical ? W : L;
      const dW = vertical ? L : W;
      const span = spec.leadSpan ?? dL + 0.8;
      const cSign = spec.cathodeSign ?? -1;

      const sub = new THREE.Group();
      if (vertical) sub.rotation.z = Math.PI * 0.5;

      const body = new THREE.Mesh(new THREE.BoxGeometry(dL, dW, H * 0.88), pal.epoxyDark);
      body.position.set(0, 0, H * 0.08 + H * 0.44);
      sub.add(body);

      const bandMat = pal.make(0xdadfe5, 0.42, 0.15);
      const band = new THREE.Mesh(new THREE.BoxGeometry(dL * 0.16, dW * 0.98, 0.04), bandMat);
      band.position.set(cSign * dL * 0.31, 0, H * 0.97);
      sub.add(band);

      const leadLen = Math.max(0.25, (span - dL) * 0.5 + 0.18);
      const leadW = Math.max(0.25, dW * 0.42);
      const lGeo = new THREE.BoxGeometry(leadLen, leadW, Math.max(0.12, H * 0.24));
      for (const sx of [-1, 1]) {
        const lead = new THREE.Mesh(lGeo, pal.silver);
        lead.position.set(sx * (span * 0.5 - leadLen * 0.5), 0, Math.max(0.06, H * 0.12));
        sub.add(lead);
      }
      group.add(sub);
      return true;
    }

    case 'diode_do214': {
      const vertical = spec.leadAxis === 'Y';
      const dL = vertical ? W : L;
      const dW = vertical ? L : W;
      const span = spec.leadSpan ?? dL + 0.7;
      const cSign = spec.cathodeSign ?? -1;

      const sub = new THREE.Group();
      if (vertical) sub.rotation.z = Math.PI * 0.5;

      const body = new THREE.Mesh(new THREE.BoxGeometry(dL, dW, H), pal.epoxyDark);
      body.position.set(0, 0, 0.1 + H * 0.5);
      sub.add(body);

      // Bold silver cathode band wrapping top & sides at cathodeSign end
      const bandMat = pal.make(0xd8dde4, 0.4, 0.2);
      const band = new THREE.Mesh(new THREE.BoxGeometry(dL * 0.15, dW + 0.04, H * 0.65), bandMat);
      band.position.set(cSign * dL * 0.31, 0, 0.1 + H * 0.68);
      sub.add(band);

      // J-bent silver end leads tucked under body
      const leadW = dW * 0.55;
      const vertGeo = new THREE.BoxGeometry(0.24, leadW, H * 0.55);
      const footGeo = new THREE.BoxGeometry((span - dL) * 0.5 + 0.65, leadW, 0.18);
      for (const sx of [-1, 1]) {
        const v = new THREE.Mesh(vertGeo, pal.silver);
        v.position.set(sx * (span * 0.5 - 0.12), 0, H * 0.28);
        const f = new THREE.Mesh(footGeo, pal.silver);
        f.position.set(sx * (span * 0.5 - ((span - dL) * 0.5 + 0.65) * 0.5), 0, 0.09);
        sub.add(v, f);
      }
      group.add(sub);
      return true;
    }

    case 'diode_melf': {
      const vertical = spec.leadAxis === 'Y';
      const dL = vertical ? W : L;
      const d = spec.diameter ?? (vertical ? L : W);
      const cSign = spec.cathodeSign ?? -1;
      const capLen = dL * 0.16;
      const glassMat = pal.make(0xc0522c, 0.22, 0.12);

      const sub = new THREE.Group();
      if (vertical) sub.rotation.z = Math.PI * 0.5;

      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.48, d * 0.48, dL - capLen * 1.9, 20), glassMat);
      cyl.rotation.z = Math.PI * 0.5;
      cyl.position.set(0, 0, d * 0.5);
      sub.add(cyl);

      const band = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.495, d * 0.495, dL * 0.12, 20), pal.cavityDark);
      band.rotation.z = Math.PI * 0.5;
      band.position.set(cSign * dL * 0.26, 0, d * 0.5);
      sub.add(band);

      const capGeo = new THREE.CylinderGeometry(d * 0.5, d * 0.5, capLen, 20);
      capGeo.rotateZ(Math.PI * 0.5);
      for (const sx of [-1, 1]) {
        const cap = new THREE.Mesh(capGeo, pal.silver);
        cap.position.set(sx * (dL * 0.5 - capLen * 0.5), 0, d * 0.5);
        sub.add(cap);
      }
      group.add(sub);
      return true;
    }

    case 'diode_axial': {
      const vertical = spec.leadAxis === 'Y';
      const dL = vertical ? W : L;
      const d = spec.diameter ?? (vertical ? L : W);
      const pitch = spec.pitch ?? Math.max(dL + 3.0, 10.16);
      const cSign = spec.cathodeSign ?? -1;
      const zc = d * 0.5 + 0.15;
      const isGlass = spec.variant === 'glass';
      const bodyMat = isGlass ? pal.make(0xc45a28, 0.24, 0.1) : pal.epoxyDark;
      const bandMat = isGlass ? pal.cavityDark : pal.make(0xd8dde4, 0.35, 0.2);

      const sub = new THREE.Group();
      if (vertical) sub.rotation.z = Math.PI * 0.5;

      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.5, d * 0.5, dL, 20), bodyMat);
      cyl.rotation.z = Math.PI * 0.5;
      cyl.position.set(0, 0, zc);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.515, d * 0.515, dL * 0.15, 20), bandMat);
      band.rotation.z = Math.PI * 0.5;
      band.position.set(cSign * dL * 0.28, 0, zc);
      sub.add(cyl, band);

      const wr = Math.max(0.25, d * 0.13);
      const armLen = Math.max(0.5, pitch * 0.5 - dL * 0.5);
      const armGeo = new THREE.CylinderGeometry(wr, wr, armLen, 10);
      armGeo.rotateZ(Math.PI * 0.5);
      const legGeo = new THREE.CylinderGeometry(wr, wr, zc, 10);
      legGeo.rotateX(Math.PI * 0.5);
      for (const sx of [-1, 1]) {
        const arm = new THREE.Mesh(armGeo, pal.silver);
        arm.position.set(sx * (dL * 0.5 + armLen * 0.5), 0, zc);
        const leg = new THREE.Mesh(legGeo, pal.silver);
        leg.position.set(sx * pitch * 0.5, 0, zc * 0.5);
        sub.add(arm, leg);
      }
      group.add(sub);
      return true;
    }

    case 'bridge_smd':
    case 'bridge_tht': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), pal.epoxyDark);
      body.position.set(0, 0, (spec.style === 'bridge_tht' ? 0.4 : 0.12) + H * 0.5);
      group.add(body);
      if (spec.style === 'bridge_smd') {
        const alongX = (spec.leadAxis ?? 'Y') === 'Y';
        const sub = new THREE.Group();
        if (!alongX) sub.rotation.z = Math.PI * 0.5;
        const bL = alongX ? L : W;
        const bW = alongX ? W : L;
        const span = spec.leadSpan ?? bW + 1.8;
        for (const lx of [-bL * 0.28, bL * 0.28]) {
          addGullWingLeadY(sub, pal.silver, lx, -1, 0.7, bW * 0.5, span * 0.5, H);
          addGullWingLeadY(sub, pal.silver, lx, 1, 0.7, bW * 0.5, span * 0.5, H);
        }
        group.add(sub);
      }
      return true;
    }

    // =========================================================================
    // LEDs (Chip, PLCC-2 3528, PLCC-4 5050 / WS2812B, THT 3mm / 5mm Dome)
    // =========================================================================
    case 'led_chip': {
      const capLen = Math.max(0.14, L * 0.2);
      const baseMat = pal.make(0xeeeef0, 0.5, 0.05);
      const lensMat = pal.make(ledLensColor(item), 0.22, 0.05, { transparent: true, opacity: 0.88 });
      const base = new THREE.Mesh(new THREE.BoxGeometry(L - capLen * 1.4, W * 0.94, H * 0.44), baseMat);
      base.position.set(0, 0, H * 0.22);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(L * 0.54, W * 0.76, H * 0.56), lensMat);
      lens.position.set(0, 0, H * 0.72);
      group.add(base, lens);

      const capGeo = new THREE.BoxGeometry(capLen, W, H * 0.48);
      for (const sx of [-1, 1]) {
        const c = new THREE.Mesh(capGeo, pal.silver);
        c.position.set(sx * (L * 0.5 - capLen * 0.5), 0, H * 0.24);
        group.add(c);
      }
      return true;
    }

    case 'led_3528':
    case 'led_5050': {
      const is5050 = spec.style === 'led_5050';
      const whiteMat = pal.make(0xeeefe9, 0.45, 0.04);
      const body = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), whiteMat);
      body.position.set(0, 0, H * 0.5);
      group.add(body);

      // Circular recessed phosphor/RGB reflector cup
      const cupR = Math.min(L, W) * 0.35;
      const cupColor = is5050 ? 0x262930 : 0xf0c243;
      const cup = new THREE.Mesh(
        new THREE.CylinderGeometry(cupR, cupR * 0.88, 0.16, 24),
        pal.make(cupColor, 0.24, 0.1)
      );
      cup.rotation.x = Math.PI * 0.5;
      cup.position.set(0, 0, H - 0.06);
      group.add(cup);

      if (is5050) {
        // 3 tiny RGB sub-dies inside cup + 4 side pads
        const dieCols = [0xe04848, 0x48c960, 0x3b82f6];
        dieCols.forEach((col, idx) => {
          const d = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.08), pal.make(col, 0.3, 0.1));
          d.position.set((idx - 1) * 0.65, 0, H + 0.02);
          group.add(d);
        });
        const padGeo = new THREE.BoxGeometry(0.35, 1.1, 0.24);
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            const p = new THREE.Mesh(padGeo, pal.silver);
            p.position.set(sx * (L * 0.5 + 0.1), sy * 1.55, 0.12);
            group.add(p);
          }
        }
      } else {
        const padGeo = new THREE.BoxGeometry(0.35, W * 0.72, 0.24);
        for (const sx of [-1, 1]) {
          const p = new THREE.Mesh(padGeo, pal.silver);
          p.position.set(sx * (L * 0.5 + 0.08), 0, 0.12);
          group.add(p);
        }
      }
      return true;
    }

    case 'led_tht': {
      const d = spec.diameter ?? 5.0;
      const r = d * 0.5;
      const lensMat = pal.make(ledLensColor(item), 0.14, 0.05, { transparent: true, opacity: 0.84 });
      const flange = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.16, r * 1.16, 1.0, 24), lensMat);
      flange.rotation.x = Math.PI * 0.5;
      flange.position.set(0, 0, 0.8);
      const barrelH = Math.max(1.5, H - r - 1.0);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(r, r, barrelH, 24), lensMat);
      barrel.rotation.x = Math.PI * 0.5;
      barrel.position.set(0, 0, 1.3 + barrelH * 0.5);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), lensMat);
      dome.rotation.x = Math.PI * 0.5;
      dome.position.set(0, 0, 1.3 + barrelH);
      group.add(flange, barrel, dome);
      return true;
    }

    // =========================================================================
    // IC PACKAGES (2-SIDED SOIC/TSSOP/MSOP, 4-SIDED LQFP/TQFP, 4-SIDED QFN, 2-SIDED DFN, BGA/LGA, DIP, RF MODULE)
    // =========================================================================
    case 'soic': {
      const leadAxis = spec.leadAxis ?? 'X';
      const bodyL = leadAxis === 'X' ? W : L;
      const bodyW = leadAxis === 'X' ? L : W;
      const span = spec.leadSpan ?? bodyW + 2.0;
      const signalPins = spec.signalPins ?? Math.max(4, item.pins);
      const perSide = Math.max(2, Math.floor(signalPins / 2));

      const sub = new THREE.Group();
      // Canonical sub-group places leads on -Y/+Y (distributed along X = bodyL).
      // When leadAxis === 'X' (leads on -X/+X), rotate by +PI/2!
      if (leadAxis === 'X') {
        sub.rotation.z = Math.PI * 0.5;
      }

      const body = new THREE.Mesh(new THREE.BoxGeometry(bodyL, bodyW, H * 0.84), pal.epoxyDark);
      body.position.set(0, 0, 0.1 + H * 0.42);
      const bevel = new THREE.Mesh(new THREE.BoxGeometry(bodyL * 0.93, bodyW * 0.91, H * 0.1), pal.epoxyDark);
      bevel.position.set(0, 0, 0.1 + H * 0.87);
      sub.add(body, bevel);

      const pitch = spec.pitch ?? Math.max(0.4, (bodyL * 0.82) / Math.max(1, perSide - 1));
      const leadW = Math.min(0.46, Math.max(0.16, pitch * 0.42));
      for (let i = 0; i < perSide; i++) {
        const lx = (i - (perSide - 1) * 0.5) * pitch;
        addGullWingLeadY(sub, pal.silver, lx, -1, leadW, bodyW * 0.5, span * 0.5, H);
        addGullWingLeadY(sub, pal.silver, lx, 1, leadW, bodyW * 0.5, span * 0.5, H);
      }

      group.add(sub);
      return true;
    }

    case 'qfp': {
      const signalPins = spec.signalPins ?? Math.max(32, item.pins);
      const perSide = Math.max(4, Math.min(44, Math.floor(signalPins / 4)));
      const spanX = spec.leadSpan ?? L + 2.0;
      const spanY = (spec.leadSpan ?? W + 2.0) * (W / Math.max(0.1, L));

      const body = new THREE.Mesh(new THREE.BoxGeometry(L, W, H * 0.84), pal.epoxyDark);
      body.position.set(0, 0, 0.1 + H * 0.42);
      const topCap = new THREE.Mesh(new THREE.BoxGeometry(L * 0.92, W * 0.92, H * 0.1), pal.epoxyDark);
      topCap.position.set(0, 0, 0.1 + H * 0.87);
      group.add(body, topCap);

      // Leads on ALL 4 sides using 2 perpendicular gull-wing passes
      const pitchX = (L * 0.8) / Math.max(1, perSide - 1);
      const leadW = Math.min(0.36, Math.max(0.14, pitchX * 0.42));
      for (let i = 0; i < perSide; i++) {
        const off = (i - (perSide - 1) * 0.5) * pitchX;
        addGullWingLeadY(group, pal.silver, off, -1, leadW, W * 0.5, spanY * 0.5, H);
        addGullWingLeadY(group, pal.silver, off, 1, leadW, W * 0.5, spanY * 0.5, H);
      }

      const sideGroup = new THREE.Group();
      sideGroup.rotation.z = Math.PI * 0.5;
      const pitchY = (W * 0.8) / Math.max(1, perSide - 1);
      for (let i = 0; i < perSide; i++) {
        const off = (i - (perSide - 1) * 0.5) * pitchY;
        addGullWingLeadY(sideGroup, pal.silver, off, -1, leadW, L * 0.5, spanX * 0.5, H);
        addGullWingLeadY(sideGroup, pal.silver, off, 1, leadW, L * 0.5, spanX * 0.5, H);
      }
      group.add(sideGroup);
      return true;
    }

    case 'qfn': {
      const signalPins = spec.signalPins ?? Math.max(8, item.pins);
      const perSide = Math.max(2, Math.min(26, Math.floor(signalPins / 4)));
      const body = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), pal.epoxyDark);
      body.position.set(0, 0, H * 0.5);
      group.add(body);

      const padH = Math.min(0.22, H * 0.3);
      const padW = Math.max(0.12, Math.min(0.32, (Math.min(L, W) * 0.78) / (perSide * 1.9)));
      const pGeoX = new THREE.BoxGeometry(padW, 0.14, padH);
      const pGeoY = new THREE.BoxGeometry(0.14, padW, padH);

      for (let i = 0; i < perSide; i++) {
        const t = perSide > 1 ? i / (perSide - 1) - 0.5 : 0;
        const ox = t * L * 0.78;
        const oy = t * W * 0.78;
        for (const sgn of [-1, 1]) {
          const pTB = new THREE.Mesh(pGeoX, pal.silver);
          pTB.position.set(ox, sgn * (W * 0.5 + 0.015), padH * 0.5);
          const pLR = new THREE.Mesh(pGeoY, pal.silver);
          pLR.position.set(sgn * (L * 0.5 + 0.015), oy, padH * 0.5);
          group.add(pTB, pLR);
        }
      }
      return true;
    }

    case 'dfn': {
      const signalPins = spec.signalPins ?? Math.max(4, item.pins);
      const perSide = Math.max(2, Math.min(16, Math.floor(signalPins / 2)));
      const leadAxis = spec.leadAxis ?? 'X';
      const body = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), pal.epoxyDark);
      body.position.set(0, 0, H * 0.5);
      group.add(body);

      const padH = Math.min(0.22, H * 0.32);
      const rowLen = leadAxis === 'X' ? W : L;
      const padW = Math.max(0.14, Math.min(0.45, (rowLen * 0.76) / (perSide * 1.8)));
      const pGeo = new THREE.BoxGeometry(
        leadAxis === 'X' ? 0.14 : padW,
        leadAxis === 'X' ? padW : 0.14,
        padH
      );

      for (let i = 0; i < perSide; i++) {
        const t = perSide > 1 ? i / (perSide - 1) - 0.5 : 0;
        const off = t * rowLen * 0.74;
        for (const sgn of [-1, 1]) {
          const p = new THREE.Mesh(pGeo, pal.silver);
          if (leadAxis === 'X') p.position.set(sgn * (L * 0.5 + 0.015), off, padH * 0.5);
          else p.position.set(off, sgn * (W * 0.5 + 0.015), padH * 0.5);
          group.add(p);
        }
      }
      return true;
    }

    case 'bga':
    case 'lga': {
      const subMat = pal.make(0x1b2621, 0.55, 0.08);
      const lift = spec.style === 'bga' ? 0.16 : 0.04;
      const subPlate = new THREE.Mesh(new THREE.BoxGeometry(L, W, H * 0.28), subMat);
      subPlate.position.set(0, 0, lift + H * 0.14);
      const topMold = new THREE.Mesh(new THREE.BoxGeometry(L * 0.96, W * 0.96, H * 0.72), pal.epoxyDark);
      topMold.position.set(0, 0, lift + H * 0.28 + H * 0.36);
      group.add(subPlate, topMold);

      if (spec.style === 'bga') {
        const gridN = Math.min(8, Math.max(3, Math.round(Math.sqrt(spec.signalPins ?? 16))));
        const ballR = Math.min(0.14, Math.min(L, W) / (gridN * 3.4));
        const bGeo = new THREE.SphereGeometry(ballR, 6, 5);
        for (let ix = 0; ix < gridN; ix++) {
          for (let iy = 0; iy < gridN; iy++) {
            // Draw perimeter rows of solder balls for realistic glance under package without excessive triangles
            if (ix > 0 && ix < gridN - 1 && iy > 0 && iy < gridN - 1) continue;
            const bx = ((ix / (gridN - 1)) - 0.5) * L * 0.82;
            const by = ((iy / (gridN - 1)) - 0.5) * W * 0.82;
            const ball = new THREE.Mesh(bGeo, pal.silver);
            ball.position.set(bx, by, ballR * 0.9);
            group.add(ball);
          }
        }
      }
      return true;
    }

    case 'dip': {
      const leadAxis = spec.leadAxis ?? 'X';
      const bodyL = leadAxis === 'X' ? W : L;
      const bodyW = leadAxis === 'X' ? L : W;
      const span = spec.leadSpan ?? 7.62;
      const signalPins = spec.signalPins ?? Math.max(8, item.pins);
      const perSide = Math.max(2, Math.floor(signalPins / 2));

      const sub = new THREE.Group();
      if (leadAxis === 'X') sub.rotation.z = Math.PI * 0.5;

      const body = new THREE.Mesh(new THREE.BoxGeometry(bodyL, bodyW, 3.1), pal.epoxyDark);
      body.position.set(0, 0, 0.5 + 1.55);
      sub.add(body);

      // Pin 1 semicircular notch at -X end
      const notch = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.2, 14), pal.cavityDark);
      notch.rotation.x = Math.PI * 0.5;
      notch.position.set(-bodyL * 0.5 + 0.1, 0, 3.55);
      sub.add(notch);

      const legGeo = new THREE.BoxGeometry(0.55, 0.28, 1.9);
      const shGeo = new THREE.BoxGeometry(0.85, Math.max(0.3, (span - bodyW) * 0.5 + 0.15), 0.35);
      for (let i = 0; i < perSide; i++) {
        const lx = (i - (perSide - 1) * 0.5) * 2.54;
        for (const sy of [-1, 1]) {
          const sh = new THREE.Mesh(shGeo, pal.silver);
          sh.position.set(lx, sy * (bodyW * 0.5 + (span - bodyW) * 0.25), 1.85);
          const leg = new THREE.Mesh(legGeo, pal.silver);
          leg.position.set(lx, sy * span * 0.5, 0.95);
          sub.add(sh, leg);
        }
      }
      group.add(sub);
      return true;
    }

    case 'rf_module': {
      const antEdge = spec.antennaEdge ?? (W >= L ? 'top' : 'right');
      const sideways = antEdge === 'left' || antEdge === 'right';
      const mW = sideways ? W : L;
      const mL = sideways ? L : W;

      // Rotate canonical +Y antenna axis to point directly toward spec.antennaEdge
      const sub = new THREE.Group();
      const antRot =
        antEdge === 'top'
          ? 0
          : antEdge === 'bottom'
            ? Math.PI
            : antEdge === 'left'
              ? Math.PI * 0.5
              : -Math.PI * 0.5;
      sub.rotation.z = antRot;

      const inner = new THREE.Group();
      inner.position.y = spec.edgeShift ?? 0;

      // Dark green-black carrier PCB substrate
      const carrierMat = pal.make(0x1b2b22, 0.54, 0.06);
      const pcb = new THREE.Mesh(new THREE.BoxGeometry(mW, mL, 0.8), carrierMat);
      pcb.position.set(0, 0, 0.4);
      inner.add(pcb);

      // Brushed stainless steel RF shield can covering bottom ~71% (or ~88% for Ra-02 / external antenna)
      const hasPcbAnt = spec.variant !== 'ra02' && spec.variant !== 'ext_ant';
      const shieldL = hasPcbAnt ? mL * 0.71 : mL * 0.88;
      const shieldH = Math.max(1.2, H - 0.8);
      const shield = new THREE.Mesh(new THREE.BoxGeometry(mW * 0.9, shieldL, shieldH), pal.steel);
      shield.position.set(0, -mL * 0.5 + shieldL * 0.5 + 0.55, 0.8 + shieldH * 0.5);
      inner.add(shield);

      // PCB meander gold antenna on unshielded +Y end
      if (hasPcbAnt) {
        const antBaseY = -mL * 0.5 + shieldL + 1.1;
        const antSpan = Math.max(2.0, mL * 0.5 - antBaseY - 0.6);
        const barGeo = new THREE.BoxGeometry(mW * 0.66, 0.48, 0.05);
        for (const f of [0.18, 0.52, 0.86]) {
          const bar = new THREE.Mesh(barGeo, pal.gold);
          bar.position.set(0, antBaseY + antSpan * f, 0.825);
          inner.add(bar);
        }
        const sideConnGeo = new THREE.BoxGeometry(0.48, antSpan * 0.36, 0.05);
        const c1 = new THREE.Mesh(sideConnGeo, pal.gold);
        c1.position.set(mW * 0.31, antBaseY + antSpan * 0.35, 0.825);
        const c2 = new THREE.Mesh(sideConnGeo, pal.gold);
        c2.position.set(-mW * 0.31, antBaseY + antSpan * 0.69, 0.825);
        inner.add(c1, c2);
      }

      // Castellated gold edge pads along left, right, and bottom (-Y) edges
      const sidePadCount = Math.max(8, Math.min(14, Math.round(shieldL / 1.25)));
      const cSideGeo = new THREE.BoxGeometry(0.42, 0.58, 0.78);
      for (let i = 0; i < sidePadCount; i++) {
        const py = -mL * 0.45 + (i / (sidePadCount - 1)) * (shieldL * 0.96);
        for (const sx of [-1, 1]) {
          const c = new THREE.Mesh(cSideGeo, pal.gold);
          c.position.set(sx * (mW * 0.5 - 0.1), py, 0.4);
          inner.add(c);
        }
      }
      const botPadCount = Math.max(6, Math.min(12, Math.round(mW / 1.35)));
      const cBotGeo = new THREE.BoxGeometry(0.58, 0.42, 0.78);
      for (let i = 0; i < botPadCount; i++) {
        const px = ((i / (botPadCount - 1)) - 0.5) * (mW * 0.78);
        const c = new THREE.Mesh(cBotGeo, pal.gold);
        c.position.set(px, -mL * 0.5 + 0.1, 0.4);
        inner.add(c);
      }

      sub.add(inner);
      group.add(sub);
      return true;
    }

    default:
      void edgeToRotZ;
      return false;
  }
}
