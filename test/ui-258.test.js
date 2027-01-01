'use strict';
// test/ui-258.test.js — بند UI-258: رفض طلب تغيير المالك من غير سبب مسجّل.
//
// القرار (محمد ٩:٠٢ م): عمود `decision_note` جديد nullable، و`reason` (سبب الطلب) ما يتكتبش فوقه أبدًا،
// والعمود بيتضاف من صف النشر (migration في db.js) مش ALTER مباشر على برود.
// التيست بيثبت السلوك على تعبير التحديث الحقيقي في server.js: رفض أول ⇒ reason زي ما هو ·
// رفض تاني بملاحظة جديدة ⇒ decision_note اتغيّر وreason ما اتغيّرش.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const DBJ = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
const SCH = fs.readFileSync(path.join(ROOT, 'schema.sql'), 'utf8');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

// ١) العمود موجود في صف النشر (db.js) وفي الـschema — ومفيش ALTER مباشر في الكود
ok(/\[   "supplier_change_requests",   \[    \[     "decision_note",     "TEXT"    \]/.test(DBJ), 'UI-258: decision_note في قايمة الهجرة (صف النشر)');
const schSeg = SCH.slice(SCH.indexOf('CREATE TABLE IF NOT EXISTS "supplier_change_requests"'), SCH.indexOf(';', SCH.indexOf('CREATE TABLE IF NOT EXISTS "supplier_change_requests"')));
ok(/"?(decision_note)"? TEXT/.test(schSeg), 'UI-258: العمود في schema.sql (قواعد جديدة)');
ok(!/ALTER TABLE supplier_change_requests/i.test(SRV + DBJ), 'UI-258: مفيش ALTER مباشر في الكود');

// ٢) تعبير التحديث الحقيقي: نستخرجه من server.js ونجرّبه على صف
const anchor = "D.update('supplier_change_requests', r.code, ";
const i = SRV.indexOf(anchor);
ok(i > 0, 'UI-258: تعبير التحديث موجود في server.js');
const start = i + anchor.length;
const endMark = ', u.username); });';
const end = SRV.indexOf(endMark, start);
ok(end > start, 'UI-258: نهاية التعبير معروفة');
const expr = SRV.slice(start, end);

const apply = (row, p2, dnote) => {
  const ctx = { p: [null, 'X', p2], u: { name: 'مدير', username: 'mgr' }, K: { todayISO: () => '2026-12-25' }, _dnote: dnote, Object };
  const obj = vm.runInNewContext('(' + expr + ')', ctx);
  Object.assign(row, obj);
  return row;
};

const row = { code: 'SCR-1', truck: 'TR-1', new_supplier: 'SP-9', reason: 'الوكيل ساب الشغل', status: 'قيد المراجعة' };
apply(row, 'reject', '');
ok(row.reason === 'الوكيل ساب الشغل', 'UI-258: رفض أول — reason زي ما هو', row.reason);
ok(row.status === 'مرفوض', 'UI-258: رفض أول — الحالة اتغيرت');
ok(!('decision_note' in row) || !row.decision_note, 'UI-258: رفض من غير ملاحظة ما بيكتبش عمود فاضي', String(row.decision_note));

row.status = 'قيد المراجعة';   // طلب جديد على نفس الصف
apply(row, 'reject', 'المورد الجديد مش معتمد');
ok(row.decision_note === 'المورد الجديد مش معتمد', 'UI-258: رفض تاني — decision_note فيه السبب الجديد', String(row.decision_note));
ok(row.reason === 'الوكيل ساب الشغل', 'UI-258: رفض تاني — reason ما اتغيّرش', row.reason);

// ٣) الواجهة بتسأل على السبب وبتبعتة
ok(/const t = await askText\('سبب الرفض \(بيوصل لمقدم الطلب\)'/.test(APP), 'UI-258: الواجهة بتسأل على سبب الرفض');
ok(/body: note \? \{ note \} : \{\}/.test(APP), 'UI-258: السبب بيتبعت للسيرفر');
ok(/note\.length < 3/.test(APP), 'UI-258: مفيش رفض بملاحظة فاضية من الواجهة');

console.log((fail ? 'FAIL' : 'OK') + ' ui-258 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
