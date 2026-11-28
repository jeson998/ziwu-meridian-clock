use std::path::PathBuf;
use std::sync::Arc;

use tao::window::Window;
use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2_3;
use webview2_com::TrySuspendCompletedHandler;
use windows_core::Interface;
use wry::{Rect, WebContext, WebView, WebViewBuilder, WebViewBuilderExtWindows, WebViewExtWindows};

use crate::log;
use crate::protocol;

pub struct WebHost {
    pub webview: WebView,
    pub suspended: bool,
    pub paused: bool,
    pub ready: bool,
}

impl WebHost {
    pub fn create<F>(
        window: &Window,
        web_ctx: &mut WebContext,
        web_root: Arc<PathBuf>,
        url: &str,
        ipc_cb: F,
    ) -> Result<Self, String>
    where
        F: Fn(String) + 'static,
    {
        let dev_enabled = std::env::var("ZIWU_DEVTOOLS").ok().as_deref() == Some("1");
        let args = "--disable-features=CalculateNativeWinOcclusion \
                    --disable-background-timer-throttling \
                    --disable-backgrounding-occluded-windows \
                    --disable-renderer-backgrounding \
                    --autoplay-policy=no-user-gesture-required";

        let root_clone = Arc::clone(&web_root);
        let wv = WebViewBuilder::new_with_web_context(web_ctx)
            .with_https_scheme(true)
            .with_custom_protocol("ziwu".into(), move |_id, request| {
                protocol::serve_local_asset(&root_clone, request.uri().path())
            })
            .with_ipc_handler(move |req| {
                ipc_cb(req.body().clone());
            })
            .with_background_color((5, 9, 16, 255))
            .with_devtools(dev_enabled)
            .with_additional_browser_args(args)
            .with_url(url)
            .build(window)
            .map_err(|e| format!("创建 WebView2 失败: {e}"))?;

        Ok(Self {
            webview: wv,
            suspended: false,
            paused: false,
            ready: false,
        })
    }

    pub fn navigate(&mut self, url: &str) {
        self.ready = false;
        if let Err(e) = self.webview.load_url(url) {
            log::warn(format!("load_url 失败: {e}"));
        }
    }

    pub fn resize(&self, width: u32, height: u32) {
        let _ = self.webview.set_bounds(Rect {
            position: wry::dpi::Position::Physical(wry::dpi::PhysicalPosition::new(0, 0)),
            size: wry::dpi::Size::Physical(wry::dpi::PhysicalSize::new(width.max(1), height.max(1))),
        });
    }

    pub fn post_json(&self, json: &str) {
        let script = format!("window.__ziwuHostMessage&&window.__ziwuHostMessage({json});");
        if let Err(e) = self.webview.evaluate_script(&script) {
            log::warn(format!("post_json 失败: {e}"));
        }
    }

    /// Pauses JS rAF loop immediately and optionally suspends the underlying WebView2 renderer to 0% CPU/GPU.
    pub fn set_paused_and_suspend(&mut self, pause: bool, try_suspend: bool) {
        if pause {
            if !self.paused {
                self.paused = true;
                self.post_json(r#"{"type":"pause"}"#);
            }
            if try_suspend && !self.suspended {
                self.apply_webview2_suspend(true);
            }
        } else {
            if self.suspended {
                self.apply_webview2_suspend(false);
            }
            if self.paused {
                self.paused = false;
                self.post_json(r#"{"type":"resume"}"#);
            }
        }
    }

    fn apply_webview2_suspend(&mut self, suspend: bool) {
        let ctrl = self.webview.controller();
        let Ok(core) = (unsafe { ctrl.CoreWebView2() }) else {
            return;
        };
        let Ok(core3) = core.cast::<ICoreWebView2_3>() else {
            return;
        };
        unsafe {
            if suspend {
                let handler = TrySuspendCompletedHandler::create(Box::new(|hr, ok| {
                    if hr.is_err() || !ok {
                        log::warn(format!("WebView2 TrySuspend 返回 hr={hr:?} ok={ok}"));
                    }
                    Ok(())
                }));
                if core3.TrySuspend(&handler).is_ok() {
                    self.suspended = true;
                }
            } else if core3.Resume().is_ok() {
                self.suspended = false;
            }
        }
    }
}
