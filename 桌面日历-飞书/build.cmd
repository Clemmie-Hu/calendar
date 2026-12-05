@echo off
rem 编译桌面日历（Tauri）。本机没有 rustup shim，直接用工具链里的 cargo/rustc。
setlocal

set "RUST_ROOT=D:\Program Files\Rust"
set "TOOLCHAIN=%RUST_ROOT%\rustup\toolchains\stable-x86_64-pc-windows-msvc\bin"
set "CARGO_HOME=%RUST_ROOT%\cargo"
set "RUSTUP_HOME=%RUST_ROOT%\rustup"
set "PATH=%TOOLCHAIN%;%PATH%"

cd /d "%~dp0"
if "%1"=="dev" (
  call npx tauri dev
) else (
  call npx tauri build
)
endlocal
