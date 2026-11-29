use tray_icon::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tray_icon::{Icon, TrayIcon, TrayIconBuilder};

use crate::settings::{self, Settings};

pub const APP_ICON_ICO: &[u8] = include_bytes!("../assets/app.ico");

pub fn load_rgba_icon() -> (Vec<u8>, u32, u32) {
    let img = image::load_from_memory(APP_ICON_ICO)
        .expect("embedded app.ico must be valid")
        .into_rgba8();
    let (w, h) = img.dimensions();
    (img.into_raw(), w, h)
}

pub fn load_window_icon() -> Option<tao::window::Icon> {
    let (rgba, w, h) = load_rgba_icon();
    tao::window::Icon::from_rgba(rgba, w, h).ok()
}

pub struct TrayHandles {
    pub _tray: TrayIcon,
    pub mi_toggle_widget: CheckMenuItem,
    pub mi_toggle_wallpaper: CheckMenuItem,
    pub mi_world_cyber: CheckMenuItem,
    pub mi_world_bronze: CheckMenuItem,
    pub mi_world_quantum: CheckMenuItem,
    pub mi_perf_high: CheckMenuItem,
    pub mi_perf_balanced: CheckMenuItem,
    pub mi_perf_eco: CheckMenuItem,
    pub mi_spin_90: CheckMenuItem,
    pub mi_spin_60: CheckMenuItem,
    pub mi_spin_30: CheckMenuItem,
    pub mi_spin_0: CheckMenuItem,
    pub mi_all_monitors: CheckMenuItem,
    pub mi_pause_fs: CheckMenuItem,
    pub mi_embed_auto: CheckMenuItem,
    pub mi_embed_bottom: CheckMenuItem,
    pub mi_widget_topmost: CheckMenuItem,
    pub mi_safe_mode: CheckMenuItem,
    pub mi_autostart: CheckMenuItem,
}

