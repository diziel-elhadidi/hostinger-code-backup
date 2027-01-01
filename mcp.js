'use strict';
// ربط Claude (وأي عميل MCP) بنظام ديزل: خادم MCP على /mcp + تسجيل دخول OAuth 2.1 (PKCE).
// المبادئ:
//  - قراءة فقط: الأدوات كلها GET على نفس واجهة التطبيق، وبنفس صلاحيات المستخدم الذي سجّل الدخول (لا صلاحية زيادة).
//  - لا جداول جديدة: العملاء والأكواد والتوكنات كلها موقّعة بـ HMAC بمفتاح في DATA_DIR (ملف mcp.key، خارج المستودع).
//  - الحسابات الخارجية (عميل/مورد/سائق/وكيل/تحت المراجعة) ما تقدرش تربط.
const crypto = require('node:crypto'); const fs = require('node:fs'); const path = require('node:path'); const { Readable } = require('node:stream');
const D = require('./db'); const M = require('./meta'); const SC = require('./scope'); const EX = require('./extras');

const EXTERNAL = ['portal', 'driver', 'applicant', 'agent'];
const AT_TTL = 3600e3, RT_TTL = 30 * 86400e3, CODE_TTL = 60e3, CTX_TTL = 10 * 60e3;
const SCOPE = 'diziel:read';
const REDIRECTS = [/^https:\/\/claude\.ai\/api\/mcp\/auth_callback$/, /^https:\/\/claude\.com\/api\/mcp\/auth_callback$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/[\w\-./]*$/];
const ORIGINS = [/^https:\/\/(www\.)?claude\.(ai|com)$/, /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const MAX_TEXT = 60000;

// ---------- مفتاح التوقيع ----------
let KEY = null;
function key() {
  if (KEY) return KEY;
  const f = path.join(D.DATA_DIR, 'mcp.key');
  try { KEY = Buffer.from(fs.readFileSync(f, 'utf8').trim(), 'hex'); if (KEY.length === 32) return KEY; } catch { /* هنعمل مفتاح جديد */ }
  KEY = crypto.randomBytes(32); fs.mkdirSync(D.DATA_DIR, { recursive: true }); fs.writeFileSync(f, KEY.toString('hex'), { mode: 0o600 });
  return KEY;
}
// 2026-12-18 (أمر main): المفتاح يتضمن عند الإقلاع مش عند أول استخدام.
function ensureKey() { const k = key(); return crypto.createHash('sha256').update(k).digest('hex').slice(0, 16); }
const b64u = (b) => Buffer.from(b).toString('base64url');
function sign(o) { const p = b64u(JSON.stringify(o)); return p + '.' + crypto.createHmac('sha256', key()).update(p).digest('base64url'); }
function unsign(s, type) {
  if (typeof s !== 'string' || s.length > 4000) return null; const i = s.lastIndexOf('.'); if (i < 1) return null;
  const p = s.slice(0, i), m = Buffer.from(s.slice(i + 1)), g = Buffer.from(crypto.createHmac('sha256', key()).update(p).digest('base64url'));
  if (m.length !== g.length || !crypto.timingSafeEqual(m, g)) return null;
  let o; try { o = JSON.parse(Buffer.from(p, 'base64url').toString('utf8')); } catch { return null; }
  if (!o || o.t !== type || !(o.exp > Date.now())) return null; return o;
}
// فصل كل نسخة بحد أقصى للإلغاء: غيّر مفتاح epoch من الإعدادات لإلغاء كل التوكنات الحالية
const epoch = () => { const v = D.getSettings().mcp_epoch; return Number.isFinite(+v) ? +v : 0; };

// ---------- مساعدات ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function origin(req) {
  const hosts = (process.env.MCP_HOSTS || 'dashboard.diziel.app').split(',').map(x => x.trim()).filter(Boolean);
  const h = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase(); const bare = h.replace(/:\d+$/, '');
  if (/^(localhost|127\.0\.0\.1)$/.test(bare)) return 'http://' + h;
  return 'https://' + (hosts.includes(bare) ? bare : hosts[0]);
}
function rawBody(req, limit = 65536) { return new Promise((ok, no) => { let n = 0; const ch = []; req.on('data', c => { n += c.length; if (n > limit) { no(Object.assign(new Error('large'), { status: 413 })); req.destroy(); } else ch.push(c); }); req.on('end', () => ok(Buffer.concat(ch).toString('utf8'))); req.on('error', no); }); }
const form = async (req) => Object.fromEntries(new URLSearchParams(await rawBody(req)));
const J = (res, status, body, headers = {}) => { res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, headers)); res.end(JSON.stringify(body)); };
const norm = (s) => String(s ?? '').toLowerCase().replace(/[ً-ٰٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[\s\-_]+/g, '');

// منع تخمين كلمات المرور في شاشة الربط (عنوان + مستخدم)
const fails = new Map();
const blocked = (k, max) => { const r = fails.get(k); return !!r && r.n >= max && Date.now() - r.t < 15 * 60000; };
function noteFail(ip, un) { for (const k of [ip + '|' + un, ip]) { const r = fails.get(k) || { n: 0, t: 0 }; if (Date.now() - r.t > 15 * 60000) r.n = 0; r.n++; r.t = Date.now(); fails.set(k, r); } if (fails.size > 5000) for (const [k, v] of fails) if (Date.now() - v.t > 15 * 60000) fails.delete(k); }

function userById(id) {
  const u = D.db.prepare('SELECT id,username,active,role,must_change FROM users WHERE id=?').get(id);
  return u && u.active && !u.must_change && !EXTERNAL.includes(u.role) ? u : null;
}
function issueTokens(u, cid) {
  const now = Date.now(), ep = epoch();
  return { access_token: sign({ t: 'at', uid: u.id, cid, ep, exp: now + AT_TTL }), token_type: 'Bearer', expires_in: AT_TTL / 1000, refresh_token: sign({ t: 'rt', uid: u.id, cid, ep, exp: now + RT_TTL }), scope: SCOPE };
}

// ---------- صفحة الموافقة ----------
const PAGE = (body) => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ربط Claude بنظام ديزل</title>
<style>body{font-family:system-ui,Tahoma,sans-serif;background:#0f172a;color:#e2e8f0;margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center}
.c{background:#1e293b;border-radius:14px;padding:28px;width:min(420px,92vw);box-shadow:0 10px 40px #0008}h1{font-size:20px;margin:0 0 6px}p{color:#94a3b8;font-size:14px;line-height:1.7;margin:6px 0 16px}
label{display:block;font-size:13px;margin:12px 0 4px}input{width:100%;box-sizing:border-box;padding:10px;border-radius:8px;border:1px solid #334155;background:#0f172a;color:#e2e8f0;font-size:15px}
.b{display:flex;gap:10px;margin-top:18px}button{flex:1;padding:11px;border:0;border-radius:8px;font-size:15px;cursor:pointer}.ok{background:#22b8cf;color:#06222a;font-weight:700}.no{background:#334155;color:#e2e8f0}
.e{background:#7f1d1d;color:#fecaca;padding:9px 12px;border-radius:8px;font-size:13px;margin-bottom:10px}</style></head><body><div class="c">${body}</div></body></html>`;
function loginPage(ctx, name, err) {
  return PAGE(`<h1>ربط ${esc(name || 'Claude')} بنظام ديزل</h1><p>سجّل الدخول بحسابك في النظام. سيقرأ بياناتك بنفس صلاحياتك بالظبط، <b>قراءة فقط</b>، دون أن يعدّل أو يضيف أو يحذف أي شيء.</p>
${err ? `<div class="e">${esc(err)}</div>` : ''}<form method="post" action="/oauth/authorize" autocomplete="off"><input type="hidden" name="ctx" value="${esc(ctx)}">
<label>اسم المستخدم (أو الموبايل)</label><input name="username" required autofocus><label>كلمة المرور</label><input name="password" type="password" required>
<label>كود التحقق بخطوتين (لو مفعّل)</label><input name="code" inputmode="numeric" maxlength="8"><div class="b"><button class="ok" name="decision" value="allow">سماح</button><button class="no" name="decision" value="deny" formnovalidate>رفض</button></div></form>`);
}
const HTML = (res, status, html) => { res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': "frame-ancestors 'none'; default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https://claude.ai https://claude.com http://localhost:* http://127.0.0.1:*", 'Referrer-Policy': 'no-referrer' }); res.end(html); };
const back = (res, ru, params) => { const u = new URL(ru); for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v); res.writeHead(302, { Location: u.toString(), 'Cache-Control': 'no-store' }); res.end(); };

// ---------- OAuth ----------
// الأكواد المستخدمة في القاعدة لا في الذاكرة: الريستارت لا يرجع كود تفويض مستخدم صالحًا ثانية.
// الإدخال نفسه هو الفحص (primary key) — استعمالين متزامنين لنفس الكود واحد بس بينجح.
const usedNonce = (n) => { const now = Date.now(); try { D.db.prepare('INSERT INTO mcp_used_codes(nonce,at) VALUES(?,?)').run(String(n), now); } catch { return true; }
  if (Math.random() < 0.05) try { D.db.prepare('DELETE FROM mcp_used_codes WHERE at < ?').run(now - 86400e3); } catch {} return false; };
function metadata(req) {
  const o = origin(req);
  return { issuer: o, authorization_endpoint: o + '/oauth/authorize', token_endpoint: o + '/oauth/token', registration_endpoint: o + '/oauth/register', response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], scopes_supported: [SCOPE] };
}
async function oauth(ctx) {
  const { req, res, url, ip } = ctx; const p = url.pathname, method = req.method;
  if (p === '/oauth/register' && method === 'POST') {
    let b; try { b = JSON.parse(await rawBody(req)); } catch { return J(res, 400, { error: 'invalid_client_metadata', error_description: 'JSON غير صالح' }); }
    const ru = Array.isArray(b.redirect_uris) ? b.redirect_uris.map(String) : []; if (!ru.length || ru.length > 5 || !ru.every(x => REDIRECTS.some(r => r.test(x)))) return J(res, 400, { error: 'invalid_redirect_uri', error_description: 'عنوان الرجوع غير مسموح' });
    const name = String(b.client_name || 'Claude').slice(0, 60);
    return J(res, 201, { client_id: sign({ t: 'cid', ru, n: name, exp: Date.now() + 5 * 365 * 86400e3 }), client_name: name, redirect_uris: ru, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' });
  }
  if (p === '/oauth/authorize' && method === 'GET') {
    const q = Object.fromEntries(url.searchParams); const cl = unsign(q.client_id, 'cid');
    if (!cl || !cl.ru.includes(q.redirect_uri)) return HTML(res, 400, PAGE('<h1>طلب غير صالح</h1><p>العميل أو عنوان الرجوع غير معروف. ارجع لـ Claude وأعد المحاولة.</p>'));
    if (q.response_type !== 'code' || q.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_\-]{43,128}$/.test(q.code_challenge || '')) return back(res, q.redirect_uri, { error: 'invalid_request', error_description: 'PKCE S256 مطلوب', state: q.state });
    return HTML(res, 200, loginPage(sign({ t: 'ctx', cid: q.client_id, ru: q.redirect_uri, cc: q.code_challenge, st: q.state || null, exp: Date.now() + CTX_TTL }), cl.n));
  }
  if (p === '/oauth/authorize' && method === 'POST') {
    const b = await form(req); const c = unsign(b.ctx, 'ctx'); if (!c) return HTML(res, 400, PAGE('<h1>انتهت صلاحية الطلب</h1><p>ارجع لـ Claude وأعد المحاولة.</p>'));
    const cl = unsign(c.cid, 'cid'); if (!cl || !cl.ru.includes(c.ru)) return HTML(res, 400, PAGE('<h1>طلب غير صالح</h1>'));
    if (b.decision === 'deny') return back(res, c.ru, { error: 'access_denied', state: c.st });
    const raw = String(b.username || '').trim().toLowerCase().slice(0, 120); const OB = require('./onboard'); const un = OB.phoneNorm(raw) || raw;
    if (blocked(ip + '|' + un, 8) || blocked(ip, 60)) return HTML(res, 429, loginPage(b.ctx, cl.n, 'محاولات كثيرة، حاول بعد 15 دقيقة'));
    const u = D.db.prepare('SELECT * FROM users WHERE username=?').get(un);
    // 2026-12-18 (أمر main): نفس حُرّاس /api/login بنفس الترتيب، وردّ واحد في كل الحالات.
    const _deny = () => HTML(res, 401, loginPage(b.ctx, cl.n, 'اسم المستخدم أو كلمة المرور غير صحيحة'));
    if (u) {
      try { if (require('./aistaff').isBlocked(u.username)) { D.audit(u.username, 'login_blocked_ai_staff', 'users', String(u.id), {}); return _deny(); } } catch (e) {}
      try {
        const _dd = String(process.env.DATA_DIR || '');
        const _isTestEnv = /test\.diziel\.app/.test(_dd) || String(process.env.DZ_GATE || '') === '1';
        // MCP-USERNAME-TEST-PATTERN (٣١ ديسمبر ٢٠٢٦): الحارس هنا كان بيحكم بالاسم لوحده وبيقرا الفلاج بـNumber()
        //   — فحساب حقيقي اسمه بيبدأ بـ seed-/clean-/test. كان بيتقفل من MCP للأبد، وفلاج مخزّن '1.0' كان بيعدّي.
        //   بقى نفس حارس /api/login بالحرف: الفلاج بأنواعه، وحارس الاسم على حساب عمره ما دخل بس، والسبب في التدقيق.
        const _flagV = String(u.is_test == null ? '' : u.is_test).trim().toLowerCase();
        const _isTestFlag = _flagV === '1' || _flagV === '1.0' || _flagV === 'true' || _flagV === 'yes' || _flagV === 'on';
        const _neverLogged = !String(u.last_login || '').trim();
        const _nameTest = _neverLogged && /^(test\.|tst\.|seed[-_]|clean[-_])/i.test(String(u.username || ''));
        if ((_isTestFlag || _nameTest) && !_isTestEnv) { D.audit(String(u.username || '-').slice(0, 60), 'login_blocked_test', 'users', String(u.id), { reason: _isTestFlag ? 'is_test_flag' : 'seed_name_never_used', via: 'mcp' }); return _deny(); }
      } catch (e) {}
      try {
        const _blk = require('./loginlock').passwordBlocked(D, 'u' + u.id, ip, { method: 'password' });
        if (_blk && _blk.blocked) { D.audit(String(u.username || '-').slice(0, 60), 'login_blocked_lock', 'users', String(u.id), { reason: _blk.reason }); return _deny(); }
      } catch (e) {}
    }
    if (!u || !u.hash || !D.checkPw(String(b.password || ''), u.salt, u.hash)) { noteFail(ip, un); try { D.audit(String(un || '-').slice(0, 60), 'login_fail', 'users', String(un || '').slice(0, 60), { via: 'mcp' }); } catch (e) {} return _deny(); }
    if (!userById(u.id)) { try { D.audit(String(u.username || '-').slice(0, 60), 'login_fail', 'users', String(u.id), { via: 'mcp', reason: 'not_allowed' }); } catch (e) {} return _deny(); }
    if (!u || !u.hash || !D.checkPw(String(b.password || ''), u.salt, u.hash)) { noteFail(ip, un); return HTML(res, 401, loginPage(b.ctx, cl.n, 'اسم المستخدم أو كلمة المرور غير صحيحة')); }
    if (!userById(u.id)) { try { D.audit(String(u.username || '-').slice(0, 60), 'login_fail', 'users', String(u.id), { via: 'mcp', reason: 'not_allowed' }); } catch (e) {} return _deny(); }
    if (EX.FEATURES.twofa && u.totp_enabled && !EX.check2fa(u, b.code)) { noteFail(ip, un); return HTML(res, 401, loginPage(b.ctx, cl.n, 'كود التحقق بخطوتين غير صحيح'));  }
    fails.delete(ip + '|' + un); D.audit(u.username, 'mcp_authorize', 'users', u.username, { client: cl.n });
    return back(res, c.ru, { code: sign({ t: 'code', uid: u.id, cid: c.cid, ru: c.ru, cc: c.cc, n: crypto.randomBytes(8).toString('hex'), exp: Date.now() + CODE_TTL }), state: c.st });
  }
  if (p === '/oauth/token' && method === 'POST') {
    const b = /json/.test(req.headers['content-type'] || '') ? JSON.parse(await rawBody(req) || '{}') : await form(req); const E = (code, d) => J(res, 400, { error: code, error_description: d });
    if (b.grant_type === 'authorization_code') {
      const c = unsign(b.code, 'code'); if (!c || c.cid !== b.client_id || c.ru !== b.redirect_uri) return E('invalid_grant', 'الكود غير صالح أو انتهى');
      if (usedNonce(c.n)) return E('invalid_grant', 'الكود استُخدم من قبل');
      const v = String(b.code_verifier || ''); if (!/^[A-Za-z0-9_\-.~]{43,128}$/.test(v) || crypto.createHash('sha256').update(v).digest('base64url') !== c.cc) return E('invalid_grant', 'فشل التحقق PKCE');
      const u = userById(c.uid); if (!u) return E('invalid_grant', 'الحساب غير متاح'); return J(res, 200, issueTokens(u, c.cid));
    }
    if (b.grant_type === 'refresh_token') {
      const r = unsign(b.refresh_token, 'rt'); if (!r || r.ep !== epoch()) return E('invalid_grant', 'توكن التجديد غير صالح'); const u = userById(r.uid); if (!u) return E('invalid_grant', 'الحساب غير متاح'); return J(res, 200, issueTokens(u, r.cid));
    }
    return E('unsupported_grant_type', 'نوع غير مدعوم');
  }
  return false;
}

// ---------- تنفيذ طلب GET على واجهة التطبيق (بنفس صلاحيات المستخدم) ----------
function callApi(dispatch, u, pathQ) {
  const tok = crypto.randomBytes(32).toString('hex'); D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(D.th(tok), u.id, Date.now() + 60e3);
  const req = Object.assign(new Readable({ read() { this.push(null); } }), { method: 'GET', url: pathQ, headers: { cookie: 'sid=' + tok, 'x-requested-with': 'app', host: 'internal' }, socket: { remoteAddress: '127.0.0.1' } });
  return new Promise((ok) => {
    const res = { status: 200, chunks: [], writeHead(s) { this.status = s; return this; }, setHeader() {}, write(c) { this.chunks.push(Buffer.from(c)); }, end(c) { if (c) this.chunks.push(Buffer.from(c)); let body = Buffer.concat(this.chunks).toString('utf8'); try { body = JSON.parse(body); } catch { /* نص */ } ok({ status: this.status, body }); } };
    Promise.resolve(dispatch(req, res)).catch(() => ok({ status: 500, body: { error: 'خطأ داخلي' } }));
  }).finally(() => { try { D.db.prepare('DELETE FROM sessions WHERE token=?').run(D.th(tok)); } catch { /* تتنضف لوحدها */ } });
}

// ---------- الأدوات (قراءة فقط) ----------
const ENT = () => Object.entries(M.entities).filter(([, d]) => !d.custom).map(([k]) => k);
const TOOLS = [
  { name: 'diziel_schema', description: 'يرجّع الجداول (الكيانات) التي يستطيع حسابك قراءتها في نظام ديزل، وأسماء حقولها وأنواعها. ابدأ به إن لم تكن تعرف أسماء الجداول أو الحقول.', inputSchema: { type: 'object', properties: { entity: { type: 'string', description: 'اسم جدول واحد لعرض حقوله بالتفصيل (اختياري)' } } } },
  { name: 'diziel_dashboard', description: 'لوحة الأرقام الرئيسية في ديزل (العمليات والمالية والـ CRM) حسب صلاحيات حسابك.', inputSchema: { type: 'object', properties: {} } },
  { name: 'diziel_list', description: 'قايمة سجلات جدول في ديزل (عملاء/موردين في parties، شاحنات trucks، سائقين drivers، عروض offers، عمليات operations، حسابات ledger...). يوجد بحث نصي (بيتجاهل الهمزات والتشكيل) وحد أقصى للنتايج.', inputSchema: { type: 'object', properties: { entity: { type: 'string', description: 'اسم الجدول، مثلاً operations' }, q: { type: 'string', description: 'كلمة بحث في كل الحقول (اختياري)' }, filters: { type: 'object', description: 'تطابق تام على حقل: {"status":"جاري التنفيذ"} (اختياري)', additionalProperties: { type: ['string', 'number', 'boolean'] } }, fields: { type: 'array', items: { type: 'string' }, description: 'الحقول المطلوبة فقط، لتقليل الحجم (اختياري)' }, limit: { type: 'integer', minimum: 1, maximum: 100, description: 'افتراضي 20' } }, required: ['entity'] } },
  { name: 'diziel_get', description: 'سجل واحد بالكود (مثلاً OP-0012 أو TR-001) بكل حقوله المسموح لك بيها.', inputSchema: { type: 'object', properties: { entity: { type: 'string' }, code: { type: 'string' } }, required: ['entity', 'code'] } },
  { name: 'diziel_operation_events', description: 'مراحل رحلة (عملية) واحدة بالترتيب الزمني: فتح، تحميل، في الطريق، تسليم، موافقات، مستندات.', inputSchema: { type: 'object', properties: { code: { type: 'string', description: 'كود العملية' } }, required: ['code'] } },
];
for (const t of TOOLS) t.annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const textOut = (v, isError) => { let s = typeof v === 'string' ? v : JSON.stringify(v, null, 1); if (s.length > MAX_TEXT) s = s.slice(0, MAX_TEXT) + '\n... (اتقطع الرد لطوله: حدّد limit أو fields أو q)'; return { content: [{ type: 'text', text: s }], isError: !!isError }; };
const apiErr = (r) => textOut((r.body && r.body.error) || ('خطأ ' + r.status), true);
const okEnt = (e) => (typeof e === 'string' && ENT().includes(e));

async function runTool(name, a, u, dispatch) {
  a = a && typeof a === 'object' ? a : {};
  if (name === 'diziel_dashboard') { const r = await callApi(dispatch, u, '/api/dashboard'); return r.status === 200 ? textOut(r.body) : apiErr(r); }
  if (name === 'diziel_schema') {
    const r = await callApi(dispatch, u, '/api/meta'); if (r.status !== 200) return apiErr(r); const ents = r.body.entities || {};
    if (a.entity) { const e = ents[a.entity]; if (!e) return textOut('الجدول غير موجود أو غير مسموح لحسابك: ' + a.entity, true); return textOut({ entity: a.entity, title: e.title, fields: e.fields.map(f => ({ k: f.k, label: f.l, type: f.t, ref: f.ref || undefined, options: Array.isArray(f.opts) ? f.opts : undefined, computed: f.computed || undefined })) }); }
    return textOut({ user: { name: r.body.user.name, role: r.body.user.role_name }, entities: Object.fromEntries(Object.entries(ents).map(([k, e]) => [k, { title: e.title, fields: e.fields.map(f => f.k) }])) });
  }
  if (name === 'diziel_list' || name === 'diziel_get') {
    if (!okEnt(a.entity)) return textOut('اسم الجدول غير صحيح. استخدم diziel_schema لمعرفة الجداول المتاحة.', true);
    if (name === 'diziel_get') { if (!/^[\w\-]{1,40}$/.test(String(a.code || ''))) return textOut('الكود غير صالح', true); const r = await callApi(dispatch, u, `/api/${a.entity}/${encodeURIComponent(a.code)}`); return r.status === 200 ? textOut(r.body) : apiErr(r); }
    const r = await callApi(dispatch, u, `/api/${a.entity}`); if (r.status !== 200) return apiErr(r); if (!Array.isArray(r.body)) return textOut('رد غير متوقع', true);
    let rows = r.body; const q = norm(a.q || '');
    if (a.filters && typeof a.filters === 'object') for (const [k, v] of Object.entries(a.filters)) rows = rows.filter(x => String(x[k] ?? '') === String(v));
    if (q) rows = rows.filter(x => norm(Object.values(x).map(v => (v == null || typeof v === 'object' ? '' : String(v))).join(' ')).includes(q));
    const total = rows.length, limit = Math.min(100, Math.max(1, parseInt(a.limit, 10) || 20)); rows = rows.slice(0, limit);
    if (Array.isArray(a.fields) && a.fields.length) { const keep = new Set(a.fields.map(String).concat(['code'])); rows = rows.map(x => Object.fromEntries(Object.entries(x).filter(([k]) => keep.has(k)))); }
    return textOut({ entity: a.entity, total, returned: rows.length, rows });
  }
  if (name === 'diziel_operation_events') { if (!/^[\w\-]{1,40}$/.test(String(a.code || ''))) return textOut('الكود غير صالح', true); const r = await callApi(dispatch, u, `/api/operations/${encodeURIComponent(a.code)}/events`); return r.status === 200 ? textOut(r.body) : apiErr(r); }
  return textOut('أداة غير معروفة: ' + name, true);
}

// ---------- MCP (Streamable HTTP، رد JSON) ----------
const rpcErr = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
async function handleRpc(m, u, dispatch) {
  if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return rpcErr(m && m.id, -32600, 'طلب غير صالح');
  const id = m.id, isNote = id === undefined || id === null;
  switch (m.method) {
    case 'initialize': { const want = m.params && m.params.protocolVersion; return { jsonrpc: '2.0', id, result: { protocolVersion: PROTOCOLS.includes(want) ? want : PROTOCOLS[0], capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'diziel', title: 'ديزل', version: '1.0.0' }, instructions: 'نظام ديزل لإدارة النقل البري. كل الأدوات قراءة فقط وبصلاحيات المستخدم. ابدأ بـ diziel_schema لمعرفة الجداول والحقول. الأسعار والأرقام المالية بالجنيه المصري ما لم يُذكر غير ذلك.' } }; }
    case 'ping': return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list': return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
    case 'tools/call': { const p = m.params || {}; if (!TOOLS.some(t => t.name === p.name)) return rpcErr(id, -32602, 'أداة غير معروفة'); let out; try { out = await runTool(p.name, p.arguments, u, dispatch); } catch (e) { console.error('mcp tool', e); out = textOut('خطأ داخلي', true); } return { jsonrpc: '2.0', id, result: out }; }
    default: return isNote ? null : rpcErr(id, -32601, 'طريقة غير مدعومة');
  }
}
async function mcp(ctx) {
  const { req, res, dispatch } = ctx; const o = origin(req);
  const hdr = req.headers.origin; if (hdr && !ORIGINS.some(r => r.test(hdr))) return J(res, 403, { error: 'origin غير مسموح' });
  const auth = /^Bearer (.+)$/.exec(req.headers.authorization || ''); const t = auth && unsign(auth[1], 'at'); const u = t && t.ep === epoch() ? userById(t.uid) : null;
  if (!u) return J(res, 401, { error: 'unauthorized' }, { 'WWW-Authenticate': `Bearer resource_metadata="${o}/.well-known/oauth-protected-resource", scope="${SCOPE}"` });
  if (req.method !== 'POST') return J(res, 405, { error: 'POST فقط' }, { Allow: 'POST' });
  let body; try { body = JSON.parse(await rawBody(req, 1e6) || 'null'); } catch { return J(res, 400, rpcErr(null, -32700, 'JSON غير صالح')); }
  if (Array.isArray(body)) { const out = (await Promise.all(body.map(m => handleRpc(m, u, dispatch)))).filter(Boolean); return out.length ? J(res, 200, out) : (res.writeHead(202), res.end()); }
  const r = await handleRpc(body, u, dispatch); if (!r) { res.writeHead(202, { 'Cache-Control': 'no-store' }); return res.end(); } return J(res, 200, r);
}

// ---------- نقطة الدخول من server.js ----------
async function route(ctx) {
  const { req, res, url } = ctx; const p = url.pathname;
  if (p === '/mcp' || p === '/mcp/') return (await mcp(ctx), true);
  if (/^\/\.well-known\/oauth-protected-resource(\/mcp)?$/.test(p)) return (J(res, 200, { resource: origin(req) + '/mcp', authorization_servers: [origin(req)], scopes_supported: [SCOPE], bearer_methods_supported: ['header'], resource_name: 'ديزل' }), true);
  if (/^\/\.well-known\/(oauth-authorization-server|openid-configuration)(\/mcp)?$/.test(p)) return (J(res, 200, metadata(req)), true);
  if (p.startsWith('/oauth/')) { const r = await oauth(ctx); if (r === false) { J(res, 404, { error: 'غير موجود' }); } return true; }
  return false;
}
module.exports = { route, TOOLS, _sign: sign, _unsign: unsign, ensureKey };
