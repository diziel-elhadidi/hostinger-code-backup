'use strict';
// ============================================================================
// test/tax-by-party-reverted.test.cjs — TAX-BY-PARTY-REVERTED (مسار الفلوس)
//   العيب: تقرير الضريبة لكل عميل (tax.byParty + /api/tax/by-party) اتمسح في revert،
//   فالراوت بيرجع 404 واللوحة مالهاش بيانات.
//   الإصلاح: 82ca32f (استرجاع tax.js لنسخة 6b9d0cd9). الدليل: على ce9b47c1 بيفشل.
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const stub = (rel, exports) => { let p = null; try { p = require.resolve(rel); } catch (e) { return false; } require.cache[p] = { id: p, filename: p, loaded: true, exports }; return true; };
stub('../compute', { computeAll: () => ({ maps: { par: new Map(), ops: new Map(), offers: new Map() }, R: { operations: [], offers: [], ledger: [] } }), BASE: 'جنيه' });
stub('../db', { db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} }, audit: () => {}, now: () => '2026-12-25T00:00:00Z', getSettings: () => ({}), setSetting: () => {}, noTest: () => '' });

let T = null, loadErr = null;
try { T = require('../tax'); } catch (e) { loadErr = e; }
ok(!!T, 'TAX-BY-PARTY-REVERTED: موديول الضريبة بيتحمّل', loadErr && loadErr.message);
ok(T && typeof T.byParty === 'function', 'TAX-BY-PARTY-REVERTED: tax.byParty موجود (تقرير الضريبة لكل عميل)', T && typeof T.byParty);

let r = null, err = null;
try { r = T && T.byParty({ month: '2026-11' }); } catch (e) { err = e; }
ok(!err, 'TAX-BY-PARTY-REVERTED: byParty بيرجع نتيجة من غير ما يقع', err && String(err.message).slice(0, 140));
ok(r && Array.isArray(r.rows), 'TAX-BY-PARTY-REVERTED: الرد فيه صفوف لكل عميل', r && Object.keys(r).slice(0, 6));
ok(r && r.totals && typeof r.totals.vat === 'number', 'TAX-BY-PARTY-REVERTED: الرد فيه إجمالي ضريبة', r && r.totals);
ok(r && r.period === '2026-11', 'TAX-BY-PARTY-REVERTED: فلتر الشهر متطبّق', r && r.period);

const SRC = fs.readFileSync(path.join(__dirname, '..', 'tax.js'), 'utf8');
ok(/by-party/.test(SRC), 'TAX-BY-PARTY-REVERTED: راوت by-party موجود في tax.js', false);
ok(/byParty/.test(SRC) && /byParty/.test(SRC.split('module.exports')[1] || ''), 'TAX-BY-PARTY-REVERTED: byParty مصدَّر في module.exports', false);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