impl TrayHandles {
    pub fn build(st: &Settings) -> Result<Self, String> {
        let (rgba, w, h) = load_rgba_icon();
        let icon = Icon::from_rgba(rgba, w, h).map_err(|e| format!("加载托盘图标失败: {e}"))?;

        let menu = Menu::new();
        let title = MenuItem::with_id("title", "子午流注·全息经络仪 v0.4.0", false, None);
        let mi_open_app = MenuItem::with_id("open_app", "打开交互主窗  (Ctrl+Alt+Z)", true, None);
        let mi_toggle_widget = CheckMenuItem::with_id(
            "toggle_widget",
            "桌面悬浮摆件模式 (Widget)",
            true,
            st.mode == "widget",
            None,
        );
        let mi_toggle_wallpaper = CheckMenuItem::with_id(
            "toggle_wallpaper",
            "开启 / 关闭动态壁纸层",
            true,
            st.wallpaper_enabled,
            None,
        );

        // Three Worlds submenu (v0.4.0)
        let mi_world_cyber = CheckMenuItem::with_id("world_cyber", "◈ 赛博医枢 · Cyber（默认）", true, st.theme == "cyber", None);
        let mi_world_bronze = CheckMenuItem::with_id("world_bronze", "鼎 鎏金铜人 · 国宝展陈", true, st.theme == "bronze", None);
        let mi_world_quantum = CheckMenuItem::with_id("world_quantum", "✦ 灵枢星脉 · 粒子星体", true, st.theme == "quantum", None);
        let theme_sub = Submenu::with_items(
            "展示世界切换",
            true,
            &[&mi_world_cyber, &mi_world_bronze, &mi_world_quantum],
        )
        .map_err(|e| format!("menu err: {e}"))?;

        // Performance submenu
        let mi_perf_high = CheckMenuItem::with_id("perf_high", "丝滑高帧（60fps，全粒子）", true, st.perf_mode == "high", None);
        let mi_perf_balanced = CheckMenuItem::with_id("perf_balanced", "智能均衡（60fps，推荐）", true, st.perf_mode == "balanced", None);
        let mi_perf_eco = CheckMenuItem::with_id("perf_eco", "极致省电（30fps，低功耗）", true, st.perf_mode == "eco", None);
        let perf_sub = Submenu::with_items(
            "性能模式",
            true,
            &[&mi_perf_high, &mi_perf_balanced, &mi_perf_eco],
        )
        .map_err(|e| format!("menu err: {e}"))?;

        // Spin submenu
        let mi_spin_90 = CheckMenuItem::with_id("spin_90", "慢速（90 秒/圈）", true, st.spin == 90, None);
        let mi_spin_60 = CheckMenuItem::with_id("spin_60", "标准（60 秒/圈）", true, st.spin == 60, None);
        let mi_spin_30 = CheckMenuItem::with_id("spin_30", "轻快（30 秒/圈）", true, st.spin == 30, None);
        let mi_spin_0 = CheckMenuItem::with_id("spin_0", "暂停自转（面向正面）", true, st.spin == 0, None);
        let spin_sub = Submenu::with_items(
            "旋转速度",
            true,
            &[&mi_spin_90, &mi_spin_60, &mi_spin_30, &mi_spin_0],
        )
        .map_err(|e| format!("menu err: {e}"))?;

        // Advanced submenu
        let mi_all_monitors = CheckMenuItem::with_id("all_monitors", "在所有显示器启用壁纸", true, st.all_monitors, None);
        let mi_pause_fs = CheckMenuItem::with_id("pause_fs", "全屏 / 遮挡时自动休眠", true, st.pause_on_fullscreen, None);
        let mi_embed_auto = CheckMenuItem::with_id("embed_auto", "壁纸模式：桌面图标后（推荐）", true, st.embed_mode == "auto", None);
        let mi_embed_bottom = CheckMenuItem::with_id("embed_bottom", "壁纸模式：置底穿透兼容", true, st.embed_mode == "bottom", None);
        let mi_widget_topmost = CheckMenuItem::with_id("widget_topmost", "摆件窗口始终置顶", true, st.widget_topmost, None);
        let mi_safe_mode = CheckMenuItem::with_id("safe_mode", "安全模式（排查显卡闪烁）", true, st.safe_mode, None);
        let mi_reembed = MenuItem::with_id("reembed", "重新嵌入桌面壁纸层", true, None);
        let mi_open_log = MenuItem::with_id("open_log", "打开配置与日志目录", true, None);
        let sep_a1 = PredefinedMenuItem::separator();
        let sep_a2 = PredefinedMenuItem::separator();
        let adv_sub = Submenu::with_items(
            "高级设置",
            true,
            &[
                &mi_all_monitors,
                &mi_pause_fs,
                &mi_widget_topmost,
                &sep_a1,
                &mi_embed_auto,
                &mi_embed_bottom,
                &mi_reembed,
                &mi_safe_mode,
                &sep_a2,
                &mi_open_log,
            ],
        )
        .map_err(|e| format!("menu err: {e}"))?;

        let mi_autostart = CheckMenuItem::with_id("autostart", "开机自启", true, settings::get_autostart(), None);
        let mi_exit = MenuItem::with_id("exit", "退出程序", true, None);

        let sep1 = PredefinedMenuItem::separator();
        let sep2 = PredefinedMenuItem::separator();
        let sep3 = PredefinedMenuItem::separator();
        let sep4 = PredefinedMenuItem::separator();

        menu.append_items(&[
            &title,
            &sep1,
            &mi_open_app,
            &mi_toggle_widget,
            &mi_toggle_wallpaper,
            &sep2,
            &theme_sub,
            &perf_sub,
            &spin_sub,
            &sep3,
            &adv_sub,
            &mi_autostart,
            &sep4,
            &mi_exit,
        ])
        .map_err(|e| format!("append menu err: {e}"))?;

        let tray = TrayIconBuilder::new()
            .with_tooltip("子午流注·全息经络仪 v0.4.0 (Ctrl+Alt+Z)")
            .with_icon(icon)
            .with_menu(Box::new(menu))
            .build()
            .map_err(|e| format!("创建系统托盘失败: {e}"))?;

        Ok(Self {
            _tray: tray,
            mi_toggle_widget,
            mi_toggle_wallpaper,
            mi_world_cyber,
            mi_world_bronze,
            mi_world_quantum,
            mi_perf_high,
            mi_perf_balanced,
            mi_perf_eco,
            mi_spin_90,
            mi_spin_60,
            mi_spin_30,
            mi_spin_0,
            mi_all_monitors,
            mi_pause_fs,
            mi_embed_auto,
            mi_embed_bottom,
            mi_widget_topmost,
            mi_safe_mode,
            mi_autostart,
        })
    }

    pub fn sync(&self, st: &Settings) {
        self.mi_toggle_widget.set_checked(st.mode == "widget");
        self.mi_toggle_wallpaper.set_checked(st.wallpaper_enabled);
        self.mi_world_cyber.set_checked(st.theme == "cyber");
        self.mi_world_bronze.set_checked(st.theme == "bronze");
        self.mi_world_quantum.set_checked(st.theme == "quantum");
        self.mi_perf_high.set_checked(st.perf_mode == "high");
        self.mi_perf_balanced.set_checked(st.perf_mode == "balanced");
        self.mi_perf_eco.set_checked(st.perf_mode == "eco");
        self.mi_spin_90.set_checked(st.spin == 90);
        self.mi_spin_60.set_checked(st.spin == 60);
        self.mi_spin_30.set_checked(st.spin == 30);
        self.mi_spin_0.set_checked(st.spin == 0);
        self.mi_all_monitors.set_checked(st.all_monitors);
        self.mi_pause_fs.set_checked(st.pause_on_fullscreen);
        self.mi_embed_auto.set_checked(st.embed_mode == "auto");
        self.mi_embed_bottom.set_checked(st.embed_mode == "bottom");
        self.mi_widget_topmost.set_checked(st.widget_topmost);
        self.mi_safe_mode.set_checked(st.safe_mode);
        self.mi_autostart.set_checked(settings::get_autostart());
    }
}
