@echo off
rem Local COPY of the real database (from ..\database-backup) + the app. Never the live site. Ctrl+C stops both.
cd /d "%~dp0central-fleet-mobile"
npm run dev:real
