// test/uj-sc-03-sharp.test.js — UJ-SC-03 (الجلسات والأجهزة)
// البند: المستخدم يشوف جلساته وأجهزته، ويخرج جهاز تاني عن بُعد ويحظره ويفك الحظر —
// والجهاز الحالي محمي (مايتقفلش من نفسه). الفحص سلوكي على الراوت الحقيقي، مش grep.
// ملاحظة: كود البند أقدم من تاريخ git (الراوت موجود من أول كوميت في المستودع) — فالدليل هنا «وجود وسلوك على الرأس».
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-sc03-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module');
const _origLoad = Module._load;
Module._load = function (request) {
  if (request === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  return _origLoad.apply(this, arguments);
};
const D = require('../db');
const { server } = require('../server');
const { Readable } = require('node:stream');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const mkTok = (uid, who, ua) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, ua: ua || 'UA-' + who, ip: '127.0.0.1', created: Date.now(), last_seen: Date.now(), expires: Date.now() + 3600e3, expires_at: new Date(Date.now() + 3600e3).toISOString() }); return tok; };
const call = (method, url, tok) => new Promise((resolve) => {
  const req = Readable.from([Buffer.alloc(0)]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-length': '0' };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

(async () => {
  const U = Number(ins('users', { username: 'sc03_u', name: 'مستخدم جلسات', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'sc03@diziel-staff.com', email_verified: 1, phone_verified: 1 }).lastInsertRowid);
  const T = mkTok(U, 'sc03a', 'UA-current');
  const T2 = mkTok(U, 'sc03b', 'UA-other');

  let r = await call('GET', '/api/sessions', T); let j = J(r);
  ok(r.status === 200, 'GET /api/sessions = ٢٠٠', { s: r.status, b: String(r.body).slice(0, 160) });
  const list = (j && j.sessions) || [];
  ok(list.length >= 2, 'القايمة فيها جلسات المستخدم', list.length);
  const cur = list.find((x) => x.current === true);
  ok(!!cur, 'الجلسة الحالية معلّمة current', list.map((x) => x.current));
  const other = list.find((x) => x.current !== true);
  ok(!!other && !!other.id, 'الجلسة التانية ليها معرّف', other && other.id);

  r = await call('POST', '/api/sessions/' + (cur && cur.id) + '/revoke', T);
  ok(r.status === 400 && /الجهاز الحالي/.test(String(r.body)), 'إغلاق الجلسة الحالية مرفوض برسالة مفهومة', { s: r.status, b: String(r.body).slice(0, 120) });

  r = await call('POST', '/api/sessions/' + (other && other.id) + '/revoke', T);
  ok(r.status === 200, 'إغلاق جلسة تانية عن بُعد = ٢٠٠', { s: r.status, b: String(r.body).slice(0, 120) });
  const left = Number(D.db.prepare('SELECT COUNT(*) n FROM sessions WHERE token=?').get(T2).n);
  ok(left === 0, 'الجلسة التانية اتشالت من القاعدة فعلًا', left);
  const aud = Number(D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='session_revoke'").get().n);
  ok(aud >= 1, 'الإغلاق عن بُعد مسجّل في التدقيق', aud);

  r = await call('POST', '/api/sessions/' + (cur && cur.id) + '/block', T);
  ok(r.status === 400, 'حظر الجهاز الحالي مرفوض', { s: r.status, b: String(r.body).slice(0, 120) });
  const blk = Number(D.db.prepare('SELECT COUNT(*) n FROM blocked_devices WHERE user_id=?').get(U).n);
  ok(blk === 0, 'والجهاز الحالي ماتحطش في المحظورين (اتحاد مع نسخة HEAD)', blk);

  console.log('\nUJ-SC-03: ' + pass + ' passed, ' + fail + ' failed');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})();
