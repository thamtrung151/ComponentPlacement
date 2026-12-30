import * as THREE from 'three';
import type {
  ComponentItem,
  PcbProject,
  SolderMaskColor,
} from '../pcb/types';
import {
  buildComponentMesh,
  type BuiltComponentObject,
} from './componentMeshBuilder';
import {
  buildRealisticSurfaceMaps,
  computeRasterConfig,
  type RasterConfig,
} from './gerberRasterizer';
import {
  analyzeProjectPadGeometry,
  type PadGeometryMetrics,
} from './padGeometryAnalyzer';

export interface ViewerSelectionState {
  selectedDesignator: string | null;
  highlightedGroupDesignators: Set<string>;
  solderedSet: Set<string>;
  sideFilter: 'ALL' | 'T' | 'B';
  hideSoldered: boolean;
  dimSoldered: boolean;
  showComponents: boolean;
  showLabels: boolean;
}

export interface ViewerCallbacks {
  onSelectComponent: (designator: string | null) => void;
  onHoverComponent: (designator: string | null, screenPos: { x: number; y: number } | null) => void;
}

interface ComponentSceneEntry {
  item: ComponentItem;
  pivot: THREE.Group;
  built: BuiltComponentObject;
}

interface CameraAnim {
  startDir: THREE.Vector3;
  endDir: THREE.Vector3;
  startDist: number;
  endDist: number;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startUp: THREE.Vector3;
  endUp: THREE.Vector3;
  flipAxis: THREE.Vector3;
  flipAngle: number;
  startTime: number;
  duration: number;
}

export class PcbSceneController {
  private container: HTMLElement;
  private callbacks: ViewerCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private topKeyLight: THREE.DirectionalLight;
  private botKeyLight: THREE.DirectionalLight;

  private rootGroup: THREE.Group;
  private realisticGroup: THREE.Group;
  private drillGroup: THREE.Group;
  private componentsGroup: THREE.Group;
  private pin1MarkerGroup: THREE.Group;

  private substrateMesh: THREE.Mesh | null = null;
  private componentEntries = new Map<string, ComponentSceneEntry>();
  private padMetricsMap = new Map<string, PadGeometryMetrics>();
  private hitMeshes: THREE.Mesh[] = [];

  private project: PcbProject | null = null;
  private rasterCfg: RasterConfig | null = null;
  private centerX = 0;
  private centerY = 0;

  private maskColor: SolderMaskColor = 'green';
  private showSilkscreen = true;
  private hoveredDesignator: string | null = null;
  private lastCamFrontSide: 'T' | 'B' = 'T';

  private selectionState: ViewerSelectionState = {
    selectedDesignator: null,
    highlightedGroupDesignators: new Set(),
    solderedSet: new Set(),
    sideFilter: 'ALL',
    hideSoldered: false,
    dimSoldered: true,
    showComponents: true,
    showLabels: false,
  };

  // Gimbal-free quaternion trackball camera state
  private target = new THREE.Vector3(0, 0, 0);
  private offset = new THREE.Vector3(12, -20, 28);
  private desiredDist = 36;
  private rotVelX = 0;
  private rotVelY = 0;
  private dragMode: 'none' | 'rotate' | 'pan' = 'none';
  private lastPointer = { x: 0, y: 0 };
  private pointerDownPos: { x: number; y: number } | null = null;
  private activePointers = new Map<number, { x: number; y: number }>();
  private prevPinchDist = 0;
  private prevPinchCenter = { x: 0, y: 0 };

