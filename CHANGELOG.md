# Changelog

All notable changes to this project are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.3.0] - 2026-11-29

### 新增与核心重塑（Added / Major Upgrade）
- **「气血周天·循经导引」纯 GPU 核心经脉流向动画引擎（`meridian-topology.js` + `body-renderer.js`）**：
  - **解剖流向数据校准**：内置全 12 经 50 条分段流向自动核验与拓扑归一化，严格遵循《灵枢·经脉》手三阴胸走手、手三阳手走头、足三阳头走足、足三阴足走腹胸生理流向，确保 100% 顺向零倒流；
  - **全经连续弧长拼接（Global Arc-Length Continuity）**：彻底废除每段各自循环的旧架构，将每条经脉主干与分叉支脉（膀胱经背部双排并进汇合委中、胃经颌面分流、胆经环跳分支等）无缝烘焙为统一的全局归一化弧长 `aGlobalU ∈ [0, 1]`，左右双侧镜像同步贯通；
  - **三层纯 GPU 顺向气血视觉（零 CPU 粒子循环）**：删除旧版 CPU `Points` 坐标遍历与 `needsUpdate` 上传，升级为（1）**解剖学可变径皮下玉脉**（躯干大腿温润 `r≈0.016` → 手足颜面渐细如金丝毫芒 `r≈0.006`）；（2）**视角无关脉内顺向微流羽矢（`› › ›`）**，任何瞬间甚至静态截图都能 0.2 秒看清流向；（3）**8.0 秒「锋矢游龙」主气血领航波**（锐利聚光锋芒 + 约 26% 经脉全长丝绸指数衰减拖尾 + 脉管能量搏动）；
  - **四拍中医完整叙事仪轨**：① 脏腑气海生发与体内流光虚线渡气（`0.00→0.14`）→ ② 循经流注锋矢贯通（`0.14→0.78`）→ ③ 气归止穴共振（`0.78→0.84`）→ ④ 止穴交经接气桥连向下一时辰起穴（`0.84→1.00`），舞台底部同步浮现四拍实时导引胶囊；
  - **「气至穴明」多米诺逐穴点亮 + 三大地标轻签（`landmark-overlay.js`）**：穴位绑定精确到达相位 `aHitU`，锋芒波头滑过瞬间精准触发水波扩散光环与星核点亮；全景态自动投影 `起 · <起穴>`、`★ <当令要穴>`、`止 · <止穴>` 三大地标轻签（纯 `translate3d` 零重排、双列防重叠算法、支持隐藏与点击推镜）。
- **「微丝净空模式」默认启用与顶栏导引控制**：默认将非当令 11 经脉压细并降透至 `7.5%` 极细暗丝轮廓，信噪比提升 5 倍；顶栏新增 `微丝 / 独显 / 全览` 三态切换、`↻ 重播`（含快捷键 `R`）、`轻签` 开关与 `环绕` 切换（遵循无障碍 `role="toolbar"` 与 roving tabindex 规范）。
- **十二经「智能最佳观赏朝向（Smart Meridian Yaw）」+ 全程 60 FPS**：为 12 经配置专属最佳观赏方位角（如申时膀胱经自动平滑旋至 `158°` 背斜侧、胆经/三焦经 `-55°`、手三阳 `-38°`、胃/脾/肾/手三阴 `-18°`）；应用模式默认「智能定角 + ±5° 轻柔呼吸微摆」，高帧/均衡档取消静置 24 FPS 锁帧，全程保持 **60 FPS** 极致丝滑（省电档 30 FPS，隐藏/遮挡仍保持 0 FPS 零功耗挂起）。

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

[Unreleased]: https://github.com/jeson998/ziwu-meridian-clock/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/jeson998/ziwu-meridian-clock/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/jeson998/ziwu-meridian-clock/compare/v0.1.0...v0.2.0
[1.1.0]: https://github.com/jeson998/ziwu-meridian-clock/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/jeson998/ziwu-meridian-clock/releases/tag/v1.0.0
