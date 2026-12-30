'use strict';
// test/uj-plan-17-suggest.test.js — بند UJ-PLAN-17 «اقتراح نوع العربية والحمولة القصوى والمسار»
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.homedir(), 'dz-test-plan17-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let fails = 0;
const ok = (c, l, x) => { if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
let TP = null;
try { TP = require('../transportplans'); } catch (e) { console.log('✗ transportplans.js مش موجود: ' + e.message); process.exit(1); }
ok(typeof TP.create === 'function', 'موديول خطط النقل بيتحمّل وفيه create', typeof TP.create);
if (typeof TP.create !== 'function') { console.log('\nFAIL 1'); process.exit(1); }
const dbStub = { prepare: () => ({ all: () => [], get: () => undefined, run: () => ({}) }), exec: () => {}, insert: () => ({}), transaction: (f) => f };
const api = TP.create({
  db: dbStub, now: () => '2026-12-25T00:00:00Z', audit: () => {}, settings: () => ({}),
  insertOffer: () => ({}), pricing: () => ({ get: () => ({}), distance: () => ({ km: 0 }) }),
  truckcap: Object.assign(function () { return { capacityTon: () => 30 }; }, { capacityTon: () => 30 }), axleload: () => ({}),
});
ok(api && typeof api.suggest === 'function', 'suggest موجودة في الموديول', api && typeof api.suggest);
if (api && typeof api.suggest === 'function') {
  const s = api.suggest({ tons: 30, from_place: 'القاهرة', to_place: 'أسيوط' });
  ok(!!s && typeof s === 'object', 'الاقتراح بيرجع كائن', typeof s);
  ok(s && 'truck_type' in s && 'max_load_ton' in s && 'trucks' in s && 'route' in s, 'الاقتراح فيه نوع العربية والحمولة وعدد العربيات والمسار', s && Object.keys(s));
  ok(s && Number(s.trucks) >= 1, 'عدد العربيات واحد على الأقل', s && s.trucks);
  ok(s && Array.isArray(s.alternatives), 'فيه بدائل مرتّبة', s && Array.isArray(s.alternatives));
  const e = api.suggest({});
  ok(!!e && Number(e.trucks) >= 1, 'مدخل فاضي مايكسرش الاقتراح', e && e.trucks);
}
console.log('\n' + (fails ? 'FAIL ' + fails : 'OK plan17'));
process.exit(fails ? 1 : 0);
