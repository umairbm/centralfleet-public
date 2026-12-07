@echo off
rem One command: starts the local test server and the app. Ctrl+C stops both.
cd /d "%~dp0central-fleet-mobile"
npm run dev:local
