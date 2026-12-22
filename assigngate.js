'use strict';
// assigngate.js — بوابة إسناد السواق (أمر محمد 2026-12-17 عبر Main)
//
// القاعدة: لا إسناد سائق لأي نقلة إلا وهذه الثلاثة موجودة ومتحققة معًا:
//   ١) رخصة قيادة بتاريخ انتهاء سارٍ — الفارغة = غير مسجلة = مرفوضة، والمنتهية = مرفوضة.
//   ٢) رقم قومي مصري سليم — ١٤ رقم، وتاريخ ميلاد حقيقي جوه الرقم، وكود محافظة معروف.
//      لا «الخانة فيها شيء»: ١١ رقمًا أو حروف أو ٩٩-٠٢-٣١ تُرفض بالاسم.
//   ٣) صورة وجه مرفوعة في مستودع المستندات ومعتمدة من الأدمن (أو الصورة المرجعية القديمة المعتمدة).
//      المرفوعة التي لا تزال في انتظار الاعتماد مرفوضة أيضًا — لكن الرسالة تقول إنها في انتظار اعتماد لا ناقصة.
// + حساب السائق غير موقوف (قرار محمد 2026-12-08 — تبقى كما هي).
//
// البوابة بتتنادى من مسار الإسناد على السيرفر نفسه (server.js وقت حفظ النقلة، وportal.js وقت
// إسناد المالك/الوكيل) — لا من الشاشة. أي أحد ينادي الحفظ من خارج الشاشة يُرفض أيضًا،
// والشاشة تقرأ نفس الدالة لتعرض السبب قبل المحاولة.
//
// تعمل على قاعدة فارغة: لا جدول أو لا سائق = رفض برسالة واضحة، والتقرير يرجع أصفارًا
// من غير ما يفترض وجود أي بيانات.
//
// ملاحظة على الرقم الأخير في الرقم القومي: لا نتحقق من خانة التحقق (check digit) لأن
// الخوارزمية الرسمية غير موثقة عندنا — نرجعها للعلم فقط (check_digit_verified=false)،
// حتى لا نرفض رقمًا سليمًا بسبب قاعدة مخترعة.

const TZ = 'Africa/Cairo';

function cairoToday(d) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(d || new Date()).reduce((o, x) => (o[x.type] = x.value, o), {});
  return `${f.year}-${f.month}-${f.day}`;
}
const pad2 = (n) => (n < 10 ? '0' : '') + n;
const isRealDate = (y, m, d) => {
  if (!(y >= 1900 && y <= 2100) || !(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};
const dayDiff = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000);

// أرقام عربية/فارسية → لاتينية، وبعدها بنشيل المسافات والشرط
const toLatin = (s) => String(s == null ? '' : s)
  .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
  .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
const clean = (s) => toLatin(s).replace(/[\s\u200e\u200f\u061c-]/g, '').trim();

// أكواد محافظات مصر في الرقم القومي: ٠١..٣٥ + ٨٨ (مولود بره مصر)
const GOVS = new Set(Array.from({ length: 35 }, (_, i) => pad2(i + 1)).concat(['88']));

// ===== ١) الرقم القومي =====
function nidCheck(raw) {
  const s = clean(raw);
  if (!s) return { ok: false, code: 'missing', why: 'غير مسجَّل' };
  if (!/^\d+$/.test(s)) return { ok: false, code: 'format', why: 'فيه حروف أو رموز — يجب أن يكون ١٤ رقمًا بالضبط' };
  if (s.length !== 14) return { ok: false, code: 'length', why: `${s.length} رقم — لازم ١٤` };
  if (/^(\d)\1{13}$/.test(s)) return { ok: false, code: 'fake', why: 'نفس الرقم مكرر ١٤ مرة — ليس رقمًا حقيقيًا' };
  const c = s[0];
  if (c !== '2' && c !== '3') return { ok: false, code: 'century', why: `أول رقم ${c} لازم يكون ٢ مواليد ١٩xx أو ٣ مواليد ٢٠xx` };
  const yy = +s.slice(1, 3), mm = +s.slice(3, 5), dd = +s.slice(5, 7);
  const year = (c === '2' ? 1900 : 2000) + yy;
  if (!isRealDate(year, mm, dd)) return { ok: false, code: 'date', why: `تاريخ الميلاد داخل الرقم غير صحيح — ${pad2(dd)}/${pad2(mm)}/${year}` };
  const gov = s.slice(7, 9);
  if (!GOVS.has(gov)) return { ok: false, code: 'gov', why: `كود المحافظة ${gov} ليس من أكواد مصر` };
  const birth = `${year}-${pad2(mm)}-${pad2(dd)}`;
  const today = cairoToday();
  if (birth > today) return { ok: false, code: 'future', why: `تاريخ الميلاد جوه الرقم في المستقبل — ${birth}` };
  const age = Math.floor(dayDiff(today, birth) / 365.25);
  if (age > 100) return { ok: false, code: 'age', why: `السن من الرقم ${age} سنة — تاريخ غير معقول` };
  return { ok: true, code: 'ok', why: '', nid: s, birth, gov, gender: (+s[12] % 2 ? 'ذكر' : 'أنثى'), check_digit: s[13], check_digit_verified: false };
}

// ===== ٢) الرخصة =====
function licenseCheck(exp, today) {
  const day = today || cairoToday();
  const s = String(exp == null ? '' : exp).trim().slice(0, 10);
  if (!s) return { ok: false, code: 'missing', why: 'غير مسجَّلة', exp: null, days: null };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !isRealDate(+s.slice(0, 4), +s.slice(5, 7), +s.slice(8, 10))) {
    return { ok: false, code: 'format', why: `تاريخ الانتهاء ليس تاريخًا صحيحًا — ${s}`, exp: s, days: null };
  }
  const days = dayDiff(s, day);
  if (days < 0) return { ok: false, code: 'expired', why: `منتهية من ${-days} يوم — ${s}`, exp: s, days };
  return { ok: true, code: 'ok', why: days === 0 ? `تنتهي النهاردة — ${s}` : `سارية لحد ${s}`, exp: s, days };
}

