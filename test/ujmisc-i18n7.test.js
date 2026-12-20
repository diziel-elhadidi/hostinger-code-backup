'use strict';
// test/ujmisc-i18n7.test.js — UJ-I18N-7: نسخة إنجليزية للمستند (بوليصة · فاتورة · كشف حساب).
//   node test/ujmisc-i18n7.test.js
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const throws = (fn, re, l) => { try { fn(); ok(false, l, 'مافشلش'); } catch (e) { ok(re.test(String(e.message)), l, e.message); } };

const DIR = path.join(os.homedir(), '.dz-test-i18n7');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const DOC = require('../docsen');
const AR = /[\u0600-\u06FF]/;

D.setSetting('company_name', 'Diziel Transport');
D.setSetting('company_tax_id', '123-456-789');
D.setSetting('vat_rate', 0.14);   // ١٤٪ بنفس وحدة النظام (كسر)
D.setSetting('waybill_terms', 'البضاعة مسؤولية الشاحن');   // شروط عربي في الإعدادات (المفروض ما تظهرش في النسخة الإنجليزية)
D.setSetting('waybill_terms_en', 'The cargo remains the shipper responsibility.');
D.db.prepare('INSERT INTO parties(code,name) VALUES(?,?)').run('CL-1', 'شركة النيل للتجارة');
D.db.prepare('INSERT INTO trucks(code) VALUES(?)').run('TR-1');
D.db.prepare('INSERT INTO drivers(code,name) VALUES(?,?)').run('DR-1', 'أحمد محمود');
D.db.prepare('INSERT INTO offers(code,client,from_place,to_place,cargo,tons,price,currency) VALUES(?,?,?,?,?,?,?,?)').run('OF-1', 'CL-1', 'Cairo', 'Alexandria', 'General cargo', 25, 12000, 'EGP');
D.db.prepare('INSERT INTO operations(code,start_date,status,offer,truck,driver) VALUES(?,?,?,?,?,?)').run('OP-1', '2026-12-14', 'تم التسليم', 'OF-1', 'TR-1', 'DR-1');
D.db.prepare("INSERT INTO ledger(operation,party,type,net,currency,date) VALUES(?,?,?,?,?,?)").run('OP-1', 'CL-1', 'تحصيل من عميل', 5000, 'EGP', '2026-12-16');

// صفوف التيست بتتعلّم is_test=0 عشان فلتر التيست في الكويري ما يستبعدهاش (TEST-FILTER)
for (const _t of ['operations','offers','parties','trucks','drivers','ledger','expenses','content_items','campaigns','signups','incidents','projects']) { try { D.db.prepare('UPDATE ' + _t + ' SET is_test=0 WHERE is_test IS NULL').run(); } catch (e) { } }

// ===== ١) التواريخ والأرقام =====
ok(DOC.dmy('2026-12-14') === '14/12/2026', 'التاريخ dd/mm/yyyy (مش أمريكي)', DOC.dmy('2026-12-14'));
ok(DOC.money(12345.5, 'EGP') === 'EGP 12,345.50', 'الأرقام لاتينية بفاصلة الآلاف ورقمين عشريين', DOC.money(12345.5, 'EGP'));
ok(!AR.test(DOC.money(9876543.21, 'EGP')), 'مفيش أرقام عربي-هندي في المبالغ');

