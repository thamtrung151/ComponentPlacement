import './styles.css';
import {
  COMPONENT_CATEGORY_META,
  type BomGroup,
  type ComponentCategory,
  type ComponentItem,
  type PcbProject,
  type SolderMaskColor,
} from './pcb/types';
import {
  buildProjectFromRaw,
  createEmptyUploadState,
  ingestUploadedFiles,
  type RawUploadState,
} from './pcb/projectLoader';
import { createSyntheticDemoProject } from './pcb/syntheticDemo';
import {
  iconCheck,
  iconChevronLeft,
  iconChevronRight,
  iconClose,
  iconCopy,
  iconCrosshair,
  iconCube,
  iconFlip,
  iconLayers,
  iconSearch,
  iconUpload,
} from './ui/icons';
import {
  formatCompactPackageSize,
  inferComponentDimensions,
} from './viewer/componentMeshBuilder';
import { PcbSceneController } from './viewer/pcbScene';

type ListViewMode = 'bom' | 'flat';
type StatusFilter = 'all' | 'todo' | 'done';
type SideFilter = 'ALL' | 'T' | 'B';

interface AppState {
  rawUpload: RawUploadState;
  project: PcbProject | null;
  maskColor: SolderMaskColor;
  showSilkscreen: boolean;

  listView: ListViewMode;
  searchQuery: string;
  statusFilter: StatusFilter;
  sideFilter: SideFilter;

  selectedDesignator: string | null;
  activeBomGroupKey: string | null;
  expandedGroupKeys: Set<string>;
  solderedSet: Set<string>;

  showComponents: boolean;
  showLabels: boolean;
  dimSoldered: boolean;
  hideSoldered: boolean;

  uploadModalOpen: boolean;
  confirmResetPending: boolean;
}

const CATEGORY_LABEL: Record<ComponentCategory, string> = Object.fromEntries(
  COMPONENT_CATEGORY_META.map((m) => [m.id, m.labelVi])
) as Record<ComponentCategory, string>;

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function storageKey(sig: string): string {
  return `pcb_solder3d_progress_${sig}`;
}

