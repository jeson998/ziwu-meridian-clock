use std::ffi::c_void;
use std::mem::size_of;
use std::sync::atomic::{AtomicBool, Ordering};

use windows::core::{w, PCWSTR};
use windows::Win32::Foundation::{
    GetLastError, SetLastError, ERROR_ALREADY_EXISTS, HANDLE, HWND, LPARAM, LRESULT, POINT, RECT,
    WIN32_ERROR, WPARAM,
};
use windows::Win32::Graphics::Dwm::{
    DwmSetWindowAttribute, DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE,
    DWMWCP_ROUND,
};
use windows::Win32::Graphics::Gdi::{
    EnumDisplayMonitors, GetMonitorInfoW, MapWindowPoints, MonitorFromPoint, MonitorFromWindow,
    HDC, HMONITOR, MONITORINFO, MONITORINFOEXW, MONITOR_DEFAULTTONEAREST,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
use windows::Win32::System::StationsAndDesktops::{
    CloseDesktop, OpenInputDesktop, DESKTOP_CONTROL_FLAGS, DESKTOP_READOBJECTS,
};
use windows::Win32::System::Threading::CreateMutexW;
use windows::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows::Win32::UI::Input::KeyboardAndMouse::ReleaseCapture;
use windows::Win32::UI::Shell::{
    SHQueryUserNotificationState, QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DispatchMessageW, EnumWindows, FindWindowExW, FindWindowW,
    GetAncestor, GetClassNameW, GetDesktopWindow, GetMessageW, GetShellWindow, GetWindow,
    GetWindowLongPtrW, GetWindowRect, IsIconic, IsWindow, IsWindowVisible, IsZoomed, MessageBoxW,
    PostMessageW, RegisterClassW, RegisterWindowMessageW, SendMessageTimeoutW, SendMessageW,
    SetForegroundWindow, SetLayeredWindowAttributes, SetParent, SetWindowLongPtrW, SetWindowPos,
    ShowWindow, SystemParametersInfoW, TranslateMessage, GA_PARENT, GWL_EXSTYLE, GWL_STYLE,
    GW_HWNDPREV, HTCAPTION, HWND_BOTTOM, HWND_BROADCAST, HWND_NOTOPMOST, HWND_TOPMOST, LWA_ALPHA,
    MB_ICONERROR, MB_ICONINFORMATION, MB_OK, MSG, SMTO_NORMAL, SPI_GETDESKWALLPAPER,
    SPI_SETDESKWALLPAPER, SPI_SETWORKAREA, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE,
    SWP_NOSIZE, SWP_NOZORDER, SWP_SHOWWINDOW, SW_RESTORE, SW_SHOW, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
    WM_DISPLAYCHANGE, WM_NCLBUTTONDOWN, WM_SETTINGCHANGE, WNDCLASSW, WS_CHILD, WS_EX_APPWINDOW,
    WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT, WS_POPUP,
};
use windows_core::BOOL;

use crate::log;

pub const WAKE_MSG_NAME: PCWSTR = w!("ZiwuMeridianClock_Wake_v020");

pub struct SingleInstanceGuard {
    _handle: HANDLE,
}

impl SingleInstanceGuard {
    /// Returns Some(guard) if this is the first instance; otherwise broadcasts wake to existing instance and returns None.
    pub fn acquire() -> Option<Self> {
        unsafe {
            let handle = CreateMutexW(None, true, w!("Local\\ZiwuMeridianClock_SingleInstance_v020")).ok()?;
            if GetLastError() == ERROR_ALREADY_EXISTS {
                let msg = RegisterWindowMessageW(WAKE_MSG_NAME);
                if msg != 0 {
                    let _ = PostMessageW(Some(HWND_BROADCAST), msg, WPARAM(0), LPARAM(0));
                }
                return None;
            }
            Some(Self { _handle: handle })
        }
    }
}

pub fn show_message_box(title: &str, body: &str, is_error: bool) {
    let mut t: Vec<u16> = title.encode_utf16().collect();
    t.push(0);
    let mut b: Vec<u16> = body.encode_utf16().collect();
    b.push(0);
    let flags = MB_OK | if is_error { MB_ICONERROR } else { MB_ICONINFORMATION };
    unsafe {
        MessageBoxW(None, PCWSTR(b.as_ptr()), PCWSTR(t.as_ptr()), flags);
    }
}

pub fn apply_dwm_appearance(hwnd_raw: isize, rounded: bool) {
    let hwnd = HWND(hwnd_raw as *mut c_void);
    unsafe {
        let dark: i32 = 1;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            &dark as *const i32 as *const c_void,
            size_of::<i32>() as u32,
        );
        if rounded {
            let pref = DWMWCP_ROUND;
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                &pref as *const _ as *const c_void,
                size_of::<u32>() as u32,
            );
        }
    }
}

