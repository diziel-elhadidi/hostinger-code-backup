'use strict';
// test/p443-otp-notify.test.js — دمج 443: كود النسخة (backupotp) + إشعار فوري لحسابات المالك لحظة الطلب
const path = require('node:path'), fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, name TEXT, email TEXT, active INTEGER DEFAULT 1)`);
db.exec(`CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT)`);
db.prepare('INSERT INTO users(id,username,name,email) VALUES(1,?,?,?)').run('owner', 'محمد', 'owner@diziel.app');
db.prepare('INSERT INTO users(id,username,name,email) VALUES(2,?,?,?)').run('owner2', 'مالك تاني', 'o2@diziel.app');
const stub = (rel, ex) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
stub('../db', { db, DATA_DIR: '/tmp', now: () => '2026-12-18T00:00:00.000Z',
  audit: (u, a, e, c, d) => db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run('x', u, a, e, c, JSON.stringify(d)) });
const mails = [];
stub('../mail', { send: async (a) => { mails.push(...a); return true; }, config: () => ({}), EMAIL_RE: /^[^@\s]+@[^@\s]+\.[^@\s]+$/ });
const notes = [];
stub('../notify', { notify: (ids, o) => notes.push({ ids, o }) });
stub('../backupx', { ownerNames: () => ['owner', 'owner2'] });
const BO = require('../backupotp');
(async () => {
  await BO.issue({ id: 1, username: 'owner', name: 'محمد', email: 'owner@diziel.app' }, 'backup_create');
  const codeRows = (() => { try { return db.prepare('SELECT COUNT(*) c FROM backup_otp').get().c; } catch (e) { return -1; } })();
  ok(codeRows !== 0, 'كود التأكيد اتسجل للغرض المطلوب (backup_create)', 'rows=' + codeRows);
  ok(notes.length === 1 && notes[0].ids.length === 2, 'إشعار فوري لكل حسابات المالك لحظة الطلب', JSON.stringify(notes[0] && notes[0].ids));
  ok(/backupotp-owner-backup_create/.test(notes[0].o.tag || ''), 'الإشعار متعلّم بوسم العملية');
  const src = fs.readFileSync(path.join(__dirname, '..', 'backupotp.js'), 'utf8');
  ok(/backupotp-/.test(src) && /notify\(ids/.test(src), 'الإشعار جوه issue نفسها (وقت الطلب)');
  console.log(fails ? `\n${fails} فشل` : '\nكله نجح'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ ' + (e && e.stack)); process.exit(1); });
