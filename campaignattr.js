'use strict';
// ============================================================================
// campaignattr.js — UJ-ADS-4 · UJ-MK-05 (2026-12-21)
//   نسبة التسجيل للحملة في مكان واحد: كود الحملة يتسجّل على التسجيل نفسه،
//   وأرقام الحملة (تسجيلات · معتمد · محتوى · مشاهدة صفحة الهبوط) بتتحسب من هنا بس.
//
// اللي كان مكسور:
//   ١) growth.campaignStats كان بيقرا عمود `signups.campaign` اللي مش موجود في أي سكيمة —
//      فكان بيرمي «no such column: campaign» وكل شاشة الحملات بترجع خطأ.
//   ٢) حتى لو موجود، كان بيعدّ المعتمد بـ status='approved' والحالة الحقيقية عربي «معتمد» —
//      فالمعتمد كان دايمًا صفر.
//   ٣) ومفيش أي مسار بيكتب كود الحملة على التسجيل: الـUTM كان بيتحفظ JSON في signups.utm
//      ومحدش بيقراه، وصفحة الهبوط /c/CODE كانت بتبعت utm_campaign للفورم والتسجيل مش شايفه.
//
// هنا: ensure() بتضيف العمود لو ناقص وبتعبّيه من الـutm القديم مرة واحدة،
//   set() بتتحقق إن الكود حملة موجودة فعلًا قبل ما تكتبه،
//   stats() هي الحساب الوحيد لأرقام الحملة.
// ============================================================================
const D = require('./db');

const APPROVED = 'معتمد';   // نفس ST.ok في onboard.js — الحالة العربي المخزّنة فعلًا
let _ok = false;

function cols(table) {
  try { return D.db.prepare('PRAGMA table_info(' + table + ')').all().map((r) => r.name); } catch (e) { return []; }
}

function ensure() {
  if (_ok) return;
  try {
    if (!cols('signups').includes('campaign')) D.db.exec('ALTER TABLE signups ADD COLUMN campaign TEXT');
    // تعبئة مرة واحدة من الـUTM اللي اتسجل قبل العمود (json_extract متاح في SQLite المدمج)
    try {
      D.db.exec("UPDATE signups SET campaign=UPPER(TRIM(json_extract(utm,'$.campaign'))) WHERE (campaign IS NULL OR campaign='') AND utm IS NOT NULL AND json_valid(utm) AND TRIM(COALESCE(json_extract(utm,'$.campaign'),''))<>''");
    } catch (e) { /* قاعدة قديمة من غير json1 — العمود بيفضل فاضي وتتحسب من الآن */ }
  } catch (e) { /* مقفولة أو مقروءة بس */ }
  _ok = true;
}

// كود حملة صالح الشكل (نفس شكل campaignpage.byCode)
function codeOf(v) {
  const c = String(v == null ? '' : v).trim().toUpperCase();
  return /^CMP-[A-Z0-9]{1,10}$/.test(c) ? c : '';
}

function exists(c) {
  try { return !!D.db.prepare('SELECT 1 FROM campaigns WHERE 1=1' + D.noTest('campaigns') + ' AND code=?').get(c); } catch (e) { return false; }
}

// كتابة كود الحملة على تسجيل الحساب — كود مش موجود = فاضي (مفيش بيانات وهمية)
function set(userId, raw) {
  ensure();
  const c = codeOf(raw);
  const v = c && exists(c) ? c : null;
  try { D.db.prepare('UPDATE signups SET campaign=? WHERE user_id=?').run(v, +userId); } catch (e) { /* التسجيل ما يوقفش */ }
  return v;
}

// أرقام الحملة — المصدر الوحيد
function stats(raw) {
  ensure();
  const c = codeOf(raw);
  const out = { campaign: c || null, signups: 0, approved: 0, content: 0, views: 0, clicks: 0, leads: 0, landing: 0 };
  if (!c) return out;
  try {
    const s = D.db.prepare('SELECT COUNT(*) n, COALESCE(SUM(status=?),0) ok FROM signups WHERE 1=1' + D.noTest('signups') + ' AND campaign=?').get(APPROVED, c);
    if (s) { out.signups = s.n || 0; out.approved = s.ok || 0; }
  } catch (e) { /* قبل الترقية */ }
  try {
    const k = D.db.prepare("SELECT COUNT(*) n, COALESCE(SUM(views),0) v, COALESCE(SUM(clicks),0) k, COALESCE(SUM(leads),0) l FROM content_items WHERE 1=1" + D.noTest('content_items') + " AND campaign=? AND status!='cancelled'").get(c);
    if (k) { out.content = k.n || 0; out.views = k.v || 0; out.clicks = k.k || 0; out.leads = k.l || 0; }
  } catch (e) { /* الجدول لسه ما اتعملش */ }
  try { out.landing = require('./campaignpage').views(c); } catch (e) { out.landing = 0; }
  return out;
}

module.exports = { ensure, set, stats, codeOf, exists, APPROVED };