pub fn set_window_topmost(hwnd_raw: isize, topmost: bool) {
    let hwnd = HWND(hwnd_raw as *mut c_void);
    let after = if topmost { HWND_TOPMOST } else { HWND_NOTOPMOST };
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            Some(after),
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
        );
    }
}

pub fn begin_window_drag(hwnd_raw: isize) {
    let hwnd = HWND(hwnd_raw as *mut c_void);
    unsafe {
        let _ = ReleaseCapture();
        let _ = SendMessageW(hwnd, WM_NCLBUTTONDOWN, Some(WPARAM(HTCAPTION as usize)), Some(LPARAM(0)));
    }
}

pub fn force_foreground(hwnd_raw: isize) {
    let hwnd = HWND(hwnd_raw as *mut c_void);
    unsafe {
        if IsIconic(hwnd).as_bool() {
            let _ = ShowWindow(hwnd, SW_RESTORE);
        } else {
            let _ = ShowWindow(hwnd, SW_SHOW);
        }
        let _ = SetForegroundWindow(hwnd);
    }
}

pub fn is_window_minimized(hwnd_raw: isize) -> bool {
    let hwnd = HWND(hwnd_raw as *mut c_void);
    unsafe { IsIconic(hwnd).as_bool() }
}

pub fn is_window_maximized(hwnd_raw: isize) -> bool {
    let hwnd = HWND(hwnd_raw as *mut c_void);
    unsafe { IsZoomed(hwnd).as_bool() }
}

pub fn is_window_visible(hwnd_raw: isize) -> bool {
    let hwnd = HWND(hwnd_raw as *mut c_void);
    unsafe { IsWindowVisible(hwnd).as_bool() }
}

pub fn get_window_rect_xywh(hwnd_raw: isize) -> Option<[i32; 4]> {
    let hwnd = HWND(hwnd_raw as *mut c_void);
    let mut rc = RECT::default();
    unsafe {
        if GetWindowRect(hwnd, &mut rc).is_ok() {
            let w = rc.right - rc.left;
            let h = rc.bottom - rc.top;
            if w > 0 && h > 0 {
                return Some([rc.left, rc.top, w, h]);
            }
        }
    }
    None
}

/// Resolve the monitor's usable work area (`rcWork`, excluding Windows taskbar) and DPI scale.
pub fn monitor_work_area_for_point(pt_opt: Option<POINT>) -> (RECT, f64) {
    unsafe {
        if let Some(pt) = pt_opt {
            let hmon = MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST);
            if !hmon.is_invalid() {
                let mut mi = MONITORINFO::default();
                mi.cbSize = size_of::<MONITORINFO>() as u32;
                if GetMonitorInfoW(hmon, &mut mi as *mut MONITORINFO).as_bool() {
                    let scale = scale_for_rect(mi.rcMonitor);
                    return (mi.rcWork, scale);
                }
            }
        }
    }
    let mons = enum_monitors(false);
    let primary = &mons[0];
    (primary.work_area, primary.scale)
}

