'use strict';
// ============================================================================
// PERMS-2 / AXLE-LIMIT-UNKNOWN — صف محور بحد = ٠ معناه «مش متقرر» مش «بلا حد» (٢٢ ديسمبر ٢٠٢٦)
//   node test/axle-limit-unknown.test.js
// الواجهة بتشيل أي محور max_tons=0 من publicOptions، فالسيرفر لازم ينبّه بدل ما يعدّي بصمت.
// المرجع: تغيير السلوك في 222f090e — «تنبيه مع السعر مش رفض». ده اختيار سلوكي بأمر main، مش قرار من محمد.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const DIR = path.join(__dirname, '..', '.testdata-axu');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const settings = { lists: { truck_types: ['تريلا'] } };
stub('../db', { DATA_DIR: DIR, now: () => new Date().toISOString(), audit: () => {}, getRow: () => null, bump: () => {}, getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; }, db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({ changes: 0 }) }) } });

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); pass++; console.log('✓ ' + label); } catch (e) { fail++; console.log('✗ ' + label + ' — ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const bad = (m) => { throw new Error(String(m)); };

let PR;
try { PR = require('../pricing'); } catch (e) { console.log('✗ تحميل pricing فشل: ' + (e && e.message)); process.exit(1); }

const cfg = Object.assign(PR.defaults(), {
  fuel: { on: false }, weight_floor: { on: false }, min_price: 0, min_km: 0, spread: 0, round_to: 500,
  axles: { on: true, options: [
    { n: 2, label: '٢ محور', max_tons: 0, mult: 1, add: 0 },     // الحد مش متقرر
    { n: 3, label: '٣ محاور', max_tons: 25, mult: 1, add: 0 },   // حد معروف
    { n: 5, label: '٥ محاور', max_tons: 40, mult: 1, add: 0 },
  ] },
  policy: Object.assign({}, PR.defaults().policy, { block_over: false, over_limit_pct: 0, over_limit_egp: 0 }),
});
const q = (input) => PR.quote(cfg, Object.assign({ km: 200 }, input), bad);

t('محور بحد معروف ووزن زيادة: over_capacity موجود ومفيش limit_unknown', () => {
  const r = q({ tons: 30, axles: 3 });
  ok(!!r.over_capacity && r.over_capacity.basis === 'axles', 'over_capacity: ' + JSON.stringify(r.over_capacity));
  ok(!r.limit_unknown, 'طلع limit_unknown غلط');
});
t('محور بحد = ٠: limit_unknown مع سبب واضح', () => {
  const r = q({ tons: 30, axles: 2 });
  ok(r.limit_unknown === true, 'مفيش limit_unknown: ' + JSON.stringify({ max: r.max_tons, over: r.over_capacity }));
  ok(typeof r.limit_unknown_reason === 'string' && r.limit_unknown_reason.includes('مش متقرر'), 'السبب: ' + r.limit_unknown_reason);
  ok(!r.over_capacity, 'طلع over_capacity من حد مش متقرر');
});
t('محور مش مذكور خالص: السلوك القديم بالحرف (مفيش limit_unknown)', () => {
  const r = q({ tons: 30 });
  ok(!r.limit_unknown, 'طلع limit_unknown من غير محور');
});
t('العام (publicQuote) بينقل العلامة للعميل', () => {
  const r = q({ tons: 30, axles: 2 });
  const pub = PR.publicQuote(cfg, r);
  ok(pub.limit_unknown === true && !!pub.limit_unknown_reason, JSON.stringify(pub));
});
t('السعر نفسه مابيتغيرش بسبب العلامة (تنبيه مش منع)', () => {
  const a = q({ tons: 30, axles: 2 });
  ok(a.price > 0, 'السعر اتصفّر');
  ok(!a.over_capacity, 'العقوبة اتطبقت');
});

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
