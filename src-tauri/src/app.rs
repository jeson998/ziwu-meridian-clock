use std::path::PathBuf;
use std::sync::Arc;
use std::time::{Duration, Instant};

use global_hotkey::hotkey::{Code, HotKey, Modifiers};
use global_hotkey::{GlobalHotKeyEvent, GlobalHotKeyManager, HotKeyState};
use serde::Deserialize;
use tao::dpi::{LogicalPosition, LogicalSize, PhysicalPosition, PhysicalSize};
use tao::event::{Event, WindowEvent};
use tao::event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy, EventLoopWindowTarget};
use tao::platform::windows::WindowExtWindows;
use tao::window::{Window, WindowBuilder, WindowId};
use tray_icon::menu::MenuEvent;
use tray_icon::{MouseButton, TrayIconEvent};
use wry::WebContext;

use crate::log;
use crate::settings::{self, Settings};
use crate::tray::{self, TrayHandles};
use crate::webview_ctrl::WebHost;
use crate::win32::{self, BroadcastKind, EmbedResult, MonitorSpec};

pub const APP_TITLE: &str = "子午流注·全息经络仪";

#[derive(Debug)]
pub enum UserEvent {
    Menu(String),
    TrayDoubleClick,
    HotkeyToggle,
    Ipc { source: &'static str, payload: String },
    GuardTick,
    WatchdogTick,
    Broadcast(BroadcastKind),
}

#[derive(Debug, Deserialize)]
struct IpcMessage {
    cmd: String,
    world: Option<String>,
    theme: Option<String>,
    perf: Option<String>,
    spin: Option<u32>,
    mode: Option<String>,
    enabled: Option<bool>,
}

struct InteractiveWindow {
    window: Window,
    web: WebHost,
    visible: bool,
}

struct WallpaperWindow {
    window: Window,
    web: WebHost,
    monitor: MonitorSpec,
    embed: EmbedResult,
    fallback: bool,
}

struct AppState {
    settings: Settings,
    web_root: Arc<PathBuf>,
    web_ctx: WebContext,
    tray: TrayHandles,
    app_win: Option<InteractiveWindow>,
    widget_win: Option<InteractiveWindow>,
    wallpapers: Vec<WallpaperWindow>,
    rebuild_count: u32,
    rebuild_window_start: Instant,
    proxy: EventLoopProxy<UserEvent>,
}

impl AppState {
    fn build_url(&self, view: &str, insets: Option<(i32, i32, i32, i32)>) -> String {
        let mut url = format!(
            "https://ziwu.localhost/index.html?mode={view}&world={}&theme={}&q={}&perf={}&spin={}",
            self.settings.theme,
            self.settings.theme,
            self.settings.quality_code(),
            self.settings.perf_mode,
            self.settings.spin
        );
        if let Some((it, ib, il, ir)) = insets {
            url.push_str(&format!("&it={it}&ib={ib}&il={il}&ir={ir}"));
        } else {
            url.push_str("&it=0&ib=0&il=0&ir=0");
        }
        if self.settings.safe_mode {
            url.push_str("&safe=1");
        }
        let extra = self.settings.extra_params.trim().trim_start_matches(['?', '&']);
        if !extra.is_empty() {
            url.push('&');
            url.push_str(extra);
        }
        url
    }

    fn state_json(&self) -> String {
        serde_json::json!({
            "type": "state",
            "world": self.settings.theme,
            "theme": self.settings.theme,
            "perf": self.settings.perf_mode,
            "spin": self.settings.spin,
            "mode": self.settings.mode,
            "wallpaperEnabled": self.settings.wallpaper_enabled,
            "widgetTopmost": self.settings.widget_topmost,
            "version": "0.4.0"
        })
        .to_string()
    }

