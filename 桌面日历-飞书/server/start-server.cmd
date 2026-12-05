@echo off
rem 手动起本地接口服务（日常由「登录时启动」的计划任务拉起）
cd /d "%~dp0"
node index.js