// ===== ٣) صورة الوجه =====
const FACE_KINDS = ['صورة', 'صورة وجه', 'وش'];
const FACE_WHERE = "entity='drivers' AND ref_code=? AND kind IN ('صورة','صورة وجه','وش')";
const FACE_SQL = `SELECT id, kind, review, stored FROM attachments WHERE ${FACE_WHERE} AND COALESCE(review,'')='معتمد' ORDER BY id DESC LIMIT 1`;
const FACE_ANY_SQL = `SELECT id, kind, review, stored FROM attachments WHERE ${FACE_WHERE} ORDER BY id DESC LIMIT 1`;

// faceRow = مرفق معتمد (أو null) · anyUploaded = يوجد مرفق صورة أصلًا ولو لم يُعتمد بعد
function faceCheck(d, faceRow, anyUploaded) {
  if (faceRow) return { ok: true, code: 'ok', why: 'معتمدة', doc: faceRow.stored || faceRow.id, kind: faceRow.kind || 'صورة' };
  const doc = String((d && d.face_ref_doc) || '').trim(), appr = String((d && d.face_ref_approved) || '').trim();
  // 2026-12-22 (أمر main): الزوج القديم بيتقبل بس لو المرجع بيحل لصف حقيقي في مستودع المستندات.
  // الزوج اللي بيتكتب بالإيد في محرر السجلات من غير مستند وراه مايفتحش بوابة الإسناد.
  if (doc && appr && require('./docref').docRefExists(doc)) return { ok: true, code: 'ok', why: 'معتمدة (مرجعية قديمة)', doc, kind: 'legacy' };
  if (doc && appr) return { ok: false, code: 'missing', why: 'المرجع المسجّل مش موجود في مستودع المستندات — ارفع صورة الوجه', doc };
  if (doc) return { ok: false, code: 'pending', why: 'مرفوعة ومستنية اعتماد الأدمن', doc };
  if (anyUploaded) return { ok: false, code: 'pending', why: 'مرفوعة ومستنية اعتماد الأدمن', doc: null };
  return { ok: false, code: 'missing', why: 'لا توجد صورة مرفوعة', doc: null };
}

