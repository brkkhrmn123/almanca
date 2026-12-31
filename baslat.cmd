@echo off
chcp 65001 >nul
title Almanca Akis
cd /d "%~dp0"
py -3 sunucu.py --ag
if errorlevel 1 pause
