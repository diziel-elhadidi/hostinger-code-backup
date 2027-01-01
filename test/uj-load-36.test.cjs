'use strict';
// UJ-LOAD-36 — تقرير النقلات المقفولة بلا إثبات تسليم
const fs = require('node:fs'); const path = require('node:path');
const { classify, list } = require('../noproof');
let f = 0; const ok = (c, l, x) => { if (!c) { f++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

// ١) تصنيف نقي
ok(classify({ _fin: true, _pod: 0, _bol: 0 }).needs_attention === true, 'مقفولة ماليًا ومفيش POD ولا بوليصة → داخلة التقرير');
ok(classify({ _fin: true, _pod: 2 }).why === 'HAS_POD', 'فيها POD → مش داخلة');
ok(classify({ _fin: true, _pod: 0, _bol: 1 }).why === 'HAS_BOL', 'فيها بوليصة سارية → إثبات كافٍ');
ok(classify({ _fin: false, _pod: 0 }).why === 'NOT_CLOSED', 'لسه ما اتقفلتش → مش داخلة');
ok(classify(null).needs_attention === false, 'صف فاضي مابيكسرش');

// ٢) القايمة من الذاكرة المحسوبة
const comp = { R: { operations: [
  { code: 'OP1', status: 'تم التسليم', _fin: true, _pod: 0, _bol: 0, delivery_date: '2026-12-01', client: 'CL1', client_name: 'عميل', from_place: 'أ', to_place: 'ب', client_price: 1000, c_cur: 'EGP' },
  { code: 'OP2', status: 'تم التسليم', _fin: true, _pod: 1, _bol: 0, delivery_date: '2026-12-02' },
  { code: 'OP3', status: 'جاري التنفيذ', _fin: false, _pod: 0, _bol: 0 },
  { code: 'OP4', status: 'ملغاة', _fin: true, _pod: 0, _bol: 0 },
  { code: 'OP5', status: 'تم التسليم', _fin: true, _pod: 0, _bol: 0, delivery_date: '2026-11-01' },
] } };
const r = list(comp);
ok(r.total === 2, 'نقلتين بس داخلة (OP1 و OP5)', String(r.total));
ok(!r.rows.some(x => x.code === 'OP2' || x.code === 'OP3' || x.code === 'OP4'), 'المرفوض والملغاة واللي لسه شغالة مش في التقرير');
ok(r.rows[0].days_since >= r.rows[1].days_since, 'الأقدم الأول (أطول مدة من غير إثبات)');
ok(r.rows.every(x => 'code' in x && 'client_price' in x && 'delivery_date' in x), 'كل صف فيه بياناته الأساسية');
ok(list({ R: { operations: [] } }).total === 0, 'مفيش نقلات → تقرير فاضي مش خطأ');

// ٣) التوصيل
const SV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/require\('\.\/noproof'\)\.route\(/.test(SV), 'الراوت متوصّل في server.js');
const NP = fs.readFileSync(path.join(__dirname, '..', 'noproof.js'), 'utf8');
ok(/p\[0\] !== 'reports' \|\| p\[1\] !== 'no-proof'/.test(NP), 'الراوت تحت /api/reports/no-proof');
ok(/\['admin', 'executive', 'operations', 'accountant', 'fin_mgr', 'ops_mgr'\]/.test(NP), 'الراوت مقفول على المكتب والحسابات والإدارة');
ok(!/D\.update\(|INSERT INTO|DELETE FROM/.test(NP), 'التقرير قراءة بس — مفيش أي كتابة');
const UI = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/\['noproof', 'نقلات مقفولة بلا إثبات'/.test(UI), 'بطاقة ظاهرة في صفحة التقارير');
ok(/async function pageNoProof\(main\)/.test(UI) && /api\('reports\/no-proof'\)/.test(UI), 'الصفحة موجودة وبتنادي الراوت');

console.log('\n' + (f ? f + ' ✗' : '0 ✗ — ALL OK'));
process.exit(f ? 1 : 0);
