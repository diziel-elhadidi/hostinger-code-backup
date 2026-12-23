'use strict';
// PRIV-STAMP-1223 — دليل سلوكي: صفحة private بتتخدم بالبصمة، وroom.html بيتخدم خام زي ما هو.
const path = require('node:path'), fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x ? ' — ' + x : '')); } };
const D = require(path.join(__dirname, '..', 'db.js'));
let S = null; try { S = require(path.join(__dirname, '..', 'server.js')); } catch (e) { console.log('LOAD server.js FAILED: ' + e.message); }
const H = S && (S._handle || S.handle);
ok('_handle مصدَّرة من server.js', typeof H === 'function', 'typeof=' + typeof H);
if (typeof H !== 'function') { console.log('RESULT FAIL priv-stamp — ' + pass + ' ناجح / ' + fail + ' فاشل'); process.exit(1); }
let uid = null, how = '';
for (const q of ["SELECT id FROM users WHERE COALESCE(role,'') NOT IN ('portal','driver','applicant','agent') LIMIT 1", 'SELECT id FROM users LIMIT 1', 'SELECT id FROM staff LIMIT 1']) {
  try { const r = D.db.prepare(q).get(); if (r && r.id != null) { uid = r.id; how = q.slice(0, 40); break; } } catch (e) {}
}
if (uid == null) { try { const r = D.db.prepare("INSERT INTO users(username,name,role,active) VALUES('ps_staff','PS Staff','owner',1)").run(); uid = Number(r.lastInsertRowid); how = 'inserted owner'; } catch (e) { console.log('user insert failed: ' + e.message); } }
const TOK = 'tok-privstamp-1223';
let sessOk = false;
if (uid != null) { try { try { D.db.prepare('DELETE FROM sessions WHERE token=?').run(TOK); } catch (e) {}
  D.db.prepare('INSERT INTO sessions(user_id,token,expires,did,ua,ip,created,last_seen) VALUES(?,?,?,?,?,?,?,?)').run(uid, TOK, Date.now() + 86400e3, 'dev-ps', 'UA', '127.0.0.1', Date.now(), Date.now()); sessOk = true; } catch (e) { console.log('session insert failed: ' + e.message + ' uid=' + uid); } }
ok('جلسة ستاف اتعملت في قاعدة الدريل', sessOk, 'uid=' + uid + ' via=' + how);
async function call(url) {
  const out = { code: 0, body: '', hdrs: null, err: '' };
  const req = { method: 'GET', url, headers: { cookie: 'sid=' + TOK, host: 'test.diziel.app', 'user-agent': 'UA' }, socket: { remoteAddress: '127.0.0.1' }, connection: { remoteAddress: '127.0.0.1' }, on() {}, once() {}, setTimeout() {}, destroy() {}, readable: true, complete: true, httpVersion: '1.1' };
  const res = { writeHead(c, h) { out.code = c; out.hdrs = h || null; return res; }, setHeader() { return res; }, getHeader() { return undefined; }, removeHeader() { return res; }, write(b) { if (b) out.body += String(b); return true; }, end(b) { if (b) out.body += String(b); return res; }, on() {}, once() {}, emit() {}, writable: true, finished: false, destroyed: false, statusCode: 0, writeContinue() {} };
  try { const p = H(req, res); if (p && typeof p.then === 'function') await p; } catch (e) { out.err = e && e.message; }
  await new Promise((r) => setTimeout(r, 120));
  return out;
}
(async () => {
  const docscore = await call('/docscore.html');
  ok('/docscore.html بترجع 200 بجلسة ستاف', docscore.code === 200, 'code=' + docscore.code + ' err=' + docscore.err);
  const home = await call('/');
  const vOf = (b) => { const m = String(b).match(/\/style\.css\?v=([a-f0-9]{6,40})/); return m ? m[1] : null; };
  const vHome = vOf(home.body), vDoc = vOf(docscore.body);
  ok('?v= في docscore.html متبصّم (نفس بصمة الصفحة الرئيسية، مش متجمّد)', !!vDoc && vDoc === vHome, 'home=' + vHome + ' docscore=' + vDoc + ' homeCode=' + home.code);
  const room = await call('/room.html');
  const roomFile = fs.readFileSync(path.join(__dirname, '..', 'private', 'room.html'), 'utf8');
  ok('/room.html بترجع 200', room.code === 200, 'code=' + room.code + ' err=' + room.err);
  ok('/room.html خرجها = الملف على الديسك بالحرف (مفيش بصمة)', room.body === roomFile, 'len=' + room.body.length + ' vs ' + roomFile.length);
  console.log('RESULT ' + (fail ? 'FAIL' : 'OK') + ' priv-stamp — ' + pass + ' ناجح / ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
