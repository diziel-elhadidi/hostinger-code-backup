'use strict';
// التسجيل الذاتي واعتماد الحسابات:
//   أي شخص (عميل / مورد / سائق / موظف) ينشئ حسابه برقم الموبايل أو بحساب جوجل، ويدخل فوراً لكن بدور "متقدّم" لا يرى أي بيانات.
//   الإدارة تطلب مستنداته، هو يرفعها، الإدارة تعتمدها، ثم تعتمد الحساب فيتحول لحساب فعلي (طرف / سائق / موظف).
//   /api/signup , /api/google      عامة (إنشاء الحساب / الدخول بجوجل)
//   /api/me/*                      للمتقدّم نفسه: بياناته ومستنداته
//   /api/signups/*                 للإدارة: المراجعة وطلب المستندات والاعتماد
const crypto = require('node:crypto');
// بوابة الدخول السريع للاختبار — نفس شرط server.js/db.js بالظبط: فلاج + ليس برود + مضيف تيست (2026-12-09)
const FASTLOGIN = () => process.env.DIZIEL_TEST_FAST_LOGIN === '1'
  && String(process.env.NODE_ENV || '').toLowerCase() !== 'production'
  && /test\.diziel\.app/i.test(String(process.env.LSNODE_ROOT || '') + ' ' + String(process.env.DATA_DIR || ''));

const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const EX = require('./extras'); const ID = require('./identity'); const AG = require('./agent');

const ROLE = 'applicant';
const KINDS = { client: 'عميل', supplier: 'مورد', driver: 'سائق', staff: 'موظف', agent: 'وكيل' };
// 2026-12-17 (قرار محمد 12:55ص عبر main): المالك/الناقل اللي بيسجل لنفسه لازم يرفع رخصة العربية والتأمين وصورة وش السواق.
// مسار «حملة مستندات لفريق» اتلغى — التلاتة بقوا جزء من مسار التسجيل نفسه.
// 2026-12-22: القوايم بقت تقرا من docreq.js (مصدر واحد، قرار محمد ١٩ ديسمبر) بدل نسخة محلية ناقصة.
const DQ = require('./docreq');
// 2026-12-24 (بند المستندات ١٩ ديسمبر ٢٠٢٦ — docs-1219): شروط الخدمة وقت التسجيل.
const TERMS_VERSION = '2026-12-19';
const TERMS_URL = '/terms';
try { D.db.exec('CREATE TABLE IF NOT EXISTS terms_accept (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, signup_id INTEGER, version TEXT, accepted_at TEXT, source TEXT, ip TEXT)'); } catch (e) {}
function recordTerms(uid, sid, kind, b, req, ip, source) {
  try {
    D.db.prepare('INSERT INTO terms_accept(user_id,signup_id,version,accepted_at,source,ip) VALUES(?,?,?,?,?,?)')
      .run(Number(uid) || null, Number(sid) || null, TERMS_VERSION, D.now(), String(source || 'web'), String(ip || ''));
  } catch (e) { try { console.error('[terms] فشل تسجيل الموافقة: ' + (e && e.message)); } catch (e2) {} }
}
function needTerms(badFn) {
  const e = badFn('لازم توافق على شروط الخدمة الأول.');
  e.extra = Object.assign({}, e.extra || {}, { need_terms_accept: true, terms_version: TERMS_VERSION, terms_url: TERMS_URL });
  return e;
}
const DEFAULT_DOCS = {
  client: ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي للمسؤول', [DQ.CLIENT_SERVICE_CONTRACT, 0], [DQ.NDA, 0], [DQ.CREDIT_ACK, 1]],
  supplier: [['بطاقة الرقم القومي', 0], ['السجل التجاري', 1], ['البطاقة الضريبية', 1], [DQ.NDA, 0], 'رخصة عربية', 'التأمين', 'صورة وش السواق'],
  driver: ['بطاقة الرقم القومي', 'رخصة القيادة', [DQ.NDA, 0]].concat(DQ.DRIVER_MANDATORY.map((t) => [t, 0])),
  staff: DQ.EMPLOYEE.map((t) => [t, 0]),
  agent: ['بطاقة الرقم القومي', 'السجل التجاري', 'البطاقة الضريبية', [DQ.AGENCY_CONTRACT, 0], [DQ.NDA, 0]],
};
for (const [tb, c, ty] of [['users', 'terms_need', 'INTEGER'], ['signup_docs', 'optional', 'INTEGER'], ['signups', 'client_class', 'TEXT'], ['signups', 'supplier_class', 'TEXT'], ['signups', 'email', 'TEXT'], ['signups', 'no_account', 'INTEGER'], ['signups', 'provider_specialty', 'TEXT']]) if (!D.db.prepare(`PRAGMA table_info(${tb})`).all().some(x => x.name === c)) D.db.exec(`ALTER TABLE ${tb} ADD COLUMN ${c} ${ty}`);
// بند ٦٤٩ (٢٠٢٦-١٢-١٨): قوائم مزود الخدمة من مصدر واحد (meta.js) بدل تكرارها هنا
const PROVIDER_SPECIALTIES = M.FIXED.provider_specialties;
// مزود خدمة: مستنداته أخف من مورد الأسطول العادي — سجل تجاري وبطاقة ضريبية بس (مفيش رخصة عربية/تأمين/صورة سواق لأنه مش ناقل)
const SERVICE_PROVIDER_DOCS = ['السجل التجاري', 'البطاقة الضريبية'];
// PH-19-F05: العميل الفرد: بطاقة الرقم القومي مطلوبة، والسجل التجاري والبطاقة الضريبية بيتعرضوا لكن اختياريين
const INDIV_DOCS = [['بطاقة الرقم القومي', 0], ['السجل التجاري', 1], ['البطاقة الضريبية', 1]];
const ST = { pending: 'بانتظار المراجعة', ok: 'معتمد', no: 'مرفوض' };
const DOC = { need: 'مطلوب', up: 'مرفوع', ok: 'معتمد', no: 'مرفوض' };
const DOC_EXT = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
const PORTAL_PERMS = JSON.stringify({ request: true, offers: true, accounts: true, driver_phone: true, map: true });   // 2026-12-17 (قرار محمد): الحساب الجديد يطلب نقلة ويشوف طلباته وفلوسه. driver_phone و map بيفضلوا مفتوحين (قرار ٢١ ديسمبر: التواصل صوت ونص من محادثة التطبيق لسه مش مبني في تطبيق العميل)

// رقم موبايل مصري بصيغة 01xxxxxxxxx، أو '' لو غير صالح
function phoneNorm(v) { let d = String(v || '').replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[^\d]/g, ''); if (d.startsWith('0020')) d = '0' + d.slice(4); else if (d.startsWith('20') && d.length === 12) d = '0' + d.slice(2); else if (d.length === 10 && d.startsWith('1')) d = '0' + d; return /^01[0125]\d{8}$/.test(d) ? d : ''; }
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const kindOfUser = (u) => { try { return JSON.parse(u.perms || '{}').kind || ''; } catch { return ''; } };
const signupOf = (userId) => D.db.prepare('SELECT * FROM signups WHERE user_id=? ORDER BY id DESC LIMIT 1').get(userId);
const docsOf = (sid) => D.db.prepare('SELECT * FROM signup_docs WHERE signup_id=? ORDER BY id').all(sid);
// طلبات نقل تجريبية يرسلها العميل قبل تفعيل حسابه: تتحول لطلبات فعلية (بانتظار الموافقة) عند التفعيل، ولا يُنفَّذ منها شيء قبله
const reqsOf = (sid) => D.db.prepare('SELECT id,from_place,to_place,cargo,tons,trucks_needed,notes,created_at,offer,status,deliver_by FROM signup_requests WHERE signup_id=? ORDER BY id DESC').all(sid);
// 2026-12-07 (قرار محمد): حالة الطلب المعلّق باسم واضح لحد ما الورق يتراجع
const PEND = 'بانتظار مراجعة المستندات';
// SIGNUP-PARTY-SWALLOWED-WRITE (٢٨ ديسمبر ٢٠٢٦): كان ALTER أعمى جوّا catch صامت — بيطبع
// «duplicate column name: status» في كل إقلاع، وأي فشل حقيقي كان بيتبلع. القاعدة دلوقتي:
// العمود يتضاف بس لو مش موجود (زي سطر ٤٤)، ولو الإضافة نفسها فشلت ⇒ الخطأ بيطلع مش بيتبلع.
for (const _c of ['status', 'deliver_by']) {
  const _has = D.db.prepare('PRAGMA table_info(signup_requests)').all().some((x) => x.name === _c);
  if (!_has) { try { D.db.exec('ALTER TABLE signup_requests ADD COLUMN ' + _c + ' TEXT'); } catch (e) { console.error('onboard: إضافة عمود ' + _c + ' على signup_requests فشلت — ' + (e && e.message)); throw e; } }
}   // UJ-CLIENT-05: آخر ميعاد تسليم بيتحفظ من طلب ما قبل التفعيل
const MAX_TRIAL = 2;   // 2026-12-07 (قرار محمد): أقصى طلبين معلقين والحساب تحت المراجعة
const docView = (d) => ({ optional: !!d.optional, id: d.id, title: d.optional ? d.title + ' (اختياري)' : d.title, status: d.status, note: d.note || '', name: d.name || '', size: d.size || null, uploaded_at: d.uploaded_at || null, has_file: !!d.stored });
const signupView = (s) => ({ client_class: s.client_class || '', supplier_class: s.supplier_class || '', provider_specialty: s.provider_specialty || '', email: s.email || '', no_account: s.no_account ? 1 : 0, marketing_ok: !!s.marketing_ok, id: s.id, kind: s.kind, kind_name: KINDS[s.kind], name: s.name, phone: s.phone || '', contact: s.contact || '', address: s.address || '', note: s.note || '', trucks_count: s.trucks_count ?? null, status: s.status, reason: s.reason || '', created_at: s.created_at, decided_by: s.decided_by || '', decided_at: s.decided_at || '', ref: s.ref || '', agent: s.agent || '', agent_name: s.agent ? ((AG.byCode(s.agent) || {}).name || '') : '' });

// حد أقصى للمحاولات لكل عنوان (يمنع إغراق النظام بطلبات وهمية)
const hits = new Map();
function limited(key, max, ms) { const now = Date.now(); let r = hits.get(key); if (!r || now - r.t > ms) { r = { n: 0, t: now }; hits.set(key, r); } r.n++; if (hits.size > 5000) for (const [k, v] of hits) if (now - v.t > 3600000) hits.delete(k); return r.n > max; }