    fn ensure_app_window(&mut self, target: &EventLoopWindowTarget<UserEvent>) {
        if self.app_win.is_some() {
            return;
        }
        let mut wb = WindowBuilder::new()
            .with_title(APP_TITLE)
            .with_decorations(true)
            .with_resizable(true)
            .with_visible(false)
            .with_min_inner_size(LogicalSize::new(760.0, 560.0));

        if let Some(icon) = tray::load_window_icon() {
            wb = wb.with_window_icon(Some(icon));
        }

        let clamped = win32::clamp_app_rect_to_work_area(self.settings.app_rect);
        if self.settings.app_rect.is_some() && self.settings.app_rect != Some(clamped) {
            log::info(format!(
                "主窗口矩形已钳制到屏幕工作区 rcWork 内: {:?} -> {:?}",
                self.settings.app_rect, clamped
            ));
            self.settings.app_rect = Some(clamped);
            self.settings.save();
        }
        let [x, y, w, h] = clamped;
        wb = wb
            .with_position(PhysicalPosition::new(x, y))
            .with_inner_size(PhysicalSize::new(w.max(760) as u32, h.max(560) as u32));

        let window = match wb.build(target) {
            Ok(w) => w,
            Err(e) => {
                log::error(format!("创建主应用窗口失败: {e}"));
                return;
            }
        };
        // Set exact outer window rect inside rcWork so titlebar/borders never push the bottom behind the Windows taskbar
        win32::set_window_outer_rect(window.hwnd(), clamped);
        win32::apply_dwm_appearance(window.hwnd(), true);
        let url = self.build_url("app", None);
        let proxy = self.proxy.clone();
        match WebHost::create(&window, &mut self.web_ctx, Arc::clone(&self.web_root), &url, move |payload| {
            let _ = proxy.send_event(UserEvent::Ipc { source: "app", payload });
        }) {
            Ok(web) => {
                self.app_win = Some(InteractiveWindow {
                    window,
                    web,
                    visible: false,
                });
            }
            Err(e) => log::error(e),
        }
    }

    fn ensure_widget_window(&mut self, target: &EventLoopWindowTarget<UserEvent>) {
        if self.widget_win.is_some() {
            return;
        }
        let mut wb = WindowBuilder::new()
            .with_title("子午流注·悬浮摆件")
            .with_decorations(false)
            .with_resizable(false)
            .with_visible(false)
            .with_always_on_top(self.settings.widget_topmost)
            .with_inner_size(LogicalSize::new(420.0, 480.0));

        if let Some(icon) = tray::load_window_icon() {
            wb = wb.with_window_icon(Some(icon));
        }
        if let Some([x, y]) = self.settings.widget_pos {
            wb = wb.with_position(PhysicalPosition::new(x, y));
        } else {
            wb = wb.with_position(LogicalPosition::new(80.0, 80.0));
        }

        let window = match wb.build(target) {
            Ok(w) => w,
            Err(e) => {
                log::error(format!("创建桌面摆件窗口失败: {e}"));
                return;
            }
        };
        win32::apply_dwm_appearance(window.hwnd(), true);
        let url = self.build_url("widget", None);
        let proxy = self.proxy.clone();
        match WebHost::create(&window, &mut self.web_ctx, Arc::clone(&self.web_root), &url, move |payload| {
            let _ = proxy.send_event(UserEvent::Ipc { source: "widget", payload });
        }) {
            Ok(web) => {
                self.widget_win = Some(InteractiveWindow {
                    window,
                    web,
                    visible: false,
                });
            }
            Err(e) => log::error(e),
        }
    }

    fn show_app_window(&mut self, target: &EventLoopWindowTarget<UserEvent>) {
        self.settings.mode = "app".into();
        self.settings.save();
        self.hide_widget_window();
        self.ensure_app_window(target);
        if let Some(aw) = self.app_win.as_mut() {
            let hwnd = aw.window.hwnd();
            if !win32::is_window_minimized(hwnd) && !win32::is_window_maximized(hwnd) {
                if let Some(rc) = win32::get_window_rect_xywh(hwnd) {
                    let clamped = win32::clamp_app_rect_to_work_area(Some(rc));
                    if clamped != rc {
                        win32::set_window_outer_rect(hwnd, clamped);
                    }
                }
            }
            aw.window.set_visible(true);
            win32::force_foreground(hwnd);
            aw.visible = true;
            aw.web.set_paused_and_suspend(false, false);
        }
        self.tray.sync(&self.settings);
        self.apply_zero_idle_guard();
    }

