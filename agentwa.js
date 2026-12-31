'use strict';
// agentwa.js — رسائل واتساب للوكلاء والمالكين (بند UJ-PRICE-11)
//
// الفكرة: الوكيل/المالك اللي رقمه في parties ومش مستخدم في النظام — الرسالة بتخرج له من طابور
// notify.js نفسه (notif_wa_outbox + waFlush). **مفيش طابور تاني.**
//
// الحمايات (أمر main ٢١ ديسمبر):
//   ١) مفيش رسالة لرقم ما اتأكدش: التحقق بشري (verify) بيسجل الرقم الحالي. لو رقم الطرف اتغيّر
//      بعد التحقق، التحقق بيبقى «قديم» والرسالة بتتقفل لحد ما حد يأكد الرقم الجديد.
//   ٢) سقف رسائل في الساعة من الإعدادات (agent_wa_max_per_hour) — من غيرها «محتاج إعداد»، مفيش رقم مخترع.
//   ٣) مفتاح إيقاف من الإعدادات (agent_wa_on) — أي قيمة غير 'on' = مقفول.
//   ٤) سجل لكل رسالة: لمين · امتى · إيه · النتيجة (agent_wa_log) — ونتيجة الإرسال بتتزامن من الطابور.
//   ٥) صفر إرسال تلقائي: مفيش رسالة بتخرج من غير ضغطة بني آدم (send) وضغطة إرسال (flush).

const D = require('./db');

const TEMPLATES = {
  quote_request: { ar: 'طلب عرض سعر', en: 'Quote request' },
  quote_award: { ar: 'ترسية نقلة', en: 'Load award' },
  price_change: { ar: 'تغيير سعر', en: 'Price change' },
  custom: { ar: 'رسالة', en: 'Custom message' },
};
const TEMPLATE_TEXT = {
  quote_request: (p, ref) => ({ title: 'طلب عرض سعر', body: 'عندنا نقلة' + (ref ? ' ' + ref : '') + ' — محتاجين سعرك. رد على الرسالة بالسعر وعدد العربيات المتاحة.' }),
  quote_award: (p, ref) => ({ title: 'ترسية نقلة', body: 'النقلة' + (ref ? ' ' + ref : '') + ' اترست عليك. ابدأ التحميل في الموعد المتفق عليه، وأي تغيير بلّغنا قبلها.' }),
  price_change: (p, ref) => ({ title: 'تغيير سعر', body: 'سعر' + (ref ? ' ' + ref : '') + ' اتغيّر. راجع العرض المحدّث قبل التنفيذ.' }),
  custom: () => ({ title: 'رسالة من ديزل', body: '' }),
};
const STATUS_LABEL = {
  queued: { ar: 'في الطابور', en: 'Queued' },
  sent: { ar: 'اتبعتت', en: 'Sent' },
  retry: { ar: 'هيعيد', en: 'Retry' },
  no_provider: { ar: 'محتاج مزوّد', en: 'No provider' },
  blocked: { ar: 'مرفوضة', en: 'Blocked' },
};
const label = (k) => STATUS_LABEL[k] || { ar: k, en: k };
const STATE_LABEL = {
  verified: { ar: 'الرقم متأكد', en: 'Verified' },
  NEED_VERIFY: { ar: 'محتاج تأكيد الرقم', en: 'Unverified' },
  PHONE_CHANGED: { ar: 'الرقم اتغيّر — أكّده تاني', en: 'Phone changed' },
  NO_PHONE: { ar: 'مفيش رقم', en: 'No phone' },
  NOT_FOUND: { ar: 'الطرف مش موجود', en: 'Not found' },
};

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS agent_wa_verify (
    party_code TEXT PRIMARY KEY,
    phone TEXT NOT NULL,
    verified_at TEXT NOT NULL,
    verified_by TEXT,
    note TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS agent_wa_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    party_code TEXT NOT NULL,
    phone_mask TEXT,
    phone_hash TEXT,
    template TEXT,
    ref TEXT,
    title TEXT,
    body TEXT,
    status TEXT NOT NULL,
    reason TEXT,
    outbox_id INTEGER,
    provider TEXT,
    at TEXT,
    sent_at TEXT,
    by TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS agent_wa_log_p ON agent_wa_log(party_code, at)');
  ready = true;
}