/// Clamp a saved `[x, y, w, h]` outer window rect strictly inside the nearest monitor's
/// `rcWork` (never extending beneath the Windows taskbar!), or compute a centered default
/// window (`min(1480 * scale, work_w * 0.88)` × `min(900 * scale, work_h * 0.88)`) when unset.
pub fn clamp_app_rect_to_work_area(saved: Option<[i32; 4]>) -> [i32; 4] {
    if let Some([x, y, w, h]) = saved {
        let center = POINT {
            x: x.saturating_add(w / 2),
            y: y.saturating_add(h / 2),
        };
        let (work, _) = monitor_work_area_for_point(Some(center));
        let work_w = (work.right - work.left).max(640);
        let work_h = (work.bottom - work.top).max(480);
        let min_w = 760.min(work_w);
        let min_h = 560.min(work_h);
        let cw = w.clamp(min_w, work_w);
        let ch = h.clamp(min_h, work_h);
        let cx = x.clamp(work.left, work.right - cw);
        let cy = y.clamp(work.top, work.bottom - ch);
        [cx, cy, cw, ch]
    } else {
        let (work, scale) = monitor_work_area_for_point(None);
        let work_w = (work.right - work.left).max(640);
        let work_h = (work.bottom - work.top).max(480);
        let min_w = 760.min(work_w);
        let min_h = 560.min(work_h);
        let target_w = ((1480.0 * scale).round() as i32).min(((work_w as f64) * 0.88).round() as i32);
        let target_h = ((900.0 * scale).round() as i32).min(((work_h as f64) * 0.88).round() as i32);
        let cw = target_w.clamp(min_w, work_w);
        let ch = target_h.clamp(min_h, work_h);
        let cx = work.left + (work_w - cw) / 2;
        let cy = work.top + (work_h - ch) / 2;
        [cx, cy, cw, ch]
    }
}

/// Apply an exact outer window `[x, y, w, h]` via `SetWindowPos` (includes titlebar & borders),
/// guaranteeing the bottom edge never extends underneath the Windows taskbar.
pub fn set_window_outer_rect(hwnd_raw: isize, rect: [i32; 4]) {
    let hwnd = HWND(hwnd_raw as *mut c_void);
    let [x, y, w, h] = rect;
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            None,
            x,
            y,
            w,
            h,
            SWP_NOZORDER | SWP_NOACTIVATE,
        );
    }
}

// ---------------- Monitors & DPI ----------------

#[derive(Debug, Clone)]
pub struct MonitorSpec {
    pub name: String,
    pub primary: bool,
    pub bounds: RECT,
    pub work_area: RECT,
    pub scale: f64,
}

impl MonitorSpec {
    pub fn css_insets(&self) -> (i32, i32, i32, i32) {
        let s = self.scale.max(0.5);
        let it = ((self.work_area.top - self.bounds.top).max(0) as f64 / s).round() as i32;
        let ib = ((self.bounds.bottom - self.work_area.bottom).max(0) as f64 / s).round() as i32;
        let il = ((self.work_area.left - self.bounds.left).max(0) as f64 / s).round() as i32;
        let ir = ((self.bounds.right - self.work_area.right).max(0) as f64 / s).round() as i32;
        (it, ib, il, ir)
    }

    pub fn width(&self) -> i32 {
        (self.bounds.right - self.bounds.left).max(1)
    }

    pub fn height(&self) -> i32 {
        (self.bounds.bottom - self.bounds.top).max(1)
    }
}

pub fn scale_for_rect(rc: RECT) -> f64 {
    unsafe {
        let pt = POINT {
            x: rc.left + (rc.right - rc.left) / 2,
            y: rc.top + (rc.bottom - rc.top) / 2,
        };
        let mon = MonitorFromPoint(pt, MONITOR_DEFAULTTONEAREST);
        let mut dx = 96u32;
        let mut dy = 96u32;
        if !mon.is_invalid() && GetDpiForMonitor(mon, MDT_EFFECTIVE_DPI, &mut dx, &mut dy).is_ok() && dx > 0 {
            return dx as f64 / 96.0;
        }
    }
    1.0
}

