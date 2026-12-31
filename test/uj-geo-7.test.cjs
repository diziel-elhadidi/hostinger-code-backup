'use strict';
// ============================================================================
// test/uj-geo-7.test.cjs — UJ-GEO-7 / UJ-SEO-5: قياس سرعة الصفحات العامة
//   اللي كان ناقص: مفيش أي قياس — «مفيش JS» مش قياس. القياس: كل صفحة كام مللي وكام كيلوبايت،
//   وميزانية من الإعدادات، والتاريخ محفوظ عشان الاتجاه يبان.
//   الإصلاح: 7b736ff (speed.js). الدليل: على 857d3418 بيفشل، على 7b736ff بيعدي.
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

const db = new DatabaseSync(':memory:');
let SET = { seo_speed_budget_ms: 300, seo_speed_budget_kb: 200 };
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db, now: () => '2026-12-25T10:00:00Z', bump: () => {}, noTest: () => '', audit: () => {}, getSettings: () => SET, setSetting: () => {} } };

let S = null, err = null;
try { S = require('../speed'); } catch (e) { err = e; }
ok(!!S && typeof S.measure === 'function', 'UJ-GEO-7: موديول القياس موجود وفيه measure', err && err.message);
ok(S && Array.isArray(S.PATHS) && S.PATHS.includes('/prices'), 'UJ-GEO-7: بيمسح الصفحات العامة (/prices من ضمنها)', S && S.PATHS);

(async () => {
  const good = async (path) => ({ status: 200, ms: 120, bytes: 51200, ok: true, note: null });
  let r = null, e1 = null;
  try { r = await S.measure({ paths: ['/', '/prices'], fetch: good }); } catch (e) { e1 = e; }
  ok(!e1, 'UJ-GEO-7: القياس بيكمل من غير سيرفر (دالة الطلب بتتاخد من برّه)', e1 && String(e1.message).slice(0, 120));
  ok(r && r.rows && r.rows.length === 2, 'UJ-GEO-7: صف لكل صفحة', r && r.rows && r.rows.length);
  ok(r && r.rows[0].kb === 50 && r.rows[0].ms === 120, 'UJ-GEO-7: الحجم بالملي والكيلوبايت محسوب', r && r.rows[0]);
  ok(r && r.all_ok === true && r.slow.length === 0, 'UJ-GEO-7: كله سليم وجوه الميزانية (٣٠٠ مللي · ٢٠٠ كيلو)', r && { all_ok: r.all_ok, slow: r.slow });
  const n = db.prepare('SELECT COUNT(*) c FROM seo_speed').get().c;
  ok(n === 2, 'UJ-GEO-7: كل جولة بتتخزن في seo_speed', n);

  // ميزانية أضيق ⇒ بتتعلّم الصفحة كـslow (مش حكم صامت)
  SET = { seo_speed_budget_ms: 100, seo_speed_budget_kb: 10 };
  delete require.cache[require.resolve('../speed')];
  const S2 = require('../speed');
  const r2 = await S2.measure({ paths: ['/'], fetch: good });
  ok(r2 && r2.slow.length === 1 && r2.slow[0] === '/', 'UJ-GEO-7: الصفحة اللي فوق الميزانية بتتعلّم slow', r2 && r2.slow);

  // صفحة واقعة ⇒ all_ok = false
  const bad = async () => ({ status: 500, ms: 900, bytes: 10, ok: false, note: 'boom' });
  const r3 = await S2.measure({ paths: ['/'], fetch: bad });
  ok(r3 && r3.all_ok === false, 'UJ-GEO-7: صفحة واقعة ⇒ الجولة مش سليمة', r3 && { all_ok: r3.all_ok, row: r3.rows[0] });

  console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
  process.exit(fail ? 1 : 0);
})();
