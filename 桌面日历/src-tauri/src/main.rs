#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, PhysicalPosition, WebviewWindow};
use tauri_plugin_autostart::MacosLauncher;

/// 可点击区域（逻辑坐标，相对窗口左上角）
#[derive(Clone, Copy)]
struct Region {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

struct HitState {
    region: Option<Region>,
    /// 是否允许空白区域点穿
    enabled: bool,
    /// 当前是否已点穿，避免每帧都调用系统 API
    ignoring: bool,
}

impl Default for HitState {
    fn default() -> Self {
        Self {
            region: None,
            enabled: false,
            ignoring: false,
        }
    }
}

#[tauri::command]
fn set_hit_region(
    state: tauri::State<'_, Mutex<HitState>>,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) {
    if let Ok(mut guard) = state.lock() {
        guard.region = Some(Region {
            x,
            y,
            width,
            height,
        });
    }
}

#[tauri::command]
fn set_click_through_enabled(state: tauri::State<'_, Mutex<HitState>>, enabled: bool) {
    if let Ok(mut guard) = state.lock() {
        guard.enabled = enabled;
        if !enabled {
            guard.ignoring = false;
        }
    }
}

/// 把窗口摆回主屏右下角
fn park_bottom_right(window: &WebviewWindow) {
    let Ok(Some(monitor)) = window.primary_monitor() else {
        return;
    };
    let Ok(size) = window.outer_size() else { return };
    let scale = window.scale_factor().unwrap_or(1.0);
    let gap = (16.0 * scale) as i32;
    let x = monitor.position().x + monitor.size().width as i32 - size.width as i32 - gap;
    let y = monitor.position().y + monitor.size().height as i32 - size.height as i32 - gap * 3;
    let _ = window.set_position(PhysicalPosition::new(x, y.max(0)));
}

/// 摆件位置的存档文件：只记「右下角那个点」，收起 / 展开都不会漂
fn anchor_file(app: &AppHandle) -> Option<std::path::PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|dir| dir.join("position.json"))
}

fn load_anchor(app: &AppHandle) -> Option<(i32, i32)> {
    let path = anchor_file(app)?;
    let text = std::fs::read_to_string(path).ok()?;
    let value: serde_json::Value = serde_json::from_str(&text).ok()?;
    Some((
        value.get("x")?.as_i64()? as i32,
        value.get("y")?.as_i64()? as i32,
    ))
}

fn save_anchor(app: &AppHandle, x: i32, y: i32) {
    let Some(path) = anchor_file(app) else { return };
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let body = serde_json::json!({ "x": x, "y": y });
    let _ = std::fs::write(path, body.to_string());
}

/// 上次停在哪就还摆在哪；第一次启动（或存档越界）走右下角
fn restore_placement(app: &AppHandle, window: &WebviewWindow) {
    let Some((ax, ay)) = load_anchor(app) else {
        park_bottom_right(window);
        return;
    };
    let Ok(size) = window.outer_size() else { return };
    let Ok(Some(monitor)) = window.primary_monitor() else {
        park_bottom_right(window);
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    let margin = (8.0 * scale) as i32;
    let left = monitor.position().x + margin;
    let top = monitor.position().y + margin;
    let right = monitor.position().x + monitor.size().width as i32;
    let bottom = monitor.position().y + monitor.size().height as i32;
    if ax < left || ay < top || ax > right || ay > bottom {
        park_bottom_right(window);
        return;
    }
    let _ = window.set_position(PhysicalPosition::new(
        ax - size.width as i32,
        (ay - size.height as i32).max(0),
    ));
}

fn toggle_visibility(window: &WebviewWindow) {
    match window.is_visible() {
        Ok(true) => {
            let _ = window.hide();
        }
        _ => {
            let _ = window.show();
            let _ = window.set_focus();
        }
    }
}

/// 光标轮询：鼠标不在宠物身上时让窗口对鼠标透明，摆件不会挡住桌面图标
fn spawn_hit_test(app: AppHandle) {
    thread::spawn(move || loop {
        thread::sleep(Duration::from_millis(90));

        let Some(window) = app.get_webview_window("main") else {
            continue;
        };
        let state = app.state::<Mutex<HitState>>();
        let (enabled, region, ignoring) = {
            match state.lock() {
                Ok(guard) => (guard.enabled, guard.region, guard.ignoring),
                Err(_) => continue,
            }
        };

        let should_ignore = enabled
            && match (
                region,
                app.cursor_position(),
                window.inner_position(),
                window.scale_factor(),
            ) {
                (Some(region), Ok(cursor), Ok(position), Ok(scale)) => {
                    let left = position.x as f64 + region.x * scale;
                    let top = position.y as f64 + region.y * scale;
                    let right = left + region.width * scale;
                    let bottom = top + region.height * scale;
                    let inside = cursor.x >= left
                        && cursor.x <= right
                        && cursor.y >= top
                        && cursor.y <= bottom;
                    !inside
                }
                _ => false,
            };

        if should_ignore != ignoring && window.set_ignore_cursor_events(should_ignore).is_ok() {
            if let Ok(mut guard) = state.lock() {
                guard.ignoring = should_ignore;
            }
        }
    });
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let toggle = MenuItem::with_id(app, "toggle", "显示 / 隐藏", true, None::<&str>)?;
    let reset = MenuItem::with_id(app, "reset", "回到右下角", true, None::<&str>)?;
    let autostart = MenuItem::with_id(app, "autostart", "开机自启", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle, &reset, &autostart, &quit])?;

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .tooltip("桌面日历")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle" => {
                if let Some(window) = app.get_webview_window("main") {
                    toggle_visibility(&window);
                }
            }
            "reset" => {
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.show();
                    park_bottom_right(&window);
                }
            }
            "autostart" => {
                use tauri_plugin_autostart::ManagerExt;
                let manager = app.autolaunch();
                let enabled = manager.is_enabled().unwrap_or(false);
                let _ = if enabled {
                    manager.disable()
                } else {
                    manager.enable()
                };
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                if let Some(window) = tray.app_handle().get_webview_window("main") {
                    toggle_visibility(&window);
                }
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app)?;
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .manage(Mutex::new(HitState::default()))
        .invoke_handler(tauri::generate_handler![
            set_hit_region,
            set_click_through_enabled
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            build_tray(&handle)?;
            if let Some(window) = app.get_webview_window("main") {
                restore_placement(&handle, &window);
            }
            spawn_hit_test(handle);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Moved(position) = event {
                if let Ok(size) = window.outer_size() {
                    save_anchor(
                        window.app_handle(),
                        position.x + size.width as i32,
                        position.y + size.height as i32,
                    );
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("桌面日历启动失败");
}