pub fn enum_monitors(all_monitors: bool) -> Vec<MonitorSpec> {
    let mut list: Vec<MonitorSpec> = Vec::new();
    unsafe extern "system" fn cb(hmon: HMONITOR, _hdc: HDC, _rc: *mut RECT, data: LPARAM) -> BOOL {
        let vec = &mut *(data.0 as *mut Vec<MonitorSpec>);
        let mut mi = MONITORINFOEXW::default();
        mi.monitorInfo.cbSize = size_of::<MONITORINFOEXW>() as u32;
        if GetMonitorInfoW(hmon, &mut mi.monitorInfo as *mut MONITORINFO).as_bool() {
            let end = mi.szDevice.iter().position(|&c| c == 0).unwrap_or(mi.szDevice.len());
            let name = String::from_utf16_lossy(&mi.szDevice[..end]);
            let primary = (mi.monitorInfo.dwFlags & 1) != 0;
            let bounds = mi.monitorInfo.rcMonitor;
            let work_area = mi.monitorInfo.rcWork;
            let scale = scale_for_rect(bounds);
            vec.push(MonitorSpec {
                name,
                primary,
                bounds,
                work_area,
                scale,
            });
        }
        BOOL(1)
    }

    unsafe {
        let _ = EnumDisplayMonitors(
            None,
            None,
            Some(cb),
            LPARAM(&mut list as *mut Vec<MonitorSpec> as isize),
        );
    }

    if list.is_empty() {
        list.push(MonitorSpec {
            name: "PRIMARY".into(),
            primary: true,
            bounds: RECT { left: 0, top: 0, right: 1920, bottom: 1080 },
            work_area: RECT { left: 0, top: 0, right: 1920, bottom: 1032 },
            scale: 1.0,
        });
    }

    if all_monitors {
        list
    } else {
        if let Some(p) = list.iter().find(|m| m.primary).cloned() {
            vec![p]
        } else {
            vec![list[0].clone()]
        }
    }
}

// ---------------- Desktop Embedder (Classic WorkerW + Win11 24H2 Progman) ----------------

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EmbedKind {
    None,
    ClassicWorkerW,
    Progman24H2,
    ProgmanDirect,
}

#[derive(Debug, Clone)]
pub struct EmbedResult {
    pub ok: bool,
    pub kind: EmbedKind,
    pub parent: isize,
    pub def_view: isize,
    pub child_worker_w: isize,
}

impl Default for EmbedResult {
    fn default() -> Self {
        Self {
            ok: false,
            kind: EmbedKind::None,
            parent: 0,
            def_view: 0,
            child_worker_w: 0,
        }
    }
}

