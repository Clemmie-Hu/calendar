@echo off
chcp 65001 >nul
rem 飞书版：先起本机后端（3101），再拉起桌宠
cd /d "%~dp0server"
netstat -ano | findstr /r /c:"LISTENING.*:3101" >nul
if errorlevel 1 (
  start "calendar-feishu-api" /min cmd /c node index.js
  timeout /t 3 >nul
)
start "" "%~dp0src-tauri\target\release\desktop-calendar-feishu.exe"
