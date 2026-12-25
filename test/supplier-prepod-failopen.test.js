'use strict';
// test/supplier-prepod-failopen.test.js — SUPPLIER-PREPOD-FAILOPEN (2026-12-25)
//
// العيب: server.js كان بيستدعي collect.supplierPayBlock جوه try/catch بيرجّع
// `{ blocked: false, why: '' }` لو الاستدعاء رمى. يعني بوابة منع صرف مستحقات المورد
// قبل إثبات التسليم كانت **بتفتح** عند العطل بدل ما تقفل.
//
// التيست بيكسّر الفحص نفسه (collect.supplierPayBlock بيرمي) وبيتأكد إن:
//   ١) القرار بقى blocked:true (fail-closed) مع سبب مكتوب
//   ٢) فيه سطر تدقيق supplier_prepod_gate_error فيه الخطأ و fail_closed:true
//   ٣) الحالة الطبيعية (الفحص شغّال) زي ما هي — مفيش رفض زيادة
//
//   node test/supplier-prepod-failopen.test.js

const H = require('./_evharness').boot('prepodfailopen');
const D = require('../db');
const path = require('node:path');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const G = require('../prepodgate');
const op = { code: 'OP-FAILOPEN-1', status: 'منفذة' };
const u = { id: 1, username: 'tester', role: 'accountant' };

// ١) الحالة الطبيعية: الفحص شغّال ⇒ القرار من collect زي ما هو
const normal = G.check(op, u);
ok(normal && typeof normal.blocked === 'boolean', 'SUPPLIER-PREPOD-FAILOPEN: الفحص الشغّال بيرجّع قرار عادي', normal);

// ٢) الفحص بيرمي ⇒ fail-closed
const p = require.resolve(path.join(__dirname, '..', 'collect.js'));
const realCollect = require.cache[p];
require.cache[p] = { id: p, filename: p, loaded: true, exports: { supplierPayBlock: () => { throw new Error('boom: gate broken'); } } };
let broke;
try { broke = G.check(op, u); } finally { if (realCollect) require.cache[p] = realCollect; else delete require.cache[p]; }
ok(broke && broke.blocked === true, 'SUPPLIER-PREPOD-FAILOPEN: الفحص اللي بيرمي = موقوف (fail-closed) مش مفتوح', broke);
ok(typeof broke.why === 'string' && broke.why.length > 10, 'SUPPLIER-PREPOD-FAILOPEN: فيه سبب واضح للمستخدم', broke.why);
ok(broke.fail_closed === true, 'SUPPLIER-PREPOD-FAILOPEN: القرار معلَّم fail_closed', broke.fail_closed);

// ٣) سطر التدقيق
let auditRow = null;
try {
  auditRow = D.db.prepare("SELECT * FROM audit WHERE action='supplier_prepod_gate_error' ORDER BY rowid DESC LIMIT 1").get();
} catch (e) { auditRow = { err: 'query failed: ' + e.message }; }
ok(!!auditRow && String(auditRow.action) === 'supplier_prepod_gate_error', 'SUPPLIER-PREPOD-FAILOPEN: اتكتب سطر تدقيق supplier_prepod_gate_error', auditRow && auditRow.action);
const detail = auditRow && String(auditRow.detail || '');
ok(/boom: gate broken/.test(detail), 'SUPPLIER-PREPOD-FAILOPEN: التدقيق فيه نص الخطأ', detail.slice(0, 120));
ok(/fail_closed/.test(detail), 'SUPPLIER-PREPOD-FAILOPEN: التدقيق فيه fail_closed', detail.slice(0, 120));

// ٤) server.js بينادي prepodgate مش الـtry/catch القديم
const srv = require('node:fs').readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/require\('\.\/prepodgate'\)\.check\(_po, u\)/.test(srv), 'SUPPLIER-PREPOD-FAILOPEN: server.js بيستخدم prepodgate.check');
ok(!/catch \(e\) \{ return \{ blocked: false, why: '' \}; \}/.test(srv), 'SUPPLIER-PREPOD-FAILOPEN: الـfail-open القديم اتشال من server.js');

console.log('\nSUPPLIER-PREPOD-FAILOPEN: ' + pass + ' ✓ / ' + fail + ' ✗');
H.done();
process.exitCode = fail ? 1 : 0;
