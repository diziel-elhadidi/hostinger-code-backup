'use strict';

/**
 * salesconfirmlink.js — رابط تأكيد العميل على عرض السعر المرقّم (بند ٤٠٨ + ١٦٨)
 *
 * قرار محمد ١٧ ديسمبر: لينك جوه عرض السعر المرقّم، بيسجّل وقت التأكيد ورقم موبايل العميل،
 * وبيشتغل مع تاجر مالوش حساب عندنا.
 *
 * النمط متاخد من track.js: توكن عشوائي مخزّن في جدول، الرابط نفسه هو المفتاح،
 * قابل للإلغاء، وبيتسجّل أول استخدام ومين أكّد.
 *
 * المسار (عام، من غير جلسة): /api/public/quote-confirm/<token>
 *   GET  → ملخّص العرض للتأكيد (رقم العرض، العميل، الإجمالي، هل اتأكد قبل كده)
 *   POST → { phone, accept: true } يسجّل تأكيد البيانات + تأكيد السعر
 *
 * مستقل عن شكل جداول العروض: بياخد getQuote(code) من بره.
 */

const crypto = require('crypto');

const TABLE = 'sales_confirm_links';

function ensure(db) {
  if (!db || typeof db.exec !== 'function') throw new Error('salesconfirmlink: محتاج db');
  db.exec('CREATE TABLE IF NOT EXISTS ' + TABLE + ' (token TEXT PRIMARY KEY, quote TEXT NOT NULL, created_at TEXT, created_by TEXT, used_at TEXT, phone TEXT, revoked INTEGER DEFAULT 0)');
}

const digits = (v) => String(v == null ? '' : v).replace(/[^\d]/g, '');

