@echo off
rem Phone testing with Expo Go: starts the local test server (reachable on this Wi-Fi) and Expo. Ctrl+C stops both.
cd /d "%~dp0central-fleet-mobile"
npm run dev:phone
