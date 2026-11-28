## 子午流注·经络全息钟 v0.1.0 — 第一代架构基线归档 🏛️

本版本与永久分支 `archive/v0.1` 用于完整归档保存第一代 **`.NET 8 WinForms + WebView2 + Three.js`** 桌面动态壁纸版完整代码基线（对应原 `v1.1.0` / commit `d07819e`），以便后续在 `v0.2.0` 起全面演进至 Rust 超轻原生宿主与东方琉璃多主题全息引擎架构。

### 📦 归档包含内容
- **第一代 Windows 桌面壁纸宿主（`src/ZiwuMeridianClock/`）**：基于 .NET 8 WinForms + WebView2，支持 `WorkerW` / Win11 24H2 `Progman` 桌面嵌入、多屏与全屏自动暂停。
- **第一代前端全息人体与粒子星环（`web/`）**：单文件 `index.html` + `meridians.js`，含十二经络 3D 循行、粒子星环表盘及十二时辰宜忌与养生穴位信息面板。
- **完整构建与发布脚本**：`scripts/build.ps1`、`scripts/build.sh` 及 `.github/workflows/`。

### 📥 归档产物
| 文件 | 说明 |
|---|---|
| `ZiwuMeridianClock-v0.1.0-win-x64.zip` | 第一代 .NET 8 单文件桌面壁纸版（Windows x64） |
| `ZiwuMeridianClock-v0.1.0-web.zip` | 第一代纯网页版（可导入 Lively Wallpaper） |
| `SHA256SUMS.txt` | 产物 SHA256 校验值 |

> 若需体验新一代 Rust 超轻外壳、三形态窗口（独立应用 / 桌面小摆件 / 动态壁纸）、东方琉璃三主题与穴位 3D 微距交互，请关注 `v0.2.0` 及后续版本。
