'use strict';
// public-api.js — الـ API الخارجي v1 لديزل + إدارة مفاتيحه من الداشبورد.
// - مفتاح لكل نظام/عميل: يُخزن مهشّمًا (SHA-256)، يظهر مرة واحدة عند الإنشاء، إلغاء فوري، تسجيل آخر استخدام.
// - صلاحيات (scopes) لكل مفتاح، وحد استخدام (افتراضي 60/دقيقة)، وقائمة IP اختيارية، وتاريخ انتهاء اختياري.
// - مفتاح مورد (side=supplier) يُعمل «بانتظار الموافقة» ولا يعمل إلا بعد اعتماد المالك (قرار محمد).
// - عزل كامل: المسار هذا /api/v1/* فقط وبمصادقة مفتاح فقط — لا جلسات عليه، ومفتاح خارجي على أي مسار داخلي = 401.
// - كل استعلام بيتصفّى على مستوى الـ SQL بشركة المفتاح وجانبه:
//   عميل → offers.client = شركة المفتاح، مورد → supplier_snap أو supplier الشاحنة الحالي.
//   (client/supplier على النقلة أعمدة محسوبة من أمر العمل والشاحنة، لا أعمدة مخزنة — لذلك الـjoins تحت.)
// - سجل تدقيق لكل طلب في api_audit (مين، أنهي مفتاح، أنهي endpoint، النتيجة، الـ IP، request id).
// - Webhooks بتوقيع HMAC-SHA256 وإعادة محاولة: shipment.created / shipment.status_changed / bol.issued.
const crypto = require('node:crypto');
const D = require('./db');
const M = require('./meta');

const KEY_PREFIX = 'dzk_';
const SCOPES = ['read:shipments', 'write:shipments', 'read:bols', 'read:payments', 'read:lookups', 'write:builds', 'read:partners'];   // WP-27: read:partners = حصة الشريك ومستحقاته وأداءه على أعماله   // 2026-12-15: write:builds = رفع ملفات التطبيقات
const EVENTS = ['shipment.created', 'shipment.status_changed', 'bol.issued'];
const OP_STATUS = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً', 'ملغاة'];
// الانتقالات المسموحة لمفتاح خارجي على شحناته: خطوة للأمام بس، والإلغاء قبل بدء التنفيذ بس
const NEXT = { 'جاري التنفيذ': ['تم التحميل', 'ملغاة'], 'تم التحميل': ['في الطريق'], 'في الطريق': ['تم التسليم'] };
const CLIENT_TX = ['فاتورة عميل', 'تحصيل من عميل', 'خصم ضريبي من عميل'];
const SUPPLIER_TX = ['فاتورة مورد', 'سداد لمورد', 'خصم ضريبي على مورد'];
const DEFAULT_RATE = 60;   // قرار محمد: 60 طلب في الدقيقة لكل مفتاح
const MAX_PAGE = 100;

const OP_LIST = ['code', 'offer', 'client', 'client_name', 'supplier', 'supplier_name', 'from_place', 'to_place', 'cargo', 'tons', 'status', 'start_date', 'delivery_date', 'plate', 'driver_name', 'created_at'];
const OP_BASE = OP_LIST.concat(['trailer_code', 'bill_cycle', 'on_time', 'notes', 'updated_at']);
const LEDGER_OUT = ['code', 'date', 'type', 'state', 'party', 'party_name', 'operation', 'offer', 'doc_no', 'net', 'currency', 'vat', 'total', 'invoice', 'payment', 'method', 'ref_no', 'due'];
// الـjoin الموحّد: النقلة + أمر الشغل (العميل والتحميل والتسليم) + الشاحنة (المورد واللوحة) + السائق
const OP_JOIN = `FROM operations o LEFT JOIN offers f ON f.code=o.offer LEFT JOIN parties pc ON pc.code=f.client LEFT JOIN trucks t ON t.code=o.truck LEFT JOIN parties ps ON ps.code=COALESCE(NULLIF(o.supplier_snap,''), t.supplier) LEFT JOIN drivers d ON d.code=o.driver`;   // TEST-FILTER: جزء JOIN ليس استعلامًا — الفلتر متطبق في شروط WHERE عند نداءاته الأربعة
const OP_SEL = `SELECT o.*, f.client AS client, pc.name AS client_name, f.from_place AS from_place, f.to_place AS to_place, COALESCE(NULLIF(o.supplier_snap,''), t.supplier) AS supplier, ps.name AS supplier_name, t.head_plate AS plate, d.name AS driver_name ${OP_JOIN}`;
const sideCond = (row) => row.side === 'supplier' ? "COALESCE(NULLIF(o.supplier_snap,''), t.supplier)=?" : 'f.client=?';

