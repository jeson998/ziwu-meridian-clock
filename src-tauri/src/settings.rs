use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use windows::core::{PCWSTR, w};
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegDeleteValueW, RegOpenKeyExW, RegQueryValueExW,
    RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE, REG_OPTION_NON_VOLATILE,
    REG_SZ, REG_VALUE_TYPE,
};

use crate::log;

const RUN_SUBKEY: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
const RUN_VALUE: PCWSTR = w!("ZiwuMeridianClock");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    /// "app" (default interactive window) or "widget" (compact floating desktop widget)
    pub mode: String,
    /// Whether the live desktop wallpaper layer is enabled
    pub wallpaper_enabled: bool,
    /// "auto" (WorkerW / Win11 24H2 Progman) or "bottom" (click-through bottom-most fallback)
    pub embed_mode: String,
    /// Show live wallpaper across all monitors
    pub all_monitors: bool,
    /// "cyber" (赛博医枢), "bronze" (鎏金铜人), "quantum" (灵枢星脉)
    #[serde(alias = "world")]
    pub theme: String,
    /// "high" (丝滑高帧), "balanced" (智能均衡), "eco" (极致省电)
    pub perf_mode: String,
    /// Seconds per 360° auto-rotation: 90 / 60 / 30 / 0 (stopped)
    pub spin: u32,
    /// Safe mode (disables MSAA, AO crease darkening, bloom)
    pub safe_mode: bool,
    /// Auto-pause wallpaper when fullscreen / maximized window covers desktop
    pub pause_on_fullscreen: bool,
    /// Reduce FPS on battery / battery saver
    pub throttle_on_battery: bool,
    /// Keep Widget window always on top
    pub widget_topmost: bool,
    /// Remembered AppWindow geometry [x, y, width, height] in physical pixels
    pub app_rect: Option<[i32; 4]>,
    /// Remembered WidgetWindow top-left position [x, y] in physical pixels
    pub widget_pos: Option<[i32; 2]>,
    /// Optional extra URL query parameters
    pub extra_params: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            mode: "app".to_string(),
            wallpaper_enabled: false,
            embed_mode: "auto".to_string(),
            all_monitors: false,
            theme: "cyber".to_string(),
            perf_mode: "balanced".to_string(),
            spin: 60,
            safe_mode: false,
            pause_on_fullscreen: true,
            throttle_on_battery: true,
            widget_topmost: false,
            app_rect: None,
            widget_pos: None,
            extra_params: String::new(),
        }
    }
}

impl Settings {
    pub fn file_path() -> PathBuf {
        log::app_data_dir().join("settings.json")
    }

    pub fn load() -> Self {
        let path = Self::file_path();
        if let Ok(raw) = fs::read_to_string(&path) {
            match serde_json::from_str::<Settings>(&raw) {
                Ok(mut s) => {
                    s.normalize();
                    return s;
                }
                Err(e) => {
                    log::warn(format!("解析 settings.json 失败，使用默认配置: {e}"));
                }
            }
        }
        Self::default()
    }

    pub fn save(&self) {
        let dir = log::app_data_dir();
        let _ = fs::create_dir_all(&dir);
        match serde_json::to_string_pretty(self) {
            Ok(json) => {
                if let Err(e) = fs::write(Self::file_path(), json) {
                    log::error(format!("写入 settings.json 失败: {e}"));
                }
            }
            Err(e) => log::error(format!("序列化 settings.json 失败: {e}")),
        }
    }

    pub fn normalize(&mut self) {
        if self.mode != "app" && self.mode != "widget" {
            self.mode = "app".to_string();
        }
        if self.embed_mode != "auto" && self.embed_mode != "bottom" {
            self.embed_mode = "auto".to_string();
        }
        self.theme = match self.theme.as_str() {
            "cyber" | "jade" => "cyber".to_string(),
            "bronze" | "ink" => "bronze".to_string(),
            "quantum" | "aurora" => "quantum".to_string(),
            _ => "cyber".to_string(),
        };
        if !matches!(self.perf_mode.as_str(), "high" | "balanced" | "eco") {
            self.perf_mode = "balanced".to_string();
        }
        if !matches!(self.spin, 0 | 30 | 60 | 90) {
            self.spin = 60;
        }
        if let Some([_, _, w, h]) = self.app_rect {
            if !(640..=7680).contains(&w) || !(480..=4320).contains(&h) {
                self.app_rect = None;
            }
        }
    }