// p83: تتبع مصدر التسجيل: «عرفتنا منين» أولاً، بعدين UTM/المرجع، والافتراضي الموقع
const HEARD = { 'واتساب': 'واتساب', 'مكالمة': 'مكالمة', 'شريك / صديق': 'شريك', 'سوشيال ميديا': 'سوشيال', 'عميل قديم': 'عميل قديم', 'الموقع / جوجل': 'الموقع', 'أخرى': 'أخرى' };
function trackSignup(uid, b, req) {
  try {
    const heard = clip(b.heard_from, 40); const u = (b.utm && typeof b.utm === 'object') ? b.utm : {};
    const utm = {}; for (const k of ['source', 'medium', 'campaign', 'term', 'content']) if (u[k]) utm[k] = clip(u[k], 60); if (b.source) utm.source = clip(b.source, 60); if (b.lang) utm.lang = clip(b.lang, 8);
    let ref = clip(b.referrer, 200) || clip(req.headers.referer, 200); let host = ''; try { host = new URL(ref).hostname.toLowerCase(); } catch { ref = ''; }
    const s = String(utm.source || '').toLowerCase(); let ch = HEARD[heard] || null;
    if (!ch) { const t = s + ' ' + host; ch = /whatsapp|wa\.me/.test(t) ? 'واتساب' : /facebook|fb\.|instagram|tiktok|twitter|t\.co|x\.com|linkedin|youtube|snapchat/.test(t) ? 'سوشيال' : 'الموقع'; }
    D.db.prepare('UPDATE signups SET src_channel=?, referrer=?, utm=?, heard_from=? WHERE user_id=?').run(ch, ref || null, Object.keys(utm).length ? JSON.stringify(utm) : null, heard || null, uid);
    // UJ-ADS-4 (2026-12-21): كود الحملة من utm_campaign في رابط الإعلان — بتتحقق إنها حملة موجودة قبل الكتابة
    try { require('./campaignattr').set(uid, utm.campaign || b.campaign || ''); } catch (e) { }
  } catch { /* التتبع ما يوقفش التسجيل */ }
}
function createApplicant({ kind, name, phone, username, salt, hash, email, google_sub, contact, address, note, trucks_count, ip, agent, marketing, client_class, supplier_class, provider_specialty, national_id, ref_code, ref_soft, bad, HttpErr }) {
  return D.tx(() => {
    const uid = Number(D.db.prepare('INSERT INTO users(username,name,role,salt,hash,perms,phone,email,google_sub,active,must_change,created_at) VALUES(?,?,?,?,?,?,?,?,?,1,0,?)').run(username, name, ROLE, salt || null, hash || null, JSON.stringify({ kind }), phone || null, email || null, google_sub || null, D.now()).lastInsertRowid);
    const RF = require('./referral'); RF.myCode(uid);   // 2026-12-11: كود الحساب نفسه يُولَّد مع إنشاء الحساب
    // UJ-RF-1: كود جاي من لينك مشاركة (?ref=) لينك قديم أو كود غلط ما يمنعش التسجيل — الكود اللي المستخدم بيكتبه بإيده بيفضل شرط (كود غلط = الحساب ما بيتعملش)
    if (ref_code) { if (ref_soft) { try { RF.attach(uid, { code: ref_code, kind, phone, ip, bad, HttpErr }); } catch (e) { } } else RF.attach(uid, { code: ref_code, kind, phone, ip, bad, HttpErr }); }   // الكود الذي جاء بالحساب يُحفظ على الحساب نفسه
    // UJ-CLIENT-01 (١ يناير ٢٠٢٧): التصنيف كان بيتحفظ «فرد» بس والشركة تتخزن NULL — فسجل التسجيل
    //   (شاشة الاعتماد) وidverify مايعرفوش إن ده شركة. القاعدة دلوقتي: التصنيف اللي المستخدم اختاره يتخزن زي ما هو.
    const sid = Number(D.db.prepare('INSERT INTO signups(user_id,kind,name,phone,contact,address,note,trucks_count,status,created_at,ip,agent,client_class,supplier_class,provider_specialty,national_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(uid, kind, name, phone || null, contact || null, address || null, note || null, trucks_count ?? null, ST.pending, D.now(), ip || null, agent || null, kind === 'client' ? (client_class || null) : null, supplier_class || null, kind === 'supplier' && supplier_class === 'خدمة' ? (provider_specialty || null) : null, require('./persons').normNid(national_id) || null).lastInsertRowid);
    const ins = D.db.prepare('INSERT INTO signup_docs(signup_id,title,status,requested_by,requested_at,optional) VALUES(?,?,?,?,?,?)');
    // بند ٦٤٩: مزود الخدمة (supplier_class='خدمة') مش ناقل — مستنداته هي SERVICE_PROVIDER_DOCS بدل الـ٥ مستندات الخاصة بالأسطول
    if (kind === 'client' && client_class === 'فرد') { for (const [t, op] of INDIV_DOCS) ins.run(sid, t, DOC.need, 'النظام', D.now(), op); }
    else if (kind === 'supplier' && supplier_class === 'خدمة') { for (const t of SERVICE_PROVIDER_DOCS) ins.run(sid, t, DOC.need, 'النظام', D.now(), 0); }
    // UJ-SIGNUP-NID: قايمة DEFAULT_DOCS فيها نصوص و[نص، اختياري] مع بعض — العنصر اللي جاي مصفوفة
    // كان بيتبعت كباراميتر SQL ويرمي ٥٠٠ «cannot be bound». بنفكّه هنا بنفس شكل INDIV_DOCS.
    else for (const ent of DEFAULT_DOCS[kind]) { const [t, op] = Array.isArray(ent) ? ent : [ent, 0]; ins.run(sid, t, DOC.need, 'النظام', D.now(), op ? 1 : 0); }
    // 2026-12-22: المخدرات والفيش بقوا إجباريين (DEFAULT_DOCS) — هنا الاختياري بس (تصريح دخول/تأشيرة)
    if (kind === 'driver') for (const t of DQ.DRIVER_OPTIONAL) ins.run(sid, t, DOC.need, 'النظام', D.now(), 1);   // اختيارية: التفعيل لا يتعطل لو ناقصة
    // SIGNUP-CREATES-NO-PARTY (٢٥ ديسمبر ٢٠٢٦): كان المستخدم بيتسجل و users.party = null، فكل شاشة بوابة
    // بترجّع ٤٠٤ لحد ما الإدارة تعتمد وتعمل الطرف. دلوقتي الطرف بيتعمل وقت التسجيل بحالة «بانتظار الموافقة»
    // و«غير نشط» (مش بيدخل قوايم التشغيل ولا حسابات الفلوس)، وconvert بيعيد استخدامه بدل ما يعمل طرف تاني.
    if (kind === 'client' || kind === 'supplier') {
      try {
        const _pc = D.insert('parties', { name, type: kind === 'client' ? 'عميل مباشر' : 'مورد', phone: phone || null, contact: contact || null, address: address || null, reg_date: String(D.now()).slice(0, 10), status: 'غير نشط', approval: 'بانتظار الموافقة', source: 'تطبيق', client_class: kind === 'client' ? (client_class || null) : null, supplier_class: kind === 'supplier' ? (supplier_class || null) : null, provider_specialty: kind === 'supplier' && supplier_class === 'خدمة' ? (provider_specialty || null) : null, national_id: (kind === 'client' && national_id) ? require('./persons').normNid(national_id) : null, notes: note || null }, username);   // UJ-CLIENT-01: الرقم القومي بيتحفظ على الطرف نفسه، والـD.insert بيعمل الشخص ويربطه
        D.db.prepare('UPDATE users SET party=? WHERE id=?').run(_pc, uid);
        // CLIENT-AUTO-APPROVE (٢٩ ديسمبر ٢٠٢٦، قرار محمد): العميل الجديد بيتفتح على طول — مفيش «قيد المراجعة».
        //   الصلاحيات زي ما هي (نفس permsOf) — الفتح معناه «مفيش انتظار مراجعة»، مش صلاحيات أوسع.
        if (kind === 'client') {
          try {
            // withTest: القراءة/التحديث لازم يشوفوا الصف اللي اتكتب في سياق تيست (is_test=1) — برود مفيش فرق.
            D.withTest(() => {
            const _pcode = (D.db.prepare('SELECT party FROM users WHERE id=?').get(uid) || {}).party || _pc;
            // PENDING-BUT-CAN-ORDER (٢٩ ديسمبر ٢٠٢٦، قرار محمد): الحساب بيفضل «بانتظار المراجعة» و«غير نشط»
            //   زي ما التسجيل عمله — مفيش اعتماد تلقائي. اللي بيتغيّر: الدور «بوابة» عشان يقدر يدخل ويطلب،
            //   والجلسة مسموحة للطرف اللي «بانتظار المراجعة» (server.js sessWhy).
            try { D.db.prepare('UPDATE users SET role=? WHERE id=? AND role=?').run(require('./portal').ROLE, uid, ROLE); } catch (e) { }
            // PARTY-NOT-DISABLED (مواصفة وكيل النشر): الطرف يفضل «نشط» عشان مفيش «الحساب موقوف»،
            //   والاعتماد بيفضل «بانتظار الموافقة» — والمراجعة بتغيّره هو، مش حالة الطرف.
            try { D.db.prepare("UPDATE parties SET status='نشط', approval='بانتظار الموافقة' WHERE code=? OR phone=?").run(String(_pcode), String(phone || '')); } catch (e) { }
            D.audit(String(phone || username || uid), 'client_pending_can_order', 'parties', String(_pcode), { kind, signup_status: ST.pending });
            });
          } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'onboard.js:auto_approve' }); } catch (e2) { } }
        }
      } catch (e) {
        // SIGNUP-PARTY-NO-SWALLOW (٢٩ ديسمبر ٢٠٢٦، أمر main): الخطأ مايتبلعش — بيتسجل ويتطلع.
        try { require('./procsafe').note('signup_party_failed', e, { where: 'onboard.js:signup_party', uid }); } catch (e2) { }
        try { D.audit(String(phone || username || uid), 'signup_party_failed', 'users', String(uid), { err: String((e && e.message) || e).slice(0, 300) }); } catch (e3) { }
        console.error('[signup] party create failed:', (e && e.message) || e);
        throw e;
      }
    }
    if (marketing) D.db.prepare('UPDATE signups SET marketing_ok=1, marketing_at=? WHERE id=?').run(D.now(), sid);
    D.audit(username, 'signup', 'signups', String(sid), { kind, name, via: google_sub ? 'google' : 'phone', agent: agent || undefined }); return uid;
  });
}

// ---------- الدخول بجوجل: التحقق من توكن الهوية (RS256) بمفاتيح جوجل المعلنة ----------
let jwks = { at: 0, keys: [] };
let fetchKeys = async () => { const r = await fetch('https://www.googleapis.com/oauth2/v3/certs', { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('jwks ' + r.status); return (await r.json()).keys || []; };
// خطاف اختبار محلي فقط: مفاتيح جوجل بديلة من ملف (غير مستخدم على الاستضافة — تغيير متغيرات البيئة ممنوع هناك)
if (process.env.DIZIEL_GOOGLE_TEST_JWKS) { try { const keys = JSON.parse(require('fs').readFileSync(process.env.DIZIEL_GOOGLE_TEST_JWKS, 'utf8')); fetchKeys = async () => keys; } catch { /* يفضل الافتراضي */ } }
// 2026-12-18: GIS في وضع redirect بيبعت form-urlencoded مش JSON. القارئ ده
// بيجرّب JSON الأول وبعدين form — ومستخدَم في مسار جوجل بس، readBody بتاع
// باقي المسارات زي ما هو.
function readBodyAny(req, limit) {
  return new Promise((resolve) => {
    let b = ''; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > (limit || 200000)) { req.destroy(); resolve({}); } else b += c; });
    req.on('end', () => {
      try { return resolve(JSON.parse(b || '{}')); } catch (e) {}
      try {
        const o = Object.fromEntries(new URLSearchParams(b || ''));
        Object.defineProperty(o, '__form', { value: true, enumerable: false });
        return resolve(o);
      } catch (e2) { resolve({}); }
    });
    req.on('error', () => resolve({}));
  });
}

