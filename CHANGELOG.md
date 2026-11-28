# Changelog

All notable changes to this project are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.0] - 2026-11-28

> 注：第一代 `.NET 8 WinForms + WebView2` 桌面壁纸版基线已完整归档至永久分支 `archive/v0.1` 与标签 `v0.1.0`。

### 新增（Added）
- **Rust 超轻原生桌面宿主（`src-tauri/`）**：基于 `tao` + `wry` + `tray-icon` + `global-hotkey` + `windows` + `webview2-com` 重构原生桌面外壳，单文件体积相比第一代大幅缩减 90%+，彻底摆脱 .NET 运行时依赖。
- **三大窗口形态合一（共享配置）**：
  - **独立可交互桌面应用（默认启动）**：Win11 原生圆角与沉浸暗色外观、记忆窗口位置与尺寸、关闭默认最小化驻留托盘；
  - **桌面悬浮摆件（Widget，420×480）**：无边框圆角、前端拖拽移动、可选始终置顶（TopMost）；
  - **动态桌面壁纸层（Wallpaper）**：移植并增强经典 `WorkerW` 与 Win11 24H2 `Progman` 子窗口嵌入（`SetLastError(0)` 保护、`WS_POPUP`/`WS_CHILD` 切换、24H2 Z 序看门狗自动修复）及置底穿透兼容模式。
- **全局热键与中文托盘**：支持 `Ctrl+Alt+Z` 全局一键呼出/隐藏主窗；单实例重复启动自动唤醒已有窗口；完整中文托盘菜单支持模式切换、三主题、三档性能、旋转速度、壁纸高级设置与精确路径比对的开机自启。
- **零功耗智能休眠引擎（Zero-Idle Guard）**：最小化/隐藏至托盘、锁屏、全屏应用或前景窗口遮挡桌面 `>92%` 时立即停止前端 `rAF` 并调用 `ICoreWebView2_3::TrySuspend()`；主窗打开时自动挂起壁纸层，绝不双跑两套 WebGL。
- **三大高定东方美学主题**：**玄金琉璃**（默认，羊脂青玉次表面散射人体 + 鎏金流注 + 双层星盘法阵）、**宣纸水墨**（玄黛宣纸微纹理 + 瓷韵墨色人体 + 朱砂丹红流注与宋刻排版）、**极光星枢**（冰晶透射人体 + 青碧电离脉冲）。
- **电影级 3D 交互与 67 个核心穴位微距推镜**：
  - 360° 惯性拖拽环绕、滚轮无级缩放（实时同步着色器 `uCamD`）、自转开关、双击空白复位全景；
  - 表盘 12 地支与图例全可点击预览，并显示「返回实时当令」胶囊按钮；
  - 支持直接点击 3D 人体穴位（屏幕空间 `<18px` 正面优先拾取）或搜索/点选内置 **67 个核心穴位**（`web/data/acupoints.json`），镜头以三次阻尼曲线平滑推近并旋转对准穴位特写，呈现脉冲靶环、3D 浮动引线标签与同身寸定位/功效/按揉手法详卡。
- **Lively Wallpaper 属性联动**：新增 `web/LivelyProperties.json` 与 `livelyPropertyListener()`，可在 Lively 中直接切换主题、性能与转速。

### 优化与变更（Changed / Performance）
- **前端原生 ES Modules 模块化重构**：拆分单文件 `index.html` 为 `web/css/style.css`、`web/data/*.json` 与 `web/js/` 8 个职责清晰的模块，无需打包器即可静态直跑。
- **零显存泄漏**：12 经络几何体、辉光包络、粒子流与穴位锚点一次性预建池化，切换时辰/经络 0 次未释放几何体分配。
- **离屏星云烘焙（`nebula-baker.js`）**：将复杂 FBM/Ridge 星云烘焙至离屏 `RenderTarget` 缓存，大幅降低每帧片段着色器负载。
- **自适应脏帧率（Adaptive FPS）**：移除 `preserveDrawingBuffer: true`；交互/动画期 60 FPS，静置 2 秒后平滑降至 24 FPS（省电档 15 FPS），并监听 `visibilitychange` 实现后台 0 定时器空转。
- **1Hz DOM 节流**：时钟与进度条严格按整秒变化更新 `textContent` / CSS 变量。
- **移除旧版 `src/ZiwuMeridianClock/` C# 目录**（已在 `archive/v0.1` 完整保留）。

## [1.1.0] - 2026-10-20

### 新增
- 信息面板新增 **当令要义**、**宜做 3 条 / 宜食 2 条 / 忌 3 条**、**养生穴位**与免责提示。
- 信息面板加宽至 340px，十二时辰宜忌全部重写且互不重复。

## [1.0.0] - 2026-10-20

First public release. 首个正式版（.NET 8 WinForms + WebView2 + Three.js）。

[Unreleased]: https://github.com/jeson998/ziwu-meridian-clock/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/jeson998/ziwu-meridian-clock/compare/v0.1.0...v0.2.0
[1.1.0]: https://github.com/jeson998/ziwu-meridian-clock/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/jeson998/ziwu-meridian-clock/releases/tag/v1.0.0
