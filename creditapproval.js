'use strict';
/**
 * creditapproval.js — الآجل عندنا = **موافقة تأخير مستحقات**، مش حد ائتماني من ديزل.
 *
 * مصدر القرار (٢٨ ديسمبر ٢٠٢٦): قرار محمد `289742350` «تم» على التصميم، و`289714825` +
 * `289720075` + `289721324`، ومحمد `289703626` («تعدّي الحد ⇒ يمنع»).
 *   • الوحدة = **الطلب** (offer)، مش النقلة ومش العميل.
 *   • كل طرف على الطلب مستحقاته بتتأخر **لازم يوافق** (مورد / وكيل / الاتنين).
 *     الطرف اللي مش على الطلب مش مطلوب.
 *   • مدة العميل ≤ **أقصر مدة** في الموافقات، وإلا مفيش آجل.
 *   • الإدارة بس تفتحه (المحاسب لأ).
 *   • مفيش سجل مفتوح ⇒ كاش.
 *   • تجاوز المدة أو المبلغ ⇒ يمنع.
 *   • الطلب المجمع المقسّم لتحميلات بعيدة ⇒ تمديد بإصدار جديد (مش موافقة مفتوحة).
 *   • شركة تقسيط = **غطاء خارجي** (بتدفع لديزل وتحصّل هي) — بيتسجل بنوعه ومبلغه ورقم عقده،
 *     وبلا مدة، ومش بيدّي آجل عندنا.
 *
 * المديول ده منطق خالص (مفيش routes): كل بوابة بتستدعيه، ومحدش بيعدّل صف بإيده.
 */

const OPEN = 'مفتوح';
const STATUSES = ['مسودة', OPEN, 'ملغي', 'منتهي'];

function ensure(db) {
  if (!db || typeof db.exec !== 'function') throw new Error('creditapproval: محتاج db');
  db.exec("CREATE TABLE IF NOT EXISTS credit_approvals (id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, client TEXT, currency TEXT, supplier TEXT, supplier_days REAL, supplier_ok_at TEXT, supplier_ok_by TEXT, agent TEXT, agent_days REAL, agent_ok_at TEXT, agent_ok_by TEXT, client_days REAL, credit_amount REAL, opened_at TEXT, opened_by TEXT, status TEXT NOT NULL DEFAULT 'مسودة', version INTEGER NOT NULL DEFAULT 1, extension_of INTEGER, note TEXT)");
  db.exec("CREATE TABLE IF NOT EXISTS external_covers (id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, kind TEXT NOT NULL, company TEXT, amount REAL, currency TEXT, contract_no TEXT, note TEXT, at TEXT, by TEXT)");
  try { db.exec('CREATE INDEX IF NOT EXISTS ix_credit_approvals_offer ON credit_approvals(offer, status)'); } catch (e) {}
}

const NI = require('./numinput');   // أرقام عربية/فواصل — قراءة آمنة
const num = (v) => NI.toNum(v);
const day = (s) => String(s || '').slice(0, 10);
const addDays = (iso, d) => { const t = Date.parse(String(iso || '') + 'T00:00:00Z'); if (!Number.isFinite(t)) return null; return new Date(t + (Number(d) || 0) * 864e5).toISOString().slice(0, 10); };

/** أقصر مدة بين الأطراف اللي على الطلب — null يعني مفيش موافقة كافية */
function shortestCovered(parts) {
  const list = (Array.isArray(parts) ? parts : []).filter((p) => p && p.on_request);
  if (!list.length) return { ok: false, why: 'NO_PARTY' };
  const missing = list.filter((p) => !(num(p.days) > 0));
  if (missing.length) return { ok: false, why: 'PARTY_NOT_APPROVED', missing: missing.map((p) => p.role + ':' + (p.code || '')) };
  return { ok: true, days: Math.min(...list.map((p) => num(p.days))) };
}

/**
 * فتح سجل موافقة. parts = [{role:'مورد'|'وكيل', code, on_request:bool, days:number, ok_at, ok_by}]
 * بيرمي Error بأكواد مفهومة — البوابة بتحوّلها ٤٠٠/٤٠٣.
 */
