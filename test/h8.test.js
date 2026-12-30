'use strict';
// H8 (ب): الفهارس الفريدة على lower(username)/lower(email) من غير triggers. على نسخة مؤقتة: integrity_check = ok بعد الإنشاء، والتكرار باختلاف الحالة بيترفض، والفهرس بيتخطّى لو فيه تصادم موجود.
const { DatabaseSync } = require('node:sqlite'); const fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const src = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8'); const fail = [];
if (!/users_username_lower_uq/.test(src) || !/users_email_lower_uq/.test(src)) fail.push('الفهرسان غير موجودين في db.js');
const seg = (src.split('H8: فهرس')[1] || '').split('\n').slice(1, 6).join('\n'); if (/NOCASE/i.test(seg)) fail.push('COLLATE NOCASE ممنوع');
const srvSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8'); if (!/FROM users WHERE lower\(username\)=lower\(\?\)'\)\.get\(un\)/.test(srvSrc)) fail.push('الدخول مش بيقارن بـlower(username)=lower(?)');
const mk = () => { const d = new DatabaseSync(':memory:'); d.exec("CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT UNIQUE, email TEXT)"); return d; };
const idx = (d) => { d.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_uq ON users(lower(username))'); d.exec("CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_uq ON users(lower(email)) WHERE email IS NOT NULL AND email <> ''"); };
const d = mk(); d.prepare('INSERT INTO users(username,email) VALUES(?,?)').run('HIDDEN-110', 'A@x.com'); idx(d);
if (d.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') fail.push('integrity_check ليس ok');
for (const q of ['hidden-110', 'HIDDEN-110']) if (!d.prepare('SELECT 1 FROM users WHERE lower(username)=lower(?)').get(q)) fail.push('lookup فشل: ' + q);
if (d.prepare("SELECT count(*) n FROM users WHERE username <> lower(username)").get().n !== 1) fail.push('الصف اتغيّر');
let dup = false; try { d.prepare('INSERT INTO users(username) VALUES(?)').run('hidden-110'); } catch (e) { dup = true; } if (!dup) fail.push('تكرار username باختلاف الحالة اتقبل');
dup = false; try { d.prepare('INSERT INTO users(username,email) VALUES(?,?)').run('x1', 'a@X.com'); } catch (e) { dup = true; } if (!dup) fail.push('تكرار email باختلاف الحالة اتقبل');
// فارغ/NULL لا يتصادم
d.prepare('INSERT INTO users(username,email) VALUES(?,?)').run('p1', null); d.prepare('INSERT INTO users(username,email) VALUES(?,?)').run('p2', null); d.prepare('INSERT INTO users(username,email) VALUES(?,?)').run('p3', '');
const c = mk(); c.prepare('INSERT INTO users(username) VALUES(?)').run('Ab'); c.prepare('INSERT INTO users(username) VALUES(?)').run('aB'); let thrown = false; try { idx(c); } catch (e) { thrown = true; } if (!thrown) fail.push('تصادم موجود المفروض يفشل الإنشاء (والـdb.js بيمسكه)');
// سكربت العدّ بالقراءة فقط على ملف مؤقت
const f = path.join(os.tmpdir(), 'h8-test-' + process.pid + '.db'); const w = new DatabaseSync(f); w.exec("CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, role TEXT, active INT, email TEXT)"); w.prepare('INSERT INTO users(username,role,active,email) VALUES(?,?,?,?)').run('HIDDEN-110', 'client', 1, null); w.prepare('INSERT INTO users(username,role,active,email) VALUES(?,?,?,?)').run('ok1', 'client', 1, 'x@y.z'); w.close();
const out = cp.spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'h8-count.js'), f], { encoding: 'utf8' }).stdout || '';
if (!/username_with_upper=1/.test(out) || !/collision_username=0/.test(out) || !/HIDDEN-110/.test(out)) fail.push('سكربت العدّ: ' + out.slice(0, 200));
try { fs.unlinkSync(f); } catch (e) {}
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); } console.log('OK h8 index+count 8 checks');
