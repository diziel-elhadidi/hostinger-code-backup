'use strict';

try { process.umask(0o077); } catch (e) {}  // P347_UMASK 2026-12-18
// ============================================================================
// test/p347-no-server-password.test.js — بند ٣٤٧: كلمة سر النسخة الليلية ممنوع تفضل على السيرفر
//   (كانت متخزنة مشفرة بمفتاح سيرفر في مجلد keys جنب البيانات = سرقة السيرفر كافية لفكها)
//   node test/p347-no-server-password.test.js
// ============================================================================
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const DIR = fs.mkdtempSync(path.join(os.homedir(), '.p347-'));
process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} }); // P347_CLEANUP
fs.mkdirSync(path.join(DIR, 'backups'), { recursive: true });
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE backup_auto (id INTEGER PRIMARY KEY CHECK (id=1), enabled INTEGER NOT NULL DEFAULT 0, pw_enc TEXT, set_by TEXT, set_at TEXT, last_day TEXT, last_at TEXT, last_ok INTEGER, last_note TEXT, last_success_at TEXT, verify_ok INTEGER, verify_at TEXT, verify_note TEXT)`);
db.exec(`CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT)`);
// الصف الواقعي اللي فيه كلمة سر قديمة مخزنة (المشكلة نفسها)
db.prepare("INSERT INTO backup_auto(id,enabled,pw_enc,set_by) VALUES(1,1,'SEALED-OLD-PASSWORD','owner')").run();

const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', {
  DATA_DIR: DIR, db, now: () => '2026-12-18T00:00:00.000Z', isTestEnv: () => true,
  getSettings: () => ({}), setSetting: () => {}, bump: () => {}, noTest: () => '',
  audit: (u, a, e, c, d) => db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run('x', u, a, e, c, JSON.stringify(d)),
});
stub('../backupx', { DIR: path.join(DIR, 'backups'), files: () => [], counts: () => ({}), fingerprint: () => 'fp', findDup: () => null, ownerNames: () => ['owner'] });
stub('../zipaes', { encryptZip: () => Buffer.from('x'), decryptZip: () => Buffer.from('y') });
stub('../bkcrypto', { encryptKey: () => Buffer.from('z'), decrypt: () => Buffer.from('w'), MAGIC: Buffer.from('DZBK1'), MAGIC2: Buffer.from('DZBK2'), peekKey2: () => null });
stub('../keyvault', { resolveRead: (dir, name, legacy) => ({ path: path.join(DIR, legacy), legacy: true }) });

let NI;
try { NI = require('../nightly'); } catch (e) { console.log('✗ تحميل nightly فشل: ' + (e && e.message)); process.exit(1); }

// ---------- ١) أول تحميل للكود: المسح ----------
const r1 = db.prepare('SELECT pw_enc FROM backup_auto WHERE id=1').get();
ok(r1.pw_enc === null, 'كلمة السر القديمة اتشالت من قاعدة البيانات أول ما الكود اتحمّل', JSON.stringify(r1));
const au = db.prepare("SELECT * FROM audit WHERE action='backup_pw_purged'").all();
ok(au.length === 1, 'اتسجل في التدقيق إن كلمة السر اتشالت (سبب + وقت)', JSON.stringify(au[0] && au[0].code));
ok(/347/.test(au[0].detail || ''), 'التدقيق بيسمّي البند 347');

// ---------- ٢) مفيش تكرار ----------
ok(NI.purgeStoredPassword('owner').purged === false, 'تشغيل المسح تاني: مفيش حاجة تلمسها (مش بيكتب كل مرة)');
ok(db.prepare("SELECT COUNT(*) c FROM audit WHERE action='backup_pw_purged'").get().c === 1, 'سطر تدقيق واحد بس، مش سطر كل تشغيل');

// ---------- ٣) الفحص القديم مبيحاولش يفك حاجة من السيرفر ----------
db.prepare("INSERT INTO backup_auto(id,enabled) VALUES(1,1) ON CONFLICT(id) DO UPDATE SET pw_enc=NULL").run();
fs.writeFileSync(path.join(DIR, 'backups', 'Diziel-backup-auto-2026-12-10-0000.dzbk'), Buffer.concat([Buffer.from('DZBK1'), Buffer.alloc(64)]));
const v = NI.verifyLatest('owner');
ok(v.ok === false && /مش متخزنة على السيرفر/.test(v.error), 'نسخة قديمة من غير كلمة سر متخزنة: رسالة واضحة إن المالك يكتبها هو', v.error);

// ---------- ٤) مفيش مسار بيكتب كلمة سر من جديد ----------
const src = fs.readFileSync(path.join(__dirname, '..', 'nightly.js'), 'utf8');
const writes = (src.match(/SET pw_enc\s*=\s*(?!NULL)[^'"\s]/gi) || []);
ok(writes.length === 0, 'مفيش أي UPDATE بيكتب قيمة في pw_enc (المسح بس بيكتب NULL)', writes.join(' · '));
ok(/SET pw_enc\s*=\s*NULL/.test(src), 'المسح بيكتب NULL صريح');
ok(/purgeStoredPassword\('النظام'\)/.test(src), 'المسح بيتنادى أول تحميل للكود');
ok(/purgeStoredPassword\(by\)/.test(src), 'المسح بيتنادى كمان قبل فحص آخر نسخة قديمة');

const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(!/pw_enc/.test(srv), 'السيرفر مش بيقرا ولا بيكتب pw_enc خالص');
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(!/pw_enc/.test(app), 'الواجهة مش بتلمس pw_enc');

console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
