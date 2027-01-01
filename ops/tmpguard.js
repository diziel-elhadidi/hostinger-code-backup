'use strict';
// ops/tmpguard.js — حارس قاعدة البيانات: /tmp مسموح، مسار برود مرفوض.
//
// القاعدة (2026-12-22، أمر main): /tmp معزول وآمن — التيست مش هيلمس قاعدة برود.
// فـDATA_DIR تحت /tmp = مسموح. الحارس اتعمل يمنع التشغيل جوه شجرة برود، مش يمنع /tmp.
// اللي بيفضل ممنوع: DATA_DIR جوه شجرة برود من كود مش برود (اختبار بيشاور على بيانات حقيقية).
// استثناء الـCI (2026-12-18) بقى مش لازم — /tmp مسموح في كل مكان — وسايبين شرط «كود برود» بس.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// شجر برود: البيانات الحقيقية + الكود الحقيقي
const PROD_TREES = [
  '/home/u203575446/ops-data',
  '/home/u203575446/domains/dashboard.diziel.app',
];

function under(p, root) {
  const a = path.resolve(p);
  const b = path.resolve(root);
  return a === b || a.startsWith(b + '/');
}

function realOrResolve(p) { try { return fs.realpathSync(p); } catch (e) { return path.resolve(p); } }

function isTmp(dir) {
  try {
    const d = realOrResolve(dir);
    const t = realOrResolve(os.tmpdir());
    return d === t || d.startsWith(t + '/') || d === '/tmp' || d.startsWith('/tmp/');
  } catch (e) { return false; }
}

function isProdPath(dir) {
  const d = realOrResolve(dir);
  return PROD_TREES.some((root) => under(d, realOrResolve(root)));
}

// بترجّع true لو الحارس لازم يرفض
function tmpRefusedByGuard(dir, codeDir, env) {
  env = env || process.env;
  const dataProd = isProdPath(dir);
  const codeProd = isProdPath(codeDir);
  // بيانات برود من كود برود = الحالة الطبيعية (برود شغال على بياناته). مش شغل الحارس.
  if (dataProd) return !codeProd;
  // /tmp مسموح — إلا لو الكود نفسه جوه شجرة برود (قاعدة ظل صامتة لبرود).
  // 2026-01-01 (أمر main): بناء قالب السكيما بيتشغّل من كود برود على بيانات /tmp — ده بناء مش تشغيل.
  // الاستثناء بمتغيّر صريح + شرط /tmp مع بعض. قاعدة الظل الصامتة لبرود باقية لأي نداء تاني.
  if (String(env.DZ_SCHEMA_TEMPLATE_BUILD || '') === '1' && isTmp(dir)) return false;
  if (isTmp(dir)) return codeProd;
  return false;
}

module.exports = { tmpRefusedByGuard, isTmp, isProdPath, under, PROD_TREES };