const WHY = {
  driver: 'السواق',
  account: 'حساب السواق',
  license: 'رخصة القيادة',
  nid: 'الرقم القومي',
  face: 'صورة الوجه',
  record: 'السجل التجاري',
  insurance: 'التأمين',
};
const ORDER = ['driver', 'account', 'license', 'nid', 'face', 'record', 'insurance'];

// ===== بند 384: سجل سواق الناقل مكتمل قبل أول نقلة =====
// الرخصة والرقم القومي وصورة الوجه فوق. اللي بيتضاف هنا: السجل التجاري والتأمين — والشرط بيتطبق
// على السواق اللي لسه ما خلّصش ولا نقلة، عشان ما نقفلش شغل قايم على حد. لو مش قادرين نتأكد من
// حالة النقلات، بنعتبره خلّص (منقفلش بالشك).
const FIRST_TRIP_DOCS = [
  { key: 'record', kind: 'بطاقة / سجل تجاري' },
  { key: 'insurance', kind: 'تأمين' },
];
function hasCompletedTrip(code) {
  try {
    const r = db().db.prepare("SELECT COUNT(*) c FROM operations WHERE driver=? AND status IN ('تم التسليم','مقفلة مالياً')").get(String(code));
    return !!(r && +r.c > 0);
  } catch (e) { return false; }   // 2026-12-22 (أمر main): مش قادرين نتأكد = بنطبّق شرط المستندات، مش بنعدّيه
}
// 2026-12-21 (عيب: «التأمين» مش بتتحسب): الشاشة بترفع بأسماء DOC_KINDS («التأمين» · «بطاقة / سجل تجاري»)
// والبوابة كانت بتدوّر على «تأمين» · «بطاقة / سجل تجاري» بالحرف — فكل تأمين مرفوع ومعتمد عمره ما اتحسب.
// المطابقة بقت على الشكل المطبَّع (بدون «ال» التعريف وبدون مسافات زايدة)، والاسم الأصلي لسه بيتحفظ زي ما هو.
const _nk = (s) => String(s || '').replace(/\s+/g, ' ').trim().replace(/^ال/, '');
function approvedDoc(code, kind) {
  try {
    const rows = db().db.prepare("SELECT id, expiry, review, kind FROM attachments WHERE entity='drivers' AND ref_code=? AND COALESCE(review,'')='معتمد' ORDER BY id DESC").all(String(code));
    const want = _nk(kind);
    return rows.find((r) => _nk(r.kind) === want) || null;
  } catch (e) { return null; }
}
function firstTripDocsCheck(row, today) {
  const out = { ok: true, missing: [], detail: {}, docs: {} };
  if (!row || !row.code) return out;
  if (hasCompletedTrip(row.code)) return Object.assign(out, { skipped: 'already_tripped' });
  for (const d of FIRST_TRIP_DOCS) {
    const a = approvedDoc(row.code, d.kind); out.docs[d.key] = a ? { id: a.id, expiry: a.expiry || null } : null;
    if (!a) { out.ok = false; out.missing.push(d.key); out.detail[d.key] = d.kind + ' مش مرفوع ومعتمد'; continue; }
    const ex = String(a.expiry || '').trim();
    if (ex && ex < today) { out.ok = false; out.missing.push(d.key); out.detail[d.key] = d.kind + ' منتهي بتاريخ ' + ex; }
  }
  return out;
}

