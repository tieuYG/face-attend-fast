@echo off
title Face Attend Fast PKB

echo ================================
echo  FACE ATTEND FAST PKB
echo ================================
echo Starting server with NodeJS 20.x LTS...
echo.

cd /d "%~dp0face-Attend-fast"

..\node\node.exe server.js

echo.
echo Server stopped.
pause
