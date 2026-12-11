@echo off
rem Builds the Android test APK (demo by default) into central-fleet-mobile\builds\. See central-fleet-mobile\guide.md.
rem Extra options pass through, e.g.:  build-apk.cmd --api https://staging.example.com
cd /d "%~dp0central-fleet-mobile"
npm run build:apk -- %*