async function googleVerify(credential, clientId) {
  const parts = String(credential || '').split('.'); if (parts.length !== 3) return null;
  let head, body; try { head = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')); body = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); } catch { return null; }
  if (head.alg !== 'RS256' || !head.kid) return null;
  if (Date.now() - jwks.at > 6 * 3600000 || !jwks.keys.some(k => k.kid === head.kid)) { try { jwks = { at: Date.now(), keys: await fetchKeys() }; } catch { if (!jwks.keys.length) return null; } }
  const jwk = jwks.keys.find(k => k.kid === head.kid); if (!jwk) return null;
  let ok = false; try { ok = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url')); } catch { return null; }
  const now = Date.now() / 1000;
  if (!ok || body.aud !== clientId || !['accounts.google.com', 'https://accounts.google.com'].includes(body.iss) || !(body.exp > now - 30) || !body.sub || !body.email || body.email_verified === false) return null;
  return { sub: String(body.sub), email: String(body.email).toLowerCase().slice(0, 120), name: clip(body.name || body.email, 80), hd: body.hd ? String(body.hd).toLowerCase() : '' };
}

// ---------- مسارات عامة: إنشاء حساب / دخول بجوجل ----------
async function publicRoute({ req, res, p, method, send, readBody, bad, HttpErr, ip, newSession, staffGoogle }) {
  if (await require('./emailauth').route({ req, res, p, method, send, readBody, bad, HttpErr, ip, newSession })) return true;   // التحقق بالإيميل: كود التسجيل + دخول بكود بدون باسورد (قرار محمد 2026-12-07)
  if (p[0] === 'signup' && p[1] === 'options' && method === 'GET') {   // UJ-VENDOR-05: أنواع الحساب من السيرفر بدل ما التطبيق يثبّت تلات أنواع
    return send(res, 200, {
      kinds: [
        { kind: 'client', ar: KINDS.client, en: 'Client' },
        { kind: 'supplier', ar: KINDS.supplier, en: 'Supplier' },
        { kind: 'driver', ar: KINDS.driver, en: 'Driver' },
        { kind: 'agent', ar: KINDS.agent, en: 'Agent' },
      ],
      // أنواع حساب تطبيق الشريك الأربعة — مزود الخدمة هو الدور الرابع (قرار محمد ١٩ ديسمبر ٢٠٢٦)
      partner_types: [
        { key: 'owner', kind: 'supplier', party_type: 'مالك فرد', supplier_class: null, ar: 'مالك عربية', en: 'Truck owner' },
        { key: 'agent', kind: 'agent', party_type: 'مورد', supplier_class: null, ar: 'وكيل', en: 'Agent' },
        { key: 'driver', kind: 'driver', party_type: null, supplier_class: null, ar: 'سائق', en: 'Driver' },
        { key: 'service_provider', kind: 'supplier', party_type: 'مورد', supplier_class: 'خدمة', ar: 'مزود خدمة', en: 'Service provider' },
      ],
      supplier_classes: [
        { key: 'عام', ar: 'عام', en: 'General' },
        { key: 'فرد', ar: 'فرد', en: 'Individual' },
        { key: 'خدمة', ar: 'خدمة', en: 'Service provider' },
      ],
      // APP-CLIENT-SIGNUP-CLIENT-CLASS (٢٨ ديسمبر ٢٠٢٦): نوع العميل إجباري في التسجيل، والتطبيق بياخد
      // القوايم كلها من الرد ده — فالقايمة لازم تكون هنا كمان، بنفس شكل supplier_classes.
      client_classes: (M.FIXED.client_classes || []).map((c) => ({ key: c, ar: c, en: c === 'شركة' ? 'Company' : c === 'فرد' ? 'Individual' : c })),
      provider_specialties: PROVIDER_SPECIALTIES,
      tracks: AG.TRACKS,
    }), true;
  }
  if (p[0] === 'terms' && method === 'GET') return send(res, 200, { version: TERMS_VERSION, at: TERMS_VERSION, url: TERMS_URL }), true;
  if (p[0] === 'signup' && method === 'POST') {
    const busy = () => new HttpErr(429, 'محاولات كثيرة. حاول بعد ساعة أو تواصل معنا على الواتساب.'); if (limited('sa|' + ip, 40, 3600000)) throw busy();
    const b = await readBody(req); if (b.website) return send(res, 200, { ok: true }), true;
    // 2026-12-24 (أمر-٣٠٥): التطبيقات المنشورة وصفحة المورد مش بتبعت accept_terms — الرفض هنا كان هيقفل التسجيل.
    // بقى: التسجيل بيمشي، والحساب بيتعلّم terms_need=1، وبوابته في server.js بتطلب الموافقة قبل أي خطوة.
    const _termsOk = (b.accept_terms === true);
    let INV = null; if (b.invite) { INV = require('./invites').byCode(b.invite); if (!INV) throw bad('كود الدعوة غير صحيح أو أُلغي.'); }   // 2026-12-08: حملات الدعوة — النوع بيتحدد من الكود ومش من الفورم
    // INVITE-PARTY: نوع الطرف في دعوة المورد بيتنقل للحساب — وفئة المورد بتتحدد منه، مش من الفورم.
    const _invParty = (INV && INV.party_type) ? require('./invites').partyOf(INV.party_type) : null;
    const kind = String(INV ? INV.kind : b.kind || ''); if (!KINDS[kind]) throw bad('اختر نوع الحساب');
    const name = clip(b.name, 120); if (name.length < 3) throw bad('اكتب الاسم كاملاً');
    const phone = phoneNorm(b.phone); if (!phone) throw bad('رقم الموبايل غير صحيح. اكتبه 11 رقم، مثال: 01XXXXXXXXX');
    const noPw = kind === 'supplier' && !b.password;   // قرار ٤ ديسمبر: طلب انضمام من غير باسورد، ومفيش حساب لحد ما الإدارة توافق
    if (!noPw) require('./pwpolicy').assert(b.password, kind, bad);   // PW-POLICY: الرقم من الإعدادات حسب نوع الحساب (شريك ٨ · ستاف ١٦)
    {   // SIGNUP-HALF-CREATED: لو الحساب موجود بس لسه مش متأكد (بريد مش متحقَّق) ⇒ مفيش طريق مسدود:
        //   الرسالة بتقول يكمّل التحقق بدل «له حساب بالفعل» اللي كان بيقفل الباب.
        const _ex = D.db.prepare('SELECT id,email,email_verified,role FROM users WHERE username=? OR phone=?').get(phone, phone);
        if (_ex) {
          const _unverified = String(_ex.email_verified == null ? '' : _ex.email_verified) !== '1' && String(_ex.email_verified == null ? '' : _ex.email_verified) !== 'true';
          if (_ex.email && _unverified) {
            throw bad('حسابك موجود بالفعل بس محتاج تأكيد البريد. افتح صفحة الدخول واضغط «أرسل كود التحقق» على ' + require('./otp').mask(String(_ex.email)) + '.');
          }
          throw bad('هذا الرقم له حساب بالفعل. سجّل الدخول، وإن نسيت كلمة المرور فتواصل معنا.');
        }
    }
    if (noPw && D.db.prepare('SELECT 1 FROM signups WHERE kind=? AND phone=? AND status=?').get('supplier', phone, ST.pending)) throw bad('فيه طلب انضمام بنفس الرقم مستني المراجعة بالفعل. هنتواصل معاك.');
    if (D.db.prepare('SELECT COUNT(*) c FROM signups WHERE status=?').get(ST.pending).c > 500) throw new HttpErr(429, 'التسجيل متوقف مؤقتاً. تواصل معنا على الواتساب.');
    if (limited('su|' + ip, 8, 3600000) || limited('su|all', 300, 3600000)) throw busy();      // حسابات جديدة فعلاً: 8 في الساعة لكل عنوان
    let agent = null; if (b.agent && (kind === 'driver' || kind === 'supplier')) { const a = AG.activeAgent(String(b.agent).trim().toUpperCase()); if (!a) throw bad('كود الوكيل غير صحيح. اتأكد منه مع الوكيل أو سيبه فاضي.'); agent = a.code; }   // سجّل عن طريق وكيل ديزل
    let scls = clip(b.supplier_class, 10);
    if (kind === 'supplier' && _invParty) scls = require('./invites').partySupplierClass(_invParty);   // INVITE-PARTY: مالك فرد ← فرد · مزوّد خدمة ← خدمة · وكيل/تاني ← عام
    if (kind === 'supplier' && scls !== 'عام' && scls !== 'فرد' && scls !== 'خدمة') throw bad('اختر نوع المورد: عام أو فرد أو خدمة');    // قرار ٤ ديسمبر: نوع المورد إلزامي من السيرفر لا من الفورم فقط — بند ٦٤٩ ضاف «خدمة»
    const pspec = clip(b.provider_specialty, 20); if (kind === 'supplier' && scls === 'خدمة' && !PROVIDER_SPECIALTIES.includes(pspec)) throw bad('اختر تخصص مزود الخدمة (قطع غيار/سولار/زيوت/كروت/كاوتش/تأمين)');   // بند ٦٤٩
    const ccls = clip(b.client_class, 10); if (kind === 'client' && ccls !== 'فرد' && ccls !== 'شركة') throw bad('اختار نوع العميل: فرد أو شركة');
    // UJ-CLIENT-01 (٣١ ديسمبر ٢٠٢٦): الرقم القومي إجباري لكل شخص طبيعي — قاعدة محمد (persons.js، قرار ٢٠٢٦-١٢-١٠).
    //   العميل الفرد: رقمه هو، ولازم ١٤ رقم قبل ما الحساب يتعمل. العميل الشركة: الشخص الاعتباري مش شخص طبيعي
    //   (نفس قاعدة أمر-180 في persons.js)، وبطاقة المسؤول مستند إجباري بعد التسجيل في idverify — فمش بنفرض
    //   الرقم القومي على السجل التجاري. الرقم بيتخزن على signups وparties، وD.insert بيعمل صف الشخص في
    //   persons ويربطه بالطرف (persons.linkAfterInsert) — فكل حساب عميل فرد بقى له شخص مسجّل برقمه.
    //   الأدوار المتعددة: مفيش منع تكرار الرقم بين نوع وآخر — نفس الشخص ممكن يكون عميل ومالك (CLIENT-ROLE-SWITCH).
    const PN = require('./persons');
    const nid = PN.normNid(String(b.national_id == null ? '' : b.national_id).replace(/[٠-٩]/g, (c) => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)));
    if (kind === 'client') {
      if (ccls === 'فرد' && !nid) throw bad('اكتب الرقم القومي (١٤ رقم) — إجباري لكل شخص.');
      if (nid && !PN.validNid(nid)) throw bad('الرقم القومي لازم ١٤ رقم — اللي اتكتب ' + nid.length + ' رقم.');
    }   // PARTY-CLIENT-CLASS (٢٥ ديسمبر): التصنيف بيتحفظ على الطرف نفسه مش على التسجيل بس — reqquote بيقرا parties.client_class
    let contact = clip(b.contact, 80); if (kind === 'agent') {   // للوكيل: الخانة دي = مجال الوكالة (UJ-AGENT-02)
      if (!clip(b.address, 200)) throw bad('اكتب المحافظة والمنطقة التي ستعمل بها');
      if (!AG.TRACKS.includes(String(b.contact || ''))) throw bad('اختر مجال الوكالة: ' + AG.TRACKS.join(' · '));
      contact = String(b.contact);
    }
    const MLm = require('./mail'); const email = String(b.email || '').trim().toLowerCase().slice(0, 120);
    // قرار محمد ٣١ ديسمبر ٢٠٢٦: **الإيميل إجباري في التسجيل** — بيقفل SIGNUP-NO-EMAIL-FIELD والبندين التابعين له.
    //   كان اختياري بقرار ٢٥٧٩٢٩٧٣٩ (٢٦ ديسمبر)، والنتيجة إن الناس بتسجّل بلا إيميل وتتوقف عند التفعيل
    //   (onboard بيرفض التفعيل من غير إيميل) وتعمل حساب تاني عشان تحط إيميل. مسار إضافة الإيميل بعد كده
    //   من «بياناتي» سايب زي ما هو للحسابات القديمة. الستاف ليهم مسار تاني (POST /api/users).
    if (!email) throw bad('الإيميل مطلوب — كود التحقق بيتابعت عليه.');
    if (!MLm.EMAIL_RE.test(email)) throw bad('اكتب إيميل صحيح، مثال: name@gmail.com');
    if (D.db.prepare('SELECT 1 FROM users WHERE lower(email)=?').get(email)) throw bad('هذا الإيميل مستخدم على حساب آخر. اكتب إيميلًا آخر أو سجّل الدخول.');
    if (D.db.prepare('SELECT 1 FROM signups WHERE lower(email)=? AND status=?').get(email, ST.pending)) throw bad('فيه طلب تسجيل بالإيميل ده مستني المراجعة.');
    const tc = Math.trunc(+b.trucks_count);
    if (noPw) {   // طلب انضمام مورد: سجل بانتظار المراجعة من غير حساب، والحساب يُعمل وقت الموافقة
      const sid = Number(D.db.prepare('INSERT INTO signups(user_id,kind,name,phone,contact,address,note,trucks_count,status,created_at,ip,agent,client_class,supplier_class,provider_specialty,email,no_account) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(0, kind, name, phone, contact, clip(b.address, 200), clip(b.note, 500), Number.isFinite(tc) && tc > 0 && tc < 10000 ? tc : null, ST.pending, D.now(), ip || null, agent || null, null, scls, scls === 'خدمة' ? pspec : null, email, 1).lastInsertRowid);
      // SIGNUP-DOCS-SEED (٢٩ ديسمبر ٢٠٢٦): طلب الانضمام من غير حساب (المورد/المالك من الموقع) كان
      // بيتخلق بـ٠ خانة مستندات، فوكيل المسار كان بيعمل خانات بأسماء من عنده والحارس (candrules)
      // بيرفض الاعتماد لأن الاسم مش مطابق لشرط إجباري. بنزرع هنا نفس خانات المسار العادي.
      try {
        const _ins = D.db.prepare('INSERT INTO signup_docs(signup_id,title,status,requested_by,requested_at,optional) VALUES(?,?,?,?,?,?)');
        if (kind === 'supplier' && scls === 'خدمة') { for (const t of SERVICE_PROVIDER_DOCS) _ins.run(sid, t, DOC.need, 'النظام', D.now(), 0); }
        else if (kind === 'client' && String(b.client_class || '') === 'فرد') { for (const [t, op] of INDIV_DOCS) _ins.run(sid, t, DOC.need, 'النظام', D.now(), op); }
        else if (DEFAULT_DOCS[kind]) { for (const ent of DEFAULT_DOCS[kind]) { const [t, op] = Array.isArray(ent) ? ent : [ent, 0]; _ins.run(sid, t, DOC.need, 'النظام', D.now(), op ? 1 : 0); } }
      } catch (e) { try { require('./procsafe').note('swallowed_write:signup_docs_seed', e, { where: 'onboard.js:noPw' }); } catch (x) {} }
      const utm = {}; if (b.source) utm.source = clip(b.source, 60); if (b.lang) utm.lang = clip(b.lang, 8); const _u = (b.utm && typeof b.utm === 'object') ? b.utm : {}; if (_u.campaign) utm.campaign = clip(_u.campaign, 60);
      D.db.prepare('UPDATE signups SET src_channel=?, referrer=?, utm=?, marketing_ok=?, marketing_at=? WHERE id=?').run('الموقع', clip(req.headers.referer, 200) || null, Object.keys(utm).length ? JSON.stringify(utm) : null, b.marketing === true ? 1 : 0, b.marketing === true ? D.now() : null, sid);
      try { const _c = require('./campaignattr'); const _v = _c.codeOf(utm.campaign || b.campaign); if (_v && _c.exists(_v)) D.db.prepare('UPDATE signups SET campaign=? WHERE id=?').run(_v, sid); } catch (e) { require('./procsafe').note('swallowed_write:campaign_tag', e, { where: 'onboard.js:signup' }); }   // UJ-ADS-4: نفس المصدر — كود حملة موجود بس
      D.audit(phone, 'signup_request', 'signups', String(sid), { kind, supplier_class: scls, provider_specialty: scls === 'خدمة' ? pspec : undefined, source: b.source || undefined });
      if (_invParty) { try { D.db.prepare('UPDATE signups SET party_type=? WHERE id=?').run(_invParty, sid); } catch (e) { require('./procsafe').note('swallowed_write:invite_party', e, { where: 'onboard.js:noPw' }); } }   // INVITE-PARTY
      if (INV) { try { require('./invites').markSignup(INV.code, { sid, uid: 0, phone }); } catch (e) {} }
      return send(res, 200, { ok: true, pending: true, id: sid, name, supplier_class: scls, provider_specialty: scls === 'خدمة' ? pspec : undefined }), true;
    }
    // كود الإحالة (2026-12-11): تطبيق العميل بيبعته في خانة agent، والتسجيل الصريح في ref_code/code. كود غلط = الحساب ما بيتعملش.
    let refCode = clip(b.ref_code || b.code, 30); if (!refCode && kind === 'client') refCode = clip(b.agent, 30);   // تطبيق العميل فقط هو الذي يرسل كود الإحالة في خانة agent (السائق/المورد يرسلون كود الوكيل هناك)
    const h = D.hashPw(String(b.password));
    const uid = createApplicant({ kind, name, phone, username: phone, salt: h.salt, hash: h.hash, email, contact, national_id: nid || b.national_id, address: clip(b.address, 200), note: clip(b.note, 500), trucks_count: Number.isFinite(tc) && tc > 0 && tc < 10000 ? tc : null, ip, agent, marketing: b.marketing === true, client_class: kind === 'client' ? ccls : null, supplier_class: kind === 'supplier' ? scls : null, provider_specialty: kind === 'supplier' && scls === 'خدمة' ? pspec : null, ref_code: refCode, ref_soft: b.ref_soft === true, bad, HttpErr });
    if (_termsOk) recordTerms(uid, (signupOf(uid) || {}).id, kind, b, req, ip, 'web');
    else { try { D.db.prepare('UPDATE users SET terms_need=1 WHERE id=?').run(uid); } catch (e) { require('./procsafe').note('terms_need_flag', e); } }
    trackSignup(uid, b, req);
    if (_invParty) { try { const _sg = signupOf(uid) || {}; if (_sg.id) D.db.prepare('UPDATE signups SET party_type=? WHERE id=?').run(_invParty, _sg.id); } catch (e) { require('./procsafe').note('swallowed_write:invite_party', e, { where: 'onboard.js:signup' }); } }   // INVITE-PARTY: النوع بيتسجل مع الحساب وقت التسجيل
    if (INV) { try { require('./invites').markSignup(INV.code, { sid: (signupOf(uid) || {}).id, uid, phone }); } catch (e) {} }
    if (email) D.db.prepare('UPDATE users SET email=? WHERE id=?').run(email, uid);
    if (!email) {   // مفيش إيميل ⇒ مفيش كود تحقق بريد. الحساب بيتعمل «بانتظار الموافقة» زي أي تسجيل، والدخول بعد الاعتماد.
      try { D.audit(phone, 'signup_no_email', 'signups', String(uid), { kind }); } catch (e) {}
      // SIGNUP-INSTANT-SESSION (٢٩ ديسمبر ٢٠٢٦، قرار محمد): مسار «اسم + موبايل + رقم سري» بيدخل على طول.
      //   كان بيرجّع من غير جلسة، والمستخدم يضطر يعمل دخول تاني بعد التسجيل.
      return send(res, 200, { ok: true, no_email: true, phone }, newSession ? { 'Set-Cookie': newSession(uid) } : undefined), true;
    }
    const urow = D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
    const rr = await require('./emailauth').issueAndDeliver(urow, 'كود تأكيد الحساب — ديزل', require('./otp').bindOf(req).did); const via = rr.via;
    D.audit(phone, 'signup_otp', 'signups', String(uid), { email, via });
    // SIGNUP-HALF-CREATED (١ يناير ٢٠٢٧): كان بيرمي ٥٠٣ بعد ما الحساب والطرف اتعملوا فعلًا —
    //   المستخدم يشوف «تعذر إرسال الكود»، ولو جرّب تاني ياخد «هذا الرقم له حساب بالفعل» ⇒ طريق مسدود:
    //   حساب موجود ومفيش طريقة يكمّل. بقى الرد ٢٠٠ بحالة واضحة (code_sent:false) والحساب بيفضل،
    //   والمستخدم يبعت الكود تاني من صفحة الدخول (auth/otp/send) — مفيش صفوف بتتمسح ومفيش طريق مسدود.
    if (via === 'failed') {
      try { D.audit(phone, 'signup_otp_failed_after_create', 'signups', String(uid), { email }); } catch (e) { }
      return send(res, 200, { ok: true, need_email_otp: true, code_sent: false, email: require('./otp').mask(email), phone,
        message: 'الحساب اتعمل. كود التحقق ما اتبعتش دلوقتي — افتح صفحة الدخول واضغط «أرسل كود التحقق» تاني.' }, rr.cookie ? { 'Set-Cookie': rr.cookie } : undefined), true;
    }
    return send(res, 200, { ok: true, need_email_otp: true, code_sent: true, email: require('./otp').mask(email), phone }, rr.cookie ? { 'Set-Cookie': rr.cookie } : undefined), true;   // لا جلسة قبل تأكيد الكود
  }
  if (method === 'POST' && (p[0] === 'google' || (p[0] === 'login' && p[1] === 'google'))) {   // 2026-12-09: /api/login/google نفس مسار /api/google (بند تسجيل الدخول بجوجل)
    const clientId = D.getSettings().google_client_id; if (!clientId) throw bad('الدخول بجوجل غير مفعّل');
    if (limited('g|' + ip, 40, 3600000)) throw new HttpErr(429, 'محاولات كثيرة، حاول لاحقاً');
    const b = await readBodyAny(req, 20000);   // 2026-12-18: بيقبل JSON (التطبيق) و form (GIS redirect)
    // 2026-12-11 (قرار محمد): نقبل credential و id_token مع بعض — النسخ القديمة من التطبيقات بتبعت id_token. التحقق نفسه ما اتغيرش.
    const g = await googleVerify(String(b.credential || b.id_token || ''), clientId);
    // 2026-12-12: الحارس ده كان مدفون جوه تعليق في آخر السطر، فالتوكن الغلط كان بيوصل لـstaffGoogle بـnull ويرمي TypeError ويرجع 500 بدل 401.
    if (!g) throw new HttpErr(401, 'تعذر التحقق من حساب جوجل. حاول مرة أخرى.');
    if (staffGoogle) { const r = await staffGoogle(g, b); if (r) return send(res, 200, { ok: true }, { 'Set-Cookie': r.cookies }), true; }   // موظف/مالك: إيميل الشركة المسجل على حسابه (قرار المالك 50808008 و50808429)
    let u = D.db.prepare('SELECT * FROM users WHERE google_sub=?').get(g.sub);
    if (u && !u.active) { const s = signupOf(u.id); throw new HttpErr(403, s && s.status === ST.no ? `تم رفض طلب التسجيل${s.reason ? ': ' + s.reason : ''}` : 'الحساب موقوف حالياً، فمش هينفع تدخل. لو لسه مسجّل جديد: استنى رسالة التفعيل من الشركة. لو حسابك قديم أو محتاج تفعيل: كلّم الشركة على واتساب أو الإيميل info@diziel.com وقولهم رقم موبايلك المسجّل.'); }
    if (!u) {
      const kind = String(b.kind || ''); if (!KINDS[kind]) return send(res, 404, { error: 'لا يوجد حساب مرتبط بحساب جوجل هذا. اضغط "إنشاء حساب" أولاً.', need_signup: true }), true;
      if (limited('su|' + ip, 8, 3600000)) throw new HttpErr(429, 'محاولات كثيرة. حاول بعد ساعة.');
      if (D.db.prepare('SELECT 1 FROM users WHERE username=?').get(g.email)) throw bad('هذا الإيميل له حساب بالفعل. سجّل الدخول باسم المستخدم وكلمة المرور.');
      const uid = createApplicant({ kind, name: g.name, phone: null, username: g.email, email: g.email, google_sub: g.sub, ip }); u = { id: uid, username: g.email }; D.db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(uid); trackSignup(uid, b, req);   // إيميل جوجل متأكد من جوجل نفسها
    }
    // p54h20 (ملاحظة المالك 51759943): نفس فحوصات الدخول العادي — حظر الجهاز، قيد الحساب الواحد للجهاز، وربط الجلسة بالجهاز
    const DV = require('./devices');
    const didOld = (String(req.headers.cookie || '').match(/(?:^|;\s*)did=([a-f0-9]{32})/) || [])[1], did = DV.validDid(didOld) ? didOld : DV.newDid();
    const didCk = !DV.validDid(didOld) ? `did=${did}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${2 * 365 * 86400}${process.env.COOKIE_SECURE === '1' ? '; Secure' : ''}` : null;
    const errCk = (e) => { if (didCk) e.ck = didCk; return e; };
    if (DV.isBlocked(u.id, did)) { D.audit(u.username, 'login_blocked_device', 'users', u.username); throw errCk(new HttpErr(403, 'هذا الجهاز محظور من حسابك. تواصل مع الإدارة.')); }
    if (require('./flags').flagOn(D.getSettings().device_single_account)) { const oa = DV.otherAccount(u.id, did); if (oa) { D.audit(u.username, 'login_device_other_account', 'users', u.username, { other: oa }); throw errCk(new HttpErr(403, 'هذا الجهاز مستخدم بحساب آخر حاليًا. سجّل الخروج من الحساب الآخر أو تواصل مع مدير النظام.')); } }
    // قرار المالك 51815482: كود إيميل بعد تحقق جوجل للعميل، زي الدخول العادي حرفيًا (قاعدة portal_login_otp) — مع ربط الجلسة بالجهاز وتأكيده مرة واحدة حسب القاعدة
    const OTPm = require('./otp'), dtdTok = (String(req.headers.cookie || '').match(/(?:^|;\s*)dtd=([a-f0-9]{64})/) || [])[1]; let gOtpOk = false;   // p54h20 (51835528): الجهاز الموثوق يتخطى كود الإيميل
    if (u.role === require('./portal').ROLE && D.getSettings().portal_login_otp !== false && !FASTLOGIN() && !OTPm.trustOk(u, dtdTok)) {
      const CH = require('./channels').active(), em = String(u.email || g.email || '').trim();
      if (!CH.available(u)) D.audit(u.username, 'login_otp_skipped', 'users', u.username, { why: CH.why(u), via: 'google' });
      else if (!b.otp) {
        const code = OTPm.issue(u, did);
        if (code) {
          if (process.env.DIZIEL_OTP_ECHO_FILE) require('fs').appendFileSync(process.env.DIZIEL_OTP_ECHO_FILE, u.username + ' ' + code.code + '\n');
          else { let okSend = false; try { okSend = await CH.send(u, code.code, 5); } catch {} if (!okSend) throw errCk(new HttpErr(503, 'تعذر إرسال كود الدخول للإيميل. حاول بعد شوية أو تواصل مع مدير النظام.')); }
          D.audit(u.username, 'login_otp_sent', 'users', u.username, { channel: CH.id, via: 'google' });
        }
        return send(res, 401, { error: `بعتنا كود من 6 أرقام على إيميلك ${OTPm.mask(em)}. اكتبه هنا (صالح 5 دقايق).`, need_email_otp: true }, { 'Set-Cookie': [didCk, code && code.cookie].filter(Boolean) }), true;
      } else if (!OTPm.verify(u, b.otp, OTPm.bindOf(req))) { D.audit(u.username, 'login_otp_fail', 'users', u.username, { via: 'google' }); return send(res, 401, { error: 'الكود غير صحيح أو منتهي. ارجع وابدأ الدخول من جديد.', need_email_otp: true }, didCk ? { 'Set-Cookie': didCk } : {}), true; }
      else gOtpOk = true;
    }
    D.db.prepare('UPDATE users SET last_login=? WHERE id=?').run(D.now(), u.id); D.audit(u.username, 'login', 'users', u.username, { via: 'google' });
    const sck = newSession(u.id); DV.tag(sck.slice(sck.indexOf('=') + 1, sck.indexOf(';')), did, req.headers['user-agent'], ip);
    const cks = [sck]; if (didCk) cks.push(didCk); if (gOtpOk && b.remember) cks.push(OTPm.trustIssue(u, process.env.COOKIE_SECURE === '1'));
    // 2026-12-18: طلب جاي من جوجل في وضع redirect = المتصفح بيتنقّل، فبنرجّعه للتطبيق بدل JSON خام
    if (b.__form) { res.writeHead(303, { Location: '/app/client/', 'Set-Cookie': cks }); res.end(); return true; }
    return send(res, 200, { ok: true }, { 'Set-Cookie': cks }), true;
  }
  return false;
}
// رسالة أوضح عند محاولة دخول حساب مرفوض (بعد التأكد من كلمة المرور)
// SIGNUP-EMAIL-RULES (٢٩ ديسمبر ٢٠٢٦): الإيميل اختياري للعميل والشريك في التسجيل (تحقق صيغة + مش مكرر)،
// واللي بيسجل بإيميل بيدخل بكود على الإيميل، واللي من غير إيميل حسابه **يستنى اعتماد الشركة قبل أول طلب**.
// القاعدة هنا هي المرجع الوحيد للحارس ده (مش مكتوبة في مكان تاني):
//   عنده إيميل ⇒ مسار الكود بالبريد، مفيش انتظار اعتماد.
//   من غير إيميل + صف تسجيل لسه «بانتظار المراجعة» ⇒ مفيش أول طلب قبل الاعتماد.
//   من غير إيميل ومفيش صف تسجيل (حساب عملته الشركة بنفسها) ⇒ مفيش قاعدة (الشركة هي اللي عملته).
function needsApprovalBeforeOrder(u) {
  if (!u || !u.id) return false;
  // القراءة من صف المستخدم في القاعدة مش من الكائن المار: كائن الجلسة ممكن يكون نسخة قديمة
  // (الكاش) من قبل ما الإيميل يتكتب في التسجيل — والحارس مايغلطش في الاتجاهين.
  const row = D.db.prepare('SELECT role, email FROM users WHERE id=?').get(u.id) || {};
  const role = String(row.role || u.role || '');
  if (role !== ROLE && role !== 'portal') return false;
  if (String(row.email || '').trim()) return false;
  let s = null;
  try { s = signupOf(u.id); } catch (e) { s = null; }
  if (!s) return false;
  const st = String(s.status || '');
  return st === '' || st === ST.pending;
}
function loginBlockReason(userRow) {
  const s = signupOf(userRow.id); if (!s) return null;
  if (s.status === ST.no) return `تم رفض طلب التسجيل${s.reason ? ': ' + s.reason : ''}. للاستفسار تواصل مع الشركة.`;
  // ٢٢ ديسمبر ٢٠٢٦: حساب بوابة اتسجل ولسه بانتظار المراجعة كان بيدخل ويشوف ٤٠٤ في كل شاشة
  // (مالوش طرف لسه، والطرف بيتعمل وقت الموافقة). النطاق `portal` بس — الأدمن والموظف والمتقدم
  // بيدخلوا عادي، والمتقدم محتاج يشوف حالة طلبه.
  // PENDING-BUT-CAN-ORDER (٢٩ ديسمبر ٢٠٢٦، قرار محمد): العميل اللي بانتظار المراجعة **بيدخل ويطلب** —
  //   مفيش حجب. المراجعة بتغيّر حالة الاعتماد مش حق الدخول. (المرفوض لسه محجوب.)
  if (s.status === ST.pending && String((userRow && userRow.role) || '') === 'portal') return null;
  return null;
}

// ---------- تحويل الطلب المعتمد إلى حساب فعلي ----------
function convert(s, b, admin, bad) {
  const c = K.computeAll(); let user = D.db.prepare('SELECT * FROM users WHERE id=?').get(s.user_id);
  if (!user && s.no_account) {   // طلب انضمام من غير حساب: الحساب يُعمل الآن وقت الموافقة، والدخول بكود الإيميل
    if (!s.phone) throw bad('الطلب بدون رقم موبايل — لا يمكن إنشاء حساب');
    if (D.db.prepare('SELECT 1 FROM users WHERE username=? OR phone=?').get(s.phone, s.phone)) throw bad('هذا الرقم له حساب بالفعل');
    const uid = Number(D.db.prepare('INSERT INTO users(username,name,role,salt,hash,perms,phone,email,google_sub,active,must_change,created_at) VALUES(?,?,?,?,?,?,?,?,?,1,0,?)').run(s.phone, s.name, ROLE, null, null, JSON.stringify({ kind: s.kind }), s.phone, s.email || null, null, D.now()).lastInsertRowid);
    D.db.prepare('UPDATE signups SET user_id=? WHERE id=?').run(uid, s.id); user = D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  }
  if (!user) throw bad('حساب المتقدّم غير موجود');
  // UJ-VR-07 (٢١ ديسمبر ٢٠٢٦): الفيش الجنائي (للفرد) والسجل التجاري والبطاقة الضريبية (للشركة)
  // قبل تفعيل الحساب — البوابة بمفتاح settings.id_verify_enforce (افتراضي مقفول زي باقي بوابات المستندات).
  try {
    const IV = require('./idverify');
    IV.gate(s.kind, s.kind === 'client' ? s.client_class : s.supplier_class, IV.docsFromSignup(s.id));
  } catch (e) { if (e && e.code === 'ID_VERIFY_MISSING') throw bad(e.message); throw e; }
  const stamp = { approval: 'معتمد', approval_by: admin.name || admin.username, approval_at: K.todayISO(), source: 'تطبيق' }; let ref, attachTo = null;
  if (s.kind === 'client' || s.kind === 'supplier') {
    const allowed = s.kind === 'client' ? ['عميل مباشر', 'عميل باطن'] : ['مورد', 'مالك فرد', 'بروكر']; const type = allowed.includes(b.type) ? b.type : allowed[0];
    let sclass = null, pspecv = null;   // م٢: تصنيف المورد (عام/فرد/خدمة) — إجباري لما النوع «مورد». بند ٦٤٩: تخصص مزود الخدمة لازم لما التصنيف «خدمة»
    if (s.kind === 'supplier') {
      // UJ-VENDOR-07 (١ يناير ٢٠٢٧): التصنيف والتخصص اللي المتقدّم اختارهما وقت التسجيل محفوظين على الطلب
      //   (signups.supplier_class / provider_specialty) — كان الاعتماد بيرفض بـ«اختر تخصص مزود الخدمة» لو
      //   الأدمن ماعدّش القيمة في جسم الطلب، رغم إنها موجودة على الطلب. بقى الطلب هو المصدر الافتراضي.
      const CLS = ['عام', 'فرد', 'خدمة']; const v = String((b.supplier_class == null ? '' : b.supplier_class) || (s.supplier_class || '')).trim(); if (v && !CLS.includes(v)) throw bad('تصنيف المورد غير صالح (عام أو فرد أو خدمة)'); sclass = v || null;
      if (sclass === 'خدمة') { const pv = String((b.provider_specialty == null ? '' : b.provider_specialty) || (s.provider_specialty || '')).trim(); if (!PROVIDER_SPECIALTIES.includes(pv)) throw bad('اختر تخصص مزود الخدمة (قطع غيار/سولار/زيوت/كروت/كاوتش/تأمين)'); pspecv = pv; }
    }
    let sales = null; if (s.kind === 'client' && b.sales_emp) { const e = c.maps.emp.get(String(b.sales_emp)); if (!e || !['سيلز', 'مبيعات', 'مدير مبيعات'].includes(String(e.role || '').trim())) throw bad('موظف السيلز غير صحيح'); sales = e.code; }   // CLIENT-CREATE: «مبيعات» وظيفة حقيقية على برود
    // SIGNUP-PARTY-REUSE-BY-PHONE (٢٩ ديسمبر ٢٠٢٦ — عطل اعتماد التسجيل): التسجيل بيعمل طرف بحالة «بانتظار الموافقة»،
    // والاعتماد كان بيعيد استخدامه **بس** لو حالته لسه pending — أي حالة تانية كانت بتخليه ينشئ طرف تاني،
    // والنتيجة «القيمة مكررة» أو تسجيل بيفضل «تحت المراجعة» للأبد.
    // القاعدة الجديدة: ندوّر على الطرف بكود الحساب الأول، وبعدها بالرقم — ونستخدمه بدل ما ننشئ جديد.
    const _findReuseParty = () => {
      const mine = user.party ? c.maps.par.get(String(user.party)) : null;
      if (mine && !mine.is_archived && allowed.includes(String(mine.type || ''))) return mine;
      const key = phoneNorm(s.phone || ''); if (!key) return null;
      const cand = (c.R.parties || []).filter((x) => !x.is_archived && allowed.includes(String(x.type || '')) && phoneNorm(x.phone || '') === key);
      if (!cand.length) return null;
      const other = D.db.prepare('SELECT username FROM users WHERE party=? AND id<>?').get(String(cand[0].code), user.id);
      if (other) throw bad('الطرف ' + cand[0].code + ' مرتبط بحساب آخر (' + other.username + ') — راجع التشغيل قبل الاعتماد.');
      return cand[0];
    };
    let _reuseParty = null;
    if (b.party) {   // ربط الحساب بطرف مسجّل من قبل (بدل ما يتكرر)
      const p = c.maps.par.get(String(b.party)); if (!p) throw bad('الطرف المختار غير موجود'); if (!allowed.includes(p.type)) throw bad(`الطرف ${p.code} نوعه (${p.type}) ولا يناسب حساب ${KINDS[s.kind]}`);
      // 2026-12-10 (قرار مالك): الربط اليدوي لازم يتطابق رقمه مع رقم الحساب — وإلا الحساب بيشوف بيانات طرف تاني
      const pp = phoneNorm(p.phone || ''), sp = phoneNorm(s.phone || '');
      if (!pp || !sp || pp !== sp) {
        const why = String(b.link_reason || '').trim();
        if (!(why.length >= 10 && admin.role === 'admin')) throw bad('رقم الطرف ' + p.code + ' (' + (p.phone || 'غير مسجل') + ') غير مطابق لرقم الحساب (' + (s.phone || 'مش مسجل') + '). الربط برقم مختلف للمالك بس، وبسبب مكتوب 10 أحرف على الأقل في (link_reason).');
        D.audit(admin.username, 'signup_link_override', 'signups', String(s.id), { party: p.code, party_phone: p.phone || null, account_phone: s.phone || null, reason: why.slice(0, 300) });
      }
      ref = p.code; if (user.party && String(user.party) !== String(p.code)) { try { D.update('parties', String(user.party), { is_archived: 1, notes: 'طرف مبدئي من التسجيل — الحساب اتربط بالطرف ' + p.code }, admin.username); } catch (e) {} }   // SIGNUP-CREATES-NO-PARTY: مفيش طرف مكرر بعد الربط اليدوي
      ref = p.code; if (p.type === 'مورد' && !p.supplier_class) { if (!sclass) throw bad('اختر تصنيف المورد (عام / فرد / خدمة) قبل التفعيل — نوع الطرف «مورد»'); D.update('parties', p.code, Object.assign({ supplier_class: sclass }, sclass === 'خدمة' ? { provider_specialty: pspecv } : {}), admin.username); } if (p.approval !== 'معتمد') D.update('parties', p.code, stamp, admin.username);
    } else if ((_reuseParty = _findReuseParty()) !== null) {   // SIGNUP-PARTY-REUSE-BY-PHONE: نفس طرف التسجيل (أو طرف بنفس الرقم) بيتعتمد — مفيش طرف مكرر
      if (s.kind === 'supplier' && type === 'مورد' && !sclass) throw bad('اختر تصنيف المورد (عام / فرد / خدمة) قبل التفعيل — نوع الطرف «مورد»');
      ref = String(_reuseParty.code);
      if (_reuseParty.approval !== 'بانتظار الموافقة') D.audit(admin.username, 'signup_party_reused', 'signups', String(s.id), { party: ref, approval: _reuseParty.approval || null });
      D.update('parties', ref, Object.assign({ name: s.name, type, supplier_class: s.kind === 'supplier' && type === 'مورد' ? sclass : undefined, provider_specialty: s.kind === 'supplier' && type === 'مورد' && sclass === 'خدمة' ? pspecv : undefined, phone: s.phone, contact: s.contact || null, address: s.address || null, status: 'نشط', tax_class: s.kind === 'client' && s.client_class === 'فرد' ? 'فرد' : undefined, client_class: s.kind === 'client' ? (s.client_class || undefined) : undefined, sales_emp: sales, notes: s.note || null }, stamp), admin.username);
    } else { if (s.kind === 'supplier' && type === 'مورد' && !sclass) throw bad('اختر تصنيف المورد (عام / فرد / خدمة) قبل التفعيل — نوع الطرف «مورد»'); const np = Object.assign({ name: s.name, type, supplier_class: s.kind === 'supplier' && type === 'مورد' ? sclass : undefined, provider_specialty: s.kind === 'supplier' && type === 'مورد' && sclass === 'خدمة' ? pspecv : undefined, phone: s.phone, contact: s.contact || null, address: s.address || null, reg_date: K.todayISO(), status: 'نشط', tax_class: s.kind === 'client' && s.client_class === 'فرد' ? 'فرد' : undefined, client_class: s.kind === 'client' ? (s.client_class || undefined) : undefined, sales_emp: sales, notes: s.note || null }, stamp); ID.canonize('parties', np); ID.check('parties', np, null, c, (m) => bad(m + ' لو هو نفس الطرف اربطه بيه من خانة (ربط بطرف مسجّل).'));
      ref = D.insert('parties', np, admin.username); }
    const _pperms = type === 'مالك فرد' ? JSON.stringify({ accounts: true, driver_phone: true, map: true }) : PORTAL_PERMS;   // 2026-12-15 (قرار محمد): المالك لازم يشوف فلوسه — كشفه هو بس
    // UJ-AUTH-07 (2026-12-22): حساب البوابة ما يتعملش من غير إيميل — كود الدخول بيتبعت عليه.
    //   كان بيعدّي لو طلب الانضمام اتعمل قبل ما الإيميل يبقى إجباري (أو من مسار no_account): الحساب بيتحول «بوابة» بإيميل فاضي.
    { const _em = String(s.email || user.email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(_em)) throw bad('حساب البوابة يحتاج إيميل صحيح — كود الدخول بيتبعت عليه. اطلب من المتقدم يضيف إيميله الأول.');
      // SIGNUP-EMAIL-DUP-CLEAR (٢٩ ديسمبر ٢٠٢٦): الإيميل عليه فهرس فريد على lower(email) — التحديث كان بيرمي
      // «القيمة مكررة» من غير ما حد يعرف السبب. بقى بنفحص الأول وبنقول الإيميل راكب على أنهي حساب.
      const _dupEm = D.db.prepare('SELECT username FROM users WHERE lower(email)=? AND id<>?').get(_em, user.id);
      if (_dupEm) throw bad('الإيميل ' + _em + ' مستخدم على حساب آخر (' + (_dupEm.username || '—') + ') — اطلب من المتقدم إيميل مختلف.');
      if (String(user.email || '') !== _em) D.db.prepare('UPDATE users SET email=? WHERE id=?').run(_em, user.id); }
    D.db.prepare('UPDATE users SET role=?, party=?, perms=? WHERE id=?').run('portal', ref, _pperms, user.id); attachTo = ['parties', ref];
    if (s.agent && s.kind === 'supplier') D.db.prepare('UPDATE parties SET agent=? WHERE code=? AND agent IS NULL').run(s.agent, ref);   // المورد الذي جاء به وكيل يُحسب له
    D.bump();   // D21: كتابة SQL مباشرة لازم تبطل كاش compute
    if (s.kind === 'client') for (const r of reqsOf(s.id).reverse()) {   // الطلبات التجريبية تصبح طلبات فعلية، وكل طلب ينتظر موافقة الإدارة
      require('./createguard').guard(ref, { username: (admin && (admin.username || admin.name)) || 'onboard' }, s || {}, { value: 0, where: 'onboard.signup_offers' });   // CREATE-GUARD-PATHS: طلبات الانضمام بتبقى طلبات فعلية
      const code = D.insert('offers', { date: K.todayISO(), client: ref, from_place: r.from_place, to_place: r.to_place, cargo: r.cargo, tons: r.tons, trucks_needed: r.trucks_needed || 1, status: 'جديد', notes: r.notes, deliver_by: r.deliver_by || null, approval: 'بانتظار الموافقة', source: 'تطبيق' }, user.username);   // UJ-CLIENT-05: آخر ميعاد تسليم من طلب المتقدم
      D.db.prepare('UPDATE signup_requests SET offer=? WHERE id=?').run(code, r.id);
      try { require('./orgteam').stampRole(code, 'ops'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'onboard.js:stampRole' }); } catch (e2) {} }
    }
  } else if (s.kind === 'driver') {
    if (b.driver) { const d = c.maps.drv.get(String(b.driver)); if (!d) throw bad('السائق المختار غير موجود'); if (D.db.prepare("SELECT 1 FROM users WHERE role='driver' AND party=?").get(d.code)) throw bad(`السائق ${d.code} له حساب تطبيق بالفعل`); ref = d.code; if (d.approval !== 'معتمد') D.update('drivers', d.code, stamp, admin.username); }
    else {   //     سائق جديد: سجل مستقل، غير تابع لمورد
      // 2026-12-18 (بند ٤٨٧): التفعيل مش اعتماد. سجل السائق الجديد بيتسجل «بانتظار الموافقة» من غير
      // ختم approval/approval_by — الاعتماد قرار مستقل من شاشة المراجعات (approve.js) وبيسجل مين اعتمد.
      const nd = Object.assign({ name: s.name, phone: s.phone, status: 'نشط', address: s.address || null, join_date: K.todayISO(), notes: s.note || null }, { approval: 'بانتظار الموافقة', source: 'تطبيق' }); ID.canonize('drivers', nd); ID.check('drivers', nd, null, c, (m) => bad(m + ' لو هو نفس السائق اربطه بيه من خانة (ربط بسائق مسجّل).'));
      ref = D.insert('drivers', nd, admin.username); }
    D.db.prepare('UPDATE users SET role=?, party=?, perms=NULL WHERE id=?').run('driver', ref, user.id); attachTo = ['drivers', ref];
    if (s.agent) D.db.prepare('UPDATE drivers SET agent=? WHERE code=? AND agent IS NULL').run(s.agent, ref);
    D.bump();   // D21: كتابة SQL مباشرة لازم تبطل كاش compute
  } else if (s.kind === 'agent') {   // وكيل ديزل: سجل وكيل جديد بعمولته (من الإدارة أو الافتراضي)
    if (!EX.isMgr(admin)) throw bad('تفعيل الوكلاء للإدارة'); ref = AG.createFromSignup(s, user, b, admin, bad); attachTo = ['agents', ref];
  } else {
    if (admin.role !== 'admin') throw bad('إنشاء حساب موظف لمدير النظام فقط (زي صفحة المستخدمين)'); const role = String(b.role || ''); if (!M.ROLES[role]) throw bad('اختر دور الموظف في النظام');
    let emp = null; if (b.employee) { if (!c.maps.emp.get(String(b.employee))) throw bad('كود الموظف غير موجود'); emp = String(b.employee); }
    D.db.prepare('UPDATE users SET role=?, employee=?, perms=NULL WHERE id=?').run(role, emp, user.id); ref = user.username; if (emp) attachTo = ['employees', emp];
  }
  // المستندات المعتمدة تنتقل لمرفقات السجل الجديد
  if (attachTo) for (const d of docsOf(s.id)) if (d.stored) { const isOpt = attachTo[0] === 'drivers' && ['شهادة تحليل مخدرات', 'فيش جنائي', 'تصريح دخول', 'تأشيرة'].includes(d.title);   // مستندات السائق الاختيارية تبقى بنوعها حتى تظهر في شاشة المستندات
      const ar = D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run(attachTo[0], attachTo[1], ((isOpt || (() => { try { return require('./docacl').LICENSE_KINDS.indexOf(String(d.title || '')) >= 0; } catch (e) { return false; } })()) ? d.title : 'أخرى'), (d.name || d.title || 'مستند غير مسمى'), d.mime, d.size, d.stored, d.title, d.uploaded_at || D.now(), user.username);   // 2026-12-19 (بند 15): نوع المستند الأصلي بيتحفظ لو محكوم (docacl بيعتمد على النوع)
      D.bump();   // D21: كتابة SQL مباشرة لازم تبطل كاش compute
      if (isOpt && d.status === DOC.ok) D.db.prepare("UPDATE attachments SET review='معتمد', review_by=?, review_at=? WHERE id=?").run(d.decided_by || user.username, d.decided_at || D.now(), ar.lastInsertRowid); D.db.prepare('UPDATE signup_docs SET stored=NULL WHERE id=?').run(d.id); }
      D.bump();   // D21: كتابة SQL مباشرة لازم تبطل كاش compute
  return ref;
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  // 2026-12-24 (أمر-٣٠٥): توقيع الشروط عند أول دخول — بيمسح terms_need ويسجّل الموافقة في terms_accept
  if (p[0] === 'terms' && p[1] === 'accept' && method === 'POST') {
    const _b = (await readBody(req, 2000)) || {};
    if (_b.accept !== true) throw bad('اكتب موافقتك على شروط الخدمة.');
    recordTerms(u.id, (signupOf(u.id) || {}).id, kindOfUser(u), _b, req, String(ctx.ip || ''), String(_b.source || 'first-login'));
    D.db.prepare('UPDATE users SET terms_need=0 WHERE id=?').run(u.id);
    try { D.audit(u.username, 'terms_accept', 'users', u.username, { version: TERMS_VERSION, source: _b.source || 'first-login' }); } catch (e) { }
    return send(res, 200, { ok: true, version: TERMS_VERSION, terms_url: TERMS_URL }), true;
  }

  // ---- المتقدّم نفسه ----
  if (p[0] === 'me') {
    // UJ-CLIENT-01 (١ يناير ٢٠٢٧): قرار ٢٩/١٢ حوّل دور العميل الجديد لـ'portal' (يدخل ويطلب قبل الاعتماد)،
    //   والحارس هنا فضل بيقبل 'applicant' بس ⇒ /api/me/* كلها ٤٠٣ لكل عميل جديد. نفس قاعدة kindOfUser (سطر ٣٨٤).
    if (u.role !== ROLE && u.role !== require('./portal').ROLE) throw forbid(); const s = signupOf(u.id); if (!s) throw nf('طلب التسجيل غير موجود');
    const S = D.getSettings();
    if (p[1] === 'onboarding' && method === 'GET') return send(res, 200, { signup: signupView(s), docs: docsOf(s.id).map(docView), company: S.company_name, whatsapp: S.emergency_whatsapp || '', needs_phone: !s.phone, can_request: s.kind === 'client' && s.status === ST.pending, requests: s.kind === 'client' ? reqsOf(s.id) : [], max_requests: MAX_TRIAL }), true;
    if (p[1] === 'onboarding' && method === 'PUT') {
      if (s.status !== ST.pending) throw bad('لا يمكن التعديل بعد قرار الإدارة'); const b = await readBody(req); const set = {};
      if ('name' in b) { const n = clip(b.name, 120); if (n.length < 3) throw bad('اكتب الاسم كاملاً'); set.name = n; }
      if ('phone' in b) { const ph = phoneNorm(b.phone); if (!ph) throw bad('رقم الموبايل غير صحيح'); if (D.db.prepare('SELECT 1 FROM users WHERE (username=? OR phone=?) AND id<>?').get(ph, ph, u.id)) throw bad('هذا الرقم مسجل على حساب آخر'); set.phone = ph; }
      // SIGNUP-EMAIL-AFTER-THE-FACT (٣١ ديسمبر ٢٠٢٦): الإيميل ماقداش يتضاف بعد التسجيل خالص — المسار ده
      //   ماكانش بيقبل `email`، فالمتقدم اللي سجّل بالموبايل بس كان لازم يعمل **حساب جديد** عشان يحط إيميل،
      //   والطلب الأصلي يفضل بلا إيميل والتفعيل يرفض. بقى الإيميل بيتضاف على نفس الصف ونفس المستخدم.
      if ('email' in b) {
        const _em = String(b.email || '').trim().toLowerCase().slice(0, 120);
        if (_em) {
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(_em)) throw bad('اكتب إيميل صحيح، مثال: name@gmail.com');
          const _dup = D.db.prepare('SELECT username FROM users WHERE lower(email)=? AND id<>?').get(_em, u.id);
          if (_dup) throw bad('الإيميل ' + _em + ' مستخدم على حساب آخر (' + (_dup.username || '—') + ') — استخدم إيميل مختلف.');
          const _dupS = D.db.prepare('SELECT id FROM signups WHERE lower(email)=? AND id<>?').get(_em, s.id);
          if (_dupS) throw bad('هذا البريد مقدم به طلب تسجيل آخر — استخدم بريدًا مختلفًا.');
          set.email = _em;
        } else set.email = null;
      }
      for (const k of ['contact', 'address', 'note']) if (k in b) set[k] = clip(b[k], k === 'note' ? 500 : 200) || null;
      if ('trucks_count' in b) { const tc = Math.trunc(+b.trucks_count); set.trucks_count = Number.isFinite(tc) && tc > 0 && tc < 10000 ? tc : null; }
      const keys = Object.keys(set); if (keys.length) { D.db.prepare(`UPDATE signups SET ${keys.map(k => `"${k}"=?`).join(',')} WHERE id=?`).run(...keys.map(k => set[k]), s.id); if ('email' in set) { try { D.db.prepare('UPDATE users SET email=?, email_verified=0 WHERE id=?').run(set.email, u.id); } catch (e) { throw bad('الإيميل ده مستخدم على حساب تاني — استخدم إيميل مختلف.'); } } if (set.phone) D.db.prepare('UPDATE users SET phone=? WHERE id=?').run(set.phone, u.id); if (set.name) D.db.prepare('UPDATE users SET name=? WHERE id=?').run(set.name, u.id); }
      return send(res, 200, { ok: true }), true;
    }
    if (p[1] === 'requests') {
      if (s.kind !== 'client') throw forbid('طلبات النقل لحسابات العملاء'); if (s.status !== ST.pending) throw bad('لا يمكن إضافة طلبات بعد قرار الإدارة');
      if (method === 'POST' && !p[2]) {
        const b = await readBody(req); const from = clip(b.from_place, 120), to = clip(b.to_place, 120); if (!from || !to) throw bad('اكتب مكان التحميل ومكان التسليم'); if (!(Number(b.tons) > 0)) throw bad('اكتب حمولة الطلب بالطن — الوزن هو الأساس الذي يُحدد عليه السعر.');
        if (reqsOf(s.id).length >= MAX_TRIAL) throw bad(`تقدر تبعت ${MAX_TRIAL} طلبات بس قبل تفعيل الحساب. الباقي بعد التفعيل.`);
        const tons = +b.tons, tr = Math.trunc(+b.trucks_needed);
        // UJ-CLIENT-05: آخر ميعاد تسليم اختياري هنا، ولو جه بيتحقق بنفس قاعدة العرض الجديد ويتحوّل معاه
        let dlv = String(b.deliver_by || '').trim(); if (dlv) { if (!/^\d{4}-\d{2}-\d{2}$/.test(dlv)) throw bad('آخر ميعاد تسليم يجب أن يكون تاريخ YYYY-MM-DD.'); const _t = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10); if (dlv < _t) throw bad('آخر ميعاد تسليم في الماضي.'); } else dlv = null;
        D.db.prepare('INSERT INTO signup_requests(signup_id,from_place,to_place,cargo,tons,trucks_needed,notes,created_at,status,deliver_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run(s.id, from, to, clip(b.cargo, 120) || null, Number.isFinite(tons) && tons > 0 && tons < 100000 ? tons : null, Number.isFinite(tr) && tr > 0 && tr < 1000 ? tr : 1, clip(b.notes, 500) || null, D.now(), PEND, dlv);
        D.audit(u.username, 'signup_request', 'signups', String(s.id), { from, to }); return send(res, 200, { ok: true }), true;
      }
      if (method === 'DELETE' && p[2]) { D.db.prepare('DELETE FROM signup_requests WHERE id=? AND signup_id=? AND offer IS NULL').run(+p[2], s.id); return send(res, 200, { ok: true }), true; }
      throw nf();
    }
    if (p[1] === 'docs' && p[2]) {
      const d = D.db.prepare('SELECT * FROM signup_docs WHERE id=? AND signup_id=?').get(+p[2], s.id); if (!d) throw nf('المستند غير موجود');
      if (method === 'GET' && p[3] === 'file') { EX.sendStored(res, url, d.stored, d.name || 'file', nf); return true; }
      if (method === 'POST' && !p[3]) {
        if (s.status !== ST.pending) throw bad('لا يمكن الرفع بعد قرار الإدارة'); if (d.status === DOC.ok) throw bad('هذا المستند اعتُمد بالفعل');
        if (limited('up|' + u.id, 40, 3600000)) throw bad('رفعت ملفات كتير. استنى شوية وجرّب تاني.');
        const b = await readBody(req, 12e6); const f = EX.storeUpload(b.name, b.data, bad, DOC_EXT); EX.removeStored(d.stored);
        D.db.prepare('UPDATE signup_docs SET stored=?, name=?, mime=?, size=?, uploaded_at=?, status=?, note=NULL, decided_by=NULL, decided_at=NULL WHERE id=?').run(f.stored, f.name, f.mime, f.size, D.now(), DOC.up, d.id);
        D.audit(u.username, 'signup_doc_upload', 'signups', String(s.id), { doc: d.title }); return send(res, 200, { ok: true }), true;
      }
    }
    throw nf();
  }

  // ---- الإدارة ----
  if (p[0] === 'signups') {
    if (!EX.isMgr(u)) throw forbid('مراجعة طلبات التسجيل للإدارة فقط');
    if (method === 'GET' && !p[1]) { const st = url.searchParams.get('status'); const rows = st === 'all' ? D.db.prepare('SELECT * FROM signups ORDER BY id DESC LIMIT 300').all() : D.db.prepare('SELECT * FROM signups WHERE status=? ORDER BY id').all(ST.pending); return send(res, 200, rows.map(listRow)), true; }
    const s = D.db.prepare('SELECT * FROM signups WHERE id=?').get(+p[1]); if (!s) throw nf('طلب التسجيل غير موجود');
    if (method === 'GET' && !p[2]) {
      const c = K.computeAll(); const user = D.db.prepare('SELECT username,email,google_sub,last_login FROM users WHERE id=?').get(s.user_id) || {};
      const sameDriver = s.kind === 'driver' && s.phone ? c.R.drivers.filter(d => phoneNorm(d.phone) === s.phone).map(d => ({ code: d.code, name: d.name })) : [];
      const sameParty = s.phone && s.kind !== 'driver' ? c.R.parties.filter(x => phoneNorm(x.phone) === s.phone).map(x => ({ code: x.code, name: x.name, type: x.type })) : [];
      return send(res, 200, Object.assign(signupView(s), { username: user.username || '', email: user.email || s.email || '', via: s.no_account ? 'الموقع — طلب انضمام' : user.google_sub ? 'جوجل' : 'الموبايل', docs: docsOf(s.id).map(docView), requests: reqsOf(s.id), same_driver: sameDriver, same_party: sameParty, roles: M.ROLES, agent_defaults: s.kind === 'agent' ? AG.defaults() : null })), true;
    }
    if (p[2] === 'docs') {
      if (method === 'POST' && !p[3]) { if (s.status !== ST.pending) throw bad('تم البتّ في الطلب بالفعل'); const b = await readBody(req); const t = clip(b.title, 80); if (t.length < 2) throw bad('اكتب اسم المستند المطلوب'); if (docsOf(s.id).length >= 15) throw bad('الحد الأقصى 15 مستند');
        D.db.prepare('INSERT INTO signup_docs(signup_id,title,status,note,requested_by,requested_at) VALUES(?,?,?,?,?,?)').run(s.id, t, DOC.need, clip(b.note, 200) || null, u.username, D.now()); D.audit(u.username, 'signup_doc_request', 'signups', String(s.id), { doc: t }); return send(res, 200, { ok: true }), true; }
      if (method === 'POST' && p[3] && !p[4]) {   // 2026-12-10: الإدارة ترفع المستند بالنيابة (طلب انضمام من غير حساب مالوش جلسة)
        const dd = D.db.prepare('SELECT * FROM signup_docs WHERE id=? AND signup_id=?').get(+p[3], s.id); if (!dd) throw nf('المستند غير موجود');
        if (s.status !== ST.pending) throw bad('تم البتّ في الطلب بالفعل');
        const bb = await readBody(req, 12e6); const f = EX.storeUpload(bb.name, bb.data, bad, DOC_EXT); EX.removeStored(dd.stored);
        D.db.prepare('UPDATE signup_docs SET stored=?, name=?, mime=?, size=?, uploaded_at=?, status=?, note=NULL, decided_by=NULL, decided_at=NULL WHERE id=?').run(f.stored, f.name, f.mime, f.size, D.now(), DOC.up, dd.id);
        D.audit(u.username, 'signup_doc_upload_admin', 'signups', String(s.id), { doc: dd.title });
        return send(res, 200, { ok: true }), true;
      }
      const d = D.db.prepare('SELECT * FROM signup_docs WHERE id=? AND signup_id=?').get(+p[3], s.id); if (!d) throw nf('المستند غير موجود');
      if (method === 'GET' && p[4] === 'file') { EX.sendStored(res, url, d.stored, d.name || 'file', nf); return true; }
      if (s.status !== ST.pending) throw bad('تم البتّ في الطلب بالفعل');
      if (method === 'DELETE' && !p[4]) { EX.removeStored(d.stored); D.db.prepare('DELETE FROM signup_docs WHERE id=?').run(d.id); return send(res, 200, { ok: true }), true; }
      if (method === 'POST' && ['approve', 'reject'].includes(p[4])) {
        if (!d.stored) throw bad('المستند لم يُرفع بعد'); const b = await readBody(req); const note = clip(b.note, 200);
        if (p[4] === 'reject' && !note) throw bad('اكتب سبب الرفض ليعرف المتقدم كيف يصححه');
        D.db.prepare('UPDATE signup_docs SET status=?, note=?, decided_by=?, decided_at=? WHERE id=?').run(p[4] === 'approve' ? DOC.ok : DOC.no, p[4] === 'approve' ? null : note, u.username, D.now(), d.id);
        D.audit(u.username, 'signup_doc_' + p[4], 'signups', String(s.id), { doc: d.title, note: note || undefined }); return send(res, 200, { ok: true }), true;
      }
      throw nf();
    }
    if (method === 'POST' && p[2] === 'approve') {
      if (s.user_id && u.id && Number(s.user_id) === Number(u.id)) throw forbid('لا يمكنك الموافقة على طلب تسجيلك أنت');   // 2026-12-10: فحص صريح
      if (s.status !== ST.pending) throw bad('تم البتّ في الطلب بالفعل'); const b = await readBody(req); const docs = docsOf(s.id);
      if (!s.phone) throw bad('المتقدّم لسه ما كتبش رقم موبايله');
      { const _cr = require('./candrules').canAccept(s.id); if (!_cr.ok) throw bad(_cr.why); }
      // UJ-VENDOR-01 (١ يناير ٢٠٢٧): مزود الخدمة (كيان تجاري) مش بيتعتمد من غير زيارة ميدانية مسجّلة —
      //   البوابة بمفتاح settings.vendor_visit_required (مقفول افتراضيًا زي باقي بوابات المستندات).
      try { const VV = require('./vendorvisits'); if (s.kind === 'supplier' && s.supplier_class === 'خدمة' && VV.required()) {
        const _pc = (D.db.prepare('SELECT party FROM users WHERE id=?').get(s.user_id) || {}).party || '';
        if (!VV.hasVisit(_pc)) throw bad('الاعتماد مرفوض: مزود الخدمة محتاج زيارة ميدانية مسجّلة الأول (سجّلها من ملف الطرف).');
      } } catch (e) { if (e && e.status === 400) throw e; }
      if (!docs.filter(d => !d.optional).length) throw bad('التفعيل مرفوض: لا يوجد أي مستند إلزامي على الطلب. اطلب المستندات الإلزامية أولاً (سجل تجاري + بطاقة ضريبية + إثبات هوية)، وبعد رفعها واعتمادها فعّل الحساب.');
      const left = docs.filter(d => d.status !== DOC.ok && !(d.optional && d.status === DOC.need));   // 2026-12-10: ممنوع أي مسار يخلي قايمة الناقص فاضية if (left.length) throw bad(`التفعيل مرفوض: المستندات ناقصة أو لسه ما اتعتمدتش. ${left.map(d => `${d.title} (${d.status === DOC.need ? 'العميل لسه ما رفعهوش' : d.status === DOC.up ? 'مرفوع ومستني مراجعتك واعتمادك' : 'مرفوض، لازم العميل يرفع بديل'})`).join('، ')}. اعتمد/استلم المستندات دي وبعدها فعّل الحساب.`);
      // SIGNUP-APPROVE-ERR-CLEAR (٢٩ ديسمبر ٢٠٢٦): أي قيد فريد (إيميل/اسم مستخدم/كود طرف أو وكيل) كان بيرجع
      // «القيمة مكررة» من غير ما حد يعرف الحقل. بقى الخطأ بيسمّي القيد اللي اصطدم.
      let ref;
      try {
        ref = D.tx(() => { const r = convert(s, b, u, bad); D.db.prepare('UPDATE signups SET status=?, decided_by=?, decided_at=?, ref=? WHERE id=?').run(ST.ok, u.username, D.now(), r, s.id); D.bump(); D.audit(u.username, 'signup_approve', 'signups', String(s.id), { kind: s.kind, ref: r }); return r; });
      } catch (e) {
        const m = String((e && e.message) || '');
        const uq = /UNIQUE constraint failed:?\s*(?:index\s*')?([\w.\-]+)/i.exec(m);
        if (uq) throw bad('الاعتماد مش قادر يكتب السجل — القيمة في (' + uq[1] + ') مستخدمة بالفعل. راجع بيانات الطلب أو اربطه بسجل موجود بدل إنشاء جديد.');
        throw e;
      }
      // CONFLICT-GUARD-WIRED (١ يناير ٢٠٢٧، أمر main): تعارض المصالح بيتحقق **بعد** convert على
      // الطرف الجديد (مش على بيانات المتقدم) — العلاقة اللي بتهم هي اللي مع الطرف. وضع تسجيل مش منع:
      // الاعتماد بيكمل، وبيتكتب في التدقيق conflict_would_block. المنع قرار محمد بعد الأرقام.
      try { require('./conflicts').noteIfConflict(u, ref, 'onboard.approve'); } catch (e) { }
      try { const su = D.db.prepare('SELECT username FROM users WHERE id=?').get(s.user_id);   // persons-link-hook: الربط وقت الاعتماد، لما المتقدم يبقى طرف/سائق
        require('./persons').onAccountCreated({ username: su && su.username, entity: s.kind === 'driver' ? 'driver' : 'party', entity_code: ref }); } catch (e) {}
      return send(res, 200, { ok: true, ref }), true;
    }
    if (method === 'POST' && p[2] === 'reject') {
      if (s.status !== ST.pending) throw bad('تم البتّ في الطلب بالفعل'); const b = await readBody(req); const note = clip(b.note, 300); if (!note) throw bad('اكتب سبب الرفض');
      D.tx(() => { D.db.prepare('UPDATE signups SET status=?, decided_by=?, decided_at=?, reason=? WHERE id=?').run(ST.no, u.username, D.now(), note, s.id); D.db.prepare('UPDATE users SET active=0 WHERE id=?').run(s.user_id); try { require('./sessionkill').killAll(D, s.user_id, 'signup_reject'); } catch (e) { try { require('./authtok').endSessions(s.user_id); } catch (e2) { } } D.audit(u.username, 'signup_reject', 'signups', String(s.id), { note }); });   // بند إبطال الجلسات (رسالة محمد 281724836): الرفض بيقفل الجلسات ويلغي توكنات التحديث
      return send(res, 200, { ok: true }), true;
    }
    throw nf();
  }
  return false;
}
function listRow(s) { const docs = docsOf(s.id); return Object.assign(signupView(s), { docs_total: docs.length, docs_uploaded: docs.filter(d => d.stored).length, docs_approved: docs.filter(d => d.status === DOC.ok).length, docs_waiting: docs.filter(d => d.status === DOC.up).length }); }
const pendingList = () => D.db.prepare('SELECT * FROM signups WHERE status=? ORDER BY id').all(ST.pending).map(listRow);

module.exports = { TERMS_VERSION, TERMS_URL, DEFAULT_DOCS, route, publicRoute, loginBlockReason, needsApprovalBeforeOrder, phoneNorm, kindOfUser, signupOf, pendingList, convert, ROLE, KINDS, ST, DOC, _setKeyFetcher: (f) => { fetchKeys = f; jwks = { at: 0, keys: [] }; } };
