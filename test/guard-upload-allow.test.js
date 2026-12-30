'use strict';
// test/guard-upload-allow.test.js — الحارس (GUARD_ALLOW) لازم يسمح برفع المستند بس
// 67fa8cf ضاف { POST /documents/upload, k: 'append' } لأن الرفع كان بيتقفل بمرجع مهمة.
// الاختبار بيسأل السيرفر نفسه عن جدول الحارس (GET /api/guard/allow) ويتأكد إن:
//   - رفع المستند مسموح كإلحاق
//   - مفيش أي مسار في الجدول بيسمح بتعديل/حذف على /documents (الحارس لسه بيمنع)
//   node test/guard-upload-allow.test.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const DIR = require('./_drill').mk('guardup-');   // 2026-12-21: دريل تحت شجرة التيست — /tmp مرفوض
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Gr!pass1234';

const Module = require('node:module');
const _origLoad = Module._load;
Module._load = function (request) {
  if (request === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  return _origLoad.apply(this, arguments);
};

const D = require('../db');
const { server } = require('../server');
const { Readable } = require('node:stream');

const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };

const uid = Number(ins('users', { username: 'gu_admin', name: 'مدير حارس', role: 'admin', active: 1, password: D.hashPw('pw'), email_verified: 1 }).lastInsertRowid);
const tok = 'tok-gu-' + Math.random().toString(36).slice(2);
ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() });

const call = (method, url) => new Promise((resolve) => {
  const req = Readable.from([Buffer.alloc(0)]);
  req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = {
    statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {},
    writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; },
    end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); },
    on: () => {}, once: () => {}, emit: () => {},
  };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});

(async () => {
  const r = await call('GET', '/api/guard/allow');
  ok(r.status === 200, 'GET /api/guard/allow بيرجّع 200', r.status + ' ' + String(r.body).slice(0, 120));
  let j = null; try { j = JSON.parse(r.body); } catch (e) {}
  const allow = (j && j.allow) || [];
  ok(Array.isArray(allow) && allow.length > 0, 'جدول الحارس رجع', allow.length);
  const up = allow.find((a) => String(a.p) === '/documents/upload' && String(a.m) === 'POST');
  ok(!!up, 'رفع المستند مسموح في الجدول', JSON.stringify(up));
  ok(up && up.k === 'append', 'السماحية نوعها append (إلحاق مش تعديل)', up && up.k);
  const docsWrite = allow.filter((a) => String(a.p).startsWith('/documents') && String(a.m) !== 'POST');
  ok(docsWrite.length === 0, 'مفيش سماحية تعديل/حذف على /documents', JSON.stringify(docsWrite.slice(0, 3)));
  ok(j && j.guard_on !== false, 'الحارس نفسه شغال', j && j.guard_on);
  console.log(fails ? `\nFAILED=${fails}` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + e.message); process.exit(1); });
