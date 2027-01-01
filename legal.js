'use strict';
// الشروط والخصوصية والإقرارات (خطوة 7): نصوص بنسخ (مسودة ← منشور)، وسجل قبول بنسخة النص ووقته وعنوان الجهاز.
// لا نص قانوني مكتوب هنا: النصوص كلها تُكتب من النظام ويراجعها المحامي، والنظام يبقى سهل التعديل لما يطلب تعديل (نسخة جديدة، والقديمة تبقى محفوظة).
// الأنواع: شروط الاستخدام، سياسة الخصوصية، موافقة السائق على مشاركة بياناته، إقرار الرحلات الخارجية. الجمهور: الكل أو عميل أو مورد/مالك أو سائق أو وكيل أو موظف.
const D = require('./db'); const M = require('./meta');

const KINDS = { terms: 'شروط الاستخدام', privacy: 'سياسة الخصوصية', driver_consent: 'موافقة السائق على مشاركة بياناته', external_ack: 'إقرار الرحلات الخارجية', confidentiality_ack: 'إقرار السرية' };   // UJ-PRV-2 (٢٨ ديسمبر): إقرار السرية نوع خامس بسجل قبول بنسخته
const AUD = { all: 'الكل', client: 'العملاء', supplier: 'الموردين والملاك', driver: 'السائقين', agent: 'الوكلاء', staff: 'الموظفين' };
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const ST = { draft: 'مسودة', published: 'منشور', superseded: 'نسخة قديمة' };
// 2026-12-17 (قرار محمد): النص بيتبعت بلغتين منفصلتين — title_ar/title_en + body_ar/body_en، والتطبيق يختار بلغة الجهاز.
let _cols = false;
function ensureCols() {
  if (_cols) return;
  try {
    const have = new Set(D.db.prepare('PRAGMA table_info(legal_docs)').all().map((r) => r.name));
    for (const c of ['title_ar', 'title_en', 'body_ar', 'body_en']) if (!have.has(c)) D.db.exec('ALTER TABLE legal_docs ADD COLUMN ' + c + ' TEXT');
    _cols = true;
  } catch (e) { try { console.warn('legal ensureCols:', e && e.message); } catch (e2) {} }
}

function audienceOfUser(u) {
  if (u.role === 'driver') return 'driver'; if (u.role === 'agent') return 'agent';
  if (u.role === 'portal') { const p = u.party ? D.getRow('parties', u.party) : null; return p && String(p.type).startsWith('عميل') ? 'client' : 'supplier'; }
  if (u.role === 'applicant') { const s = D.db.prepare('SELECT kind FROM signups WHERE user_id=? ORDER BY id DESC').get(u.id); return s ? ({ client: 'client', supplier: 'supplier', driver: 'driver', agent: 'agent' }[s.kind] || 'all') : 'all'; }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
  return 'staff';
}
const audienceOfKind = (kind) => ({ client: 'client', supplier: 'supplier', driver: 'driver', agent: 'agent' }[kind] || 'all');
// أحدث نسخة منشورة لكل (نوع، جمهور) تنطبق على جمهور معين (الجمهور الخاص قبل "الكل")
// LEGAL-KIND-AUDIENCE (٢٩ ديسمبر ٢٠٢٦): النصوص دي بتاعة السواق بس — ما تنطبقش على عميل ولا مورد ولا وكيل،
// ومش بتاخد «كل الجماهير» كبديل. كان عميل بيدخل يلاقي «إقرار باستلام بيانات السائق ومشاركتها» إجباري عليه.
const KIND_AUD = { driver_consent: 'driver', external_ack: 'driver' };
function publishedFor(audience) {
  const out = []; for (const kind of Object.keys(KINDS)) { const only = KIND_AUD[kind]; if (only && audience !== only) continue; const pick = (au) => D.db.prepare("SELECT * FROM legal_docs WHERE status='published' AND kind=? AND audience=? ORDER BY version DESC").get(kind, au); const d = (audience !== 'all' && pick(audience)) || pick('all'); if (d) out.push(d); }
  return out;
}
const requiredFor = (audience) => publishedFor(audience).filter(d => d.required);
const brief = (d) => ({ id: d.id, kind: d.kind, kind_label: KINDS[d.kind], audience: d.audience, audience_label: AUD[d.audience], version: d.version, title: d.title, title_ar: d.title_ar || d.title, title_en: d.title_en || null, required: !!d.required, published_at: d.published_at });
const full = (d) => Object.assign(brief(d), { body: d.body, body_ar: d.body_ar || d.body, body_en: d.body_en || null, status: d.status, status_label: ST[d.status], note: d.note || '', created_by: d.created_by, created_at: d.created_at, published_by: d.published_by || '' });