pub fn locate_desktop_wallpaper_layer() -> EmbedResult {
    let mut r = EmbedResult::default();
    unsafe {
        let Ok(progman) = FindWindowW(w!("Progman"), PCWSTR::null()) else {
            log::warn("未找到 Progman 桌面窗口");
            return r;
        };
        if progman.0.is_null() {
            log::warn("Progman 句柄为空");
            return r;
        }

        // Trigger Explorer to spawn WorkerW layer (compatible with Win10 & Win11 24H2+)
        let mut out = 0usize;
        let _ = SendMessageTimeoutW(progman, 0x052C, WPARAM(0xD), LPARAM(0x1), SMTO_NORMAL, 1000, Some(&mut out));
        let _ = SendMessageTimeoutW(progman, 0x052C, WPARAM(0), LPARAM(0), SMTO_NORMAL, 1000, Some(&mut out));

        // 1) Classic WorkerW: find top-level window owning SHELLDLL_DefView, then sibling WorkerW after it
        struct FindCtx {
            host: HWND,
            def_view: HWND,
        }
        let mut ctx = FindCtx {
            host: HWND::default(),
            def_view: HWND::default(),
        };
        unsafe extern "system" fn enum_cb(top: HWND, lparam: LPARAM) -> BOOL {
            let c = &mut *(lparam.0 as *mut FindCtx);
            if let Ok(dv) = FindWindowExW(Some(top), None, w!("SHELLDLL_DefView"), PCWSTR::null()) {
                if !dv.0.is_null() {
                    c.host = top;
                    c.def_view = dv;
                    return BOOL(0);
                }
            }
            BOOL(1)
        }
        let _ = EnumWindows(Some(enum_cb), LPARAM(&mut ctx as *mut FindCtx as isize));

        if !ctx.host.0.is_null() && ctx.host != progman {
            if let Ok(w) = FindWindowExW(None, Some(ctx.host), w!("WorkerW"), PCWSTR::null()) {
                if !w.0.is_null() {
                    r.ok = true;
                    r.kind = EmbedKind::ClassicWorkerW;
                    r.parent = w.0 as isize;
                    r.def_view = ctx.def_view.0 as isize;
                    return r;
                }
            }
        }

        // 2) Win11 24H2+: both SHELLDLL_DefView and WorkerW are children of Progman
        let dv2 = FindWindowExW(Some(progman), None, w!("SHELLDLL_DefView"), PCWSTR::null()).unwrap_or_default();
        let cw = FindWindowExW(Some(progman), None, w!("WorkerW"), PCWSTR::null()).unwrap_or_default();
        if !dv2.0.is_null() && !cw.0.is_null() {
            r.ok = true;
            r.kind = EmbedKind::Progman24H2;
            r.parent = progman.0 as isize;
            r.def_view = dv2.0 as isize;
            r.child_worker_w = cw.0 as isize;
            return r;
        }

        // 3) Fallback direct Progman child below DefView
        if !dv2.0.is_null() {
            r.ok = true;
            r.kind = EmbedKind::ProgmanDirect;
            r.parent = progman.0 as isize;
            r.def_view = dv2.0 as isize;
            return r;
        }
    }
    log::warn("未能识别桌面壁纸窗口结构");
    r
}

pub fn embed_wallpaper_window(hwnd_raw: isize, bounds: RECT) -> EmbedResult {
    let mut r = locate_desktop_wallpaper_layer();
    if !r.ok {
        return r;
    }
    let hwnd = HWND(hwnd_raw as *mut c_void);
    let parent = HWND(r.parent as *mut c_void);
    unsafe {
        // Set tool/no-activate extended style, strip app-window flag
        let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let new_ex = (ex | WS_EX_TOOLWINDOW.0 as isize | WS_EX_NOACTIVATE.0 as isize)
            & !(WS_EX_APPWINDOW.0 as isize);
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, new_ex);

        // Toggle WS_POPUP -> WS_CHILD cleanly before SetParent (critical on Win11 24H2)
        let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
        let new_style = (style & !(WS_POPUP.0 as isize)) | (WS_CHILD.0 as isize);
        SetWindowLongPtrW(hwnd, GWL_STYLE, new_style);

        // Always clear thread last error before SetParent so a NULL previous parent isn't mistaken for an error
        SetLastError(WIN32_ERROR(0));
        let prev = SetParent(hwnd, Some(parent));
        if prev.is_err() {
            let err = GetLastError();
            if err != WIN32_ERROR(0) {
                log::warn(format!("SetParent 失败, Win32 错误 {:?}", err));
                r.ok = false;
                return r;
            }
        }
        position_wallpaper_window(hwnd_raw, &r, bounds);
        log::info(format!(
            "桌面壁纸嵌入成功: {:?} parent=0x{:X} defView=0x{:X} workerW=0x{:X}",
            r.kind, r.parent, r.def_view, r.child_worker_w
        ));
    }
    r
}