function open(db, input, deps) {
  ensure(db);
  const d = deps || {};
  const b = input || {};
  const role = String(b.role || '');
  const canOpen = Array.isArray(d.managers) ? d.managers : ['admin'];
  if (canOpen.indexOf(role) < 0) { const e = new Error('فتح الآجل للإدارة بس — المحاسب مايفتحوش.'); e.status = 403; e.code = 'NOT_MANAGEMENT'; throw e; }
  const offer = String(b.offer || '').trim();
  if (!offer) { const e = new Error('اكتب رقم الطلب.'); e.status = 400; e.code = 'NO_OFFER'; throw e; }
  const days = num(b.client_days);
  if (!(days > 0)) { const e = new Error('اكتب مدة العميل بالأيام.'); e.status = 400; e.code = 'NO_CLIENT_DAYS'; throw e; }
  const cover = shortestCovered(b.parts);
  if (!cover.ok) {
    const e = new Error(cover.why === 'NO_PARTY' ? 'مفيش طرف على الطلب يوافق على تأخير مستحقاته — يبقى كاش.' : 'فيه طرف على الطلب لسه ماوافقش على التأخير (' + (cover.missing || []).join(' · ') + ') — يبقى كاش.');
    e.status = 400; e.code = cover.why; e.missing = cover.missing || []; throw e;
  }
  if (days > cover.days) { const e = new Error('مدة العميل ' + days + ' يوم أكبر من أقصر موافقة (' + cover.days + ' يوم) — مفيش آجل.'); e.status = 400; e.code = 'CLIENT_DAYS_TOO_LONG'; e.covered = cover.days; throw e; }
  const amount = num(b.credit_amount);
  if (amount != null && amount < 0) { const e = new Error('مبلغ الآجل مايكونش سالب.'); e.status = 400; e.code = 'BAD_AMOUNT'; throw e; }
  const at = String(b.at || new Date().toISOString());
  const sup = (b.parts || []).find((p) => p && p.on_request && p.role === 'مورد') || null;
  const agn = (b.parts || []).find((p) => p && p.on_request && p.role === 'وكيل') || null;
  const r = db.prepare('INSERT INTO credit_approvals (offer, client, currency, supplier, supplier_days, supplier_ok_at, supplier_ok_by, agent, agent_days, agent_ok_at, agent_ok_by, client_days, credit_amount, opened_at, opened_by, status, version, extension_of, note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(offer, b.client || null, b.currency || null, sup ? sup.code : null, sup ? num(sup.days) : null, sup ? (sup.ok_at || at) : null, sup ? (sup.ok_by || b.by || null) : null,
      agn ? agn.code : null, agn ? num(agn.days) : null, agn ? (agn.ok_at || at) : null, agn ? (agn.ok_by || b.by || null) : null,
      days, amount, at, b.by || null, OPEN, Number(b.version) || 1, b.extension_of || null, b.note || null);
  return row(db, r.lastInsertRowid);
}

function row(db, id) { ensure(db); return db.prepare('SELECT * FROM credit_approvals WHERE id=?').get(Number(id)) || null; }

/** السجل المفتوح للطلب (آخر إصدار) — null يعني كاش */
function activeFor(db, offer) { ensure(db); return db.prepare("SELECT * FROM credit_approvals WHERE offer=? AND status=? ORDER BY version DESC, id DESC LIMIT 1").get(String(offer || ''), OPEN) || null; }

function dueDateOf(rec) { return rec ? addDays(day(rec.opened_at), num(rec.client_days) || 0) : null; }

/** هل نقلة بتاريخ ومبلغ معين مسموحة على السجل؟ */
function allowsTrip(rec, tripDate, tripAmount) {
  if (!rec) return { ok: false, why: 'NO_APPROVAL' };
  const due = dueDateOf(rec);
  const d = day(tripDate);
  if (due && d && d > due) return { ok: false, why: 'PAST_DUE', due: due, date: d };
  const cap = num(rec.credit_amount);
  const amt = num(tripAmount);
  if (cap != null && cap > 0 && amt != null && amt > cap) return { ok: false, why: 'OVER_AMOUNT', cap: cap, amount: amt };
  return { ok: true, due: due };
}

function cancel(db, id, by, note) {
  ensure(db);
  const r = row(db, id);
  if (!r) { const e = new Error('سجل الموافقة مش موجود.'); e.status = 404; throw e; }
  if (r.status !== OPEN) { const e = new Error('السجل مش مفتوح أصلًا (' + r.status + ').'); e.status = 400; throw e; }
  db.prepare("UPDATE credit_approvals SET status='ملغي', note=COALESCE(?, note) WHERE id=?").run(note ? String(note) + ' — ' + String(by || '') : null, Number(id));
  return row(db, id);
}

/** تمديد = إصدار جديد مربوط بالأصل — مش تعديل على القديم */
function extend(db, id, input, deps) {
  const base = row(db, id);
  if (!base) { const e = new Error('سجل الموافقة مش موجود.'); e.status = 404; throw e; }
  const b = Object.assign({}, input || {}, { offer: base.offer, client: base.client, currency: base.currency, version: (Number(base.version) || 1) + 1, extension_of: base.id });
  const fresh = open(db, b, deps);
  db.prepare("UPDATE credit_approvals SET status='منتهي' WHERE id=?").run(Number(id));
  return fresh;
}

/** غطاء خارجي (شركة تقسيط): بيتسجل على الطلب، بلا مدة، ومش بيدّي آجل عندنا */
function addExternalCover(db, input) {
  ensure(db);
  const b = input || {};
  const offer = String(b.offer || '').trim();
  if (!offer) { const e = new Error('اكتب رقم الطلب.'); e.status = 400; throw e; }
  if (!String(b.kind || '').trim()) { const e = new Error('اكتب نوع الغطاء (شركة تقسيط…).'); e.status = 400; throw e; }
  const amount = num(b.amount);
  if (amount != null && !(amount > 0)) { const e = new Error('مبلغ الغطاء لازم يكون أكبر من صفر.'); e.status = 400; throw e; }
  const r = db.prepare('INSERT INTO external_covers (offer, kind, company, amount, currency, contract_no, note, at, by) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(offer, String(b.kind), b.company || null, amount, b.currency || null, b.contract_no || null, b.note || null, b.at || new Date().toISOString(), b.by || null);
  return db.prepare('SELECT * FROM external_covers WHERE id=?').get(r.lastInsertRowid) || null;
}

module.exports = { ensure, open, row, activeFor, dueDateOf, allowsTrip, cancel, extend, addExternalCover, shortestCovered, OPEN, STATUSES };
