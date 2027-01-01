'use strict';
// ============================================================================
// _evharness.js — هارنس إثبات السلوك (بند: ١٩ بند محتاجين دليل سلوك، ديسمبر ٢٠٢٦)
//
// الفكرة: السيرفر الحقيقي في نفس العملية (server.emit('request')) + قاعدة حقيقية
// بمخطط schema.sql الكامل + صفوف إدخال حقيقية. التيست بيقرا من الـAPI اللي الشاشة
// بتنادي عليه بالظبط، ويقارن الرقم بحساب يدوي مستقل.
//
//   const H = require('./_evharness').boot('cap');
//   const r = await H.call('GET', '/api/capacity', { cookie: H.login(H.admin) });
//   H.ins('operations', {...});
//   H.done();
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const ROOT = path.join(__dirname, '..');

// 2026-12-25 (PROOF-HARNESS-EXIT): عدّاد الملف المحلي مش بيوصل للهارنس، فتيست بيطبع ✗ وبيرجّع
// exit 0 — ودليل زائف زي ده بيفسد أي إقفال. بنلتقط سطور الفشل المطبوعة من أي عدّاد، وبنحكم بيها.
const _printed = [];
const _origLog = console.log.bind(console);
console.log = function () { try { _printed.push(Array.prototype.map.call(arguments, (x) => (typeof x === 'string' ? x : String(x))).join(' ')); } catch (e) { } return _origLog.apply(null, arguments); };
function _strayFails() { let x = 0, n = 0; for (const l of _printed) { const t = String(l).trim(); if (/^✗/.test(t)) x++; const m = t.match(/^FAILED[:=]?\s*(\d+)/); if (m) n = Math.max(n, Number(m[1]) || 0); if (/^FAIL\b/.test(t)) n = Math.max(n, 1); } return x || n; }

