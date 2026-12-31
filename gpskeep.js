'use strict';
// ============================================================================
// gpskeep.js — مدة الاحتفاظ بنقاط التتبع: مصدر واحد، وإعداد مش ثابت
// DEF-397 (٣١ ديسمبر ٢٠٢٦). قرار محمد: نقاط التتبع تتشطب بعد ٩٠ يوم.
// ============================================================================
let __D = null; const D = new Proxy({}, { get: (t, k) => { if (!__D) __D = require('./db'); return __D[k]; } });
const DEFAULT_DAYS = 90;
const MIN_DAYS = 1, MAX_DAYS = 3650;
function clean(v) { const n = Math.trunc(Number(v)); if (!isFinite(n) || n < MIN_DAYS || n > MAX_DAYS) return null; return n; }
function days() { let raw = null; try { raw = (D.getSettings() || {}).gps_keep_days; } catch (e) { raw = null; } const n = clean(raw); return n == null ? DEFAULT_DAYS : n; }
module.exports = { days, clean, DEFAULT_DAYS, MIN_DAYS, MAX_DAYS };
