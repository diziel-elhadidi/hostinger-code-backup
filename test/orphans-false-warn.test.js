'use strict';
// ============================================================================
// ORPHANS-FALSE-WARN — فحص اليتامى في الهيلث مايطلعش warn على قاعدة سليمة
//   node test/orphans-false-warn.test.js
//
// التيست بينادي health._checks.orphansCheck الحقيقية على قاعدة دريل:
//  ١) قاعدة سليمة ⇒ status ok (مش warn)
//  ٢) عرض لعميل مش موجود في parties ⇒ warn + العدد ١ (الفحص بيكشف فعلًا)
//  ٣) حساب سواق مربوط بسجل driver ⇒ مايتعدش يتيم
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-orphans');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const H = require('../health');
const check = () => H._checks.orphansCheck(D);

t('ORPHANS-FALSE-WARN: قاعدة سليمة = ok مش warn', () => {
  const r = check();
  ok(r && r.status === 'ok', 'الحالة: ' + JSON.stringify(r));
  ok(!r.err, 'الفحص رمى استثناء: ' + JSON.stringify(r));
});

t('ORPHANS-FALSE-WARN: عرض لعميل مش موجود = warn (الفحص بيكشف فعلًا)', () => {
  D.db.prepare("INSERT INTO offers (code,client,status,created_at) VALUES ('OF-ORPH1','CD-GHOST','جديد',?)").run(D.now());
  const r = check();
  ok(r.status === 'warn', 'الحالة: ' + JSON.stringify(r));
  ok(Number(r.orphan_offer_clients) === 1, 'عدد العروض اليتيمة: ' + JSON.stringify(r));
});

t('ORPHANS-FALSE-WARN: حساب سواق مربوط بسجل driver مايتعدش يتيم', () => {
  D.db.prepare("DELETE FROM offers WHERE code='OF-ORPH1'").run();
  const dcols = new Set(D.db.prepare('PRAGMA table_info(drivers)').all().map((x) => x.name));
  const row = { code: 'DRV-ORPH1', name: 'سواق تجربة', status: 'متاح' };
  const k = Object.keys(row).filter((x) => dcols.has(x));
  D.db.prepare('INSERT INTO drivers (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => row[x]));
  const h = D.hashPw('x');
  D.db.prepare("INSERT INTO users (username,name,role,party,salt,hash,active) VALUES ('orph1-drv','سواق','driver','DRV-ORPH1',?,?,1)").run(h.salt, h.hash);
  const r = check();
  ok(r.status === 'ok', 'حساب السواق اتحسب يتيم: ' + JSON.stringify(r));
});

console.log('\norphans-false-warn: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
