'use strict';
// ============================================================================
// test/_api-fixture.js — الهارنس الموحد لتيستات الـAPI (قرار محمد ٢٧ ديسمبر ٦:٢٧م)
//   كل تيست بند بياخد الدنيا جاهزة من هنا: سيرفر شغال في نفس العملية + قاعدة بيانات
//   فاضية في مجلد مؤقت + مستخدم لكل دور + كوكي جلسة + عميل معتمد بحد ائتماني.
//   الفايدة: التيست بيقيس البند بس، ومش بيقف على إعداد ناقص في قاعدة التيست.
//
//   الاستخدام:
//     const F = require('./_api-fixture').boot('hazmat');
//     const uid = F.user('melhadidi', 'admin'); const ck = F.cookie(uid);
//     const r = await F.call('POST', '/api/offers', { ... }, ck);
//     F.done();
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const { EventEmitter } = require('node:events');

function boot(name, opt) {
  opt = opt || {};
  const DIR = path.join(os.homedir(), '.dz-harness-' + String(name || 't').replace(/[^a-z0-9_-]/gi, ''));
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
  process.env.DATA_DIR = DIR;
  process.env.NODE_ENV = 'test';
  process.env.COOKIE_SECURE = '0';
  process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Rv!pass1234';
  process.env.FEATURE_2FA = '0';
  process.env.DIZIEL_BREAKGLASS = '1';
  process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');

  const stub = (rel, ex) => { try { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; } catch (e) {} };
  stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
  stub('../procsafe', { alert: () => {}, note: () => {}, warn: () => {} });

  const D = require('../db');
  // noServer: تيستات الموديولات (بوابات/حسابات) مش محتاجة السيرفر — إقلاع أسرع وبلا مسارات HTTP
  const server = opt.noServer ? { emit: () => { throw new Error('noServer harness: مفيش سيرفر'); } } : require('../server').server;
  try { D.setSetting('task_ref_guard', 'off'); } catch (e) {}

  const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name)); } catch (e) { return new Set(); } };
  // إدخال بياخد الأعمدة اللي الجدول عنده بس — فمفيش فشل بسبب عمود مش موجود في نسخة الأب
  const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); if (!k.length) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])).lastInsertRowid; };
  const upd = (sql, ...a) => { try { return D.db.prepare(sql).run(...a); } catch (e) { return null; } };
  const get = (sql, ...a) => { try { return D.db.prepare(sql).get(...a); } catch (e) { return null; } };
  const all = (sql, ...a) => { try { return D.db.prepare(sql).all(...a); } catch (e) { return []; } };

  const user = (uname, role, extra) => {
    const h = D.hashPw('pw-' + uname);
    return ins('users', Object.assign({ username: uname, name: uname, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: uname + '@diziel-staff.com' }, extra || {}));
  };
  // الأشجار القديمة بتخزّن التوكن نص صريح (D.th اتولدت بعد ٢٢ ديسمبر) — من غير الاحتياطي التيست بيقع على شجرة الأب
  const tokEnc = (t) => (typeof D.th === 'function' ? D.th(t) : t);
  const sess = (uid) => { const tok = crypto.randomBytes(24).toString('hex'); ins('sessions', { token: tokEnc(tok), user_id: uid, expires: Date.now() + 86400000 }); return tok; };
  const cookie = (uid) => 'sid=' + sess(uid);

  // POST/PUT/GET في نفس العملية — req._rb هو المسار اللي readBody بيقراه الأول
  const call = (method, url, body, ck, opt) => new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = { 'content-type': 'application/json', 'x-requested-with': 'app', 'user-agent': 'harness' };
    if (ck) req.headers.cookie = ck;
    req.socket = { remoteAddress: (opt && opt.ip) || '9.9.9.9' }; req.destroy = () => {};
    req._rb = Promise.resolve(body || {});
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = {
      status: 0, headers: {}, body: '',
      setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; },
      writeHead(s, h) { this.status = s; if (h) Object.assign(this.headers, h); },
      end(b) { this.body = String(b || ''); let j = null; try { j = JSON.parse(this.body); } catch (e) {} finish({ status: this.status, json: j, body: this.body }); },
    };
    try { server.emit('request', req, res); } catch (e) { finish({ status: 0, json: null, body: String((e && e.message) || e) }); }
  });

  // ---- تجهيزات جاهزة ----
  const F = {
    DIR, D, server, db: D.db, ins, upd, get, all, cols, user, sess, cookie, call,
    owner(uname) { const n = uname || 'melhadidi'; const uid = user(n, 'admin'); ins('owner_accounts', { username: n, at: new Date().toISOString() }); return { uid, ck: cookie(uid) }; },
    setting(k, v) { try { D.setSetting(k, String(v)); } catch (e) {} },
    // عميل معتمد بحد ائتماني — بوابة الائتمان بتقرا parties.credit_limit/credit_days
    party(code, o) {
      const p = Object.assign({ code, name: code, type: 'عميل مباشر', approval: 'معتمد', status: 'نشط', credit_limit: 5000000, credit_days: 30 }, o || {});
      ins('parties', p);
      upd('UPDATE parties SET credit_limit=?, credit_days=? WHERE code=?', Number(p.credit_limit) || 0, Number(p.credit_days) || 0, code);
      // بعض النسخ بتقرا جدول حدود منفصل — بنحاول برضه من غير ما نفشل
      ins('client_credit_limits', { party_code: code, limit_amount: Number(p.credit_limit) || 0, currency: 'جنيه', active: 1 });
      return code;
    },
    // حساب بوابة عميل: المستخدم مربوط بطرف (users.party) — ده اللي portal.context() بيقراه
    clientUser(partyCode, uname) {
      const n = uname || ('cl-' + String(partyCode).toLowerCase());
      const uid = user(n, 'portal', { party: partyCode });   // portal.js: ROLE = 'portal'
      upd('UPDATE users SET party=? WHERE id=?', partyCode, uid);
      return { uid, ck: cookie(uid) };
    },
    count(t) { const r = get(`SELECT COUNT(*) c FROM "${t}"`); return r ? r.c : -1; },
    done() { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} },
  };
  return F;
}

module.exports = { boot };
