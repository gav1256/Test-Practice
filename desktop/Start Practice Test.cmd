@echo off
title Practice Test
cd /d "%~dp0"
"app\node.exe" "app\start.mjs"
if errorlevel 1 pause