// ===== الفحص النقي: يعمل على صف ومن غير قاعدة — هذا ما يُختبر وما تستعمله الشاشة =====
function gate(row, opt) {
  const o = opt || {};
  const today = o.today || cairoToday();
  const missing = [], detail = {}, parts = {};
  if (!row) {
    missing.push('driver'); detail.driver = 'غير موجود في سجل السائقين';
  } else {
    if (String(row.status || '').trim() === 'غير نشط') { missing.push('account'); detail.account = 'الحساب موقوف (غير نشط)'; }
    const L = licenseCheck(row.license_exp, today); parts.license = L; if (!L.ok) { missing.push('license'); detail.license = L.why; }
    const N = nidCheck(row.national_id); parts.nid = N; if (!N.ok) { missing.push('nid'); detail.nid = N.why; }
    else {
      let NG = null; try { NG = require('./nidguard'); } catch (e) { NG = null; }
      if (NG && NG.isPh(row) && !NG.allowsPlaceholder()) { missing.push('nid'); detail.nid = 'مؤقت — لازم الرقم القومي الحقيقي'; parts.nid = Object.assign({}, N, { ok: false, code: 'placeholder' }); }
    }
    const F = faceCheck(row, o.face || null, !!o.face_any); parts.face = F; if (!F.ok) { missing.push('face'); detail.face = F.why; }
    // بند 384: قبل أول نقلة، السجل التجاري والتأمين لازم يكونوا مرفوعين ومعتمدين
    const D3 = firstTripDocsCheck(row, today); parts.firstTripDocs = D3;
    for (const k of D3.missing) { missing.push(k); detail[k] = D3.detail[k]; }
  }
  missing.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  const r = {
    ok: missing.length === 0, code: row ? String(row.code || '') : String((o && o.code) || ''),
    name: row ? String(row.name || '').trim() : '',
    driver: row || null, missing, detail, today,
    license: parts.license || null, nid: parts.nid || null, face: parts.face || null,
    account: { ok: !missing.includes('account') },
  };
  r.message = r.ok ? 'جاهز للإسناد' : assignMessage(r);
  return r;
}

function assignMessage(r) {
  const who = (r.driver && r.driver.code ? String(r.driver.code) : String(r.code || '')) + (r.name ? ` (${r.name})` : '');
  const parts = (r.missing || []).map((k) => `${WHY[k]}: ${(r.detail || {})[k] || 'ناقص'}`);
  return `غير مسموح بإسناد نقلة للسائق ${who} — ناقص: ${parts.join(' · ')}. أكمل الناقص أولًا أو اختر سائقًا آخر.`;
}

// ===== قراءة من القاعدة =====
function db() { return require('./db'); }

function driverRow(code) {
  const k = String(code == null ? '' : code).trim();
  if (!k) return null;
  try { const r = db().db.prepare('SELECT * FROM drivers WHERE code=?').get(k); if (r) return r; } catch (e) { return null; }
  try { return db().db.prepare('SELECT * FROM drivers WHERE UPPER(code)=UPPER(?)').get(k) || null; } catch (e) { return null; }   // كود بحروف صغيرة ليس سبب رفض
}
function faceRowFor(code) {
  const k = String(code == null ? '' : code).trim();
  try { return db().db.prepare(FACE_SQL).get(k) || null; } catch (e) { return null; }
}
function faceAnyFor(code) {
  const k = String(code == null ? '' : code).trim();
  try { return db().db.prepare(FACE_ANY_SQL).get(k) || null; } catch (e) { return null; }
}

// فحص سائق واحد بالكود — يرجع نفس شكل gate() ويضيف رسالة الرفض
function check(code, opt) {
  const o = Object.assign({}, opt || {});
  const row = driverRow(code);
  if (row && !o.face) {
    o.face = faceRowFor(row.code);
    if (!o.face && o.face_any == null) o.face_any = !!faceAnyFor(row.code);
  }
  const r = gate(row, Object.assign({ code: String(code || '') }, o));
  return r;
}

// الحارس الذي يُنادى من مسار الإسناد. يرمي خطأ 400 بالرسالة التي تقول الناقص بالاسم.
function assertAssign(code, opt) {
  const r = check(code, opt);
  if (!r.ok) {
    const _m = String(r.message || '').trim();
    const _msg = /^مش مسموح إسناد/.test(_m) ? _m : ('مش مسموح إسناد نقلة — ' + (_m || 'سبب غير محدد'));
    const e = new Error(_msg);
    e.status = 400; e.code = 'ASSIGN_GATE'; e.gate_code = 'ASSIGN_GATE';
    e.missing = r.missing; e.gate = r;
    throw e;
  }
  return r;
}