function record(user, docs, ip, via) {
  const ins = D.db.prepare('INSERT INTO legal_accept(user_id,username,doc_id,kind,version,at,ip,via) VALUES(?,?,?,?,?,?,?,?)');
  for (const d of docs) if (!D.db.prepare('SELECT 1 FROM legal_accept WHERE user_id=? AND doc_id=?').get(user.id, d.id)) ins.run(user.id, user.username, d.id, d.kind, d.version, D.now(), ip || null, via || 'app');
}
const pendingFor = (user) => requiredFor(audienceOfUser(user)).filter(d => !D.db.prepare('SELECT 1 FROM legal_accept WHERE user_id=? AND doc_id=?').get(user.id, d.id));

// ---------- 2026-12-15 (قرار محمد): حالة الإجبار بشكل صريح ومقصود ----------
// المفتاح الغائب = مقفول. لا سلوك عشوائي، ولا قراءة للمفتاح خارج هذه الدالة.
// ⚠️ ممنوع تشغيل الإجبار (كتابة المفتاح) قبل ما نصوص الشروط والموافقات تيجي من وكيل الامتثال.
let _warnedBoot = false;
function enforceState() {
  let raw;
  try { raw = D.getSettings().legal_enforce; } catch (e) { return { on: false, reason: 'read_error', raw: null }; }
  if (raw === undefined) return { on: false, reason: 'key_missing', raw: null };
  if (raw === null || raw === '') return { on: false, reason: 'key_empty', raw: raw };
  const v = (raw === true || raw === 1 || raw === '1' || String(raw).trim().toLowerCase() === 'true');
  return { on: v, reason: v ? 'on' : 'off', raw: raw };
}
function warnIfMissing() {
  const st = enforceState();
  if (st.reason !== 'key_missing' && st.reason !== 'key_empty') return st;
  if (!_warnedBoot) {
    _warnedBoot = true;
    const msg = 'LEGAL_ENFORCE_OFF — مفتاح settings.legal_enforce ' + (st.reason === 'key_missing' ? 'مش موجود' : 'فاضي') + '، فبوابة الموافقة القانونية مقفولة (سلوك مقصود). متشغّلوش قبل ما النصوص تيجي من وكيل الامتثال.';
    try { console.warn(msg); } catch (e) {}
    try { require('fs').appendFileSync(require('path').join(D.DATA_DIR || '.', 'boot-jobs.log'), new Date().toISOString() + ' ' + msg + '\n'); } catch (e) {}
  }
  return st;
}

