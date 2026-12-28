'use strict';
// ============================================================================
// test/ops-loadunload-engine.test.js — ٢٨ ديسمبر ٢٠٢٦
// قرار محمد (282143390): بياتات تحميل · بياتات تفريغ · مصاريف تحميل · مصاريف تفريغ
//   node test/ops-loadunload-engine.test.js
// بيقيس على **المحرك الحقيقي** (compute.js + invoices.js) على قاعدة تدريب:
//   ١) النقلة القديمة (c_overnight بس) بتطلع بنفس رقمها القديم بالحرف
//   ٢) البنود الجديدة بتدخل سعر العميل لما المتحمّل «العميل»
//   ٣) البند اللي متحمّله «الشركة» مايدخلش، وبيظهر تحذير لو مفيش متحمّل
//   ٤) سطور الفاتورة: سطر لكل بند على العميل، ومفيش سطر للي على الشركة
// ============================================================================
const fs = require('node:fs');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const DIR = '/tmp/dz-opsfees-engine';
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const K = require('../compute');
const INV = require('../invoices');

const ins = (t, o) => { const k = Object.keys(o); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };

ins('parties', { code: 'CL1', name: 'عميل تجربة', type: 'عميل' });
ins('parties', { code: 'SP1', name: 'مورد تجربة', type: 'مورد' });
ins('offers', { code: 'OF1', client: 'CL1', calc: 'بالطن', unit_price: 1500, qty_plan: 30, tons: 30, date: '2026-12-28' });
const mk = (code, extra) => ins('operations', Object.assign({ code, offer: 'OF1', calc: 'بالطن', c_rate: 1500, s_rate: 1000, tons: 30, qty_plan: 30, status: 'جارية', start_date: '2026-12-28' }, extra || {}));
mk('OP-LEGACY', { c_overnight: 800 });
mk('OP-NEW', { c_overnight_load: 500, c_overnight_unload: 700, c_load_fee: 300, c_unload_fee: 450, dwell_load_bearer: 'العميل', dwell_unload_bearer: 'العميل', load_fee_bearer: 'العميل', unload_fee_bearer: 'الشركة' });
mk('OP-NOBEARER', { c_load_fee: 300 });
D.bump();

const c = K.computeAll();
const op = (code) => (c.R.operations || []).find((x) => x.code === code) || {};

const L = op('OP-LEGACY'), N = op('OP-NEW'), NB = op('OP-NOBEARER');

console.log('— ١) النقلة القديمة زي ما هي —');
eq(L.client_price, 45800, 'القديمة: ٣٠ × ١٥٠٠ + ٨٠٠ بياتات = ٤٥٬٨٠٠ (زي قبل التغيير)');
eq(L.ops_fees.client_extra, 800, 'القديمة: البياتات القديمة هي اللي داخلة');
ok(L.ops_fees.legacy === true, 'القديمة متقرأة كنقلة على الحقل القديم');
eq((L._fees_warn || []).length, 0, 'القديمة: مفيش تحذيرات');

console.log('— ٢) الجديدة: اللي على العميل بس —');
eq(N.client_price, 46500, 'الجديدة: ٤٥٬٠٠٠ + (٥٠٠ + ٧٠٠ + ٣٠٠) = ٤٦٬٥٠٠ — ومصاريف التفريغ ٤٥٠ على الشركة ما دخلتش');
eq(N.ops_fees.client_extra, 1500, 'الجديدة: الداخل ١٬٥٠٠');
eq(N.ops_fees.rows[3].amount, 450, 'مصاريف التفريغ ٤٥٠ متسجلة على النقلة');
eq(N.ops_fees.rows[3].on_client, false, 'بس مش على العميل (متحمّلها الشركة)');

console.log('— ٣) من غير متحمّل: مايدخلش + تحذير —');
eq(NB.client_price, 45000, 'من غير متحمّل: ٤٥٬٠٠٠ بس');
eq(NB.ops_fees.client_extra, 0, 'مفيش حاجة دخلت');
eq((NB._fees_warn || []).length, 1, 'تحذير واحد ظاهر على النقلة');
ok(/مصاريف تحميل/.test((NB._fees_warn || [''])[0] || ''), 'التحذير بيسمّي البند', (NB._fees_warn || [''])[0]);

console.log('— ٤) سطور الفاتورة —');
const lines = (INV.linesFor(N).lines || []).map((l) => [l.description, l.line_total]);
const has = (d) => lines.some((l) => l[0] === d);
ok(has('بياتات تحميل'), 'سطر «بياتات تحميل»');
ok(has('بياتات تفريغ'), 'سطر «بياتات تفريغ»');
ok(has('مصاريف تحميل'), 'سطر «مصاريف تحميل»');
ok(!has('مصاريف تفريغ'), 'مفيش سطر «مصاريف تفريغ» (على الشركة)');
ok(!has('بياتات'), 'مفيش سطر «بياتات» القديم على نقلة بالنظام الجديد');
const legacyLines = (INV.linesFor(L).lines || []).map((l) => [l.description, l.line_total]);
ok(legacyLines.some((l) => l[0] === 'بياتات' && l[1] === 800), 'القديمة: سطر «بياتات» ٨٠٠ زي ما كان');

console.log(pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
