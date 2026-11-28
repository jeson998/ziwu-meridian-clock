<div align="center">

<img src="docs/logo.svg" width="128" alt="logo"/>

# 子午流注·全息经络仪

**Rust 超轻桌面应用 / 悬浮摆件 / 动态壁纸三合一 · 东方琉璃三主题 · 67 核心穴位 3D 微距交互**

*一具温润琉璃全息人体，十二经络依北京时间子午流注轮番点亮，可旋转把玩、可推镜探穴、可静驻桌面。*

[![Release](https://img.shields.io/github/v/release/jeson998/ziwu-meridian-clock?style=flat-square&color=e8c373)](https://github.com/jeson998/ziwu-meridian-clock/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-52bfa8?style=flat-square)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078d4?style=flat-square&logo=windows)](#-下载安装)
[![Rust](https://img.shields.io/badge/Rust-Native%20Host-dea584?style=flat-square&logo=rust)](src-tauri/Cargo.toml)
[![three.js](https://img.shields.io/badge/three.js-r160-000000?style=flat-square&logo=threedotjs)](https://threejs.org/)
[![CI](https://img.shields.io/github/actions/workflow/status/jeson998/ziwu-meridian-clock/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/jeson998/ziwu-meridian-clock/actions/workflows/ci.yml)

**简体中文** · [English](README.en.md) · [v0.1 归档基线 (.NET 8)](https://github.com/jeson998/ziwu-meridian-clock/tree/archive/v0.1)

</div>

---

## 📸 实机渲染预览（v0.3.0）

| 戌时心包经 · 脏腑生发与胸走手导引 | 辰时胃经 · 微丝净空与锋矢游龙 |
|:--:|:--:|
| <img src="docs/images/v030_beat1_origin_pc.png" alt="心包经脏腑生发"/> | <img src="docs/images/v030_flow_stomach_jade.png" alt="胃经锋矢游龙"/> |
| **申时膀胱经 · 158° 背斜侧智能视角** | **宣纸水墨 · 第四拍止穴交经接气桥** |
| <img src="docs/images/v030_back_bladder_yaw.png" alt="膀胱经背斜侧视角"/> | <img src="docs/images/v030_handoff_ink.png" alt="宣纸水墨交经接气"/> |
| **足三里（ST36）微距特写 · 皮下玉脉与微流羽矢** | **极光星枢 · 桌面悬浮摆件（Widget）** |
| <img src="docs/images/v030_acupoint_macro.png" alt="穴位微距特写"/> | <img src="docs/images/v020_widget_aurora.png" width="320" alt="极光星枢摆件"/> |

## ✨ v0.3.0「气血周天·循经导引」核心升级

- 🐉 **100% 纯 GPU「锋矢游龙」顺向流注引擎（零 CPU 粒子循环）**：
  - **全经解剖流向校准 + 连续全局弧长拼接**：自动核验 12 经 50 条分段严格符合《灵枢·经脉》生理流向（100% 顺向零倒流），主干与分支（膀胱经双排背线、胃经颌面分流、胆经环跳分支）无缝映射到统一 `aGlobalU ∈ [0, 1]`；
  - **皮下可变径玉脉 + 视角无关微流羽矢（`› › ›`）**：胸腹大腿主干温厚（`r≈0.016`）向指趾颜面渐细如毫芒（`r≈0.006`），管壁与辉光鞘持续滑行顺向微羽矢，静态截图亦能 0.2 秒看清流向；
  - **8.0 秒四拍中医叙事仪轨**：`① 脏腑气海生发渡气` → `② 循经流注锋矢贯通` → `③ 气归止穴共振` → `④ 止穴交经接气桥`（连向下一时辰起穴），舞台底部实时浮现四拍导引胶囊。
- ✨ **「气至穴明」多米诺逐穴点亮 + 起/要/止三大地标轻签**：锋芒滑过精确相位 `aHitU` 触发水波涟漪光环与星核点亮；全景态自动投影 `起 · <起穴>`、`★ <要穴>`、`止 · <止穴>` 防重叠轻签（纯 `translate3d` 零重排，支持开关隐藏与点击推镜）。
- 🧭 **「微丝净空模式」默认启用 + 十二经智能最佳观赏朝向 + 全程 60 FPS**：
  - 默认压暗其余 11 经为 `7.5%` 极细暗丝，顶栏支持 **微丝 / 独显 / 全览** 三态切换与 **↻ 重播导引**（快捷键 `R`）；
  - 切换时辰自动阻尼旋至该经专属 `optimalYaw`（如申时膀胱经自动旋至 `158°` 背斜侧），默认「智能定角 + ±5° 轻柔呼吸微摆」（可一键切换 360° 环绕），高帧/均衡档全程保持 **60 FPS** 丝滑帧率（隐藏/最小化/遮挡依旧 **0 FPS** 零功耗挂起）。

## ✨ Rust 原生宿主与桌面形态（v0.2.0+）

- 🦀 **Rust 超轻原生外壳（体积骤降 96%）**：基于 Tauri 底层核心库（`tao` + `wry` + `tray-icon` + `global-hotkey` + `windows`）彻底取代第一代 `.NET 8` 宿主。单 `exe` 仅 **1.06 MB**，`win-x64.zip` 仅 **2.44 MB**（原 v0.1 为 60.50 MB），零 .NET 依赖。
- 🪟 **三大窗口形态合一（共享配置）**：
  - **独立交互应用（默认启动）**：Win11 原生圆角暗色外观、自由缩放并记忆位置尺寸，关闭默认最小化驻留托盘；
  - **桌面悬浮摆件（Widget，420×480）**：无边框圆角、前端拖拽、可选始终置顶；
  - **动态桌面壁纸层（Wallpaper）**：支持经典 `WorkerW` 与 Win11 24H2+ `Progman` 子窗口（内置 Z 序看门狗自动修复）及置底穿透兼容模式。
- ⌨️ **全局热键与零功耗智能休眠（Zero-Idle Guard）**：
  - 全局快捷键 `Ctrl + Alt + Z` 随时呼出/隐藏交互主窗；单实例重复启动自动唤醒已有窗口；
  - 最小化回托盘、锁屏、全屏应用或最大化前景窗口遮挡桌面（>92%）时，立即停用前端 `rAF` 并调用 `ICoreWebView2_3::TrySuspend()`，实现**后台 CPU 0%、GPU 0%**；
  - 交互主窗在前台打开时自动挂起底层壁纸，绝不双跑两套 WebGL。
- 🎨 **三大高定东方美学主题（实时无缝切换）**：
  - **玄金琉璃（默认）**：羊脂青玉次表面散射质感人体 + 鎏金可变径气血脉冲流束 + 双层星盘能量法阵；
  - **宣纸水墨**：玄黛宣纸微纹理 + 素白瓷墨韵人体 + 朱砂丹红当令经络与金石宋刻排版；
  - **极光星枢**：深空星尘 + 冰晶透射全息人体 + 青碧电离脉冲。
- 🔎 **电影级 3D 把玩交互 & 67 核心穴位微距推镜**：
  - 360° 惯性阻尼拖拽环绕、滚轮无级缩放、双击空白平滑复位全景；
  - 表盘 12 地支与图例全可点击自由预览，手动预览态提供「返回实时当令」胶囊按钮；
  - 支持直接点击 3D 人体穴位光点（屏幕空间 `<18px` 正面优先拾取）或搜索/点选内置 **67 个核心穴位**，触发三次阻尼平滑推镜特写、脉冲靶环、3D 浮动引线标签与同身寸定位/功效/按揉手法详卡。
- ⚡ **四大硬核性能优化**：
  1. **零显存泄漏**：12 经络几何体、辉光包络、粒子流与穴位锚点一次性池化预建，切换经络 0 次未释放分配；
  2. **离屏星云烘焙**：多倍频 FBM/Ridge 星云烘焙至 `RenderTarget` 缓存，降低 65%+ 片段着色器负载；
  3. **自适应脏帧率**：交互/动画期 60 FPS，静置 2 秒后平滑降至 24 FPS（省电档 15 FPS），`visibilitychange` 零定时器空转；
  4. **1Hz DOM 节流**：时钟与进度条严格每秒更新一次 `textContent` / CSS 变量。

## 📥 下载安装

1. 前往 [**Releases**](https://github.com/jeson998/ziwu-meridian-clock/releases/latest) 下载 `ZiwuMeridianClock-v0.3.0-win-x64.zip`（约 2.45 MB）。
2. **完整解压**到一个固定文件夹（`ZiwuMeridianClock.exe` 与 `web\` 必须在同一目录），双击运行。
3. 默认打开独立可交互主窗，按 `Ctrl+Alt+Z` 可随时呼出/隐藏，右键右下角太极托盘图标可切换摆件/壁纸/主题/性能模式与开机自启。

| 项目 | 要求 |
|---|---|
| 系统 | Windows 10 1809+ / Windows 11（含 24H2），64 位 |
| 运行时 | [Microsoft Edge WebView2](https://go.microsoft.com/fwlink/p/?LinkId=2124703)（Win11 与绝大多数 Win10 已自带） |
| 显卡 | 支持 WebGL2 的核显或独显 |
| 额外依赖 | **无**（原生 Rust 二进制，无需 .NET / Node.js） |

## 🕰 十二时辰对照表

| 时辰 | 北京时间 | 当令经络 | 起止穴 | 走向 | 当令要义 | 推荐养生要穴 |
|:--:|:--:|---|---|:--:|---|---|
| **子** | 23:00–01:00 | 足少阳胆经 GB | GB1 瞳子髎 → GB44 足窍阴 | 头 → 足 | 胆主决断，阳气初生，宜眠养阳 | 风池 (`GB20`) |
| **丑** | 01:00–03:00 | 足厥阴肝经 LR | LR1 大敦 → LR14 期门 | 足 → 腹胸 | 人卧血归于肝，肝藏血主疏泄 | 太冲 (`LR3`) |
| **寅** | 03:00–05:00 | 手太阴肺经 LU | LU1 中府 → LU11 少商 | 胸 → 手 | 肺朝百脉，气血重新输布全身 | 太渊 (`LU9`) |
| **卯** | 05:00–07:00 | 手阳明大肠经 LI | LI1 商阳 → LI20 迎香 | 手 → 头 | 大肠主传导，排浊纳新之时 | 合谷 (`LI4`) |
| **辰** | 07:00–09:00 | 足阳明胃经 ST | ST1 承泣 → ST45 厉兑 | 头 → 足 | 胃主受纳，早餐最易消化吸收 | 足三里 (`ST36`) |
| **巳** | 09:00–11:00 | 足太阴脾经 SP | SP1 隐白 → SP21 大包 | 足 → 腹胸 | 脾主运化，升清输布精微 | 三阴交 (`SP6`) |
| **午** | 11:00–13:00 | 手少阴心经 HT | HT1 极泉 → HT9 少冲 | 胸 → 手 | 心主血脉藏神，阴阳交替宜静 | 神门 (`HT7`) |
| **未** | 13:00–15:00 | 手太阳小肠经 SI | SI1 少泽 → SI19 听宫 | 手 → 头 | 小肠受盛化物，泌别清浊 | 后溪 (`SI3`) |
| **申** | 15:00–17:00 | 足太阳膀胱经 BL | BL1 睛明 → BL67 至阴 | 头 → 足 | 膀胱藏津液，主气化排泄 | 委中 (`BL40`) |
| **酉** | 17:00–19:00 | 足少阴肾经 KI | KI1 涌泉 → KI27 俞府 | 足 → 腹胸 | 肾藏精，为先天之本，宜收敛 | 太溪 (`KI3`) |
| **戌** | 19:00–21:00 | 手厥阴心包经 PC | PC1 天池 → PC9 中冲 | 胸 → 手 | 心包代心受邪，喜乐出焉 | 内关 (`PC6`) |
| **亥** | 21:00–23:00 | 手少阳三焦经 TE | TE1 关冲 → TE23 丝竹空 | 手 → 头 | 三焦通调水道，百脉休养生息 | 外关 (`TE5`) |

## 🦎 Lively Wallpaper 支持

下载 `ZiwuMeridianClock-v0.3.0-web.zip` 直接拖入 [Lively Wallpaper](https://www.rocksdanister.com/lively/)。内置 `web/LivelyProperties.json` 与 `livelyPropertyListener()`，可在 Lively 的「自定义壁纸」面板中实时切换主题、性能档位与旋转速度。

## 🛠 从源码构建

```powershell
# Windows（需 Rust stable MSVC 工具链 + VS Build Tools）
.\scripts\build.ps1
# 输出 dist/ZiwuMeridianClock-v0.3.0-win-x64.zip、-web.zip、SHA256SUMS.txt
```

```bash
# 仅在浏览器静态预览前端（原生 ES Modules，零构建器）
cd web && python -m http.server 8765
# 浏览器打开 http://127.0.0.1:8765/index.html?mode=app&theme=jade
```

页面 URL 参数：`mode=app|widget|wallpaper` · `theme=jade|ink|aurora` · `bg=hairline|solo|all` · `labels=1|0` · `cycle=0..1` · `perf=high|balanced|eco` · `focus=ST36` · `t=HH:MM:SS` · `rot=角度` · `spin=秒/圈` · `safe=1`。

## 📁 项目结构

```
ziwu-meridian-clock/
├─ src-tauri/                  # Rust 超轻原生桌面宿主（tao + wry + tray-icon + global-hotkey + windows）
│  ├─ Cargo.toml               # v0.3.0，Release LTO/strip 优化（单 exe ~1.06 MB）
│  ├─ build.rs                 # 内嵌图标、清单与版本资源
│  └─ src/                     # main / app / win32 / webview_ctrl / protocol / tray / settings / log
├─ web/                        # 原生 ES Modules 前端（零打包器，兼容 Lively Wallpaper）
│  ├─ index.html               # 语义化三形态页面壳
│  ├─ css/style.css            # 东方琉璃 / 宣纸水墨 / 极光星枢三主题样式
│  ├─ data/                    # ziwu-data.json（十二时辰）+ acupoints.json（67 核心穴位）
│  ├─ js/                      # main / themes / nebula-baker / meridian-topology / body-renderer / dial-renderer / camera-controller / landmark-overlay / acupoint-picker / ui-controller
│  ├─ models/                  # body.bin/json（人体网格）、meridians3d.json（三维经络路线）
│  ├─ fonts/ & lib/            # 本地离线 Noto CJK 子集字体 + three.js r160
│  └─ LivelyInfo.json & LivelyProperties.json
├─ scripts/                    # build.ps1（Windows Rust 打包）/ build.sh（Web 校验打包）
├─ tools/                      # 离线资源管线：MakeHuman 网格重摆姿、经络射线映射
├─ docs/                       # 架构说明、发布说明、视觉资源
└─ .github/workflows/          # Rust CI & Release 自动构建工作流
```

更多实现细节见 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。

## ⚠️ 免责声明 & License

- 本项目展示的子午流注、经络循行、穴位定位与养生建议整理自中医传统文献与教材，**仅供文化欣赏与科普参考，不构成任何医疗建议**。
- 代码采用 [MIT License](LICENSE) © 2026 jeson998。第三方组件声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
