#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;
use std::process::Command;
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, PhysicalPosition, WebviewWindow};
use tauri_plugin_autostart::MacosLauncher;
#[cfg(windows)]
use std::os::windows::process::CommandExt;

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

/// 用系统浏览器打开飞书原消息（只允许 http/https，避免被当成命令执行）
#[tauri::command]
fn open_link(url: String) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("只支持 http(s) 链接".into());
    }
    std::process::Command::new("cmd")
        .args(["/c", "start", "", &url])
        .spawn()
        .map_err(|error| error.to_string())?;
    Ok(())
}

#[repr(C)]
struct CursorPoint {
    x: i32,
    y: i32,
}

#[repr(C)]
struct LastInputInfo {
    cb_size: u32,
    dw_time: u32,
}

#[link(name = "kernel32")]
extern "system" {
    fn OpenProcess(access: u32, inherit: i32, pid: u32) -> isize;
    fn CloseHandle(handle: isize) -> i32;
    fn QueryFullProcessImageNameW(handle: isize, flags: u32, buffer: *mut u16, size: *mut u32) -> i32;
    fn GetTickCount() -> u32;
    fn CreateMutexW(attributes: *const u8, owner: i32, name: *const u16) -> isize;
    fn GetLastError() -> u32;
    fn GetSystemMetrics(index: i32) -> i32;
    fn SystemParametersInfoW(action: u32, param: u32, data: *mut WorkRect, ini: u32) -> i32;
}

#[repr(C)]
struct WorkRect {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

/// 主屏可用区域（扣掉任务栏）；拿不到就退回整屏
fn work_area() -> (i32, i32, i32, i32) {
    let sw = unsafe { GetSystemMetrics(0) }.max(1);
    let sh = unsafe { GetSystemMetrics(1) }.max(1);
    let mut r = WorkRect {
        left: 0,
        top: 0,
        right: sw,
        bottom: sh,
    };
    // SPI_GETWORKAREA = 0x0030
    let ok = unsafe { SystemParametersInfoW(0x0030, 0, &mut r, 0) } != 0;
    if ok && r.right > r.left && r.bottom > r.top {
        (r.left, r.top, r.right.min(sw), r.bottom.min(sh))
    } else {
        (0, 0, sw, sh)
    }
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
    fn GetForegroundWindow() -> isize;
    fn GetWindowThreadProcessId(hwnd: isize, pid: *mut u32) -> u32;
    fn GetLastInputInfo(info: *mut LastInputInfo) -> i32;
}

const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;

/// 取前台窗口的进程名（小写）。飞书在 Windows 上进程名就是 feishu.exe
fn foreground_process_name() -> String {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd == 0 {
            return String::new();
        }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        if pid == 0 {
            return String::new();
        }
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle == 0 {
            return String::new();
        }
        let mut buffer = [0u16; 1024];
        let mut size = buffer.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, 0, buffer.as_mut_ptr(), &mut size);
        CloseHandle(handle);
        if ok == 0 {
            return String::new();
        }
        let full = String::from_utf16_lossy(&buffer[..size as usize]);
        full.rsplit(['\\', '/'])
            .next()
            .unwrap_or("")
            .to_ascii_lowercase()
    }
}

/// 给前端轮询的「有没有在飞书里动手」信号：
/// feishu = 前台窗口是不是飞书；idleMs = 距最后一次键鼠操作过了多久
#[tauri::command]
fn window_activity() -> serde_json::Value {
    let idle_ms: u64;
    unsafe {
        let mut info = LastInputInfo {
            cb_size: std::mem::size_of::<LastInputInfo>() as u32,
            dw_time: 0,
        };
        if GetLastInputInfo(&mut info) != 0 {
            let now = GetTickCount();
            idle_ms = now.wrapping_sub(info.dw_time) as u64;
        } else {
            idle_ms = 0;
        }
    }
    let name = foreground_process_name();
    let feishu = name.starts_with("feishu");
    serde_json::json!({ "feishu": feishu, "idleMs": idle_ms, "process": name })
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
    let Ok(size) = window.outer_size() else { return };
    let scale = window.scale_factor().unwrap_or(1.0);
    let gap = (16.0 * scale) as i32;
    let (wl, wt, wr, wb) = work_area();
    let x = wr - size.width as i32 - gap;
    let y = wb - size.height as i32 - gap * 3;
    let _ = window.set_position(PhysicalPosition::new(x.max(wl), y.max(wt)));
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

/// 上次停在哪就还摆在哪；存档越界（换过显示器 / 改过分辨率）就钳回屏幕内
fn restore_placement(app: &AppHandle, window: &WebviewWindow) {
    let Some((ax, ay)) = load_anchor(app) else {
        park_bottom_right(window);
        return;
    };
    let Ok(size) = window.outer_size() else { return };
    let scale = window.scale_factor().unwrap_or(1.0);
    let margin = (8.0 * scale) as i32;
    // 以工作区（扣掉任务栏）为准，monitor.size() 在某些缩放下会大于可绘制区域
    let (wl, wt, wr, wb) = work_area();
    let left = wl + margin;
    let top = wt + margin;
    let right = wr;
    let bottom = wb;
    let max_x = (right - size.width as i32).max(left);
    let max_y = (bottom - size.height as i32).max(top);
    // 不再「越界就扔回右下角」，而是把窗口左上角钳进可见范围，保留用户大致的位置
    let x = (ax - size.width as i32).clamp(left, max_x);
    let y = (ay - size.height as i32).clamp(top, max_y);
    let _ = window.set_position(PhysicalPosition::new(x, y));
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

/// 别的程序也有置顶窗口，谁后置顶谁在上面；定时把桌宠重新钉回最上层，
/// 否则它会被盖住 —— 任务管理器里进程还在，桌面上却看不见
fn spawn_topmost_keeper(app: AppHandle) {
    thread::spawn(move || loop {
        thread::sleep(Duration::from_secs(15));
        let Some(window) = app.get_webview_window("main") else {
            continue;
        };
        if !matches!(window.is_visible(), Ok(true)) {
            continue;
        }
        // 走 Win32 而不是 set_always_on_top：tao 会缓存置顶状态，
        // 被外部改动后它认为「没变化」直接跳过，钉不回来
        if let Ok(hwnd) = window.hwnd() {
            unsafe {
                // HWND_TOPMOST = -1，SWP_NOMOVE|SWP_NOSIZE|SWP_NOACTIVATE = 0x13
                SetWindowPos(hwnd.0 as isize, -1, 0, 0, 0, 0, 0x13);
            }
        }
    });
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
                // 只操作自己的 HKCU 项，避免再和插件的 HKLM 项各写一条、设置里出现两个同名启动项
                if autostart_enabled() {
                    remove_autostart();
                } else {
                    register_autostart();
                }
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

/// 本机后端（Express）默认端口，和前端 API_BASE 保持一致
const APP_PORT: u16 = 3101;

/// 后端是否已经在跑：能连上就说明有服务，不再重复拉起
fn backend_alive() -> bool {
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], APP_PORT));
    std::net::TcpStream::connect_timeout(&addr, Duration::from_millis(300)).is_ok()
}

