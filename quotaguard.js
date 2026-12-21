'use strict';
// ============================================================================
// 2026-12-21 (بعد وقفة الموقع): حارس الحصة — عند ٨٥٪ ينضّف مخلفات التيستات القديمة
//   ممنوع يمسح: أي نسخة احتياطية، أي كود منشور، أي ملف مش من مخلفات التيست.
//   بيمسح بس: restore-drill-* (دريل تيست) و gate-* (نسخ بوابة الرفعة) الأقدم من مهلة.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const TEST_ROOT = '/home/u203575446/domains/test.diziel.app';
const DEFAULT_TRIGGER = 85;   // ٪ من الحصة
const QUOTA_GB = 102;

function pctOf(usedGb, quotaGb) { return quotaGb > 0 ? (usedGb * 100) / quotaGb : 0; }

function isCleanable(name, ageMin, minAge) {
  if (!/^(restore-drill-|gate-)/.test(String(name))) return false;
  return ageMin >= minAge;
}

function sweep(root, now, minAgeDrill, minAgeGate) {
  let removed = 0;
  let entries = [];
  try { entries = fs.readdirSync(root); } catch (e) { return { removed, error: String(e && e.message || e) }; }
  for (const name of entries) {
    const p = path.join(root, name);
    let st; try { st = fs.statSync(p); } catch (e) { continue; }
    if (!st.isDirectory()) continue;
    const ageMin = (now - st.mtimeMs) / 60000;
    const minAge = name.startsWith('gate-') ? minAgeGate : minAgeDrill;
    if (!isCleanable(name, ageMin, minAge)) continue;
    try { fs.rmSync(p, { recursive: true, force: true }); removed++; } catch (e) { /* محاولة تانية في الدورة الجاية */ }
  }
  return { removed };
}

function shouldClean(usedGb, quotaGb, triggerPct) {
  return pctOf(usedGb, quotaGb) >= (triggerPct == null ? DEFAULT_TRIGGER : triggerPct);
}

function dirGb(dir) {
  let total = 0;
  const walk = (d) => {
    let list = []; try { list = fs.readdirSync(d, { withFileTypes: true }); } catch (e) { return; }
    for (const x of list) {
      const p = path.join(d, x.name);
      try { if (x.isDirectory()) walk(p); else total += fs.statSync(p).size; } catch (e) {}
    }
  };
  walk(dir);
  return total / 1073741824;
}

function tick(opts) {
  const o = opts || {};
  const root = o.root || TEST_ROOT;
  const quota = o.quotaGb || QUOTA_GB;
  const used = o.usedGb != null ? o.usedGb : dirGb(o.home || '/home/u203575446');
  const pct = pctOf(used, quota);
  if (!shouldClean(used, quota, o.triggerPct)) return { cleaned: false, pct: Math.round(pct * 10) / 10, used: Math.round(used * 10) / 10 };
  const r = sweep(root, Date.now(), o.drillAgeMin == null ? 60 : o.drillAgeMin, o.gateAgeMin == null ? 360 : o.gateAgeMin);
  return { cleaned: true, pct: Math.round(pct * 10) / 10, used: Math.round(used * 10) / 10, removed: r.removed };
}

module.exports = { tick, sweep, shouldClean, pctOf, isCleanable, TEST_ROOT, QUOTA_GB };