  private raycaster = new THREE.Raycaster();
  private animFrameId = 0;
  private cameraAnim: CameraAnim | null = null;
  private resizeObserver: ResizeObserver;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: ViewerCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x0a0a0a, 1);
    this.renderer.domElement.style.touchAction = 'none';

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0a0a);

    // High-contrast studio strip-light PMREM IBL: dark-neutral walls prevent diffuse PCB washout
    // while angled softbox strips give tin leads, steel shields, and ENIG gold pads crisp bright highlights.
    this.envRenderTarget = this.createPcbStudioEnvironment();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.54;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 2000);
    this.camera.up.set(0, 1, 0);
    this.syncCameraTransform();

    // Calibrated bench lighting with symmetric Top/Bottom soft shadows (balanced with IBL, no glare blowout)
    const hemi = new THREE.HemisphereLight(0xeef2f7, 0x9aa4b2, 0.42);
    this.scene.add(hemi);

    this.topKeyLight = new THREE.DirectionalLight(0xffffff, 0.92);
    this.topKeyLight.position.set(28, -24, 44);
    this.topKeyLight.castShadow = true;
    this.topKeyLight.shadow.mapSize.set(2048, 2048);
    this.topKeyLight.shadow.bias = -0.0004;
    this.topKeyLight.shadow.normalBias = 0.015;
    this.topKeyLight.shadow.radius = 2.4;
    this.scene.add(this.topKeyLight);

    this.botKeyLight = new THREE.DirectionalLight(0xf4f7fb, 0.88);
    this.botKeyLight.position.set(-26, 22, -44);
    this.botKeyLight.castShadow = true;
    this.botKeyLight.shadow.mapSize.set(2048, 2048);
    this.botKeyLight.shadow.bias = -0.0004;
    this.botKeyLight.shadow.normalBias = 0.015;
    this.botKeyLight.shadow.radius = 2.4;
    this.scene.add(this.botKeyLight);

    const sideFill = new THREE.DirectionalLight(0xdce5f0, 0.24);
    sideFill.position.set(-38, 32, 16);
    this.scene.add(sideFill);

    this.rootGroup = new THREE.Group();
    this.realisticGroup = new THREE.Group();
    this.drillGroup = new THREE.Group();
    this.componentsGroup = new THREE.Group();
    this.pin1MarkerGroup = new THREE.Group();

    this.rootGroup.add(
      this.realisticGroup,
      this.drillGroup,
      this.componentsGroup,
      this.pin1MarkerGroup
    );
    this.scene.add(this.rootGroup);

    this.buildPin1Marker();
    this.bindInputEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
    this.handleResize();

    this.animate();
  }

  /**
   * Builds a high-contrast studio strip-light PMREM environment centered on the XY PCB plane.
   * Dark-neutral walls keep flat PCB solder mask rich and glare-free while angled off-axis strip
   * lights give tin leads, steel shields, aluminum cans, and gold pads clean silvery reflections.
   */
  private createPcbStudioEnvironment(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x22262c);

    // Dark-neutral negative-fill studio enclosure so solder mask never washes out to white
    const room = new THREE.Mesh(
      new THREE.BoxGeometry(36, 36, 36),
      new THREE.MeshBasicMaterial({ color: 0x262b32, side: THREE.BackSide })
    );
    envScene.add(room);

    const addSoftbox = (
      color: number,
      w: number,
      h: number,
      pos: [number, number, number],
      lookAt: [number, number, number]
    ): void => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
      );
      m.position.set(pos[0], pos[1], pos[2]);
      m.lookAt(lookAt[0], lookAt[1], lookAt[2]);
      envScene.add(m);
    };

    // Soft muted zenith & nadir fill (prevents direct top-down mirror glare on flat PCB face)
    addSoftbox(0x88929e, 10, 10, [0, 0, 16], [0, 0, 0]);
    addSoftbox(0x88929e, 10, 10, [0, 0, -16], [0, 0, 0]);

    // 4 crisp angled studio strip softboxes (glints cleanly across beveled tin leads, cans, and shields)
    addSoftbox(0xf4f7fc, 11, 5.5, [13, -11, 11], [0, 0, 0]);
    addSoftbox(0xe8eff8, 11, 5.5, [-13, 11, 11], [0, 0, 0]);
    addSoftbox(0xf4f7fc, 11, 5.5, [-13, -11, -11], [0, 0, 0]);
    addSoftbox(0xe8eff8, 11, 5.5, [13, 11, -11], [0, 0, 0]);

    // Horizon grazing rim strips (gives vertical component sidewalls and metal pins bright metallic definition)
    addSoftbox(0xeef2f7, 14, 4.5, [15, 0, 2], [0, 0, 0]);
    addSoftbox(0xdde7f4, 14, 4.5, [-15, 0, -2], [0, 0, 0]);
    addSoftbox(0xe4ebf2, 14, 4.5, [0, 15, 2], [0, 0, 0]);
    addSoftbox(0xe4ebf2, 14, 4.5, [0, -15, -2], [0, 0, 0]);

    const rt = pmrem.fromScene(envScene, 0.04);
    envScene.traverse((obj) => {
      if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
      const mat = (obj as THREE.Mesh).material;
      if (mat && !Array.isArray(mat)) mat.dispose();
    });
    pmrem.dispose();
    return rt;
  }

  private buildPin1Marker(): void {
    const ringGeo = new THREE.RingGeometry(0.24, 0.38, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.renderOrder = 30;

    const dotGeo = new THREE.CircleGeometry(0.12, 16);
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      depthTest: false,
    });
    const dot = new THREE.Mesh(dotGeo, dotMat);
    dot.renderOrder = 31;

    this.pin1MarkerGroup.add(ring, dot);
    this.pin1MarkerGroup.visible = false;
  }

  private syncCameraTransform(): void {
    this.camera.position.copy(this.target).add(this.offset);
    this.camera.lookAt(this.target);

    const camSide: 'T' | 'B' = this.camera.position.z >= 0 ? 'T' : 'B';
    if (camSide !== this.lastCamFrontSide) {
      this.lastCamFrontSide = camSide;
      if (this.hoveredDesignator) {
        const hoveredEntry = this.componentEntries.get(this.hoveredDesignator);
        if (hoveredEntry && hoveredEntry.item.side !== camSide) {
          this.hoveredDesignator = null;
          this.callbacks.onHoverComponent(null, null);
          this.applySelectionVisuals();
          return;
        }
      }
      this.updateCameraFacingOverlays();
    }
  }

  /**
   * Free 360-degree quaternion rotation around camera screen-up and screen-right axes.
   * Eliminates polar gimbal lock so dragging vertically rolls cleanly across Top, Edge, and Bottom.
   */
  private applyFreeRotation(angleYaw: number, anglePitch: number): void {
    if (Math.abs(angleYaw) < 1e-7 && Math.abs(anglePitch) < 1e-7) return;

    const forward = this.offset.clone().negate().normalize();
    const up = this.camera.up.clone().normalize();
    const right = new THREE.Vector3().crossVectors(forward, up);
    if (right.lengthSq() < 1e-8) {
      right.set(1, 0, 0);
    } else {
      right.normalize();
    }
    // Re-orthogonalize camera.up to prevent numerical drift over long sessions
    const orthoUp = new THREE.Vector3().crossVectors(right, forward).normalize();

    const qYaw = new THREE.Quaternion().setFromAxisAngle(orthoUp, angleYaw);
    const qPitch = new THREE.Quaternion().setFromAxisAngle(right, anglePitch);
    const q = qYaw.multiply(qPitch);

    this.offset.applyQuaternion(q);
    this.camera.up.copy(orthoUp).applyQuaternion(q).normalize();
    this.syncCameraTransform();
  }

  private applyScreenPan(dxPx: number, dyPx: number): void {
    const h = Math.max(1, this.container.clientHeight);
    const dist = this.offset.length();
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const unitsPerPx = (2 * dist * Math.tan(fovRad * 0.5)) / h;

    const forward = this.offset.clone().negate().normalize();
    const right = new THREE.Vector3().crossVectors(forward, this.camera.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();

    this.target.addScaledVector(right, -dxPx * unitsPerPx);
    this.target.addScaledVector(up, dyPx * unitsPerPx);
    this.syncCameraTransform();
  }

  private bindInputEvents(): void {
    const dom = this.renderer.domElement;

    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.addEventListener('pointerdown', (e) => {
      dom.setPointerCapture(e.pointerId);
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.cameraAnim = null;
      this.rotVelX = 0;
      this.rotVelY = 0;

      if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        this.prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.prevPinchCenter = {
          x: (pts[0].x + pts[1].x) * 0.5,
          y: (pts[0].y + pts[1].y) * 0.5,
        };
        this.dragMode = 'none';
        this.pointerDownPos = null;
        return;
      }

      if (e.button === 0 && !e.shiftKey) {
        this.dragMode = 'rotate';
        this.pointerDownPos = { x: e.clientX, y: e.clientY };
        dom.style.cursor = 'grabbing';
      } else if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) {
        this.dragMode = 'pan';
        this.pointerDownPos = null;
        dom.style.cursor = 'move';
      }
      this.lastPointer = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointermove', (e) => {
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      // Two-finger pinch zoom + pan
      if (this.activePointers.size === 2) {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const center = {
          x: (pts[0].x + pts[1].x) * 0.5,
          y: (pts[0].y + pts[1].y) * 0.5,
        };
        if (this.prevPinchDist > 4) {
          const factor = this.prevPinchDist / Math.max(4, dist);
          this.desiredDist = THREE.MathUtils.clamp(this.desiredDist * factor, 3, 450);
        }
        this.applyScreenPan(
          center.x - this.prevPinchCenter.x,
          center.y - this.prevPinchCenter.y
        );
        this.prevPinchDist = dist;
        this.prevPinchCenter = center;
        return;
      }

      if (this.dragMode === 'rotate') {
        const dx = e.clientX - this.lastPointer.x;
        const dy = e.clientY - this.lastPointer.y;
        this.lastPointer = { x: e.clientX, y: e.clientY };

        const rotSpeed = 0.0068;
        const yaw = -dx * rotSpeed;
        const pitch = -dy * rotSpeed;
        this.applyFreeRotation(yaw, pitch);
        this.rotVelX = yaw * 0.55;
        this.rotVelY = pitch * 0.55;
        return;
      }

      if (this.dragMode === 'pan') {
        const dx = e.clientX - this.lastPointer.x;
        const dy = e.clientY - this.lastPointer.y;
        this.lastPointer = { x: e.clientX, y: e.clientY };
        this.applyScreenPan(dx, dy);
        return;
      }

      // Hover raycasting when no drag is active
      if (!this.project || !this.selectionState.showComponents) {
        if (this.hoveredDesignator) {
          this.hoveredDesignator = null;
          this.callbacks.onHoverComponent(null, null);
          this.applySelectionVisuals();
        }
        return;
      }

      const hit = this.pickComponent(e.clientX, e.clientY);
      dom.style.cursor = hit ? 'pointer' : 'grab';
      if (hit !== this.hoveredDesignator) {
        this.hoveredDesignator = hit;
        this.applySelectionVisuals();
      }
      this.callbacks.onHoverComponent(
        hit,
        hit ? { x: e.clientX, y: e.clientY } : null
      );
    });

    const endPointer = (e: PointerEvent): void => {
      if (dom.hasPointerCapture(e.pointerId)) {
        dom.releasePointerCapture(e.pointerId);
      }
      this.activePointers.delete(e.pointerId);

      const wasClick =
        this.dragMode === 'rotate' &&
        this.pointerDownPos !== null &&
        Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) <= 5;

      this.dragMode = 'none';
      this.pointerDownPos = null;
      dom.style.cursor = 'grab';

      if (wasClick) {
        this.rotVelX = 0;
        this.rotVelY = 0;
        const hit = this.pickComponent(e.clientX, e.clientY);
        this.callbacks.onSelectComponent(hit);
      }
    };

    dom.addEventListener('pointerup', endPointer);
    dom.addEventListener('pointercancel', endPointer);

    dom.addEventListener('pointerleave', () => {
      if (this.dragMode === 'none' && this.hoveredDesignator) {
        this.hoveredDesignator = null;
        this.callbacks.onHoverComponent(null, null);
        this.applySelectionVisuals();
      }
    });

    dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.cameraAnim = null;
        const clampedDelta = THREE.MathUtils.clamp(e.deltaY, -180, 180);
        this.desiredDist = THREE.MathUtils.clamp(
          this.desiredDist * Math.exp(clampedDelta * 0.0014),
          3,
          450
        );
      },
      { passive: false }
    );
  }

  private isPointInsideBoardOuter(xMm: number, yMm: number): boolean {
    const poly = this.project?.outline.outerLoop;
    if (!poly || poly.length < 3) return false;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0];
      const yi = poly[i][1];
      const xj = poly[j][0];
      const yj = poly[j][1];
      const intersect =
        yi > yMm !== yj > yMm &&
        xMm < ((xj - xi) * (yMm - yi)) / (yj - yi || 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  private pickComponent(clientX: number, clientY: number): string | null {
    if (this.hitMeshes.length === 0) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);

    // Compute closest intersection with the opaque FR4 PCB substrate to block picking through the board
    let boardDist = Infinity;
    if (this.substrateMesh) {
      const boardHits = this.raycaster.intersectObject(this.substrateMesh, false);
      if (boardHits.length > 0) {
        boardDist = boardHits[0].distance;
      }
    }

    const activeTargets = this.hitMeshes.filter((m) => {
      const des = m.userData.designator as string;
      const entry = this.componentEntries.get(des);
      return entry ? entry.pivot.visible : false;
    });
    const hits = this.raycaster.intersectObjects(activeTargets, false);
    if (hits.length === 0) return null;

    const halfT = (this.project?.thickness ?? 1.6) * 0.5;
    const camZ = this.camera.position.z;
    const ray = this.raycaster.ray;

    for (const hit of hits) {
      // Reject any component behind the solid PCB substrate
      if (hit.distance > boardDist + 0.02) {
        break;
      }

      const des = hit.object.userData.designator as string | undefined;
      if (!des) continue;
      const entry = this.componentEntries.get(des);
      if (!entry) continue;

      // Prevent back-side components from being picked through interior NPTH mounting holes
      const isOppositeFace =
        (entry.item.side === 'B' && camZ > halfT) ||
        (entry.item.side === 'T' && camZ < -halfT);
      if (isOppositeFace && Math.abs(ray.direction.z) > 1e-4) {
        const tPlane = -ray.origin.z / ray.direction.z;
        if (tPlane > 0 && tPlane < hit.distance) {
          const px = ray.origin.x + ray.direction.x * tPlane + this.centerX;
          const py = ray.origin.y + ray.direction.y * tPlane + this.centerY;
          if (this.isPointInsideBoardOuter(px, py)) {
            continue;
          }
        }
      }

      return des;
    }

    return null;
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        const mat = (obj as THREE.Mesh).material;
        const disposeMat = (m: THREE.Material): void => {
          const sm = m as THREE.MeshStandardMaterial;
          sm.map?.dispose();
          sm.roughnessMap?.dispose();
          sm.metalnessMap?.dispose();
          sm.bumpMap?.dispose();
          m.dispose();
        };
        if (Array.isArray(mat)) {
          mat.forEach(disposeMat);
        } else if (mat) {
          disposeMat(mat);
        }
      });
    }
  }

  public loadProject(project: PcbProject): void {
    this.project = project;
    this.hoveredDesignator = null;

    this.clearGroup(this.realisticGroup);
    this.clearGroup(this.drillGroup);
    this.clearGroup(this.componentsGroup);
    if (this.substrateMesh) {
      this.rootGroup.remove(this.substrateMesh);
      this.substrateMesh.geometry.dispose();
      (this.substrateMesh.material as THREE.Material).dispose();
      this.substrateMesh = null;
    }
    this.componentEntries.clear();
    this.padMetricsMap.clear();
    this.hitMeshes = [];

    this.centerX = (project.bounds.minX + project.bounds.maxX) * 0.5;
    this.centerY = (project.bounds.minY + project.bounds.maxY) * 0.5;
    this.rasterCfg = computeRasterConfig(project.bounds, 2048);
    this.padMetricsMap = analyzeProjectPadGeometry(project);
    this.fitShadowCameras(project);

    this.buildSubstrateMesh(project);
    this.buildRealisticFaces(project);
    this.buildDrills(project);
    this.buildComponents(project);

    this.applySelectionVisuals();
    this.setCameraPreset('iso', false);
  }

  private fitShadowCameras(project: PcbProject): void {
    const halfSpan = Math.max(project.width, project.height) * 0.72 + 8;
    const lightDist = Math.max(36, halfSpan * 2.2);

    this.topKeyLight.position.set(lightDist * 0.42, -lightDist * 0.36, lightDist);
    this.botKeyLight.position.set(-lightDist * 0.42, lightDist * 0.36, -lightDist);

    for (const light of [this.topKeyLight, this.botKeyLight]) {
      const cam = light.shadow.camera;
      cam.left = -halfSpan;
      cam.right = halfSpan;
      cam.top = halfSpan;
      cam.bottom = -halfSpan;
      cam.near = 2;
      cam.far = lightDist * 3.0;
      cam.updateProjectionMatrix();
    }
  }

  private buildSubstrateMesh(project: PcbProject): void {
    const shape = new THREE.Shape();
    const outer = project.outline.outerLoop;
    if (outer.length >= 3) {
      shape.moveTo(outer[0][0] - this.centerX, outer[0][1] - this.centerY);
      for (let i = 1; i < outer.length; i++) {
        shape.lineTo(outer[i][0] - this.centerX, outer[i][1] - this.centerY);
      }
      shape.closePath();
    } else {
      const hw = Math.max(0.5, project.width * 0.5);
      const hh = Math.max(0.5, project.height * 0.5);
      shape.moveTo(-hw, -hh);
      shape.lineTo(hw, -hh);
      shape.lineTo(hw, hh);
      shape.lineTo(-hw, hh);
      shape.closePath();
    }

    for (const cut of project.outline.cutouts) {
      if (cut.length < 3) continue;
      const hole = new THREE.Path();
      hole.moveTo(cut[0][0] - this.centerX, cut[0][1] - this.centerY);
      for (let i = 1; i < cut.length; i++) {
        hole.lineTo(cut[i][0] - this.centerX, cut[i][1] - this.centerY);
      }
      hole.closePath();
      shape.holes.push(hole);
    }

    // Punch larger NPTH mounting holes directly through extruded FR4 substrate
    for (const d of project.drills) {
      if (!d.plated && d.diameter >= 0.45 && d.x2 === undefined) {
        const hole = new THREE.Path();
        hole.absarc(d.x - this.centerX, d.y - this.centerY, d.diameter * 0.5, 0, Math.PI * 2, true);
        shape.holes.push(hole);
      }
    }

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: project.thickness,
      bevelEnabled: false,
      curveSegments: 20,
    });
    geo.translate(0, 0, -project.thickness * 0.5);

    const mat = new THREE.MeshStandardMaterial({
      color: 0x949b60, // Natural FR4 fiberglass core edge
      roughness: 0.66,
      metalness: 0.02,
      side: THREE.DoubleSide,
      shadowSide: THREE.FrontSide,
    });

    this.substrateMesh = new THREE.Mesh(geo, mat);
    this.substrateMesh.castShadow = true;
    this.substrateMesh.receiveShadow = true;
    this.substrateMesh.renderOrder = 1;
    this.rootGroup.add(this.substrateMesh);
  }

  private buildRealisticFaces(project: PcbProject): void {
    this.clearGroup(this.realisticGroup);
    if (!this.rasterCfg) return;
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const halfT = project.thickness * 0.5;

    const makeTex = (canvas: HTMLCanvasElement, isColor: boolean, mirrorX: boolean): THREE.CanvasTexture => {
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.anisotropy = maxAniso;
      if (mirrorX) {
        tex.wrapS = THREE.RepeatWrapping;
        tex.repeat.x = -1;
        tex.offset.x = 1;
      }
      tex.needsUpdate = true;
      return tex;
    };

    // Top composite PBR face
    const topMaps = buildRealisticSurfaceMaps(
      this.rasterCfg,
      project.outline,
      this.maskColor,
      project.layers.topCopper,
      project.layers.topMask,
      project.layers.topSilk,
      project.drills,
      this.showSilkscreen
    );
    const topMrTex = makeTex(topMaps.mrCanvas, false, false);
    const topMat = new THREE.MeshStandardMaterial({
      map: makeTex(topMaps.albedoCanvas, true, false),
      roughnessMap: topMrTex,
      metalnessMap: topMrTex,
      bumpMap: makeTex(topMaps.bumpCanvas, false, false),
      bumpScale: 0.04,
      roughness: 1.0,
      metalness: 1.0,
      transparent: true,
      alphaTest: 0.08,
      side: THREE.FrontSide,
    });
    const topPlane = new THREE.Mesh(new THREE.PlaneGeometry(project.width, project.height), topMat);
    topPlane.position.z = halfT + 0.012;
    topPlane.receiveShadow = true;
    this.realisticGroup.add(topPlane);

    // Bottom composite PBR face (mirror U so 180-deg Y flip keeps world XY aligned 1:1)
    const botMaps = buildRealisticSurfaceMaps(
      this.rasterCfg,
      project.outline,
      this.maskColor,
      project.layers.bottomCopper,
      project.layers.bottomMask,
      project.layers.bottomSilk,
      project.drills,
      this.showSilkscreen
    );
    const botMrTex = makeTex(botMaps.mrCanvas, false, true);
    const botMat = new THREE.MeshStandardMaterial({
      map: makeTex(botMaps.albedoCanvas, true, true),
      roughnessMap: botMrTex,
      metalnessMap: botMrTex,
      bumpMap: makeTex(botMaps.bumpCanvas, false, true),
      bumpScale: 0.04,
      roughness: 1.0,
      metalness: 1.0,
      transparent: true,
      alphaTest: 0.08,
      side: THREE.FrontSide,
    });
    const botPlane = new THREE.Mesh(new THREE.PlaneGeometry(project.width, project.height), botMat);
    botPlane.rotation.y = Math.PI;
    botPlane.position.z = -halfT - 0.012;
    botPlane.receiveShadow = true;
    this.realisticGroup.add(botPlane);
  }

  private buildDrills(project: PcbProject): void {
    const groups: Record<'drillPth' | 'drillVia' | 'drillNpth', typeof project.drills> = {
      drillPth: [],
      drillVia: [],
      drillNpth: [],
    };
    for (const d of project.drills) {
      groups[d.role].push(d);
    }

    const dummy = new THREE.Object3D();
    for (const role of ['drillPth', 'drillVia', 'drillNpth'] as const) {
      const list = groups[role];
      if (list.length === 0) continue;

      const isPlated = role !== 'drillNpth';
      const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 14, 1, isPlated);
      cylGeo.rotateX(Math.PI * 0.5);

      const mat = new THREE.MeshStandardMaterial({
        color: isPlated ? 0xe5c352 : 0x121315,
        roughness: isPlated ? 0.25 : 0.9,
        metalness: isPlated ? 0.8 : 0.04,
        side: THREE.DoubleSide,
      });

      const inst = new THREE.InstancedMesh(cylGeo, mat, list.length);
      list.forEach((d, idx) => {
        const dia = Math.max(0.18, d.diameter);
        dummy.position.set(d.x - this.centerX, d.y - this.centerY, 0);
        dummy.scale.set(dia, dia, project.thickness + 0.05);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      this.drillGroup.add(inst);
    }
  }

  public getPadMetrics(designator: string): PadGeometryMetrics | undefined {
    return this.padMetricsMap.get(designator);
  }

  private buildComponents(project: PcbProject): void {
    const topZ = this.surfaceZ('T');
    const botZ = this.surfaceZ('B');

    for (const item of project.components) {
      const padMetrics = this.padMetricsMap.get(item.designator);
      const built = buildComponentMesh(item, padMetrics);
      const pivot = new THREE.Group();
      pivot.position.set(item.x - this.centerX, item.y - this.centerY, item.side === 'T' ? topZ : botZ);
      pivot.rotation.z = (item.rotation * Math.PI) / 180;

      if (item.side === 'B') {
        built.group.rotation.x = Math.PI;
      }

      pivot.add(built.group);
      this.componentsGroup.add(pivot);
      this.componentEntries.set(item.designator, { item, pivot, built });
      this.hitMeshes.push(built.hitMesh);
    }
  }

  private surfaceZ(side: 'T' | 'B'): number {
    const halfT = (this.project?.thickness ?? 1.6) * 0.5;
    return side === 'T' ? halfT + 0.024 : -(halfT + 0.024);
  }

  private updatePin1MarkerPosition(): void {
    const sel = this.selectionState.selectedDesignator;
    if (!sel || !this.project) {
      this.pin1MarkerGroup.visible = false;
      return;
    }
    const entry = this.componentEntries.get(sel);
    if (!entry || !entry.pivot.visible) {
      this.pin1MarkerGroup.visible = false;
      return;
    }
    const camSide: 'T' | 'B' = this.camera.position.z >= 0 ? 'T' : 'B';
    if (entry.item.side !== camSide) {
      this.pin1MarkerGroup.visible = false;
      return;
    }
    const item = entry.item;
    if (item.pad1X === undefined || item.pad1Y === undefined) {
      this.pin1MarkerGroup.visible = false;
      return;
    }
    const zSurf = this.surfaceZ(item.side);
    const zOffset = item.side === 'T' ? 0.08 : -0.08;
    this.pin1MarkerGroup.position.set(
      item.pad1X - this.centerX,
      item.pad1Y - this.centerY,
      zSurf + zOffset
    );
    this.pin1MarkerGroup.visible = true;
  }

  /** Hides depthTest-disabled overlays (label sprites & Pin 1 marker) on the face turned away from camera. */
  private updateCameraFacingOverlays(): void {
    const st = this.selectionState;
    const camSide: 'T' | 'B' = this.camera.position.z >= 0 ? 'T' : 'B';

    for (const [des, entry] of this.componentEntries.entries()) {
      if (!entry.pivot.visible) {
        entry.built.labelSprite.visible = false;
        continue;
      }
      const isSelected = st.selectedDesignator === des;
      const isGroupHighlighted = st.highlightedGroupDesignators.has(des);
      const isHovered = this.hoveredDesignator === des;
      const wantsLabel = st.showLabels || isSelected || isHovered || isGroupHighlighted;
      entry.built.labelSprite.visible = wantsLabel && entry.item.side === camSide;
    }

    this.updatePin1MarkerPosition();
  }

  public setSolderMaskColor(color: SolderMaskColor): void {
    if (this.maskColor === color) return;
    this.maskColor = color;
    if (this.project) {
      this.buildRealisticFaces(this.project);
    }
  }

  public setShowSilkscreen(show: boolean): void {
    if (this.showSilkscreen === show) return;
    this.showSilkscreen = show;
    if (this.project) {
      this.buildRealisticFaces(this.project);
    }
  }

  public setSelectionState(next: ViewerSelectionState): void {
    this.selectionState = next;
    this.applySelectionVisuals();
  }

  private applySelectionVisuals(): void {
    const st = this.selectionState;
    const camSide: 'T' | 'B' = this.camera.position.z >= 0 ? 'T' : 'B';
    this.lastCamFrontSide = camSide;
    this.componentsGroup.visible = st.showComponents;

    for (const [des, entry] of this.componentEntries.entries()) {
      const isSoldered = st.solderedSet.has(des);
      const isSelected = st.selectedDesignator === des;
      const isGroupHighlighted = st.highlightedGroupDesignators.has(des);
      const isHovered = this.hoveredDesignator === des;
      const matchesSide = st.sideFilter === 'ALL' || entry.item.side === st.sideFilter;

      const visible =
        st.showComponents &&
        matchesSide &&
        !(st.hideSoldered && isSoldered && !isSelected);

      entry.pivot.visible = visible;
      if (!visible) continue;

      const boxMat = entry.built.outlineBox.material as THREE.LineBasicMaterial;
      if (isSelected) {
        entry.built.outlineBox.visible = true;
        boxMat.color.setHex(0xf59e0b);
        boxMat.opacity = 1.0;
      } else if (isGroupHighlighted) {
        entry.built.outlineBox.visible = true;
        boxMat.color.setHex(0xfbbf24);
        boxMat.opacity = 0.88;
      } else if (isHovered) {
        entry.built.outlineBox.visible = true;
        boxMat.color.setHex(0xededed);
        boxMat.opacity = 0.72;
      } else {
        entry.built.outlineBox.visible = false;
      }

      entry.built.solderedBadge.visible = isSoldered;

      entry.built.bodyMaterials.forEach((mat, idx) => {
        const baseHex = entry.built.defaultColors[idx];
        mat.color.setHex(baseHex);
        if (isSelected) {
          mat.emissive.setHex(0x6b4104);
          mat.emissiveIntensity = 0.75;
          mat.transparent = false;
          mat.opacity = 1.0;
        } else if (isGroupHighlighted) {
          mat.emissive.setHex(0x4a2f06);
          mat.emissiveIntensity = 0.45;
          mat.transparent = false;
          mat.opacity = 1.0;
        } else if (isSoldered && st.dimSoldered) {
          mat.emissive.setHex(0x0d260c);
          mat.emissiveIntensity = 0.28;
          mat.transparent = true;
          mat.opacity = 0.34;
        } else {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
          mat.transparent = false;
          mat.opacity = 1.0;
        }
      });

      entry.built.labelSprite.visible =
        (st.showLabels || isSelected || isHovered || isGroupHighlighted) &&
        entry.item.side === camSide;
    }

    this.updatePin1MarkerPosition();
  }

  public setCameraPreset(preset: 'top' | 'bottom' | 'iso', animate = true): void {
    const span = this.project ? Math.max(this.project.width, this.project.height) : 30;
    const dist = Math.max(14, span * 1.48);

    const endTarget = new THREE.Vector3(0, 0, 0);
    let endOffset: THREE.Vector3;
    let endUp = new THREE.Vector3(0, 1, 0);

    if (preset === 'top') {
      endOffset = new THREE.Vector3(0, 0, dist);
      endUp = new THREE.Vector3(0, 1, 0);
    } else if (preset === 'bottom') {
      // Natural horizontal flip looking straight at Bottom face (-Z)
      endOffset = new THREE.Vector3(0, 0, -dist);
      endUp = new THREE.Vector3(0, 1, 0);
    } else {
      endOffset = new THREE.Vector3(dist * 0.38, -dist * 0.62, dist * 0.78);
      endUp = new THREE.Vector3(0, 1, 0);
    }

    this.moveCamera(endOffset, endTarget, endUp, animate ? 340 : 0);
  }

  public focusComponent(designator: string): void {
    const entry = this.componentEntries.get(designator);
    if (!entry || !this.project) return;
    const tx = entry.item.x - this.centerX;
    const ty = entry.item.y - this.centerY;
    const tz = this.surfaceZ(entry.item.side);
    const focusDist = Math.max(
      7.5,
      Math.min(22, Math.max(entry.built.dims.length, entry.built.dims.width) * 3.4 + 4.5)
    );

    const endTarget = new THREE.Vector3(tx, ty, tz);
    const signZ = entry.item.side === 'T' ? 1 : -1;
    const endOffset = new THREE.Vector3(0, -focusDist * 0.22, signZ * focusDist);
    const endUp = new THREE.Vector3(0, 1, 0);

    this.moveCamera(endOffset, endTarget, endUp, 320);
  }

  private moveCamera(
    endOffset: THREE.Vector3,
    endTarget: THREE.Vector3,
    endUp: THREE.Vector3,
    duration: number
  ): void {
    this.rotVelX = 0;
    this.rotVelY = 0;
    const endDist = endOffset.length();
    this.desiredDist = endDist;

    if (duration <= 0) {
      this.cameraAnim = null;
      this.target.copy(endTarget);
      this.offset.copy(endOffset);
      this.camera.up.copy(endUp).normalize();
      this.syncCameraTransform();
      return;
    }

    const startDir = this.offset.clone().normalize();
    const endDir = endOffset.clone().normalize();
    const dot = THREE.MathUtils.clamp(startDir.dot(endDir), -1, 1);
    const flipAngle = Math.acos(dot);

    // If flipping ~180 deg (Top <-> Bottom), rotate cleanly around vertical Y axis like flipping a PCB horizontally
    const flipAxis = new THREE.Vector3().crossVectors(startDir, endDir);
    if (flipAxis.lengthSq() < 1e-6) {
      flipAxis.set(0, 1, 0);
    } else {
      flipAxis.normalize();
    }

    this.cameraAnim = {
      startDir,
      endDir,
      startDist: this.offset.length(),
      endDist,
      startTarget: this.target.clone(),
      endTarget: endTarget.clone(),
      startUp: this.camera.up.clone().normalize(),
      endUp: endUp.clone().normalize(),
      flipAxis,
      flipAngle,
      startTime: performance.now(),
      duration,
    };
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.animFrameId = requestAnimationFrame(this.animate);

    if (this.cameraAnim) {
      const t = Math.min(
        1,
        (performance.now() - this.cameraAnim.startTime) / this.cameraAnim.duration
      );
      const e = 1 - Math.pow(1 - t, 3);

      const dir = this.cameraAnim.startDir
        .clone()
        .applyAxisAngle(this.cameraAnim.flipAxis, this.cameraAnim.flipAngle * e)
        .normalize();
      const dist = THREE.MathUtils.lerp(this.cameraAnim.startDist, this.cameraAnim.endDist, e);

      this.offset.copy(dir).multiplyScalar(dist);
      this.target.lerpVectors(this.cameraAnim.startTarget, this.cameraAnim.endTarget, e);
      this.camera.up.lerpVectors(this.cameraAnim.startUp, this.cameraAnim.endUp, e).normalize();
      this.syncCameraTransform();

      if (t >= 1) {
        this.cameraAnim = null;
      }
    } else {
      // Smooth angular inertia when mouse is released
      if (this.dragMode === 'none' && (Math.abs(this.rotVelX) > 1e-5 || Math.abs(this.rotVelY) > 1e-5)) {
        this.applyFreeRotation(this.rotVelX, this.rotVelY);
        this.rotVelX *= 0.86;
        this.rotVelY *= 0.86;
      }

      // Smooth zoom damping
      const curDist = this.offset.length();
      if (Math.abs(curDist - this.desiredDist) > 0.005) {
        const nextDist = curDist + (this.desiredDist - curDist) * 0.24;
        this.offset.setLength(nextDist);
        this.syncCameraTransform();
      }
    }

    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animFrameId);
    this.resizeObserver.disconnect();
    this.clearGroup(this.realisticGroup);
    this.clearGroup(this.drillGroup);
    this.clearGroup(this.componentsGroup);
    this.clearGroup(this.pin1MarkerGroup);
    this.envRenderTarget?.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
