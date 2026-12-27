'use strict';
// FX-CENTER-VIEWS-MISSING — مركز العملات بيشتغل على قاعدة موجودة من غير العرضين.
//   العيب (4edb4502): v_ledger_unified وv_fin_by_currency معرّفين في schema.sql بس، والإقلاع
//   بينفّذ schemaboot بـ{schema:false} ⇒ قاعدة موجودة (زي برود) عمرها ما خدت الـviews،
//   وكل مسارات /api/fin/currency بترمي no such table.
//   الإصلاح: d476191e (fxcenter.ensure() بينشئ العرضين IF NOT EXISTS عند الإقلاع).
//   التيست بيحاكي قاعدة برود: يقلع db بس (زي db.js في برود)، يشيل العرضين (الحالة القائمة)،
//   يقلع السيرفر الحقيقي، وبعدين يقرا من راوت /api/fin/currency.
//   node test/fx-center-views-missing.route.test.cjs
const N = require('./_named')('FX-CENTER-VIEWS-MISSING');
const { EventEmitter } = require('node:events');

// ١) قاعدة موجودة بجداولها الحقيقية (زي برود): db.js ثم المخطط الكامل (جداول بس — العرضين بنشيلهم بعدين)
const D = N.req('db');
try { N.req('schemaboot').applyOn(D.db); } catch (e) { }
const VIEWS = ['v_ledger_unified', 'v_fin_by_currency'];
const viewsNow = () => D.db.prepare("SELECT name FROM sqlite_master WHERE type='view' AND name IN ('v_ledger_unified','v_fin_by_currency') ORDER BY name").all().map((r) => r.name);

// ٢) الحالة القائمة على برود: العرضين مش موجودين
D.db.exec('DROP VIEW IF EXISTS v_ledger_unified; DROP VIEW IF EXISTS v_fin_by_currency;');
N.ok(viewsNow().length === 0, 'قاعدة موجودة من غير العرضين (نفس حالة برود قبل الإصلاح)', 'views=' + JSON.stringify(viewsNow()));

// ٣) الإقلاع الحقيقي (server.js) — على الإصلاح بينشئ العرضين
const { server } = N.req('server');
const after = viewsNow();
N.ok(after.length === 2, 'الإقلاع أنشأ العرضين على القاعدة الموجودة', 'views=' + JSON.stringify(after));

// ٤) الراوت الحقيقي: مركز العملات بيرد ٢٠٠ من العرضين مش ٥٠٠ no such table
const h = D.hashPw('pw-fx');
const insUser = D.db.prepare('INSERT INTO users (username,name,role,salt,hash,active,must_change,email,email_verified) VALUES (?,?,?,?,?,?,?,?,?)')
  .run('fx1', 'fx1', 'admin', h.salt, h.hash, 1, 0, 'fx1@example.test', 1);
const uid = Number(insUser.lastInsertRowid);
const tok = 'ev-fx-' + Math.random().toString(36).slice(2);
D.db.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?,?,?)').run(tok, uid, Date.now() + 86400000);
try { const LS = require('../legal'); const uu = { id: uid, username: 'fx1', role: 'admin', party: null }; LS.record(uu, LS.requiredFor(LS.audienceOfUser(uu)), null, 'test'); } catch (e) { }

function call(method, url, cookie) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method; req.url = url;
    req.headers = { 'content-type': 'application/json', 'x-requested-with': 'app', cookie };
    req.socket = { remoteAddress: '10.9.9.9' }; req.destroy = () => { };
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const res = new EventEmitter();
    Object.assign(res, {
      status: 0, statusCode: 200, headers: {}, body: '', finished: false,
      setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, getHeaders() { return this.headers; }, removeHeader(k) { delete this.headers[k]; },
      writeHead(s, hh) { this.status = s; this.statusCode = s; if (hh) Object.assign(this.headers, hh); },
      write(b) { this.body += String(b || ''); return true; }, flushHeaders() { }, destroy() { },
      end(b) { if (b) this.body += String(b); const s = this.status || this.statusCode || 200; let j = null; try { j = JSON.parse(this.body); } catch (e) { } finish({ status: s, json: j, body: this.body }); },
    });
    server.emit('request', req, res);
    setTimeout(() => req.emit('end'), 25);
    setTimeout(() => finish({ status: 0, json: null, body: '', timeout: true }), 8000);
  });
}

(async () => {
  const r = await call('GET', '/api/fin/currency?test=0', 'sid=' + tok);
  const j = r.json || {};
  N.ok(r.status === 200 && Array.isArray(j.centers),
    'راوت مركز العملات بيرد ٢٠٠ ومراكز عملات من العرضين',
    'status=' + r.status + ' · ' + String(r.body || '').slice(0, 220));
  // ٥) الرقم جاي من الدفتر: صف جنيه معتمد بيظهر في مركز الجنيه
  try {
    D.insert('ledger', { code: 'L-FX-1', date: '2026-12-20', type: 'تحصيل من عميل', party: 'C-FX', net: 1000, currency: 'جنيه', review: 'معتمد', is_test: 0 }, 'test');
    D.bump();
  } catch (e) { }
  const r2 = await call('GET', '/api/fin/currency?test=0', 'sid=' + tok);
  const egp = (r2.json && Array.isArray(r2.json.centers)) ? r2.json.centers.find((c) => String(c.currency_code) === 'جنيه') : null;
  N.ok(!!egp && Math.abs((+egp.total_egp) - 1000) <= 0.011,
    'مركز الجنيه بيقرا ١٠٠٠ من الدفتر عبر العرض',
    egp ? JSON.stringify(egp) : 'مفيش مركز جنيه · status=' + r2.status + ' ' + String(r2.body || '').slice(0, 160));

  try { server.close(); } catch (e) { }
  N.done();
})();
