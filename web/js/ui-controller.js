import { THEME_ORDER, THEMES } from "./themes.js";

const WEEK = "日一二三四五六";
const p2 = (n) => String(n).padStart(2, "0");

/**
 * Responsive 3-Mode UI Controller + 1Hz DOM Throttle + 67-Acupoint Search & Detail Card
 * Handles App, Widget, and Wallpaper modes plus Rust IPC and Lively Wallpaper property sync.
 */
export class UIController {
  constructor(ziwuData, acupoints, callbacks) {
    this.ziwu = ziwuData;
    this.acupoints = acupoints;
    this.cb = callbacks;

    this.lastSecKey = "";
    this.lastRenderedMeridian = null;
    this.lastIsManual = null;
    this.selectedAcupointCode = null;
    this.currentTheme = "jade";
    this.currentMode = "app";
    this.wallpaperEnabled = false;
    this.widgetTopmost = false;

    this.$ = {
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
      previewBanner: document.getElementById("preview-banner"),
      previewLabel: document.getElementById("preview-label"),
      btnReturnLive: document.getElementById("btn-return-live"),
      btnSpin: document.getElementById("btn-spin"),
      btnReset: document.getElementById("btn-reset"),
      btnWidget: document.getElementById("btn-widget"),
      btnWallpaper: document.getElementById("btn-wallpaper"),
      fpsBadge: document.getElementById("fps-badge"),
      quickSearch: document.getElementById("quick-search"),
      searchPop: document.getElementById("search-pop"),
      acuFilter: document.getElementById("acu-filter"),
      acuList: document.getElementById("acu-list"),
      acuDetail: document.getElementById("acu-detail"),
      panel: document.getElementById("panel"),
      panelToggle: document.getElementById("panel-toggle"),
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

    this._buildLegend();
    this._renderAcupointList("");
    this._bindEvents();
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

  _buildLegend() {
    const frag = document.createDocumentFragment();
    const shortOrgan = {
      GB: "胆", LR: "肝", LU: "肺", LI: "大肠", ST: "胃", SP: "脾",
      HT: "心", SI: "小肠", BL: "膀胱", KI: "肾", PC: "心包", TE: "三焦",
    };
    this.ziwu.order.forEach((k, idx) => {
      const m = this.ziwu.meridians[k];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.idx = String(idx);
      btn.dataset.k = k;
      btn.title = `${this.ziwu.branches[idx]}时 · ${m.name}`;
      btn.innerHTML = `<i style="background:${m.color}"></i><span>${this.ziwu.branches[idx]}·${shortOrgan[k] || m.short}</span>`;
      btn.addEventListener("click", () => this.cb.onSelectShichen(idx));
      frag.appendChild(btn);
    });
    this.$.legend.innerHTML = "";
    this.$.legend.appendChild(frag);
  }

  _bindEvents() {
    // Theme pills
    document.querySelectorAll("[data-theme-btn]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.themeBtn;
        this.cb.onSetTheme(id, true);
      });
    });

