'use strict';
// test/custvariance371.test.cjs — بند ٣٧١: فرق العهدة صفر بعد التسوية الأسبوعية.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.C371_DIR || path.join(__dirname, '..', '.testdata-371');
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
const ymd = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const daysAgo = (n) => ymd(new Date(Date.now() - n * 864e5));
db.exec('CREATE TABLE IF NOT EXISTS alert_seen(key TEXT, user_id INTEGER)');
function ins(t, row) { const cols = db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name);
  const use = Object.keys(row).filter((k) => cols.includes(k));
  db.prepare('INSERT INTO ' + t + '(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k])); }
// نقلة اتسوت من ٣ أيام وعليها عهدة مستنية اعتماد
ins('operations', { code: 'OP-V1', status: 'مقفلة مالياً', settled_at: daysAgo(3), start_date: daysAgo(8), client: 'CL-1', client_name: 'عميل' });
ins('custody', { code: 'CU-V1', operation: 'OP-V1', side: 'المورد فقط', amount: 2500, review: 'بانتظار الاعتماد', date: daysAgo(7) });
// نقلة اتسوت وعهدها معتمدة
ins('operations', { code: 'OP-V2', status: 'مقفلة مالياً', settled_at: daysAgo(2), start_date: daysAgo(9), client: 'CL-1', client_name: 'عميل' });
ins('custody', { code: 'CU-V2', operation: 'OP-V2', side: 'المورد فقط', amount: 2500, review: 'معتمدة', date: daysAgo(7) });
// نقلة قديمة (اتسوت من ٢٠ يوم) وعليها عهدة معلقة — خارج الأسبوع
ins('operations', { code: 'OP-V3', status: 'مقفلة مالياً', settled_at: daysAgo(20), start_date: daysAgo(30), client: 'CL-1', client_name: 'عميل' });
ins('custody', { code: 'CU-V3', operation: 'OP-V3', side: 'المورد فقط', amount: 900, review: 'بانتظار الاعتماد', date: daysAgo(25) });
const FIN = { id: 1, username: 'acc1', role: 'accountant', name: 'acc1' };
const keys = K.alerts(FIN).items.map((a) => a.key);
ok(keys.includes('custv:OP-V1'), 'نقلة اتسوت وفيها عهدة مش معتمدة → فرق عهدة', keys.filter((k) => k.startsWith('custv')).join(','));
ok(!keys.includes('custv:OP-V2'), 'عهد معتمدة → الفرق صفر');
ok(!keys.includes('custv:OP-V3'), 'تسوية أقدم من أسبوع → مش في نطاق المراجعة الأسبوعية');
const a = K.alerts(FIN).items.find((x) => x.key === 'custv:OP-V1');
ok(a && /2,500/.test(a.detail), 'نص التنبيه فيه مبلغ الفرق', a && a.detail);
const SALES = { id: 2, username: 's1', role: 'sales', name: 's1' };
ok(!K.alerts(SALES).items.some((x) => x.key.startsWith('custv:')), 'السيلز مش بياخد التنبيه');
console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
