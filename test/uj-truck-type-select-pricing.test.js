'use strict';
// test/uj-truck-type-select-pricing.test.js — 2026-12-22 · UJ-TRUCK-TYPE-SELECT
// النوع على الطلب «تريلا» لازم يتسعّر من قايمة التسعير المفصّلة («تريلا ستارة») — بس لو المطابقة وحيدة.
// لو أكتر من نوع مسعّر طابق: رفض، ممنوع نخترع سعر.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = require('./_drill').mk('.ujtts-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
const settings = { lists: { truck_types: ['تريلا ستارة', 'تريلا قلاب', 'جامبو'] } };
stub('../db', {
  DATA_DIR: DIR, now: () => new Date().toISOString(), audit: () => {}, getRow: () => null, bump: () => {},
  getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; }, db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({ changes: 0 }) }) },
});
let PR; try { PR = require('../pricing'); } catch (e) { console.log('✗ تحميل pricing فشل: ' + (e && e.message)); process.exit(1); }

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const bad = (m) => { throw new Error(String(m)); };
const cfg = (opts) => Object.assign(PR.defaults(), {
  fuel: { on: false }, weight_floor: { on: false }, min_price: 0, min_km: 0, spread: 0, round_to: 1, rough: { on: false },
  factors: [{ id: 'truck', name: 'نوع السيارة', ask: true, options: opts }, { id: 'road', name: 'حالة الطريق', ask: false, options: [{ label: 'طريق عادي', mult: 1, add: 0 }] }],
});
const total = (r) => (r && r.total != null ? r.total : (r && r.price != null ? r.price : JSON.stringify(r)));

const A = cfg([{ label: 'تريلا ستارة', mult: 1, add: 0 }, { label: 'جامبو', mult: 1, add: 9000 }]);
const byName = PR.quote(A, { tons: 20, km: 100, truck_type: 'تريلا' }, bad);
const byIndex0 = PR.quote(A, { tons: 20, km: 100, choices: { truck: 0 } }, bad);
const byIndex1 = PR.quote(A, { tons: 20, km: 100, choices: { truck: 1 } }, bad);
ok(total(byName) === total(byIndex0), '«تريلا» بيتسعّر على «تريلا ستارة» (نفس سعر الاختيار الصريح)', { name: total(byName), i0: total(byIndex0) });
ok(total(byName) !== total(byIndex1), 'والسعر مختلف عن النوع التاني (الفحص بيفرّق فعلًا)', { name: total(byName), i1: total(byIndex1) });

const byExact = PR.quote(A, { tons: 20, km: 100, truck_type: 'جامبو' }, bad);
ok(total(byExact) === total(byIndex1), 'الاسم بالظبط («جامبو») بيتسعّر زي الاختيار الصريح', total(byExact));

const B = cfg([{ label: 'تريلا ستارة', mult: 1, add: 0 }, { label: 'تريلا قلاب', mult: 1, add: 0 }, { label: 'جامبو', mult: 1, add: 0 }]);
let err = null; try { PR.quote(B, { tons: 20, km: 100, truck_type: 'تريلا' }, bad); } catch (e) { err = e; }
ok(!!err && /أكتر من نوع مسعّر/.test(String(err.message)), '«تريلا» مع نوعين مسعّرين = رفض برسالة واضحة', err && err.message);

let err2 = null; try { PR.quote(B, { tons: 20, km: 100, truck_type: 'لوبد' }, bad); } catch (e) { err2 = e; }
ok(!!err2 && /غير موجود في قائمة التسعير/.test(String(err2.message)), 'نوع مالوش أي مطابقة = رفض زي الأول', err2 && err2.message);

console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
