import * as THREE from 'three';
import type { ComponentItem } from '../../pcb/types';
import type { ComponentSpec } from '../footprintCatalog';
import {
  edgeToRotZ,
  makeRoundedRectHole,
  makeRoundedRectShape,
  type BuilderPalette,
} from './meshHelpers';

/** Creates an Amass XT30/XT60/XT90 D-keyed housing outer + hollow cavity shape centered at (0, 0). */
function makeXtKeyedExtrusion(
  spanW: number,
  thick: number,
  depth: number,
  wall: number
): { outerGeo: THREE.ExtrudeGeometry; baseGeo: THREE.ExtrudeGeometry } {
  const hw = spanW * 0.5;
  const ht = thick * 0.5;
  const bev = Math.min(ht * 0.52, spanW * 0.14);

  const buildDShape = (w2: number, t2: number, b: number): THREE.Shape => {
    const s = new THREE.Shape();
    // +X end is flat 90° (+ pole), -X end has 45° D-key bevels (- pole)
    s.moveTo(-w2 + b, -t2);
    s.lineTo(w2, -t2);
    s.lineTo(w2, t2);
    s.lineTo(-w2 + b, t2);
    s.lineTo(-w2, t2 - b);
    s.lineTo(-w2, -t2 + b);
    s.closePath();
    return s;
  };

  const buildDHole = (w2: number, t2: number, b: number): THREE.Path => {
    const p = new THREE.Path();
    p.moveTo(-w2 + b, -t2);
    p.lineTo(-w2, -t2 + b);
    p.lineTo(-w2, t2 - b);
    p.lineTo(-w2 + b, t2);
    p.lineTo(w2, t2);
    p.lineTo(w2, -t2);
    p.closePath();
    return p;
  };

  const outerShape = buildDShape(hw, ht, bev);
  outerShape.holes.push(buildDHole(hw - wall, ht - wall, Math.max(0.3, bev - wall * 0.4)));
  const outerGeo = new THREE.ExtrudeGeometry(outerShape, { depth: depth * 0.62, bevelEnabled: false });
  outerGeo.translate(0, 0, depth * 0.38);

  const baseShape = buildDShape(hw, ht, bev);
  const baseGeo = new THREE.ExtrudeGeometry(baseShape, { depth: depth * 0.4, bevelEnabled: false });

  return { outerGeo, baseGeo };
}

/**
 * Builds 3D meshes for ALL Connectors (USB, XT30/60/90, DC Jack, Screw Terminals, JST,
 * Pin Headers/Sockets, FPC, MicroSD, Audio, RJ45, SMA, U.FL, B2B) and
 * Mechanical Switches / Rotary Encoders / Coin Cell Holders.
 */