pub fn position_wallpaper_window(hwnd_raw: isize, r: &EmbedResult, bounds: RECT) {
    let hwnd = HWND(hwnd_raw as *mut c_void);
    let parent = HWND(r.parent as *mut c_void);
    let mut pts = [
        POINT { x: bounds.left, y: bounds.top },
        POINT { x: bounds.right, y: bounds.bottom },
    ];
    unsafe {
        let _ = MapWindowPoints(None, Some(parent), &mut pts);
        let w = (pts[1].x - pts[0].x).max(1);
        let h = (pts[1].y - pts[0].y).max(1);
        match r.kind {
            EmbedKind::Progman24H2 | EmbedKind::ProgmanDirect => {
                let dv = HWND(r.def_view as *mut c_void);
                let _ = SetWindowPos(
                    hwnd,
                    Some(dv),
                    pts[0].x,
                    pts[0].y,
                    w,
                    h,
                    SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED,
                );
                if r.child_worker_w != 0 {
                    let cw = HWND(r.child_worker_w as *mut c_void);
                    if IsWindow(Some(cw)).as_bool() {
                        let _ = SetWindowPos(
                            cw,
                            Some(hwnd),
                            0,
                            0,
                            0,
                            0,
                            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                        );
                    }
                }
            }
            _ => {
                let _ = SetWindowPos(
                    hwnd,
                    None,
                    pts[0].x,
                    pts[0].y,
                    w,
                    h,
                    SWP_NOACTIVATE | SWP_NOZORDER | SWP_SHOWWINDOW | SWP_FRAMECHANGED,
                );
            }
        }
    }
}

/// Validates wallpaper embed health & fixes Win11 24H2 Z-order drift if needed.
pub fn check_and_repair_wallpaper_embed(hwnd_raw: isize, r: &EmbedResult, bounds: RECT) -> bool {
    if !r.ok {
        return false;
    }
    let hwnd = HWND(hwnd_raw as *mut c_void);
    let parent = HWND(r.parent as *mut c_void);
    unsafe {
        if !IsWindow(Some(hwnd)).as_bool() || !IsWindow(Some(parent)).as_bool() {
            return false;
        }
        if GetAncestor(hwnd, GA_PARENT) != parent {
            return false;
        }
        if r.def_view != 0 && !IsWindow(Some(HWND(r.def_view as *mut c_void))).as_bool() {
            return false;
        }

        // Win11 24H2 Z-order watchdog: ensure our window sits below DefView (icons clickable)
        if r.kind == EmbedKind::Progman24H2 || r.kind == EmbedKind::ProgmanDirect {
            let dv = HWND(r.def_view as *mut c_void);
            let mut cursor = hwnd;
            let mut found_defview_above = false;
            for _ in 0..16 {
                match GetWindow(cursor, GW_HWNDPREV) {
                    Ok(prev) if !prev.0.is_null() => {
                        if prev == dv {
                            found_defview_above = true;
                            break;
                        }
                        cursor = prev;
                    }
                    _ => break,
                }
            }
            if !found_defview_above {
                log::warn("检测到 Win11 24H2 壁纸层 Z 序漂移，自动修正");
                position_wallpaper_window(hwnd_raw, r, bounds);
            }
        }
    }
    true
}

pub fn enter_fallback_wallpaper(hwnd_raw: isize, bounds: RECT) {
    let hwnd = HWND(hwnd_raw as *mut c_void);
    unsafe {
        let style = GetWindowLongPtrW(hwnd, GWL_STYLE);
        let new_style = (style & !(WS_CHILD.0 as isize)) | (WS_POPUP.0 as isize);
        SetWindowLongPtrW(hwnd, GWL_STYLE, new_style);

        let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let new_ex = (ex
            | WS_EX_TRANSPARENT.0 as isize
            | WS_EX_LAYERED.0 as isize
            | WS_EX_NOACTIVATE.0 as isize
            | WS_EX_TOOLWINDOW.0 as isize)
            & !(WS_EX_APPWINDOW.0 as isize);
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, new_ex);
        let _ = SetLayeredWindowAttributes(hwnd, windows::Win32::Foundation::COLORREF(0), 255, LWA_ALPHA);
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_BOTTOM),
            bounds.left,
            bounds.top,
            bounds.right - bounds.left,
            bounds.bottom - bounds.top,
            SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED,
        );
    }
}