// ---------- عام (من غير دخول): النص المنشور الحالي لنوع وجمهور ----------
async function publicRoute({ res, p, method, url, send }) {
  if (p[0] !== 'legal' || method !== 'GET' || !p[1] || !KINDS[p[1]]) return false;
  ensureCols();
  const aud = AUD[url && url.searchParams.get('audience')] ? url.searchParams.get('audience') : 'all'; const d = publishedFor(aud).find(x => x.kind === p[1]);
  if (!d) return send(res, 404, { error: 'هذا النص لم يُنشر بعد.' }), true;
  return send(res, 200, { kind: d.kind, title: d.title, title_ar: d.title_ar || d.title, title_en: d.title_en || null, version: d.version, body: d.body, body_ar: d.body_ar || d.body, body_en: d.body_en || null, published_at: d.published_at }), true;
}
// ---------- بعد الدخول ----------
async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf, ip }) {
  if (p[0] !== 'legal') return false; ensureCols(); const ok = (x) => (send(res, 200, x), true); const mgr = M.MANAGERS.includes(u.role);
  if (method === 'GET' && p[1] === 'status') { const aud = audienceOfUser(u); return ok({ audience: aud, pending: pendingFor(u).map(brief), accepted: D.db.prepare('SELECT kind, version, at FROM legal_accept WHERE user_id=? ORDER BY id DESC').all(u.id) }); }
  if (method === 'POST' && p[1] === 'accept') {   // 2026-12-15 (قرار محمد): القبول مرة واحدة لكل النصوص الإجبارية التي تخص جمهوره
    const b = await readBody(req); const need = pendingFor(u);
    if (!need.length) throw bad('لا يوجد نص مطلوب منك الآن.');
    if (b && b.doc_id != null && !need.some(d => d.id === +b.doc_id)) throw bad('هذا النص ليس من المطلوب عليك. المطلوب: ' + need.map(d => d.kind).join('، '));
    if (b && b.doc_id != null && need.length > 1 && b.all !== true) throw bad('القبول يجب أن يكون على كل النصوص الإجبارية مرة واحدة (' + need.length + ' نص) — مش واحدة واحدة.');
    record(u, need, ip, 'app');
    D.audit(u.username, 'legal_accept', 'legal', need.map(d => d.kind + 'v' + d.version).join(','), { count: need.length });
    return ok({ ok: true, accepted: need.length, kinds: need.map(d => d.kind) });
  }
  if (!mgr) throw forbid('النصوص القانونية للإدارة');
  if (method === 'GET' && !p[1]) return ok({ kinds: KINDS, audiences: AUD, docs: D.db.prepare('SELECT * FROM legal_docs ORDER BY kind, audience, version DESC').all().map(full), enforce: enforceState() });
  if (method === 'GET' && p[1] === 'accepts') { const q = url && url.searchParams.get('kind'); const rows = D.db.prepare('SELECT username, kind, version, at, via, ip FROM legal_accept ' + (q && KINDS[q] ? 'WHERE kind=? ' : '') + 'ORDER BY id DESC LIMIT 500').all(...(q && KINDS[q] ? [q] : [])); return ok({ accepts: rows }); }
  const b = method === 'GET' ? {} : await readBody(req);
  if (method === 'POST' && !p[1]) {   // مسودة جديدة (نسخة تالية)
    if (!KINDS[b.kind]) throw bad('اختر نوع النص'); const aud = AUD[b.audience] ? b.audience : 'all'; const title = clip(b.title, 120) || KINDS[b.kind]; const body = clip(b.body, 60000); if (body.length < 20) throw bad('النص قصير جداً');
    const v = (D.db.prepare('SELECT MAX(version) m FROM legal_docs WHERE kind=? AND audience=?').get(b.kind, aud).m || 0) + 1;
    const id = Number(D.db.prepare('INSERT INTO legal_docs(kind,audience,version,title,title_ar,title_en,body,body_ar,body_en,status,required,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(b.kind, aud, v, title, clip(b.title_ar, 120) || title, clip(b.title_en, 120) || null, body, clip(b.body_ar, 60000) || body, clip(b.body_en, 60000) || null, 'draft', b.required === false ? 0 : 1, clip(b.note, 300) || null, u.username, D.now()).lastInsertRowid);
    D.audit(u.username, 'legal_draft', 'legal', b.kind + 'v' + v, { audience: aud }); return ok({ id, version: v });
  }
  const id = +p[1]; const d = D.db.prepare('SELECT * FROM legal_docs WHERE id=?').get(id); if (!d) throw nf('النص غير موجود');
  if (method === 'PUT' && !p[2]) { if (d.status !== 'draft') throw bad('النسخة المنشورة ما بتتعدّلش. اعمل نسخة جديدة.'); const body = 'body' in b ? clip(b.body, 60000) : d.body; if (body.length < 20) throw bad('النص قصير جداً'); D.db.prepare('UPDATE legal_docs SET title=?, title_ar=?, title_en=?, body=?, body_ar=?, body_en=?, required=?, note=? WHERE id=?').run('title' in b ? clip(b.title, 120) || d.title : d.title, 'title_ar' in b ? clip(b.title_ar, 120) || d.title_ar || d.title : (d.title_ar || d.title), 'title_en' in b ? clip(b.title_en, 120) || null : (d.title_en || null), body, 'body_ar' in b ? clip(b.body_ar, 60000) || d.body_ar || body : (d.body_ar || body), 'body_en' in b ? clip(b.body_en, 60000) || null : (d.body_en || null), 'required' in b ? (b.required ? 1 : 0) : d.required, 'note' in b ? clip(b.note, 300) || null : d.note, id); D.audit(u.username, 'legal_edit', 'legal', d.kind + 'v' + d.version, {}); return ok({ ok: true }); }
  if (method === 'POST' && p[2] === 'publish') { if (d.status !== 'draft') throw bad('هذه النسخة منشورة أو قديمة بالفعل.');
    D.tx(() => { D.db.prepare("UPDATE legal_docs SET status='superseded' WHERE kind=? AND audience=? AND status='published'").run(d.kind, d.audience); D.db.prepare("UPDATE legal_docs SET status='published', published_by=?, published_at=? WHERE id=?").run(u.username, D.now(), id); });
    D.audit(u.username, 'legal_publish', 'legal', d.kind + 'v' + d.version, { audience: d.audience }); return ok({ ok: true }); }
  throw nf();
}
module.exports = { publicRoute, route, KIND_AUD, publishedFor, requiredFor, pendingFor, record, audienceOfUser, audienceOfKind, enforceState, warnIfMissing, KINDS, AUD };
