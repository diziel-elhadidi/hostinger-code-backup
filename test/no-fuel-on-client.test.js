'use strict';
// ============================================================================
// test/no-fuel-on-client.test.js — ٢٨ ديسمبر ٢٠٢٦
// قرار محمد (282245115): «السولار بند على المالك أو السيارة بعيد عن العميل إلا لو تم الاتفاق
// على ذلك كتابة، ومافيش ذكر للسولار إلا في العقد لأنه بيرفع أجرة النقل.»
//   node test/no-fuel-on-client.test.js
// بيثبت:
//   ١) فاتورة العميل (invoices.linesFor) مالهاش أي سطر سولار/وقود
//   ٢) العرض اللي العميل بيشوفه (pricing.publicQuote) مافيهوش سطر ولا رقم سولار
//   ٣) السولار بيفضل **تكلفة داخلية** في حاسبة الموظفين (مش اتشال بالغلط)
// ============================================================================
const fs = require('node:fs');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const FUEL = /سولار|وقود|fuel|diesel|gasoil/i;

const DIR = '/tmp/dz-nofuel-client';
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const K = require('../compute');
const INV = require('../invoices');
const PR = require('../pricing');

const ins = (t, o) => { const k = Object.keys(o); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
ins('parties', { code: 'CL1', name: 'عميل تجربة', type: 'عميل' });
ins('offers', { code: 'OF1', client: 'CL1', calc: 'بالطن', unit_price: 2012.7, qty_plan: 30, tons: 30, date: '2026-12-28' });
ins('operations', { code: 'OP1', offer: 'OF1', calc: 'بالطن', c_rate: 2012.7, s_rate: 1650, tons: 30, qty_plan: 30, status: 'جارية', start_date: '2026-12-28', ins_price: 1500, c_vat: 'نعم', approval: 'معتمد', c_overnight: 800 });
D.bump();
const o = (K.computeAll().R.operations || []).find((x) => x.code === 'OP1') || {};

console.log('— ١) فاتورة العميل —');
{
  const L = INV.linesFor(o);
  const lines = (L && L.lines) || [];
  ok(lines.length > 0, 'الفاتورة فيها سطور', lines.length);
  const bad = lines.filter((l) => FUEL.test(String(l.description || '')));
  ok(bad.length === 0, 'مفيش سطر سولار/وقود على العميل', bad.map((x) => x.description));
  ok(!FUEL.test(String(L && L.subtotal)), 'الإجمالي نفسه مش سولار', L && L.subtotal);
  const names = lines.map((l) => l.description);
  ok(names.some((d) => /نولون/.test(d)), 'سطر النولون موجود زي ما هو', names);
}

console.log('— ٢) العرض اللي العميل بيشوفه —');
{
  const cfg = PR.get();
  const q = PR.quote(cfg, { km: 300, tons: 30, choices: {} }, (m) => { throw new Error(m); });
  ok(!!q && q.price > 0, 'الحاسبة طلعت سعر', q && q.price);
  const pub = PR.publicQuote(cfg, q);
  const keys = Object.keys(pub);
  ok(keys.every((k) => !FUEL.test(k)), 'مفيش مفتاح سولار في اللي بيتعرض للعميل', keys.filter((k) => FUEL.test(k)));
  ok(pub.lines === undefined, 'مفيش سطور تفصيل للعميل أصلًا (سعر واحد)', pub.lines);
  const js = JSON.stringify(pub);
  ok(!/سولار/.test(js), 'مفيش كلمة سولار في نص العرض', js.slice(0, 120));
}

console.log('— ٣) السولار بيفضل تكلفة داخلية —');
{
  const cfg = PR.defaults();
  cfg.cost = Object.assign({}, cfg.cost || {}, { on: true });
  cfg.fuel = Object.assign({}, cfg.fuel || {}, { on: true, mode: 'measured', price: 22.5, l_per_100: { 'تريلا فرش (سطحة)': 50 } });
  const cf = PR.costFloor(cfg, { km: 300, truck: 'تريلا فرش (سطحة)', tons: 30 });
  ok(!!cf, 'التكلفة اتقاست', cf && cf.total);
  const costLines = (cf && cf.lines) || [];
  const fuelLine = costLines.filter((l) => FUEL.test(String(l.label || '')));
  ok(fuelLine.length > 0, 'حاسبة الموظفين لسه بتعرض سطر تكلفة السولار (اتشال من العميل بس)', costLines.map((l) => l.label));
  ok(fuelLine.every((l) => /سولار/.test(String(l.label || ''))), 'سطور السولار الداخلية لسه في التكلفة', fuelLine.map((l) => l.label));
  const pub = PR.publicQuote(cfg, PR.quote(cfg, { km: 300, tons: 30, choices: {} }, (m) => { throw new Error(m); }));
  ok(!/سولار/.test(JSON.stringify(pub)), 'حتى مع التكلفة مفتوحة: مفيش سولار في اللي العميل بيشوفه');
}

console.log('— ٤) السولار بند على العربية/المالك —');
{
  const src = fs.readFileSync(require('node:path').join(__dirname, '..', 'fuel.js'), 'utf8');
  ok(/operation: operation \|\| null/.test(src), 'تعبئة الوقود بتسجل المصروف مربوطًا بالنقلة (operation)');

  ins('trucks', { code: 'TR1', type: 'تريلا فرش (سطحة)' });
  ins('expenses', { code: 'EXP-F1', date: '2026-12-28', category: 'وقود', amount: 2500, truck: 'TR1', operation: 'OP1', status: 'معتمد' });
  D.bump();
  const row = D.db.prepare("SELECT category, amount, operation, truck FROM expenses WHERE code='EXP-F1'").get();
  ok(!!row, 'مصروف السولار اتسجل');
  ok(row && /وقود/.test(String(row.category || '')), 'تصنيفه «وقود»', row && row.category);
  ok(row && row.truck === 'TR1', 'على العربية مش على العميل', row && row.truck);
  ok(row && row.operation === 'OP1', 'مربوط بالنقلة', row && row.operation);
  const pdsrc = fs.readFileSync(require('node:path').join(__dirname, '..', 'partnerdesk.js'), 'utf8');
  ok(/expensesByTruck/.test(pdsrc) && /FROM expenses WHERE truck IN/.test(pdsrc), 'كشف العربية/المالك بيجمّع مصروفات العربية من جدول المصروفات');

  const L2 = INV.linesFor(o);
  ok(!((L2 && L2.lines) || []).some((l) => FUEL.test(String(l.description || ''))), 'وجود مصروف سولار على العربية ما بيضيفش سطر على فاتورة العميل');
}

console.log(fails ? ('\nFAILED ' + fails) : '\nALL OK');
process.exit(fails ? 1 : 0);
