'use strict';
// ============================================================================
// UJ-EXP-06 — النثريات وسقفها اليومي
//   node test/uj-exp-06.test.js
//
// التيست بينادي roadexp.validateNew الحقيقية على قاعدة دريل: مصروف نثريات فوق
// السقف اليومي بيترفض قبل الحفظ، واللي تحته بيعدّي، والتصنيف التاني مايتأثرش بالسقف.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-exp06');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const RX = require('../roadexp');

const CAT = 'نثريات';
D.setSetting('petty_cash_category', CAT);
D.setSetting('petty_cash_daily_cap', 300);
const day = D.now().slice(0, 10);

function addExpense(amount) {
  const cols = new Set(D.db.prepare('PRAGMA table_info(expenses)').all().map((r) => r.name));
  const row = { code: 'EXP-T' + Math.random().toString(36).slice(2, 7), date: day, category: CAT, amount: amount, requested_by: 'exp06-user', details: 'تجربة' };
  const k = Object.keys(row).filter((x) => cols.has(x));
  D.db.prepare('INSERT INTO expenses (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => row[x]));
}

t('UJ-EXP-06: مصروف نثريات تحت السقف بيعدّي', () => {
  const r = RX.validateNew({ category: CAT, amount: 100, date: day, requested_by: 'exp06-user' }, { username: 'exp06-user' });
  ok(r === true, 'الناتج: ' + JSON.stringify(r));
});

t('UJ-EXP-06: مصروف فوق السقف اليومي بيترفض قبل الحفظ', () => {
  addExpense(250);
  let threw = null;
  try { RX.validateNew({ category: CAT, amount: 100, date: day, requested_by: 'exp06-user' }, { username: 'exp06-user' }); } catch (e) { threw = e; }
  ok(!!threw, 'المصروف الزيادة عدّى من غير رفض');
  ok(/سقف النثريات/.test(String(threw.message)), 'الرسالة: ' + threw.message);
  ok(Number(threw.status) === 400, 'الحالة: ' + threw.status);
});

t('UJ-EXP-06: تصنيف تاني مايتأثرش بسقف النثريات', () => {
  const r = RX.validateNew({ category: 'وقود', amount: 5000, date: day, requested_by: 'exp06-user' }, { username: 'exp06-user' });
  ok(r === true, 'تصنيف تاني اترفض: ' + JSON.stringify(r));
});

console.log('\nuj-exp-06: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
