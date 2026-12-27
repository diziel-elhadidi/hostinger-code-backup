'use strict';
// ============================================================================
// MONEY-COLUMNS-ZERO-ON-TRIPS — فلوس النقلة بتتحسب وقت القراءة (compute.js) مش من أعمدة مخزنة
//   العمود المخزّن client_price على النقلة ممكن يكون صفر/قديم، والرقم اللي الشاشات
//   والحسابات بتقراه هو المحسوب من الريت والكمية والإضافات.
//   التيست توثيقي (مفيش كوميت غيّر السلوك — السلوك قديم على الشجرة).
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('moneycols-');
const D = require('../db');
const C = require('../compute');
let pass = 0, fail = 0;
const CODE = 'MONEY-COLUMNS-ZERO-ON-TRIPS';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); } };
try {
  D.db.prepare("INSERT OR REPLACE INTO parties (code,name,type,phone,status) VALUES ('PT-MC1','عميل الأعمدة','عميل','01000009001','نشط')").run();
  // عمود الفلوس المخزّن متعمّد إنه صفر — لو الحساب بيقرا منه، النقلة هتطلع بصفر
  D.db.prepare("INSERT INTO operations (code, status, approval, start_date, c_cur, c_rate, s_rate, tons, c_overnight) VALUES (?,?,?,?,?,?,?,?,?)")
    .run('OP-MC1', 'جاري التنفيذ', 'معتمد', '2026-12-01', 'EGP', 1000, 800, 10, 50);
  const cols = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
  const all = C.computeAll();
  const rows = (all && all.R && all.R.operations) || [];
  const r = (Array.isArray(rows) ? rows : Object.values(rows)).find((x) => x && x.code === 'OP-MC1') || {};
  ok('النقلة رجعت من الحساب', r.code === 'OP-MC1', Object.keys(all || {}).slice(0, 6));
  ok('مفيش عمود فلوس مخزّن على النقلة (client_price / supplier_price)', !cols.includes('client_price') && !cols.includes('supplier_price'), cols.filter((n) => /price/.test(n)));
  ok('سعر المورد كمان محسوب من الريت = ٨٠٠ × الكمية', +r.supplier_price === 800 * +r.qty, { sup: r.supplier_price, qty: r.qty });
  ok('الكمية اتقرت', +r.qty > 0, r.qty);
  // المحسوب = ١٠٠ × ١٠ + ٥٠ بياتات = ١٠٥٠، مش صفر العمود المخزّن
  ok('سعر العميل محسوب = ١٠٠٠ × الكمية + ٥٠ بياتات', +r.client_price === 1000 * +r.qty + 50, { client_price: r.client_price, qty: r.qty, c_rate: r.c_rate });
} catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