    /// Map perf_mode to frontend quality query parameter ("high" | "mid" | "low")
    pub fn quality_code(&self) -> &'static str {
        match self.perf_mode.as_str() {
            "high" => "high",
            "eco" => "low",
            _ => "mid",
        }
    }

    /// Target FPS for resting / live state (v0.3.0: silky 60 FPS for high/balanced, 30 FPS for eco)
    pub fn idle_fps(&self) -> u32 {
        match self.perf_mode.as_str() {
            "high" => 60,
            "eco" => 30,
            _ => 60,
        }
    }
}

fn current_exe_normalized() -> Option<String> {
    let p = std::env::current_exe().ok()?;
    let canon = fs::canonicalize(&p).unwrap_or(p);
    let mut s = canon.to_string_lossy().to_string();
    if let Some(stripped) = s.strip_prefix(r"\\?\") {
        s = stripped.to_string();
    }
    Some(s.to_ascii_lowercase())
}

fn unquote_and_normalize(raw: &str) -> String {
    let trimmed = raw.trim();
    let path_part = if let Some(rest) = trimmed.strip_prefix('"') {
        rest.split('"').next().unwrap_or(rest)
    } else {
        trimmed.split_whitespace().next().unwrap_or(trimmed)
    };
    let pb = PathBuf::from(path_part);
    let canon = fs::canonicalize(&pb).unwrap_or(pb);
    let mut s = canon.to_string_lossy().to_string();
    if let Some(stripped) = s.strip_prefix(r"\\?\") {
        s = stripped.to_string();
    }
    s.to_ascii_lowercase()
}

/// Checks if HKCU Run entry points to this exact executable path.
pub fn get_autostart() -> bool {
    let Some(cur) = current_exe_normalized() else {
        return false;
    };
    unsafe {
        let mut hkey = HKEY::default();
        if RegOpenKeyExW(HKEY_CURRENT_USER, RUN_SUBKEY, Some(0), KEY_READ, &mut hkey).is_err() {
            return false;
        }
        let mut buf = [0u16; 1024];
        let mut cb = (buf.len() * 2) as u32;
        let mut ty = REG_VALUE_TYPE::default();
        let ok = RegQueryValueExW(
            hkey,
            RUN_VALUE,
            None,
            Some(&mut ty),
            Some(buf.as_mut_ptr() as *mut u8),
            Some(&mut cb),
        )
        .is_ok();
        let _ = RegCloseKey(hkey);
        if !ok || ty != REG_SZ {
            return false;
        }
        let len = (cb as usize / 2).min(buf.len());
        let end = buf[..len].iter().position(|&c| c == 0).unwrap_or(len);
        let val = String::from_utf16_lossy(&buf[..end]);
        unquote_and_normalize(&val) == cur
    }
}

pub fn set_autostart(enable: bool) -> bool {
    unsafe {
        let mut hkey = HKEY::default();
        if RegCreateKeyExW(
            HKEY_CURRENT_USER,
            RUN_SUBKEY,
            Some(0),
            None,
            REG_OPTION_NON_VOLATILE,
            KEY_SET_VALUE | KEY_READ,
            None,
            &mut hkey,
            None,
        )
        .is_err()
        {
            log::error("打开 HKCU Run 注册表项失败");
            return false;
        }

        let res = if enable {
            let Some(exe) = std::env::current_exe().ok() else {
                let _ = RegCloseKey(hkey);
                return false;
            };
            let cmd = format!("\"{}\"", exe.to_string_lossy());
            let mut wide: Vec<u16> = cmd.encode_utf16().collect();
            wide.push(0);
            let bytes = std::slice::from_raw_parts(wide.as_ptr() as *const u8, wide.len() * 2);
            RegSetValueExW(hkey, RUN_VALUE, Some(0), REG_SZ, Some(bytes)).is_ok()
        } else {
            let _ = RegDeleteValueW(hkey, RUN_VALUE);
            true
        };
        let _ = RegCloseKey(hkey);
        log::info(format!("开机自启 = {enable} (ok={res})"));
        res
    }
}
