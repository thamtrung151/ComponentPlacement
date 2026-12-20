import * as THREE from 'three';
import type { ComponentItem } from '../../pcb/types';
import type { ComponentSpec } from '../footprintCatalog';
import {
  makeRoundedRectShape,
  type BuilderPalette,
} from './meshHelpers';

/**
 * Builds 3D meshes for Passives (Resistors, Shunts, Arrays, Capacitors, Trimmers, Fuses)
 * and Magnetic/Acoustic/Timing components (Inductors, Chokes, Transformers, Crystals, Buzzers).
 */
export function buildPassiveOrMagneticMesh(
  group: THREE.Group,
  item: ComponentItem,
  spec: ComponentSpec,
  pal: BuilderPalette
): boolean {
  const { length: L, width: W, height: H } = spec;

  switch (spec.style) {
    case 'res_chip': {
      const capLen = Math.max(0.14, Math.min(L * 0.25, 0.65));
      const bodyLen = Math.max(0.16, L - capLen * 1.85);
      const ceramicMat = pal.make(0xd6d2c8, 0.58, 0.04);
      const topMat = pal.make(0x1b1f24, 0.54, 0.08);

      const base = new THREE.Mesh(new THREE.BoxGeometry(bodyLen, W * 0.94, H * 0.45), ceramicMat);
      base.position.set(0, 0, H * 0.225);
      const top = new THREE.Mesh(new THREE.BoxGeometry(bodyLen, W * 0.95, H * 0.52), topMat);
      top.position.set(0, 0, H * 0.7);
      group.add(base, top);

      const capGeo = new THREE.BoxGeometry(capLen, W, H);
      const left = new THREE.Mesh(capGeo, pal.silver);
      left.position.set(-L * 0.5 + capLen * 0.5, 0, H * 0.5);
      const right = new THREE.Mesh(capGeo, pal.silver);
      right.position.set(L * 0.5 - capLen * 0.5, 0, H * 0.5);
      group.add(left, right);
      return true;
    }

    case 'res_shunt': {
      const capLen = Math.max(0.45, L * 0.26);
      const alloyMat = pal.make(0x2d3138, 0.42, 0.48);
      const center = new THREE.Mesh(
        new THREE.BoxGeometry(Math.max(0.4, L - capLen * 1.9), W * 0.98, H * 0.86),
        alloyMat
      );
      center.position.set(0, 0, H * 0.48);
      group.add(center);

      if (spec.variant === 'kelvin4') {
        const bigW = W * 0.54;
        const senseW = W * 0.24;
        const bigGeo = new THREE.BoxGeometry(capLen, bigW, H);
        const senseGeo = new THREE.BoxGeometry(capLen, senseW, H);
        for (const sx of [-1, 1]) {
          const b = new THREE.Mesh(bigGeo, pal.silver);
          b.position.set(sx * (L * 0.5 - capLen * 0.5), W * 0.5 - bigW * 0.5, H * 0.5);
          const s = new THREE.Mesh(senseGeo, pal.silver);
          s.position.set(sx * (L * 0.5 - capLen * 0.5), -W * 0.5 + senseW * 0.5, H * 0.5);
          group.add(b, s);
        }
      } else {
        const capGeo = new THREE.BoxGeometry(capLen, W, H);
        const left = new THREE.Mesh(capGeo, pal.silver);
        left.position.set(-L * 0.5 + capLen * 0.5, 0, H * 0.5);
        const right = new THREE.Mesh(capGeo, pal.silver);
        right.position.set(L * 0.5 - capLen * 0.5, 0, H * 0.5);
        group.add(left, right);
      }
      return true;
    }

    case 'res_array': {
      const cols = spec.cols ?? 4;
      const alongX = L >= W;
      const span = alongX ? L : W;
      const cross = alongX ? W : L;
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(alongX ? L : cross * 0.82, alongX ? cross * 0.82 : W, H * 0.94),
        pal.epoxyDark
      );
      body.position.set(0, 0, H * 0.47);
      group.add(body);

      const pitch = span / cols;
      const termLen = pitch * 0.52;
      const termCross = cross * 0.24;
      const tGeo = new THREE.BoxGeometry(
        alongX ? termLen : termCross,
        alongX ? termCross : termLen,
        H
      );
      for (let i = 0; i < cols; i++) {
        const off = (i - (cols - 1) * 0.5) * pitch;
        for (const sgn of [-1, 1]) {
          const t = new THREE.Mesh(tGeo, pal.silver);
          if (alongX) t.position.set(off, sgn * (cross * 0.5 - termCross * 0.5), H * 0.5);
          else t.position.set(sgn * (cross * 0.5 - termCross * 0.5), off, H * 0.5);
          group.add(t);
        }
      }
      return true;
    }

    case 'res_axial': {
      const d = spec.diameter ?? W;
      const pitch = spec.pitch ?? Math.max(L + 2.8, 7.62);
      const zc = d * 0.5 + 0.15;
      const bodyColor = spec.variant === 'blue' ? 0x3b77b3 : 0xd5b689;
      const bodyMat = pal.make(bodyColor, 0.46, 0.05);

      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.46, d * 0.46, L, 18), bodyMat);
      cyl.rotation.z = Math.PI * 0.5;
      cyl.position.set(0, 0, zc);
      group.add(cyl);

      // End bulges + subtle color bands
      const capGeo = new THREE.CylinderGeometry(d * 0.5, d * 0.5, L * 0.22, 18);
      capGeo.rotateZ(Math.PI * 0.5);
      for (const sx of [-1, 1]) {
        const c = new THREE.Mesh(capGeo, bodyMat);
        c.position.set(sx * L * 0.36, 0, zc);
        group.add(c);
      }
      const bandColors = [0x9e3226, 0x222222, 0xc87d20, 0xcba645];
      bandColors.forEach((col, i) => {
        const bMat = pal.make(col, 0.5, 0.05);
        const b = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.475, d * 0.475, L * 0.06, 18), bMat);
        b.rotation.z = Math.PI * 0.5;
        b.position.set((-0.26 + i * 0.17) * L, 0, zc);
        group.add(b);
      });

      // Bent wire leads
      const wireR = Math.max(0.22, d * 0.11);
      const armLen = Math.max(0.5, pitch * 0.5 - L * 0.5);
      const armGeo = new THREE.CylinderGeometry(wireR, wireR, armLen, 10);
      armGeo.rotateZ(Math.PI * 0.5);
      const legGeo = new THREE.CylinderGeometry(wireR, wireR, zc, 10);
      legGeo.rotateX(Math.PI * 0.5);
      for (const sx of [-1, 1]) {
        const arm = new THREE.Mesh(armGeo, pal.silver);
        arm.position.set(sx * (L * 0.5 + armLen * 0.5), 0, zc);
        const leg = new THREE.Mesh(legGeo, pal.silver);
        leg.position.set(sx * pitch * 0.5, 0, zc * 0.5);
        group.add(arm, leg);
      }
      return true;
    }

    case 'cap_mlcc': {
      const capLen = Math.max(0.14, Math.min(L * 0.25, 0.72));
      const bodyLen = Math.max(0.16, L - capLen * 1.75);
      const ceramicMat = pal.make(0xb38a5a, 0.36, 0.05);
      const body = new THREE.Mesh(new THREE.BoxGeometry(bodyLen, W * 0.96, H * 0.96), ceramicMat);
      body.position.set(0, 0, H * 0.48);
      group.add(body);

      const capGeo = new THREE.BoxGeometry(capLen, W, H);
      const left = new THREE.Mesh(capGeo, pal.silver);
      left.position.set(-L * 0.5 + capLen * 0.5, 0, H * 0.5);
      const right = new THREE.Mesh(capGeo, pal.silver);
      right.position.set(L * 0.5 - capLen * 0.5, 0, H * 0.5);
      group.add(left, right);
      return true;
    }

    case 'cap_tantalum': {
      const isBlack = spec.variant === 'black';
      const bodyMat = pal.make(isBlack ? 0x202328 : 0xd9a134, 0.48, 0.06);
      const barMat = pal.make(isBlack ? 0xdcdcdc : 0x5c3a12, 0.5, 0.08);
      const leadT = 0.14;
      const bodyH = Math.max(0.4, H - leadT);

      const body = new THREE.Mesh(new THREE.BoxGeometry(L * 0.92, W * 0.96, bodyH), bodyMat);
      body.position.set(0, 0, leadT + bodyH * 0.5);
      group.add(body);

      // Anode polarity bar at -X (standard Pin 1 end)
      const bar = new THREE.Mesh(new THREE.BoxGeometry(L * 0.14, W * 0.94, 0.04), barMat);
      bar.position.set(-L * 0.34, 0, H + 0.02);
      group.add(bar);

      // L-shaped folded silver leads on both ends
      const footW = W * 0.62;
      const footLen = L * 0.18;
      const footGeo = new THREE.BoxGeometry(footLen, footW, leadT);
      const riseGeo = new THREE.BoxGeometry(leadT, footW, bodyH * 0.55);
      for (const sx of [-1, 1]) {
        const foot = new THREE.Mesh(footGeo, pal.silver);
        foot.position.set(sx * (L * 0.5 - footLen * 0.5), 0, leadT * 0.5);
        const riser = new THREE.Mesh(riseGeo, pal.silver);
        riser.position.set(sx * (L * 0.5 - leadT * 0.5), 0, leadT + bodyH * 0.275);
        group.add(foot, riser);
      }
      return true;
    }

    case 'cap_elec_smd': {
      const d = spec.diameter ?? L * 0.94;
      const baseH = Math.min(1.1, Math.max(0.5, H * 0.11));
      const ch = L * 0.2;
      const hl = L * 0.5;
      const hw = W * 0.5;

      // Chamfered black baseplate (chamfers on -X cathode corners)
      const baseShape = new THREE.Shape();
      baseShape.moveTo(-hl + ch, -hw);
      baseShape.lineTo(hl, -hw);
      baseShape.lineTo(hl, hw);
      baseShape.lineTo(-hl + ch, hw);
      baseShape.lineTo(-hl, hw - ch);
      baseShape.lineTo(-hl, -hw + ch);
      baseShape.closePath();

      const baseGeo = new THREE.ExtrudeGeometry(baseShape, { depth: baseH, bevelEnabled: false });
      const baseMesh = new THREE.Mesh(baseGeo, pal.epoxyDark);
      group.add(baseMesh);

      // Two flat bent silver lead feet
      const footGeo = new THREE.BoxGeometry(L * 0.28, W * 0.16, 0.14);
      for (const sx of [-1, 1]) {
        const f = new THREE.Mesh(footGeo, pal.silver);
        f.position.set(sx * (hl - L * 0.1), 0, 0.07);
        group.add(f);
      }

      // Brushed silver aluminum cylindrical can
      const canH = Math.max(1.5, H - baseH);
      const canMat = pal.make(0xd4d9df, 0.26, 0.88);
      const can = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.5, d * 0.5, canH, 28), canMat);
      can.rotation.x = Math.PI * 0.5;
      can.position.set(0, 0, baseH + canH * 0.5);
      group.add(can);

      // Black cathode polarity crescent on -X half of top face
      const cShape = new THREE.Shape();
      const cr = d * 0.46;
      cShape.absarc(0, 0, cr, Math.PI * 0.65, Math.PI * 1.35, false);
      cShape.closePath();
      const crescent = new THREE.Mesh(new THREE.ShapeGeometry(cShape, 18), pal.cavityDark);
      crescent.position.set(0, 0, H + 0.02);
      group.add(crescent);
      return true;
    }

    case 'cap_elec_tht': {
      const d = spec.diameter ?? L;
      const pitch = spec.pitch ?? Math.max(2.0, d * 0.42);
      const sleeveMat = pal.make(0x1f4f82, 0.42, 0.12);
      const can = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.5, d * 0.5, H, 28), sleeveMat);
      can.rotation.x = Math.PI * 0.5;
      can.position.set(0, 0, H * 0.5 + 0.25);
      group.add(can);

      // Silver scored top disk
      const topDisc = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.43, d * 0.43, 0.08, 24), pal.silver);
      topDisc.rotation.x = Math.PI * 0.5;
      topDisc.position.set(0, 0, H + 0.26);
      group.add(topDisc);

      // White cathode stripe on -X side of sleeve
      const stripeMat = pal.make(0xe5e8ed, 0.5, 0.05);
      const stripe = new THREE.Mesh(
        new THREE.CylinderGeometry(d * 0.506, d * 0.506, H * 0.94, 10, 1, true, Math.PI * 0.85, Math.PI * 0.3),
        stripeMat
      );
      stripe.rotation.x = Math.PI * 0.5;
      stripe.position.set(0, 0, H * 0.5 + 0.25);
      group.add(stripe);

      // 2 radial pin stubs
      const pinGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.35, 8);
      pinGeo.rotateX(Math.PI * 0.5);
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(pinGeo, pal.silver);
        p.position.set(sx * pitch * 0.5, 0, 0.18);
        group.add(p);
      }
      return true;
    }

    case 'cap_disc': {
      const d = spec.diameter ?? L;
      const discMat = pal.make(0xc97d32, 0.45, 0.05);
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(d * 0.5, 20, 14), discMat);
      sphere.scale.set(1, Math.max(0.35, W / d), 1);
      sphere.position.set(0, 0, d * 0.5 + 1.0);
      group.add(sphere);

      const pitch = spec.pitch ?? 2.54;
      const pinGeo = new THREE.CylinderGeometry(0.25, 0.25, 1.3, 8);
      pinGeo.rotateX(Math.PI * 0.5);
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(pinGeo, pal.silver);
        p.position.set(sx * pitch * 0.5, 0, 0.65);
        group.add(p);
      }
      return true;
    }

    case 'cap_film_box': {
      const boxMat = pal.make(spec.variant === 'x2_yellow' ? 0xd6b635 : 0xc0292b, 0.46, 0.06);
      const box = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), boxMat);
      box.position.set(0, 0, H * 0.5 + 0.2);
      group.add(box);
      return true;
    }

    case 'trimmer_tht':
    case 'trimmer_smd': {
      const isTc33 = spec.variant === 'tc33';
      const bodyMat = pal.make(isTc33 ? 0xd4d0c5 : 0x1e62a6, 0.48, 0.08);
      const body = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), bodyMat);
      body.position.set(0, 0, H * 0.5);
      group.add(body);

      const screwR = Math.min(L, W) * (isTc33 ? 0.36 : 0.26);
      const screw = new THREE.Mesh(new THREE.CylinderGeometry(screwR, screwR, 0.35, 18), pal.gold);
      screw.rotation.x = Math.PI * 0.5;
      const offsetX = spec.variant === '3296' || spec.variant === '3224' ? -L * 0.26 : 0;
      screw.position.set(offsetX, 0, H + 0.14);
      group.add(screw);

      const slot = new THREE.Mesh(new THREE.BoxGeometry(screwR * 1.4, 0.28, 0.12), pal.cavityDark);
      slot.position.set(offsetX, 0, H + 0.31);
      group.add(slot);
      return true;
    }

    case 'fuse_pptc': {
      const capLen = L * 0.2;
      const polyMat = pal.make(0x52613e, 0.62, 0.06);
      const topMat = pal.make(0x23262b, 0.58, 0.08);
      const mid = new THREE.Mesh(new THREE.BoxGeometry(L - capLen * 1.8, W * 0.94, H * 0.55), polyMat);
      mid.position.set(0, 0, H * 0.48);
      const top = new THREE.Mesh(new THREE.BoxGeometry(L - capLen * 1.85, W * 0.95, H * 0.26), topMat);
      top.position.set(0, 0, H * 0.87);
      group.add(mid, top);
      const capGeo = new THREE.BoxGeometry(capLen, W, H);
      for (const sx of [-1, 1]) {
        const c = new THREE.Mesh(capGeo, pal.silver);
        c.position.set(sx * (L * 0.5 - capLen * 0.5), 0, H * 0.5);
        group.add(c);
      }
      return true;
    }

    case 'fuse_ceramic': {
      const capLen = 1.15;
      const bodyMat = pal.make(0xe8e4da, 0.5, 0.05);
      const body = new THREE.Mesh(new THREE.BoxGeometry(L - capLen * 1.9, W * 0.92, H * 0.92), bodyMat);
      body.position.set(0, 0, H * 0.48);
      group.add(body);
      const capGeo = new THREE.BoxGeometry(capLen, W, H);
      for (const sx of [-1, 1]) {
        const c = new THREE.Mesh(capGeo, pal.gold);
        c.position.set(sx * (L * 0.5 - capLen * 0.5), 0, H * 0.5);
        group.add(c);
      }
      return true;
    }

    // =========================================================================
    // INDUCTORS, CHOKES, TRANSFORMERS, CRYSTALS, BUZZERS
    // =========================================================================
    case 'ind_molded': {
      const alloyMat = pal.make(0x3a3f47, 0.68, 0.18);
      const bevel = Math.min(0.28, Math.min(L, W) * 0.045, H * 0.08);
      const shape = makeRoundedRectShape(L - bevel * 2, W - bevel * 2, Math.min(L, W) * 0.08);
      const bodyGeo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.2, H - bevel * 2),
        bevelEnabled: true,
        bevelThickness: bevel,
        bevelSize: bevel,
        bevelSegments: 2,
      });
      bodyGeo.translate(0, 0, bevel);
      const body = new THREE.Mesh(bodyGeo, alloyMat);
      group.add(body);

      // Wide flat silver wrap terminals along ±X ends (or along longer axis)
      const alongX = L >= W;
      const tLen = (alongX ? L : W) * 0.2;
      const tW = (alongX ? W : L) * 0.52;
      const tH = Math.min(H * 0.44, Math.max(0.35, H * 0.36));
      const tGeo = new THREE.BoxGeometry(alongX ? tLen : tW, alongX ? tW : tLen, tH);
      for (const sgn of [-1, 1]) {
        const term = new THREE.Mesh(tGeo, pal.silver);
        if (alongX) term.position.set(sgn * (L * 0.5 - tLen * 0.42), 0, tH * 0.5);
        else term.position.set(0, sgn * (W * 0.5 - tLen * 0.42), tH * 0.5);
        group.add(term);
      }
      return true;
    }

    case 'ind_cdrh': {
      const ferriteMat = pal.make(0x282c33, 0.62, 0.16);
      const coreMat = pal.make(0x1f2228, 0.56, 0.18);
      const copperMat = pal.make(0xb87033, 0.32, 0.78);
      const minSide = Math.min(L, W);
      const baseH = H * 0.14;

      const base = new THREE.Mesh(new THREE.BoxGeometry(L, W, baseH), pal.epoxyDark);
      base.position.set(0, 0, baseH * 0.5);
      group.add(base);

      // Outer square ferrite shield wall with circular hole
      const outer = makeRoundedRectShape(L * 0.98, W * 0.98, minSide * 0.12);
      const hole = new THREE.Path();
      hole.absarc(0, 0, minSide * 0.38, 0, Math.PI * 2, true);
      outer.holes.push(hole);
      const shieldGeo = new THREE.ExtrudeGeometry(outer, { depth: H - baseH, bevelEnabled: false });
      shieldGeo.translate(0, 0, baseH);
      group.add(new THREE.Mesh(shieldGeo, ferriteMat));

      // Copper winding glimpse ring
      const coil = new THREE.Mesh(
        new THREE.CylinderGeometry(minSide * 0.355, minSide * 0.355, (H - baseH) * 0.7, 22),
        copperMat
      );
      coil.rotation.x = Math.PI * 0.5;
      coil.position.set(0, 0, baseH + (H - baseH) * 0.42);
      group.add(coil);

      // Round dark ferrite drum core top
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(minSide * 0.31, minSide * 0.31, (H - baseH) * 0.98, 22),
        coreMat
      );
      core.rotation.x = Math.PI * 0.5;
      core.position.set(0, 0, baseH + (H - baseH) * 0.49);
      group.add(core);

      // Bottom tabs
      const tabGeo = new THREE.BoxGeometry(L * 0.22, W * 0.48, baseH * 1.15);
      for (const sx of [-1, 1]) {
        const tab = new THREE.Mesh(tabGeo, pal.silver);
        tab.position.set(sx * (L * 0.5 - L * 0.1), 0, baseH * 0.57);
        group.add(tab);
      }
      return true;
    }

    case 'ind_nr': {
      const ferriteMat = pal.make(0x262930, 0.65, 0.15);
      const resinMat = pal.make(0x322925, 0.38, 0.12);
      const core = new THREE.Mesh(new THREE.BoxGeometry(L * 0.94, W * 0.94, H * 0.96), ferriteMat);
      core.position.set(0, 0, H * 0.48);
      const resin = new THREE.Mesh(new THREE.BoxGeometry(L, W, H * 0.6), resinMat);
      resin.position.set(0, 0, H * 0.46);
      group.add(core, resin);
      const tabGeo = new THREE.BoxGeometry(L * 0.24, W * 0.82, Math.max(0.16, H * 0.16));
      for (const sx of [-1, 1]) {
        const t = new THREE.Mesh(tabGeo, pal.silver);
        t.position.set(sx * (L * 0.5 - L * 0.12), 0, Math.max(0.08, H * 0.08));
        group.add(t);
      }
      return true;
    }

    case 'ind_drum_open': {
      const ferriteMat = pal.make(0x292d34, 0.6, 0.16);
      const copperMat = pal.make(0xbc7434, 0.28, 0.8);
      const r = Math.min(L, W) * 0.47;
      const flH = H * 0.18;

      const botFlange = new THREE.Mesh(new THREE.CylinderGeometry(r, r, flH, 24), ferriteMat);
      botFlange.rotation.x = Math.PI * 0.5;
      botFlange.position.set(0, 0, flH * 0.5);

      const topFlange = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, flH, 24), ferriteMat);
      topFlange.rotation.x = Math.PI * 0.5;
      topFlange.position.set(0, 0, H - flH * 0.5);

      const coil = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r * 0.82, H - flH * 2, 24), copperMat);
      coil.rotation.x = Math.PI * 0.5;
      coil.position.set(0, 0, H * 0.5);
      group.add(botFlange, topFlange, coil);

      const tabGeo = new THREE.BoxGeometry(L * 0.26, W * 0.45, flH * 0.9);
      for (const sx of [-1, 1]) {
        const t = new THREE.Mesh(tabGeo, pal.silver);
        t.position.set(sx * (L * 0.5 - L * 0.13), 0, flH * 0.45);
        group.add(t);
      }
      return true;
    }

    case 'ind_chip_bead': {
      const capLen = Math.max(0.18, L * 0.22);
      const bodyMat = pal.make(spec.variant === 'bead' ? 0x25282e : 0x333c48, 0.56, 0.16);
      const body = new THREE.Mesh(new THREE.BoxGeometry(L - capLen * 1.8, W * 0.96, H * 0.96), bodyMat);
      body.position.set(0, 0, H * 0.48);
      group.add(body);
      const capGeo = new THREE.BoxGeometry(capLen, W, H);
      for (const sx of [-1, 1]) {
        const c = new THREE.Mesh(capGeo, pal.silver);
        c.position.set(sx * (L * 0.5 - capLen * 0.5), 0, H * 0.5);
        group.add(c);
      }
      return true;
    }

    case 'cmc_4p': {
      const ferriteMat = pal.make(0x282c33, 0.62, 0.16);
      const copperMat = pal.make(0xb87333, 0.3, 0.8);
      const core = new THREE.Mesh(new THREE.BoxGeometry(L * 0.82, W * 0.88, H * 0.78), ferriteMat);
      core.position.set(0, 0, H * 0.42);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(L * 0.94, W * 0.94, H * 0.2), pal.epoxyDark);
      cap.position.set(0, 0, H * 0.9);
      const coil = new THREE.Mesh(new THREE.BoxGeometry(L * 0.56, W * 0.92, H * 0.44), copperMat);
      coil.position.set(0, 0, H * 0.44);
      group.add(core, coil, cap);

      const padGeo = new THREE.BoxGeometry(L * 0.2, W * 0.28, H * 0.26);
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const p = new THREE.Mesh(padGeo, pal.silver);
          p.position.set(sx * (L * 0.5 - L * 0.1), sy * W * 0.34, H * 0.13);
          group.add(p);
        }
      }
      return true;
    }

    case 'ind_toroid': {
      const od = spec.diameter ?? L;
      const coreMat = pal.make(0xd4b13f, 0.55, 0.08);
      const copperMat = pal.make(0xb87333, 0.28, 0.82);
      const torus = new THREE.Mesh(new THREE.TorusGeometry(od * 0.34, od * 0.15, 14, 28), coreMat);
      torus.position.set(0, 0, H * 0.5);
      group.add(torus);
      // Copper coil turns around torus
      const turns = 14;
      const turnGeo = new THREE.TorusGeometry(od * 0.165, od * 0.028, 8, 12);
      for (let i = 0; i < turns; i++) {
        const a = (i / turns) * Math.PI * 2;
        const t = new THREE.Mesh(turnGeo, copperMat);
        t.position.set(Math.cos(a) * od * 0.34, Math.sin(a) * od * 0.34, H * 0.5);
        t.rotation.z = a;
        t.rotation.x = Math.PI * 0.5;
        group.add(t);
      }
      return true;
    }

    case 'ind_radial': {
      const d = spec.diameter ?? L;
      const sleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(d * 0.5, d * 0.5, H * 0.9, 24),
        pal.epoxyDark
      );
      sleeve.rotation.x = Math.PI * 0.5;
      sleeve.position.set(0, 0, H * 0.5);
      group.add(sleeve);
      return true;
    }

    case 'transformer': {
      const tapeMat = pal.make(0xdba524, 0.5, 0.08);
      const coreMat = pal.make(0x282b30, 0.64, 0.15);
      const base = new THREE.Mesh(new THREE.BoxGeometry(L, W, H * 0.16), pal.epoxyDark);
      base.position.set(0, 0, H * 0.08);
      const bobbin = new THREE.Mesh(new THREE.BoxGeometry(L * 0.72, W * 0.78, H * 0.72), tapeMat);
      bobbin.position.set(0, 0, H * 0.52);
      const core = new THREE.Mesh(new THREE.BoxGeometry(L * 0.94, W * 0.42, H * 0.84), coreMat);
      core.position.set(0, 0, H * 0.56);
      group.add(base, bobbin, core);
      return true;
    }

    case 'xtal_smd': {
      const baseMat = pal.make(0x262930, 0.62, 0.12);
      const base = new THREE.Mesh(new THREE.BoxGeometry(L, W, H * 0.44), baseMat);
      base.position.set(0, 0, H * 0.22);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(L * 0.9, W * 0.88, H * 0.56), pal.steel);
      lid.position.set(0, 0, H * 0.72);
      group.add(base, lid);

      if ((spec.signalPins ?? 4) <= 2) {
        const gGeo = new THREE.BoxGeometry(L * 0.22, W * 0.96, H * 0.46);
        for (const sx of [-1, 1]) {
          const g = new THREE.Mesh(gGeo, pal.gold);
          g.position.set(sx * (L * 0.5 - L * 0.11), 0, H * 0.23);
          group.add(g);
        }
      } else {
        const cGeo = new THREE.BoxGeometry(L * 0.26, W * 0.28, H * 0.46);
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            const c = new THREE.Mesh(cGeo, pal.gold);
            c.position.set(sx * (L * 0.5 - L * 0.13), sy * (W * 0.5 - W * 0.14), H * 0.23);
            group.add(c);
          }
        }
      }
      return true;
    }

    case 'xtal_hc49': {
      const alongX = L >= W;
      const sL = alongX ? L : W;
      const sW = alongX ? W : L;
      const sub = new THREE.Group();
      if (!alongX) sub.rotation.z = Math.PI * 0.5;

      const flangeShape = makeRoundedRectShape(sL, sW, sW * 0.48);
      const flangeGeo = new THREE.ExtrudeGeometry(flangeShape, { depth: H * 0.15, bevelEnabled: false });
      const canShape = makeRoundedRectShape(sL * 0.88, sW * 0.84, sW * 0.42);
      const canGeo = new THREE.ExtrudeGeometry(canShape, {
        depth: H * 0.8,
        bevelEnabled: true,
        bevelSize: 0.14,
        bevelThickness: 0.14,
        bevelSegments: 2,
      });
      canGeo.translate(0, 0, H * 0.15);
      sub.add(new THREE.Mesh(flangeGeo, pal.steel), new THREE.Mesh(canGeo, pal.steel));

      if (spec.variant === 'smd') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(sL * 0.96, sW * 0.92, 0.25), pal.epoxyDark);
        base.position.set(0, 0, 0.125);
        sub.add(base);
      }
      group.add(sub);
      return true;
    }

    case 'xtal_cyl': {
      const d = spec.diameter ?? Math.min(L, W);
      const len = Math.max(L, W);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.5, d * 0.5, len, 20), pal.steel);
      if (L >= W) cyl.rotation.z = Math.PI * 0.5;
      cyl.position.set(0, 0, d * 0.5 + 0.1);
      group.add(cyl);
      return true;
    }

    case 'resonator_3p': {
      const baseMat = pal.make(0xcfc7b4, 0.62, 0.06);
      const base = new THREE.Mesh(new THREE.BoxGeometry(L, W, H * 0.45), baseMat);
      base.position.set(0, 0, H * 0.225);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(L * 0.92, W * 0.9, H * 0.55), pal.steel);
      lid.position.set(0, 0, H * 0.725);
      group.add(base, lid);

      const alongX = L >= W;
      const span = alongX ? L : W;
      const cross = alongX ? W : L;
      const pGeo = new THREE.BoxGeometry(alongX ? span * 0.16 : cross * 1.02, alongX ? cross * 1.02 : span * 0.16, H * 0.48);
      for (const f of [-0.36, 0, 0.36]) {
        const p = new THREE.Mesh(pGeo, pal.silver);
        p.position.set(alongX ? f * span : 0, alongX ? 0 : f * span, H * 0.24);
        group.add(p);
      }
      return true;
    }

    case 'buzzer_smd': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), pal.epoxyDark);
      body.position.set(0, 0, H * 0.5);
      const portR = Math.min(L, W) * 0.16;
      const port = new THREE.Mesh(new THREE.CylinderGeometry(portR, portR, 0.18, 20), pal.cavityDark);
      port.rotation.x = Math.PI * 0.5;
      port.position.set(0, 0, H - 0.06);
      const piezo = new THREE.Mesh(new THREE.CircleGeometry(portR * 0.75, 16), pal.gold);
      piezo.position.set(0, 0, H - 0.02);
      group.add(body, port, piezo);
      return true;
    }

    case 'buzzer_tht': {
      const d = spec.diameter ?? L;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.5, d * 0.5, H, 28), pal.epoxyDark);
      body.rotation.x = Math.PI * 0.5;
      body.position.set(0, 0, H * 0.5);
      const portR = d * 0.17;
      const port = new THREE.Mesh(new THREE.CylinderGeometry(portR, portR, 0.25, 20), pal.cavityDark);
      port.rotation.x = Math.PI * 0.5;
      port.position.set(0, 0, H - 0.08);
      group.add(body, port);
      return true;
    }

    default:
      void item;
      return false;
  }
}
