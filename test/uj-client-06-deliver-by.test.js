'use strict';
// UJ-CLIENT-06 — 2026-12-22 · إنشاء طلب نقل — آخر ميعاد تسليم في الشاشتين
// السيرفر بيرفض أي عرض جديد من غير deliver_by (meta.js reqNew)، فلازم الشاشتين يجمعوه ويوصلوه.
// التيست بيقرا المصدر نفسه: بيفشل على الكود القديم وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const meta = read('meta.js'), app = read('public/app.js'), portal = read('portal.js');

// ١) السيرفر: الحقل إلزامي على العرض الجديد (المصدر اللي بيولّد رسالة «مطلوب»)
ok(/F\('deliver_by','آخر ميعاد تسليم','date',\{reqNew:true/.test(meta), 'meta: deliver_by إلزامي على العرض الجديد (reqNew:true)');

// ٢) شاشة الإنشاء: الحقل موجود + إجباري + بيتبعت في الجسم
ok(/const dlv = h\('input'/.test(app), 'شاشة الإنشاء: حقل آخر ميعاد تسليم موجود');
ok(app.indexOf("miss.push('آخر ميعاد تسليم')") > 0, 'شاشة الإنشاء: الحقل إجباري في التحقق');
ok(app.indexOf('b.deliver_by = String(dlv.value)') > 0, 'شاشة الإنشاء: القيمة بتتبعت في جسم الطلب');

// ٣) شاشة التعديل (الشاشة التانية): الحقل في قايمة الحقول
const edf = (() => { const i = app.indexOf('const REQ_EDIT_FIELDS = ['); if (i < 0) return ''; const j = app.indexOf('];', i); return app.slice(i, j); })();
ok(edf.length > 100, 'شاشة التعديل: لقيت قايمة الحقول');
ok(/\['deliver_by'/.test(edf), 'شاشة التعديل: deliver_by في الحقول القابلة للتعديل', edf.slice(0, 80));

// ٤) السيرفر بيقبلها على مسار التعديل (PUT) — مش بيرميها بصمت
const put = (() => { const i = portal.indexOf("if (method === 'PUT' && p[1] === 'requests'"); return i < 0 ? '' : portal.slice(i, i + 6000); })();
ok(put.length > 1000, 'portal: لقيت هاندلر PUT للطلب');

// 2026-12-22: القايمة بقت Set مش pick([...]) — التست يقيس العضوية في القايمة مش شكل النص.
function portalSet(src, name) {
  const i = src.indexOf('const ' + name + ' = new Set([');
  if (i < 0) return null;
  const j = src.indexOf(']);', i);
  if (j < 0) return null;
  return new Set((src.slice(i, j).match(/'[^']+'/g) || []).map((s) => s.slice(1, -1)));
}
const _EDIT = portalSet(portal, 'PORTAL_FIELDS_EDIT');
const _ALLOW = portalSet(portal, 'PORTAL_ALLOW');
ok(!!_EDIT && _EDIT.has('deliver_by'), 'portal PUT: deliver_by داخل قايمة حقول التعديل');
ok(/\.\.\.PORTAL_FIELDS_CREATE/.test(portal) && /\.\.\.PORTAL_FIELDS_EDIT/.test(portal), 'portal: قايمة السماح بتبني من قايمتي الإنشاء والتعديل (spread)');
ok(/PORTAL_FIELDS_EDIT|PORTAL_ALLOW/.test(put), 'portal PUT: الهاندلر بيفلتر بقايمة السماح مش بقايمة مكتوبة بالإيد');
ok(put.indexOf('آخر ميعاد تسليم لازم يكون تاريخ YYYY-MM-DD') > 0, 'portal PUT: نفس تحقق الصيغة زي مسار الإنشاء');
ok(put.indexOf('آخر ميعاد تسليم في الماضي') > 0, 'portal PUT: مفيش تاريخ في الماضي');

console.log(fail ? ('FAILED ' + fail) : 'PASS');
process.exit(fail ? 1 : 0);
