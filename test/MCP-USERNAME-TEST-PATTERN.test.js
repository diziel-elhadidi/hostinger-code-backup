'use strict';
// ============================================================================
// MCP-USERNAME-TEST-PATTERN — حارس الحسابات التجريبية على مسار ربط Claude (MCP)
//   العيب: الحارس في mcp.js كان بيحكم بالاسم لوحده (أي اسم بيبدأ بـ test./tst./seed-/clean-)
//   وبيقرا الفلاج بـNumber(u.is_test) — فحساب حقيقي اسمه بيبدأ بـ seed- كان بيتقفل من MCP للأبد،
//   وفلاج مخزّن '1.0' (زي ما هو في القاعدة) كان بيعدّي.
//   الفحص بينادي mcp.route الحقيقي على مسار POST /oauth/authorize، مش بيقرا سورس.
//   node test/MCP-USERNAME-TEST-PATTERN.test.js
// ============================================================================
const { EventEmitter } = require('node:events');
const H = require('./_evharness').boot('mcppat');
const D = H.D;
const M = require('../mcp');

const PASS = []; const FAIL = [];
const ok = (cond, label, extra) => {
  if (cond) { PASS.push(label); console.log('✓ ' + label + (extra ? ' — ' + extra : '')); }
  else { FAIL.push(label); console.log('✗ ' + label + (extra ? ' — ' + extra : '')); }
};

const RU = 'https://claude.ai/api/mcp/auth_callback';
const CID = M._sign({ t: 'cid', ru: [RU], n: 'Claude', exp: Date.now() + 60000 }, 'cid');
const CTX = M._sign({ t: 'ctx', cid: CID, ru: RU, cc: 'A'.repeat(43), st: 'st1', exp: Date.now() + 60000 }, 'ctx');

function callMCP(username, password) {
  return new Promise((resolve) => {
    const body = new URLSearchParams({ ctx: CTX, decision: 'allow', username, password }).toString();
    const req = new EventEmitter();
    req.method = 'POST'; req.url = '/oauth/authorize';
    req.headers = { 'content-type': 'application/x-www-form-urlencoded', host: 'test.diziel.app' };
    req.socket = { remoteAddress: '10.9.9.7' };
    req.destroy = () => {};
    const res = {
      status: 0, headers: {}, body: '',
      setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, removeHeader(k) { delete this.headers[k]; },
      writeHead(s, h) { this.status = s; Object.assign(this.headers, h || {}); },
      write(b) { this.body += String(b || ''); return true; }, flushHeaders() { }, destroy() { },
      end(b) { if (b) this.body += String(b); resolve({ status: this.status, headers: this.headers, body: this.body }); }
    };
    M.route({ req, res, url: new URL('http://test.diziel.app/oauth/authorize'), dispatch: async () => { }, ip: '10.9.9.7' })
      .catch((e) => resolve({ status: 0, headers: {}, body: 'EX ' + String((e && e.message) || e) }));
    setTimeout(() => { req.emit('data', Buffer.from(body)); req.emit('end'); }, 10);
    setTimeout(() => resolve({ status: 0, headers: {}, body: 'TIMEOUT' }), 5000);
  });
}

(async () => {
  // ١) حساب حقيقي اسمه بيبدأ بـ seed- ودخل قبل كده ⇒ لازم يدخل من MCP
  H.user('seed-real-mcp', 'operations', { is_test: 0, last_login: '2026-12-20T09:00:00Z' });
  const r1 = await callMCP('seed-real-mcp', 'pw-seed-real-mcp');
  ok(r1.status === 302 && /code=/.test(JSON.stringify(r1.headers) + r1.body), 'حساب حقيقي اسمه seed- ودخل قبل كده بيدخل من MCP', r1.status + ' ' + JSON.stringify(r1.headers).slice(0, 160));

  // ٢) حساب تجريبي (is_test=1) ⇒ لازم يتقفل وميدخلش
  H.user('qa-flag-mcp', 'operations', { is_test: 1 });
  const r2 = await callMCP('qa-flag-mcp', 'pw-qa-flag-mcp');
  ok(r2.status === 401 && !/code=/.test(JSON.stringify(r2.headers)), 'حساب is_test=1 بيتقفل على MCP (مفيش كود تفويض)', String(r2.status));

  // ٣) حساب مزروع عمره ما دخل ⇒ الحارس لسه شغال
  H.user('seed-new-mcp', 'operations', { is_test: 0 });
  const r3 = await callMCP('seed-new-mcp', 'pw-seed-new-mcp');
  ok(r3.status === 401, 'حساب مزروع عمره ما دخل بيتقفل على MCP', String(r3.status));

  // ٤) الرد واحد في الحالات كلها (مفيش كشف لوجود الحساب)
  ok(r2.body === r3.body, 'الرد واحد للحالتين — مفيش استدلال بالاسم', String(r2.body).slice(0, 60));

  // ٥) السبب مكتوب في التدقيق مش مخفي
  const aud = D.db.prepare("SELECT * FROM audit WHERE action='login_blocked_test' ORDER BY id DESC LIMIT 6").all().map((x) => JSON.stringify(x));
  ok(aud.some((d) => /seed_name_never_used/.test(d) && /mcp/.test(d)), 'سبب القفل مكتوب في التدقيق (seed_name_never_used · via mcp)', 'rows=' + aud.length + ' ' + aud.join('|').slice(0,240));

  H.done(null, { pass: PASS.length, fail: FAIL.length });
})();
