'use strict';
// CREDIT-ALLOWED-ADMIN-GATE — الآجل مقفول افتراضيًا ويفتح بصلاحية من الأدمن (قرار محمد ٢ يناير ٢٠٢٧)
// التلاتة اللي طلبها محمد: من غير صلاحية ⇒ مرفوض · بصلاحية وحد صفر ⇒ مرفوض · بصلاحية وحد موجب ⇒ يعدّي.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdataca');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const D = require('../db');
const CG = require('../credit-gate');
const CA = require('../creditallowed');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const ins = (code, limit) => D.db.prepare("INSERT INTO parties(code,name,type,status,credit_limit) VALUES(?,?,?,?,?)").run(code, 'عميل ' + code, 'عميل مباشر', 'نشط', limit);
ins('CL-NOALLOW', 50000);      // بلا صلاحية بس بحد كبير
ins('CL-ALLOW0', 0);           // بصلاحية وحد صفر
ins('CL-ALLOWPOS', 20000);     // بصلاحية وحد موجب

const ADMIN = { username: 'adm1', role: 'admin' };
const SALES = { username: 'sal1', role: 'sales' };

// ١) عميل من غير صلاحية ⇒ كل مسارات الآجل مرفوضة (حتى بحد ٥٠٬٠٠٠)
{ const ev = CG.evaluate('CL-NOALLOW', 5000, { payTerms: 'آجل ٣٠ يوم' });
  ok(ev && ev.ok === false && ev.code === 'CREDIT_NOT_ALLOWED', '١) بلا صلاحية ⇒ مرفوض حتى مع حد ٥٠٬٠٠٠', ev && { ok: ev.ok, code: ev.code }); }
// ١ب) الكاش لسه بيعدّي (البند على الآجل بس)
{ const ev = CG.evaluate('CL-NOALLOW', 5000, { payTerms: 'كاش' });
  ok(ev && ev.ok === true, '١ب) الكاش بيعدّي للعميل بلا صلاحية', ev && ev.ok); }
// ١ج) التقسيط كمان مرفوض (نفس تصنيف الآجل)
{ const ev = CG.evaluate('CL-NOALLOW', 5000, { payTerms: 'تقسيط ٣ أقساط' });
  ok(ev && ev.ok === false && ev.code === 'CREDIT_NOT_ALLOWED', '١ج) التقسيط مرفوض كمان', ev && { ok: ev.ok, code: ev.code }); }

// ٢) تفعيل الصلاحية — الأدمن بس
{ let err = null; try { CA.set('CL-ALLOW0', true, SALES); } catch (e) { err = e; }
  ok(!!err && err.status === 403, '٢) موظف مبيعات مايفعّلش الصلاحية ⇒ ٤٠٣', err && err.status); }
{ const r = CA.set('CL-ALLOW0', true, ADMIN, 'اتفاق آجل');
  ok(r.ok === true && r.before === false && r.after === true, '٢ب) الأدمن بيفعّلها', r);
  ok(CA.isAllowed('CL-ALLOW0') === true, '٢ج) الصلاحية اتسجلت'); }
// ٢د) التفعيل في سجل التدقيق
{ let row = null;
  // D.audit بيكتب في جدول `audit(at,user,action,entity,code,detail,ip)` — مش action_log
try { row = D.db.prepare("SELECT user, at, action FROM audit WHERE entity='parties' AND code=? AND action='credit_allowed_set' ORDER BY id DESC LIMIT 1").get('CL-ALLOW0'); } catch (e) { row = null; }
  ok(!!row, '٢د) التفعيل متسجل في سجل التدقيق بمين وامتى'); }

// ٣) بصلاحية وحد صفر ⇒ مرفوض برضه
{ const ev = CG.evaluate('CL-ALLOW0', 5000, { payTerms: 'آجل ٣٠ يوم' });
  ok(ev && ev.ok === false && ev.code !== 'CREDIT_NOT_ALLOWED', '٣) بصلاحية وحد صفر ⇒ مرفوض بالحد مش بالصلاحية', ev && { ok: ev.ok, code: ev.code }); }

// ٤) بصلاحية وحد موجب ⇒ يعدّي لحد الحد
{ CA.set('CL-ALLOWPOS', true, ADMIN, 'اتفاق آجل');
  const ev = CG.evaluate('CL-ALLOWPOS', 5000, { payTerms: 'آجل ٣٠ يوم' });
  ok(ev && ev.ok === true, '٤) بصلاحية وحد ٢٠٬٠٠٠ وطلب ٥٬٠٠٠ ⇒ يعدّي', ev && { ok: ev.ok, code: ev.code }); }
// ٤ب) فوق الحد ⇒ مرفوض (الوضع block صريح — الافتراضي من env)
{ process.env.CREDIT_GATE_MODE = 'block';
  const ev = CG.evaluate('CL-ALLOWPOS', 50000, { payTerms: 'آجل ٣٠ يوم' });
  // evaluate بيرجّع over، والقفل الفعلي في check()/createguard (blocked = over && mode==='block')
  ok(ev && ev.over === true, '٤ب) فوق الحد ⇒ over=true (القفل في check/createguard)', ev && { ok: ev.ok, over: ev.over }); }

// ٥) الإلغاء بيرجّعها مقفولة
{ CA.set('CL-ALLOWPOS', false, ADMIN, 'إلغاء');
  const ev = CG.evaluate('CL-ALLOWPOS', 5000, { payTerms: 'آجل ٣٠ يوم' });
  ok(ev && ev.code === 'CREDIT_NOT_ALLOWED', '٥) بعد الإلغاء ⇒ مرفوض بالصلاحية', ev && ev.code); }


// ٦) التقسيط: مسار الخطة نفسها (installments.js) مقفول للعميل بلا صلاحية — مش بس البيع
{ const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'installments.js'), 'utf8');
  ok(src.includes("require('./creditallowed')") && src.includes('isAllowed(customer)'), '٦) مسار خطة التقسيط (installments.js) بيفحص credit_allowed'); }
{ const CA2 = require('../creditallowed');
  ok(CA2.isAllowed('CL-NOALLOW') === false, '٦ب) العميل بلا صلاحية ⇒ isAllowed=false ⇒ التقسيط بيترفض'); }


// ٧) تصنيف شروط الدفع: التقسيط = آجل (قرار main ٢ يناير ٢٠٢٧ — تصنيف مش رقم)
{ const PT = require('../payterms');
  const codes = ['تقسيط ٣ أقساط', 'تقسيط', 'تقسيط ١٢ شهر', 'installment', 'installments'];
  for (const v of codes) ok(PT.codeOf(v) === 'credit', '٧) «' + v + '» ⇒ credit', PT.codeOf(v));
  // الضابط السالب: unknown → cash ما اتغيّرش (قرار ٣١ ديسمبر)
  ok(PT.classify('') === 'unknown' && PT.classify('كاش') === 'cash' && PT.classify('تقسيط ٣ أقساط') === 'credit', '٧ب) الفاضي مجهول · الكاش كاش · التقسيط credit'); }

console.log(fail ? ('CREDIT-ALLOWED-ADMIN-GATE: ' + fail + ' فحص فاشل') : 'CREDIT-ALLOWED-ADMIN-GATE PASS');
process.exit(fail ? 1 : 0);