export function buildConnectorOrSwitchMesh(
  group: THREE.Group,
  item: ComponentItem,
  spec: ComponentSpec,
  pal: BuilderPalette
): boolean {
  const { length: L, width: W, height: H } = spec;

  switch (spec.style) {
    // =========================================================================
    // USB CONNECTORS (USB-C, Micro-USB, Mini-USB, USB-A)
    // =========================================================================
    case 'usb_c':
    case 'usb_c_v': {
      if (spec.style === 'usb_c_v') {
        const sW = 8.94;
        const sT = 3.26;
        const outer = makeRoundedRectShape(sW, sT, sT * 0.46);
        outer.holes.push(makeRoundedRectHole(sW - 0.65, sT - 0.65, (sT - 0.65) * 0.46));
        const shellGeo = new THREE.ExtrudeGeometry(outer, { depth: H, bevelEnabled: false });
        const tongue = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.72, H * 0.76), pal.epoxyDark);
        tongue.position.set(0, 0, H * 0.56);
        const floor = new THREE.Mesh(new THREE.BoxGeometry(sW - 0.7, sT - 0.7, 0.6), pal.cavityDark);
        floor.position.set(0, 0, 0.3);
        group.add(new THREE.Mesh(shellGeo, pal.steel), floor, tongue);
        return true;
      }

      // Horizontal USB-C receptacle oriented with front oval opening toward spec.frontEdge
      const sub = new THREE.Group();
      sub.rotation.z = edgeToRotZ(spec.frontEdge);

      const inner = new THREE.Group();
      inner.position.y = spec.edgeShift ?? 0;

      const sW = 8.94;
      const sD = 7.35;
      const sH = 3.22;
      const outer = makeRoundedRectShape(sW, sH, sH * 0.46);
      outer.holes.push(makeRoundedRectHole(sW - 0.65, sH - 0.65, (sH - 0.65) * 0.46));
      // Extrude along Z then rotate so open front faces -Y
      const shellGeo = new THREE.ExtrudeGeometry(outer, { depth: sD * 0.92, bevelEnabled: false });
      shellGeo.rotateX(Math.PI * 0.5);
      const shell = new THREE.Mesh(shellGeo, pal.steel);
      shell.position.set(0, sD * 0.44, sH * 0.5);
      inner.add(shell);

      // Rear metallic closure wall + inner dark cavity backdrop
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(sW - 0.3, 0.55, sH - 0.3), pal.steel);
      backWall.position.set(0, sD * 0.42, sH * 0.5);
      const innerBack = new THREE.Mesh(new THREE.BoxGeometry(sW - 0.72, 0.25, sH - 0.72), pal.cavityDark);
      innerBack.position.set(0, sD * 0.32, sH * 0.5);
      inner.add(backWall, innerBack);

      // Horizontal central contact tongue with subtle gold contact strip
      const tongue = new THREE.Mesh(new THREE.BoxGeometry(6.65, 4.6, 0.68), pal.epoxyDark);
      tongue.position.set(0, 0.0, sH * 0.5);
      const contacts = new THREE.Mesh(new THREE.BoxGeometry(5.8, 3.8, 0.74), pal.gold);
      contacts.position.set(0, -0.2, sH * 0.5);
      inner.add(tongue, contacts);

      // 4 side shield tabs + rear SMD pin row
      const tabGeo = new THREE.BoxGeometry(0.42, 1.3, 0.65);
      for (const sx of [-1, 1]) {
        for (const sy of [-0.24, 0.24]) {
          const tab = new THREE.Mesh(tabGeo, pal.steel);
          tab.position.set(sx * (sW * 0.5 + 0.08), sy * sD, 0.32);
          inner.add(tab);
        }
      }
      const pinRow = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.45, 0.2), pal.silver);
      pinRow.position.set(0, sD * 0.48, 0.1);
      inner.add(pinRow);

      sub.add(inner);
      group.add(sub);
      return true;
    }

    case 'usb_micro':
    case 'usb_mini':
    case 'usb_a': {
      const sub = new THREE.Group();
      sub.rotation.z = edgeToRotZ(spec.frontEdge);

      const inner = new THREE.Group();
      inner.position.y = spec.edgeShift ?? 0;

      const sideways = spec.frontEdge === 'left' || spec.frontEdge === 'right';
      const sW = sideways ? W : L;
      const sD = sideways ? L : W;
      const t = spec.style === 'usb_a' ? 0.52 : 0.34;

      const outer = makeRoundedRectShape(sW, H, spec.style === 'usb_a' ? 0.25 : 0.55);
      outer.holes.push(makeRoundedRectHole(sW - t * 2, H - t * 2, spec.style === 'usb_a' ? 0.12 : 0.35));
      const shellGeo = new THREE.ExtrudeGeometry(outer, { depth: sD, bevelEnabled: false });
      shellGeo.rotateX(Math.PI * 0.5);
      const shell = new THREE.Mesh(shellGeo, pal.steel);
      shell.position.set(0, sD * 0.5, H * 0.5);
      inner.add(shell);

      const back = new THREE.Mesh(new THREE.BoxGeometry(sW - 0.2, 0.5, H - 0.2), pal.cavityDark);
      back.position.set(0, sD * 0.44, H * 0.5);
      inner.add(back);

      const tongueColor =
        spec.style === 'usb_a'
          ? spec.variant === 'blue'
            ? 0x1e5ec4
            : spec.variant === 'black'
              ? 0x1f2226
              : 0xe8e5dc
          : 0x1f2226;
      const tongue = new THREE.Mesh(
        new THREE.BoxGeometry(sW * 0.78, sD * 0.66, spec.style === 'usb_a' ? 1.85 : 0.55),
        pal.make(tongueColor, 0.48, 0.05)
      );
      tongue.position.set(0, 0.15, spec.style === 'usb_a' ? H * 0.64 : H * 0.52);
      inner.add(tongue);

      sub.add(inner);
      group.add(sub);
      return true;
    }

    // =========================================================================
    // AMASS XT30 / XT60 / XT90 & HIGH-CURRENT RC POWER CONNECTORS
    // =========================================================================
    case 'xt_v':
    case 'xt_h': {
      const yellowMat = pal.make(0xe5b622, 0.45, 0.05);
      const is90 = spec.variant === 'XT90';
      const is60 = spec.variant === 'XT60';
      const spanW = is90 ? 21.0 : is60 ? 15.8 : 10.2;
      const thick = is90 ? 10.5 : is60 ? 8.1 : 5.2;
      const depth = is90 ? 22.0 : is60 ? 16.4 : 11.5;
      const wall = is90 ? 1.45 : is60 ? 1.15 : 0.85;
      const pinPitch = is90 ? 10.0 : is60 ? 7.2 : 5.0;
      const bulletR = is90 ? 2.25 : is60 ? 1.75 : 1.0;

      const { outerGeo, baseGeo } = makeXtKeyedExtrusion(spanW, thick, depth, wall);
      const xtBody = new THREE.Group();
      xtBody.add(
        new THREE.Mesh(baseGeo, yellowMat),
        new THREE.Mesh(outerGeo, yellowMat)
      );

      // Dark inner socket floor
      const floor = new THREE.Mesh(
        new THREE.BoxGeometry(spanW - wall * 2.2, thick - wall * 2.2, 0.4),
        pal.cavityDark
      );
      floor.position.set(0, 0, depth * 0.4);
      xtBody.add(floor);

      // Twin thick gold-plated brass bullet pins inside cavity
      const bulletH = depth * 0.52;
      const bulletGeo = new THREE.CylinderGeometry(bulletR, bulletR, bulletH, 18);
      bulletGeo.rotateX(Math.PI * 0.5);
      for (const sx of [-1, 1]) {
        const b = new THREE.Mesh(bulletGeo, pal.gold);
        b.position.set(sx * pinPitch * 0.5, 0, depth * 0.4 + bulletH * 0.5);
        xtBody.add(b);
      }

      if (spec.style === 'xt_v') {
        if (W > L) xtBody.rotation.z = Math.PI * 0.5;
        group.add(xtBody);
      } else {
        // Horizontal right-angle XT30PW / XT60PW / XT90PW facing outward toward spec.frontEdge
        const sub = new THREE.Group();
        sub.rotation.z = edgeToRotZ(spec.frontEdge);
        // Rotate xtBody so open +Z mating face points toward -Y
        xtBody.rotation.x = Math.PI * 0.5;
        xtBody.position.set(0, depth * 0.5, thick * 0.5 + 0.15);
        sub.add(xtBody);

        // Two gold right-angle legs entering PCB at rear
        const legGeo = new THREE.CylinderGeometry(bulletR * 0.65, bulletR * 0.65, thick * 0.55, 12);
        legGeo.rotateX(Math.PI * 0.5);
        for (const sx of [-1, 1]) {
          const leg = new THREE.Mesh(legGeo, pal.gold);
          leg.position.set(sx * pinPitch * 0.5, depth * 0.34, thick * 0.28);
          sub.add(leg);
        }
        group.add(sub);
      }
      return true;
    }

    case 'mr30':
    case 'mt60':
    case 'ec_conn': {
      const mat =
        spec.style === 'ec_conn'
          ? pal.make(0x1e5ca8, 0.46, 0.06)
          : pal.make(0xe5b622, 0.45, 0.05);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), mat);
      housing.position.set(0, 0, H * 0.5);
      const cav = new THREE.Mesh(new THREE.BoxGeometry(L * 0.78, W * 0.68, 0.4), pal.cavityDark);
      cav.position.set(0, 0, H - 0.1);
      group.add(housing, cav);
      const count = spec.style === 'ec_conn' ? 2 : 3;
      const bGeo = new THREE.CylinderGeometry(1.0, 1.0, H * 0.35, 14);
      bGeo.rotateX(Math.PI * 0.5);
      for (let i = 0; i < count; i++) {
        const bx = (i - (count - 1) * 0.5) * (L * 0.32);
        const b = new THREE.Mesh(bGeo, pal.gold);
        b.position.set(bx, 0, H * 0.8);
        group.add(b);
      }
      return true;
    }

    case 'powerpole': {
      const poles = spec.cols ?? 2;
      const pw = L / poles;
      const sub = new THREE.Group();
      sub.rotation.z = edgeToRotZ(spec.frontEdge);
      for (let i = 0; i < poles; i++) {
        const mat = pal.make(i % 2 === 0 ? 0xc92a2a : 0x1e2024, 0.48, 0.05);
        const box = new THREE.Mesh(new THREE.BoxGeometry(pw - 0.15, W, H), mat);
        box.position.set((i - (poles - 1) * 0.5) * pw, 0, H * 0.5);
        sub.add(box);
      }
      group.add(sub);
      return true;
    }

    case 'banana_pad': {
      if (spec.variant === 'jack') {
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, H, 20), pal.gold);
        cyl.rotation.x = Math.PI * 0.5;
        cyl.position.set(0, 0, H * 0.5);
        const bore = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.0, 0.4, 16), pal.cavityDark);
        bore.rotation.x = Math.PI * 0.5;
        bore.position.set(0, 0, H - 0.1);
        group.add(cyl, bore);
      } else {
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.35, 22), pal.gold);
        pad.rotation.x = Math.PI * 0.5;
        pad.position.set(0, 0, 0.175);
        group.add(pad);
      }
      return true;
    }

    // =========================================================================
    // DC BARREL JACK & SCREW TERMINAL BLOCKS
    // =========================================================================
    case 'dc_jack': {
      const sub = new THREE.Group();
      sub.rotation.z = edgeToRotZ(spec.frontEdge);
      const body = new THREE.Mesh(new THREE.BoxGeometry(9.0, 13.4, 11.0), pal.epoxyDark);
      body.position.set(0, 0.5, 5.5);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(4.0, 4.0, 2.0, 24), pal.epoxyDark);
      collar.position.set(0, -6.4, 6.2);
      const bore = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.5, 22), pal.cavityDark);
      bore.position.set(0, -7.2, 6.2);
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 3.2, 14), pal.steel);
      pin.position.set(0, -5.9, 6.2);
      sub.add(body, collar, bore, pin);
      group.add(sub);
      return true;
    }

    case 'screw_terminal': {
      const n = spec.cols ?? 2;
      const pitch = spec.pitch ?? 5.08;
      const alongX = L >= W;
      const tL = alongX ? L : W;
      const tW = alongX ? W : L;
      const tbMat = pal.make(spec.variant === 'blue' ? 0x1c5699 : 0x1f6f43, 0.48, 0.05);

      const sub = new THREE.Group();
      sub.position.set(spec.offsetX ?? 0, spec.offsetY ?? 0, 0);
      if (!alongX) sub.rotation.z = Math.PI * 0.5;

      const block = new THREE.Mesh(new THREE.BoxGeometry(tL, tW, H), tbMat);
      block.position.set(0, 0, H * 0.5);
      sub.add(block);

      const screwR = Math.min(pitch * 0.34, 1.85);
      const wellGeo = new THREE.CylinderGeometry(screwR * 1.12, screwR * 1.12, 0.25, 16);
      wellGeo.rotateX(Math.PI * 0.5);
      const headGeo = new THREE.CylinderGeometry(screwR, screwR, 0.42, 16);
      headGeo.rotateX(Math.PI * 0.5);
      const slotGeo = new THREE.BoxGeometry(screwR * 1.45, 0.32, 0.12);
      const entryGeo = new THREE.BoxGeometry(pitch * 0.58, 0.35, H * 0.36);

      for (let i = 0; i < n; i++) {
        const px = (i - (n - 1) * 0.5) * pitch;
        const well = new THREE.Mesh(wellGeo, pal.cavityDark);
        well.position.set(px, 0, H - 0.04);
        const head = new THREE.Mesh(headGeo, pal.steel);
        head.position.set(px, 0, H - 0.1);
        const slot = new THREE.Mesh(slotGeo, pal.cavityDark);
        slot.position.set(px, 0, H + 0.11);
        const entry = new THREE.Mesh(entryGeo, pal.cavityDark);
        entry.position.set(px, -tW * 0.5 - 0.02, H * 0.4);
        sub.add(well, head, slot, entry);
      }

      group.add(sub);
      return true;
    }

    // =========================================================================
    // JST SHROUDED WIRE-TO-BOARD CONNECTORS
    // =========================================================================
    case 'jst_v':
    case 'jst_ra': {
      const ivoryMat = pal.make(0xf0eee8, 0.46, 0.02);
      const n = spec.cols ?? Math.max(2, item.pins);
      const pitch = spec.pitch ?? 1.25;
      const alongX = L >= W;
      const jL = alongX ? L : W;
      const jW = alongX ? W : L;
      const wall = Math.max(0.42, Math.min(0.85, jW * 0.15));

      const sub = new THREE.Group();
      sub.position.set(spec.offsetX ?? 0, spec.offsetY ?? 0, 0);
      if (!alongX) sub.rotation.z = Math.PI * 0.5;

      const addCleanMesh = (mesh: THREE.Mesh): void => {
        // Let white nylon walls cast a grounded shadow onto the PCB, but never self-shadow the hollow interior black
        mesh.userData.noShadowReceive = true;
        sub.add(mesh);
      };

      if (spec.style === 'jst_v') {
        // Molded single-piece bright ivory PA66 nylon vertical shroud (NO black cavity floor!)
        const base = new THREE.Mesh(new THREE.BoxGeometry(jL, jW, H * 0.24), ivoryMat);
        base.position.set(0, 0, H * 0.12);
        const back = new THREE.Mesh(new THREE.BoxGeometry(jL, wall, H), ivoryMat);
        back.position.set(0, jW * 0.5 - wall * 0.5, H * 0.5);
        // Keyed front wall slightly lower with center polarization slot look
        const front = new THREE.Mesh(new THREE.BoxGeometry(jL, wall, H * 0.84), ivoryMat);
        front.position.set(0, -jW * 0.5 + wall * 0.5, H * 0.42);
        const endGeo = new THREE.BoxGeometry(wall, jW, H);
        const left = new THREE.Mesh(endGeo, ivoryMat);
        left.position.set(-jL * 0.5 + wall * 0.5, 0, H * 0.5);
        const right = new THREE.Mesh(endGeo, ivoryMat);
        right.position.set(jL * 0.5 - wall * 0.5, 0, H * 0.5);
        addCleanMesh(base);
        addCleanMesh(back);
        addCleanMesh(front);
        addCleanMesh(left);
        addCleanMesh(right);

        // Bright tin-plated silver square header pins (matches real JST-XH / PH / GH pins)
        const pinW = Math.min(0.64, Math.max(0.26, pitch * 0.26));
        const pinGeo = new THREE.BoxGeometry(pinW, pinW, H * 0.72);
        for (let i = 0; i < n; i++) {
          const px = (i - (n - 1) * 0.5) * pitch;
          const pin = new THREE.Mesh(pinGeo, pal.silver);
          pin.position.set(px, 0, H * 0.48);
          addCleanMesh(pin);
        }
      } else {
        // Right-angle side-entry hollow white shroud opening toward -Y
        const backWall = new THREE.Mesh(new THREE.BoxGeometry(jL, jW * 0.26, H), ivoryMat);
        backWall.position.set(0, jW * 0.37, H * 0.5);
        const botWall = new THREE.Mesh(new THREE.BoxGeometry(jL, jW, wall), ivoryMat);
        botWall.position.set(0, 0, wall * 0.5);
        const topWall = new THREE.Mesh(new THREE.BoxGeometry(jL, jW, wall), ivoryMat);
        topWall.position.set(0, 0, H - wall * 0.5);
        const sideGeo = new THREE.BoxGeometry(wall, jW, H);
        const left = new THREE.Mesh(sideGeo, ivoryMat);
        left.position.set(-jL * 0.5 + wall * 0.5, 0, H * 0.5);
        const right = new THREE.Mesh(sideGeo, ivoryMat);
        right.position.set(jL * 0.5 - wall * 0.5, 0, H * 0.5);
        addCleanMesh(backWall);
        addCleanMesh(botWall);
        addCleanMesh(topWall);
        addCleanMesh(left);
        addCleanMesh(right);

        const pinW = Math.min(0.62, Math.max(0.24, pitch * 0.26));
        const pinGeo = new THREE.BoxGeometry(pinW, jW * 0.68, pinW);
        for (let i = 0; i < n; i++) {
          const px = (i - (n - 1) * 0.5) * pitch;
          const pin = new THREE.Mesh(pinGeo, pal.silver);
          pin.position.set(px, -jW * 0.08, H * 0.48);
          addCleanMesh(pin);
        }
      }
      group.add(sub);
      return true;
    }

    // =========================================================================
    // PIN HEADERS & PIN SOCKETS (2.54 / 2.0 / 1.27 mm)
    // =========================================================================
    case 'pin_header_v':
    case 'pin_header_ra':
    case 'pin_socket_v':
    case 'pin_socket_ra': {
      const rows = spec.rows ?? 1;
      const cols = spec.cols ?? Math.max(1, item.pins);
      const pitch = spec.pitch ?? 2.54;
      const alongX = L >= W;
      const hL = alongX ? L : W;
      const hW = alongX ? W : L;
      const isSock = spec.style === 'pin_socket_v' || spec.style === 'pin_socket_ra';
      const isRa = spec.style === 'pin_header_ra' || spec.style === 'pin_socket_ra';

      const sub = new THREE.Group();
      sub.position.set(spec.offsetX ?? 0, spec.offsetY ?? 0, 0);
      if (!alongX) sub.rotation.z = Math.PI * 0.5;

      const pinSq = pitch <= 1.3 ? 0.38 : pitch <= 2.1 ? 0.5 : 0.64;
      const insH = pitch <= 1.3 ? 1.5 : pitch <= 2.1 ? 2.0 : 2.5;

      if (isSock) {
        const body = new THREE.Mesh(new THREE.BoxGeometry(hL, hW, H), pal.epoxyDark);
        body.position.set(0, 0, H * 0.5);
        sub.add(body);
        const holeGeo = new THREE.BoxGeometry(pinSq * 1.45, pinSq * 1.45, 0.25);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const px = (c - (cols - 1) * 0.5) * pitch;
            const py = (r - (rows - 1) * 0.5) * pitch;
            const hole = new THREE.Mesh(holeGeo, pal.cavityDark);
            hole.position.set(px, py, H - 0.04);
            sub.add(hole);
          }
        }
      } else if (isRa) {
        const ins = new THREE.Mesh(new THREE.BoxGeometry(hL, insH, hW), pal.epoxyDark);
        ins.position.set(0, -1.0, hW * 0.5 + 0.3);
        sub.add(ins);
        const postLen = pitch <= 1.3 ? 3.2 : pitch <= 2.1 ? 4.4 : 6.2;
        const postGeo = new THREE.BoxGeometry(pinSq, postLen, pinSq);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const px = (c - (cols - 1) * 0.5) * pitch;
            const pz = 0.6 + r * pitch + pinSq;
            const post = new THREE.Mesh(postGeo, pal.gold);
            post.position.set(px, -1.0 - postLen * 0.45, pz);
            sub.add(post);
          }
        }
      } else {
        // Classic Vertical Male Pin Header: black base strip + tall gold square pins
        const ins = new THREE.Mesh(new THREE.BoxGeometry(hL, hW, insH), pal.epoxyDark);
        ins.position.set(0, 0, insH * 0.5);
        sub.add(ins);
        const postGeo = new THREE.BoxGeometry(pinSq, pinSq, H);
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const px = (c - (cols - 1) * 0.5) * pitch;
            const py = (r - (rows - 1) * 0.5) * pitch;
            const post = new THREE.Mesh(postGeo, pal.gold);
            post.position.set(px, py, H * 0.5);
            sub.add(post);
          }
        }
      }
      group.add(sub);
      return true;
    }

    // =========================================================================
    // FPC, MICRO-SD, AUDIO 3.5MM, RJ45, SMA, U.FL, B2B, GENERIC CONN
    // =========================================================================
    case 'fpc': {
      const ivoryMat = pal.make(0xe8e5dc, 0.52, 0.04);
      const latchMat = pal.make(0x3a2b20, 0.52, 0.06);
      const alongX = L >= W;
      const fL = alongX ? L : W;
      const fW = alongX ? W : L;
      const sub = new THREE.Group();
      sub.position.set(spec.offsetX ?? 0, spec.offsetY ?? 0, 0);
      if (!alongX) sub.rotation.z = Math.PI * 0.5;

      const body = new THREE.Mesh(new THREE.BoxGeometry(fL, fW, H * 0.72), ivoryMat);
      body.position.set(0, 0, H * 0.36);
      const latch = new THREE.Mesh(new THREE.BoxGeometry(fL * 0.88, fW * 0.38, H * 0.34), latchMat);
      latch.position.set(0, fW * 0.22, H * 0.83);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(fL * 0.84, 0.35, H * 0.4), pal.cavityDark);
      slot.position.set(0, -fW * 0.45, H * 0.36);
      const teeth = new THREE.Mesh(new THREE.BoxGeometry(fL * 0.8, 0.45, 0.14), pal.gold);
      teeth.position.set(0, fW * 0.46, 0.07);
      sub.add(body, latch, slot, teeth);
      group.add(sub);
      return true;
    }

    case 'micro_sd': {
      const sub = new THREE.Group();
      sub.rotation.z = edgeToRotZ(spec.frontEdge);
      const shell = new THREE.Mesh(new THREE.BoxGeometry(14.5, 15.0, H), pal.steel);
      shell.position.set(0, 0, H * 0.5);
      const slot = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.45, H * 0.65), pal.cavityDark);
      slot.position.set(0, -7.45, H * 0.48);
      sub.add(shell, slot);
      group.add(sub);
      return true;
    }

    case 'audio_35': {
      const sub = new THREE.Group();
      sub.rotation.z = edgeToRotZ(spec.frontEdge);
      const body = new THREE.Mesh(new THREE.BoxGeometry(6.0, 11.2, 5.0), pal.epoxyDark);
      body.position.set(0, 0.6, 2.5);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(2.45, 2.45, 2.0, 22), pal.steel);
      collar.position.set(0, -5.6, 2.6);
      const bore = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.4, 20), pal.cavityDark);
      bore.position.set(0, -6.5, 2.6);
      sub.add(body, collar, bore);
      group.add(sub);
      return true;
    }

    case 'rj45': {
      const sub = new THREE.Group();
      sub.rotation.z = edgeToRotZ(spec.frontEdge);
      const shell = new THREE.Mesh(new THREE.BoxGeometry(16.0, 21.3, 13.5), pal.steel);
      shell.position.set(0, 0, 6.75);
      const cav = new THREE.Mesh(new THREE.BoxGeometry(11.8, 0.6, 7.2), pal.cavityDark);
      cav.position.set(0, -10.5, 6.2);
      const latch = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.6, 2.4), pal.cavityDark);
      latch.position.set(0, -10.5, 10.2);
      const ledG = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.3, 1.6), pal.make(0x4db862, 0.25, 0.05));
      ledG.position.set(-5.6, -10.6, 11.4);
      const ledA = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.3, 1.6), pal.make(0xe0a126, 0.25, 0.05));
      ledA.position.set(5.6, -10.6, 11.4);
      sub.add(shell, cav, latch, ledG, ledA);
      group.add(sub);
      return true;
    }

    case 'sma_v':
    case 'sma_edge': {
      const ptfeMat = pal.make(0xf2f2ee, 0.5, 0.02);
      const coax = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(6.35, 6.35, 1.8), pal.gold);
      base.position.set(0, 0, 0.9);
      const hex = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 2.0, 6), pal.gold);
      hex.rotation.x = Math.PI * 0.5;
      hex.position.set(0, 0, 2.8);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(3.15, 3.15, 5.7, 22), pal.gold);
      barrel.rotation.x = Math.PI * 0.5;
      barrel.position.set(0, 0, 6.65);
      const ptfe = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.3, 18), ptfeMat);
      ptfe.rotation.x = Math.PI * 0.5;
      ptfe.position.set(0, 0, 9.42);
      const centerPin = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.4, 14), pal.gold);
      centerPin.rotation.x = Math.PI * 0.5;
      centerPin.position.set(0, 0, 9.45);
      coax.add(base, hex, barrel, ptfe, centerPin);

      if (spec.style === 'sma_v') {
        group.add(coax);
      } else {
        const sub = new THREE.Group();
        sub.rotation.z = edgeToRotZ(spec.frontEdge);
        coax.rotation.x = Math.PI * 0.5;
        coax.position.set(0, 1.5, 3.18);
        sub.add(coax);
        group.add(sub);
      }
      return true;
    }

    case 'ufl': {
      const ivoryMat = pal.make(0xe8e5dc, 0.52, 0.04);
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 0.55), ivoryMat);
      base.position.set(0, 0, 0.275);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.85, 20), pal.gold);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.set(0, 0, 0.82);
      const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.3, 18), pal.cavityDark);
      hole.rotation.x = Math.PI * 0.5;
      hole.position.set(0, 0, 1.12);
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.4, 12), pal.gold);
      pin.rotation.x = Math.PI * 0.5;
      pin.position.set(0, 0, 1.1);
      group.add(base, ring, hole, pin);
      return true;
    }

    case 'b2b':
    case 'generic_conn': {
      const shell = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), pal.epoxyDark);
      shell.position.set(0, 0, H * 0.5);
      const recess = new THREE.Mesh(new THREE.BoxGeometry(L * 0.82, W * 0.52, H * 0.22), pal.cavityDark);
      recess.position.set(0, 0, H * 0.92);
      group.add(shell, recess);

      const pairs = Math.min(20, Math.max(2, Math.floor(item.pins / 2)));
      const alongX = L >= W;
      const span = (alongX ? L : W) * 0.78;
      const pinGeo = new THREE.BoxGeometry(alongX ? 0.16 : 0.36, alongX ? 0.36 : 0.16, 0.16);
      for (let i = 0; i < pairs; i++) {
        const t = pairs > 1 ? i / (pairs - 1) - 0.5 : 0;
        const off = t * span;
        for (const sgn of [-1, 1]) {
          const pin = new THREE.Mesh(pinGeo, pal.gold);
          if (alongX) pin.position.set(off, sgn * (W * 0.5 + 0.08), 0.08);
          else pin.position.set(sgn * (L * 0.5 + 0.08), off, 0.08);
          group.add(pin);
        }
      }
      return true;
    }

    // =========================================================================
    // SWITCHES, ROTARY ENCODERS & COIN CELL HOLDERS
    // =========================================================================
    case 'rotary_ec11': {
      const blueBaseMat = pal.make(0x1f5f7a, 0.52, 0.06);
      const baseH = 6.4;
      const lower = new THREE.Mesh(new THREE.BoxGeometry(11.7, 12.0, baseH * 0.52), blueBaseMat);
      lower.position.set(0, 0, baseH * 0.26);
      const cover = new THREE.Mesh(new THREE.BoxGeometry(11.9, 12.2, baseH * 0.5), pal.steel);
      cover.position.set(0, 0, baseH * 0.75);

      // M7 threaded silver bushing
      const bushingH = 4.6;
      const bushing = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, bushingH, 24), pal.steel);
      bushing.rotation.x = Math.PI * 0.5;
      bushing.position.set(0, 0, baseH + bushingH * 0.5);

      // Brushed aluminum D-shaft (capped to clean framing height)
      const shaftH = 5.5;
      const s = new THREE.Shape();
      s.absarc(0, 0, 3.0, -Math.PI * 0.3, Math.PI * 1.3, false);
      s.closePath();
      const shaftGeo = new THREE.ExtrudeGeometry(s, { depth: shaftH, bevelEnabled: false });
      shaftGeo.translate(0, 0, baseH + bushingH);
      const shaft = new THREE.Mesh(shaftGeo, pal.silver);

      group.add(lower, cover, bushing, shaft);
      return true;
    }

    case 'rotary_ec05': {
      const body = new THREE.Mesh(new THREE.BoxGeometry(L, W, H), pal.steel);
      body.position.set(0, 0, H * 0.5);
      const bore = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, H + 0.1, 16), pal.cavityDark);
      bore.rotation.x = Math.PI * 0.5;
      bore.position.set(0, 0, H * 0.5);
      group.add(body, bore);
      return true;
    }

    case 'tact_switch':
    case 'tact_side': {
      const baseH = H * 0.68;
      const body = new THREE.Mesh(new THREE.BoxGeometry(L, W, baseH), pal.epoxyDark);
      body.position.set(0, 0, baseH * 0.5);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(L * 0.94, W * 0.94, 0.28), pal.steel);
      cap.position.set(0, 0, baseH + 0.12);
      group.add(body, cap);

      const btnR = Math.min(L, W) * 0.28;
      const btnMat = pal.make(L <= 4.3 ? 0xe5e6e0 : 0x1b1d21, 0.42, 0.06);
      if (spec.style === 'tact_side') {
        const sub = new THREE.Group();
        sub.rotation.z = edgeToRotZ(spec.frontEdge);
        const btn = new THREE.Mesh(new THREE.BoxGeometry(btnR * 2, 1.1, H * 0.48), btnMat);
        btn.position.set(0, -Math.min(L, W) * 0.5 - 0.45, baseH * 0.52);
        sub.add(btn);
        group.add(sub);
      } else {
        const plungerH = Math.max(0.55, H - baseH);
        const btn = new THREE.Mesh(new THREE.CylinderGeometry(btnR, btnR * 1.04, plungerH, 20), btnMat);
        btn.rotation.x = Math.PI * 0.5;
        btn.position.set(0, 0, baseH + plungerH * 0.5);
        group.add(btn);
      }

      // 4 tiny corner gull-wing feet
      const fGeo = new THREE.BoxGeometry(0.6, 0.4, 0.18);
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const f = new THREE.Mesh(fGeo, pal.silver);
          f.position.set(sx * (L * 0.5 + 0.15), sy * (W * 0.34), 0.09);
          group.add(f);
        }
      }
      return true;
    }

    case 'slide_switch': {
      const sub = new THREE.Group();
      if (W > L) sub.rotation.z = Math.PI * 0.5;
      const sL = Math.max(L, W);
      const sW = Math.min(L, W);
      const shell = new THREE.Mesh(new THREE.BoxGeometry(sL, sW, H), pal.steel);
      shell.position.set(0, 0, H * 0.5);
      const nub = new THREE.Mesh(new THREE.BoxGeometry(sL * 0.22, sW * 0.58, Math.max(1.2, H * 0.72)), pal.epoxyDark);
      nub.position.set(-sL * 0.16, 0, H + Math.max(0.55, H * 0.32));
      sub.add(shell, nub);
      group.add(sub);
      return true;
    }

    case 'toggle_switch': {
      const blueMat = pal.make(0x1f558f, 0.5, 0.06);
      const body = new THREE.Mesh(new THREE.BoxGeometry(L, W, 8.2), blueMat);
      body.position.set(0, 0, 4.1);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 3.0, 18), pal.steel);
      collar.rotation.x = Math.PI * 0.5;
      collar.position.set(0, 0, 9.6);
      const lever = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 0.75, 6.5, 14), pal.silver);
      lever.rotation.x = Math.PI * 0.5;
      lever.rotation.y = 0.25;
      lever.position.set(0.6, 0, 13.6);
      group.add(body, collar, lever);
      return true;
    }

    case 'dip_switch': {
      const n = spec.cols ?? 4;
      const pitch = spec.pitch ?? 2.54;
      const alongX = L >= W;
      const dL = alongX ? L : W;
      const dW = alongX ? W : L;
      const redMat = pal.make(0xb82626, 0.46, 0.05);
      const whiteMat = pal.make(0xf0f0ec, 0.42, 0.04);

      const sub = new THREE.Group();
      sub.position.set(spec.offsetX ?? 0, spec.offsetY ?? 0, 0);
      if (!alongX) sub.rotation.z = Math.PI * 0.5;

      const body = new THREE.Mesh(new THREE.BoxGeometry(dL, dW, H), redMat);
      body.position.set(0, 0, H * 0.5);
      sub.add(body);

      const slotGeo = new THREE.BoxGeometry(pitch * 0.55, dW * 0.52, 0.2);
      const knobGeo = new THREE.BoxGeometry(pitch * 0.46, dW * 0.24, 0.75);
      for (let i = 0; i < n; i++) {
        const px = (i - (n - 1) * 0.5) * pitch;
        const slot = new THREE.Mesh(slotGeo, pal.cavityDark);
        slot.position.set(px, 0, H - 0.04);
        const knob = new THREE.Mesh(knobGeo, whiteMat);
        knob.position.set(px, -dW * 0.12, H + 0.3);
        sub.add(slot, knob);
      }
      group.add(sub);
      return true;
    }

    case 'coin_cell': {
      const dia = spec.diameter ?? 20.0;
      const r = dia * 0.5;
      const clipH = H * 0.82;
      const base = new THREE.Mesh(new THREE.BoxGeometry(L, W, 0.7), pal.epoxyDark);
      base.position.set(0, 0, 0.35);
      // Coin cell silver disk
      const cell = new THREE.Mesh(new THREE.CylinderGeometry(r, r, H * 0.64, 32), pal.steel);
      cell.rotation.x = Math.PI * 0.5;
      cell.position.set(0, 0, 0.7 + H * 0.32);
      // Metallic top retaining spring arch
      const arch = new THREE.Mesh(new THREE.BoxGeometry(L * 0.96, W * 0.32, 0.35), pal.silver);
      arch.position.set(0, 0, H - 0.12);
      const endGeo = new THREE.BoxGeometry(0.4, W * 0.32, clipH);
      for (const sx of [-1, 1]) {
        const e = new THREE.Mesh(endGeo, pal.silver);
        e.position.set(sx * (L * 0.48), 0, clipH * 0.5);
        group.add(e);
      }
      group.add(base, cell, arch);
      return true;
    }

    default:
      return false;
  }
}