    // Panel tabs
    document.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.addEventListener("click", () => this.switchTab(btn.dataset.tab));
    });

    this.$.btnSpin.addEventListener("click", () => {
      const on = this.cb.onToggleSpin();
      this.setSpinState(on);
    });

    this.$.btnReset.addEventListener("click", () => this.cb.onResetView());
    this.$.btnReturnLive.addEventListener("click", () => this.cb.onReturnLive());

    this.$.btnWidget.addEventListener("click", () => {
      if (window.ipc) {
        this.postHostIpc({ cmd: "set_mode", mode: "widget" });
      } else {
        this.cb.onSetMode("widget");
      }
    });

    this.$.btnWallpaper.addEventListener("click", () => {
      this.wallpaperEnabled = !this.wallpaperEnabled;
      this.$.btnWallpaper.classList.toggle("active", this.wallpaperEnabled);
      this.postHostIpc({ cmd: "toggle_wallpaper", enabled: this.wallpaperEnabled });
    });

    this.$.xueCard.addEventListener("click", () => {
      if (this._currentFeaturedCode) {
        this.cb.onFocusAcupoint(this._currentFeaturedCode);
      }
    });

    this.$.wcXue.addEventListener("click", () => {
      if (this._currentFeaturedCode) {
        this.cb.onFocusAcupoint(this._currentFeaturedCode);
      }
    });

    // Narrow panel toggle
    this.$.panelToggle.addEventListener("click", () => {
      this.$.panel.classList.toggle("collapsed");
    });

    // Quick search in top bar
    this.$.quickSearch.addEventListener("input", (e) => {
      this._renderQuickSearch(e.target.value);
    });
    this.$.quickSearch.addEventListener("focus", (e) => {
      if (e.target.value.trim()) this._renderQuickSearch(e.target.value);
    });
    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-wrap")) {
        this.$.searchPop.classList.remove("open");
      }
    });

    // Tab 2 acupoint filter
    this.$.acuFilter.addEventListener("input", (e) => {
      this._renderAcupointList(e.target.value);
    });

    // Keyboard shortcut: Ctrl+K focuses search, Escape resets view
    window.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        this.$.quickSearch?.focus();
      } else if (e.key === "Escape") {
        this.$.searchPop.classList.remove("open");
        this.cb.onResetView();
      }
    });

    // Widget controls
    this.$.wbDrag.addEventListener("mousedown", (e) => {
      if (e.button === 0) this.postHostIpc({ cmd: "start_drag" });
    });
    this.$.wbTheme.addEventListener("click", () => {
      const idx = (THEME_ORDER.indexOf(this.currentTheme) + 1) % THEME_ORDER.length;
      this.cb.onSetTheme(THEME_ORDER[idx], true);
    });
    this.$.wbPin.addEventListener("click", () => {
      this.widgetTopmost = !this.widgetTopmost;
      this.$.wbPin.classList.toggle("active", this.widgetTopmost);
      this.postHostIpc({ cmd: "toggle_topmost" });
    });
    this.$.wbApp.addEventListener("click", () => {
      if (window.ipc) {
        this.postHostIpc({ cmd: "set_mode", mode: "app" });
      } else {
        this.cb.onSetMode("app");
      }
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
          this.$.searchPop.classList.remove("open");
          this.$.quickSearch.value = "";
          this.cb.onFocusAcupoint(a.code);
        });
        this.$.searchPop.appendChild(row);
      }
    }
    this.$.searchPop.classList.add("open");
  }

  _renderAcupointList(query) {
    const hits = this._filterAcupoints(query);
    const frag = document.createDocumentFragment();
    for (const a of hits) {
      const m = this.ziwu.meridians[a.meridian];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "acu-chip" + (a.code === this.selectedAcupointCode ? " selected" : "");
      btn.dataset.code = a.code;
      btn.innerHTML = `<strong>${a.name} · ${a.code}</strong><small>${m ? m.short : a.meridian}</small>`;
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

  setThemeUI(themeId) {
    this.currentTheme = themeId;
    document.documentElement.setAttribute("data-theme", themeId);
    document.querySelectorAll("[data-theme-btn]").forEach((b) => {
      b.classList.toggle("active", b.dataset.themeBtn === themeId);
    });
    if (this.$.wbTheme && THEMES[themeId]) {
      this.$.wbTheme.textContent = THEMES[themeId].shortLabel;
    }
  }

  setModeUI(mode) {
    this.currentMode = mode;
    document.body.classList.remove("mode-app", "mode-widget", "mode-wallpaper");
    document.body.classList.add(`mode-${mode}`);
  }

  setSpinState(isSpinning) {
    this.$.btnSpin.classList.toggle("active", isSpinning);
    this.$.btnSpin.textContent = isSpinning ? "自转中" : "已定格";
  }

  syncHostState(st) {
    if (typeof st.wallpaperEnabled === "boolean") {
      this.wallpaperEnabled = st.wallpaperEnabled;
      this.$.btnWallpaper.classList.toggle("active", st.wallpaperEnabled);
    }
    if (typeof st.widgetTopmost === "boolean") {
      this.widgetTopmost = st.widgetTopmost;
      this.$.wbPin.classList.toggle("active", st.widgetTopmost);
    }
  }

  showAcupointDetail(info, meridianCode) {
    if (!info) {
      this.selectedAcupointCode = null;
      this.$.acuDetail.innerHTML =
        '<div class="acu-empty">点击 3D 人体上的穴位光点，或从下方选择任意常用要穴，镜头将自动平滑推近并展开同身寸定位与按揉手法。</div>';
      this.$.acuList.querySelectorAll(".acu-chip").forEach((c) => c.classList.remove("selected"));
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
        <button type="button" class="icon-btn active" id="acu-btn-reset">复位全景视图</button>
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
      this.$.panel.classList.remove("collapsed");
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

    this.$.wcMeridian.textContent = `${br}时 · ${m.name}`;
    this.$.wcXueName.textContent = m.xue.name.split("（")[0];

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

  /**
   * Strictly 1Hz DOM Throttle (Performance Optimization #4):
   * Clock, date, and progress bar update ONLY once per whole second via textContent & CSS vars.
   */
  updateClock1Hz(T, hf, realIdx, fpsDisplay) {
    const secKey = `${T.h}:${T.m}:${T.s}`;
    if (secKey === this.lastSecKey) return;
    this.lastSecKey = secKey;

    const hm = `${p2(T.h)}:${p2(T.m)}`;
    const ss = p2(T.s);
    if (this.$.clkHm.textContent !== hm) this.$.clkHm.textContent = hm;
    if (this.$.clkS.textContent !== ss) this.$.clkS.textContent = ss;
    if (this.$.wcTime.textContent !== hm) this.$.wcTime.textContent = hm;

    const D = T.date;
    const dateStr = `${D.getFullYear()}年${D.getMonth() + 1}月${D.getDate()}日 周${WEEK[D.getDay()]}`;
    if (this.$.date.textContent !== dateStr) this.$.date.textContent = dateStr;

    if (this.$.tclk) {
      const tc = `${hm}\n${D.getFullYear()}/${D.getMonth() + 1}/${D.getDate()}`;
      if (this.$.tclk.textContent !== tc) this.$.tclk.textContent = tc;
    }

    const start = (23 + 2 * realIdx) % 24;
    const eHours = (hf - start + 24) % 24;
    const pct = Math.min(1, Math.max(0, eHours / 2));
    const remainSec = Math.max(0, Math.round((2 - eHours) * 3600));
    const pctStr = (pct * 100).toFixed(1) + "%";

    this.$.prog.style.setProperty("--prog", pctStr);
    this.$.knob.style.setProperty("--prog", pctStr);
    this.$.el.textContent = `已过 ${Math.floor(eHours * 60)} 分 · ${Math.round(pct * 100)}%`;
    this.$.rm.textContent = `剩余 ${Math.floor(remainSec / 60)} 分 ${p2(remainSec % 60)} 秒`;

    if (this.$.fpsBadge && fpsDisplay > 0) {
      this.$.fpsBadge.textContent = `${Math.round(fpsDisplay)} FPS`;
    }
  }
}