// ---------- الإعدادات ----------
const cfgOn = () => String(((D.getSettings() || {}).agent_wa_on) || '') === 'on';
function cfgCap() {
  const v = +((D.getSettings() || {}).agent_wa_max_per_hour);
  return v > 0 ? Math.round(v) : null;
}
const needSetting = (what) => { const e = new Error('محتاج إعداد: ' + what); e.status = 400; e.code = 'NEED_SETTING'; return e; };

// ---------- الرقم والتحقق ----------
const digits = (v) => String(v == null ? '' : v).replace(/[^\d+]/g, '');
const mask = (v) => { const s = digits(v); return s.length <= 4 ? '****' : s.slice(0, 3) + '****' + s.slice(-3); };
const hash = (v) => require('node:crypto').createHash('sha256').update(digits(v)).digest('hex');

// TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
function partyOf(code) { try { return D.db.prepare('SELECT * FROM parties WHERE UPPER(code)=?').get(String(code || '').toUpperCase()) || null; } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'agentwa.js:88' }); } catch (x) {} return null;} }
function verifyRow(code) { ensure(); try { return D.db.prepare('SELECT * FROM agent_wa_verify WHERE UPPER(party_code)=?').get(String(code || '').toUpperCase()) || null; } catch (e) { try { require('./procsafe').note('silent_empty_read', e, { where: 'agentwa.js:89' }); } catch (x) {} return null;} }

// حالة الرقم: متحقق؟ ولا اتغيّر بعد التحقق (قديم)؟
function state(code) {
  const p = partyOf(code);
  if (!p) return { ok: false, code: 'NOT_FOUND', reason: 'الطرف غير موجود' };
  const phone = digits(p.phone);
  const v = verifyRow(p.code);
  if (!phone) return { ok: false, code: 'NO_PHONE', party: p.code, reason: 'مفيش رقم مسجل للطرف — سجّل الرقم الأول' };
  if (!v) return { ok: false, code: 'NEED_VERIFY', party: p.code, phone_mask: mask(phone), reason: 'الرقم ما اتأكدش قبل كده — أكّده قبل أول رسالة' };
  if (digits(v.phone) !== phone) return { ok: false, code: 'PHONE_CHANGED', party: p.code, phone_mask: mask(phone), verified_mask: mask(v.phone), reason: 'الرقم اتغيّر بعد التحقق — أكّد الرقم الجديد قبل أي رسالة' };
  return { ok: true, party: p.code, phone, phone_mask: mask(phone), verified_at: v.verified_at, verified_by: v.verified_by };
}

// التحقق: بني آدم بيقول «الرقم ده صح» — بيتسجل بالرقم الحالي
function verify(code, u, note) {
  ensure();
  const p = partyOf(code);
  if (!p) { const e = new Error('الطرف غير موجود'); e.status = 404; throw e; }
  const phone = digits(p.phone);
  if (!phone) { const e = new Error('مفيش رقم مسجل للطرف — سجّل الرقم الأول'); e.status = 400; e.code = 'NO_PHONE'; throw e; }
  const at = D.now();
  D.db.prepare('INSERT INTO agent_wa_verify(party_code,phone,verified_at,verified_by,note) VALUES(?,?,?,?,?) ON CONFLICT(party_code) DO UPDATE SET phone=excluded.phone, verified_at=excluded.verified_at, verified_by=excluded.verified_by, note=excluded.note')
    .run(String(p.code).toUpperCase(), phone, at, (u && u.username) || 'system', String(note || '').slice(0, 200) || null);
  try { D.audit((u && u.username) || 'system', 'agent_wa_verify', 'parties', String(p.code), { phone_mask: mask(phone) }); } catch (e) { console.error('agentwa audit:', e && e.message); }
  return Object.assign({ ok: true, verified_at: at }, state(p.code));
}

