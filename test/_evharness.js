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
  let schema = null;
  try { schema = require(path.join(ROOT, 'schemaboot')).applyOn(D.db); } catch (e) { schema = { error: e.message }; }

  const { server } = require(path.join(ROOT, 'server'));

  const T = { pass: 0, fail: [], item: '' };
  // 2026-12-23 (HARNESS-COUNTER-READS-ZERO-FOR-LOCAL-ASSERTS): عدّاد الهارنس كان بيعدّ H.ok بس،
  // فأي تيست بيعرّف ok محليًا (وبيطبع ✓) كان بيتحسب «0 فحص ناجح» — تيست بـ٧٠ تأكيد وتيست فاضي
  // بيبانوا نفس الحاجة. بنعدّ سطور ✓/✗ المطبوعة من التيست نفسه كمان، وصفر فحوص = فشل.
  const _rawLog = console.log.bind(console);
  let extPass = 0, extFail = 0;
  console.log = (...a) => { const s0 = String(a[0] == null ? '' : a[0]).trim(); if (s0.startsWith('\u2713')) extPass++; else if (s0.startsWith('\u2717')) extFail++; _rawLog(...a); };
  // 2026-12-22 (أمر main — أخطر عيب في أدلة الشيت): الاختبارات بتنادي ok بترتيبين مختلفين.
  // الهارنس كان بيعرّفها (name, cond) — فأي اختبار بينادي ok(cond, label) كان الشرط بيقع في خانة
  // الاسم والنص في خانة الشرط، والفحص ينجح دايمًا حتى لو الشرط false. بنكتشف الترتيب من نوع أول
  // معامل بدل ما نغيّر مئات الاختبارات: boolean = شرط، غير كده = اسم.
  const ok = (a, b, extra) => {
    let label, cond;
    if (typeof a === 'boolean') { cond = a; label = b; } else { label = a; cond = b; }
    const line = (T.item ? T.item + ' · ' : '') + String(label == null ? '' : label);
    if (cond) { T.pass++; console.log('✓ ' + line); }
    else { T.fail.push(line + (extra !== undefined ? ' :: ' + String(extra).slice(0, 400) : '')); console.log('✗ ' + line + (extra !== undefined ? ' :: ' + String(extra).slice(0, 400) : '')); }
  };

  const colsCache = new Map();
  const cols = (t) => { if (colsCache.has(t)) return colsCache.get(t); let s; try { s = new Set(D.db.prepare('PRAGMA table_info("' + String(t).replace(/"/g, '""') + '")').all().map((r) => r.name)); } catch (e) { s = new Set(); } colsCache.set(t, s); return s; };
  function ins(t, o) {
    const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x));
    if (!have.size) throw new Error('no table ' + t);
    if (!k.length) throw new Error('no matching columns for ' + t);
    return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])).lastInsertRowid;
  }
  function user(name, role, extra) {
    const h = D.hashPw('pw-' + name);
    const id = ins('users', Object.assign({ username: name, name, role, salt: h.salt, hash: h.hash, active: 1, must_change: 0, email: name + '@example.test', email_verified: 1 }, extra || {}));   // 2026-12-21: بوابة التحقق (guards.verifyGate) بتمنع العمليات الحساسة (منها /api/users) لحساب مش متحقق — حساب الاختبار لازم يكون متحقق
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
      setTimeout(() => finish({ status: 0, headers: {}, json: null, body: '', timeout: true }), 6000);
    });
  }

  function done(extra) {
    try { server.close(); } catch (e) { }
    // التيست اللي بيستخدم H.ok بيطبع ✓ منه، فلو جمعنا الاتنين بنعدّ نفس الفحص مرتين.
    // العدّاد المعتمد = الأكبر من الاتنين (مش مجموعهما)، والتفصيل بيتطبع جنبه.
    const totalPass = Math.max(T.pass, extPass), totalFail = Math.max(T.fail.length, extFail);
    if (!totalPass && !totalFail) {
      console.log('\nFAIL 0 \u2014 \u0627\u0644\u062a\u064a\u0633\u062a \u0645\u0641\u064a\u0647\u0648\u0634 \u0623\u064a \u0641\u062d\u0635 (\u0635\u0641\u0631 \u062a\u0623\u0643\u064a\u062f\u0627\u062a) \u2014 \u0645\u0634 \u0646\u062c\u0627\u062d');
      process.exit(1);
    }
    if (T.fail.length) {
      console.log('\nFAIL ' + T.fail.length + '\n' + T.fail.map((f) => '  - ' + f).join('\n'));
      process.exitCode = 1;
    } else {
      console.log('\nOK ' + (tag || '') + ' — ' + totalPass + ' فحص ناجح (' + T.pass + ' من الهارنس + ' + extPass + ' محلي)' + (extra ? ' · ' + extra : ''));
    }
    process.exit(totalFail ? 1 : 0);
  }

  return { DIR, D, db: D.db, server, ins, user, sess, call, ok, T, done, cols, schema };
}

module.exports = { boot };
