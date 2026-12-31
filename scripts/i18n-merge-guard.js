'use strict';
/**
 * scripts/i18n-merge-guard.js — حارس دمج القاموس (P40 · MERGE-CATALOG-01)
 *
 * القاعدة: i18n/catalog.json و public/i18n-en.js مايتاخدوش من فرع جانبي أبدًا.
 * العلامة اللي الحارس بيمسكها: القاموس نزل من ١٨٤٥٠ لـ٥٨٦ مفتاح في كوميت واحد
 * ⇒ ١٧٧٢٧ نص واجهة ضاعوا و١١ تيست وقعوا.
 *
 * التشغيل:
 *   node scripts/i18n-merge-guard.js --base origin/release   (يفشل لو فيه مفاتيح ضاعت)
 *   node scripts/i18n-merge-guard.js --base origin/release --json
 *
 * اللي بيعتبره ضياع: مفتاح موجود في الأساس ومش موجود في نسخة العمل. الزيادة مسموحة.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('node:child_process');

const ROOT = process.env.I18N_GUARD_ROOT ? path.resolve(process.env.I18N_GUARD_ROOT) : path.join(__dirname, '..');   // الجذر قابل للتغيير عشان التيست يجرّب الحارس على ريبو مؤقت
const CAT = path.join(ROOT, 'i18n', 'catalog.json');

function keysOf(cat) {
  const e = (cat && cat.entries) || {};
  return new Set(Object.keys(e));
}

// يقارن قاموسين ويقول إيه اللي ضاع وإيه اللي زاد
function compare(oldCat, newCat) {
  const a = keysOf(oldCat), b = keysOf(newCat);
  const lost = [...a].filter((k) => !b.has(k)).sort();
  const added = [...b].filter((k) => !a.has(k)).sort();
  return { oldCount: a.size, newCount: b.size, lost, added };
}

function catAt(ref) {
  const raw = execFileSync('git', ['show', ref + ':i18n/catalog.json'], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }).toString('utf8');
  return JSON.parse(raw);
}

function run(baseRef) {
  const oldCat = catAt(baseRef);
  const newCat = JSON.parse(fs.readFileSync(CAT, 'utf8'));
  return compare(oldCat, newCat);
}

if (require.main === module) {
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--base');
  const base = i > -1 ? argv[i + 1] : 'origin/release';
  let r;
  try { r = run(base); } catch (e) { console.error('i18n-merge-guard: مش عارف يقرا القاموس من ' + base + ' — ' + e.message); process.exit(2); }
  if (argv.includes('--json')) console.log(JSON.stringify({ base, ...r }, null, 2));
  else console.log('i18n-merge-guard: الأساس ' + base + ' = ' + r.oldCount + ' مفتاح · الحالي = ' + r.newCount + ' · ضاع ' + r.lost.length + ' · زاد ' + r.added.length + (r.lost.length ? ' — أول اللي ضاع: ' + r.lost.slice(0, 5).join(', ') : ''));
  process.exit(r.lost.length ? 1 : 0);
}

module.exports = { compare, keysOf, run };
