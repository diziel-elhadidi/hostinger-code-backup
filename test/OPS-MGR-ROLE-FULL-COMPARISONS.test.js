'use strict';
// ============================================================================
// OPS-MGR-ROLE-FULL-COMPARISONS — مقارنة الدور على الدالة المطبَّعة، مش على النص الخام
// ----------------------------------------------------------------------------
// المشكلة: `roles.js` بيطبّع `ops_mgr` إلى `operations + lead` (LEAD map). أي كود بيقارن
//   `u.role === 'ops_mgr'` أو `[...].includes(u.role)` عمره ما هينجح بعد التطبيع — فالدور
//   إما يفضل مقفول، أو يتفعّل وتقع صلاحياته في نص الطريق.
// الحل: دالة واحدة في مكان واحد — `roles.roleIn(u, list)` بتقارن الدور المطبَّع **والدور الكامل**
//   (role_full). كل موقع كان بيقارن النص الخام بقى بينادي عليها.
//
// التيست ده بيثبت حاجتين:
//   أ) سلوكي: لكل دور تاني النتيجة **ما اتغيّرتش** (ضابط سالب لكل دور)، و`ops_mgr` بس هو اللي بقى يعدّي.
//   ب) بنيوي: مفيش `[... 'ops_mgr' ...].includes(<...>.role)` فاضل في الشجرة (حارس ضد الرجوع).
// node test/OPS-MGR-ROLE-FULL-COMPARISONS.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const R = require('../roles');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } };

// القوايم اللي كانت في الكود — أهمها اللي فيها ops_mgr
const LISTS = [
  ['operations', 'ops_mgr'],
  ['admin', 'executive', 'operations', 'ops_mgr'],
  ['admin', 'executive', 'ops_mgr'],
  ['operations', 'ops_mgr', 'accountant', 'sales'],
  ['admin', 'executive', 'ops_mgr', 'operations', 'fleet_mgr', 'accountant', 'reviewer'],
  ['operations'],
  ['admin', 'executive'],
];

const ROLES = ['admin', 'executive', 'operations', 'ops_mgr', 'sales', 'accountant', 'data', 'fin_mgr', 'reviewer', 'ops_mgr ', 'مدير تشغيل'];

// السلوك القديم: مقارنة النص الخام
const oldSem = (u, list) => list.includes(String(u.role || ''));

// ---------- أ) ضابط سالب لكل دور ----------
const diffs = [];
for (const role of ROLES) {
  const u = { id: 1, username: 'x', role };
  for (const list of LISTS) {
    const now = R.roleIn(u, list);
    const before = oldSem(u, list);
    if (now !== before) diffs.push({ role: role.trim(), list: list.join('|'), now, before });
  }
}
// الوحيد المسموح إنه يتغيّر: ops_mgr (ومرادفه العربي «مدير تشغيل») — لأنه هو المقصود بالإصلاح.
// المسموح بالتغيير: أي صيغة بتتطبّع لنفس الدور (ops_mgr · «مدير تشغيل») — دول نفس الشخص.
const isOpsMgr = (role) => { const n = R.normalizeRole(role); return n.full === 'ops_mgr' || (n.lead === true && n.role === 'operations'); };
const allowed = diffs.filter((d) => isOpsMgr(d.role));
const notAllowed = diffs.filter((d) => !isOpsMgr(d.role));
ok(notAllowed.length === 0, 'أ) مفيش أي دور تاني اتغيّر سلوكه (ضابط سالب لكل دور)', JSON.stringify(notAllowed));
ok(allowed.length > 0 && allowed.every((d) => d.now === true), 'أ-ب) ops_mgr بقى يعدّي في القوايم اللي فيها اسمه (كان بيفشل)', JSON.stringify(allowed.slice(0, 3)));

// ---------- أ-ج) الحالة الحقيقية: مستخدم دوره مخزّن ops_mgr ----------
const raw = { id: 2, username: 'opsmgr', role: 'ops_mgr' };
const viewed = R.view(raw);
ok(viewed.role === 'operations' && viewed.role_full === 'ops_mgr', 'أ-ج) التطبيع بيحوّل ops_mgr ⇒ operations + role_full=ops_mgr', JSON.stringify({ r: viewed.role, f: viewed.role_full }));
ok(R.roleIn(raw, ['ops_mgr']) === true && R.roleIn(viewed, ['ops_mgr']) === true, 'أ-د) roleIn بتنجح على الخام وعلى المطبَّع (المشكلة الأصلية)', { raw: R.roleIn(raw, ['ops_mgr']), viewed: R.roleIn(viewed, ['ops_mgr']) });
ok(R.roleIn({ role: 'operations' }, ['ops_mgr']) === false, 'أ-هـ) موظف تشغيل عادي **مش** مدير تشغيل (مفيش توسيع)', R.roleIn({ role: 'operations' }, ['ops_mgr']));
ok(R.roleIn({ role: 'operations' }, ['operations']) === true, 'أ-و) وموظف التشغيل العادي لسه بيعدّي في قوايمه', R.roleIn({ role: 'operations' }, ['operations']));

// ---------- ب) حارس بنيوي: مفيش مقارنة خام فاضلة ----------
const ROOT = path.join(__dirname, '..');
const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js') && f !== 'roles.js');
const bad = [];
for (const f of files) {
  const s2 = fs.readFileSync(path.join(ROOT, f), 'utf8');
  if (!s2.includes('ops_mgr')) continue;
  s2.split('\n').forEach((line, i) => {
    if (!/ops_mgr/.test(line)) return;
    if (/roleIn\(/.test(line)) return;                                  // المسار المعتمد
    // أي مقارنة خام للدور — بأي صيغة (includes · indexOf · === · !==) — مرفوضة
    if (/\.includes\(|\.indexOf\(|===\s*'ops_mgr'|!==\s*'ops_mgr'|==\s*'ops_mgr'/.test(line)) bad.push(f + ':' + (i + 1));
  });
}
ok(bad.length === 0, 'ب) مفيش أي مقارنة خام فاضلة لـops_mgr في الشجرة كلها (includes · indexOf · ===)', bad.slice(0, 8));

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