function loadSavedSoldered(sig: string): Set<string> {
  try {
    const raw = localStorage.getItem(storageKey(sig));
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function saveSoldered(sig: string, set: Set<string>): void {
  try {
    localStorage.setItem(storageKey(sig), JSON.stringify(Array.from(set)));
  } catch {
    // Ignore storage quota issues in private browsing
  }
}

const state: AppState = {
  rawUpload: createEmptyUploadState(),
  project: null,
  maskColor: 'green',
  showSilkscreen: true,

  listView: 'bom',
  searchQuery: '',
  statusFilter: 'all',
  sideFilter: 'ALL',

  selectedDesignator: null,
  activeBomGroupKey: null,
  expandedGroupKeys: new Set(),
  solderedSet: new Set(),

  showComponents: true,
  showLabels: false,
  dimSoldered: true,
  hideSoldered: false,

  uploadModalOpen: false,
  confirmResetPending: false,
};

let sceneCtrl: PcbSceneController | null = null;
let toastTimer: number | null = null;

// Prevent mouse-wheel hijacking on numeric/range inputs
document.addEventListener(
  'wheel',
  () => {
    const el = document.activeElement as HTMLInputElement | null;
    if (el && el.tagName === 'INPUT' && (el.type === 'number' || el.type === 'range')) {
      el.blur();
    }
  },
  { passive: true }
);

function mountShell(): void {
  const app = document.getElementById('app')!;
  app.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="topbar-brand">
          <img src="./logo.png" alt="PCB Solder 3D" class="brand-logo" />
          <span class="brand-title">PCB Solder 3D</span>
          <span class="project-divider" id="projectDivider" style="display:none"></span>
          <span class="project-name" id="projectName"></span>
          <div class="board-switcher" id="boardSwitcher" style="display:none">
            <span class="project-divider"></span>
            <select class="board-select" id="boardSelect" aria-label="Chuyển bo mạch trong project" title="Chuyển bo mạch trong project"></select>
          </div>
        </div>

        <div class="health-strip" id="healthStrip" aria-label="Thông số bo mạch">
          <div class="health-item">
            <span class="health-label">Kích thước</span>
            <span class="health-value mono" id="statSize">-</span>
          </div>
          <div class="health-item">
            <span class="health-label">Cấu trúc</span>
            <span class="health-value tabular" id="statLayers">-</span>
          </div>
          <div class="health-item">
            <span class="health-label">Tiến độ hàn</span>
            <div class="health-progress-wrap">
              <span class="health-value mono" id="statProgress">0 / 0</span>
              <div class="progress-track"><div class="progress-fill" id="statProgressBar"></div></div>
            </div>
          </div>
        </div>

        <div class="topbar-actions">
          <div class="segmented" role="group" aria-label="Góc nhìn camera">
            <button type="button" class="seg-btn" id="camTopBtn" title="Nhìn thẳng mặt trên">Mặt trên</button>
            <button type="button" class="seg-btn" id="camBotBtn" title="Lật nhìn thẳng mặt dưới">Mặt dưới</button>
            <button type="button" class="seg-btn" id="camIsoBtn" title="Góc nhìn phối cảnh 3D">3D</button>
          </div>
          <button type="button" class="btn btn-primary" id="openUploadBtn">
            ${iconUpload()}
            <span>Tải file PCB</span>
          </button>
        </div>
      </header>

      <main class="workspace">
        <aside class="dock dock-left" aria-label="Danh sách linh kiện và BOM">
          <div class="dock-section" style="padding-bottom: 10px;">
            <div class="section-header" style="margin-bottom: 8px;">
              <h2 class="section-title">Danh sách linh kiện</h2>
              <div class="segmented">
                <button type="button" class="seg-btn active" id="viewBomBtn">Nhóm BOM</button>
                <button type="button" class="seg-btn" id="viewFlatBtn">Từng mã</button>
              </div>
            </div>

            <div class="search-box">
              <span class="search-icon">${iconSearch()}</span>
              <input
                type="search"
                id="searchInput"
                class="search-input"
                placeholder="Tìm mã, giá trị, kích thước, LCSC"
                autocomplete="off"
              />
            </div>

            <div class="filter-stack">
              <div class="filter-row" id="statusFilterGroup">
                <button type="button" class="pill-btn active" data-status="all">Tất cả</button>
                <button type="button" class="pill-btn" data-status="todo">Chưa hàn</button>
                <button type="button" class="pill-btn" data-status="done">Đã hàn</button>
              </div>
              <div class="filter-row" id="sideFilterGroup">
                <button type="button" class="pill-btn active" data-side="ALL">Cả 2 mặt</button>
                <button type="button" class="pill-btn" data-side="T">Mặt trên</button>
                <button type="button" class="pill-btn" data-side="B">Mặt dưới</button>
              </div>
            </div>
          </div>

          <div class="list-scroll" id="componentListHost"></div>
        </aside>

        <section class="viewport-stage" aria-label="Khung nhìn PCB 3D">
          <div class="canvas-host" id="canvasHost"></div>

          <div class="solder-hud hidden" id="solderHud">
            <div class="hud-primary">
              <span class="hud-des" id="hudDes">U1</span>
              <div class="hud-val-col">
                <div class="hud-val-line">
                  <span class="hud-size-pill mono" id="hudSize">0402</span>
                  <span class="hud-val" id="hudVal">100nF</span>
                </div>
                <div class="hud-sub">
                  <span id="hudSide">Mặt trên</span>
                  <span class="mono" id="hudRot">0°</span>
                </div>
              </div>
            </div>
            <div class="hud-divider"></div>
            <div class="hud-controls">
              <button type="button" class="btn btn-icon" id="hudPrevBtn" title="Linh kiện trước (P)">
                ${iconChevronLeft()}
              </button>
              <button type="button" class="btn btn-icon" id="hudNextBtn" title="Linh kiện tiếp theo (N)">
                ${iconChevronRight()}
              </button>
              <button type="button" class="btn btn-primary" id="hudSolderBtn" title="Phím cách (Space)">
                ${iconCheck()}
                <span id="hudSolderText">Đánh dấu đã hàn</span>
              </button>
              <button type="button" class="btn btn-sm" id="hudFlipBtn" title="Lật mặt mạch khớp linh kiện (F)">
                ${iconFlip()}
                <span>Lật mặt</span>
              </button>
            </div>
          </div>

          <div class="dropzone-overlay" id="dropzoneOverlay">
            <div class="dropzone-panel">
              <div class="dropzone-head">
                <img src="./logo.png" alt="PCB Solder 3D" class="dropzone-logo" />
                <div>
                  <h1 class="dropzone-title">Trình xem PCB 3D hỗ trợ hàn prototype</h1>
                  <p class="dropzone-desc">
                    Nạp trực tiếp tệp EasyEDA Pro (.epro2 / .epro) hoặc bộ tệp Gerber, CPL, BOM để hiển thị mạch thực tế 3D, đổi board và đánh dấu hàn.
                  </p>
                </div>
              </div>

              <div class="drop-target" id="initialDropTarget">
                <div class="drop-target-title">Kéo thả hoặc nhấn để chọn tệp .epro2 hoặc Gerber, CPL, BOM</div>
                <div class="drop-target-formats">Hỗ trợ EasyEDA Pro (.epro2, .epro nhiều board) hoặc Gerber (.zip / tệp rời), CPL và BOM (.xlsx, .csv)</div>
              </div>

              <div class="slot-grid">
                <button type="button" class="slot-btn" id="slotEproInit">
                  <div class="slot-label">EasyEDA Pro (.epro2)</div>
                  <div class="slot-sub" id="slotEproInitSub">1 tệp duy nhất (.epro2 / .epro)</div>
                </button>
                <button type="button" class="slot-btn" id="slotGerberInit">
                  <div class="slot-label">Gerber và Drill</div>
                  <div class="slot-sub" id="slotGerberInitSub">Chưa chọn (.zip / .gtl...)</div>
                </button>
                <button type="button" class="slot-btn" id="slotCplInit">
                  <div class="slot-label">Tọa độ CPL</div>
                  <div class="slot-sub" id="slotCplInitSub">Chưa chọn (.xlsx / .csv)</div>
                </button>
                <button type="button" class="slot-btn" id="slotBomInit">
                  <div class="slot-label">Danh mục BOM</div>
                  <div class="slot-sub" id="slotBomInitSub">Tùy chọn (.xlsx / .csv)</div>
                </button>
              </div>

              <div class="dropzone-footer">
                <span class="dropzone-privacy">Toàn bộ tệp được xử lý trực tiếp trên trình duyệt, không tải lên máy chủ.</span>
                <button type="button" class="btn" id="loadDemoBtn">
                  ${iconCube()}
                  <span>Mở mạch mẫu tổng hợp</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <aside class="dock dock-right" aria-label="Chi tiết linh kiện và tùy chỉnh hiển thị">
          <div class="dock-section" id="inspectorSection">
            <div class="section-header">
              <h2 class="section-title">Linh kiện đang chọn</h2>
              <span class="section-meta mono" id="inspectorPinHint"></span>
            </div>
            <div id="inspectorBody">
              <div class="inspector-empty">Nhấn vào linh kiện trên bo mạch 3D hoặc chọn từ danh sách bên trái.</div>
            </div>
          </div>

          <div class="dock-section">
            <div class="section-header">
              <h2 class="section-title">Hiển thị mạch 3D</h2>
            </div>

            <div class="control-label-line" style="margin-bottom:6px;">
              <span>Màu lớp phủ hàn (Solder Mask)</span>
            </div>
            <div class="mask-swatches" id="maskSwatches">
              <button type="button" class="swatch-btn active" data-mask="green">
                <span class="swatch-dot" style="background:#13502d"></span>Xanh lá
              </button>
              <button type="button" class="swatch-btn" data-mask="black">
                <span class="swatch-dot" style="background:#181a1b"></span>Đen
              </button>
              <button type="button" class="swatch-btn" data-mask="blue">
                <span class="swatch-dot" style="background:#103766"></span>Xanh
              </button>
              <button type="button" class="swatch-btn" data-mask="red">
                <span class="swatch-dot" style="background:#78171b"></span>Đỏ
              </button>
              <button type="button" class="swatch-btn" data-mask="white">
                <span class="swatch-dot" style="background:#e3e5df"></span>Trắng
              </button>
            </div>

            <div class="toggle-grid">
              <label class="toggle-check">
                <input type="checkbox" id="chkShowComps" checked />
                <span>Khối 3D</span>
              </label>
              <label class="toggle-check">
                <input type="checkbox" id="chkShowSilk" checked />
                <span>In lụa</span>
              </label>
              <label class="toggle-check">
                <input type="checkbox" id="chkShowLabels" />
                <span>Nhãn mã</span>
              </label>
              <label class="toggle-check">
                <input type="checkbox" id="chkDimSoldered" checked />
                <span>Làm mờ đã hàn</span>
              </label>
              <label class="toggle-check">
                <input type="checkbox" id="chkHideSoldered" />
                <span>Ẩn đã hàn</span>
              </label>
            </div>

            <div class="mouse-guide">
              <div>Chuột trái: xoay tự do 360° không khóa mặt</div>
              <div>Chuột phải hoặc Shift + kéo: dịch chuyển mạch</div>
              <div>Cuộn chuột: phóng to / thu nhỏ</div>
            </div>
          </div>

          <div class="dock-section">
            <details class="tertiary-details">
              <summary>
                <span>Tệp đã nạp và phím tắt</span>
                ${iconLayers()}
              </summary>
              <div class="tertiary-body">
                <div id="loadedFilesBody"></div>
                <div id="warningsBody"></div>
                <div class="shortcut-grid">
                  <span class="kbd">Space</span><span>Đánh dấu đã hàn / chưa hàn</span>
                  <span class="kbd">N / P</span><span>Chuyển linh kiện kế tiếp / trước</span>
                  <span class="kbd">F</span><span>Lật mặt Top / Bottom</span>
                  <span class="kbd">R</span><span>Đặt lại góc nhìn 3D</span>
                  <span class="kbd">Esc</span><span>Bỏ chọn linh kiện</span>
                </div>
                <div style="display:flex; gap:6px; margin-top:4px;">
                  <button type="button" class="btn btn-sm" id="resetProgressBtn" style="flex:1;">
                    Đặt lại tiến độ hàn
                  </button>
                </div>
              </div>
            </details>
          </div>
        </aside>
      </main>
    </div>

    <div class="hover-tooltip hidden" id="hoverTooltip"></div>
    <div class="drag-banner hidden" id="dragBanner">Thả tệp EasyEDA Pro (.epro2 / .epro) hoặc Gerber (.zip / tệp rời), CPL, BOM để nạp vào mạch 3D</div>
    <div class="toast" id="toast"></div>

    <div class="modal-backdrop hidden" id="uploadModal">
      <div class="modal-card">
        <div class="modal-head">
          <h2 class="modal-title">Nạp hoặc bổ sung tệp PCB</h2>
          <button type="button" class="btn btn-icon" id="closeModalBtn" aria-label="Đóng">
            ${iconClose()}
          </button>
        </div>

        <div class="drop-target" id="modalDropTarget">
          <div class="drop-target-title">Kéo thả hoặc nhấn chọn tệp .epro2 hoặc Gerber, CPL, BOM</div>
          <div class="drop-target-formats">Hỗ trợ nạp 1 tệp EasyEDA Pro (.epro2 / .epro) hoặc gộp bộ Gerber, CPL, BOM</div>
        </div>

        <div class="slot-grid">
          <button type="button" class="slot-btn" id="slotEproModal">
            <div class="slot-label">EasyEDA Pro (.epro2)</div>
            <div class="slot-sub" id="slotEproModalSub">Chưa nạp</div>
          </button>
          <button type="button" class="slot-btn" id="slotGerberModal">
            <div class="slot-label">Gerber và Drill</div>
            <div class="slot-sub" id="slotGerberModalSub">Chưa nạp</div>
          </button>
          <button type="button" class="slot-btn" id="slotCplModal">
            <div class="slot-label">Tọa độ CPL</div>
            <div class="slot-sub" id="slotCplModalSub">Chưa nạp</div>
          </button>
          <button type="button" class="slot-btn" id="slotBomModal">
            <div class="slot-label">Danh mục BOM</div>
            <div class="slot-sub" id="slotBomModalSub">Chưa nạp</div>
          </button>
        </div>

        <div class="dropzone-footer">
          <button type="button" class="btn btn-sm" id="clearProjectBtn">Tạo phiên nạp mới</button>
          <button type="button" class="btn btn-sm" id="loadDemoModalBtn">Mở mạch mẫu tổng hợp</button>
        </div>
      </div>
    </div>

    <input type="file" id="inputAuto" class="hidden-input" multiple accept=".epro2,.epro,.zip,.xlsx,.xls,.csv,.tsv,.txt,.gbr,.gtl,.gbl,.gto,.gbo,.gts,.gbs,.gtp,.gbp,.gko,.gm1,.g1,.g2,.g3,.g4,.drl,.xln,.gdd,.gdl,.pho" />
    <input type="file" id="inputEpro" class="hidden-input" accept=".epro2,.epro" />
    <input type="file" id="inputGerber" class="hidden-input" multiple accept=".zip,.gbr,.gtl,.gbl,.gto,.gbo,.gts,.gbs,.gtp,.gbp,.gko,.gm1,.g1,.g2,.g3,.g4,.drl,.xln,.gdd,.gdl,.pho,.txt" />
    <input type="file" id="inputCpl" class="hidden-input" accept=".xlsx,.xls,.csv,.tsv,.txt,.pos" />
    <input type="file" id="inputBom" class="hidden-input" accept=".xlsx,.xls,.csv,.tsv" />
  `;
}

function showToast(msg: string): void {
  const el = document.getElementById('toast')!;
  el.textContent = msg;
  el.classList.add('visible');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    el.classList.remove('visible');
    toastTimer = null;
  }, 2400);
}

function getComponentByDesignator(des: string | null): ComponentItem | null {
  if (!des || !state.project) return null;
  return state.project.components.find((c) => c.designator === des) ?? null;
}

function getActiveHighlightedSet(): Set<string> {
  if (!state.project || !state.activeBomGroupKey) return new Set();
  const group = state.project.bomGroups.find((g) => g.key === state.activeBomGroupKey);
  return group ? new Set(group.designators) : new Set();
}

function syncSceneSelection(): void {
  if (!sceneCtrl) return;
  sceneCtrl.setSelectionState({
    selectedDesignator: state.selectedDesignator,
    highlightedGroupDesignators: getActiveHighlightedSet(),
    solderedSet: state.solderedSet,
    sideFilter: state.sideFilter,
    hideSoldered: state.hideSoldered,
    dimSoldered: state.dimSoldered,
    showComponents: state.showComponents,
    showLabels: state.showLabels,
  });
}

function selectComponent(des: string | null, focus3d = false): void {
  state.selectedDesignator = des;
  if (des) {
    const comp = getComponentByDesignator(des);
    if (comp) {
      state.activeBomGroupKey = comp.bomGroupKey;
      state.expandedGroupKeys.add(comp.bomGroupKey);
      if (focus3d && sceneCtrl) {
        sceneCtrl.focusComponent(des);
      }
    }
  }
  syncSceneSelection();
  renderInspector();
  renderSolderHud();
  renderComponentList();
}

function toggleSoldered(des: string): void {
  if (!state.project) return;
  if (state.solderedSet.has(des)) {
    state.solderedSet.delete(des);
  } else {
    state.solderedSet.add(des);
  }
  saveSoldered(state.project.signature, state.solderedSet);
  syncSceneSelection();
  renderTopStats();
  renderInspector();
  renderSolderHud();
  renderComponentList();
}

function stepSelection(delta: 1 | -1): void {
  if (!state.project || state.project.components.length === 0) return;

  let pool: string[] = [];
  if (state.activeBomGroupKey) {
    const grp = state.project.bomGroups.find((g) => g.key === state.activeBomGroupKey);
    if (grp && grp.designators.length > 1) {
      pool = grp.designators;
    }
  }
  if (pool.length === 0) {
    pool = getFilteredComponents().map((c) => c.designator);
  }
  if (pool.length === 0) return;

  const curIdx = state.selectedDesignator ? pool.indexOf(state.selectedDesignator) : -1;
  const nextIdx = curIdx === -1 ? 0 : (curIdx + delta + pool.length) % pool.length;
  selectComponent(pool[nextIdx], true);
}

function getFilteredComponents(): ComponentItem[] {
  if (!state.project) return [];
  const q = state.searchQuery.trim().toLowerCase();
  return state.project.components.filter((c) => {
    if (state.sideFilter !== 'ALL' && c.side !== state.sideFilter) return false;
    const isDone = state.solderedSet.has(c.designator);
    if (state.statusFilter === 'todo' && isDone) return false;
    if (state.statusFilter === 'done' && !isDone) return false;
    if (!q) return true;
    const pkgSize = formatCompactPackageSize(c, sceneCtrl?.getPadMetrics(c.designator)).toLowerCase();
    return (
      c.designator.toLowerCase().includes(q) ||
      c.value.toLowerCase().includes(q) ||
      c.footprint.toLowerCase().includes(q) ||
      pkgSize.includes(q) ||
      c.mpn.toLowerCase().includes(q) ||
      c.supplierPart.toLowerCase().includes(q) ||
      CATEGORY_LABEL[c.category].toLowerCase().includes(q)
    );
  });
}

function getFilteredGroups(): Array<{ group: BomGroup; matchedDesignators: string[] }> {
  if (!state.project) return [];
  const allowed = new Set(getFilteredComponents().map((c) => c.designator));
  const out: Array<{ group: BomGroup; matchedDesignators: string[] }> = [];
  for (const g of state.project.bomGroups) {
    const matched = g.designators.filter((d) => allowed.has(d));
    if (matched.length > 0) {
      out.push({ group: g, matchedDesignators: matched });
    }
  }
  return out;
}

function renderBoardSwitcher(): void {
  const wrap = document.getElementById('boardSwitcher')!;
  const sel = document.getElementById('boardSelect') as HTMLSelectElement;
  const boards = state.rawUpload.sourceKind === 'epro' ? state.rawUpload.eproBoards : undefined;

  if (!boards || boards.length <= 1) {
    wrap.style.display = 'none';
    sel.innerHTML = '';
    return;
  }

  const activeIdx = state.rawUpload.activeBoardIndex ?? 0;
  wrap.style.display = 'flex';
  sel.innerHTML = boards
    .map((b, idx) => {
      const label = `${b.boardTitle || `Board ${idx + 1}`} (${b.components.length})`;
      return `<option value="${idx}" ${idx === activeIdx ? 'selected' : ''}>${esc(label)}</option>`;
    })
    .join('');
}

function renderTopStats(): void {
  const proj = state.project;
  const divider = document.getElementById('projectDivider')!;
  const nameEl = document.getElementById('projectName')!;
  const sizeEl = document.getElementById('statSize')!;
  const layersEl = document.getElementById('statLayers')!;
  const progEl = document.getElementById('statProgress')!;
  const barEl = document.getElementById('statProgressBar')!;
  const uploadBtn = document.getElementById('openUploadBtn')!;

  renderBoardSwitcher();

  if (!proj) {
    divider.style.display = 'none';
    nameEl.textContent = '';
    sizeEl.textContent = '-';
    layersEl.textContent = '-';
    progEl.textContent = '0 / 0';
    barEl.style.width = '0%';
    uploadBtn.classList.add('btn-primary');
    return;
  }

  divider.style.display = '';
  const hasMultiBoard =
    state.rawUpload.sourceKind === 'epro' && (state.rawUpload.eproBoards?.length ?? 0) > 1;
  nameEl.textContent =
    !hasMultiBoard && proj.boardTitle && proj.boardTitle !== proj.name
      ? `${proj.name} - ${proj.boardTitle}`
      : proj.name;
  sizeEl.textContent = `${proj.width.toFixed(1)} x ${proj.height.toFixed(1)} mm`;
  layersEl.textContent = `${proj.copperLayerCount} lớp đồng`;

  const total = proj.components.length;
  const done = proj.components.filter((c) => state.solderedSet.has(c.designator)).length;
  progEl.textContent = `${done} / ${total}`;
  barEl.style.width = total > 0 ? `${Math.round((done / total) * 100)}%` : '0%';
  uploadBtn.classList.remove('btn-primary');
}

function renderComponentList(): void {
  const host = document.getElementById('componentListHost')!;
  if (!state.project) {
    host.innerHTML = `<div class="empty-list-note">Chưa nạp bo mạch.</div>`;
    return;
  }
  if (state.project.components.length === 0) {
    host.innerHTML = `<div class="empty-list-note">Đã nạp Gerber 3D. Tải thêm tệp CPL (và BOM) để hiển thị và đánh dấu hàn linh kiện.</div>`;
    return;
  }

  const byDes = new Map(state.project.components.map((c) => [c.designator, c]));

  if (state.listView === 'bom') {
    const groups = getFilteredGroups();
    if (groups.length === 0) {
      host.innerHTML = `<div class="empty-list-note">Không có linh kiện khớp bộ lọc hiện tại.</div>`;
      return;
    }

    // Group rows visually under category headers (Điện trở, Tụ điện, Cuộn cảm, ...)
    const byCat = new Map<ComponentCategory, Array<{ group: BomGroup; matchedDesignators: string[] }>>();
    for (const item of groups) {
      const cat = item.group.category;
      if (!byCat.has(cat)) byCat.set(cat, []);
      byCat.get(cat)!.push(item);
    }

    const htmlParts: string[] = [];
    for (const catMeta of COMPONENT_CATEGORY_META) {
      const catGroups = byCat.get(catMeta.id);
      if (!catGroups || catGroups.length === 0) continue;

      let catTotal = 0;
      let catDone = 0;
      for (const { matchedDesignators } of catGroups) {
        catTotal += matchedDesignators.length;
        catDone += matchedDesignators.filter((d) => state.solderedSet.has(d)).length;
      }

      htmlParts.push(
        `<div class="category-header">
          <span class="category-name">${esc(catMeta.labelVi)}</span>
          <span class="category-count mono ${catDone === catTotal ? 'complete' : ''}">${catDone}/${catTotal}</span>
        </div>`
      );

      for (const { group, matchedDesignators } of catGroups) {
        const doneCount = matchedDesignators.filter((d) => state.solderedSet.has(d)).length;
        const total = matchedDesignators.length;
        const isComplete = doneCount === total && total > 0;
        const isActive = state.activeBomGroupKey === group.key;
        const isExpanded = state.expandedGroupKeys.has(group.key) || isActive;
        const sampleComp = byDes.get(matchedDesignators[0])!;
        const pkgSize = formatCompactPackageSize(sampleComp, sceneCtrl?.getPadMetrics(sampleComp.designator));

        const chipsHtml = isExpanded
          ? `<div class="bom-chip-grid">
              ${matchedDesignators
                .map((des) => {
                  const comp = byDes.get(des)!;
                  const isSel = state.selectedDesignator === des;
                  const isSol = state.solderedSet.has(des);
                  const cls = [
                    'des-chip',
                    isSel ? 'selected' : '',
                    isSol ? 'soldered' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');
                  const dotCls = comp.side === 'T' ? 'top' : 'bot';
                  return `<button type="button" class="${cls}" data-des="${esc(des)}" title="${esc(des)} ${esc(pkgSize)} ${esc(comp.value)} (${comp.side === 'T' ? 'Mặt trên' : 'Mặt dưới'})">
                    <span class="side-dot ${dotCls}"></span>
                    <span>${esc(des)}</span>
                  </button>`;
                })
                .join('')}
            </div>`
          : '';

        const subParts = [esc(pkgSize)];
        if (group.supplierPart) subParts.push(esc(group.supplierPart));

        htmlParts.push(`<div class="bom-group-row ${isActive ? 'active-group' : ''} ${isComplete ? 'done-group' : ''}" data-group="${esc(group.key)}">
          <button type="button" class="bom-group-head" data-group-toggle="${esc(group.key)}">
            <div class="bom-group-main">
              <div class="bom-group-value">${esc(group.value)}</div>
              <div class="bom-group-sub">
                <span>${subParts.join(' - ')}</span>
              </div>
            </div>
            <span class="bom-count-badge mono ${isComplete ? 'complete' : ''}">${doneCount}/${total}</span>
          </button>
          ${chipsHtml}
        </div>`);
      }
    }

    host.innerHTML = htmlParts.join('');
  } else {
    const items = getFilteredComponents();
    if (items.length === 0) {
      host.innerHTML = `<div class="empty-list-note">Không có linh kiện khớp bộ lọc hiện tại.</div>`;
      return;
    }

    const byCat = new Map<ComponentCategory, ComponentItem[]>();
    for (const c of items) {
      if (!byCat.has(c.category)) byCat.set(c.category, []);
      byCat.get(c.category)!.push(c);
    }

    const htmlParts: string[] = [];
    for (const catMeta of COMPONENT_CATEGORY_META) {
      const catItems = byCat.get(catMeta.id);
      if (!catItems || catItems.length === 0) continue;

      const catDone = catItems.filter((c) => state.solderedSet.has(c.designator)).length;
      htmlParts.push(
        `<div class="category-header">
          <span class="category-name">${esc(catMeta.labelVi)}</span>
          <span class="category-count mono ${catDone === catItems.length ? 'complete' : ''}">${catDone}/${catItems.length}</span>
        </div>`
      );

      for (const c of catItems) {
        const isSel = state.selectedDesignator === c.designator;
        const isSol = state.solderedSet.has(c.designator);
        const pkgSize = formatCompactPackageSize(c, sceneCtrl?.getPadMetrics(c.designator));
        htmlParts.push(`<div class="comp-row ${isSel ? 'selected' : ''} ${isSol ? 'soldered' : ''}" data-row-des="${esc(c.designator)}">
          <button type="button" class="solder-check ${isSol ? 'checked' : ''}" data-toggle-solder="${esc(c.designator)}" aria-label="Đánh dấu đã hàn ${esc(c.designator)}">
            ${isSol ? iconCheck() : ''}
          </button>
          <span class="comp-row-des">${esc(c.designator)}</span>
          <div class="comp-row-info">
            <div class="comp-row-val">${esc(c.value)}</div>
            <div class="comp-row-fp mono">${esc(pkgSize)}</div>
          </div>
          <span class="side-pill">
            <span class="side-dot ${c.side === 'T' ? 'top' : 'bot'}"></span>${c.side}
          </span>
        </div>`);
      }
    }

    host.innerHTML = htmlParts.join('');
  }
}

function renderInspector(): void {
  const body = document.getElementById('inspectorBody')!;
  const hint = document.getElementById('inspectorPinHint')!;
  const comp = getComponentByDesignator(state.selectedDesignator);

  if (!comp) {
    hint.textContent = '';
    body.innerHTML = `<div class="inspector-empty">Nhấn vào linh kiện trên bo mạch 3D hoặc chọn từ danh sách bên trái.</div>`;
    return;
  }

  const isSol = state.solderedSet.has(comp.designator);
  const padMetrics = sceneCtrl?.getPadMetrics(comp.designator);
  const dims = inferComponentDimensions(comp, padMetrics);
  const pkgSize = dims.compactLabel;
  hint.textContent = comp.pins > 0 ? `${comp.pins} chân` : '';

  const rows: Array<{ key: string; val: string; mono?: boolean; copy?: string }> = [
    { key: 'Loại', val: CATEGORY_LABEL[comp.category] },
    {
      key: 'Kích thước',
      val: `${pkgSize} (${dims.length.toFixed(1)} x ${dims.width.toFixed(1)} mm)`,
      mono: true,
    },
    {
      key: 'Mặt lắp',
      val: comp.side === 'T' ? 'Mặt trên (Top - T)' : 'Mặt dưới (Bottom - B)',
    },
    { key: 'Góc xoay', val: `${comp.rotation.toFixed(0)}°`, mono: true },
    { key: 'Tọa độ tâm', val: `${comp.x.toFixed(3)}, ${comp.y.toFixed(3)} mm`, mono: true },
  ];

  if (comp.pad1X !== undefined && comp.pad1Y !== undefined) {
    rows.push({
      key: 'Tọa độ chân 1',
      val: `${comp.pad1X.toFixed(3)}, ${comp.pad1Y.toFixed(3)} mm`,
      mono: true,
    });
  }

  rows.push({ key: 'Footprint', val: comp.footprint, mono: true });

  if (comp.mpn) {
    rows.push({ key: 'Mã hãng (MPN)', val: comp.mpn, mono: true, copy: comp.mpn });
  }
  if (comp.manufacturer) {
    rows.push({ key: 'Hãng sản xuất', val: comp.manufacturer });
  }
  if (comp.supplierPart) {
    const label = comp.supplier ? `Mã ${comp.supplier}` : 'Mã nhà cung cấp';
    rows.push({ key: label, val: comp.supplierPart, mono: true, copy: comp.supplierPart });
  }

  body.innerHTML = `
    <div class="inspector-hero">
      <div style="min-width:0;">
        <div class="inspector-des ${isSol ? 'is-soldered' : ''}">${esc(comp.designator)}</div>
        <div class="inspector-val">${esc(comp.value)}</div>
      </div>
      <span class="side-pill" style="padding:3px 7px; font-size:11px;">
        <span class="side-dot ${comp.side === 'T' ? 'top' : 'bot'}"></span>
        ${comp.side === 'T' ? 'Top' : 'Bot'}
      </span>
    </div>

    <div class="inspector-actions">
      <button type="button" class="btn ${isSol ? 'btn-soldered' : 'btn-primary'}" id="inspSolderBtn">
        ${iconCheck()}
        <span>${isSol ? 'Đã hàn' : 'Đánh dấu đã hàn'}</span>
      </button>
      <button type="button" class="btn btn-icon" id="inspFocusBtn" title="Phóng tới linh kiện">
        ${iconCrosshair()}
      </button>
      <button type="button" class="btn btn-icon" id="inspFlipBtn" title="Lật sang mặt chứa linh kiện">
        ${iconFlip()}
      </button>
    </div>

    <div class="kv-table">
      ${rows
        .map(
          (r) => `<div class="kv-row">
            <span class="kv-key">${esc(r.key)}</span>
            <span class="kv-val ${r.mono ? 'mono' : ''}">
              <span>${esc(r.val)}</span>
              ${
                r.copy
                  ? `<button type="button" class="copy-mini" data-copy="${esc(r.copy)}" title="Sao chép">${iconCopy()}</button>`
                  : ''
              }
            </span>
          </div>`
        )
        .join('')}
    </div>
  `;

  document.getElementById('inspSolderBtn')?.addEventListener('click', () => {
    toggleSoldered(comp.designator);
  });
  document.getElementById('inspFocusBtn')?.addEventListener('click', () => {
    sceneCtrl?.focusComponent(comp.designator);
  });
  document.getElementById('inspFlipBtn')?.addEventListener('click', () => {
    sceneCtrl?.setCameraPreset(comp.side === 'T' ? 'top' : 'bottom');
  });
  body.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.copy ?? '';
      navigator.clipboard?.writeText(val).then(() => showToast(`Đã sao chép ${val}`));
    });
  });
}

function renderSolderHud(): void {
  const hud = document.getElementById('solderHud')!;
  const comp = getComponentByDesignator(state.selectedDesignator);
  if (!comp) {
    hud.classList.add('hidden');
    return;
  }

  hud.classList.remove('hidden');
  const isSol = state.solderedSet.has(comp.designator);
  const pkgSize = formatCompactPackageSize(comp, sceneCtrl?.getPadMetrics(comp.designator));

  const desEl = document.getElementById('hudDes')!;
  desEl.textContent = comp.designator;
  desEl.classList.toggle('is-soldered', isSol);

  document.getElementById('hudSize')!.textContent = pkgSize;
  document.getElementById('hudVal')!.textContent = comp.value;
  document.getElementById('hudSide')!.textContent = comp.side === 'T' ? 'Mặt trên (T)' : 'Mặt dưới (B)';
  document.getElementById('hudRot')!.textContent = `${comp.rotation.toFixed(0)}°`;

  const solderBtn = document.getElementById('hudSolderBtn')!;
  const solderTxt = document.getElementById('hudSolderText')!;
  solderBtn.className = `btn ${isSol ? 'btn-soldered' : 'btn-primary'}`;
  solderTxt.textContent = isSol ? 'Đã hàn' : 'Đánh dấu đã hàn';
}

function renderTertiaryFilesInfo(): void {
  const filesBody = document.getElementById('loadedFilesBody')!;
  const warnBody = document.getElementById('warningsBody')!;
  const proj = state.project;

  if (!proj) {
    filesBody.innerHTML = '<div>Chưa nạp tệp nào.</div>';
    warnBody.innerHTML = '';
    return;
  }

  const s = proj.filesSummary;
  const recognizedGerbers = s.gerberFiles.filter((f) => f.role !== 'ignored').length;
  if (s.eproFileName) {
    const boardCount = state.rawUpload.eproBoards?.length ?? 1;
    filesBody.innerHTML = `
      <div class="file-tag-list">
        <div class="file-tag-row">
          <span>EasyEDA Pro</span>
          <span class="mono">${esc(s.eproFileName)}</span>
        </div>
        <div class="file-tag-row">
          <span>Bo mạch hiện tại</span>
          <span class="mono">${esc(proj.boardTitle ?? proj.name)} (${boardCount} board)</span>
        </div>
        <div class="file-tag-row">
          <span>Lớp tái dựng</span>
          <span class="mono">${recognizedGerbers} lớp</span>
        </div>
      </div>
    `;
  } else {
    filesBody.innerHTML = `
      <div class="file-tag-list">
        <div class="file-tag-row">
          <span>Gerber và Drill</span>
          <span class="mono">${recognizedGerbers} lớp</span>
        </div>
        <div class="file-tag-row">
          <span>Tọa độ CPL</span>
          <span class="mono">${esc(s.cplFileName ?? 'Chưa nạp')}</span>
        </div>
        <div class="file-tag-row">
          <span>Danh mục BOM</span>
          <span class="mono">${esc(s.bomFileName ?? 'Chưa nạp')}</span>
        </div>
      </div>
    `;
  }

  if (s.warnings.length > 0) {
    warnBody.innerHTML = `<div class="warning-list">${s.warnings.map((w) => `<div>${esc(w)}</div>`).join('')}</div>`;
  } else {
    warnBody.innerHTML = '';
  }
}

function renderUploadSlots(): void {
  const raw = state.rawUpload;
  const isEpro = raw.sourceKind === 'epro' && Boolean(raw.eproFileName);
  const eproText = isEpro
    ? `${raw.eproFileName} (${raw.eproBoards?.length ?? 0} board)`
    : '1 tệp duy nhất (.epro2 / .epro)';
  const gerberText =
    raw.gerberSources.length > 0
      ? `${raw.gerberSources.length} tệp đã nạp`
      : 'Chưa chọn (.zip / .gtl...)';
  const cplText = raw.cplSource ? raw.cplSource.fileName : 'Chưa chọn (.xlsx / .csv)';
  const bomText = raw.bomSource ? raw.bomSource.fileName : 'Tùy chọn (.xlsx / .csv)';

  const pairs: Array<[string, string, boolean]> = [
    ['slotEproInit', eproText, isEpro],
    ['slotGerberInit', gerberText, raw.gerberSources.length > 0],
    ['slotCplInit', cplText, Boolean(raw.cplSource)],
    ['slotBomInit', bomText, Boolean(raw.bomSource)],
    ['slotEproModal', eproText, isEpro],
    ['slotGerberModal', gerberText, raw.gerberSources.length > 0],
    ['slotCplModal', cplText, Boolean(raw.cplSource)],
    ['slotBomModal', bomText, Boolean(raw.bomSource)],
  ];

  for (const [id, text, loaded] of pairs) {
    const btn = document.getElementById(id);
    const sub = document.getElementById(`${id}Sub`);
    if (btn) btn.classList.toggle('loaded', loaded);
    if (sub) sub.textContent = text;
  }
}

function switchBoard(index: number): void {
  const boards = state.rawUpload.eproBoards;
  if (!boards || index < 0 || index >= boards.length) return;
  state.rawUpload.activeBoardIndex = index;
  const target = boards[index];
  activateProject(target);
  showToast(`Đã chuyển sang ${target.boardTitle ?? `Board ${index + 1}`} (${target.components.length} linh kiện)`);
}

function activateProject(project: PcbProject): void {
  state.project = project;
  state.selectedDesignator = null;
  state.activeBomGroupKey = null;
  state.expandedGroupKeys.clear();
  state.confirmResetPending = false;
  state.solderedSet = loadSavedSoldered(project.signature);

  document.getElementById('dropzoneOverlay')!.classList.add('hidden');
  setUploadModalOpen(false);

  sceneCtrl?.loadProject(project);
  syncSceneSelection();
  renderTopStats();
  renderComponentList();
  renderInspector();
  renderSolderHud();
  renderTertiaryFilesInfo();
  renderUploadSlots();
}

async function handleFilesInput(
  fileList: FileList | File[],
  slotHint: 'auto' | 'epro' | 'gerber' | 'cpl' | 'bom' = 'auto'
): Promise<void> {
  const files = Array.from(fileList);
  if (files.length === 0) return;

  try {
    const baseState = state.project?.isSyntheticDemo
      ? createEmptyUploadState()
      : state.rawUpload;

    const { state: nextRaw, warnings } = await ingestUploadedFiles(files, baseState, slotHint);
    state.rawUpload = nextRaw;
    renderUploadSlots();

    if (nextRaw.sourceKind === 'epro') {
      const boards = nextRaw.eproBoards ?? [];
      if (boards.length > 0) {
        const active = boards[nextRaw.activeBoardIndex ?? 0];
        activateProject(active);
        const boardNote = boards.length > 1 ? ` (${boards.length} board)` : '';
        showToast(
          `Đã nạp ${active.boardTitle ?? active.name}${boardNote}: ${active.components.length} linh kiện`
        );
      } else {
        showToast(warnings[0] ?? 'Không đọc được bo mạch PCB từ tệp .epro2');
      }
      return;
    }

    if (nextRaw.gerberSources.length > 0 || nextRaw.cplSource) {
      const project = buildProjectFromRaw(nextRaw, warnings);
      activateProject(project);
      showToast(
        `Đã nạp ${project.components.length} linh kiện và ${Object.keys(project.layers).length} lớp Gerber`
      );
    } else if (warnings.length > 0) {
      showToast(warnings[0]);
    } else {
      showToast('Đã ghi nhận tệp BOM, hãy nạp thêm Gerber hoặc CPL để dựng 3D');
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Lỗi đọc tệp PCB';
    showToast(msg);
  }
}

function setUploadModalOpen(open: boolean): void {
  state.uploadModalOpen = open;
  document.getElementById('uploadModal')!.classList.toggle('hidden', !open);
}

function wireEvents(): void {
  const canvasHost = document.getElementById('canvasHost')!;
  const tooltip = document.getElementById('hoverTooltip')!;

  sceneCtrl = new PcbSceneController(canvasHost, {
    onSelectComponent: (des) => {
      selectComponent(des, false);
    },
    onHoverComponent: (des, pos) => {
      if (!des || !pos) {
        tooltip.classList.add('hidden');
        return;
      }
      const comp = getComponentByDesignator(des);
      if (!comp) {
        tooltip.classList.add('hidden');
        return;
      }
      const isSol = state.solderedSet.has(des);
      const pkgSize = formatCompactPackageSize(comp, sceneCtrl?.getPadMetrics(comp.designator));
      tooltip.innerHTML = `
        <span class="mono tooltip-des" style="color:${isSol ? 'var(--accent)' : 'var(--focus)'}">${esc(comp.designator)}</span>
        <span class="mono tooltip-size">${esc(pkgSize)}</span>
        <span class="tooltip-val">${esc(comp.value)}</span>
        <span class="side-pill"><span class="side-dot ${comp.side === 'T' ? 'top' : 'bot'}"></span>${comp.side}</span>
      `;
      tooltip.style.left = `${Math.min(window.innerWidth - 280, pos.x + 14)}px`;
      tooltip.style.top = `${Math.max(54, pos.y - 36)}px`;
      tooltip.classList.remove('hidden');
    },
  });

  // Topbar Camera Controls
  document.getElementById('camTopBtn')!.addEventListener('click', () => sceneCtrl?.setCameraPreset('top'));
  document.getElementById('camBotBtn')!.addEventListener('click', () => sceneCtrl?.setCameraPreset('bottom'));
  document.getElementById('camIsoBtn')!.addEventListener('click', () => sceneCtrl?.setCameraPreset('iso'));
  document.getElementById('openUploadBtn')!.addEventListener('click', () => {
    if (!state.project) {
      document.getElementById('inputAuto')!.click();
    } else {
      setUploadModalOpen(true);
    }
  });

  // Multi-board Switcher (visible when .epro2 contains >= 2 boards)
  const boardSelect = document.getElementById('boardSelect') as HTMLSelectElement;
  boardSelect.addEventListener('change', () => {
    const idx = Number(boardSelect.value);
    if (Number.isInteger(idx)) switchBoard(idx);
  });

  // Upload Inputs & Dropzones
  const inputAuto = document.getElementById('inputAuto') as HTMLInputElement;
  const inputEpro = document.getElementById('inputEpro') as HTMLInputElement;
  const inputGerber = document.getElementById('inputGerber') as HTMLInputElement;
  const inputCpl = document.getElementById('inputCpl') as HTMLInputElement;
  const inputBom = document.getElementById('inputBom') as HTMLInputElement;

  inputAuto.addEventListener('change', () => {
    if (inputAuto.files) handleFilesInput(inputAuto.files, 'auto');
    inputAuto.value = '';
  });
  inputEpro.addEventListener('change', () => {
    if (inputEpro.files) handleFilesInput(inputEpro.files, 'epro');
    inputEpro.value = '';
  });
  inputGerber.addEventListener('change', () => {
    if (inputGerber.files) handleFilesInput(inputGerber.files, 'gerber');
    inputGerber.value = '';
  });
  inputCpl.addEventListener('change', () => {
    if (inputCpl.files) handleFilesInput(inputCpl.files, 'cpl');
    inputCpl.value = '';
  });
  inputBom.addEventListener('change', () => {
    if (inputBom.files) handleFilesInput(inputBom.files, 'bom');
    inputBom.value = '';
  });

  document.getElementById('initialDropTarget')!.addEventListener('click', () => inputAuto.click());
  document.getElementById('modalDropTarget')!.addEventListener('click', () => inputAuto.click());
  document.getElementById('slotEproInit')!.addEventListener('click', () => inputEpro.click());
  document.getElementById('slotGerberInit')!.addEventListener('click', () => inputGerber.click());
  document.getElementById('slotCplInit')!.addEventListener('click', () => inputCpl.click());
  document.getElementById('slotBomInit')!.addEventListener('click', () => inputBom.click());
  document.getElementById('slotEproModal')!.addEventListener('click', () => inputEpro.click());
  document.getElementById('slotGerberModal')!.addEventListener('click', () => inputGerber.click());
  document.getElementById('slotCplModal')!.addEventListener('click', () => inputCpl.click());
  document.getElementById('slotBomModal')!.addEventListener('click', () => inputBom.click());

  document.getElementById('closeModalBtn')!.addEventListener('click', () => setUploadModalOpen(false));
  document.getElementById('uploadModal')!.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) setUploadModalOpen(false);
  });

  const loadSyntheticDemo = (): void => {
    state.rawUpload = createEmptyUploadState();
    const demo = createSyntheticDemoProject();
    activateProject(demo);
    showToast('Đã mở mạch mẫu tổng hợp 4 lớp');
  };
  document.getElementById('loadDemoBtn')!.addEventListener('click', loadSyntheticDemo);
  document.getElementById('loadDemoModalBtn')!.addEventListener('click', loadSyntheticDemo);

  document.getElementById('clearProjectBtn')!.addEventListener('click', () => {
    state.rawUpload = createEmptyUploadState();
    state.project = null;
    state.selectedDesignator = null;
    state.activeBomGroupKey = null;
    setUploadModalOpen(false);
    document.getElementById('dropzoneOverlay')!.classList.remove('hidden');
    renderTopStats();
    renderComponentList();
    renderInspector();
    renderSolderHud();
    renderTertiaryFilesInfo();
    renderUploadSlots();
  });

  // Global Window Drag & Drop
  let dragDepth = 0;
  const dragBanner = document.getElementById('dragBanner')!;
  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    dragBanner.classList.remove('hidden');
  });
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  window.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) dragBanner.classList.add('hidden');
  });
  window.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    dragBanner.classList.add('hidden');
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      handleFilesInput(e.dataTransfer.files, 'auto');
    }
  });

  // Left Dock List View, Search & Filters
  document.getElementById('viewBomBtn')!.addEventListener('click', () => {
    state.listView = 'bom';
    document.getElementById('viewBomBtn')!.classList.add('active');
    document.getElementById('viewFlatBtn')!.classList.remove('active');
    renderComponentList();
  });
  document.getElementById('viewFlatBtn')!.addEventListener('click', () => {
    state.listView = 'flat';
    document.getElementById('viewFlatBtn')!.classList.add('active');
    document.getElementById('viewBomBtn')!.classList.remove('active');
    renderComponentList();
  });

  const searchInput = document.getElementById('searchInput') as HTMLInputElement;
  searchInput.addEventListener('input', () => {
    state.searchQuery = searchInput.value;
    renderComponentList();
  });

  document.getElementById('statusFilterGroup')!.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-status]');
    if (!btn) return;
    state.statusFilter = btn.dataset.status as StatusFilter;
    document
      .querySelectorAll('#statusFilterGroup .pill-btn')
      .forEach((b) => b.classList.toggle('active', b === btn));
    renderComponentList();
  });

  document.getElementById('sideFilterGroup')!.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-side]');
    if (!btn) return;
    state.sideFilter = btn.dataset.side as SideFilter;
    document
      .querySelectorAll('#sideFilterGroup .pill-btn')
      .forEach((b) => b.classList.toggle('active', b === btn));
    syncSceneSelection();
    renderComponentList();
  });

  // Delegated click handler for BOM Groups & Flat Component List
  document.getElementById('componentListHost')!.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;

    const solderToggle = target.closest<HTMLButtonElement>('[data-toggle-solder]');
    if (solderToggle) {
      e.stopPropagation();
      toggleSoldered(solderToggle.dataset.toggleSolder!);
      return;
    }

    const chip = target.closest<HTMLButtonElement>('[data-des]');
    if (chip) {
      e.stopPropagation();
      selectComponent(chip.dataset.des!, true);
      return;
    }

    const row = target.closest<HTMLElement>('[data-row-des]');
    if (row) {
      selectComponent(row.dataset.rowDes!, true);
      return;
    }

    const groupBtn = target.closest<HTMLButtonElement>('[data-group-toggle]');
    if (groupBtn && state.project) {
      const key = groupBtn.dataset.groupToggle!;
      const isSameActive = state.activeBomGroupKey === key;
      if (isSameActive && state.expandedGroupKeys.has(key)) {
        state.expandedGroupKeys.delete(key);
        state.activeBomGroupKey = null;
        syncSceneSelection();
        renderComponentList();
        return;
      }

      state.activeBomGroupKey = key;
      state.expandedGroupKeys.add(key);
      const grp = state.project.bomGroups.find((g) => g.key === key);
      if (grp) {
        const firstTodo = grp.designators.find((d) => !state.solderedSet.has(d)) ?? grp.designators[0];
        if (firstTodo) {
          state.selectedDesignator = firstTodo;
        }
      }
      syncSceneSelection();
      renderInspector();
      renderSolderHud();
      renderComponentList();
    }
  });

  // Floating Soldering HUD Controls
  document.getElementById('hudSolderBtn')!.addEventListener('click', () => {
    if (state.selectedDesignator) toggleSoldered(state.selectedDesignator);
  });
  document.getElementById('hudPrevBtn')!.addEventListener('click', () => stepSelection(-1));
  document.getElementById('hudNextBtn')!.addEventListener('click', () => stepSelection(1));
  document.getElementById('hudFlipBtn')!.addEventListener('click', () => {
    const comp = getComponentByDesignator(state.selectedDesignator);
    if (comp) {
      sceneCtrl?.setCameraPreset(comp.side === 'T' ? 'top' : 'bottom');
    }
  });

  // Right Dock Display Controls
  document.getElementById('maskSwatches')!.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-mask]');
    if (!btn) return;
    state.maskColor = btn.dataset.mask as SolderMaskColor;
    document
      .querySelectorAll('#maskSwatches .swatch-btn')
      .forEach((b) => b.classList.toggle('active', b === btn));
    sceneCtrl?.setSolderMaskColor(state.maskColor);
  });

  const bindToggle = (id: string, onChange: (checked: boolean) => void): void => {
    const el = document.getElementById(id) as HTMLInputElement;
    el.addEventListener('change', () => onChange(el.checked));
  };
  bindToggle('chkShowComps', (v) => {
    state.showComponents = v;
    syncSceneSelection();
  });
  bindToggle('chkShowSilk', (v) => {
    state.showSilkscreen = v;
    sceneCtrl?.setShowSilkscreen(v);
  });
  bindToggle('chkShowLabels', (v) => {
    state.showLabels = v;
    syncSceneSelection();
  });
  bindToggle('chkDimSoldered', (v) => {
    state.dimSoldered = v;
    syncSceneSelection();
  });
  bindToggle('chkHideSoldered', (v) => {
    state.hideSoldered = v;
    syncSceneSelection();
  });

  // Reset Soldering Progress (2-step inline confirm)
  const resetBtn = document.getElementById('resetProgressBtn')!;
  resetBtn.addEventListener('click', () => {
    if (!state.project) return;
    if (!state.confirmResetPending) {
      state.confirmResetPending = true;
      resetBtn.textContent = 'Nhấn lần nữa để xác nhận xóa tiến độ';
      window.setTimeout(() => {
        state.confirmResetPending = false;
        resetBtn.textContent = 'Đặt lại tiến độ hàn';
      }, 3200);
      return;
    }
    state.confirmResetPending = false;
    resetBtn.textContent = 'Đặt lại tiến độ hàn';
    state.solderedSet.clear();
    saveSoldered(state.project.signature, state.solderedSet);
    syncSceneSelection();
    renderTopStats();
    renderComponentList();
    renderInspector();
    renderSolderHud();
    showToast('Đã đặt lại tiến độ hàn về 0');
  });

  // Global Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    const tag = (document.activeElement?.tagName ?? '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!state.project) return;

    if (e.code === 'Space' && state.selectedDesignator) {
      e.preventDefault();
      toggleSoldered(state.selectedDesignator);
    } else if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      stepSelection(1);
    } else if (e.key === 'p' || e.key === 'P') {
      e.preventDefault();
      stepSelection(-1);
    } else if (e.key === 'f' || e.key === 'F') {
      const comp = getComponentByDesignator(state.selectedDesignator);
      sceneCtrl?.setCameraPreset(comp && comp.side === 'B' ? 'bottom' : 'top');
    } else if (e.key === 'r' || e.key === 'R') {
      sceneCtrl?.setCameraPreset('iso');
    } else if (e.key === 'Escape') {
      if (state.uploadModalOpen) {
        setUploadModalOpen(false);
      } else {
        state.activeBomGroupKey = null;
        selectComponent(null, false);
      }
    }
  });
}

mountShell();
wireEvents();
renderComponentList();
renderTertiaryFilesInfo();
renderUploadSlots();