/// 找 server 目录：开发/免安装形态下 exe 在 <项目>/src-tauri/target/release/
fn find_server_dir() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?.to_path_buf();
    for rel in ["../../../server", "../../server", "../server", "server"] {
        let candidate = dir.join(rel);
        if candidate.join("index.js").exists() {
            return Some(candidate);
        }
    }
    None
}

/// 开机自启时只拉起桌宠，后端由这里带起来；已经在跑就什么都不做
fn ensure_backend() {
    if backend_alive() {
        return;
    }
    let Some(server_dir) = find_server_dir() else {
        return;
    };
    // 固定位置的 node 比 PATH 可靠（开机自启时 PATH 可能还没准备好）
    let node = ["C:\\Program Files\\nodejs\\node.exe", "C:\\Program Files (x86)\\nodejs\\node.exe"]
        .iter()
        .map(PathBuf::from)
        .find(|path| path.exists())
        .unwrap_or_else(|| PathBuf::from("node"));

    let mut command = Command::new(node);
    command.arg("index.js").current_dir(&server_dir);
    #[cfg(windows)]
    command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW：不弹黑框
    let _ = command.spawn();
}

/// 登记开机自启：直接写 HKCU 的 Run 项，每次启动都刷成当前 exe 路径（换目录也不用管）
fn register_autostart() {
    let Ok(exe) = std::env::current_exe() else {
        return;
    };
    let value = format!("\"{}\"", exe.display());
    let mut command = Command::new("reg");
    command.args([
        "add",
        r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
        "/v",
        "DesktopCalendarFeishu",
        "/t",
        "REG_SZ",
        "/d",
        &value,
        "/f",
    ]);
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);
    let _ = command.status();
}

/// 查自启项是否已经登记（只认自己的 HKCU 项）
fn autostart_enabled() -> bool {
    let mut command = Command::new("reg");
    command.args([
        "query",
        r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
        "/v",
        "DesktopCalendarFeishu",
    ]);
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);
    command.status().map(|s| s.success()).unwrap_or(false)
}

/// 取消自启：删掉自己的 HKCU 项
fn remove_autostart() {
    let mut command = Command::new("reg");
    command.args([
        "delete",
        r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run",
        "/v",
        "DesktopCalendarFeishu",
        "/f",
    ]);
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);
    let _ = command.status();
}

/// 只能有一个桌宠：再双击一次也不会多出一只叠在上面
/// 用命名互斥量判断，句柄故意不关闭——进程活着就一直持有，退出时系统自动释放
fn already_running() -> bool {
    const ERROR_ALREADY_EXISTS: u32 = 183;
    let mut name: Vec<u16> = "Local\\DesktopCalendarFeishu".encode_utf16().collect();
    name.push(0);
    unsafe {
        let _handle = CreateMutexW(std::ptr::null(), 0, name.as_ptr());
        GetLastError() == ERROR_ALREADY_EXISTS
    }
}

fn main() {
    if already_running() {
        return; // 已经有一只了，安静退出，不弹窗、不抢窗口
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
            quit_app,
            window_activity,
            open_link
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            build_tray(&handle)?;
            if let Some(window) = app.get_webview_window("main") {
                restore_placement(&handle, &window);
            }
            spawn_topmost_keeper(handle.clone());
            spawn_hit_test(handle);
            // 先把本机后端拉起来，再登记开机自启（路径就是当前 exe，重复登记无副作用）
            ensure_backend();
            register_autostart();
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
