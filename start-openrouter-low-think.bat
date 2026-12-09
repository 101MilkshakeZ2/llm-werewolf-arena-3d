@echo off
cd /d "%~dp0"
node mafia.mjs --openrouter --think low --web %*
pause