pub fn keep_fallback_bottom(hwnd_raw: isize, bounds: RECT) {
    let hwnd = HWND(hwnd_raw as *mut c_void);
    unsafe {
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_BOTTOM),
            bounds.left,
            bounds.top,
            bounds.right - bounds.left,
            bounds.bottom - bounds.top,
            SWP_NOACTIVATE,
        );
    }
}

pub fn refresh_system_wallpaper() {
    unsafe {
        let mut buf = [0u16; 520];
        if SystemParametersInfoW(
            SPI_GETDESKWALLPAPER,
            buf.len() as u32,
            Some(buf.as_mut_ptr() as *mut c_void),
            SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
        )
        .is_ok()
        {
            let _ = SystemParametersInfoW(
                SPI_SETDESKWALLPAPER,
                0,
                Some(buf.as_mut_ptr() as *mut c_void),
                SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
            );
        }
    }
}

// ---------------- Zero-Idle Guard (Lock / Fullscreen / >92% Occlusion / Battery) ----------------

#[derive(Debug, Clone, Copy)]
pub struct PowerAndIdle {
    pub session_locked: bool,
    pub d3d_fullscreen: bool,
    pub on_battery: bool,
    pub battery_saver: bool,
}

pub fn query_system_idle_and_power() -> PowerAndIdle {
    unsafe {
        let session_locked = match OpenInputDesktop(DESKTOP_CONTROL_FLAGS(0), false, DESKTOP_READOBJECTS) {
            Ok(hdesk) => {
                let _ = CloseDesktop(hdesk);
                false
            }
            Err(_) => true,
        };

        let d3d_fullscreen = match SHQueryUserNotificationState() {
            Ok(st) => st == QUNS_RUNNING_D3D_FULL_SCREEN || st == QUNS_PRESENTATION_MODE || st == QUNS_BUSY,
            Err(_) => false,
        };

        let mut ps = SYSTEM_POWER_STATUS::default();
        let (on_battery, battery_saver) = if GetSystemPowerStatus(&mut ps).is_ok() {
            (ps.ACLineStatus == 0, ps.SystemStatusFlag == 1)
        } else {
            (false, false)
        };

        PowerAndIdle {
            session_locked,
            d3d_fullscreen,
            on_battery,
            battery_saver,
        }
    }
}

fn class_name_of(hwnd: HWND) -> String {
    let mut buf = [0u16; 128];
    unsafe {
        let len = GetClassNameW(hwnd, &mut buf) as usize;
        String::from_utf16_lossy(&buf[..len])
    }
}