function ensureTables() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS api_keys (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, prefix TEXT NOT NULL, hash TEXT UNIQUE NOT NULL, side TEXT NOT NULL DEFAULT 'client', party TEXT NOT NULL, scopes TEXT NOT NULL DEFAULT '[]', rate_limit INTEGER, ip_allow TEXT, status TEXT NOT NULL DEFAULT 'active', approved_by TEXT, approved_at TEXT, expires_at TEXT, revoked_at TEXT, revoked_by TEXT, created_at TEXT NOT NULL, created_by TEXT, last_used_at TEXT, use_count INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS api_audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, key_id INTEGER, key_name TEXT, endpoint TEXT, method TEXT, status INTEGER, latency_ms INTEGER, ip TEXT, request_id TEXT, detail TEXT);
    CREATE INDEX IF NOT EXISTS api_audit_k ON api_audit(key_id, id);
    CREATE TABLE IF NOT EXISTS api_idem (key_id INTEGER NOT NULL, idem_key TEXT NOT NULL, endpoint TEXT, response TEXT, at TEXT, PRIMARY KEY (key_id, idem_key));
    CREATE TABLE IF NOT EXISTS api_hooks (id INTEGER PRIMARY KEY AUTOINCREMENT, key_id INTEGER NOT NULL, url TEXT NOT NULL, secret TEXT NOT NULL, events TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, created_by TEXT, last_at TEXT, last_status INTEGER, last_error TEXT, fails INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS api_hook_log (id INTEGER PRIMARY KEY AUTOINCREMENT, hook INTEGER NOT NULL, event TEXT, at TEXT, status INTEGER, attempts INTEGER, error TEXT, duration_ms INTEGER);
    CREATE INDEX IF NOT EXISTS api_hook_log_h ON api_hook_log(hook, id);`);
}
ensureTables();

// ---------- helpers ----------
const hashKey = (k) => crypto.createHash('sha256').update(String(k)).digest('hex');
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const pick = (row, cols) => Object.fromEntries(cols.map(c => [c, row[c] ?? null]));
const RL = new Map();   // rate limit في الذاكرة: key_id|minute → count
function rateHit(keyId, max) {
  const win = Math.floor(Date.now() / 60000); const k = keyId + '|' + win;
  const n = (RL.get(k) || 0) + 1; RL.set(k, n);
  if (RL.size > 2000) for (const kk of RL.keys()) if (!kk.endsWith('|' + win)) RL.delete(kk);
  return n > max;
}
function auditApi(row) { try { D.db.prepare('INSERT INTO api_audit(at,key_id,key_name,endpoint,method,status,latency_ms,ip,request_id,detail) VALUES(?,?,?,?,?,?,?,?,?,?)').run(row.at, row.key_id ?? null, row.key_name ?? null, row.endpoint || '', row.method || '', row.status ?? null, row.latency_ms ?? null, row.ip || '', row.request_id || '', row.detail ? clip(row.detail, 300) : null); } catch {} }
function findKey(raw) {
  if (!raw) return null;
  return D.db.prepare('SELECT * FROM api_keys WHERE hash=?').get(hashKey(raw)) || null;
}
function keyUsable(row, ip) {
  if (!row) return { err: 401, msg: 'مفتاح غير صالح' };
  if (row.status === 'revoked') return { err: 401, msg: 'المفتاح ملغي' };
  if (row.status !== 'active') return { err: 403, msg: 'المفتاح بانتظار اعتماد المالك' };
  if (row.expires_at && String(row.expires_at) < D.now()) return { err: 401, msg: 'المفتاح منتهي الصلاحية' };
  if (row.ip_allow) { const ok = String(row.ip_allow).split(',').map(x => x.trim()).filter(Boolean).includes(ip); if (!ok) return { err: 403, msg: 'هذا الـIP غير مسموح له بهذا المفتاح' }; }
  return null;
}
const hasScope = (row, s) => { try { return (JSON.parse(row.scopes) || []).includes(s); } catch { return false; } };
function touchKey(row) { try { D.db.prepare('UPDATE api_keys SET last_used_at=?, use_count=use_count+1 WHERE id=?').run(D.now(), row.id); } catch {} }
function opOut(row, side) {
  const out = pick(row, OP_BASE);
  if (side === 'client') { out.price = (require('./compute').clientTotal(row) ?? null); out.currency = row.c_cur || 'جنيه'; }   // EX-000037
  else { out.price = (require('./compute').supplierTotal(row) ?? null); out.currency = row.s_cur || 'جنيه'; }   // EX-000032
  return out;
}

// ---------- webhooks ----------
function emit(event, parties, payload) {
  try {
    const codes = [parties && parties.client, parties && parties.supplier].filter(Boolean).map(String);
    if (!codes.length) return;
    const hooks = D.db.prepare("SELECT h.*, k.party, k.status AS kstatus FROM api_hooks h JOIN api_keys k ON k.id=h.key_id WHERE h.active=1 AND k.status='active'").all()
      .filter(h => codes.includes(String(h.party)) && (JSON.parse(h.events || '[]')).includes(event));
    for (const hk of hooks) deliver(hk, event, payload, 1);
  } catch (e) { /* الإشعار الخارجي ما يعطّلش الطلب */ }
}
function deliver(hook, event, payload, attempt) {
  const body = JSON.stringify({ event, at: D.now(), data: payload });
  const t = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', hook.secret).update(t + '.' + body).digest('hex');
  const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 10000);
  const started = Date.now();
  fetch(hook.url, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Diziel-Event': event, 'X-Diziel-Signature': `t=${t},v1=${sig}` }, body, signal: ac.signal })
    .then(r => { clearTimeout(to); const ok = r.status >= 200 && r.status < 300; logHook(hook, event, r.status, attempt, ok ? null : 'HTTP ' + r.status, Date.now() - started); if (!ok && attempt < 5) setTimeout(() => deliver(hook, event, payload, attempt + 1), attempt * 300000).unref(); })
    .catch(e => { clearTimeout(to); logHook(hook, event, 0, attempt, String(e && e.message || e).slice(0, 200), Date.now() - started); if (attempt < 5) setTimeout(() => deliver(hook, event, payload, attempt + 1), attempt * 300000).unref(); });
}
function logHook(hook, event, status, attempt, err, ms) {
  try {
    if (attempt === 1 || !err || attempt >= 5) D.db.prepare('INSERT INTO api_hook_log(hook,event,at,status,attempts,error,duration_ms) VALUES(?,?,?,?,?,?,?)').run(hook.id, event, D.now(), status, attempt, err, ms);
    D.db.prepare('UPDATE api_hooks SET last_at=?, last_status=?, last_error=?, fails=? WHERE id=?').run(D.now(), status, err, err ? (hook.fails || 0) + 1 : 0, hook.id);
  } catch {}
}

// ---------- OpenAPI ----------
function openapi(host) {
  const sec = [{ ApiKey: [] }]; const j = (d) => ({ description: d });
  return { openapi: '3.0.3', info: { title: 'Diziel External API', version: '1.0.0', description: 'API خارجي للربط مع أنظمة ERP والتطبيقات. المصادقة بمفتاح API في هيدر X-API-Key أو Authorization: Bearer. كل البيانات متصفّاة بشركة المفتاح.' }, servers: [{ url: host + '/api/v1' }],
    components: { securitySchemes: { ApiKey: { type: 'apiKey', in: 'header', name: 'X-API-Key' } } },
    paths: {
      '/lookups': { get: Object.assign(j('بيانات مرجعية: حالات النقلة وحالات العرض وأنواع الشاحنات والبضائع'), { security: sec }) },
      '/shipments': { get: Object.assign(j('قايمة الشحنات (النقلات) بتصفية الشركة — فلاتر: status, from, to, cursor, limit'), { security: sec }), post: Object.assign(j('إنشاء شحنة (أمر شغل + نقلة) — يتطلب scope write:shipments وهيدر Idempotency-Key'), { security: sec }) },
      '/shipments/{code}': { get: Object.assign(j('تفاصيل شحنة بالسعر بعملة جانب المفتاح'), { security: sec }) },
      '/shipments/{code}/status': { patch: Object.assign(j('تحديث حالة شحنة (للأمام خطوة، أو إلغاء قبل التنفيذ)'), { security: sec }) },
      '/bols': { get: Object.assign(j('قايمة البوالص'), { security: sec }) },
      '/bols/{bol_no}': { get: Object.assign(j('تفاصيل بوليصة (الأرقام المالية متصفّاة بجانب المفتاح)'), { security: sec }) },
      '/bols/{bol_no}/print': { get: Object.assign(j('نسخة الطباعة HTML للبوليصة'), { security: sec }) },
      '/payments': { get: Object.assign(j('المدفوعات/القيود المالية للشركة — قراءة بس'), { security: sec }) },
      '/partner/summary': { get: Object.assign(j('ملخص الشريك: حصته، مستحقاته، توزيعات الشهور، وأداؤه على الأعمال المرتبطة بطرفه — يتطلب scope read:partners'), { security: sec }) },   // WP-27: تبادل بيانات الشريك
      '/openapi.json': { get: Object.assign(j('هذا الملف'), { security: sec }) },
    } };
}

// ---------- route ----------
async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf, HttpErr, ip }) {

  // ===== إدارة المفاتيح من الداشبورد (جلسة أدمن/تنفيذي) =====
  if (p[0] === 'apikeys') {
    if (!u) throw new HttpErr(401, 'سجّل الدخول');
    // 2026-12-15: حماية CSRF للكوكي فقط — طلب بمفتاح API (X-API-Key/Bearer) لا يُرسَل بكوكي فلا يحتاج الهيدر
    if (method !== 'GET' && req.headers['x-requested-with'] !== 'app' && !req.headers['x-api-key'] && !req.headers['authorization']) throw forbid('طلب غير صالح');
    if (!['admin', 'executive'].includes(u.role)) throw forbid('إدارة مفاتيح الـAPI للإدارة فقط');
    const isOwner = require('./backupx').isOwner(u);
    const checkPw = (b) => { const r = D.db.prepare('SELECT salt,hash FROM users WHERE id=?').get(u.id); if (!b || !D.checkPw(String(b.account_password || ''), r.salt, r.hash)) throw forbid('كلمة مرور الحساب غير صحيحة'); };

    if (method === 'GET' && !p[1]) {
      const keys = D.db.prepare('SELECT id,name,prefix,side,party,scopes,rate_limit,ip_allow,status,approved_by,approved_at,expires_at,revoked_at,created_at,created_by,last_used_at,use_count FROM api_keys ORDER BY id DESC').all()
        .map(k => Object.assign({}, k, { scopes: JSON.parse(k.scopes || '[]'), party_name: (D.getRow('parties', k.party) || {}).name || '' }));
      const hooks = D.db.prepare('SELECT id,key_id,url,events,active,created_at,last_at,last_status,last_error,fails FROM api_hooks ORDER BY id DESC').all().map(h => Object.assign({}, h, { events: JSON.parse(h.events || '[]') }));
      return send(res, 200, { keys, hooks, scopes: SCOPES, events: EVENTS, default_rate: DEFAULT_RATE }), true;
    }
    if (method === 'POST' && !p[1]) {
      const b = await readBody(req); checkPw(b);
      const name = clip(b.name, 80); if (name.length < 2) throw bad('اكتب اسم للمفتاح (النظام أو العميل).');
      const party = clip(b.party, 20); const prow = party ? D.getRow('parties', party) : null;
      if (!prow) throw bad('اختار شركة (طرف) موجودة — المفتاح يشوف بياناتها بس.');
      const side = b.side === 'supplier' ? 'supplier' : 'client';
      const scopes = (Array.isArray(b.scopes) ? b.scopes : []).filter(s => SCOPES.includes(s));
      if (!scopes.length) throw bad('اختار صلاحية واحدة على الأقل.');
      const rl = b.rate_limit == null || b.rate_limit === '' ? DEFAULT_RATE : Math.min(600, Math.max(1, +b.rate_limit || DEFAULT_RATE));
      const ipAllow = clip(b.ip_allow, 500) || null;
      const exp = /^\d{4}-\d{2}-\d{2}/.test(String(b.expires_at || '')) ? String(b.expires_at).slice(0, 10) : null;
      // قرار محمد: مفتاح المورد يتفعّل بموافقة صريحة من المالك — يتعمل «بانتظار الاعتماد»
      const status = side === 'supplier' ? 'pending' : 'active';   // قرار محمد: مفتاح المورد لا يعمل إلا بموافقة صريحة من المالك كل مرة — حتى لو الذي أنشأه هو المالك
      const raw = KEY_PREFIX + crypto.randomBytes(24).toString('base64url');
      const info = D.db.prepare('INSERT INTO api_keys(name,prefix,hash,side,party,scopes,rate_limit,ip_allow,status,expires_at,created_at,created_by,approved_by,approved_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(name, raw.slice(0, 12), hashKey(raw), side, party, JSON.stringify(scopes), rl, ipAllow, status, exp, D.now(), u.username, status === 'active' ? u.username : null, status === 'active' ? D.now() : null);
      D.audit(u.username, 'apikey_create', 'api_keys', name, { party, side, scopes, status });
      return send(res, 200, { id: info.lastInsertRowid, key: raw, status, hint: 'هذا المفتاح يظهر مرة واحدة فقط — احفظه في مكان آمن.' }), true;
    }
    if (method === 'POST' && p[1] === 'approve' && p[2]) {
      if (!isOwner) throw forbid('اعتماد مفاتيح الموردين للمالك فقط');
      const b = await readBody(req); checkPw(b);
      const r = D.db.prepare("UPDATE api_keys SET status='active', approved_by=?, approved_at=? WHERE id=? AND status='pending'").run(u.username, D.now(), +p[2]);
      if (!r.changes) throw bad('المفتاح ليس بانتظار الاعتماد.');
      D.audit(u.username, 'apikey_approve', 'api_keys', p[2], {});
      return send(res, 200, { ok: true }), true;
    }
    if (method === 'POST' && p[1] === 'revoke' && p[2]) {
      const b = await readBody(req); checkPw(b);
      const r = D.db.prepare("UPDATE api_keys SET status='revoked', revoked_at=?, revoked_by=? WHERE id=? AND status!='revoked'").run(D.now(), u.username, +p[2]);
      if (!r.changes) throw nf('المفتاح غير موجود أو ملغي أصلًا');
      D.audit(u.username, 'apikey_revoke', 'api_keys', p[2], {});
      return send(res, 200, { ok: true }), true;
    }
    if (method === 'GET' && p[1] === 'hooks') {
      const hooks = D.db.prepare('SELECT id,key_id,url,events,active,created_at,last_at,last_status,last_error,fails FROM api_hooks ORDER BY id DESC').all().map(h => Object.assign({}, h, { events: JSON.parse(h.events || '[]') }));
      return send(res, 200, { hooks }), true;
    }
    if (method === 'POST' && p[1] === 'hooks' && p[2] && p[2] !== 'toggle') {
      const b = await readBody(req);
      const krow = D.db.prepare('SELECT * FROM api_keys WHERE id=?').get(+p[2]); if (!krow) throw nf('المفتاح غير موجود');
      const hurl = clip(b.url, 300); if (!/^https:\/\/.+\..+/.test(hurl)) throw bad('رابط الـwebhook لازم يكون HTTPS.');
      const evs = (Array.isArray(b.events) ? b.events : []).filter(e => EVENTS.includes(e)); if (!evs.length) throw bad('اختار حدث واحد على الأقل.');
      const secret = 'whs_' + crypto.randomBytes(24).toString('base64url');
      const info = D.db.prepare('INSERT INTO api_hooks(key_id,url,secret,events,active,created_at,created_by) VALUES(?,?,?,?,1,?,?)').run(krow.id, hurl, secret, JSON.stringify(evs), D.now(), u.username);
      D.audit(u.username, 'apihook_create', 'api_hooks', hurl, { key: krow.name, events: evs });
      return send(res, 200, { id: info.lastInsertRowid, secret, hint: 'هذا السر يظهر مرة واحدة فقط — يُستخدم للتحقق من توقيع X-Diziel-Signature.' }), true;
    }
    if (method === 'POST' && p[1] === 'hooks' && p[2] === 'toggle' && p[3]) {
      const hk = D.db.prepare('SELECT * FROM api_hooks WHERE id=?').get(+p[3]); if (!hk) throw nf();
      D.db.prepare('UPDATE api_hooks SET active=? WHERE id=?').run(hk.active ? 0 : 1, hk.id);
      D.audit(u.username, 'apihook_toggle', 'api_hooks', hk.url, { active: hk.active ? 0 : 1 });
      return send(res, 200, { ok: true, active: hk.active ? 0 : 1 }), true;
    }
    if (method === 'GET' && p[1] === 'audit') {
      const rows = D.db.prepare('SELECT * FROM api_audit ORDER BY id DESC LIMIT 300').all();
      return send(res, 200, { rows }), true;
    }
    throw nf();
  }

  // ===== الـ API الخارجي نفسه =====
  if (p[0] !== 'v1') return false;
  const t0 = Date.now(); const requestId = crypto.randomUUID();
  const endpoint = p.slice(0, 3).join('/');
  const done = (status, body, headers) => { auditApi({ at: D.now(), key_id: res._apiKey ? res._apiKey.id : null, key_name: res._apiKey ? res._apiKey.name : null, endpoint, method, status, latency_ms: Date.now() - t0, ip, request_id: requestId, detail: body && body.error ? String(body.error) : null }); return send(res, status, body, Object.assign({ 'X-Request-Id': requestId }, headers || {})); };
  const kauth = (scope) => {
    const h = req.headers['x-api-key'] || String(req.headers['authorization'] || '').replace(/^Bearer\s+/i, '');
    const row = findKey(h); const unusable = keyUsable(row, ip);
    if (unusable) throw new HttpErr(unusable.err, unusable.msg);
    if (scope && !hasScope(row, scope)) throw new HttpErr(403, 'هذا المفتاح لا يتضمن هذه الصلاحية (' + scope + ')');
    if (rateHit(row.id, row.rate_limit || DEFAULT_RATE)) throw new HttpErr(429, 'طلبات كتير في وقت قصير. استنى دقيقة.');
    res._apiKey = row; touchKey(row);
    return row;
  };

  try {
    if (method === 'GET' && p[1] === 'openapi.json') { kauth(null); return done(200, openapi('https://' + String(req.headers.host || 'test.diziel.app'))), true; }

    if (p[1] === 'apps' && p[2] === 'file' && method === 'POST') {   // /api/v1/apps/file
      // ٢٠٢٦-١٢-٣١ (قرار محمد عبر Main): مفيش رفع ملفات تطبيقات — التوزيع على Google Play بس.
      kauth('write:builds');
      throw new HttpErr(410, 'رفع ملفات التطبيقات اتوقف — التطبيقات بتتنشر على Google Play.');
    }
    if (method === 'GET' && p[1] === 'lookups') {
      kauth('read:lookups');
      const S = D.getSettings(); const cargo = D.db.prepare('SELECT code,name_ar,name_en FROM cargo_types WHERE active=1 ORDER BY sort,id').all();
      return done(200, { operation_statuses: OP_STATUS, offer_statuses: ['جديد', 'قيد التسعير', 'مرسل للعميل', 'تفاوض', 'تم الاتفاق', 'مرفوض', 'ملغي'], truck_types: (S.lists && S.lists.truck_types) || [], truck_type_specs: (S.lists && S.lists.truck_type_specs) || require('./meta').DEFAULT_LISTS.truck_type_specs || {}, cargo_types: cargo, payment_types_client: CLIENT_TX, payment_types_supplier: SUPPLIER_TX }), true;
    }

    if (p[1] === 'shipments' && method === 'GET' && !p[2]) {
      const k = kauth('read:shipments');
      const sp = url.searchParams; const limit = Math.min(MAX_PAGE, Math.max(1, +sp.get('limit') || 50)); const cursor = +sp.get('cursor') || 0;
      const cond = [sideCond(k), 'o.id>?']; const args = [k.party, cursor];
      const st = clip(sp.get('status'), 30); if (st) { cond.push('o.status=?'); args.push(st); }
      const from = clip(sp.get('from'), 10); if (/^\d{4}-\d{2}-\d{2}$/.test(from)) { cond.push('o.start_date>=?'); args.push(from); }
      const to = clip(sp.get('to'), 10); if (/^\d{4}-\d{2}-\d{2}$/.test(to)) { cond.push('o.start_date<=?'); args.push(to); }
      const rows = D.db.prepare(`${OP_SEL} WHERE ${cond.join(' AND ')}${D.noTest('operations', 'o')} ORDER BY o.id LIMIT ?`).all(...args, limit + 1);
      const page = rows.slice(0, limit);
      return done(200, { shipments: page.map(r => pick(r, OP_LIST)), next_cursor: rows.length > limit ? page[page.length - 1].id : null }), true;
    }

    if (p[1] === 'shipments' && method === 'POST' && !p[2]) {
      const k = kauth('write:shipments'); if (k.side !== 'client') throw new HttpErr(403, 'إنشاء الشحنات لمفاتيح العملاء بس في v1');
      const idem = clip(req.headers['idempotency-key'], 120); if (!idem) throw bad('هيدر Idempotency-Key مطلوب لأي عملية إنشاء.');
      const prev = D.db.prepare('SELECT response FROM api_idem WHERE key_id=? AND idem_key=?').get(k.id, idem);
      if (prev) return done(200, JSON.parse(prev.response), { 'X-Idempotent-Replay': '1' }), true;
      const b = await readBody(req, 50000);
      const from = clip(b.from_place, 80), to = clip(b.to_place, 80);
      if (from.length < 2 || to.length < 2) throw bad('اكتب نقطة التحميل ووجهة التسليم.');
      const tons = b.tons == null || b.tons === '' ? null : +b.tons; if (tons !== null && !(tons > 0 && tons < 1000)) throw bad('الحمولة بالطن: رقم صحيح.');
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.start_date || '')) ? b.start_date : D.now().slice(0, 10);
      // API-TRIP-NEEDS-TRUCK (٣١ ديسمبر ٢٠٢٦، قرار main): مفيش نقلة «جارية» من غير عربية وسواق.
      // كان الـinsert بينشئ عملية بحالة «جاري التنفيذ» من غير truck/driver — بتظهر في عدّاد النقلات
      // الجارية وفي الرادار ومش على أي عربية، ومرحلة الإسناد (٤) عمرها ما بتتسجل.
      const _truck = clip(b.truck || b.truck_code, 40).trim();
      const _driver = clip(b.driver || b.driver_code, 40).trim();
      if (!_truck) throw bad('رقم/كود العربية (truck) مطلوب — مفيش شحنة من غير عربية.');
      if (!_driver) throw bad('كود السواق (driver) مطلوب — مفيش شحنة من غير سواق.');
      { const _t = D.db.prepare('SELECT code,status FROM trucks WHERE code=?').get(_truck);
        if (!_t) throw bad('العربية ' + _truck + ' مش موجودة في الأسطول.');
        const _d = D.db.prepare('SELECT code,status FROM drivers WHERE code=?').get(_driver);
        if (!_d) throw bad('السواق ' + _driver + ' مش موجود في السواقين.'); }
      require('./createguard').guard(k.party, { username: 'api:' + k.name }, b || {}, { value: 0, where: 'public-api.shipments' });   // CREATE-GUARD-PATHS: قبل أي كتابة
      // أمر شغل (عرض) بحالة «جديد» + نقلة مرتبطة «جاري التنفيذ» — نفس مسار التحويل الداخلي
      const offerCode = D.insert('offers', { date, client: k.party, from_place: from, to_place: to, cargo: clip(b.cargo, 120) || null, tons, status: 'جديد', notes: clip(b.notes, 300) || null, source: 'api' }, 'api:' + k.name);
      // 2026-12-21 (تدقيق): حجز الائتمان على طلبات API — الوضع off افتراضي، فمفيش أي تغيير في السلوك لحد ما يتفتح.
      { const _chm = require('./warngate').mode('credithold');
        if (_chm !== 'off') {
          try {
            const CH = require('./credit-holds'); CH.ensure();
            // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
            const _of = D.db.prepare('SELECT * FROM offers WHERE code=?').get(offerCode);
            const _amt = require('./credit-gate').orderValue(_of);
            CH.insert({ offer: offerCode, party: k.party, amount: _amt, pickup: b.pickup_date || date, createdAt: D.now(), settings: D.getSettings() }, 'api:' + k.name);
          } catch (e) {
            if (_chm === 'block') throw new HttpErr(402, String((e && e.message) || e));
            try { D.audit('api:' + k.name, 'credit_hold_would_reject', 'offers', offerCode, { error: String((e && e.message) || e).slice(0, 160) }); } catch (e2) { }
          }
        } }
      const opCode = D.insert('operations', { offer: offerCode, truck: _truck, driver: _driver, start_date: date, delivery_date: /^\d{4}-\d{2}-\d{2}$/.test(String(b.delivery_date || '')) ? b.delivery_date : null, cargo: clip(b.cargo, 120) || null, tons, status: 'جاري التنفيذ', notes: clip(b.notes, 300) || null, source: 'api' }, 'api:' + k.name);
      try { require('./stages').rec(opCode, 1, { user: 'api:' + k.name, role: 'api', reason: 'إنشاء نقلة من الـAPI' }); } catch (e) {}
      const resp = { code: opCode, offer: offerCode, status: 'جاري التنفيذ' };
      D.db.prepare('INSERT INTO api_idem(key_id,idem_key,endpoint,response,at) VALUES(?,?,?,?,?)').run(k.id, idem, endpoint, JSON.stringify(resp), D.now());
      const row = D.db.prepare(`${OP_SEL} WHERE o.code=?${D.noTest('operations', 'o')}`).get(opCode);
      emit('shipment.created', { client: k.party }, row ? pick(row, OP_LIST) : resp);
      return done(200, resp), true;
    }

    if (p[1] === 'shipments' && method === 'GET' && p[2]) {
      const k = kauth('read:shipments');
      const r = D.db.prepare(`${OP_SEL} WHERE o.code=? AND ${sideCond(k)}${D.noTest('operations', 'o')}`).get(clip(p[2], 40), k.party);
      if (!r) throw nf('الشحنة غير موجودة');
      return done(200, opOut(r, k.side)), true;
    }

    if (p[1] === 'shipments' && p[2] && p[3] === 'status' && method === 'PATCH') {
      const k = kauth('write:shipments');
      const r = D.db.prepare(`${OP_SEL} WHERE o.code=? AND ${sideCond(k)}${D.noTest('operations', 'o')}`).get(clip(p[2], 40), k.party);
      if (!r) throw nf('الشحنة غير موجودة');
      const b = await readBody(req, 10000); const to = clip(b.status, 30);
      const allowed = NEXT[r.status] || [];
      if (!allowed.includes(to)) throw bad(`ممنوع النقل من «${r.status}» لـ«${to}» من الـAPI. المسموح: ${allowed.length ? allowed.join('، ') : 'لا يوجد'}.`);
      const note = clip(b.note, 300);
      // 2026-12-19 (مراجعة أمنية — بند ٧): مفتاح API كان بيوصّل النقلة لـ«تم التسليم» بلا أي إثبات تسليم.
      //   نفس بوابة الـPOD المطبقة داخليًا (payproof): تسليم بلا مستند = مرفوض من الـAPI كذلك.
      if (to === 'تم التسليم') { let _pod = false; try { _pod = !!require('./payproof').hasPod(r.code); } catch (e) { _pod = false; }
        if (!_pod) throw bad('تسجيل «تم التسليم» من الـAPI يحتاج إثبات تسليم (POD) مرفوع على الشحنة أولًا. ارفع المستند وبعدها حدّث الحالة.'); }
      D.update('operations', r.code, { status: to, notes: note ? [r.notes, note].filter(Boolean).join(' | ') : r.notes }, 'api:' + k.name);
      try { const _sg = { 'تم التحميل': 8, 'في الطريق': 10, 'تم التسليم': 13 }[to]; const _S = require('./stages'); if (_sg && !_S.has(r.code, _sg)) _S.rec(r.code, _sg, { user: 'api:' + k.name, role: 'api', reason: 'تحديث حالة من الـAPI: ' + to }); } catch (e) {}
      emit('shipment.status_changed', { client: r.client, supplier: r.supplier }, { code: r.code, from: r.status, to, note: note || null });
      return done(200, { code: r.code, status: to }), true;
    }

    if (p[1] === 'bols' && method === 'GET' && !p[2]) {
      const k = kauth('read:bols');
      const sp = url.searchParams; const limit = Math.min(MAX_PAGE, Math.max(1, +sp.get('limit') || 50)); const cursor = +sp.get('cursor') || 0;
      const rows = D.db.prepare(`SELECT b.id, b.bol_no, b.seal_no, b.verify_code, b.op_code, b.wo_code, b.version, b.status, b.issued_by, b.issued_at FROM bols b JOIN operations o ON o.code=b.op_code LEFT JOIN offers f ON f.code=o.offer LEFT JOIN trucks t ON t.code=o.truck WHERE 1=1${D.noTest('bols','b')} AND ${sideCond(k)} AND b.id>? ORDER BY b.id LIMIT ?`).all(k.party, cursor, limit + 1);
      const page = rows.slice(0, limit);
      return done(200, { bols: page, next_cursor: rows.length > limit ? page[page.length - 1].id : null }), true;
    }

    if (p[1] === 'bols' && method === 'GET' && p[2] && p[3] !== 'print') {
      const k = kauth('read:bols');
      const row = D.db.prepare(`SELECT b.* FROM bols b JOIN operations o ON o.code=b.op_code LEFT JOIN offers f ON f.code=o.offer LEFT JOIN trucks t ON t.code=o.truck WHERE 1=1${D.noTest('bols','b')} AND b.bol_no=? AND ${sideCond(k)}`).get(clip(p[2], 40), k.party);
      if (!row) throw nf('بوليصة غير موجودة');
      let snap = {}; try { snap = JSON.parse(row.snapshot || '{}'); } catch {}
      if (snap.money) { delete snap.money.margin; if (k.side === 'client') { delete snap.money.supplier_total; } else { delete snap.money.client_total; delete snap.money.vat; } }
      if (snap.detention) { if (k.side === 'client') { delete snap.detention.amount_s; delete snap.detention.currency_s; } else { delete snap.detention.amount_c; delete snap.detention.currency_c; } }
      return done(200, { bol_no: row.bol_no, seal_no: row.seal_no, verify_code: row.verify_code, op_code: row.op_code, wo_code: row.wo_code, version: row.version, status: row.status, issued_by: row.issued_by, issued_at: row.issued_at, snapshot: snap }), true;
    }

    if (p[1] === 'bols' && method === 'GET' && p[2] && p[3] === 'print') {
      const k = kauth('read:bols');
      const row = D.db.prepare(`SELECT b.* FROM bols b JOIN operations o ON o.code=b.op_code LEFT JOIN offers f ON f.code=o.offer LEFT JOIN trucks t ON t.code=o.truck WHERE 1=1${D.noTest('bols','b')} AND b.bol_no=? AND ${sideCond(k)}`).get(clip(p[2], 40), k.party);
      if (!row) throw nf('بوليصة غير موجودة');
      const BOL = require('./bol'); const full = BOL.getByNo(row.bol_no);
      const st = {}; try { for (const r of D.db.prepare("SELECT k,v FROM settings WHERE k IN ('company_tax_id','company_cr','bol_vat_base_ready')").all()) { try { st[r.k] = JSON.parse(r.v); } catch { st[r.k] = r.v; } } } catch {}
      const copy = ['client', 'driver', 'operator', 'office'].includes(p[4]) ? p[4] : (k.side === 'supplier' ? 'operator' : 'client');
      const html = BOL.printHtml(Object.assign({}, full, { signatures: (full.signatures || []).filter(x => x.version === full.version) }), copy, { gate: true, lawyer_draft: !!full.lawyer_draft, broker_reg_ready: !!(st.company_tax_id && st.company_cr), vat_base_ready: st.bol_vat_base_ready === true, fontPath: '/fonts' });
      auditApi({ at: D.now(), key_id: k.id, key_name: k.name, endpoint, method, status: 200, latency_ms: Date.now() - t0, ip, request_id: requestId, detail: 'print' });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Request-Id': requestId });
      res.end(html); return true;
    }

    if (p[1] === 'partner' && p[2] === 'summary' && method === 'GET') {   // WP-27: الشريك ياخد أرقامه هو بس — المفتاح مربوط بطرفه
      const k = kauth('read:partners');
      const row = D.db.prepare('SELECT * FROM partners WHERE party=?').get(String(k.party));
      if (!row) throw nf('مفيش شريك مرتبط بالطرف ده');
      const P = require('./partners');
      const sp = url.searchParams;
      const month = /^\d{4}-\d{2}$/.test(String(sp.get('month') || '')) ? String(sp.get('month')) : P.lastMonth();
      const cur = clip(sp.get('cur'), 8) || 'EGP';
      const share = P.shareMap().get(String(row.code)) || { now: 0, opening: 0, moved: 0 };
      const perf = P.performance(row.code, month, cur);
      const dues = P.duesFor(row.code, month, cur);
      const dist = D.db.prepare('SELECT period, cur, share_pct, amount, commission, status, paid_at FROM partner_distributions WHERE partner=? AND cur=? ORDER BY period DESC LIMIT 24').all(String(row.code), cur);
      return done(200, {
        partner: { code: row.code, name: row.name, kind: row.kind, status: row.status, share_pct: share.now, opening_pct: share.opening, moved_pct: share.moved, commission_pct: row.commission_pct == null ? null : Number(row.commission_pct), agreement_no: row.agreement_no || null },
        period: month, cur, dues,
        performance: { trips: perf.trips, revenue: perf.revenue, margin: perf.margin, by_month: perf.by_month, note: perf.note || null },
        distributions: dist,
      }), true;
    }

    if (p[1] === 'payments' && method === 'GET') {
      const k = kauth('read:payments');
      const types = k.side === 'supplier' ? SUPPLIER_TX : CLIENT_TX;
      const sp = url.searchParams; const limit = Math.min(MAX_PAGE, Math.max(1, +sp.get('limit') || 50)); const cursor = +sp.get('cursor') || 0;
      const rows = D.db.prepare(`SELECT * FROM ledger WHERE 1=1${D.noTest('ledger')} AND party=? AND type IN (${types.map(() => '?').join(',')}) AND id>? ORDER BY id LIMIT ?`).all(k.party, ...types, cursor, limit + 1);
      const page = rows.slice(0, limit);
      return done(200, { payments: page.map(r => pick(r, LEDGER_OUT)), next_cursor: rows.length > limit ? page[page.length - 1].id : null }), true;
    }

    throw nf('المسار غير موجود في الـAPI الخارجي');
  } catch (e) {
    if (e instanceof HttpErr) { done(e.status, { error: e.message }); return true; }
    throw e;
  }
}

module.exports = { route, emit, SCOPES, EVENTS };
