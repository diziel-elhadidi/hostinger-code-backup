'use strict';
// حدود المعدل: الذاكرة هي الأساس، وSQLite للتخزين فقط — أي فشل في القاعدة مايقفلش الدخول
const D = require('./db');
const MEM = new Map();
let rateReady = false;
function ensureRate() {
  if (rateReady) return true;
  try { D.db.exec('CREATE TABLE IF NOT EXISTS rate_hits(bucket TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL)'); rateReady = true; }
  catch (e) { console.error('rate_hits init failed', e && e.message); }
  return rateReady;
}
function rGet(key) {
  const now = Date.now(); const m = MEM.get(key); if (m && m.reset_at >= now) return m;
  if (!ensureRate()) return null;
  try { const r = D.db.prepare('SELECT n,reset_at FROM rate_hits WHERE bucket=?').get(key); if (r && r.reset_at >= now) { MEM.set(key, r); return r; } }
  catch (e) { console.error('rate read failed', e && e.message); }
  return null;
}
function bump(key, winMs) {
  const now = Date.now(); const cur = rGet(key);
  const row = cur ? { n: cur.n + 1, reset_at: cur.reset_at } : { n: 1, reset_at: now + winMs };
  MEM.set(key, row);
  if (MEM.size > 20000) { for (const [k, v] of MEM) if (v.reset_at < now) MEM.delete(k); }
  if (!ensureRate()) return;
  try { D.db.prepare('INSERT OR REPLACE INTO rate_hits(bucket,n,reset_at) VALUES(?,?,?)').run(key, row.n, row.reset_at); }
  catch (e) { console.error('rate write failed', e && e.message); }
}
function failed(key, max) { const r = rGet(key); return !!r && r.n >= max; }
function hit(key, winMs) { bump(key, winMs); const r = rGet(key); return r ? r.n : 1; }
function clear(key) { MEM.delete(key); try { if (ensureRate()) D.db.prepare('DELETE FROM rate_hits WHERE bucket=?').run(key); } catch (e) { console.error('rate clear failed', e && e.message); } }
module.exports = { hit, bump, failed, clear };