/// Returns true if a non-shell foreground window covers >92% of the monitor work area or is maximized on it.
pub fn is_monitor_occluded(
    mon: &MonitorSpec,
    own_hwnds: &[isize],
    d3d_fullscreen: bool,
) -> bool {
    unsafe {
        let fg = windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow();
        if fg.0.is_null() || !IsWindowVisible(fg).as_bool() || IsIconic(fg).as_bool() {
            return false;
        }
        let fg_raw = fg.0 as isize;
        if own_hwnds.contains(&fg_raw) {
            return false;
        }
        if fg == GetShellWindow() || fg == GetDesktopWindow() {
            return false;
        }
        let cls = class_name_of(fg);
        if matches!(
            cls.as_str(),
            "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
        ) {
            return false;
        }

        let mut fg_rc = RECT::default();
        if GetWindowRect(fg, &mut fg_rc).is_err() {
            return false;
        }

        // Check if foreground window overlaps this monitor
        let ix0 = fg_rc.left.max(mon.work_area.left);
        let iy0 = fg_rc.top.max(mon.work_area.top);
        let ix1 = fg_rc.right.min(mon.work_area.right);
        let iy1 = fg_rc.bottom.min(mon.work_area.bottom);
        let iw = (ix1 - ix0).max(0) as i64;
        let ih = (iy1 - iy0).max(0) as i64;
        let inter_area = iw * ih;
        if inter_area <= 0 {
            return false;
        }

        if d3d_fullscreen {
            return true;
        }

        // Fullscreen coverage over entire monitor bounds
        if fg_rc.left <= mon.bounds.left
            && fg_rc.top <= mon.bounds.top
            && fg_rc.right >= mon.bounds.right
            && fg_rc.bottom >= mon.bounds.bottom
        {
            return true;
        }

        // Maximized foreground window on this monitor
        let fg_mon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
        let mon_center = MonitorFromPoint(
            POINT {
                x: mon.bounds.left + mon.width() / 2,
                y: mon.bounds.top + mon.height() / 2,
            },
            MONITOR_DEFAULTTONEAREST,
        );
        if IsZoomed(fg).as_bool() && fg_mon == mon_center {
            return true;
        }

        let work_w = (mon.work_area.right - mon.work_area.left).max(1) as i64;
        let work_h = (mon.work_area.bottom - mon.work_area.top).max(1) as i64;
        let ratio = (inter_area as f64) / ((work_w * work_h) as f64);
        ratio > 0.92
    }
}

// ---------------- Hidden Top-Level Broadcast Message Window ----------------

#[derive(Debug, Clone, Copy)]
pub enum BroadcastKind {
    Wake,
    TaskbarCreated,
    DisplayChanged,
    WorkAreaChanged,
}

static BROADCAST_RUNNING: AtomicBool = AtomicBool::new(false);

pub fn spawn_broadcast_listener<F>(on_event: F)
where
    F: Fn(BroadcastKind) + Send + Sync + 'static,
{
    if BROADCAST_RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || unsafe {
        struct State {
            wake_msg: u32,
            taskbar_msg: u32,
            cb: Box<dyn Fn(BroadcastKind) + Send + Sync>,
        }

        static mut STATE_PTR: *const State = std::ptr::null();

        unsafe extern "system" fn wnd_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
            if !STATE_PTR.is_null() {
                let st = &*STATE_PTR;
                if st.wake_msg != 0 && msg == st.wake_msg {
                    (st.cb)(BroadcastKind::Wake);
                } else if st.taskbar_msg != 0 && msg == st.taskbar_msg {
                    (st.cb)(BroadcastKind::TaskbarCreated);
                } else if msg == WM_DISPLAYCHANGE {
                    (st.cb)(BroadcastKind::DisplayChanged);
                } else if msg == WM_SETTINGCHANGE && wparam.0 == SPI_SETWORKAREA.0 as usize {
                    (st.cb)(BroadcastKind::WorkAreaChanged);
                }
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }

        let state = Box::new(State {
            wake_msg: RegisterWindowMessageW(WAKE_MSG_NAME),
            taskbar_msg: RegisterWindowMessageW(w!("TaskbarCreated")),
            cb: Box::new(on_event),
        });
        STATE_PTR = Box::into_raw(state);

        let hinst = GetModuleHandleW(None).unwrap_or_default();
        let class_name = w!("ZiwuMeridianClock_BroadcastMsg_v020");
        let wc = WNDCLASSW {
            lpfnWndProc: Some(wnd_proc),
            hInstance: hinst.into(),
            lpszClassName: class_name,
            ..Default::default()
        };
        let _ = RegisterClassW(&wc);
        let _hwnd = CreateWindowExW(
            WS_EX_TOOLWINDOW,
            class_name,
            w!("ZiwuMeridianClock.Msg"),
            WS_POPUP,
            0,
            0,
            0,
            0,
            None,
            None,
            Some(hinst.into()),
            None,
        );

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    });
}
