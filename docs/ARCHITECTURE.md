# 架构说明 / Architecture (v0.2.0)

```mermaid
flowchart LR
  subgraph Host["ZiwuMeridianClock.exe (Rust Native Host · src-tauri/)"]
    M[main.rs<br/>单实例互斥锁 · 跨实例唤醒] --> A[app.rs<br/>三形态窗口调度 · Ctrl+Alt+Z]
    A --> T[tray.rs<br/>中文系统托盘 · 主题/性能/模式]
    A --> W32[win32.rs<br/>DWM 圆角暗色 · WorkerW/24H2<br/>Zero-Idle Guard >92% 遮挡检测]
    A --> WV[webview_ctrl.rs<br/>wry WebView2 · TrySuspend 休眠<br/>双向 IPC]
    WV --> P[protocol.rs<br/>https://ziwu.localhost → web/<br/>显式 MIME 防注册表污染]
  end

  subgraph Web["web/ (原生 ES Modules · 无构建器)"]
    WV --> Main[main.js<br/>自适应脏帧率 60→24/15 FPS<br/>visibilitychange 零空转]
    Main --> NB[nebula-baker.js<br/>离屏星云烘焙缓存 RenderTarget]
    Main --> BR[body-renderer.js<br/>羊脂青玉 SSS 人体 · 双层法阵<br/>12 经络几何体池零分配]
    Main --> DR[dial-renderer.js<br/>GPU 粒子星环 · 可点击 12 地支]
    Main --> CC[camera-controller.js<br/>360° 惯性拖拽 · 滚轮缩放<br/>穴位三次阻尼微距推镜]
    Main --> AP[acupoint-picker.js<br/>屏幕空间 <18px 正面优先拾取<br/>3D 引线浮标与脉冲靶环]
    Main --> UI[ui-controller.js<br/>1Hz DOM 节流 · 67 穴位检索<br/>app/widget/wallpaper 三形态 + Lively]
  end
```

## 1. Rust 超轻原生桌面宿主（`src-tauri/`）

v0.2.0 采用 Tauri 官方底层核心库组合（`tao` + `wry` + `tray-icon` + `global-hotkey` + `windows` + `webview2-com`）彻底取代第一代 .NET 8 WinForms 宿主，在保持全部原生能力的同时将分发体积压缩 90% 以上：

- **三大窗口形态合一（共享配置 `settings.json`）**：
  1. **`AppWindow`（默认启动）**：原生 Win11 圆角（`DWMWA_WINDOW_CORNER_PREFERENCE = DWMWCP_ROUND`）与沉浸暗色标题栏（`DWMWA_USE_IMMERSIVE_DARK_MODE`），自由缩放并记忆窗口位置尺寸；关闭默认最小化驻留托盘。
  2. **`Widget`（桌面悬浮摆件）**：`420×480` 无边框圆角，支持前端拖拽（`ReleaseCapture` + `WM_NCLBUTTONDOWN / HTCAPTION`）与可选始终置顶（`HWND_TOPMOST`）。
  3. **`Wallpaper`（动态桌面壁纸层）**：
     - 兼容经典 `WorkerW` 与 **Win11 24H2+ `Progman` 子窗口结构**；
     - `SetParent` 前显式切换 `WS_POPUP` → `WS_CHILD` 并调用 `SetLastError(0)` 避免误判；
     - 看门狗定时检测父窗口健康与 **24H2 Z 序漂移**（通过 `GetWindow(GW_HWNDPREV)` 链确保位于 `SHELLDLL_DefView` 之下、子 `WorkerW` 之上）；
     - 嵌入失败时自动回退至置底鼠标穿透兼容模式（`WS_EX_TRANSPARENT | WS_EX_LAYERED`）。
- **零功耗智能休眠引擎（Zero-Idle Guard）**：
  - 最小化/隐藏至托盘、系统锁屏（`OpenInputDesktop` 检测）、全屏应用（`SHQueryUserNotificationState`）或最大化/大面积前景窗口覆盖工作区 `>92%` 时，立即通知前端 `{type:"pause"}` 取消 `requestAnimationFrame`，并调用 `ICoreWebView2_3::TrySuspend()` 释放渲染器 CPU/GPU 与工作集内存；
  - **渲染互斥**：当 `AppWindow` 处于前台可见时，自动挂起底层壁纸层，绝不双跑两套 WebGL。
- **自定义协议与安全资源服务**：通过 `https://ziwu.localhost` 拦截并提供 `web/` 静态文件，显式注入 `.js -> text/javascript`、`.json -> application/json`、`.woff2 -> font/woff2`、`.bin -> application/octet-stream` 等 MIME，规避 Windows 注册表污染。
- **精确开机自启**：比对 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\ZiwuMeridianClock` 规范化路径与当前 `exe` 绝对路径。

## 2. 东方琉璃全息渲染引擎与四大性能优化（`web/`）

1. **零显存泄漏（池化 12 经络）**：初始化阶段一次性生成全部 12 经络的 `TubeGeometry`（可见面 + `GreaterDepth` X 光背面）、脉冲辉光包络、流动气血粒子与穴位光点池；切换时辰或经络仅更新 Uniform 与可见性标志，**0 次未释放几何体/材质分配**。
2. **离屏星云烘焙（`nebula-baker.js`）**：多倍频 FBM 与域扭曲 Ridge 星云仅在初始化、窗口尺寸变化与切换主题时烘焙至 `1024×576` 离屏 `WebGLRenderTarget`；每帧仅需 1 次纹理微视差采样与极简 2 层星点叠加，降低 65%+ 片段着色器负载。
3. **自适应脏帧率（Adaptive FPS）**：移除 `preserveDrawingBuffer: true`；拖拽、滚轮缩放与穴位推镜动画期间以 **60 FPS** 渲染，交互停止 2 秒后平滑回落至 **24 FPS**（高帧档 30 FPS / 省电档 15 FPS）；`pause` 或 `document.hidden` 时彻底撤销 `rAF`，零定时器空转。
4. **1Hz DOM 节流**：时钟、日期、时辰剩余时间与进度条严格按整秒变化更新 `textContent` 与 CSS 变量 `--prog`，消除高频合成层重绘。

## 3. 数据资产与离线管线

- `web/data/ziwu-data.json`：十二时辰流注、五行、起止穴、循行方向、当令要义、宜做(3)/宜食(2)/忌(3)及代表养生穴位。
- `web/data/acupoints.json`：结合 `web/models/meridians3d.json` 真实三维体表锚点编码构建的 **67 个核心穴位** 详实库（含拼音、经络归属、特定穴分类、同身寸定位、功效与日常按揉手法）。
- `tools/`：离线 MakeHuman 网格重摆姿与经络射线映射工具，日常构建无需运行。
