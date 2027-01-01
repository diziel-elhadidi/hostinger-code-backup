'use strict';
// test/_barrier.js — مشترك لتيستات حواجز الإطلاق (٣١ ديسمبر ٢٠٢٦، فرع instinct/launch-barriers-p02-pricing).
// بيقوم السيرفر الحقيقي على قاعدة حقيقية (schema) في مجلد مؤقت، وبينادي الراوتات زي HTTP بالظبط
// (server.emit('request')) — تيست سلوكي مش نصي.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');

function boot(name) {
  const DIR = path.join(os.homedir(), '.dz-barrier-' + String(name).replace(/[^a-z0-9_-]/gi, ''));
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, '.drill'), '1');
  process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
  process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Rv!pass1234';
  process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
  process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
  const stub = (rel, ex) => { try { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; } catch (e) { } };
  stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot() { }, assertNotProdWrite() { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
  stub('../procsafe', { alert() { }, note() { }, warn() { } });
  const D = require('../db');
  try { require('../schemaboot').applyOn(D.db); } catch (e) { }
  const { server } = require('../server');

  const cols = (t) => { try { return new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map(r => r.name)); } catch (e) { return new Set(); } };
  function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map(x => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map(x => o[x])).lastInsertRowid; }
  function user(name, role, extra) { const h = D.hashPw('pw-' + name); return ins('users', Object.assign({ username: name, name: name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@diziel-staff.com', email_verified: 1 }, extra || {})); }
  function sess(uid) { const tok = 'tok-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return tok; }

  function call(method, url, opt) {
    opt = opt || {};
    return new Promise((resolve) => {
      const req = new EventEmitter();
      req.method = method; req.url = url;
      req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'barrier' }, opt.headers || {});
      if (opt.cookie) req.headers.cookie = opt.cookie;
      req.socket = { remoteAddress: opt.ip || '9.9.9.9' };
      req.destroy = () => { };
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      // STAGE-NO-BACKFILL (٣١ ديسمبر ٢٠٢٦): بعض مسارات الكتابة بتستخدم res.on('finish') في حارس المهمة —
// الكائن الوهمي كان من غير on فبيرمي 500 في التيست بدل ما ينفّذ. بقى فيه واجهة EventEmitter صغيرة.
      const res = { status: 0, headers: {}, body: '', on() { return this; }, once() { return this; }, off() { return this; }, removeListener() { return this; }, emit() { return false; },
      // مسارات الملفات بتعمل pipe على الـres — من غير write كان كل تنزيل بيرمي في التيست
      write(ch) { try { this.body += String(ch && ch.toString ? ch.toString('binary') : ch); } catch (e) { } return true; },
      writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); }, setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, end(b) { this.body = this.body ? this.body + String(b || '') : String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: this.status, headers: this.headers, json: j, body: this.body }); } };
      server.emit('request', req, res);
      setTimeout(() => { if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body))); req.emit('end'); }, 20);
      setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 8000);
    });
  }
  return { D, server, call, ins, user, sess, cols, DIR };
}

function harness(code) {
  let pass = 0, fail = 0;
  const ok = (c, label, extra) => {
    if (c) { pass++; console.log('✓ ok ' + code + ': ' + label); }
    else { fail++; console.log('✗ x ' + code + ': ' + label + (extra !== undefined ? ' — ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 300) : '')); }
    return !!c;
  };
  const done = () => { console.log('COUNTER ok=' + pass + ' bad=' + fail); process.exit(fail || !pass ? 1 : 0); };
  process.on('uncaughtException', (e) => { ok(false, 'الفحص وقع', String((e && e.message) || e)); done(); });
  process.on('unhandledRejection', (e) => { ok(false, 'وعد مرفوض', String((e && e.message) || e)); done(); });
  return { ok, done };
}
module.exports = { boot, harness };
