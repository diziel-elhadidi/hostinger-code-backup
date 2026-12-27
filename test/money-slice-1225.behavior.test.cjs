'use strict';
// ============================================================================
// MONEY-SLICE-1225 (1491) — العملية بلا approval = «بانتظار الموافقة» ⇒ صفر مستحقات
//   قرار محمد ٢٥ ديسمبر: الحقل الفاضي على **العمليات** يعني معلّقة، مش معتمد.
//   الفحص سلوكي بالفلوس: نفس النقلة بحقل فاضي = صفر مستحقات، وبـ«معتمد» = مستحقات.
//   الإصلاح: 34f0a939 · الأب: 34f0a939^
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('moneyslice-');
const D = require('../db');
const C = require('../compute');
let pass = 0, fail = 0;
const CODE = 'MONEY-SLICE-1225';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const ops = () => { const a = C.computeAll(); const r = (a && a.R && a.R.operations) || []; return Array.isArray(r) ? r : []; };
try {
  D.db.prepare("INSERT INTO parties (code,name,type,status,phone) VALUES ('PT-MS1','عميل الفلوس','عميل مباشر','نشط','01000001111')").run();
  D.db.prepare("INSERT INTO offers (code,client,status,approval,date,from_place,to_place) VALUES ('OF-MS1','PT-MS1','تم الاتفاق','معتمد','2026-12-20','القاهرة','أسيوط')").run();
  // (أ) نقلة بحقل approval فاضي
  D.db.prepare("INSERT INTO operations (code,offer,status,approval,start_date,c_cur,c_rate,tons) VALUES ('OP-MS1','OF-MS1','تم التسليم','','2026-12-20','EGP',1000,10)").run();
  // (ب) نفس النقلة معتمدة
  D.db.prepare("INSERT INTO operations (code,offer,status,approval,start_date,c_cur,c_rate,tons) VALUES ('OP-MS2','OF-MS1','تم التسليم','معتمد','2026-12-20','EGP',1000,10)").run();
  const list = ops();
  const a = list.find((x) => x && x.code === 'OP-MS1') || {};
  const b = list.find((x) => x && x.code === 'OP-MS2') || {};
  ok('النقلتين رجعوا من الحساب', !!a.code && !!b.code, list.length);
  ok('النقلة بحقل فاضي: approval = «بانتظار الموافقة»', String(a.approval || '').includes('بانتظار'), a.approval);
  ok('ومستحقاتها صفر (_due = false)', a._due === false, a._due);
  ok('والمعتمدة مستحقاتها محسوبة (_due = true)', b._due === true, b._due);
  ok('وسعر العميل محسوب للاتنين بنفس القيمة', +a.client_price > 0 && a.client_price === b.client_price, { a: a.client_price, b: b.client_price });
} catch (e) { ok('السيناريو بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