function stub(mod, exports) {
  try { const p = require.resolve(path.join(ROOT, mod)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; } catch (e) { }
}

function boot(tag) {
  const own = !process.env.DATA_DIR;
  const DIR = process.env.DATA_DIR || path.join(ROOT, '.testdata-ev-' + String(tag || 'x').replace(/[^a-z0-9_-]/gi, ''));
  if (own) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { } }
  fs.mkdirSync(DIR, { recursive: true });
  process.env.DATA_DIR = DIR;
  process.env.NODE_ENV = 'test';
  process.env.ADMIN_PASSWORD = 'Ev!pass1234';
  process.env.FEATURE_2FA = '0';
  process.env.DIZIEL_BREAKGLASS = '1';
  process.env.DIZIEL_TEST_FAST_LOGIN = '1';
  process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
  if (!/test\.diziel\.app/i.test(String(process.env.LSNODE_ROOT || ''))) process.env.LSNODE_ROOT = 'test.diziel.app';
  process.on('exit', () => { if (own) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { } } });

  stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
  stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { } });

  const D = require(path.join(ROOT, 'db'));
  // TEST-ISOLATION-UNIQUE (٢٩ ديسمبر ٢٠٢٦، قرار main): ملفات تيست بتزرع نفس parties.code /
  //   users.username في نفس الـDB، فالملف اللي بعده بيضرب UNIQUE constraint. الهارنس بس:
  //   لو ضرب UNIQUE على الاتنين دول، نولّد كود/يوزرنيم فريد ونجرب مرة واحدة كمان.
  //   مفيش أي لمسة في db.js ولا في مسار كتابة المنتج — ده عزل تيستات.
  if (typeof D.insert === 'function') {
    const _origInsert = D.insert.bind(D);
    D.insert = function (e, obj, user) {
      try { return _origInsert(e, obj, user); } catch (err) {
        const msg = String((err && err.message) || '');
        if (!/UNIQUE/i.test(msg)) throw err;
        const o2 = Object.assign({}, obj || {});
        const sfx = String(Date.now()).slice(-5) + String(Math.floor(Math.random() * 90 + 10));
        let touched = false;
        if (/parties\.code/i.test(msg) || /\bcode\b/i.test(msg)) { o2.code = (o2.code ? String(o2.code) + '-' : 'T') + sfx; touched = true; }
        if (/users\.username/i.test(msg) || /username/i.test(msg)) { o2.username = (o2.username ? String(o2.username) + '-' : 't') + sfx; touched = true; }
        if (!touched) throw err;
        return _origInsert(e, o2, user);
      }
    };
  }
  let schema = null;
  try { schema = require(path.join(ROOT, 'schemaboot')).applyOn(D.db); } catch (e) { schema = { error: e.message }; }

  const { server } = require(path.join(ROOT, 'server'));

  const T = { pass: 0, fail: [], item: '' };
  // 2026-12-22 (أمر main — أخطر عيب في أدلة الشيت): الاختبارات بتنادي ok بترتيبين مختلفين.
  // الهارنس كان بيعرّفها (name, cond) — فأي اختبار بينادي ok(cond, label) كان الشرط بيقع في خانة
  // الاسم والنص في خانة الشرط، والفحص ينجح دايمًا حتى لو الشرط false. بنكتشف الترتيب من نوع أول
  // معامل بدل ما نغيّر مئات الاختبارات: boolean = شرط، غير كده = اسم.
  const ok = (a, b, extra) => {
    let label, cond;
    if (typeof a === 'boolean') { cond = a; label = b; } else { label = a; cond = b; }
    const line = (T.item ? T.item + ' · ' : '') + String(label == null ? '' : label);
    // صفوف node:sqlite بلا prototype، فـString(row) بيرمي «Cannot convert object to primitive value»
    //   وبيحوّل فشل عادي لاستثناء بيوقف التيست كله. التنسيق هنا لازم ما يرميش أبدًا.
    const fmt = (v) => { try { const s = (v && typeof v === 'object') ? JSON.stringify(v) : String(v); return String(s == null ? v : s).slice(0, 400); } catch (e) { try { return String(JSON.stringify(Object.assign({}, v))).slice(0, 400); } catch (e2) { return '[?]'; } } };
    if (cond) { T.pass++; console.log('✓ ' + line); }
    else { T.fail.push(line + (extra !== undefined ? ' :: ' + fmt(extra) : '')); console.log('✗ ' + line + (extra !== undefined ? ' :: ' + fmt(extra) : '')); }
  };

  const colsCache = new Map();
  const cols = (t) => { if (colsCache.has(t)) return colsCache.get(t); let s; try { s = new Set(D.db.prepare('PRAGMA table_info("' + String(t).replace(/"/g, '""') + '")').all().map((r) => r.name)); } catch (e) { s = new Set(); } colsCache.set(t, s); return s; };
  function ins(t, o) {
    const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x));
    if (!have.size) throw new Error('no table ' + t);
    if (!k.length) throw new Error('no matching columns for ' + t);
    let _id;
    try { _id = D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])).lastInsertRowid;
    }
    // HARNESS-INS-NOT-IDEMPOTENT (١ يناير ٢٠٢٧): إعادة التشغيل على قاعدة فيها بيانات كانت بتقع
    //   على UNIQUE (parties.code …) لأن الشيم كان مغطّي D.insert بس. هنا: لو الصف موجود بنفس
    //   القيمة الفريدة، بيتشال ويتكتب من جديد — التيست بيبدأ من حالة معروفة بدل ما يموت.
    catch (e) {
      const _m = String((e && e.message) || '');
      const _u = /UNIQUE constraint failed: ([^.\s]+)\.([^\s,]+)/.exec(_m);
      if (!_u) throw e;
      const _col = _u[2];
      if (!(o && Object.prototype.hasOwnProperty.call(o, _col))) throw e;
      try { D.db.prepare('DELETE FROM "' + _u[1] + '" WHERE "' + _col + '"=?').run(o[_col]); D.bump(); } catch (e2) { throw e; }
      const _id2 = D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x]));
      return _id2;
    }
    // ٢٨ ديسمبر ٢٠٢٦ (UJ-DEP-30 · main ١٠:٢٩م): الكتابة المباشرة بالـSQL مابتبطلش كاش compute —
    // فأي تيست بيكتب صف بعد ما computeAll اتبنت بيقرا **بيانات قديمة** (عميل جديد يبان مش موجود،
    // وstatement بيرجّع null). المسار ده كان بيوقّع refund-uj-dep-30 على برود. الإبطال هنا عند الكتابة.
    try { D.bump(); } catch (e) { /* الإبطال مايوقفش التيست */ }
    return _id;
  }
  function user(name, role, extra) {
    // HARNESS-USER-IDEMPOTENT: إعادة تشغيل التيست على قاعدة فيها بيانات كانت بتقع على
    //   UNIQUE (users_email_lower_uq) قبل أي فحص. بنشيل الصف القديم بنفس الاسم/الإيميل الأول.
    try { D.db.prepare('DELETE FROM users WHERE username=? OR lower(email)=lower(?)').run(String(name), name + '@example.test'); D.bump(); } catch (e) { }
    const h = D.hashPw('pw-' + name);
    const id = ins('users', Object.assign({ username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@example.test', email_verified: 1 }, extra || {}));   // 2026-12-21: بوابة التحقق (guards.verifyGate) بتمنع العمليات الحساسة (منها /api/users) لحساب مش متحقق — حساب الاختبار لازم يكون متحقق
    // ٢٢ ديسمبر ٢٠٢٦: بوابة الموافقة القانونية (server.js:2449) بترفض أي مسار لحساب عليه نصوص
    // مطلوبة وماوافقش عليها. الحارس سليم — الناقص إن حساب الاختبار ماكانش بيوافق زي المستخدم الحقيقي.
    // بنسجّل الموافقة بنفس مسار المنتج (legal.record) بدل أي استثناء في الحارس.
    // المرجع: 3598cbd0 — «بوابة الموافقة القانونية» (server.js:2449). الفيكستشر ده أقدم من البوابة،
    // فالمستخدم اللي بيعمله الهارنس ماكانش بيسجّل موافقة زي المستخدم الحقيقي.
    try {
      const LS = require('../legal'); const uu = { id, username: name, role, party: (extra && extra.party) || null };
      LS.record(uu, LS.requiredFor(LS.audienceOfUser(uu)), null, 'test');
    } catch (e) { console.log('WARN _evharness: تسجيل الموافقة القانونية فشل — ' + (e && e.message)); }
    return id;
  }
  function sess(uid) { const tok = 'ev-' + uid + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: Date.now() + 86400000 }); return 'sid=' + tok; }

  function call(method, url, opt) {
    opt = opt || {};
    return new Promise((resolve) => {
      const req = new EventEmitter();
      req.method = method; req.url = url;
      req.headers = Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app' }, opt.headers || {});
      if (opt.cookie) req.headers.cookie = opt.cookie;
      req.socket = { remoteAddress: opt.ip || '10.9.9.9' };
      req.destroy = () => { };
      let done = false;
      const finish = (v) => { if (!done) { done = true; resolve(v); } };
      const res = new EventEmitter();
      Object.assign(res, {
        status: 0, statusCode: 200, headers: {}, body: '', finished: false,
        setHeader(k, v) { this.headers[k] = v; },
        getHeader(k) { return this.headers[k]; },
        getHeaders() { return this.headers; },
        removeHeader(k) { delete this.headers[k]; },
        writeHead(s, h) { this.status = s; this.statusCode = s; if (h) Object.assign(this.headers, h); },
        write(b) { this.body += String(b || ''); return true; },
        flushHeaders() { },
        destroy() { },
        end(b) { if (b) this.body += String(b); this.finished = true; const s = this.status || this.statusCode || 200; this.status = s; let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: s, headers: this.headers, json: j, body: this.body }); }
      });
      server.emit('request', req, res);
      setTimeout(() => {
        if (opt.body !== undefined) req.emit('data', Buffer.from(JSON.stringify(opt.body)));
        req.emit('end');
      }, 25);
      // HARNESS-TIMEOUT-REAL-DATA (١ يناير ٢٠٢٧): ٦ ثواني كانت أقل من وقت computeAll على قاعدة
      //   فيها بيانات (٧٫٧ث عند الإقلاع) ⇒ أول نداء بيرجع status:0 وكل الفحوصات تقع. السقف بقى
      //   قابلاً للضبط من البيئة، والافتراضي ٤٥ ثانية.
      const _callMs = Math.max(6000, Number(process.env.DZ_HARNESS_CALL_MS) || 45000);
      setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), _callMs);
      try { D.bump(); } catch (e) { }   // HARNESS-BUMP-AFTER-CALL: الكاش بيتشال بعد كل نداء
    });
  }

  // HARNESS-FRESH-READ: القراءة على نفس الاتصال بعد كتابة السيرفر بترجّع صفوف قديمة
  //   (اتقاس على 55a98caf7: الصف متخزّن في sqlite و`D.db.prepare(...).get()` بيرجّع undefined).
  //   القراءة هنا على اتصال جديد، في نفس ملف قاعدة التيست — ده اللي بيشوف اللي اتكتب.
  function fresh(sql, ...v) {
    const { DatabaseSync } = require('node:sqlite');
    const f = require('node:path').join(process.env.DATA_DIR, 'app.db');
    const d = new DatabaseSync(f);
    try { const st = d.prepare(sql); return /^\s*select/i.test(sql) ? (v.length ? st.get(...v) : st.get()) : st.run(...v); }
    finally { try { d.close(); } catch (e) { } }
  }

  function done(extra, counter) {
    try { server.close(); } catch (e) { }
    // counter اختياري: {pass, fail} أو رقم فشل — للتيستات اللي بتعدّ بنفسها
    const c = counter || {};
    const extFail = Number(c.fail != null ? c.fail : (c.fails != null ? c.fails : counter)) || 0;
    let extPass = Number(c.pass != null ? c.pass : (c.passes || 0)) || 0;
    // ٣١ ديسمبر ٢٠٢٦: عدّاد ujv-harness (N.ok) بيتقرا هنا — كان التيست بيطبع «نجح ٠» وهو طابع ٨ ✓.
    try { const _u = (typeof global.__ujvCounts === 'function') ? global.__ujvCounts() : null;
      if (_u) { extPass = Math.max(extPass, Number(_u.pass) || 0); if (Number(_u.fail) > 0) c.fail = Math.max(Number(c.fail) || 0, Number(_u.fail)); } } catch (e) { }
    const fails = Math.max(T.fail.length, extFail, _strayFails());
    const pass = Math.max(T.pass, extPass);
    if (fails) {
      if (T.fail.length) console.log('\nFAIL ' + T.fail.length + '\n' + T.fail.map((f) => '  - ' + f).join('\n'));
      process.exitCode = 1;
    } else {
      // TEST-SELF-COUNTER-WRONG: T.pass بيعدّ H.ok بس. ملفات كتير بتعدّ فحوصها بـok() محلي،
      // فكانت بتطبع «0 فحص ناجح» وهي طابعة ٨ ✓ — سطر بيعلّم الناس إن النجاح مش مهم. لو صفر، بنقولها صريح.
      // PROOF-BATCH-A: العدّاد بياخد extPass كمان، فبنستخدم pass (أعلى من T.pass وextPass) بدل T.pass.
      console.log('\nOK ' + (tag || '') + (pass > 0 ? ' — ' + pass + ' فحص ناجح' : ' — الفحوص معدودة في الملف نفسه') + (extra ? ' · ' + extra : ''));
    }
    console.log('النتيجة: نجح ' + pass + ' · فشل ' + fails);
    process.exit(fails ? 1 : 0);
  }

  return { DIR, D, db: D.db, server, ins, user, sess, call, ok, T, done, cols, schema, fresh };
}

module.exports = { boot };