// كل السواق وحالتهم في التلاتة + الناقص عند كل واحد. قاعدة فاضية = أصفار.
function report(opt) {
  const o = opt || {};
  const today = o.today || cairoToday();
  const D = db();
  const noTest = typeof D.noTest === 'function' ? D.noTest('drivers') : '';
  let rows = null;
  try { rows = D.db.prepare('SELECT * FROM drivers WHERE 1=1' + noTest + ' AND COALESCE(is_archived,0)=0 ORDER BY code').all(); } catch (e) { rows = null; }
  if (!rows) { try { rows = D.db.prepare('SELECT * FROM drivers WHERE 1=1' + noTest + ' ORDER BY code').all(); } catch (e) { rows = []; } }
  let faces = [], anyFaces = [];
  try { faces = D.db.prepare(`SELECT ref_code FROM attachments WHERE ${FACE_WHERE.replace('ref_code=? AND ', '')} AND COALESCE(review,'')='معتمد'`).all(); } catch (e) { faces = []; }
  try { anyFaces = D.db.prepare(`SELECT ref_code FROM attachments WHERE ${FACE_WHERE.replace('ref_code=? AND ', '')}`).all(); } catch (e) { anyFaces = []; }
  const fset = new Set((faces || []).map((x) => String(x.ref_code)));
  const aset = new Set((anyFaces || []).map((x) => String(x.ref_code)));
  const out = [];
  for (const row of (rows || [])) {
    const g = gate(row, { today, face: fset.has(String(row.code)) ? { kind: 'صورة' } : null, face_any: aset.has(String(row.code)) });
    out.push({
      code: String(row.code || ''), name: String(row.name || '').trim(), status: String(row.status || ''),
      license: g.license, nid: g.nid, face: g.face, account: g.account,
      missing: g.missing, missing_labels: g.missing.map((k) => WHY[k]), detail: g.detail,
      ready: g.ok, message: g.message,
    });
  }
  const byReason = {};
  for (const r of out) if (!r.ready) for (const k of r.missing) byReason[k] = (byReason[k] || 0) + 1;
  return {
    today, empty: out.length === 0, total: out.length,
    ready: out.filter((r) => r.ready).length,
    blocked: out.filter((r) => !r.ready).length,
    by_reason: byReason,
    rule: 'رخصة سارية بتاريخ + رقم قومي ١٤ رقمًا سليمًا + صورة وجه معتمدة (وحساب فعّال) — أي واحد ناقص = لا إسناد',
    rows: o.all === false ? out.filter((r) => !r.ready) : out,
  };
}

function toMarkdown(res) {
  const L = [];
  L.push('# بوابة إسناد السواق — ' + res.today);
  L.push('');
  L.push('الشرط: ' + res.rule);
  L.push('');
  L.push('السائقون: **' + res.total + '** · جاهزين: **' + res.ready + '** · مرفوضين: **' + res.blocked + '**');
  if (res.total === 0) L.push('', 'لا يوجد سائقون مسجَّلون على هذه القاعدة — التقرير يعمل، لا بيانات.');
  const why = Object.entries(res.by_reason).map(([k, v]) => WHY[k] + ': ' + v).join(' · ');
  if (why) L.push('', why);
  if (res.rows.length) {
    L.push('', '| الكود | الاسم | رخصة القيادة | الرقم القومي | صورة الوجه | الناقص |', '|---|---|---|---|---|---|');
    const cell = (x) => (!x ? '—' : x.ok ? '✓ ' + (x.exp || x.birth || x.why || '') : '✗ ' + x.why);
    for (const r of res.rows) L.push('| ' + r.code + ' | ' + r.name + ' | ' + cell(r.license) + ' | ' + cell(r.nid) + ' | ' + cell(r.face) + ' | ' + (r.missing_labels.join(' · ') || '—') + ' |');
  }
  return L.join('\n');
}

module.exports = { gate, check, assertAssign, assignMessage, report, toMarkdown, nidCheck, licenseCheck, faceCheck, cairoToday, WHY, FACE_KINDS, GOVS };

if (require.main === module) {
  const code = process.argv[2];
  try {
    if (code) {
      const r = check(code);
      console.log(r.ok ? 'OK ' + code + ' — جاهز للإسناد' : 'REJECT ' + code + ' — ' + r.message);
      console.log(JSON.stringify({ ok: r.ok, missing: r.missing, detail: r.detail }, null, 1));
      process.exit(r.ok ? 0 : 1);
    }
    const res = report({});
    console.log(toMarkdown(res));
    console.log('');
    console.log('SUMMARY ' + JSON.stringify({ total: res.total, ready: res.ready, blocked: res.blocked, by_reason: res.by_reason, empty: res.empty }));
  } catch (e) { console.error('ERR ' + (e && e.message)); process.exit(2); }
}
