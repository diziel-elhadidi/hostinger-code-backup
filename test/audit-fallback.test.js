'use strict';
// ============================================================================
// فشل سجل الحركة على التزام مالي ما يضيعش (أمر main ٢٠٢٦-١٢-٢٣، عيلة AUDIT-FALLBACK)
// قبل: `save()` في custodyack.js كان بيبلع فشل AL.log و D.audit بـcatch فاضي —
// إقرار عهدة أو تفويض بيتكتب في القاعدة وسطر تدقيقه يختفي.
//   node test/audit-fallback.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const DIR = path.join('/tmp', 'dz-auditfb-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;

const mem = new DatabaseSync(':memory:');
mem.exec(`CREATE TABLE operations (code TEXT PRIMARY KEY, driver TEXT, status TEXT, has_custody TEXT,
  c_custody REAL, s_custody REAL, custody_confirms TEXT, custody_driver_ack TEXT, custody_client_ack TEXT,
  custody_delegations TEXT, load_arrived_at TEXT, dwell_json TEXT)`);
mem.exec('CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, name TEXT, role TEXT, party TEXT)');
mem.exec('CREATE TABLE drivers (code TEXT, user_id INTEGER)');
mem.exec("INSERT INTO users(id,username,name,role,party) VALUES(1,'drv1','سواق','driver','DRV-1')");
mem.exec("INSERT INTO drivers(code,user_id) VALUES('DRV-1',1)");
mem.exec("INSERT INTO operations(code,driver,status,has_custody,c_custody,load_arrived_at) VALUES('OP-AF-1','DRV-1','تم التحميل','نعم',5000,'2026-12-23T03:00:00Z')");

const dbP = require.resolve('../db');
require.cache[dbP] = { id: dbP, filename: dbP, loaded: true, exports: {
  db: { prepare: (q) => mem.prepare(q), exec: (q) => mem.exec(q) },
  now: () => '2026-12-23T05:00:00Z', audit: () => { throw new Error('audit write failed'); }, bump: () => { throw new Error('bump failed'); },
  update: () => {}, tx: (f) => f(), getSettings: () => ({}), noTest: () => '',
} };
const alP = require.resolve('../actionlog');
require.cache[alP] = { id: alP, filename: alP, loaded: true, exports: { log: () => { throw new Error('action_log write failed'); } } };
const CA = require('../custodyack');
const fbFile = require('../auditfail').file();
fs.rmSync(fbFile, { force: true });

const info = CA.ackTextInfo();
const u = { id: 1, username: 'drv1', name: 'سواق', role: 'driver', party: 'DRV-1' };
let threw = null;
try { CA.driverAck({ op: 'OP-AF-1', user: u, text_version: info.version, text_hash: info.hash, ip: '10.0.0.1' }); } catch (e) { threw = e; }
ok(!threw, 'الإقرار نفسه بيكتمل رغم فشل السجل' + (threw ? ' — ' + threw.message : ''));
const row = mem.prepare("SELECT * FROM operations WHERE code='OP-AF-1'").get();
ok(!!(row && row.custody_driver_ack), 'الإقرار مكتوب في القاعدة');
const fb = fs.existsSync(fbFile) ? fs.readFileSync(fbFile, 'utf8') : '';
ok(/action_log write failed/.test(fb), 'فشل سجل الحركة اتكتب في audit-fallback.log');
ok(/audit write failed/.test(fb), 'فشل التدقيق اتكتب في audit-fallback.log كمان');
ok(/custody_driver_ack/.test(fb), 'السطر بيقول أي إجراء اتسجل (custody_driver_ack)');
ok(!/^\s*$/m.test(fb.split('\n')[0] || ''), 'السطر JSON مقروء');
fs.rmSync(DIR, { recursive: true, force: true });
console.log('\n' + (fails ? ('✗ ' + fails + ' فشل من ' + checks) : ('✓ كل الـ' + checks + ' فحص عدّوا')));
process.exit(fails ? 1 : 0);
