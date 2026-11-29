import { WORLD_ORDER, WORLDS, resolveWorldId } from "./themes.js";
import { getBeatState } from "./meridian-topology.js";

const WEEK = "日一二三四五六";
const p2 = (n) => String(n).padStart(2, "0");

const SHORT_ORGAN = {
  GB: "胆", LR: "肝", LU: "肺", LI: "大肠", ST: "胃", SP: "脾",
  HT: "心", SI: "小肠", BL: "膀胱", KI: "肾", PC: "心包", TE: "三焦",
};

const WORLD_PANEL_BADGES = {
  cyber: "TACTICAL INSPECT // 12-MERIDIAN",
  bronze: "天圣铜人 · 典藏经脉笺",
  quantum: "LINGSHU ARCHIVE · 养生详卡",
};

/**
 * v0.4.0 Three-World Adaptive UI Controller:
 * - World 1 (cyber):   Top-left tactical chrono pod + 3D-projected gimbal beacons + chamfered right wing + bottom console
 * - World 2 (bronze):  Left vertical Song calligraphy colophon + vermilion seal + bottom 12-branch gilded ruler + black-gold plaque
 * - World 3 (quantum): Top minimal ultra-thin clock + collapsed-by-default drawer + floating glass capsule dock (90% pure canvas)
 * - Unified 1Hz DOM throttle, Home/R/Esc recenter shortcuts, Rust IPC & Lively sync.
 */
export class UIController {
  constructor(ziwuData, acupoints, callbacks) {
    this.ziwu = ziwuData;
    this.acupoints = acupoints;
    this.cb = callbacks;

    this.lastSecKey = "";
    this.lastRenderedMeridian = null;
    this.lastIsManual = null;
    this.lastBeatKey = null;
    this.lastBeatIdx = -1;
    this.selectedAcupointCode = null;
    this.currentWorld = "cyber";
    this.currentMode = "app";
    this.currentBgMode = "hairline";
    this.labelsEnabled = true;
    this.wallpaperEnabled = false;
    this.widgetTopmost = false;
    this.drawerOpen = false;
    this.panelCollapsed = false;
    this.isDesktopHost = Boolean(window.ipc?.postMessage || window.chrome?.webview?.postMessage);
    document.body.classList.toggle("env-web", !this.isDesktopHost);

    this.$ = {
      console: document.getElementById("world-console"),
      cyberBeacons: document.getElementById("cyber-beacons"),
      ccHm: document.getElementById("cc-hm"),
      ccS: document.getElementById("cc-s"),
      ccDate: document.getElementById("cc-date"),
      ccShichen: document.getElementById("cc-shichen"),
      ccMeridian: document.getElementById("cc-meridian"),
      ccPreviewPill: document.getElementById("cc-preview-pill"),
      ccProg: document.getElementById("cc-prog"),
      ccBeatTxt: document.getElementById("cc-beat-txt"),
      ccDir: document.getElementById("cc-dir"),
      bcTitle: document.getElementById("bc-title"),
      bcTime: document.getElementById("bc-time"),
      bcRange: document.getElementById("bc-range"),
      bcDir: document.getElementById("bc-dir"),
      bcBeat: document.getElementById("bc-beat"),
      bronzeRuler: document.getElementById("bronze-ruler"),
      qhHm: document.getElementById("qh-hm"),
      qhS: document.getElementById("qh-s"),
      qhLiveNote: document.getElementById("qh-live-note"),
      qhMeridian: document.getElementById("qh-meridian"),
      qhBeat: document.getElementById("qh-beat"),
      quantumDots: document.getElementById("quantum-dots"),
      qdGist: document.getElementById("qd-gist"),
      qdXue: document.getElementById("qd-xue"),
      qdXueName: document.getElementById("qd-xue-name"),
      panelWorldBadge: document.getElementById("panel-world-badge"),
      panelCloseBtn: document.getElementById("panel-close-btn"),
      panelToggle: document.getElementById("panel-toggle"),
      panelToggleLabel: document.getElementById("panel-toggle-label"),
      clkHm: document.getElementById("clk-hm"),
      clkS: document.getElementById("clk-s"),
      date: document.getElementById("date"),
      tclk: document.getElementById("tclk"),
      sc: document.getElementById("sc"),
      titleName: document.getElementById("title-name"),
      titleBadge: document.getElementById("title-badge"),
      dir: document.getElementById("dir"),
      prog: document.getElementById("prog"),
      knob: document.getElementById("knob"),
      el: document.getElementById("el"),
      rm: document.getElementById("rm"),
      route: document.getElementById("route"),
      gist: document.getElementById("gist"),
      yi: document.getElementById("yi"),
      eat: document.getElementById("eat"),
      ji: document.getElementById("ji"),
      xueCard: document.getElementById("xue-card"),
      xueName: document.getElementById("xue-name"),
      xueHow: document.getElementById("xue-how"),
      legend: document.getElementById("legend"),
      beatBar: document.getElementById("beat-bar"),
      beatSteps: Array.from(document.querySelectorAll("#beat-bar .beat-step")),
      beatProg: document.getElementById("beat-prog"),
      previewBanner: document.getElementById("preview-banner"),
      previewLabel: document.getElementById("preview-label"),
      btnReturnLive: document.getElementById("btn-return-live"),
      btnReplay: document.getElementById("btn-replay"),
      btnLabels: document.getElementById("btn-labels"),
      btnSpin: document.getElementById("btn-spin"),
      btnReset: document.getElementById("btn-reset"),
      btnSearchOpen: document.getElementById("btn-search-open"),
      btnWidget: document.getElementById("btn-widget"),
      btnWallpaper: document.getElementById("btn-wallpaper"),
      btnFullscreen: document.getElementById("btn-fullscreen"),
      linkDownload: document.getElementById("link-download"),
      fpsBadge: document.getElementById("fps-badge"),
      searchModal: document.getElementById("search-modal"),
      searchClose: document.getElementById("search-close"),
      quickSearch: document.getElementById("quick-search"),
      searchPop: document.getElementById("search-pop"),
      acuFilter: document.getElementById("acu-filter"),
      acuList: document.getElementById("acu-list"),
      acuDetail: document.getElementById("acu-detail"),
      panel: document.getElementById("panel"),
      wcTime: document.getElementById("wc-time"),
      wcMeridian: document.getElementById("wc-meridian"),
      wcXue: document.getElementById("wc-xue"),
      wcXueName: document.getElementById("wc-xue-name"),
      wbDrag: document.getElementById("widget-drag"),
      wbTheme: document.getElementById("wb-theme"),
      wbPin: document.getElementById("wb-pin"),
      wbApp: document.getElementById("wb-app"),
      wbHide: document.getElementById("wb-hide"),
    };

    this._cyberBeaconEls = [];
    this._bronzeKeyEls = [];
    this._quantumDotEls = [];

    this._buildLegend();
    this._buildWorldBranchSelectors();
    this._renderAcupointList("");
    this._bindEvents();
    this._syncFullscreenState();
    this._installToolbarRovingFallback();
  }