    fn hide_app_window(&mut self) {
        if let Some(aw) = self.app_win.as_mut() {
            let hwnd = aw.window.hwnd();
            if let Some(rc) = win32::get_window_rect_xywh(hwnd) {
                if !win32::is_window_minimized(hwnd) && !win32::is_window_maximized(hwnd) {
                    self.settings.app_rect = Some(win32::clamp_app_rect_to_work_area(Some(rc)));
                    self.settings.save();
                }
            }
            aw.visible = false;
            aw.window.set_visible(false);
            aw.web.set_paused_and_suspend(true, true);
        }
        self.apply_zero_idle_guard();
    }

    fn show_widget_window(&mut self, target: &EventLoopWindowTarget<UserEvent>) {
        self.settings.mode = "widget".into();
        self.settings.save();
        self.hide_app_window();
        self.ensure_widget_window(target);
        if let Some(ww) = self.widget_win.as_mut() {
            win32::set_window_topmost(ww.window.hwnd(), self.settings.widget_topmost);
            ww.window.set_visible(true);
            win32::force_foreground(ww.window.hwnd());
            ww.visible = true;
            ww.web.set_paused_and_suspend(false, false);
        }
        self.tray.sync(&self.settings);
        self.apply_zero_idle_guard();
    }

    fn hide_widget_window(&mut self) {
        if let Some(ww) = self.widget_win.as_mut() {
            if let Some([x, y, _, _]) = win32::get_window_rect_xywh(ww.window.hwnd()) {
                self.settings.widget_pos = Some([x, y]);
                self.settings.save();
            }
            ww.visible = false;
            ww.window.set_visible(false);
            ww.web.set_paused_and_suspend(true, true);
        }
        self.apply_zero_idle_guard();
    }

    fn toggle_interactive_hotkey(&mut self, target: &EventLoopWindowTarget<UserEvent>) {
        if self.settings.mode == "widget" {
            let vis = self.widget_win.as_ref().map(|w| w.visible).unwrap_or(false);
            if vis {
                self.hide_widget_window();
            } else {
                self.show_widget_window(target);
            }
        } else {
            let vis = self.app_win.as_ref().map(|w| w.visible && !win32::is_window_minimized(w.window.hwnd())).unwrap_or(false);
            if vis {
                self.hide_app_window();
            } else {
                self.show_app_window(target);
            }
        }
    }

    fn clear_wallpapers(&mut self) {
        let had = !self.wallpapers.is_empty();
        for mut wp in self.wallpapers.drain(..) {
            wp.web.set_paused_and_suspend(true, false);
            wp.window.set_visible(false);
        }
        if had {
            win32::refresh_system_wallpaper();
        }
    }

    fn rebuild_wallpapers(&mut self, target: &EventLoopWindowTarget<UserEvent>) {
        self.clear_wallpapers();
        if !self.settings.wallpaper_enabled {
            return;
        }
        if self.rebuild_window_start.elapsed() > Duration::from_secs(60) {
            self.rebuild_window_start = Instant::now();
            self.rebuild_count = 0;
        }
        self.rebuild_count += 1;
        if self.rebuild_count > 8 {
            log::warn("壁纸层重建过于频繁，暂停 60 秒");
            return;
        }

        let monitors = win32::enum_monitors(self.settings.all_monitors);
        let force_fallback = self.settings.embed_mode == "bottom";
        for mon in monitors {
            let wb = WindowBuilder::new()
                .with_title("子午流注·动态壁纸层")
                .with_decorations(false)
                .with_resizable(false)
                .with_visible(false)
                .with_position(PhysicalPosition::new(mon.bounds.left, mon.bounds.top))
                .with_inner_size(PhysicalSize::new(mon.width() as u32, mon.height() as u32));

            let window = match wb.build(target) {
                Ok(w) => w,
                Err(e) => {
                    log::error(format!("创建壁纸窗口失败 ({}): {e}", mon.name));
                    continue;
                }
            };
            let hwnd = window.hwnd();
            let (embed, fallback) = if !force_fallback {
                let r = win32::embed_wallpaper_window(hwnd, mon.bounds);
                if r.ok {
                    (r, false)
                } else {
                    log::warn("嵌入桌面失败，回退至置底穿透兼容模式");
                    win32::enter_fallback_wallpaper(hwnd, mon.bounds);
                    (EmbedResult::default(), true)
                }
            } else {
                win32::enter_fallback_wallpaper(hwnd, mon.bounds);
                (EmbedResult::default(), true)
            };

            let url = self.build_url("wallpaper", Some(mon.css_insets()));
            let proxy = self.proxy.clone();
            match WebHost::create(&window, &mut self.web_ctx, Arc::clone(&self.web_root), &url, move |payload| {
                let _ = proxy.send_event(UserEvent::Ipc { source: "wallpaper", payload });
            }) {
                Ok(web) => {
                    web.resize(mon.width() as u32, mon.height() as u32);
                    self.wallpapers.push(WallpaperWindow {
                        window,
                        web,
                        monitor: mon,
                        embed,
                        fallback,
                    });
                }
                Err(e) => log::error(format!("初始化壁纸 WebView2 失败: {e}")),
            }
        }
        log::info(format!(
            "动态壁纸层已启动: {} 个窗口 (mode={})",
            self.wallpapers.len(),
            self.settings.embed_mode
        ));
        self.apply_zero_idle_guard();
    }