function createQuoteConfirmLink(deps) {
  if (!deps || !deps.db) throw new Error('salesconfirmlink: محتاج db');
  if (typeof deps.getQuote !== 'function') throw new Error('salesconfirmlink: محتاج getQuote');
  if (!deps.gate) throw new Error('salesconfirmlink: محتاج gate (salesconfirm)');
  const db = deps.db;
  const getQuote = deps.getQuote;
  const gate = deps.gate;
  const now = deps.now || (() => new Date().toISOString());
  const random = deps.random || (() => crypto.randomBytes(24).toString('base64url'));

  ensure(db);

  function rowOf(token) {
    if (!token) return null;
    return db.prepare('SELECT * FROM ' + TABLE + ' WHERE token=?').get(String(token)) || null;
  }

  /** رابط للعرض — بيرجّع نفس التوكن لو موجود وغير مستخدم */
  function issueLink(quoteCode, byUser) {
    const code = String(quoteCode || '').trim();
    if (!code) throw new Error('salesconfirmlink: محتاج رقم العرض');
    const live = db.prepare('SELECT token FROM ' + TABLE + ' WHERE quote=? AND used_at IS NULL AND revoked=0 ORDER BY created_at DESC LIMIT 1').get(code);
    if (live) return { token: live.token, reused: true };
    const token = String(random());
    db.prepare('INSERT INTO ' + TABLE + ' (token, quote, created_at, created_by) VALUES(?,?,?,?)').run(token, code, now(), byUser ? String(byUser) : null);
    return { token: token, reused: false };
  }

  function revoke(token) {
    const r = rowOf(token);
    if (!r) return false;
    db.prepare('UPDATE ' + TABLE + ' SET revoked=1 WHERE token=?').run(r.token);
    return true;
  }

  function summaryOf(token) {
    const link = rowOf(token);
    if (!link || link.revoked) return { status: 404, body: { error: 'الرابط مش موجود أو اتلغى' } };
    const q = getQuote(link.quote);
    if (!q) return { status: 404, body: { error: 'العرض مش موجود' } };
    const st = gate.stateOf(link.quote);
    return {
      status: 200,
      body: {
        quote: link.quote,
        number: q.number,
        client_name: q.clientName || '',
        total: q.total,
        currency: q.currency || null,
        lines: q.lines || [],
        confirmed: !!(st.dataConfirmed && st.priceConfirmed),
        confirmed_at: st.priceConfirmedAt || st.dataConfirmedAt || null,
        used: !!link.used_at
      }
    };
  }

  async function confirmWith(token, input, meta) {
    const link = rowOf(token);
    if (!link || link.revoked) return { status: 404, body: { error: 'الرابط مش موجود أو اتلغى' } };
    if (link.used_at) return { status: 409, body: { error: 'التأكيد اتسجل قبل كده في ' + link.used_at } };
    const q = getQuote(link.quote);
    if (!q) return { status: 404, body: { error: 'العرض مش موجود' } };

    const phone = digits(input && input.phone);
    if (phone.length < 8) return { status: 400, body: { error: 'اكتب رقم موبايل صحيح' } };
    if (!(input && (input.accept === true || input.accept === 'true' || input.accept === 1))) {
      return { status: 400, body: { error: 'لازم توافق على العرض عشان يتسجل التأكيد' } };
    }
    if (typeof q.total !== 'number' || !Number.isFinite(q.total)) {
      return { status: 409, body: { error: 'العرض مالوش إجمالي محدد — كلّم المبيعات' } };
    }

    const actor = { type: 'customer', id: null, phone: phone };
    const snapshot = { quote: q.number, client: q.clientName || null, total: q.total, currency: q.currency || null };
    try {
      gate.confirmData({ orderId: link.quote, snapshot: snapshot, actor: actor, channel: 'quote-link', ip: (meta && meta.ip) || null, userAgent: (meta && meta.ua) || null });
      gate.confirmPrice({ orderId: link.quote, quote: { number: q.number, total: q.total, currency: q.currency || null }, snapshot: { total: q.total }, actor: actor, channel: 'quote-link', ip: (meta && meta.ip) || null, userAgent: (meta && meta.ua) || null });
    } catch (e) {
      return { status: 400, body: { error: String(e && e.message ? e.message : 'التأكيد ما اتسجلش') } };
    }
    const at = now();
    db.prepare('UPDATE ' + TABLE + ' SET used_at=?, phone=? WHERE token=?').run(at, phone, link.token);
    return { status: 200, body: { ok: true, quote: link.quote, number: q.number, total: q.total, currency: q.currency || null, confirmed_at: at, phone_masked: phone.slice(0, 4) + '****' + phone.slice(-2) } };
  }

  function pageHtml(sum) {
    const b = sum.body || {};
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const money = (n, cur) => (Number(n).toLocaleString('en-US') + ' ' + (cur || ''));
    if (sum.status !== 200) {
      return '<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>تأكيد العرض</title>'
        + '<body style="font-family:Tahoma,Arial;background:#EDEFF1;color:#15242B;padding:40px;text-align:center">'
        + '<h2>' + esc(b.error || 'الرابط مش صالح') + '</h2></body></html>';
    }
    if (b.confirmed) {
      return '<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>تم التأكيد</title>'
        + '<body style="font-family:Tahoma,Arial;background:#EDEFF1;color:#15242B;padding:40px;text-align:center">'
        + '<h2>العرض ' + esc(b.number) + ' متأكد</h2><p>اتسجل بتاريخ ' + esc(b.confirmed_at || '') + '.</p></body></html>';
    }
    const rows = (b.lines || []).map((l) => '<tr><td>' + esc(l.from) + '</td><td>' + esc(l.to) + '</td><td>' + esc(money(l.price, l.currency || b.currency)) + '</td></tr>').join('');
    return '<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
      + '<title>تأكيد العرض ' + esc(b.number) + '</title>'
      + '<body style="font-family:Tahoma,Arial;background:#EDEFF1;color:#15242B;margin:0;padding:24px">'
      + '<div style="max-width:520px;margin:0 auto;background:#fff;border-radius:14px;padding:22px">'
      + '<h2 style="margin:0 0 4px">تأكيد عرض سعر ' + esc(b.number) + '</h2>'
      + '<p style="color:#5b6b73;margin:0 0 16px">' + esc(b.client_name) + '</p>'
      + '<table style="width:100%;border-collapse:collapse;font-size:14px">' + rows + '</table>'
      + '<p style="font-size:18px;margin:16px 0">الإجمالي: <b>' + esc(money(b.total, b.currency)) + '</b></p>'
      + '<label style="display:block;margin:12px 0 6px">رقم الموبايل</label>'
      + '<input id="ph" inputmode="tel" placeholder="01xxxxxxxxx" style="width:100%;padding:12px;border:1px solid #ccd4d8;border-radius:10px;font-size:16px">'
      + '<button id="ok" style="width:100%;margin-top:14px;padding:14px;border:0;border-radius:10px;background:#1f6f8b;color:#fff;font-size:16px">أوافق على العرض</button>'
      + '<p id="msg" style="color:#b3261e;margin:12px 0 0;min-height:20px"></p>'
      + '<script>document.getElementById("ok").onclick=function(){var ph=document.getElementById("ph").value;var m=document.getElementById("msg");m.textContent="";fetch(location.pathname,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({phone:ph,accept:true})}).then(function(r){return r.json().then(function(j){return {s:r.status,j:j};});}).then(function(x){if(x.s===200){location.reload();}else{m.textContent=x.j.error||"حصلت مشكلة";}}).catch(function(){m.textContent="مشكلة في الاتصال، حاول مرة أخرى";});};</script>'
      + '</div></body></html>';
  }

  /**
   * بيرجّع true لو المسار بتاعه، عشان يتحط في بلوك public في server.js.
   * p = ['public', 'quote-confirm', '<token>']
   */
  async function route(ctx) {
    const { p, method, send, readBody } = ctx;
    if (!p) return false;
    // الشكلين: ['public','quote-confirm','<token>'] (API) أو ['q','<token>'] (لينك العميل المختصر)
    let token = '';
    if (p[0] === 'public' && p[1] === 'quote-confirm') token = p[2] || '';
    else if (p[0] === 'q') token = p[1] || '';
    else return false;
    // حد للمحاولات على مسار عام: نفس نمط TR.tooMany في server.js (اختياري، لو اتمرر)
    if (typeof deps.tooMany === 'function') {
      try { if (deps.tooMany('qcf|' + String(ctx.ip || ''), 30)) return send(ctx.res, 429, { error: 'محاولات كثيرة، استنى دقيقة' }), true; } catch (e) {}
    }
    if (method === 'GET') {
      const out = summaryOf(token);
      const accept = String((ctx.req && ctx.req.headers && ctx.req.headers.accept) || '');
      if (accept.indexOf('text/html') !== -1) {
        if (typeof ctx.res.writeHead === 'function') { ctx.res.writeHead(out.status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); ctx.res.end(pageHtml(out)); return true; }
      }
      return send(ctx.res, out.status, out.body), true;
    }
    if (method === 'POST') {
      let body = {};
      try { body = await readBody(ctx.req, 5000); } catch (e) { body = {}; }
      const out = await confirmWith(token, body, { ip: ctx.ip || null, ua: (ctx.req && ctx.req.headers && ctx.req.headers['user-agent']) || null });
      return send(ctx.res, out.status, out.body), true;
    }
    return false;
  }

  return { route: route, issueLink: issueLink, revoke: revoke, summaryOf: summaryOf };
}

