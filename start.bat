@echo off
title Gurukrupa Stock, Billing & WhatsApp
cd /d "%~dp0"
echo Starting Gurukrupa (WhatsApp Baileys + Cloudflare Worker D1/R2 + Web UI)...
node scripts/start-all.mjs
pause