function sentLastHour() {
  ensure();
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  try { return D.db.prepare("SELECT count(*) c FROM agent_wa_log WHERE status IN ('queued','sent','retry','no_provider') AND at>=?").get(since).c; } catch (e) { return 0; }
}

// ---------- الإرسال (عبر طابور notify) ----------
function send(code, opts, u) {
  ensure();
  const o = opts || {};
  if (!cfgOn()) { const e = new Error('رسائل الوكلاء مقفولة — المفتاح agent_wa_on مش مفتوح في الإعدادات'); e.status = 403; e.code = 'AGENT_WA_OFF'; throw e; }
  const cap = cfgCap();
  if (cap == null) throw needSetting('سقف رسائل الوكلاء في الساعة (agent_wa_max_per_hour)');
  const st = state(code);
  if (!st.ok) { const e = new Error(st.reason); e.status = 400; e.code = st.code; throw e; }
  const used = sentLastHour();
  if (used >= cap) { const e = new Error('وصلنا سقف الرسائل في الساعة (' + cap + '). استنى الساعة الجاية.'); e.status = 429; e.code = 'RATE_LIMIT'; throw e; }
  const tpl = TEMPLATES[o.template] ? o.template : 'custom';
  const built = TEMPLATE_TEXT[tpl](st.party, String(o.ref || '').slice(0, 80));
  const title = String(o.title || built.title).slice(0, 90);
  const body = String(o.body || built.body).slice(0, 220);
  if (!body.trim()) { const e = new Error('اكتب نص الرسالة'); e.status = 400; throw e; }
  const NT = require('./notify');
  const pol = NT.notifPolicy ? NT.notifPolicy() : null;
  const W = (pol && pol.whatsapp) || {};
  const outboxId = NT.waEnqueuePhone(st.phone, { title, body, url: o.url || '/staff/', tag: 'agentwa-' + st.party + '-' + tpl, priority: 'normal' }, pol, st.party);
  const at = D.now();
  const status = W.enabled && W.provider && W.endpoint ? 'queued' : 'no_provider';
  const ins = D.db.prepare('INSERT INTO agent_wa_log(party_code,phone_mask,phone_hash,template,ref,title,body,status,reason,outbox_id,provider,at,by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(st.party, st.phone_mask, hash(st.phone), tpl, String(o.ref || '') || null, title, body, status, status === 'no_provider' ? 'مفيش مزوّد واتساب مضبوط في الإعدادات' : null, outboxId || null, W.provider || null, at, (u && u.username) || 'system');
  try { D.audit((u && u.username) || 'system', 'agent_wa_send', 'parties', String(st.party), { template: tpl, ref: o.ref || null, outbox_id: outboxId || null, status }); } catch (e) { console.error('agentwa audit:', e && e.message); }
  return { ok: true, id: Number(ins.lastInsertRowid), status, status_label: label(status), to: st.phone_mask, outbox_id: outboxId || null, body, template: tpl };
}

// إرسال الطابور + تزامن نتيجة كل رسالة في السجل
async function flush(u, limit) {
  ensure();
  const NT = require('./notify');
  const r = await NT.waFlush(limit);
  let synced = 0;
  const rows = D.db.prepare("SELECT * FROM agent_wa_log WHERE outbox_id IS NOT NULL AND status IN ('queued','retry')").all();
  for (const row of rows) {
    let ob = null;
    try { ob = D.db.prepare('SELECT * FROM notif_wa_outbox WHERE id=?').get(row.outbox_id); } catch (e) { ob = null; }
    if (!ob) continue;
    const st = String(ob.status || '');
    if (st === 'sent') { D.db.prepare("UPDATE agent_wa_log SET status='sent', sent_at=?, reason=NULL WHERE id=?").run(ob.sent_at || D.now(), row.id); synced++; }
    else if (st === 'retry') { D.db.prepare("UPDATE agent_wa_log SET status='retry', reason=? WHERE id=?").run(String(ob.last_err || '').slice(0, 120) || null, row.id); synced++; }
  }
  return { ok: true, sent: r.sent, skipped: r.skipped || null, synced, at: D.now(), by: (u && u.username) || 'system' };
}

// قايمة الوكلاء/الملاك بأرقام مقنّعة وحالة التأكيد — للشاشة
const AGENT_TYPES = ['مورد', 'مالك فرد', 'بروكر'];
function agents(q) {
  ensure();
  const term = String(q || '').trim();
  let rows = [];
  try { rows = D.db.prepare("SELECT code,name,type,phone,status FROM parties WHERE type IN (" + AGENT_TYPES.map(() => '?').join(',') + ")" + D.noTest('parties') + " ORDER BY name LIMIT 500").all(...AGENT_TYPES); } catch (e) { rows = []; }
  const out = rows.filter((r) => !term || String(r.name || '').includes(term) || String(r.code || '').toUpperCase().includes(term.toUpperCase())).map((r) => {
    const st = state(r.code);
    const status = st.ok ? 'verified' : (st.code || 'unverified');
    return { code: r.code, name: r.name, type: r.type, phone_mask: st.phone_mask || (r.phone ? mask(r.phone) : null), has_phone: !!digits(r.phone),
      state: status, state_label: STATE_LABEL[status] || { ar: status, en: status }, verified_at: st.verified_at || null, verified_by: st.verified_by || null, can_send: st.ok === true, why: st.ok ? null : st.reason };
  });
  return { rows: out, count: out.length, types: AGENT_TYPES, labels: STATE_LABEL };
}
// معاينة نص الرسالة قبل الإرسال — مفيش رسالة بتخرج من غير ما حد يشوف نصها
function preview(code, opts) {
  const o = opts || {};
  const p = partyOf(code);
  if (!p) { const e = new Error('الطرف غير موجود'); e.status = 404; throw e; }
  const tpl = TEMPLATES[o.template] ? o.template : 'custom';
  const built = TEMPLATE_TEXT[tpl](String(p.code), String(o.ref || '').slice(0, 80));
  const st = state(code);
  return { ok: true, template: tpl, template_label: TEMPLATES[tpl], title: String(o.title || built.title), body: String(o.body || built.body), to: st.phone_mask || null, can_send: st.ok === true, why: st.ok ? null : st.reason };
}

function logList(opts) {
  ensure();
  const o = opts || {};
  const where = [], args = [];
  if (o.party) { where.push('UPPER(party_code)=?'); args.push(String(o.party).toUpperCase()); }
  const sql = 'SELECT * FROM agent_wa_log' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id DESC LIMIT ?';
  let rows = [];
  try { rows = D.db.prepare(sql).all(...args, +o.limit > 0 ? +o.limit : 100); } catch (e) { rows = []; }
  return { rows: rows.map((r) => Object.assign({}, r, { status_label: label(r.status), template_label: TEMPLATES[r.template] || { ar: r.template || '—', en: r.template || '—' } })), labels: STATUS_LABEL, templates: TEMPLATES };
}

function overview() {
  ensure();
  const cap = cfgCap();
  return {
    on: cfgOn(), cap_per_hour: cap, need_setting: cap == null ? 'agent_wa_max_per_hour' : null,
    used_last_hour: sentLastHour(), templates: TEMPLATES,
    labels: STATUS_LABEL,
    note: 'الإرسال الفعلي من نفس طابور الإشعارات (notif_wa_outbox). مفيش رسالة بتخرج من غير ضغطة إرسال.',
  };
}

// المفتاحين من الشاشة نفسها — أدمن/تنفيذي بس
function setCfg(b, u) {
  const o = b || {};
  const out = {};
  if (o.on != null) { const v = (o.on === true || o.on === 'on' || o.on === 1 || o.on === 'true') ? 'on' : 'off'; D.setSetting('agent_wa_on', v); out.on = v === 'on'; }
  if (o.max_per_hour != null && o.max_per_hour !== '') {
    const v = Math.trunc(+o.max_per_hour);
    if (!(v > 0)) { const e = new Error('السقف لازم يكون رقم أكبر من صفر'); e.status = 400; throw e; }
    D.setSetting('agent_wa_max_per_hour', v); out.cap_per_hour = v;
  }
  try { D.audit((u && u.username) || 'system', 'agent_wa_settings', 'settings', 'agent_wa', out); } catch (e) { console.error('agentwa audit:', e && e.message); }
  return Object.assign({ ok: true }, overview(), out);
}

async function route(ctx) {
  const { req, res, url, p, method, u, send: out, readBody, bad, forbid, nf } = ctx;
  if (!p || p[0] !== 'agent-wa') return false;
  const canWrite = !!u && ['admin', 'executive', 'sales', 'sales_mgr', 'ops_mgr', 'operations'].includes(String(u.role));
  // UJ-PRICE-11 (٣٠ ديسمبر ٢٠٢٦ — إثبات حي على برود): حسابات الوكلاء الحقيقية كلها role='portal' (CD-025, 01000000777)،
  // والدور 'agent' مش موجود في الواقع — فالحارس كان شغال على دور مش موجود. التعريف هنا هو نفسه تعريف السيرفر
  // (server.js:2698 _agentAcct): صف في agents بـown_party أو code أو user_id. المالك والعميل مالهمش صف → 403 زي ما هم.
  const isAgentAcct = !!u && (String(u.role) === 'agent' || (String(u.role) === 'portal' && (() => {
    try { return !!D.db.prepare('SELECT 1 AS x FROM agents WHERE own_party=? OR code=? OR user_id=? LIMIT 1').get(String(u.party || ''), String(u.party || ''), u.id); } catch (e) { return false; }
  })()));
  const canRead = !!u && (['admin', 'executive', 'sales', 'sales_mgr', 'ops_mgr', 'operations', 'accountant', 'data'].includes(String(u.role)) || isAgentAcct);
  if (method === 'GET') {
    if (!canRead) throw forbid('رسائل الوكلاء للمبيعات والتشغيل والإدارة');
    // UJ-PRICE-11: الوكيل بيشوف رسايله هو بس — لا قايمة وكلاء ولا ملخص كل الوكلاء ولا معاينة.
    if (isAgentAcct) {
      const _mine = String((u && u.party) || '').trim();
      if (!_mine) throw forbid('حساب الوكيل مش مربوط بطرف');
      const a0 = p[1] || '';
      if (a0 === 'log') return out(res, 200, logList({ party: _mine, limit: +url.searchParams.get('limit') })), true;
      if (a0 === 'state') return out(res, 200, state(_mine)), true;
      throw forbid('رسايل الوكيل: السجل وحالته بس');
    }
    const a = p[1] || '';
    if (!a) return out(res, 200, overview()), true;
    if (a === 'log') return out(res, 200, logList({ party: url.searchParams.get('party'), limit: +url.searchParams.get('limit') })), true;
    if (a === 'state') return out(res, 200, state(url.searchParams.get('party'))), true;
    if (a === 'agents') return out(res, 200, agents(url.searchParams.get('q'))), true;
    if (a === 'preview') return out(res, 200, preview(url.searchParams.get('party'), { template: url.searchParams.get('template'), ref: url.searchParams.get('ref') })), true;
    throw nf();
  }
  if (method !== 'POST') throw nf();
  if (!canWrite) throw forbid('إرسال رسائل الوكلاء للمبيعات والتشغيل والإدارة');
  const b = (await readBody(req)) || {};
  if (p[1] === 'verify') return out(res, 200, verify(b.party_code, u, b.note)), true;
  if (p[1] === 'send') return out(res, 200, send(b.party_code, b, u)), true;
  if (p[1] === 'flush') return out(res, 200, await flush(u, +b.limit)), true;
  if (p[1] === 'settings') { if (!(u && (['admin', 'executive'].includes(String(u.role)) || u.is_owner))) throw forbid('المفتاحين للإدارة بس'); return out(res, 200, setCfg(b, u)), true; }
  throw nf();
}

ensure();
module.exports = { ensure, state, verify, send, flush, logList, overview, agents, preview, setCfg, route, cfgOn, cfgCap, sentLastHour, TEMPLATES, TEMPLATE_TEXT, STATUS_LABEL, label, mask };
