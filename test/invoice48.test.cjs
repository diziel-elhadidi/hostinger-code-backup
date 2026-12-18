'use strict';
// test/invoice48.test.cjs — بند ٣٧٦: فاتورة لكل نقلة في ٤٨ ساعة من التسليم.
// بيشتغل على قاعدة فاضية جوّه الشجرة (.testdata-inv48)، مش على test ولا prod.
const path = require('node:path');
const fs = require('node:fs');

const DIR = process.env.INV48_DIR || path.join(__dirname, '..', '.testdata-inv48');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test',
    stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const D = require('../db');
const K = require('../compute');
require('../invoices');   // السكيما بتتبني وقت التحميل

let pass = 0, fail = 0;
const ok = (cond, label, extra) => { if (!cond) { fail++; console.log('x ' + label + (extra ? ' — ' + extra : '')); } else { pass++; console.log('ok ' + label); } };
const ymd = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const daysAgo = (n) => ymd(new Date(Date.now() - n * 864e5));

D.db.exec('CREATE TABLE IF NOT EXISTS alert_seen(key TEXT, user_id INTEGER)');

function insOp(o) {
  const cols = D.db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
  const row = Object.assign({ start_date: daysAgo(5), status: 'تم التسليم', client: 'CL-1', client_name: 'عميل اختبار' }, o);
  const use = Object.keys(row).filter((k) => cols.includes(k));
  D.db.prepare('INSERT INTO operations(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k]));
}
insOp({ code: 'OP-LATE', delivery_date: daysAgo(3) });
insOp({ code: 'OP-FRESH', delivery_date: daysAgo(1) });
insOp({ code: 'OP-INV', delivery_date: daysAgo(4) });
insOp({ code: 'OP-MOVE', delivery_date: null, status: 'في الطريق' });
D.db.prepare("INSERT INTO invoices(invoice_no,op_code,party_code,party_name,issue_date,status,is_test,created_at) VALUES('INV-1','OP-INV','CL-1','عميل اختبار',?, 'صادرة',0,?)").run(daysAgo(2), new Date().toISOString());

const FIN = { id: 1, username: 'acc1', role: 'accountant', name: 'acc1' };
const keys = () => K.alerts(FIN).items.map((a) => a.key);

const k1 = keys();
ok(k1.includes('inv48:OP-LATE'), 'نقلة اتسلمت من ٣ أيام ومفيش فاتورة → تنبيه', k1.join(','));
ok(!k1.includes('inv48:OP-FRESH'), 'نقلة اتسلمت امبارح (أقل من ٤٨ ساعة) → مفيش تنبيه');
ok(!k1.includes('inv48:OP-INV'), 'نقلة ليها فاتورة صادرة → مفيش تنبيه');
ok(!k1.includes('inv48:OP-MOVE'), 'نقلة في الطريق → مفيش تنبيه');
const a = K.alerts(FIN).items.find((x) => x.key === 'inv48:OP-LATE');
ok(a && a.kind === 'الفواتير' && a.level === 'bad' && /من 1 يوم/.test(a.title), 'نص التنبيه: من يوم واحد بعد الـ٤٨ ساعة', a && a.title);

const OPS = { id: 2, username: 'op1', role: 'operations', name: 'op1' };
ok(!K.alerts(OPS).items.map((x) => x.key).includes('inv48:OP-LATE'), 'دور التشغيل مش بياخد تنبيه الفواتير (للمالية بس)');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
