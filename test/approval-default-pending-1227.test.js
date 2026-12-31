// ITEM: APPROVAL-DEFAULT-1227
'use strict';
// ============================================================================
// APPROVAL-DEFAULT-1227 — قرار محمد (٢٢ و٢٥ ديسمبر ٢٠٢٦): «الافتراضي بانتظار الموافقة»
//
//   node test/approval-default-pending-1227.test.js
//
// السبب: الكود كان بيعتبر أي سجل مالهوش موافقة متحددة «معتمد» ضمنيًا (x.approval || 'معتمد').
// محمد قال الافتراضي «بانتظار الموافقة». التيست ده بيثبت السلوك من غير ما يبص على البيانات:
// صف بيتعمل من غير approval لازم يطلع **غير معتمد** في محرك الحساب، والمعتمد الصريح يفضل معتمد.
// الاعتماد الضمني القديم اللي كان شغالًا على برود اتثبت في البيانات بترحيل db.js
// (settings.approval_default_1227) — والتيست بيتأكد إن الترحيل اتسجل.
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('apprdef-');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('PASS ' + l); } };

const AP = require('../approval');
const D = require('../db');
const K = require('../compute');

// ---- ١) الوحدة نفسها
ok(AP.of({}) === 'بانتظار الموافقة', 'سجل من غير موافقة = بانتظار الموافقة', AP.of({}));
ok(AP.of({ approval: '' }) === 'بانتظار الموافقة', 'موافقة نصها فاضي = بانتظار الموافقة', AP.of({ approval: '' }));
ok(AP.of({ approval: '   ' }) === 'بانتظار الموافقة', 'موافقة مسافات = بانتظار الموافقة', AP.of({ approval: '   ' }));
ok(AP.of({ approval: 'معتمد' }) === 'معتمد', 'المعتمد الصريح زي ما هو', AP.of({ approval: 'معتمد' }));
ok(AP.isApproved({}) === false, 'من غير موافقة مش معتمد');
ok(AP.isApproved({ approval: 'معتمد' }) === true, 'المعتمد الصريح معتمد');

// ---- ٢) الترحيل اتسجل (تثبيت الاعتماد الضمني القديم في البيانات)
let mig = null;
try { mig = D.db.prepare("SELECT v FROM settings WHERE k='approval_default_1227'").get(); } catch (e) { }
ok(!!mig, 'ترحيل تثبيت الاعتماد القديم اتسجل في settings', mig && mig.v);

// ---- ٣) سلوكي: عربية بتتعمل من غير موافقة
D.db.prepare("INSERT INTO trucks(code,type,head_plate,status,approval) VALUES(?,?,?,?,NULL)").run('TR-APPR-1', 'تريلا', 'أ ب ج 9911', 'متاحة');
D.bump();
let t1 = null;
try { const c = K.computeAll(); t1 = (c.R.trucks || []).find((x) => x.code === 'TR-APPR-1') || null; } catch (e) { t1 = { err: e.message }; }
ok(!!t1 && !t1.err, 'العربية ظهرت في محرك الحساب', t1 && t1.err);
ok(!!t1 && t1.approval === 'بانتظار الموافقة', 'عربية من غير موافقة = بانتظار الموافقة مش معتمد', t1 && t1.approval);
ok(!!t1 && AP.isApproved(t1) === false, 'وعليه مش معتمدة في فلتر الاعتماد');

// ---- ٤) والمعتمد الصريح يفضل معتمد (مفيش انقلاب على السجلات المعتمدة)
D.db.prepare("INSERT INTO trucks(code,type,head_plate,status,approval) VALUES(?,?,?,?,?)").run('TR-APPR-2', 'تريلا', 'أ ب ج 9922', 'متاحة', 'معتمد');
D.bump();
let t2 = null;
try { const c2 = K.computeAll(); t2 = (c2.R.trucks || []).find((x) => x.code === 'TR-APPR-2') || null; } catch (e) { t2 = { err: e.message }; }
ok(!!t2 && t2.approval === 'معتمد', 'المعتمد الصريح فضل معتمد', t2 && t2.approval);
ok(!!t2 && AP.isApproved(t2) === true, 'وفلتر الاعتماد بيقبله');

console.log('\n' + (fail ? 'FAILED ' : 'OK ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
