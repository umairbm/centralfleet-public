@echo off
rem Local HEAVY synthetic test data (about 10x real volume) + the app. Never the live site. Ctrl+C stops both.
cd /d "%~dp0central-fleet-mobile"
npm run dev:heavy
