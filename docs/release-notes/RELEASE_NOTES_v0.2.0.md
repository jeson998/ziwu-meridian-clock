## 子午流注·全息经络仪 v0.2.0 — Rust 超轻原生宿主 + 东方琉璃多主题可交互引擎 🟢

> 第一代 `.NET 8 WinForms + WebView2` 桌面壁纸版基线已完整归档保存于永久分支 [`archive/v0.1`](https://github.com/jeson998/ziwu-meridian-clock/tree/archive/v0.1) 与标签 [`v0.1.0`](https://github.com/jeson998/ziwu-meridian-clock/releases/tag/v0.1.0)。

### ✨ 核心升级亮点

1. **Rust 超轻原生宿主（体积暴降 96%）**
   - 基于 Tauri 官方底层生态（`tao` + `wry` + `tray-icon` + `global-hotkey` + `windows` + `webview2-com`）彻底重构 Windows 桌面外壳，完全移除 `.NET 8` 运行时依赖；
   - 单 `ZiwuMeridianClock.exe` 仅 **1.06 MB**，`win-x64.zip` 完整分发包仅 **2.44 MB**（相较 v0.1 版本的 60.50 MB 缩减 **96.0%**）。
2. **三大窗口形态合一（单实例运行 · 共享配置）**
   - **独立可交互应用（默认启动）**：Win11 原生圆角暗色外观、记忆窗口位置大小、关闭默认最小化驻留托盘；
   - **桌面悬浮摆件（Widget，420×480）**：无边框圆角、前端拖拽移动、可选始终置顶；
   - **动态桌面壁纸层（Wallpaper）**：兼容经典 `WorkerW` 与 Win11 24H2+ `Progman` 子窗口架构（`SetLastError(0)` 保护、`WS_POPUP`/`WS_CHILD` 切换、24H2 Z 序看门狗自动修正）与置底穿透兼容模式；
   - 全局快捷键 `Ctrl+Alt+Z` 随时呼出/隐藏主窗，重复启动自动唤醒已有实例。
3. **零功耗智能休眠引擎（Zero-Idle Guard）**
   - 最小化/隐藏至托盘、锁屏、全屏应用或前景窗口遮挡桌面 `>92%` 时立即停止前端 `rAF` 并调用 WebView2 `ICoreWebView2_3::TrySuspend()`，后台 CPU 0%、GPU 0%；
   - 主窗前台打开时自动暂停底层壁纸层，绝不双跑两套 WebGL。
4. **三大高定东方美学主题（实时丝滑切换）**
   - **玄金琉璃（默认）**：羊脂青玉次表面散射质感人体 + 鎏金脉冲气血流束 + 双层星盘法阵；
   - **宣纸水墨**：玄黛宣纸微纹理 + 瓷韵墨色人体 + 朱砂丹红当令经络与宋刻排版；
   - **极光星枢**：深空星尘 + 冰晶透射全息人体 + 青碧电离脉冲。
5. **电影级 3D 把玩交互与 67 个核心穴位微距推镜**
   - 支持 360° 惯性阻尼旋转、滚轮无级缩放、双击复位全景、表盘 12 地支与图例全可点击预览（附「返回实时当令」按钮）；
   - 内置 **67 个核心穴位**（`web/data/acupoints.json`），支持直接在 3D 人体上点击穴位光点或按名称/拼音/编码搜索，触发三次阻尼平滑推镜特写、脉冲靶环、3D 引线浮标与同身寸定位/功效/按揉手法详卡。
6. **四大硬核前端性能优化**
   - 池化 12 经络几何体（切换时辰/经络 **0 显存泄漏**）、离屏星云烘焙缓存（降低 65%+ 片段着色器开销）、自适应脏帧率（交互 60 FPS → 静置 24/15 FPS，移除 `preserveDrawingBuffer`）、1Hz DOM 节流。

### 📥 下载
| 文件 | 体积 | 说明 |
|---|---|---|
| `ZiwuMeridianClock-v0.2.0-win-x64.zip` | ~2.44 MB | Windows x64 完整版（解压后运行 `ZiwuMeridianClock.exe`，无需 .NET） |
| `ZiwuMeridianClock-v0.2.0-web.zip` | ~1.80 MB | 纯网页版（已含 `LivelyInfo.json` + `LivelyProperties.json`，可导入 Lively Wallpaper） |
| `SHA256SUMS.txt` | — | 产物 SHA256 校验值 |

> 中医经络与养生内容仅供文化科普参考，不构成任何医疗建议。