  toggleFullscreen() {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (!fsEl) {
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (typeof req === "function") {
        Promise.resolve(req.call(el)).catch(() => {});
      }
    } else {
      const exit = document.exitFullscreen || document.webkitExitFullscreen;
      if (typeof exit === "function") {
        Promise.resolve(exit.call(document)).catch(() => {});
      }
    }
  }

  _syncFullscreenState() {
    const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    const btns = [
      this.$.btnFullscreen,
      ...document.querySelectorAll("[data-action='fullscreen']"),
    ].filter(Boolean);
    for (const btn of btns) {
      btn.classList.toggle("active", isFs);
      btn.setAttribute("aria-pressed", String(isFs));
      btn.textContent = isFs ? "✕ 退出" : "⛶ 全屏";
      btn.title = isFs ? "退出全屏模式 (Esc)" : "切换全屏沉浸体验";
    }
  }

  postHostIpc(obj) {
    try {
      if (window.ipc && typeof window.ipc.postMessage === "function") {
        window.ipc.postMessage(JSON.stringify(obj));
      } else if (window.chrome?.webview?.postMessage) {
        window.chrome.webview.postMessage(obj);
      }
    } catch (_) {}
  }

  _installToolbarRovingFallback() {
    if (!this.$.console || "focusGroup" in HTMLElement.prototype) return;
    const bar = this.$.console;
    const getItems = () =>
      Array.from(bar.querySelectorAll("button, a.icon-btn")).filter((el) => el.offsetParent !== null);
    const initItems = getItems();
    if (!initItems.length) return;
    initItems.forEach((el, i) => (el.tabIndex = i === 0 ? 0 : -1));
    bar.addEventListener("focusin", ({ target }) => {
      const items = getItems();
      if (items.includes(target)) {
        items.forEach((el) => (el.tabIndex = el === target ? 0 : -1));
      }
    });
    bar.addEventListener("keydown", (e) => {
      const items = getItems();
      const idx = items.indexOf(document.activeElement);
      if (idx < 0) return;
      let nextIdx = -1;
      if (e.key === "ArrowRight") nextIdx = (idx + 1) % items.length;
      else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + items.length) % items.length;
      if (nextIdx >= 0) {
        e.preventDefault();
        items[nextIdx].focus();
      }
    });
  }

  _buildLegend() {
    const frag = document.createDocumentFragment();
    this.ziwu.order.forEach((k, idx) => {
      const m = this.ziwu.meridians[k];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.idx = String(idx);
      btn.dataset.k = k;
      btn.title = `${this.ziwu.branches[idx]}时 · ${m.name}`;
      btn.innerHTML = `<i style="background:${m.color}"></i><span>${this.ziwu.branches[idx]}·${SHORT_ORGAN[k] || m.short}</span>`;
      btn.addEventListener("click", () => this.cb.onSelectShichen(idx));
      frag.appendChild(btn);
    });
    this.$.legend.innerHTML = "";
    this.$.legend.appendChild(frag);
  }

  _buildWorldBranchSelectors() {
    // 1) World 1 (Cyber) 12 3D-projected gimbal beacon badges
    if (this.$.cyberBeacons) {
      this.$.cyberBeacons.innerHTML = "";
      this._cyberBeaconEls = [];
      this.ziwu.order.forEach((k, idx) => {
        const br = this.ziwu.branches[idx];
        const m = this.ziwu.meridians[k];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "cyber-beacon";
        btn.dataset.idx = String(idx);
        btn.title = `${br}时 (${this.ziwu.ranges[idx]}) · ${m.name}`;
        btn.innerHTML = `<i>◈</i><span>${br}·${SHORT_ORGAN[k] || m.short}</span>`;
        btn.style.display = "none";
        btn.addEventListener("click", () => this.cb.onSelectShichen(idx));
        this.$.cyberBeacons.appendChild(btn);
        this._cyberBeaconEls.push(btn);
      });
    }

    // 2) World 2 (Bronze) Horizontal 12-Branch Gilded Plaque Ruler
    if (this.$.bronzeRuler) {
      this.$.bronzeRuler.innerHTML = "";
      this._bronzeKeyEls = [];
      this.ziwu.order.forEach((k, idx) => {
        const br = this.ziwu.branches[idx];
        const m = this.ziwu.meridians[k];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "bronze-key";
        btn.dataset.idx = String(idx);
        btn.title = `${br}时 (${this.ziwu.ranges[idx]}) · ${m.name}`;
        btn.innerHTML = `<b>${br}</b><small>${SHORT_ORGAN[k] || m.short}</small>`;
        btn.addEventListener("click", () => this.cb.onSelectShichen(idx));
        this.$.bronzeRuler.appendChild(btn);
        this._bronzeKeyEls.push(btn);
      });
    }

    // 3) World 3 (Quantum) 12-Branch Luminous Micro-Dot Dial
    if (this.$.quantumDots) {
      this.$.quantumDots.innerHTML = "";
      this._quantumDotEls = [];
      this.ziwu.order.forEach((k, idx) => {
        const br = this.ziwu.branches[idx];
        const m = this.ziwu.meridians[k];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "q-dot-btn";
        btn.dataset.idx = String(idx);
        btn.title = `${br}时 (${this.ziwu.ranges[idx]}) · ${m.name}`;
        btn.textContent = br;
        btn.addEventListener("click", () => this.cb.onSelectShichen(idx));
        this.$.quantumDots.appendChild(btn);
        this._quantumDotEls.push(btn);
      });
    }
  }

  updateCyberBeacons(projected, activeIdx, suppressed = false, avoidRects = [], layout = null) {
    if (!this._cyberBeaconEls.length) return;
    if (this.currentWorld !== "cyber" || this.currentMode !== "app" || suppressed || !projected.length) {
      for (const el of this._cyberBeaconEls) el.style.display = "none";
      return;
    }
    const cx = layout ? layout.cx : window.innerWidth * 0.5;
    const torsoHalfW = layout ? Math.max(66, layout.Rr * 0.28) : 92;
    const topSafe = layout?.topSafe ? layout.topSafe - 8 : 56;
    const botSafe = window.innerHeight - (layout?.botSafe ? layout.botSafe - 6 : 96);
    const minX = 34;
    const maxX = Math.min((layout?.panelLeft || window.innerWidth) - 24, window.innerWidth - 34);
    const bwHalf = 34;
    const bhHalf = 12;
    const pad = 48;

    for (const p of projected) {
      const el = this._cyberBeaconEls[p.idx];
      if (!el) continue;
      if (!p.visible || p.sy < topSafe || p.sy > botSafe || p.sx < minX || p.sx > maxX) {
        el.style.display = "none";
        continue;
      }

      // 100% zero text overlap: hide any gimbal beacon within 48px of an active 起/★/止 landmark tag!
      let collides = false;
      for (const r of avoidRects) {
        const dx = Math.max(0, Math.max(r.x - (p.sx + bwHalf), (p.sx - bwHalf) - (r.x + r.w)));
        const dy = Math.max(0, Math.max(r.y - (p.sy + bhHalf), (p.sy - bhHalf) - (r.y + r.h)));
        if (Math.hypot(dx, dy) < pad) {
          collides = true;
          break;
        }
      }
      if (collides) {
        el.style.display = "none";
        continue;
      }

      const isAct = p.idx === activeIdx;
      const inTorsoStrip = Math.abs(p.sx - cx) < torsoHalfW;
      const obscured = !!p.isBehindBody || inTorsoStrip;

      el.style.display = "inline-flex";
      el.classList.toggle("active", isAct);
      let opacity;
      if (isAct) {
        opacity = p.isBehindBody ? 0.55 : 1.0;
      } else if (obscured) {
        opacity = 0.12;
      } else {
        opacity = 0.52 + p.depthFactor * 0.44;
      }
      el.style.pointerEvents = (!isAct && obscured) ? "none" : "auto";
      const scale = isAct ? 1.04 : 0.88 + p.depthFactor * 0.12;
      el.style.opacity = opacity.toFixed(2);
      el.style.transform = `translate3d(${p.sx.toFixed(1)}px, ${p.sy.toFixed(1)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(2)})`;
    }
  }

  isRightPanelVisible() {
    if (this.currentMode !== "app") return false;
    if (this.currentWorld === "quantum") return this.drawerOpen;
    if (window.innerWidth <= 1020) return this.drawerOpen;
    return !this.panelCollapsed;
  }

  setDrawerOpen(open, triggerLayout = true) {
    this.drawerOpen = !!open;
    if (this.currentWorld === "quantum" || window.innerWidth <= 1020) {
      document.body.classList.toggle("drawer-open", this.drawerOpen);
      this.panelCollapsed = !this.drawerOpen;
    } else {
      this.panelCollapsed = !open;
      document.body.classList.toggle("panel-collapsed", this.panelCollapsed);
    }
    this.$.panelToggle?.setAttribute("aria-expanded", String(this.isRightPanelVisible()));
    if (triggerLayout) this.cb.onLayoutChange?.();
  }

  openSearchModal() {
    this.$.searchModal?.classList.add("open");
    this.$.quickSearch?.focus();
    if (this.$.quickSearch?.value.trim()) {
      this._renderQuickSearch(this.$.quickSearch.value);
    }
  }

  closeSearchModal() {
    this.$.searchModal?.classList.remove("open");
    this.$.searchPop?.classList.remove("open");
  }

  _bindEvents() {
    // World switchers (in both bottom console and quantum capsule dock)
    document.querySelectorAll("[data-world-btn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.worldBtn;
        this.cb.onSetWorld(id, true);
      });
    });

    // Background meridian layer pills
    document.querySelectorAll("[data-bg-btn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.cb.onSetBgMode?.(btn.dataset.bgBtn);
      });
    });

    // Panel tabs
    document.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", () => this.switchTab(btn.dataset.tab));
    });

    // Quantum dock compact actions
    document.querySelectorAll("[data-action='reset']").forEach((b) =>
      b.addEventListener("click", () => this.cb.onResetView())
    );
    document.querySelectorAll("[data-action='replay']").forEach((b) =>
      b.addEventListener("click", () => this.cb.onReplay?.())
    );
    document.querySelectorAll("[data-action='search']").forEach((b) =>
      b.addEventListener("click", () => this.openSearchModal())
    );
    document.querySelectorAll("[data-action='fullscreen']").forEach((b) =>
      b.addEventListener("click", () => this.toggleFullscreen())
    );
    this.$.btnFullscreen?.addEventListener("click", () => this.toggleFullscreen());
    document.addEventListener("fullscreenchange", () => this._syncFullscreenState());
    document.addEventListener("webkitfullscreenchange", () => this._syncFullscreenState());

    this.$.btnReplay?.addEventListener("click", () => this.cb.onReplay?.());
    this.$.btnLabels?.addEventListener("click", () => {
      const on = this.cb.onToggleLabels?.();
      if (typeof on === "boolean") this.setLabelsState(on);
    });
    this.$.btnSpin?.addEventListener("click", () => {
      const on = this.cb.onToggleSpin();
      this.setSpinState(on);
    });
    this.$.btnReset?.addEventListener("click", () => this.cb.onResetView());
    this.$.btnReturnLive?.addEventListener("click", () => this.cb.onReturnLive());
    this.$.rm?.addEventListener("click", () => {
      if (this.lastIsManual) this.cb.onReturnLive();
    });
    this.$.btnSearchOpen?.addEventListener("click", () => this.openSearchModal());
    this.$.searchClose?.addEventListener("click", () => this.closeSearchModal());

    this.$.btnWidget?.addEventListener("click", () => {
      if (window.ipc) this.postHostIpc({ cmd: "set_mode", mode: "widget" });
      else this.cb.onSetMode("widget");
    });

    this.$.btnWallpaper?.addEventListener("click", () => {
      this.wallpaperEnabled = !this.wallpaperEnabled;
      this.$.btnWallpaper.classList.toggle("active", this.wallpaperEnabled);
      this.$.btnWallpaper.setAttribute("aria-pressed", String(this.wallpaperEnabled));
      this.postHostIpc({ cmd: "toggle_wallpaper", enabled: this.wallpaperEnabled });
    });

    this.$.xueCard?.addEventListener("click", () => {
      if (this._currentFeaturedCode) this.cb.onFocusAcupoint(this._currentFeaturedCode);
    });
    this.$.qdXue?.addEventListener("click", () => {
      if (this._currentFeaturedCode) this.cb.onFocusAcupoint(this._currentFeaturedCode);
    });
    this.$.wcXue?.addEventListener("click", () => {
      if (this._currentFeaturedCode) this.cb.onFocusAcupoint(this._currentFeaturedCode);
    });

    this.$.panelToggle?.addEventListener("click", () => {
      this.setDrawerOpen(true, true);
    });
    this.$.panelCloseBtn?.addEventListener("click", () => {
      this.setDrawerOpen(false, true);
    });

    // Quick search input
    this.$.quickSearch?.addEventListener("input", (e) => {
      this._renderQuickSearch(e.target.value);
    });
    this.$.quickSearch?.addEventListener("focus", (e) => {
      if (e.target.value.trim()) this._renderQuickSearch(e.target.value);
    });
    document.addEventListener("click", (e) => {
      if (
        this.$.searchModal?.classList.contains("open") &&
        !e.target.closest("#search-modal") &&
        !e.target.closest("#btn-search-open") &&
        !e.target.closest("[data-action='search']")
      ) {
        this.closeSearchModal();
      }
    });

    // Tab 2 acupoint filter
    this.$.acuFilter?.addEventListener("input", (e) => {
      this._renderAcupointList(e.target.value);
    });

    // Keyboard shortcuts: Ctrl+K search; R / Home / Escape smoothly recenter full body!
    window.addEventListener("keydown", (e) => {
      const isInput = document.activeElement?.tagName === "INPUT";
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        this.openSearchModal();
      } else if (e.key === "Escape") {
        this.closeSearchModal();
        this.cb.onResetView();
      } else if (!isInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === "Home" || e.key.toLowerCase() === "r") {
          e.preventDefault();
          this.cb.onResetView();
        }
      }
    });

    // Widget controls
    this.$.wbDrag?.addEventListener("mousedown", (e) => {
      if (e.button === 0) this.postHostIpc({ cmd: "start_drag" });
    });
    this.$.wbTheme?.addEventListener("click", () => {
      const idx = (WORLD_ORDER.indexOf(this.currentWorld) + 1) % WORLD_ORDER.length;
      this.cb.onSetWorld(WORLD_ORDER[idx], true);
    });
    this.$.wbPin?.addEventListener("click", () => {
      this.widgetTopmost = !this.widgetTopmost;
      this.$.wbPin.classList.toggle("active", this.widgetTopmost);
      this.postHostIpc({ cmd: "toggle_topmost" });
    });
    this.$.wbApp?.addEventListener("click", () => {
      if (window.ipc) this.postHostIpc({ cmd: "set_mode", mode: "app" });
      else this.cb.onSetMode("app");
    });
    this.$.wbHide?.addEventListener("click", () => {
      this.postHostIpc({ cmd: "hide_to_tray" });
    });
  }

  _filterAcupoints(query) {
    const q = (query || "").trim().toLowerCase();
    if (!q) return this.acupoints;
    return this.acupoints.filter((a) => {
      const m = this.ziwu.meridians[a.meridian];
      return (
        a.name.toLowerCase().includes(q) ||
        a.code.toLowerCase().includes(q) ||
        a.pinyin.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        a.benefit.toLowerCase().includes(q) ||
        (m && (m.name.includes(q) || m.short.includes(q)))
      );
    });
  }

  _renderQuickSearch(query) {
    const q = query.trim();
    if (!q) {
      this.$.searchPop.classList.remove("open");
      return;
    }
    const hits = this._filterAcupoints(q).slice(0, 12);
    this.$.searchPop.innerHTML = "";
    if (!hits.length) {
      const empty = document.createElement("div");
      empty.className = "acu-empty";
      empty.textContent = "未找到匹配穴位";
      this.$.searchPop.appendChild(empty);
    } else {
      for (const a of hits) {
        const m = this.ziwu.meridians[a.meridian];
        const row = document.createElement("div");
        row.className = "search-item";
        row.innerHTML = `<span><strong>${a.name}</strong><small>${a.code}</small></span><em>${m ? m.short : a.meridian}</em>`;
        row.addEventListener("click", () => {
          this.closeSearchModal();
          this.$.quickSearch.value = "";
          this.cb.onFocusAcupoint(a.code);
        });
        this.$.searchPop.appendChild(row);
      }
    }
    this.$.searchPop.classList.add("open");
  }

  _renderAcupointList(query) {
    const activeKey = this.lastRenderedMeridian;
    const hits = this._filterAcupoints(query).slice();
    // Pin active / selected meridian's acupoints to the top of the directory!
    if (activeKey) {
      hits.sort((a, b) => {
        const aOn = a.meridian === activeKey ? 0 : 1;
        const bOn = b.meridian === activeKey ? 0 : 1;
        return aOn - bOn;
      });
    }
    const frag = document.createDocumentFragment();
    for (const a of hits) {
      const m = this.ziwu.meridians[a.meridian];
      const inAct = !!activeKey && a.meridian === activeKey;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "acu-chip" +
        (inAct ? " in-active-meridian" : "") +
        (a.code === this.selectedAcupointCode ? " selected" : "");
      btn.dataset.code = a.code;
      const subLabel = m ? (inAct ? `本经 · ${m.short}` : m.short) : a.meridian;
      btn.innerHTML = `<strong>${a.name} · ${a.code}</strong><small>${subLabel}</small>`;
      btn.addEventListener("click", () => this.cb.onFocusAcupoint(a.code));
      frag.appendChild(btn);
    }
    this.$.acuList.innerHTML = "";
    this.$.acuList.appendChild(frag);
  }

  switchTab(tabId) {
    document.querySelectorAll("[data-tab]").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tabId);
    });
    document.getElementById("tab-shichen").classList.toggle("active", tabId === "shichen");
    document.getElementById("tab-acupoints").classList.toggle("active", tabId === "acupoints");
  }

  setWorldUI(worldId) {
    const id = resolveWorldId(worldId);
    this.currentWorld = id;
    document.documentElement.setAttribute("data-world", id);
    document.documentElement.setAttribute("data-theme", id);
    document.body.setAttribute("data-world", id);

    // World 3 (quantum) defaults to 90% borderless collapsed drawer; World 1 & 2 show their tactical/museum card on wide screens
    if (id === "quantum") {
      this.drawerOpen = false;
      this.panelCollapsed = true;
      document.body.classList.remove("drawer-open", "panel-collapsed");
    } else {
      const isNarrow = window.innerWidth <= 1020;
      this.panelCollapsed = isNarrow;
      this.drawerOpen = !isNarrow;
      document.body.classList.remove("panel-collapsed");
      document.body.classList.toggle("drawer-open", !isNarrow);
    }
    this.$.panelToggle?.setAttribute("aria-expanded", String(this.isRightPanelVisible()));

    document.querySelectorAll("[data-world-btn]").forEach((b) => {
      const on = b.dataset.worldBtn === id;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });

    if (this.$.panelWorldBadge) {
      this.$.panelWorldBadge.textContent = WORLD_PANEL_BADGES[id] || WORLD_PANEL_BADGES.cyber;
    }
    if (this.$.panelToggleLabel) {
      this.$.panelToggleLabel.textContent = id === "cyber" ? "战术检视" : "养生详卡";
    }
    if (this.$.wbTheme && WORLDS[id]) {
      this.$.wbTheme.textContent = WORLDS[id].shortLabel;
    }
  }

  setThemeUI(id) {
    this.setWorldUI(id);
  }

  setBgModeUI(mode) {
    this.currentBgMode = mode;
    document.querySelectorAll("[data-bg-btn]").forEach((b) => {
      const on = b.dataset.bgBtn === mode;
      b.classList.toggle("active", on);
      b.setAttribute("aria-pressed", String(on));
    });
  }

  setLabelsState(enabled) {
    this.labelsEnabled = !!enabled;
    if (this.$.btnLabels) {
      this.$.btnLabels.classList.toggle("active", this.labelsEnabled);
      this.$.btnLabels.setAttribute("aria-pressed", String(this.labelsEnabled));
    }
  }

  setModeUI(mode) {
    this.currentMode = mode;
    document.body.classList.remove("mode-app", "mode-widget", "mode-wallpaper");
    document.body.classList.add(`mode-${mode}`);
  }

  setSpinState(isSpinning) {
    if (this.$.btnSpin) {
      this.$.btnSpin.classList.toggle("active", isSpinning);
      this.$.btnSpin.setAttribute("aria-pressed", String(isSpinning));
    }
  }

  syncHostState(st) {
    if (typeof st.wallpaperEnabled === "boolean" && this.$.btnWallpaper) {
      this.wallpaperEnabled = st.wallpaperEnabled;
      this.$.btnWallpaper.classList.toggle("active", st.wallpaperEnabled);
      this.$.btnWallpaper.setAttribute("aria-pressed", String(st.wallpaperEnabled));
    }
    if (typeof st.widgetTopmost === "boolean" && this.$.wbPin) {
      this.widgetTopmost = st.widgetTopmost;
      this.$.wbPin.classList.toggle("active", st.widgetTopmost);
    }
  }

  updateBeatBar(key, cycleU) {
    if (!key) return;
    const state = getBeatState(key, cycleU, this.ziwu.meridians);
    if (key !== this.lastBeatKey) {
      this.lastBeatKey = key;
      this.$.beatSteps.forEach((el, i) => {
        if (state.steps[i]) el.textContent = state.steps[i];
      });
    }
    if (state.beatIdx !== this.lastBeatIdx || key !== this._lastBeatHeaderKey) {
      this.lastBeatIdx = state.beatIdx;
      this._lastBeatHeaderKey = key;
      this.$.beatSteps.forEach((el, i) => {
        el.classList.toggle("active", i === state.beatIdx);
      });
      const stepTxt = state.steps[state.beatIdx] || "";
      if (this.$.ccBeatTxt) this.$.ccBeatTxt.textContent = stepTxt;
      if (this.$.qhBeat) this.$.qhBeat.textContent = stepTxt;
      if (this.$.bcBeat) this.$.bcBeat.textContent = stepTxt;
    }
    if (this.$.beatProg) {
      this.$.beatProg.style.setProperty("--cycle-p", cycleU.toFixed(4));
    }
  }

  showAcupointDetail(info, meridianCode) {
    if (!info) {
      this.selectedAcupointCode = null;
      this.$.acuDetail.innerHTML =
        '<div class="acu-empty">点击 3D 人体上的穴位光点，或从下方选择任意常用要穴，镜头将自动平滑推近并展开同身寸定位与按揉手法。</div>';
      this.$.acuList.querySelectorAll(".acu-chip").forEach((c) => c.classList.remove("selected"));
      this.switchTab("shichen");
      // In World 3 (quantum) or narrow/mobile drawer mode, exiting acupoint macro auto-closes drawer to restore pure stage!
      if ((this.currentWorld === "quantum" || window.innerWidth <= 1020) && this.drawerOpen) {
        this.setDrawerOpen(false, true);
      }
      return;
    }

    this.selectedAcupointCode = info.code;
    const m = this.ziwu.meridians[meridianCode || info.meridian];
    this.$.acuDetail.innerHTML = `
      <div class="acu-head">
        <div>
          <div class="acu-name serif">${info.name}</div>
          <div class="acu-pinyin thin">${info.pinyin}</div>
        </div>
        <span class="acu-code-pill thin">${info.code}</span>
      </div>
      <div class="acu-meta-row">
        <span class="acu-tag-chip">${m ? m.name : info.meridian}</span>
        <span class="acu-tag-chip">${info.category}</span>
      </div>
      <div class="acu-field"><label>同身寸定位</label>${info.location}</div>
      <div class="acu-field"><label>主治功效</label>${info.benefit}</div>
      <div class="acu-field"><label>日常按揉手法</label>${info.method}</div>
      <div class="acu-actions">
        <button type="button" class="icon-btn home-btn" id="acu-btn-reset">⌖ 归位全景</button>
        <button type="button" class="icon-btn" id="acu-btn-back-tab">返回当令流注</button>
      </div>
    `;

    document.getElementById("acu-btn-reset")?.addEventListener("click", () => this.cb.onResetView());
    document.getElementById("acu-btn-back-tab")?.addEventListener("click", () => this.switchTab("shichen"));

    this.$.acuList.querySelectorAll(".acu-chip").forEach((c) => {
      c.classList.toggle("selected", c.dataset.code === info.code);
    });

    if (this.currentMode === "app") {
      this.switchTab("acupoints");
      this.setDrawerOpen(true, true);
    }
  }

  updateMeridianCard(displayIdx, isManualPreview) {
    const key = this.ziwu.order[displayIdx];
    if (key === this.lastRenderedMeridian && isManualPreview === this.lastIsManual) return;
    this.lastRenderedMeridian = key;
    this.lastIsManual = isManualPreview;

    const m = this.ziwu.meridians[key];
    const br = this.ziwu.branches[displayIdx];
    const rng = this.ziwu.ranges[displayIdx];
    this._currentFeaturedCode = m.featuredAcupoint;
    const shortXue = m.xue.name.split("（")[0];

    // Right panel
    this.$.sc.textContent = `${br}时 · ${rng} · 五行属${m.element}`;
    this.$.titleName.textContent = m.name;
    this.$.titleBadge.textContent = isManualPreview ? "预览" : "当令";
    this.$.dir.textContent = `循行　${m.dir}`;
    this.$.route.innerHTML = `<b>起</b>${m.start}<br><b>止</b>${m.end}`;
    this.$.gist.textContent = m.gist;

    const renderList = (arr) => arr.map((x) => `<li><span>${x.t}<small>${x.why}</small></span></li>`).join("");
    this.$.yi.innerHTML = renderList(m.do);
    this.$.eat.innerHTML = renderList(m.eat);
    this.$.ji.innerHTML = renderList(m.ji);
    this.$.xueName.textContent = m.xue.name;
    this.$.xueHow.textContent = m.xue.how;

    // World 1 (Cyber) Top-left Chrono Pod
    if (this.$.ccShichen) this.$.ccShichen.textContent = `${br}时 · ${rng}`;
    if (this.$.ccMeridian) this.$.ccMeridian.textContent = m.name;
    if (this.$.ccPreviewPill) this.$.ccPreviewPill.classList.toggle("show", isManualPreview);
    if (this.$.ccDir) this.$.ccDir.textContent = m.dir.split("（")[0].trim();

    // World 2 (Bronze) Left Vertical Calligraphy Colophon & 12-Branch Ruler
    if (this.$.bcTitle) this.$.bcTitle.textContent = `${br}时 · ${m.name}`;
    if (this.$.bcRange) this.$.bcRange.textContent = isManualPreview ? `预览 ${rng}` : rng;
    if (this.$.bcDir) this.$.bcDir.textContent = m.dir.split("（")[0].trim();
    this._bronzeKeyEls.forEach((b, i) => b.classList.toggle("active", i === displayIdx));

    // World 3 (Quantum) Top Header & Floating Glass Dock
    if (this.$.qhMeridian) {
      this.$.qhMeridian.textContent = isManualPreview ? `预览 · ${br}时 · ${m.name}` : `${br}时 · ${m.name}`;
    }
    if (this.$.qdGist) this.$.qdGist.textContent = m.gist;
    if (this.$.qdXueName) this.$.qdXueName.textContent = `✦ ${shortXue}`;
    this._quantumDotEls.forEach((b, i) => {
      const on = i === displayIdx;
      b.classList.toggle("active", on);
      b.textContent = on ? `${br}·${SHORT_ORGAN[key] || m.short}` : this.ziwu.branches[i];
    });

    // Re-sort acupoint directory so active meridian's acupoints are always pinned to the top!
    this._renderAcupointList(this.$.acuFilter?.value || "");
    // Force clock/progress bar refresh immediately when switching between live & manual preview
    this.lastSecKey = "";

    // Widget capsule
    this.$.wcMeridian.textContent = `${br}时 · ${m.name}`;
    this.$.wcXueName.textContent = shortXue;

    this.$.legend.querySelectorAll("button").forEach((b) => {
      b.classList.toggle("on", b.dataset.k === key);
    });

    if (isManualPreview && this.currentMode !== "wallpaper") {
      this.$.previewLabel.textContent = `正在预览 ${br}时 · ${m.name}`;
      this.$.previewBanner.classList.add("show");
    } else {
      this.$.previewBanner.classList.remove("show");
    }
  }

  updateClock1Hz(T, hf, realIdx, fpsDisplay, displayIdx = realIdx, isManualPreview = false) {
    const secKey = `${T.h}:${T.m}:${T.s}:${displayIdx}:${isManualPreview ? 1 : 0}`;
    if (secKey === this.lastSecKey) return;
    this.lastSecKey = secKey;

    const hm = `${p2(T.h)}:${p2(T.m)}`;
    const ss = p2(T.s);
    const realBr = this.ziwu.branches[realIdx] || "";
    const D = T.date;
    const dateStr = `${D.getFullYear()}年${D.getMonth() + 1}月${D.getDate()}日 周${WEEK[D.getDay()]}`;
    const shortDate = `${D.getMonth() + 1}/${D.getDate()} 周${WEEK[D.getDay()]}`;

    if (this.$.clkHm.textContent !== hm) this.$.clkHm.textContent = hm;
    if (this.$.clkS.textContent !== ss) this.$.clkS.textContent = ss;
    if (this.$.ccHm && this.$.ccHm.textContent !== hm) this.$.ccHm.textContent = hm;
    if (this.$.ccS && this.$.ccS.textContent !== ss) this.$.ccS.textContent = ss;
    if (this.$.qhHm && this.$.qhHm.textContent !== hm) this.$.qhHm.textContent = hm;
    if (this.$.qhS && this.$.qhS.textContent !== ss) this.$.qhS.textContent = ss;
    if (this.$.qhLiveNote) {
      this.$.qhLiveNote.textContent = isManualPreview ? `实时 ${hm} (${realBr})` : "";
    }
    if (this.$.bcTime) {
      this.$.bcTime.textContent = isManualPreview ? `实时 ${hm} (${realBr})` : `北京时间 ${hm}`;
    }
    if (this.$.wcTime.textContent !== hm) this.$.wcTime.textContent = hm;

    if (this.$.date.textContent !== dateStr) this.$.date.textContent = dateStr;
    if (this.$.ccDate) {
      const ccDateTxt = isManualPreview ? `实时 ${hm} (${realBr})` : shortDate;
      if (this.$.ccDate.textContent !== ccDateTxt) this.$.ccDate.textContent = ccDateTxt;
    }

    if (this.$.tclk) {
      const tc = `${hm}\n${D.getFullYear()}/${D.getMonth() + 1}/${D.getDate()}`;
      if (this.$.tclk.textContent !== tc) this.$.tclk.textContent = tc;
    }

    const barEl = this.$.prog?.parentElement;
    if (isManualPreview) {
      const rng = this.ziwu.ranges[displayIdx] || "";
      barEl?.classList.add("is-preview");
      this.$.prog.style.setProperty("--prog", "100%");
      this.$.ccProg?.style.setProperty("--prog", "100%");
      this.$.el.textContent = `预览时段 · ${rng}`;
      this.$.rm.textContent = "返回实时当令 ↺";
      this.$.rm.classList.add("is-preview-link");
    } else {
      barEl?.classList.remove("is-preview");
      const start = (23 + 2 * realIdx) % 24;
      const eHours = (hf - start + 24) % 24;
      const pct = Math.min(1, Math.max(0, eHours / 2));
      const remainSec = Math.max(0, Math.round((2 - eHours) * 3600));
      const pctStr = (pct * 100).toFixed(1) + "%";

      this.$.prog.style.setProperty("--prog", pctStr);
      this.$.knob.style.setProperty("--prog", pctStr);
      this.$.ccProg?.style.setProperty("--prog", pctStr);
      this.$.el.textContent = `已过 ${Math.floor(eHours * 60)} 分 · ${Math.round(pct * 100)}%`;
      this.$.rm.textContent = `剩余 ${Math.floor(remainSec / 60)} 分 ${p2(remainSec % 60)} 秒`;
      this.$.rm.classList.remove("is-preview-link");
    }

    if (this.$.fpsBadge && fpsDisplay > 0) {
      this.$.fpsBadge.textContent = `${Math.round(fpsDisplay)} FPS`;
    }
  }
}