    fn broadcast_json(&self, json: &str) {
        if let Some(aw) = &self.app_win {
            aw.web.post_json(json);
        }
        if let Some(ww) = &self.widget_win {
            ww.web.post_json(json);
        }
        for wp in &self.wallpapers {
            wp.web.post_json(json);
        }
    }

    fn reload_all_webviews(&mut self) {
        let app_url = self.build_url("app", None);
        if let Some(aw) = self.app_win.as_mut() {
            aw.web.navigate(&app_url);
        }
        let widget_url = self.build_url("widget", None);
        if let Some(ww) = self.widget_win.as_mut() {
            ww.web.navigate(&widget_url);
        }
        let wp_urls: Vec<String> = self
            .wallpapers
            .iter()
            .map(|wp| self.build_url("wallpaper", Some(wp.monitor.css_insets())))
            .collect();
        for (wp, u) in self.wallpapers.iter_mut().zip(wp_urls) {
            wp.web.navigate(&u);
        }
    }

    fn set_theme(&mut self, world: &str) {
        let canonical = match world {
            "cyber" | "jade" => "cyber",
            "bronze" | "ink" => "bronze",
            "quantum" | "aurora" => "quantum",
            _ => return,
        };
        self.settings.theme = canonical.into();
        self.settings.save();
        self.tray.sync(&self.settings);
        self.broadcast_json(&format!(r#"{{"type":"world","v":"{canonical}"}}"#));
    }

    fn set_perf(&mut self, perf: &str) {
        if !matches!(perf, "high" | "balanced" | "eco") {
            return;
        }
        self.settings.perf_mode = perf.into();
        self.settings.save();
        self.tray.sync(&self.settings);
        let q = self.settings.quality_code();
        let fps = self.settings.idle_fps();
        self.broadcast_json(&format!(r#"{{"type":"perf","v":"{perf}","q":"{q}","fps":{fps}}}"#));
    }

    fn set_spin(&mut self, spin: u32) {
        let v = match spin {
            0 | 30 | 60 | 90 => spin,
            _ => 60,
        };
        self.settings.spin = v;
        self.settings.save();
        self.tray.sync(&self.settings);
        self.broadcast_json(&format!(r#"{{"type":"spin","v":{v}}}"#));
    }

    fn own_hwnds(&self) -> Vec<isize> {
        let mut v = Vec::with_capacity(2 + self.wallpapers.len());
        if let Some(a) = &self.app_win {
            v.push(a.window.hwnd());
        }
        if let Some(w) = &self.widget_win {
            v.push(w.window.hwnd());
        }
        for wp in &self.wallpapers {
            v.push(wp.window.hwnd());
        }
        v
    }

    /// Zero-Idle Guard:
    /// 1) Minimized/hidden/locked -> pause rAF + WebView2 TrySuspend (0% CPU/GPU)
    /// 2) AppWindow open & foreground -> automatically suspend Wallpaper layer (never run 2 WebGL loops!)
    /// 3) Fullscreen or >92% work-area occlusion -> suspend Wallpaper layer
    /// 4) Battery / battery saver -> throttle idle FPS
    fn apply_zero_idle_guard(&mut self) {
        let sys = win32::query_system_idle_and_power();
        let own = self.own_hwnds();

        // AppWindow active?
        let app_active = if let Some(aw) = self.app_win.as_mut() {
            let hwnd = aw.window.hwnd();
            let hidden = !aw.visible || !win32::is_window_visible(hwnd) || win32::is_window_minimized(hwnd);
            let should_pause = hidden || sys.session_locked;
            aw.web.set_paused_and_suspend(should_pause, should_pause);
            !should_pause
        } else {
            false
        };

        // WidgetWindow active?
        if let Some(ww) = self.widget_win.as_mut() {
            let hwnd = ww.window.hwnd();
            let hidden = !ww.visible || !win32::is_window_visible(hwnd) || win32::is_window_minimized(hwnd);
            let should_pause = hidden || sys.session_locked;
            ww.web.set_paused_and_suspend(should_pause, should_pause);
        }

        // Compute target idle FPS
        let mut idle_fps = self.settings.idle_fps();
        if self.settings.throttle_on_battery {
            if sys.battery_saver {
                idle_fps = idle_fps.min(10);
            } else if sys.on_battery {
                idle_fps = idle_fps.min(18);
            }
        }

        // WallpaperWindow(s): mutual exclusion with AppWindow + occlusion / fullscreen / lock
        for wp in &mut self.wallpapers {
            let occluded = self.settings.pause_on_fullscreen
                && win32::is_monitor_occluded(&wp.monitor, &own, sys.d3d_fullscreen);
            let should_pause = sys.session_locked || app_active || occluded;
            wp.web.set_paused_and_suspend(should_pause, should_pause);
            if !should_pause {
                wp.web.post_json(&format!(r#"{{"type":"fps","v":{idle_fps}}}"#));
            }
        }
    }

    fn watchdog_tick(&mut self, target: &EventLoopWindowTarget<UserEvent>) {
        if !self.settings.wallpaper_enabled {
            return;
        }
        if self.wallpapers.is_empty() {
            self.rebuild_wallpapers(target);
            return;
        }
        let mut need_rebuild = false;
        for wp in &self.wallpapers {
            if wp.fallback {
                win32::keep_fallback_bottom(wp.window.hwnd(), wp.monitor.bounds);
            } else if !win32::check_and_repair_wallpaper_embed(wp.window.hwnd(), &wp.embed, wp.monitor.bounds) {
                need_rebuild = true;
                break;
            }
        }
        if need_rebuild {
            log::warn("看门狗检测到壁纸层失效（Explorer 可能已重启），重新嵌入");
            self.rebuild_wallpapers(target);
        }
    }

    fn handle_ipc(&mut self, source: &'static str, payload: &str, target: &EventLoopWindowTarget<UserEvent>) {
        let Ok(msg) = serde_json::from_str::<IpcMessage>(payload) else {
            return;
        };
        match msg.cmd.as_str() {
            "ready" => {
                let st_json = self.state_json();
                match source {
                    "app" => {
                        if let Some(aw) = self.app_win.as_mut() {
                            aw.web.ready = true;
                            aw.web.post_json(&st_json);
                        }
                    }
                    "widget" => {
                        if let Some(ww) = self.widget_win.as_mut() {
                            ww.web.ready = true;
                            ww.web.post_json(&st_json);
                        }
                    }
                    _ => {
                        for wp in &mut self.wallpapers {
                            wp.web.ready = true;
                            wp.web.post_json(&st_json);
                        }
                    }
                }
            }
            "set_world" | "set_theme" => {
                if let Some(w) = msg.world.as_deref().or(msg.theme.as_deref()) {
                    self.set_theme(w);
                }
            }
            "set_perf" => {
                if let Some(p) = msg.perf.as_deref() {
                    self.set_perf(p);
                }
            }
            "set_spin" => {
                if let Some(s) = msg.spin {
                    self.set_spin(s);
                }
            }
            "set_mode" => {
                if let Some(m) = msg.mode.as_deref() {
                    if m == "widget" {
                        self.show_widget_window(target);
                    } else {
                        self.show_app_window(target);
                    }
                }
            }
            "toggle_wallpaper" => {
                let want = msg.enabled.unwrap_or(!self.settings.wallpaper_enabled);
                self.settings.wallpaper_enabled = want;
                self.settings.save();
                self.tray.sync(&self.settings);
                self.rebuild_wallpapers(target);
                self.broadcast_json(&self.state_json());
            }
            "toggle_topmost" => {
                self.settings.widget_topmost = !self.settings.widget_topmost;
                self.settings.save();
                if let Some(ww) = &self.widget_win {
                    win32::set_window_topmost(ww.window.hwnd(), self.settings.widget_topmost);
                }
                self.tray.sync(&self.settings);
                self.broadcast_json(&self.state_json());
            }
            "start_drag" => {
                if source == "widget" {
                    if let Some(ww) = &self.widget_win {
                        win32::begin_window_drag(ww.window.hwnd());
                    }
                }
            }
            "hide_to_tray" => {
                if source == "widget" {
                    self.hide_widget_window();
                } else {
                    self.hide_app_window();
                }
            }
            _ => {}
        }
    }

    fn handle_menu(&mut self, id: &str, target: &EventLoopWindowTarget<UserEvent>, control_flow: &mut ControlFlow) {
        match id {
            "open_app" => self.show_app_window(target),
            "toggle_widget" => {
                if self.settings.mode == "widget" && self.widget_win.as_ref().map(|w| w.visible).unwrap_or(false) {
                    self.show_app_window(target);
                } else {
                    self.show_widget_window(target);
                }
            }
            "toggle_wallpaper" => {
                self.settings.wallpaper_enabled = !self.settings.wallpaper_enabled;
                self.settings.save();
                self.tray.sync(&self.settings);
                self.rebuild_wallpapers(target);
                self.broadcast_json(&self.state_json());
            }
            "world_cyber" | "theme_jade" => self.set_theme("cyber"),
            "world_bronze" | "theme_ink" => self.set_theme("bronze"),
            "world_quantum" | "theme_aurora" => self.set_theme("quantum"),
            "perf_high" => self.set_perf("high"),
            "perf_balanced" => self.set_perf("balanced"),
            "perf_eco" => self.set_perf("eco"),
            "spin_90" => self.set_spin(90),
            "spin_60" => self.set_spin(60),
            "spin_30" => self.set_spin(30),
            "spin_0" => self.set_spin(0),
            "all_monitors" => {
                self.settings.all_monitors = !self.settings.all_monitors;
                self.settings.save();
                self.tray.sync(&self.settings);
                self.rebuild_wallpapers(target);
            }
            "pause_fs" => {
                self.settings.pause_on_fullscreen = !self.settings.pause_on_fullscreen;
                self.settings.save();
                self.tray.sync(&self.settings);
                self.apply_zero_idle_guard();
            }
            "embed_auto" => {
                self.settings.embed_mode = "auto".into();
                self.settings.save();
                self.tray.sync(&self.settings);
                self.rebuild_wallpapers(target);
            }
            "embed_bottom" => {
                self.settings.embed_mode = "bottom".into();
                self.settings.save();
                self.tray.sync(&self.settings);
                self.rebuild_wallpapers(target);
            }
            "widget_topmost" => {
                self.settings.widget_topmost = !self.settings.widget_topmost;
                self.settings.save();
                if let Some(ww) = &self.widget_win {
                    win32::set_window_topmost(ww.window.hwnd(), self.settings.widget_topmost);
                }
                self.tray.sync(&self.settings);
                self.broadcast_json(&self.state_json());
            }
            "safe_mode" => {
                self.settings.safe_mode = !self.settings.safe_mode;
                self.settings.save();
                self.tray.sync(&self.settings);
                self.reload_all_webviews();
            }
            "reembed" => {
                if self.settings.wallpaper_enabled {
                    self.rebuild_wallpapers(target);
                }
            }
            "open_log" => {
                let dir = log::app_data_dir();
                let _ = std::fs::create_dir_all(&dir);
                let _ = std::process::Command::new("explorer.exe").arg(dir).spawn();
            }
            "autostart" => {
                let want = !settings::get_autostart();
                settings::set_autostart(want);
                self.tray.sync(&self.settings);
            }
            "exit" => {
                log::info("收到退出指令，正在清理并退出");
                if let Some(aw) = &self.app_win {
                    let hwnd = aw.window.hwnd();
                    if let Some(rc) = win32::get_window_rect_xywh(hwnd) {
                        if !win32::is_window_minimized(hwnd) && !win32::is_window_maximized(hwnd) {
                            self.settings.app_rect = Some(win32::clamp_app_rect_to_work_area(Some(rc)));
                        }
                    }
                }
                if let Some(ww) = &self.widget_win {
                    if let Some([x, y, _, _]) = win32::get_window_rect_xywh(ww.window.hwnd()) {
                        self.settings.widget_pos = Some([x, y]);
                    }
                }
                self.settings.save();
                self.clear_wallpapers();
                *control_flow = ControlFlow::Exit;
            }
            _ => {}
        }
    }

    fn is_app_window(&self, id: WindowId) -> bool {
        self.app_win.as_ref().map(|w| w.window.id() == id).unwrap_or(false)
    }

    fn is_widget_window(&self, id: WindowId) -> bool {
        self.widget_win.as_ref().map(|w| w.window.id() == id).unwrap_or(false)
    }
}

pub fn run(web_root: PathBuf) {
    let settings = Settings::load();
    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy = event_loop.create_proxy();

    // Global hotkey: Ctrl + Alt + Z
    let hotkey_mgr = GlobalHotKeyManager::new().ok();
    let hk = HotKey::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyZ);
    let hk_id = hk.id();
    if let Some(mgr) = &hotkey_mgr {
        if let Err(e) = mgr.register(hk) {
            log::warn(format!("注册全局热键 Ctrl+Alt+Z 失败: {e}"));
        } else {
            log::info("全局热键 Ctrl+Alt+Z 注册成功");
        }
    }

    let tray = match TrayHandles::build(&settings) {
        Ok(t) => t,
        Err(e) => {
            log::error(&e);
            win32::show_message_box(APP_TITLE, &e, true);
            return;
        }
    };

    // Forward tray menu, tray double-click, and global hotkey events into tao loop
    let p_menu = proxy.clone();
    MenuEvent::set_event_handler(Some(Arc::new(move |ev: MenuEvent| {
        let _ = p_menu.send_event(UserEvent::Menu(ev.id.0));
    })));
    let p_tray = proxy.clone();
    TrayIconEvent::set_event_handler(Some(move |ev: TrayIconEvent| {
        if let TrayIconEvent::DoubleClick { button: MouseButton::Left, .. } = ev {
            let _ = p_tray.send_event(UserEvent::TrayDoubleClick);
        }
    }));
    let p_hk = proxy.clone();
    GlobalHotKeyEvent::set_event_handler(Some(move |ev: GlobalHotKeyEvent| {
        if ev.id == hk_id && ev.state == HotKeyState::Pressed {
            let _ = p_hk.send_event(UserEvent::HotkeyToggle);
        }
    }));

    // Hidden broadcast listener for single-instance wake, TaskbarCreated, WM_DISPLAYCHANGE
    let p_bc = proxy.clone();
    win32::spawn_broadcast_listener(move |kind| {
        let _ = p_bc.send_event(UserEvent::Broadcast(kind));
    });

    // Periodic Zero-Idle Guard (1.5s) & Wallpaper Watchdog (5s)
    let p_tick = proxy.clone();
    std::thread::spawn(move || {
        let mut n = 0u64;
        loop {
            std::thread::sleep(Duration::from_millis(1500));
            let _ = p_tick.send_event(UserEvent::GuardTick);
            n += 1;
            if n % 4 == 0 {
                let _ = p_tick.send_event(UserEvent::WatchdogTick);
            }
        }
    });

    let udf = log::app_data_dir().join("WebView2");
    let _ = std::fs::create_dir_all(&udf);
    let web_ctx = WebContext::new(Some(udf));

    let mut state = AppState {
        settings,
        web_root: Arc::new(web_root),
        web_ctx,
        tray,
        app_win: None,
        widget_win: None,
        wallpapers: Vec::new(),
        rebuild_count: 0,
        rebuild_window_start: Instant::now(),
        proxy,
    };

    // Launch initial mode (default: AppWindow; also restore wallpaper if user enabled it)
    if state.settings.mode == "widget" {
        state.show_widget_window(&event_loop);
    } else {
        state.show_app_window(&event_loop);
    }
    if state.settings.wallpaper_enabled {
        state.rebuild_wallpapers(&event_loop);
    }

    // Keep hotkey manager alive for lifetime of loop
    let _hotkey_keepalive = hotkey_mgr;

    event_loop.run(move |event, target, control_flow| {
        *control_flow = ControlFlow::Wait;
        match event {
            Event::UserEvent(ue) => match ue {
                UserEvent::Menu(id) => state.handle_menu(&id, target, control_flow),
                UserEvent::TrayDoubleClick => state.show_app_window(target),
                UserEvent::HotkeyToggle => state.toggle_interactive_hotkey(target),
                UserEvent::Ipc { source, payload } => state.handle_ipc(source, &payload, target),
                UserEvent::GuardTick => state.apply_zero_idle_guard(),
                UserEvent::WatchdogTick => state.watchdog_tick(target),
                UserEvent::Broadcast(kind) => match kind {
                    BroadcastKind::Wake => {
                        log::info("收到单实例唤醒消息，激活主窗口");
                        state.show_app_window(target);
                    }
                    BroadcastKind::TaskbarCreated => {
                        log::info("收到 TaskbarCreated（Explorer 重启），重新嵌入壁纸层");
                        state.rebuild_wallpapers(target);
                    }
                    BroadcastKind::DisplayChanged => {
                        log::info("收到 WM_DISPLAYCHANGE，重新适配壁纸层");
                        state.rebuild_wallpapers(target);
                    }
                    BroadcastKind::WorkAreaChanged => {
                        let mons = win32::enum_monitors(state.settings.all_monitors);
                        for (wp, mon) in state.wallpapers.iter_mut().zip(mons.into_iter()) {
                            wp.monitor = mon;
                            let (it, ib, il, ir) = wp.monitor.css_insets();
                            wp.web.post_json(&format!(
                                r#"{{"type":"insets","t":{it},"b":{ib},"l":{il},"r":{ir}}}"#
                            ));
                        }
                    }
                },
            },
            Event::WindowEvent { window_id, event, .. } => match event {
                WindowEvent::CloseRequested => {
                    if state.is_app_window(window_id) {
                        // Default close hides to system tray (zero-idle suspend)
                        state.hide_app_window();
                    } else if state.is_widget_window(window_id) {
                        state.hide_widget_window();
                    }
                }
                WindowEvent::Resized(size) => {
                    if state.is_app_window(window_id) {
                        if let Some(aw) = &state.app_win {
                            aw.web.resize(size.width, size.height);
                        }
                        state.apply_zero_idle_guard();
                    } else if state.is_widget_window(window_id) {
                        if let Some(ww) = &state.widget_win {
                            ww.web.resize(size.width, size.height);
                        }
                    }
                }
                WindowEvent::Moved(_) => {
                    if state.is_app_window(window_id) {
                        if let Some(aw) = &state.app_win {
                            let hwnd = aw.window.hwnd();
                            if let Some(rc) = win32::get_window_rect_xywh(hwnd) {
                                if !win32::is_window_minimized(hwnd) && !win32::is_window_maximized(hwnd) {
                                    state.settings.app_rect = Some(win32::clamp_app_rect_to_work_area(Some(rc)));
                                }
                            }
                        }
                    } else if state.is_widget_window(window_id) {
                        if let Some(ww) = &state.widget_win {
                            if let Some([x, y, _, _]) = win32::get_window_rect_xywh(ww.window.hwnd()) {
                                state.settings.widget_pos = Some([x, y]);
                            }
                        }
                    }
                }
                _ => {}
            },
            _ => {}
        }
    });
}
