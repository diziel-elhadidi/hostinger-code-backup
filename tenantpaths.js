'use strict';
// tenantpaths.js — مسارات البيئة لكل شركة، مقروءة من ملفات الشركات بدل ما تكون مكتوبة في الكود.
//
// الحالة الحالية: `envguard.js` فيه ROOTS مكتوبة بالحرف لديزل (test · dashboard · prod).
// الملف ده بيطلّع نفس القيم من `tenants/*.json` — **ومش موصول بـenvguard لحد دلوقتي**.
// الترتيب الصح: يتأكد إن المخرَج مطابق بالحرف (test/TENANT-PATHS.test.js)، وبعدين
// يتحوّل envguard يقرا من هنا — في كوميت منفصل، بعد ما البوابة تعدّي.
//
// قواعد:
//   • مفيش أي قيمة مالية ومفيش قاعدة بيانات — ملفات JSON بس.
//   • شركة ناقصة مساراتها مابتخترعش مسار: بترجع فراغ، والحارس هو اللي يرفض.
//   • ديزل هي المرجع: أي فرق بين مخرَج الملف ده وROOTS الحالية = فشل تيست.

const T = require('./tenant');

// نفس أسماء البيئات المستخدمة في envguard
const ENVS = ['test', 'dashboard', 'prod'];

function rootsFor(id) {
  const t = T.load(id);
  if (!t) return null;
  const r = (t.paths && t.paths.env_roots) || {};
  const out = {};
  for (const e of ENVS) out[e] = r[e] || null;
  return out;
}

// ROOTS لكل الشركات: { 'diziel': {test, dashboard, prod}, ... }
function allRoots() {
  const out = {};
  for (const id of T.listTenants()) out[id] = rootsFor(id);
  return out;
}

// هل المسار ده جوه مجلد بيانات شركة معروفة؟ (بديل envOfPath بدون تغيير سلوك)
function tenantOfPath(p) {
  const s = String(p || '');
  if (!s) return null;
  for (const [id, roots] of Object.entries(allRoots())) {
    for (const v of Object.values(roots || {})) {
      if (v && (s === v || s.startsWith(v + '/'))) return id;
    }
  }
  return null;
}

module.exports = { ENVS, rootsFor, allRoots, tenantOfPath };
