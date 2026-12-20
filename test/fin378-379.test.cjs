'use strict';
// test/fin378-379.test.cjs — ٣٧٨ سداد المورد في نفس أسبوع التحصيل · ٣٧٩ تقفيل الشهر في ٥ أيام عمل.
const path = require('node:path'); const fs = require('node:fs');
// قاعدة الاختبار: لو DATA_DIR متحدد من البيئة نستخدمه زي ما هو (وما نمسحوش)، وإلا نعمل مجلد جوّه الشجرة.
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.F378_DIR || path.join(__dirname, '..', '.testdata-378');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db'); const K = require('../compute');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;
// 2026-12-21: نفس عيب invoice48 — الفيكستشر بيحسب يوم الجهاز (UTC على runner الـCI) والتطبيق بيحسب يوم القاهرة.
// «عدّى 10 يوم» كانت بتطلع 11 على UTC. مصدر اليوم بقى من التطبيق نفسه (cairoday).
const CD = require('../cairoday');
const ymd = (d) => CD.todayISO(d);
const daysAgo = (n) => CD.addDays(CD.todayISO(), -n);
db.exec('CREATE TABLE IF NOT EXISTS alert_seen(key TEXT, user_id INTEGER)');
require('../periodlock').ensure();   // جدول period_locks
function ins(t, row) { const cols = db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name);
  const use = Object.keys(row).filter((k) => cols.includes(k));
  db.prepare('INSERT INTO ' + t + '(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k])); }
// ٣٧٨: عميل دفع من ١٠ أيام ومفيش سداد للمورد · وعميل دفع من ٢ أيام · ونقلة اتصرف فيها المورد
ins('ledger', { date: daysAgo(10), type: 'تحصيل من عميل', operation: 'OP-LATE', party: 'CL-1', net: 1000 });
ins('ledger', { date: daysAgo(2), type: 'تحصيل من عميل', operation: 'OP-FRESH', party: 'CL-1', net: 1000 });
ins('ledger', { date: daysAgo(12), type: 'تحصيل من عميل', operation: 'OP-PAID', party: 'CL-1', net: 1000 });
ins('ledger', { date: daysAgo(9), type: 'سداد لمورد', operation: 'OP-PAID', party: 'SP-1', net: 900 });
const FIN = { id: 1, username: 'acc1', role: 'accountant', name: 'acc1' };
const keys = () => K.alerts(FIN).items.map((a) => a.key);
const k1 = keys();
ok(k1.includes('paylag:OP-LATE'), 'عميل دفع من ١٠ أيام والمورد لسه مستحق → تنبيه سداد', k1.join(','));
ok(!k1.includes('paylag:OP-FRESH'), 'عدّى يومين بس → لسه في المهلة');
ok(!k1.includes('paylag:OP-PAID'), 'اتصرف للمورد → مفيش تنبيه');
const pl = K.alerts(FIN).items.find((a) => a.key === 'paylag:OP-LATE');
ok(pl && /عدّى 10 يوم/.test(pl.detail), 'نص التنبيه فيه عدد الأيام', pl && pl.detail);
// ٣٧٩: الشهر اللي فات مفتوح
const locks = db.prepare('SELECT COUNT(*) c FROM period_locks').get().c;
ok(locks === 0, 'مفيش شهر مقفول في القاعدة الفاضية');
const lockKey = k1.find((k) => k.startsWith('lock:'));
const monthEnd = new Date(); const firstThis = new Date(monthEnd.getFullYear(), monthEnd.getMonth(), 1);
const wd = (a, b) => { let n = 0; for (let t = a.getTime(); t < b.getTime(); t += 86400000) { const d = new Date(t).getUTCDay(); if (d !== 5 && d !== 6) n++; } return n; };
const expectLock = wd(firstThis, new Date(Date.now() + 864e5)) > 5;
ok(expectLock ? !!lockKey : !lockKey, expectLock ? 'عدّى ٥ أيام عمل والشهر مفتوح → تنبيه إقفال' : 'لسه في أول ٥ أيام عمل → مفيش تنبيه', 'expect=' + expectLock + ' key=' + lockKey);
const OPSU = { id: 2, username: 'op1', role: 'operations', name: 'op1' };
ok(!K.alerts(OPSU).items.some((a) => a.key.startsWith('paylag:') || a.key.startsWith('lock:')), 'دور التشغيل مش بياخد تنبيهات المالية');
console.log('\n' + pass + ' pass · ' + fail + ' fail');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
