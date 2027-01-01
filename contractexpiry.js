'use strict';
// contractexpiry.js — إشعار انتهاء العقد (بند UJ-CT-09)
//
// نوعين عقود، ولكل واحد قاعدته:
//   ١) عقد مفتوح (open_contracts): العقد نفسه شايل مدة الإشعار (notice_days)، فالإشعار المستحق
//      = end_date − notice_days. مفيش رقم في الكود: المدة من صف العقد.
//   ٢) عقد موقّع (client_contracts الموقّعة): الصلاحية (valid_until)، والمهلة من الإعدادات
//      settings.contract_expiry_lead_days — من غيرها الشاشة بتقول «محتاج إعداد» ومفيش تنبيه مخترع.
//
// الإشعار داخلي للستاف بس (مبيعات/إدارة). مفيش رسالة للعميل من هنا — العميل بيتكلم معاه بني آدم.
// التنبيه مرة واحدة لكل (نوع، مرجع، تاريخ الاستحقاق) — مش كل دورة.
// مفيش أي إجراء تلقائي على العقد: لا تجديد ولا إغلاق. الإشعار بيقول والحاجة قرار بشري.

const D = require('./db');

const OPEN = 'open';
const SIGNED = 'signed';
const KINDS = {
  [OPEN]: { ar: 'عقد مفتوح', en: 'Open contract' },
  [SIGNED]: { ar: 'عقد موقّع', en: 'Signed contract' },
};
const label = (k) => KINDS[k] || { ar: k, en: k };

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS contract_expiry_notices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    ref TEXT NOT NULL,
    due_date TEXT NOT NULL,
    days_left INTEGER,
    notified_at TEXT,
    notified_to INTEGER,
    created_at TEXT,
    UNIQUE(kind, ref, due_date))`);
  ready = true;
}

const todayISO = () => new Date().toISOString().slice(0, 10);
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const day = (v) => String(v == null ? '' : v).slice(0, 10);
const isoOk = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v);
// التاريخ للعرض: dd/mm/yyyy — محمد بيقرا على الموبايل
const showDate = (v) => { const s = day(v); return isoOk(s) ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '—'; };
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

function leadDays() {
  try { const v = +((D.getSettings() || {}).contract_expiry_lead_days); return v > 0 ? Math.round(v) : null; } catch (e) { return null; }
}

// العقود المستحقة النهاردة (أو المتأخرة)
function due() {
  ensure();
  const t = todayISO();
  const rows = [];
  // ١) عقود مفتوحة: الاستحقاق = نهاية العقد − مدة الإشعار
  let open = [];
  try { open = D.db.prepare("SELECT code, client, start_date, end_date, notice_days, status FROM open_contracts WHERE COALESCE(status,'')='active' AND COALESCE(end_date,'')<>''").all(); } catch (e) { open = []; }
  for (const c of open) {
    const end = day(c.end_date); if (!isoOk(end)) continue;
    const nd = Number.isFinite(+c.notice_days) ? Math.max(0, Math.trunc(+c.notice_days)) : 0;
    const noticeOn = addDays(end, -nd);
    if (t < noticeOn) continue;
    let clientName = '';
    // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
    try { const p = D.db.prepare('SELECT name FROM parties WHERE UPPER(code)=?').get(String(c.client || '').toUpperCase()); clientName = (p && p.name) || ''; } catch (e) { clientName = ''; }
    rows.push({ kind: OPEN, ref: String(c.code), contract_no: String(c.code), client: c.client || null, client_name: clientName || null,
      end_date: end, notice_on: noticeOn, notice_days: nd, days_left: daysBetween(t, end), expired: end < t, due_date: noticeOn,
      url: '/staff/#/opencontracts/' + encodeURIComponent(String(c.code)) });
  }
  // ٢) عقود موقّعة: المهلة من الإعدادات
  const lead = leadDays();
  let skipped = null;
  if (lead == null) {
    skipped = { code: 'NEED_SETTING', need: 'contract_expiry_lead_days', reason: 'مهلة إشعار انتهاء العقد الموقّع مش مضبوطة في الإعدادات — مفيش تنبيه من غيرها' };
  } else {
    const until = addDays(t, lead);
    let signed = [];
    try { signed = D.db.prepare("SELECT id, contract_no, party_code, valid_until, status FROM client_contracts WHERE COALESCE(status,'')='موقّع' AND COALESCE(valid_until,'')<>''").all(); } catch (e) { signed = []; }
    for (const c of signed) {
      const vu = day(c.valid_until); if (!isoOk(vu)) continue;
      if (vu > until) continue;
      let clientName = '';
      // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
      try { const p = D.db.prepare('SELECT name FROM parties WHERE UPPER(code)=?').get(String(c.party_code || '').toUpperCase()); clientName = (p && p.name) || ''; } catch (e) { clientName = ''; }
      rows.push({ kind: SIGNED, ref: String(c.id), contract_no: c.contract_no || ('#' + c.id), client: c.party_code || null, client_name: clientName || null,
        end_date: vu, notice_on: vu, notice_days: null, days_left: daysBetween(t, vu), expired: vu < t, due_date: vu,
        url: '/contract-sign.html?c=' + c.id });
    }
  }
  rows.sort((a, b) => String(a.end_date).localeCompare(String(b.end_date)));
  return { ok: true, today: t, lead_days: lead, until: lead == null ? null : addDays(t, lead), rows, skipped, kinds: KINDS };
}

// التنبيه الدوري: مرة واحدة لكل عقد/تاريخ، داخلي للستاف
function sweep() {
  const d = due();
  ensure();
  const now = D.now();
  let sent = 0, already = 0, skipped = 0;
  const NT = require('./notify');
  for (const r of d.rows) {
    // الحجز الأول: المفتاح UNIQUE(kind,ref,due_date) هو القفل. اللي اتحجز قبل كده = مش هيتبعت تاني،
    // حتى لو دورتين اشتغلوا في نفس اللحظة. الإشعار بيتبعت بس للي اتحجزه دلوقتي.
    let claim = null;
    try {
      claim = D.db.prepare('INSERT OR IGNORE INTO contract_expiry_notices(kind,ref,due_date,days_left,notified_at,notified_to,created_at) VALUES(?,?,?,?,?,?,?)')
        .run(r.kind, r.ref, r.due_date, r.days_left, null, null, now);
    } catch (e) { console.error('contractexpiry claim:', e && e.message); skipped++; continue; }
    if (!claim || !claim.changes) { already++; continue; }
    const claimId = Number(claim.lastInsertRowid);
    const when = r.expired ? 'انتهى في ' + showDate(r.end_date) + ' (متأخر ' + Math.abs(r.days_left) + ' يوم)' : 'بينتهي في ' + showDate(r.end_date) + ' (باقي ' + r.days_left + ' يوم)';
    const who = r.client_name || r.client || 'عميل غير معروف';
    const body = (r.contract_no || r.ref) + ' — ' + who + ' — ' + when + (r.kind === OPEN ? ' · مدة الإشعار ' + r.notice_days + ' يوم' : '') + '. القرار عندك: تجديد أو إغلاق بإخطار.';
    let ids = [];
    try { ids = NT.staff(['sales', 'sales_mgr', 'admin', 'executive']) || []; } catch (e) { ids = []; }
    if (!ids.length) { releaseClaim(claimId); skipped++; continue; }   // مفيش مستلم: الحجز بيترجع عشان الدورة الجاية تجرب
    try {
      NT.notify(ids, { title: r.expired ? 'عقد انتهى' : 'عقد قرب ينتهي', body, url: r.url,
        tag: 'ctexpir-' + r.kind + '-' + r.ref + '-' + r.due_date, kind: 'contract_expiry', type: 'contract',
        ref_type: 'contract', ref_code: String(r.contract_no || r.ref), priority: r.expired ? 'urgent' : 'normal' });
    } catch (e) { releaseClaim(claimId); skipped++; continue; }
    try { D.db.prepare('UPDATE contract_expiry_notices SET notified_at=?, notified_to=? WHERE id=?').run(now, ids.length, claimId); }
    catch (e) { console.error('contractexpiry stamp:', e && e.message); }
    sent++;
  }
  return { ok: true, lead_days: d.lead_days, due: d.rows.length, sent, already, skipped, need_setting: d.skipped || null };
}
// الحجز بيترجع لو ماقدرناش نبعت — عشان مايتقفلش التنبيه للأبد من غير إرسال
function releaseClaim(id) {
  try { D.db.prepare('DELETE FROM contract_expiry_notices WHERE id=? AND notified_at IS NULL').run(+id); }
  catch (e) { console.error('contractexpiry release:', e && e.message); }
}

function noticesOf(kind, ref) {
  ensure();
  const k = String(kind || ''), r = String(ref || '');
  try {
    if (k && r) return D.db.prepare('SELECT * FROM contract_expiry_notices WHERE kind=? AND ref=? ORDER BY id DESC').all(k, r);
    if (k) return D.db.prepare('SELECT * FROM contract_expiry_notices WHERE kind=? ORDER BY id DESC').all(k);
    if (r) return D.db.prepare('SELECT * FROM contract_expiry_notices WHERE ref=? ORDER BY id DESC').all(r);
    return D.db.prepare('SELECT * FROM contract_expiry_notices ORDER BY id DESC').all();
  } catch (e) { return []; }
}

ensure();
module.exports = { ensure, due, sweep, leadDays, noticesOf, showDate, label, KINDS, OPEN, SIGNED };
