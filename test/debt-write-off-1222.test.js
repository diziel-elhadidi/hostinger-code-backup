'use strict';
// ============================================================================
// test/debt-write-off-1222.test.js — DEBT-WRITE-OFF (٢٢ ديسمبر ٢٠٢٦)
//   قرار محمد: «مفيش ائتمان». الصح شيل الكود اللي بيكتب في جداول الديون
//   (debt_plans · debt_installments · debt_invoices)، مش إنشاء الجداول.
//
//   المطلوب إثباته:
//     ١-٤) مسارات الكتابة الأربعة بترجع 410 برسالة واضحة — مش بتكتب في الفراغ.
//     ٥-٦) القراءة شغالة وبترجع فاضي — المسار والاسم بيفضلوا موجودين.
//
//   التشغيل: node test/debt-write-off-1222.test.js
//   قبل الفيكس: بيفشل (الكتابة بتعدي). بعده: بيعدي.
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DIR = require('./_drill').mk('debtwo-');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

const D = require('../db');
const DP = require('../debtplans');

let n = 0, bad = 0;
const ok = (c, label, extra) => { n++; if (c) { console.log('✓ ' + label); } else { bad++; console.log('✗ ' + label + (extra !== undefined ? ' :: ' + extra : '')); } };

const WHY = 'مفيش ائتمان';
const isOff = (e) => !!(e && Number(e.status) === 410 && String(e.message || '').includes(WHY));
const catchOf = (fn) => { try { const r = fn(); return { threw: false, val: r }; } catch (e) { return { threw: true, err: e }; } };

// ---- ١-٤) الكتابة: كل مسار لازم يرمي 410 برسالة القرار ----
const w1 = catchOf(() => DP.createPlan({ party: 'CL-X', amount: 1000, months: 3, start_date: '2026-12-01' }, { username: 't' }));
ok(w1.threw && isOff(w1.err), '١) createPlan بترفض ٤١٠ «مفيش ائتمان»', w1.threw ? (w1.err.status + ' ' + w1.err.message) : 'كتب!');

const w2 = catchOf(() => DP.refreshOverdue('2026-12-31'));
ok(w2.threw && isOff(w2.err), '٢) refreshOverdue بترفض ٤١٠', w2.threw ? (w2.err.status + ' ' + w2.err.message) : 'كتب!');

const w3 = catchOf(() => DP.pay('DEBT-X', 1, { amount: 100 }, { username: 't' }));
ok(w3.threw && isOff(w3.err), '٣) pay بترفض ٤١٠', w3.threw ? (w3.err.status + ' ' + w3.err.message) : 'كتب!');

const w4 = catchOf(() => DP.contract('DEBT-X', { username: 't' }));
ok(w4.threw && isOff(w4.err), '٤) contract بترفض ٤١٠', w4.threw ? (w4.err.status + ' ' + w4.err.message) : 'كتب!');

// ---- ٥-٦) القراءة: شغالة، مابتضربش، وبترجع فاضي ----
const r1 = catchOf(() => DP.view('DEBT-X'));
ok(!r1.threw && (r1.val == null || (Array.isArray(r1.val.rows) && r1.val.rows.length === 0)), '٥) view بتقرا من غير ما ترمي وبترجع فاضي', r1.threw ? r1.err.message : JSON.stringify(r1.val).slice(0, 60));

const r2 = catchOf(() => DP.overdueAll());
ok(!r2.threw && Array.isArray(r2.val) && r2.val.length === 0, '٦) overdueAll بترجع قايمة فاضية', r2.threw ? r2.err.message : JSON.stringify(r2.val).slice(0, 60));

// ---- ٧) الجداول نفسها موجودة (مفيش DROP) ----
let tbl = [];
try { tbl = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('debt_plans','debt_installments','debt_invoices')").all().map((r) => r.name); } catch (e) { tbl = []; }
ok(tbl.length === 3, '٧) الجداول التلاتة لسه موجودة (الوقف في الكود مش في المخطط)', tbl.join(','));

// ---- ٨) مفيش صف اتكتب في أي جدول منهم ----
let cnt = -1;
try { cnt = D.db.prepare('SELECT (SELECT COUNT(*) FROM debt_plans) + (SELECT COUNT(*) FROM debt_installments) + (SELECT COUNT(*) FROM debt_invoices) AS c').get().c; } catch (e) { cnt = -1; }
ok(cnt === 0, '٨) مفيش أي صف في جداول الديون', String(cnt));

console.log((bad ? 'FAIL' : 'OK') + ' debt-write-off — ' + (n - bad) + '/' + n);
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(bad ? 1 : 0);
