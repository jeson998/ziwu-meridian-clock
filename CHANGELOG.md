# Changelog

All notable changes to this project are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.4.0] - 2026-11-29

### 重磅重构：三界全息展示世界（Added / Major Architectural Upgrade）
- **彻底废除旧版“换色伪主题”，打造三套三维空间架构、人体渲染管线与 UI 交互界面截然不同的旗舰展示世界**（支持 `?world=cyber|bronze|quantum`、顶部/底部世界切换器、Rust 系统托盘菜单与 Lively 属性联动，并向下兼容旧 `jade/ink/aurora` 配置自动映射）：
  - **◈ 模式一：【赛博医枢 · Cyber Holo-Core】（默认）**：
    - 隐藏 2D 平面圆环，在 3D 透视主场景中环绕人体构建**三维交错旋转全息浑天仪**（赤道双轨时辰星轨环 + 12 枚三维投影可点击全息地支信标 + 逆向斜交陀螺测绘环 + 极轴校准环）与脚下全息雷达透视坐标网格地台；
    - 全新 **`CyberScanShell` 单通道深海黑曜内核着色管线**（`NormalBlending`, `depthWrite: true`, `alpha=0.95`），采用抗锯齿 `fwidth` 水平解剖等高断层线 + 斜向微网格 + 双层电光青冷白 Fresnel 护盾 + **6 秒周期 3D 实体生物激光扫描环**与旋转八面体全息脏腑核心；
    - 专属**四角斜切科幻战术 HUD**：左上角 `BIOMETRIC CHRONO // UTC+8` 战术时钟舱、右上角可折叠切角检视翼板与底部居中科幻控制台。
  - **鼎 模式二：【鎏金铜人 · 国宝展陈】（`Imperial Bronze`）**：
    - 致敬北宋《天圣针灸铜人》与故宫黑金典藏：切换为极纯粹**博物院暖黑天鹅绒聚光暗房**（零科幻星空噪点），人体脚下升起双层实体**乌金古铜镌刻八卦/二十四山日晷圆坛底座**（当令时辰扇区温润鎏金发亮）；
    - 全新 **`BronzeStatueMat` 100% 不透明实体 PBR 雕塑管线**（`transparent: false, depthWrite: true`），三点博物馆布光 + GGX 金属微表面高光 + 解剖折痕 AO，锁骨/胸腹/肩胛与背肌立体厚重；**“外刻经络，熔金入脉”**（关闭背面 X-Ray 透视，真实实心铜人配合智能最佳视角优雅转身，非当令呈暗金镌刻细槽，当令化作滚烫赤金熔岩流光）；
    - 专属**故宫黑金画轴排版**：左侧朱砂篆印（`天圣/铜人`）+ 竖排宋刻烫金书法题跋、底部**横向十二地支鎏金琴键长尺**与右侧东方黑金典藏笺卡。
  - **✦ 模式三：【灵枢星脉 · 粒子星体】（`Quantum Star-Body`）**：
    - **零多边形外壳**：完全隐藏人体皮肤网格，将 13,380 个三维解剖顶点升格为 **`QuantumPointBody` 生物发光星尘点云生命体** + 星群微丝连线，并搭配深空极光紫青宇宙粒子星环；
    - **气血引力波星尘共振（Qi-Wave Particle Resonance）**：每帧实时将当令经脉双侧气血波头坐标 `uWavePosL / uWavePosR` 传入星尘顶点着色器，波头滑过处半径 `1.95` 范围内星尘实时泛起径向引力波纹与青碧/紫金电离高亮；
    - 专属 **90% 无界沉浸艺术画廊 UI**：右侧详卡默认收起（提供右上角 `☷ 养生详卡` 抽屉开关，点击穴位自动滑出、退出特写自动收起），顶部极简居中超细时钟 + 底部悬浮毛玻璃流光胶囊坞（整合世界切换、十二地支微点拨盘、一句要义与要穴一键推镜）。

### 底层硬伤根治（Fixed）
- **根治「穴位缩放拉远后人物偏离中央」Bug（`camera-controller.js` & `main.js`）**：记录进入穴位特写时的 `macroFocusTarget`，在鼠标滚轮拉远（`zoom > 0.24`）时以 `smoothstep(0.24, 0.72, targetZoom)` 实时将 `desiredLookTarget` 平滑归零至 `(0, 0, 0)`；拉远至 `zoom >= 0.72` 时自动解除微距并触发 `onExitMacro` 清除穴位靶环、引线气泡与返回当令页签；全模式控制台新增醒目 **`⌖ 归位`（Home）按钮**（支持快捷键 `R` / `Home` / `Esc` 与双击画布），并按各世界实际左右 HUD 遮挡精确校准 `stageCenterX`（`quantum` 严格居中于 `W * 0.50`）。
- **根治「人物后背肩胛骨局部透明黑洞穿帮」Bug（`body-renderer.js`）**：彻底移除静态未位移的 `depthMesh` 深度预写冲突，统一抽离共享 `applyBreath()` GLSL 位移函数在体壳、经脉、辉光与穴位之间 100% 同步，并以三套物理自洽的单通道/实体/无壳渲染管线从根源上杜绝任何深度裁切黑洞。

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

[Unreleased]: https://github.com/jeson998/ziwu-meridian-clock/compare/v0.4.0...HEAD
[0.4.0]: https://github.com/jeson998/ziwu-meridian-clock/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/jeson998/ziwu-meridian-clock/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/jeson998/ziwu-meridian-clock/compare/v0.1.0...v0.2.0
[1.1.0]: https://github.com/jeson998/ziwu-meridian-clock/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/jeson998/ziwu-meridian-clock/releases/tag/v1.0.0