// ===== ٢) البوليصة =====
const w = DOC.build('waybill', 'OP-1');
ok(w.lang === 'en' && /dir="ltr"/.test(w.html) && /lang="en"/.test(w.html), 'المستند إنجليزي واتجاهه LTR');
ok(/WAYBILL/.test(w.html), 'عنوان المستند إنجليزي (WAYBILL)');
for (const lbl of ['Client', 'From', 'To', 'Cargo', 'Truck', 'Driver', 'Tons', 'Price']) ok(w.html.includes('<b>' + lbl + '</b>'), 'تسمية إنجليزية: ' + lbl);
ok(/14\/12\/2026/.test(w.html), 'تاريخ النقلة بصيغة dd/mm/yyyy');
ok(/EGP 12,000\.00/.test(w.html), 'السعر بأرقام لاتينية');
ok(w.html.includes('شركة النيل للتجارة') && w.html.includes('أحمد محمود'), 'أسماء الأطراف تفضل زي ما هي (بيانات مش تسميات)');
const labelsOnly = w.html.replace(/شركة النيل للتجارة|أحمد محمود|تريلا ١/g, '');
ok(!/بوليصة|تاريخ|العميل|السعر/.test(labelsOnly), 'مفيش أي تسمية عربية في نسخة المستند');

// ===== ٣) الفاتورة: ضريبة وتحصيل والمتبقي =====
const inv = DOC.build('invoice', 'OP-1');
ok(/INVOICE/.test(inv.html), 'عنوان الفاتورة إنجليزي');
ok(/VAT \(14\.00%\)/.test(inv.html), 'نسبة الضريبة من الإعدادات (١٤٪)');
ok(/EGP 13,680\.00/.test(inv.html), 'الإجمالي بعد الضريبة = ١٣٬٦٨٠');
ok(/EGP 5,000\.00/.test(inv.html), 'المحصّل ٥٬٠٠٠');
ok(/EGP 8,680\.00/.test(inv.html), 'المتبقي ٨٬٦٨٠');

// ===== ٤) كشف الحساب =====
const st = DOC.build('statement', 'CL-1', { from: '2026-12-01', to: '2026-12-31' });
ok(/STATEMENT OF ACCOUNT/.test(st.html) && /16\/12\/2026/.test(st.html), 'كشف الحساب إنجليزي بتاريخ dd/mm/yyyy');
ok(/EGP 5,000\.00/.test(st.html), 'حركة الكشف والمبلغ');
const empty = DOC.build('statement', 'CL-1', { from: '2027-01-01', to: '2027-01-31' });
ok(/None/.test(empty.html), 'فترة مفيش فيها حركة: بتكتب None مش جدول فاضي');

// ===== ٥) الأخطاء =====
throws(() => DOC.build('receipt', 'OP-1'), /نوع مستند غير معروف/, 'نوع مستند غير معروف → مرفوض');
throws(() => DOC.build('waybill', 'OP-9'), /غير موجودة/, 'نقلة مش موجودة → 404');
throws(() => DOC.build('statement', 'CL-9'), /غير موجود/, 'طرف مش موجود → 404');

// ===== ٦) المسار =====
(async () => {
  let sent = null;
  const mk = (u, p, url) => ({ p, method: 'GET', u, url: { searchParams: new URLSearchParams(url || '') }, res: {}, send: (r, c, b) => { sent = { c, b }; } });
  await DOC.route(mk({ username: 'a', role: 'admin' }, ['docs-en', 'waybill', 'OP-1']));
  ok(sent && sent.c === 200 && sent.b.kind === 'waybill' && /WAYBILL/.test(sent.b.html), 'GET /api/docs-en/waybill/OP-1');
  sent = null;
  await DOC.route(mk({ username: 'a', role: 'accountant' }, ['docs-en', 'statement', 'CL-1'], 'from=2026-12-01&to=2026-12-31'));
  ok(sent && sent.b.kind === 'statement' && /STATEMENT/.test(sent.b.html), 'GET /api/docs-en/statement/CL-1 بفلتر الفترة');
  let blocked = false;
  try { await DOC.route(mk(null, ['docs-en', 'waybill', 'OP-1'])); } catch (e) { blocked = e.status === 403; }
  ok(blocked, 'من غير تسجيل دخول → 403');
  ok(await DOC.route({ p: ['x'], method: 'GET' }) === false, 'المسار مش بتاعي بيرجّع false');

  console.log('\n' + (fail ? '✗' : '✓') + ' i18n7: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