/**
 * استعلام العرض من جدول sales_quotes — المسار العام بيقرا منه.
 * بيرجّع null لو العرض مش موجود، والمسار بيعتبرها 404.
 */
function quoteFromDb(D) {
  return function (code) {
    const row = D.db.prepare('SELECT code, no, client_name, lines FROM sales_quotes WHERE code=?').get(String(code));
    if (!row) return null;
    let lines = [];
    try { lines = JSON.parse(row.lines || '[]'); } catch (e) { lines = []; }
    if (!Array.isArray(lines)) lines = [];
    const total = lines.reduce(function (s, l) { return s + (+l.price || 0); }, 0);
    const cur = (lines[0] && lines[0].currency) || 'EGP';
    return {
      number: row.no || row.code,
      clientName: row.client_name,
      total: total,
      currency: cur,
      lines: lines.map(function (l) { return { from: l.from, to: l.to, price: l.price, currency: l.currency || cur }; })
    };
  };
}

// مسار واحد لكل قاعدة — مش بنعيد بناء الموديول كل طلب
const _routes = new WeakMap();

/**
 * مسار جاهز على قاعدة البيانات. ده اللي server.js بينادي عليه:
 *   require('./salesconfirmlink').route({ req, res, p, method, send, readBody, ip })
 */
function makeRoute(D, opts) {
  if (!D || !D.db) throw new Error('salesconfirmlink: makeRoute محتاج D.db');
  // حد المحاولات على مسار عام بتوكن: بيتحدد من اللي بينادي (server.js بيررّر TR.tooMany)
  const tooMany = opts && typeof opts.tooMany === 'function' ? opts.tooMany : null;
  if (_routes.has(D) && !tooMany) return _routes.get(D);
  const link = createQuoteConfirmLink({ db: D.db, gate: require('./salesconfirmstore').gate(D.db), getQuote: quoteFromDb(D), tooMany: tooMany });
  const fn = function (ctx) { return link.route(ctx); };
  _routes.set(D, fn);
  return fn;
}

/** الشكل اللي server.js بيستخدمه — بياخد القاعدة من ./db */
function route(ctx) { return makeRoute(require('./db'), ctx && ctx.tooMany ? { tooMany: ctx.tooMany } : null)(ctx); }

module.exports = { createQuoteConfirmLink, ensure, TABLE, route, makeRoute, quoteFromDb };
