@echo off
rem Local COPY of the real database, for Expo Go on a phone on the same (trusted) Wi-Fi. Ctrl+C stops both.
cd /d "%~dp0central-fleet-mobile"
npm run dev:real:phone
