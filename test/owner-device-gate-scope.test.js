'use strict';
// ============================================================================
// test/owner-device-gate-scope.test.js (٢٨ ديسمبر ٢٠٢٦ — قرار محمد ٧:٤٧ م عبر main)
//   «باب اعتماد الأجهزة يتقيد بالمالك بس» — ومتلمسش قرار ٢١ ديسمبر:
//   الدخول بكلمة سر أو بصمة، والجهاز الجديد بيتسجل معتمد فورًا (الباب مابيرفضش).
//   التيست بيثبت الحالتين على الدالة الحقيقية (devices.ownerGate) بقاعدة في الذاكرة:
//   (أ) المالك: بيتسجل جهازه (معتمد) ومابيتقفلش، (ب) أي حساب تاني: مفيش أي صف ولا منع.
//   node test/owner-device-gate-scope.test.js
// ============================================================================
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const mem = new DatabaseSync(':memory:');
mem.exec("CREATE TABLE sessions(token TEXT PRIMARY KEY, user_id INTEGER, expires INTEGER)");
mem.exec("CREATE TABLE registered_devices(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, did TEXT, label TEXT, ua TEXT, ip TEXT, first_seen INTEGER, last_seen INTEGER, status TEXT, approved_by TEXT, approved_at INTEGER, confirmed INTEGER, confirmed_at INTEGER, dev_code TEXT, dev_code_exp INTEGER, attempts INTEGER, is_agent INTEGER, UNIQUE(user_id, did))");
mem.exec("CREATE TABLE blocked_devices(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, did TEXT)");
mem.exec("CREATE TABLE device_locs(id INTEGER PRIMARY KEY AUTOINCREMENT, did TEXT, user_id INTEGER, lat REAL, lng REAL, at TEXT)");
const fakeDb = { db: mem, isTestEnv: () => false, audit: () => {}, now: () => new Date().toISOString(), getRow: () => null };
const dbPath = require.resolve(path.join(__dirname, '..', 'db.js'));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb };
const bxPath = require.resolve(path.join(__dirname, '..', 'backupx.js'));
require.cache[bxPath] = { id: bxPath, filename: bxPath, loaded: true, exports: { ownerNames: () => ['elhadidi'] } };
const mailPath = require.resolve(path.join(__dirname, '..', 'mail.js'));
require.cache[mailPath] = { id: mailPath, filename: mailPath, loaded: true, exports: { config: () => null, EMAIL_RE: /^[^@]+@[^@]+$/, send: async () => {} } };
const DV = require('../devices');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };
const did = (ch) => ch.repeat(32);
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0';

// (أ) المالك: الباب بيتقيد بيه — بيتسجل معتمد ومابيتقفلش
const owner = { id: 1, username: 'Elhadidi', role: 'admin' };
const r1 = DV.ownerGate(owner, did('a'), UA, '10.1.1.1');
ok(!r1 || r1.ok !== false, '١) المالك مابيتقفلش على جهاز جديد (قرار ٢١ ديسمبر)', JSON.stringify(r1));
const row1 = mem.prepare('SELECT * FROM registered_devices WHERE user_id=1 AND did=?').get(did('a'));
ok(!!row1, '١) جهاز المالك اتسجل في سجل الأجهزة', 'row');
ok(row1 && row1.status === 'approved', '١) ومسجل «معتمد» فورًا', row1 && row1.status);

// (ب) أي حساب تاني: الباب مابيشتغلش عليه — مفيش صف ومفيش منع
const other = { id: 2, username: 'someone_else', role: 'portal' };
const r2 = DV.ownerGate(other, did('b'), UA, '10.2.2.2');
ok(r2 === null, '٢) حساب مش مالك ⇒ الباب مابيردش حاجة (مسموح)', JSON.stringify(r2));
ok(!mem.prepare('SELECT 1 x FROM registered_devices WHERE user_id=2').get(), '٢) ومفيش أي صف اتسجل باسمه', 'no row');

// (ج) الحجب الصريح (blocked_devices) حاجة تانية — بيشتغل لأي حساب لأنه حجب مقصود
ok(DV.isBlocked(2, did('b')) === false, '٣) مفيش حجب قبل ما نضيفه', 'not blocked');
mem.prepare('INSERT INTO blocked_devices(user_id,did) VALUES(2,?)').run(did('b'));
ok(DV.isBlocked(2, did('b')) === true, '٣) الحجب الصريح شغال لأي حساب (ده مش باب اعتماد)', 'blocked');

// (د) الباب مقفول تمامًا بمفتاح البيئة — ومابيرفضش برضه
process.env.DIZIEL_OWNER_DEVICES = '0';
ok(DV.ownerGate(owner, did('c'), UA, '10.1.1.2') === null, '٤) مفتاح DIZIEL_OWNER_DEVICES=0 بيقفل الباب خالص', 'off');
delete process.env.DIZIEL_OWNER_DEVICES;

console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
process.exit(fails ? 1 : 0);
