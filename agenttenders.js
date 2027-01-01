'use strict';
// ============================================================================
// agenttenders.js — المناقصات للوكيل (قرار محمد ١ يناير ٢٠٢٧)
// «العميل ينشرها ← الأوبريشن يراجعها ← تروح للوكلاء بس» (مش للملاك)
//
// المشكلة قبل الملف ده: `/api/tenders` و`/api/offers` بيرجّعوا 403 للوكيل
// («هذه الشاشة غير متاحة لنوع حسابك «وكيل»») لأن `server.js:2900` بيسمح للوكيل بـ`p[0]='agent'` بس،
// و`meta.js:409` قايمة قراءة المناقصات مفيهاش `agent`. و`/api/agent/tenders` مكانش موجود (404).
//
// القاعدة هنا:
//  • الوكيل بيشوف **المناقصات اللي الأوبريشن اعتمدها بس**: `review_state='تمت المراجعة'`
//    (وده اللي بيتكتب في tenders.js:169 لما الأدمن/المدير المالي يوافق).
//  • الوكيل بيقدّم عرض على المناقصة دي بس. المناقصة غير المعتمدة ⇒ 404 (مش 403: مش موجودة بالنسبة له).
//  • الملاك ممنوعين: الموديول ده بيرفض أي دور مش `agent` — والمالك مش `agent`.
//  • **الأرقام الداخلية ماتطلعش للوكيل**: `cost_total` و`margin_value` مش في أي رد من هنا.
//    (تسريبها = الوكيل يشوف هامش ديزل.)
// ============================================================================

const D = require('./db');

const ROLE = 'agent';
const APPROVED = 'تمت المراجعة';   // tenders.js:169 — بعد اعتماد الأوبريشن للتسعير
const READY = 'جاهزة للتقديم';     // نفس اللحظة، على عمود status

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS tender_agent_offers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tender TEXT NOT NULL,
    agent TEXT NOT NULL,
    amount REAL NOT NULL,
    currency TEXT,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'مقدم',
    created_at TEXT NOT NULL,
    updated_at TEXT,
    is_test INTEGER DEFAULT 0
  )`);
  D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS tender_agent_offers_u ON tender_agent_offers(tender, agent)');
}
ensure();

function who(u) { return String((u && (u.username || u.name)) || '').toLowerCase(); }

// الأعمدة اللي مسموح تطلع للوكيل — مفيش cost_total ولا margin_value
const SAFE = 'code, ref_no, title, issuer, channel, announced_at, deadline, opening_at, bond_value, bond_status,'
  + ' estimated_value, currency, scope_desc, status, review_state, reviewed_at, award_value, result_at, offers_count';

function isAgent(u) { return String((u && u.role) || '').trim() === ROLE; }

// ١) قايمة المناقصات المعتمدة من الأوبريشن
function list(u) {
  if (!isAgent(u)) { const e = new Error('المناقصات متاحة للوكيل بس.'); e.status = 403; e.code = 'AGENT_ONLY'; throw e; }
  const rows = D.db.prepare('SELECT ' + SAFE + ' FROM tenders WHERE review_state=? ORDER BY COALESCE(deadline, announced_at) ASC').all(APPROVED);
  const mine = D.db.prepare('SELECT tender, amount, currency, status FROM tender_agent_offers WHERE agent=?').all(who(u));
  const byCode = new Map(mine.map((r) => [String(r.tender), r]));
  return rows.map((r) => Object.assign({}, r, { my_offer: byCode.get(String(r.code)) || null }));
}

// ٢) تقديم عرض — على مناقصة معتمدة بس، ومرة واحدة لكل وكيل
function offer(code, body, u) {
  if (!isAgent(u)) { const e = new Error('تقديم العروض متاح للوكيل بس.'); e.status = 403; e.code = 'AGENT_ONLY'; throw e; }
  const b = body || {};
  const t = D.db.prepare('SELECT code, review_state, status, currency FROM tenders WHERE code=?').get(String(code || ''));
  if (!t || String(t.review_state || '') !== APPROVED) {
    const e = new Error('المناقصة دي مش متاحة للتقديم.'); e.status = 404; e.code = 'TENDER_NOT_AVAILABLE'; throw e;
  }
  const amount = Number(b.amount);
  if (!(amount > 0)) { const e = new Error('اكتب قيمة العرض — لازم أكبر من صفر.'); e.status = 400; e.code = 'AMOUNT_REQUIRED'; throw e; }
  const now = D.now();
  const cur = String(b.currency || t.currency || 'جنيه').trim();
  const note = b.note == null ? null : String(b.note).trim().slice(0, 500);
  try {
    D.db.prepare('INSERT INTO tender_agent_offers(tender,agent,amount,currency,note,status,created_at) VALUES(?,?,?,?,?,?,?)')
      .run(t.code, who(u), amount, cur, note, 'مقدم', now);
  } catch (e) {
    // صف موجود ⇒ تعديل، مش تكرار
    D.db.prepare('UPDATE tender_agent_offers SET amount=?, currency=?, note=?, updated_at=? WHERE tender=? AND agent=?')
      .run(amount, cur, note, now, t.code, who(u));
  }
  try { D.audit(who(u), 'tender_agent_offer', 'tenders', t.code, { amount, currency: cur }); } catch (e) { /* التدقيق مايوقفش */ }
  const row = D.db.prepare('SELECT * FROM tender_agent_offers WHERE tender=? AND agent=?').get(t.code, who(u));
  return { ok: true, offer: row };
}

async function route(ctx) {
  const { p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'agent' || p[1] !== 'tenders') return false;
  if (!u) throw forbid('لازم تسجيل دخول.');
  if (!isAgent(u)) throw forbid('المناقصات متاحة للوكيل بس.');
  if (method === 'GET' && !p[2]) return send(200, { tenders: list(u) }), true;
  if (method === 'POST' && p[2] && p[3] === 'offer') {
    const b = await readBody();
    return send(200, offer(decodeURIComponent(p[2]), b, u)), true;
  }
  if (method === 'GET' && p[2]) {
    const t = list(u).find((x) => String(x.code) === String(decodeURIComponent(p[2])));
    if (!t) throw nf('المناقصة مش موجودة.');
    return send(200, { tender: t }), true;
  }
  return false;
}

module.exports = { ROLE, APPROVED, READY, ensure, isAgent, list, offer, route, SAFE };
