# Third-Party Notices / 第三方组件声明

The project's own code is under the MIT License (see `LICENSE`). It bundles or depends on the third-party components below. All of them allow redistribution under the terms listed. The full license texts are in `licenses/`.

本项目自身代码采用 MIT 许可证。以下第三方组件按各自许可证随附或引用。

| 组件 Component | 用途 Usage | 来源 Source | 许可证 License |
|---|---|---|---|
| **three.js r160** (`web/lib/three.module.js` and addons under `web/lib/jsm/…`) | WebGL 渲染、离屏烘焙、后期 Bloom/FXAA | https://github.com/mrdoob/three.js | MIT — `licenses/three.js-LICENSE.txt` |
| **MakeHuman base mesh `hm08` + targets** (`web/models/body.bin` / `body.json`; `tools/makehuman/`) | 人体模型（重新摆姿、三角化、导出） | MakeHuman Community — https://github.com/makehumancommunity/makehuman | **CC0 1.0** — `licenses/CC0-1.0.txt` |
| **Noto Sans CJK SC / Noto Serif CJK SC** (`web/fonts/sans-cjk.woff2`, `serif-cjk.woff2`, `serif-cjk-bold.woff2`) | 中文正文 / 衬线标题 | https://github.com/notofonts/noto-cjk | SIL OFL 1.1 — `licenses/OFL-1.1.txt` |
| **Noto Sans** (variable, Latin subset → `web/fonts/notosans-var.woff2`) | 数字 / 拉丁字符 | https://github.com/notofonts/latin-greek-cyrillic | SIL OFL 1.1 — `licenses/OFL-1.1.txt` |
| **Tauri Core Crates (`tao`, `wry`, `tray-icon`, `global-hotkey`)** | Rust 原生窗口、WebView2 封装、系统托盘与全局快捷键 | https://github.com/tauri-apps | Apache-2.0 / MIT |
| **windows-rs & webview2-com** | Windows Win32 / DWM / WebView2 COM 绑定 | https://github.com/microsoft/windows-rs | Apache-2.0 / MIT |
| **Microsoft Edge WebView2 Runtime** (not bundled; system component) | 浏览器内核 | https://developer.microsoft.com/microsoft-edge/webview2/ | Microsoft software license |

## Notes on the fonts / 字体说明
- The WOFF2 files are **subsets** of the original fonts, containing only the characters the page uses.
- The CSS aliases (`Ziwu Sans`, `Ziwu Serif`, `Ziwu Thin`) are local `@font-face` names only.
- The fonts remain under the OFL 1.1, and they may not be sold on their own.

## Notes on meridian & acupoint data / 经络与穴位数据说明
- The meridian routes, acupoint landmarks, 67 core acupoint records (`web/data/acupoints.json`) and 宜/忌 suggestions (`web/data/ziwu-data.json`) were compiled for this project from standard TCM textbook descriptions and are covered by this project's MIT license.
- TCM content is for cultural and educational reference only and is **not medical advice**.
