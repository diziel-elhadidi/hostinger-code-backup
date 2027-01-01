'use strict';
// UJ-ORDER-04 — التخليص والمعبر: «مين يتحمل التخليص» على الطلب
const fs = require('node:fs'); const path = require('node:path');
let f = 0; const ok = (c, l, x) => { if (!c) { f++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const META = fs.readFileSync(path.join(__dirname, '..', 'meta.js'), 'utf8');
const UI = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const PT = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');

// ١) الحقل في الكيان
ok(/F\('customs_bearer','مين يتحمل التخليص','select',\{opts:\['العميل','ديزل','حسب الاتفاق'\]/.test(META), 'حقل customs_bearer منسدلة بثلاث قيم (العميل · ديزل · حسب الاتفاق)');
ok(/F\('country','الدولة \(النقل الدولي\)','text'\), F\('customs_port','المنفذ الجمركي \(النقل الدولي\)','text'\), F\('customs_bearer'/.test(META), 'الحقل جنب الدولة والمنفذ الجمركي في نفس الكيان (offers)');
ok(/hint:'UJ-ORDER-04: يتحمل رسوم التخليص/.test(META), 'فيه شرح لمعنى الحقل');

// ٢) الشاشة: يظهر في النقل الدولي
ok(/fld\('customs_bearer', 'مين يتحمل التخليص'/.test(UI), 'المنسدلة ظاهرة في نموذج الطلب داخل صندوق النقل الدولي');
ok(/\['حسب الاتفاق', 'العميل', 'ديزل'\]/.test(UI), 'قيم المنسدلة في الواجهة هي نفس قيم الكيان');
ok(/row\('يتحمل التخليص', req\.customs_bearer\)/.test(UI), 'الحقل بيظهر في ملخص الطلب');

// ٣) يتبعت مع الطلب ويوصل للـAPI
ok(/'country', 'customs_port', 'customs_bearer'/.test(UI), 'الواجهة بتبعت الحقل مع إنشاء الطلب');

// 2026-12-22: القايمة بقت Set مش pick([...]) — التست يقيس العضوية في القايمة مش شكل النص.
function portalSet(src, name) {
  const i = src.indexOf('const ' + name + ' = new Set([');
  if (i < 0) return null;
  const j = src.indexOf(']);', i);
  if (j < 0) return null;
  return new Set((src.slice(i, j).match(/'[^']+'/g) || []).map((s) => s.slice(1, -1)));
}
const _C = portalSet(PT, 'PORTAL_FIELDS_CREATE');
const _E = portalSet(PT, 'PORTAL_FIELDS_EDIT');
ok(!!_C && _C.has('customs_bearer') && !!_E && _E.has('customs_bearer'), 'البوابة بتقبل الحقل في الإنشاء والتعديل (عضوية في القايمتين)');

console.log('\n' + (f ? f + ' ✗' : '0 ✗ — ALL OK'));
process.exit(f ? 1 : 0);
