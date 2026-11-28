<div align="center">

<img src="docs/logo.svg" width="128" alt="logo"/>

# Ziwu Meridian Clock · 子午流注·全息经络仪

**An ultra-light Rust desktop app, floating widget, and 3D live wallpaper for Windows — featuring an Oriental Jade holographic human body, 3 curated themes, and 67 interactive 3D acupoints.**

[![Release](https://img.shields.io/github/v/release/jeson998/ziwu-meridian-clock?style=flat-square&color=e8c373)](https://github.com/jeson998/ziwu-meridian-clock/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-52bfa8?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078d4?style=flat-square&logo=windows)](#install)
[![Rust](https://img.shields.io/badge/Rust-Native%20Host-dea584?style=flat-square&logo=rust)](src-tauri/Cargo.toml)
[![three.js](https://img.shields.io/badge/three.js-r160-000000?style=flat-square&logo=threedotjs)](https://threejs.org/)

[简体中文](README.md) · **English** · [v0.1 Archive (.NET 8)](https://github.com/jeson998/ziwu-meridian-clock/tree/archive/v0.1)

</div>

## Screenshots (v0.2.0)

| Celadon Jade & Gold (App) | Xuan-Paper Ink (App) |
|:--:|:--:|
| <img src="docs/images/v020_theme_jade_app.png" alt="Jade App"/> | <img src="docs/images/v020_theme_ink_app.png" alt="Ink App"/> |
| **PC6 Neiguan 3D Macro Acupoint Zoom** | **Polar Aurora Floating Widget** |
| <img src="docs/images/v020_acupoint_zoom.png" alt="Acupoint Zoom"/> | <img src="docs/images/v020_widget_aurora.png" width="320" alt="Aurora Widget"/> |

## Highlights in v0.2.0

- **Ultra-light Rust Native Host (96% smaller)**: Built with Tauri's core crates (`tao`, `wry`, `tray-icon`, `global-hotkey`, `windows`, `webview2-com`). The standalone `ZiwuMeridianClock.exe` is just **1.06 MB** (`win-x64.zip` **2.44 MB**, down from 60.50 MB in v0.1) with zero .NET runtime required.
- **Three Window Forms in One**:
  - **Interactive App Window (default)**: Win11 native rounded corners & dark title bar, remembers window bounds, minimizes to tray on close.
  - **Desktop Floating Widget (`420×480`)**: Frameless rounded widget with drag handle and optional Always-on-Top.
  - **Live Wallpaper Layer**: Supports both classic `WorkerW` and Win11 24H2+ `Progman` child architecture (with Z-order watchdog) plus click-through bottom-most fallback.
- **Global Hotkey & Zero-Idle Guard**:
  - Press `Ctrl + Alt + Z` anywhere to summon or hide the interactive window; single-instance launch wakes the running window.
  - Automatically halts `requestAnimationFrame` and invokes `ICoreWebView2_3::TrySuspend()` when minimized, locked, covered by fullscreen apps, or >92% occluded — achieving **0% CPU / 0% GPU** in the background. Automatically suspends the wallpaper layer while the app window is open.
- **Three Curated Oriental Themes**:
  - **Celadon Jade & Gold (`jade`, default)**: Subsurface-scattering nephrite jade body + molten gold meridian pulse + dual-layer astrolabe floor.
  - **Xuan-Paper Ink (`ink`)**: Fibrous charcoal xuan-paper ground + porcelain ink-wash body + cinnabar vermilion active meridian.
  - **Polar Aurora (`aurora`)**: Deep starfield + glacial crystal body + ionized cyan-teal energy stream.
- **Interactive 3D Orbit & 67-Acupoint Macro Zoom**:
  - Smooth 360° inertial drag orbit, scroll zoom, double-click reset, clickable 12-shichen dial nodes & meridian legend.
  - Pick acupoints directly on the 3D body (`<18px` front-first hit detection) or search 67 documented acupoints (`web/data/acupoints.json`) to trigger cubic-damped macro camera zoom, pulsing reticle, 3D floating leader callout, and detailed location / benefit / acupressure guide.
- **Four Core WebGL Performance Optimizations**: Pooled 12-meridian geometry (0 GPU leaks), offscreen nebula baking (`nebula-baker.js`), adaptive dirty-FPS (60 FPS interactive → 24/15 FPS idle), and 1Hz DOM throttling.

## Install

1. Download `ZiwuMeridianClock-v0.2.0-win-x64.zip` (~2.44 MB) from [Releases](https://github.com/jeson998/ziwu-meridian-clock/releases/latest).
2. Extract all files (keep `web\` next to `ZiwuMeridianClock.exe`) and launch.
3. Requires Windows 10 1809+ / Windows 11 (x64), system WebView2 Runtime, and a WebGL2 GPU.

**Lively Wallpaper**: Drag `ZiwuMeridianClock-v0.2.0-web.zip` into Lively. `LivelyProperties.json` lets you customize theme, performance tier, and rotation speed natively.

## Build from Source

```powershell
.\scripts\build.ps1     # Windows (Rust MSVC toolchain)
```

For quick static web preview (zero bundler needed):
```bash
cd web && python -m http.server 8765
# Open http://127.0.0.1:8765/index.html?mode=app&theme=jade
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for architecture details.

## Disclaimer & License

TCM meridian and acupoint information is provided for cultural and educational purposes only and **is not medical advice**.
[MIT License](LICENSE) © 2026 jeson998. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
