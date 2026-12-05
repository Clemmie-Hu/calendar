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
    /// 正在用手拖窗口：此时绝不点穿
    dragging: bool,
}

impl Default for HitState {
    fn default() -> Self {
        Self {
            region: None,
            enabled: false,
            ignoring: false,
            dragging: false,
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
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[repr(C)]
struct CursorPoint {
    x: i32,
    y: i32,
}

#[link(name = "user32")]
extern "system" {
    fn GetCursorPos(point: *mut CursorPoint) -> i32;
    fn GetAsyncKeyState(vk: i32) -> i16;
    fn SetWindowPos(
        hwnd: isize,
        insert_after: isize,
        x: i32,
        y: i32,
        cx: i32,
        cy: i32,
        flags: u32,
    ) -> i32;
}

#[link(name = "kernel32")]
extern "system" {
    fn CreateMutexW(attributes: *const u8, owner: i32, name: *const u16) -> isize;
    fn GetLastError() -> u32;
}

/// 只能有一只桌宠：重复双击也不会多出一只叠在同一个位置
/// 句柄故意不关闭，进程活着就持有，退出时系统自动释放
fn already_running() -> bool {
    const ERROR_ALREADY_EXISTS: u32 = 183;
    let mut name: Vec<u16> = "Local\\DesktopCalendar".encode_utf16().collect();
    name.push(0);
    unsafe {
        let _handle = CreateMutexW(std::ptr::null(), 0, name.as_ptr());
        GetLastError() == ERROR_ALREADY_EXISTS
    }
}

const VK_LBUTTON: i32 = 0x01;
const SWP_NOSIZE: u32 = 0x0001;
const SWP_NOZORDER: u32 = 0x0004;
const SWP_NOACTIVATE: u32 = 0x0010;

/// 按住宠物拖窗口：由 Rust 每 8ms 读一次真实光标位置并移动窗口，
/// 不依赖 WebView 的 pointermove（窗口跟着鼠标走时页面坐标基本不变，很容易失灵）
#[tauri::command]
fn start_drag(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    begin_drag(&app, &window)
}

/// 真正的跟手拖动实现：命令和轮询线程都走这里
fn begin_drag(app: &AppHandle, window: &WebviewWindow) -> Result<(), String> {
    let hwnd = window.hwnd().map_err(|error| error.to_string())?;
    let hwnd = hwnd.0 as isize;
    let position = window.outer_position().map_err(|error| error.to_string())?;
    let mut cursor = CursorPoint { x: 0, y: 0 };
    if unsafe { GetCursorPos(&mut cursor) } == 0 {
        return Err("读不到鼠标位置".into());
    }
    let offset_x = cursor.x - position.x;
    let offset_y = cursor.y - position.y;
    let press_x = cursor.x;
    let press_y = cursor.y;

    if let Ok(mut guard) = app.state::<Mutex<HitState>>().lock() {
        if guard.dragging {
            return Ok(());
        }
        guard.dragging = true;
    }
    let _ = window.set_ignore_cursor_events(false);

    let handle = app.clone();
    thread::spawn(move || {
        // 先等光标真的动了 3px 再挪窗口，避免手抖把「单击」判成拖动
        let mut moved = false;
        loop {
            let mut point = CursorPoint { x: 0, y: 0 };
            if unsafe { GetCursorPos(&mut point) } == 0 {
                break;
            }
            if unsafe { GetAsyncKeyState(VK_LBUTTON) } >= 0 {
                break;
            }
            if !moved {
                let dx = (point.x - press_x) as i64;
                let dy = (point.y - press_y) as i64;
                if dx * dx + dy * dy < 9 {
                    thread::sleep(Duration::from_millis(8));
                    continue;
                }
                moved = true;
            }
            unsafe {
                SetWindowPos(
                    hwnd,
                    0,
                    point.x - offset_x,
                    point.y - offset_y,
                    0,
                    0,
                    SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
                );
            }
            thread::sleep(Duration::from_millis(8));
        }
        if let Ok(mut guard) = handle.state::<Mutex<HitState>>().lock() {
            guard.dragging = false;
        }
    });

    Ok(())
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

/// 光标轮询：鼠标不在宠物身上时让窗口对鼠标透明，摆件不会挡住桌面图标；
/// 顺带在宠物身上按下鼠标左键时直接发起拖动（不依赖 WebView 的 pointerdown，
/// 窗口第一次被点只是激活、页面收不到事件，靠 JS 会「拖不动」）
fn spawn_hit_test(app: AppHandle) {
    thread::spawn(move || {
        let mut last_pressed = false;
        loop {
            thread::sleep(Duration::from_millis(60));

            let Some(window) = app.get_webview_window("main") else {
                continue;
            };
            let state = app.state::<Mutex<HitState>>();
            let (enabled, region, ignoring, dragging) = {
                match state.lock() {
                    Ok(guard) => (guard.enabled, guard.region, guard.ignoring, guard.dragging),
                    Err(_) => continue,
                }
            };

            let mut inside = false;
            let mut known = false;
            if let (Some(region), Ok(cursor), Ok(position), Ok(scale)) = (
                region,
                app.cursor_position(),
                window.inner_position(),
                window.scale_factor(),
            ) {
                if region.width >= 2.0 && region.height >= 2.0 {
                    known = true;
                    let left = position.x as f64 + region.x * scale;
                    let top = position.y as f64 + region.y * scale;
                    let right = left + region.width * scale;
                    let bottom = top + region.height * scale;
                    inside = cursor.x >= left
                        && cursor.x <= right
                        && cursor.y >= top
                        && cursor.y <= bottom;
                }
            }

            let pressed = unsafe { GetAsyncKeyState(VK_LBUTTON) } < 0;
            if pressed && !last_pressed && known && inside && enabled && !dragging {
                let _ = begin_drag(&app, &window);
            }
            last_pressed = pressed;

            let should_ignore = !dragging && enabled && known && !inside;

            if should_ignore != ignoring && window.set_ignore_cursor_events(should_ignore).is_ok() {
                if let Ok(mut guard) = state.lock() {
                    guard.ignoring = should_ignore;
                }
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
    if already_running() {
        return; // 已经有一只了，安静退出
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .manage(Mutex::new(HitState::default()))
        .invoke_handler(tauri::generate_handler![
            set_hit_region,
            set_click_through_enabled,
            start_drag,
            quit_app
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
