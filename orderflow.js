'use strict';
// ============================================================================
// orderflow.js — ORDER-FLOW-2026-12-29 (قرار محمد ٢٩ ديسمبر ٢٠٢٦)
//
// مسار الطلب بعد ما العميل يبعته:
//   إرسال الطلب ← مراجعة ← توزيع على المبيعات ← طابور مراجعة الوثائق ← طابور التسعير
//
// وطابور لكل دور، والصلاحية هي اللي تحدد مين يشوف إيه — مفيش دور بيشوف طابور دور تاني:
//   review  : الطلبات المستنية موافقة الإدارة   (مبيعات/إدارة عليا — نفس شاشة الموافقات)
//   sales   : طلبات معتمدة ومحدش ماسكها مبيعات  (مبيعات)
//   docs    : طلبات مسندة مبيعات ووثائق العميل لسه مستنية/ناقصة/مرفوضة (التشغيل)
//   pricing : طلبات وثائقها عدّت ومستنية سعر    (مبيعات)
//   trucks  : شاحنات مستنية قبول                 (البيانات)
//
// القواعد المحفوظة في البوابات:
//   ١) الطلب مايتسندش مبيعات قبل ما يتراجع ويعتمد.
//   ٢) السعر مايتكتبش على طلب وثائق عميله ما عدّتش — إلا الأدمن بسبب مكتوب بيتسجل.
//   ٣) الشاحنة ما تتقبلش قبل ما ورقها ورخصها تعدّي، والقبول مسجل بمين وامتى.
//   ٤) كل انتقال بين طابورين بياخد صف في offer_flow_events (سجل ملحق، مش تعديل).
// ============================================================================
const D = require('./db');
const ROLES = require('./roles');

const Q = {
  review: { key: 'review', title: 'مراجعة الطلبات', roles: ['sales', 'admin', 'executive'] },
  sales: { key: 'sales', title: 'توزيع المبيعات', roles: ['sales', 'admin', 'executive', 'ops_mgr'] },   // OFFER-NEEDS-SALES-ASSIGN: مدير التشغيل يوزّع
  docs: { key: 'docs', title: 'مراجعة الوثائق', roles: ['operations', 'admin', 'executive'] },
  pricing: { key: 'pricing', title: 'التسعير', roles: ['sales', 'admin', 'executive', 'ops_mgr'] },   // OFFER-NEEDS-SALES-ASSIGN: مدير التشغيل يسعّر
  trucks: { key: 'trucks', title: 'قبول الشاحنات', roles: ['data', 'admin', 'executive'] },
};
const OPEN = ['جديد', 'ناقص بيانات', 'قيد التسعير', 'مرسل للعميل', 'تفاوض'];
const DOCS_PASSED = 'معتمد';
const DOCS_WAIT = 'مستني';
const DOCS_MISSING = 'ناقص';
const DOCS_REJECTED = 'مرفوض';
const APPROVED = 'معتمد';
const PENDING = 'بانتظار الموافقة';

const roleOf = (u) => { try { return ROLES.normalizeRole(u && u.role).role; } catch (e) { return String((u && u.role) || ''); } };
// OFFER-NEEDS-SALES-ASSIGN: ops_mgr دور متعطّل فبيتطبّع لـoperations — بنقارن الدور الكامل كمان عشان يبان
const roleFullOf = (u) => { try { return String(ROLES.fullRole(u) || ''); } catch (e) { return String((u && u.role) || ''); } };
const empOf = (u) => String((u && u.employee) || '');
const who = (u) => String((u && (u.name || u.username)) || 'system');

// ---------- البنية (إضافة أعمدة وجدول بس — مفيش أي تعديل على صف موجود) ----------
function ensure() {
  let have = new Set();
  try { have = new Set(D.db.prepare('PRAGMA table_info("offers")').all().map((r) => r.name)); } catch (e) { return; }
  if (!have.size) return;
  // DIST-GATE (٢ يناير ٢٠٢٧، أمر محمد عبر main): أختام تأكيد الأوبريشن والمبيعات قبل التوزيع.
  for (const [name, type] of [['sales_emp', 'TEXT'], ['sales_assigned_at', 'TEXT'], ['sales_assigned_by', 'TEXT'], ['dist_sales_confirmed_at', 'TEXT'], ['dist_sales_confirmed_by', 'TEXT'], ['dist_ops_confirmed_at', 'TEXT'], ['dist_ops_confirmed_by', 'TEXT']]) {
    if (have.has(name)) continue;
    try { D.db.exec('ALTER TABLE "offers" ADD COLUMN "' + name + '" ' + type); } catch (e) { /* موجود بالفعل */ }
  }
  try {
    D.db.exec("CREATE TABLE IF NOT EXISTS offer_flow_events(id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT NOT NULL, at TEXT NOT NULL, kind TEXT NOT NULL, queue_from TEXT, queue_to TEXT, actor TEXT, role TEXT, note TEXT)");
    D.db.exec('CREATE INDEX IF NOT EXISTS offer_flow_events_offer ON offer_flow_events(offer, id)');
  } catch (e) { /* القاعدة بتتبني من schema.sql */ }
}
ensure();

function ev(offer, kind, o) {
  o = o || {};
  try { D.db.prepare('INSERT INTO offer_flow_events(offer,at,kind,queue_from,queue_to,actor,role,note) VALUES(?,?,?,?,?,?,?,?)')
    .run(String(offer), D.now(), String(kind), o.from || null, o.to || null, o.actor || null, o.role || null, o.note || null); } catch (e) { /* السجل مايوقفش الحركة */ }
}

// ---------- قراءة الحالة ----------
function rowOf(code) { try { return D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }

// حالة وثائق العميل على الطلب — مشتقة من المستندات نفسها (مصدر واحد) مش من عمود مخزّن
function docsInfo(code) {
  const RQ = require('./reqquote');
  const r = rowOf(code);
  if (!r) return { state: DOCS_MISSING, need: [], missing: [], why: 'الطلب غير موجود', reviewed_by: null, reviewed_at: null, rejected_note: null };
  const client = String(r.client || '');
  let d = { kind: null, need: [], missing: [], unapproved: [], why: '' };
  try { d = RQ.clientDocs(client); } catch (e) { d = { kind: null, need: [], missing: [], unapproved: [], why: (e && e.message) || '' }; }
  // أسماء أنواع المستندات المطلوبة وبوادئها في المرفقات (نفس مطابقة reqquote)
  const IV = require('./idverify');
  // DOC-KIND-MISMATCH (٢ يناير ٢٠٢٧): المطابقة بالتطبيع (attachkinds — مصدر واحد) بدل قوايم أسماء مكتوبة هنا.
  const _AK = require('./attachkinds'); const _ck = (x) => _AK.canonKind(x, null) || String(x || '');
  const aliases = (k) => (_ck(k) === _ck(IV.NID) ? ['بطاقة الرقم القومي', 'بطاقة / سجل تجاري'] : _ck(k) === _ck(IV.CR) ? ['السجل التجاري', 'سجل تجاري'] : _ck(k) === _ck(IV.TAX) ? ['البطاقة الضريبية', 'بطاقة ضريبية'] : [k]);
  let rows = [];
  try { rows = D.db.prepare("SELECT id,kind,COALESCE(review,'') review,review_by,review_at,review_note FROM attachments WHERE entity='parties' AND ref_code=?").all(client); } catch (e) { rows = []; }
  const need = Array.isArray(d.need) ? d.need : [];
  // DOC-GATE-EXACT-KIND (٢ يناير ٢٠٢٧، أمر main): «مرفوض» بيتحدد بمطابقة **نوع المستند نفسه** بعد التطبيع
  //   (canonKind) — مش بقايمة أسماء مشتركة. قبل كده «السجل التجاري» المرفوض كان بيخلي **بطاقة الرقم القومي**
  //   تظهر «مرفوض» وهي عمرها ما اترفعت، فالموظف يدور على مستند مش موجود.
  //   القاعدة: نوعه هو بس اللي يأثر على حالته · مش مرفوع ⇒ «ناقص» مش «مرفوض».
  const rejected = need.filter((n) => rows.some((x) => _ck(x.kind) === _ck(n) && String(x.review) === 'مرفوض'));
  const last = rows.slice().sort((a, b) => String(b.review_at || '').localeCompare(String(a.review_at || '')))[0] || null;
  let state = DOCS_PASSED;
  if (!d.kind) state = DOCS_MISSING;
  else if ((d.missing || []).length) state = DOCS_MISSING;
  else if (rejected.length) state = DOCS_REJECTED;
  else if ((d.unapproved || []).length) state = DOCS_WAIT;
  return {
    state: state, kind: d.kind || null, need: need, missing: d.missing || [], unapproved: d.unapproved || [],
    rejected: rejected, why: d.why || '', reviewed_by: last ? last.review_by || null : null, reviewed_at: last ? last.review_at || null : null,
    rejected_note: rejected.length ? (rows.find((x) => String(x.review) === 'مرفوض' && String(x.review_note || '').trim()) || {}).review_note || null : null,
  };
}

// ---------- صفوف بوابة المستندات للشاشة ----------
// DOC-GATE-SCREEN-ROW (٢ يناير ٢٠٢٧): شاشة التسعير لازم تعرض **كل** مستند ناقص/مرفوض/مستني
//   كسطر باسمه وحالته قبل الضغط — مش رسالة عامة بعد المحاولة.
//   المصدر هو نفسه اللي بيحرس الزرار (docsInfo ⇒ pricingBlocker) — مفيش شرط تاني للشاشة.
//   كل صف بيحمل code للترجمة على الشاشة، والقيم المخزّنة (اسم المستند وحالته) بتتبعت زي ما هي.
const DOC_ROW_CODES = { type: 'type', missing: 'missing', rejected: 'rejected', waiting: 'waiting' };
// صفوف المرفقات لطرف واحد — المصدر الوحيد لحالة كل مستند
function attachRowsOf(code) {
  try {
    const r = rowOf(code);
    if (!r) return [];
    return D.db.prepare("SELECT kind,COALESCE(review,'') review FROM attachments WHERE entity='parties' AND ref_code=?").all(String(r.client || ''));
  } catch (e) { return []; }
}
const _canon = (x) => { try { return require('./attachkinds').canonKind(x, null) || String(x || ''); } catch (e) { return String(x || ''); } };
function docRowsFrom(d, rows) {
  d = d || {}; rows = Array.isArray(rows) ? rows : [];
  const out = [];
  if (!d.kind) out.push({ kind: 'نوع الحساب', state: DOCS_MISSING, code: DOC_ROW_CODES.type, note: d.why || null });
  for (const kind of (d.need || [])) {
    const mine = rows.filter((x) => _canon(x.kind) === _canon(kind));   // نوعه هو بس — مش قايمة أسماء مشتركة
    const approved = mine.some((x) => String(x.review) === 'معتمد');
    if (approved) continue;                                            // مستند معتمد ⇒ مفيش سطر
    const rejected = mine.some((x) => String(x.review) === 'مرفوض');
    if (rejected) out.push({ kind: kind, state: DOCS_REJECTED, code: DOC_ROW_CODES.rejected, note: d.rejected_note || null });
    else if (mine.length) out.push({ kind: kind, state: DOCS_WAIT, code: DOC_ROW_CODES.waiting, note: null });
    else out.push({ kind: kind, state: DOCS_MISSING, code: DOC_ROW_CODES.missing, note: null });   // مش مرفوع خالص ⇒ ناقص
  }
  return out;
}
function docRows(code) { return docRowsFrom(docsInfo(code), attachRowsOf(code)); }

function salesName(code) {
  const c = String(code || ''); if (!c) return '';
  try { const e = D.db.prepare('SELECT name FROM employees WHERE code=?').get(c); return e ? String(e.name || c) : c; } catch (err) { return c; }
}

// المرحلة الحالية للطلب: review · sales · docs · pricing · priced · closed
function stageOf(code) {
  const r = rowOf(code);
  if (!r) return { code: String(code || ''), stage: 'missing', why: 'الطلب غير موجود' };
  const st = String(r.status || '').trim();
  const appr = String(r.approval || '').trim();
  const _dInfo = docsInfo(code); const docs = Object.assign({}, _dInfo, { rows: docRowsFrom(_dInfo, attachRowsOf(code)) });   // نفس المصدر + صفوف الشاشة
  const priced = Number(r.price) > 0 || Number(r.unit_price) > 0;
  let stage;
  if (appr === 'مرفوض' || st === 'مرفوض' || st === 'ملغي' || st === 'تم الاتفاق') stage = 'closed';
  else if (appr !== APPROVED) stage = 'review';
  else if (!String(r.sales_emp || '').trim()) stage = 'sales';
  else if (docs.state !== DOCS_PASSED) stage = 'docs';
  else if (!priced) stage = 'pricing';
  else stage = 'priced';
  return { code: r.code, stage: stage, status: st, approval: appr, sales_emp: r.sales_emp || '', sales_name: salesName(r.sales_emp), docs: docs, priced: priced, client: r.client || '' };
}

// ---------- المبيعات: الإسناد ----------
function salesPool() {
  try { return D.db.prepare("SELECT code,name FROM employees WHERE role IN ('سيلز','sales') AND COALESCE(status,'') NOT IN ('موقوف','غير نشط') ORDER BY code").all(); } catch (e) { return []; }
}
function clientSalesEmp(client) {
  if (!client) return '';
  try { const p = D.db.prepare('SELECT sales_emp FROM parties WHERE code=?').get(String(client)); const c = p && p.sales_emp ? String(p.sales_emp) : '';
    if (!c) return '';
    return D.db.prepare("SELECT 1 FROM employees WHERE code=? AND role IN ('سيلز','sales')").get(c) ? c : '';
  } catch (e) { return ''; }
}
// ============================================================================
// DIST-GATE (٢ يناير ٢٠٢٧ — محمد 343943013): «التسعير يتأكد قبل كل نقلة والأطراف يتأكد
// حساباتهم والمصاريف والعطلات كاملين قبل توزيع الطلب… ويتم التأكيد من الأوبريشن والمبيعات».
// **مكان البوابة (تصحيح main ٢ يناير ٣:٥١م):** لحظة خروج الطلب للتنفيذ = **إنشاء نقلة من عرض**
// (server.js `prepare()` للإنشاء/التعديل/الاستيراد + public-api). مش على `assign()` — التوزيع على
// مبيعات بيحصل **قبل** التسعير، والتسعير نفسه مرفوض من غير `sales_emp` (orderflow.js:335) ⇒ بوابة
// على assign بتقفل الدورة (اتقاس: OFFER-NEEDS-SALES-ASSIGN ٤ فشل وOFFER-ACCEPT-E2E وقف عند التسعير).
// «التأكيد من الأوبريشن والمبيعات على باقي التفاصيل» بيحصل قبل التوزيع — والتأكيد ده مستحيل يكون
// على استلام المبيعات للطلب نفسه.
//
// الترشيح: المبيعات تأكد التسعير والعميل · الأوبريشن تأكد المالك/السواق والمصاريف والعطلات ·
// الاتنين إجباريين. **القاعدة كلها هنا** — تتحوّل بكلمة واحدة، مفيش شرط منها مفرّق في الكود.
// ============================================================================
const DIST_RULE = {
  requireBothSides: true,                     // تأكيد المبيعات وتأكيد الأوبريشن — الاتنين إجباريين
  // حقل مش بيتكتب في التشغيل العادي مايبقاش شرط رفض (قاعدة main ٢ يناير): يبقى تحذير أو يتشال.
  // **أرقام برود (٢ يناير ٣:٥٩م، قراءة بس):** ٥٢ طلب · ٤٤ منهم بسعر · ١٦ عميل **ولا واحد** عنده
  // طريقة دفع مسجّلة · إعدادات برود مفيهاش `data_confirm_enforce` ولا `price_confirm_enforce`
  // (يعني الاتنين على الافتراضي false — server.js:1074 وoffers-accept.js:91).
  // ⇒ تأكيد السعر وتأكيد بيانات الأطراف بيقفلوا كرفض **لما المفتاح بتاعهم يتفتح**، وتحذير طول ما هو مقفول.
  // طريقة دفع العميل مالهاش مفتاح في المنتج ⇒ تحذير دايمًا لحد ما محمد يقرر.
  blockOn: { partyData: false, partyPay: false, priceConfirm: false },
  // مفاتيح المنتج اللي بتحوّل البند من تحذير لرفض — نفس المفاتيح اللي بيستخدمها قبول العرض
  flagFor: { priceConfirm: 'price_confirm_enforce', partyData: 'data_confirm_enforce' },
  sides: {
    sales: { key: 'sales', label: 'المبيعات', roles: ['sales', 'sales_mgr', 'admin', 'executive'] },
    ops: { key: 'ops', label: 'الأوبريشن', roles: ['operations', 'ops_mgr', 'admin', 'executive'] },
  },
};
const _nz = (v) => Number(v) > 0;
// بند يمنع ولا ينبّه؟ ثابت DIST_RULE + مفتاح المنتج بتاعه (لو ليه مفتاح). القاعدة كلها هنا.
function _distOn() {
  const out = {};
  const flagOn = (k) => { if (!k) return false; try { return !!require('./flags').flagOn((D.getSettings() || {})[k]); } catch (e) { return false; } };
  for (const k of ['partyData', 'partyPay', 'priceConfirm']) out[k] = !!(DIST_RULE.blockOn[k] || flagOn(DIST_RULE.flagFor && DIST_RULE.flagFor[k]));
  return out;
}
const _yes = (v) => ['نعم', 'yes', 'true', '1'].includes(String(v == null ? '' : v).trim().toLowerCase()) || String(v || '').trim() === 'نعم';

// بيرجّع { ok, missing: [{key, label, who, why}] } — كل الناقص، مش أول واحد بس
function distGate(code) {
  const r = rowOf(code);
  if (!r) { const e = new Error('الطلب غير موجود'); e.status = 404; throw e; }
  const missing = [];
  const warn = [];
  const add = (key, label, who, why) => missing.push({ key: key, label: label, who: who, why: why });
  const note = (key, label, who, why) => warn.push({ key: key, label: label, who: who, why: why });

  // ١) التسعير: السعر موجود + العميل أكده كتابةً (نفس مصدر pricegate)
  const on = _distOn();
  if (!_nz(r.price)) add('price', 'التسعير', 'المبيعات', 'الطلب من غير سعر');
  else if (!String(r.price_confirmed_at || '').trim()) (on.priceConfirm ? add : note)('price_confirm', 'تأكيد السعر من العميل', 'العميل (أو المبيعات بالنيابة)', 'السعر مكتوب والعميل لسه ما أكدوش كتابةً');

  // ٢) الأطراف: طريقة دفع العميل + تأكيد البيانات (الوكيل والسواق مالهمش حساب صرف — بيأكدوا بياناتهم)
  let pay = 0;
  try { pay = (D.db.prepare('SELECT COUNT(*) c FROM client_pay_methods WHERE party_code=?').get(String(r.client || '')) || {}).c || 0; } catch (e) { pay = 0; }
  if (!pay) (on.partyPay ? add : note)('party_pay', 'طريقة دفع العميل', 'العميل من بورتالهم', 'مفيش طريقة دفع مسجلة للعميل');
  if (!String(r.data_confirmed_at || '').trim()) (on.partyData ? add : note)('party_data', 'تأكيد بيانات الأطراف', 'العميل والمالك والسواق والوكيل من بورتالهم', 'البيانات لسه ما اتأكدتش');

  // ٣) المصاريف: مفيش صف ناقص (نوع + متحمّل + مبلغ > ٠)
  let badExp = 0;
  try { badExp = (D.db.prepare("SELECT COUNT(*) c FROM request_expenses WHERE offer_code=? AND (COALESCE(kind,'')='' OR COALESCE(bearer,'')='' OR COALESCE(amount,0)<=0)").get(String(r.code)) || {}).c || 0; } catch (e) { badExp = 0; }
  if (badExp) add('expenses', 'المصاريف', 'الأوبريشن', badExp + ' صف مصروف ناقص (نوع/متحمّل/مبلغ)');

  // ٤) العطلات: بند العطلة لو مفتوح لازم يكون كامل — نفس فحص الملف الشخصي للعطلة
  if (String(r.det_on || '').trim()) {
    if (!_nz(r.det_rate)) add('det_rate', 'سعر يوم العطلة', 'المبيعات', 'بند العطلة مفتوح من غير سعر يوم');
    if (!String(r.det_bearer || '').trim()) add('det_bearer', 'مين يتحمل العطلة', 'المبيعات', 'بند العطلة مفتوح من غير متحمّل');
  }

  // ٥) تأكيد الأوبريشن والمبيعات
  if (!String(r.dist_sales_confirmed_at || '').trim()) add('sales_confirm', 'تأكيد المبيعات على التفاصيل', DIST_RULE.sides.sales.label, 'لسه ما اتأكدش');
  if (DIST_RULE.requireBothSides && !String(r.dist_ops_confirmed_at || '').trim()) add('ops_confirm', 'تأكيد الأوبريشن على التفاصيل', DIST_RULE.sides.ops.label, 'لسه ما اتأكدش');

  return { ok: missing.length === 0, code: String(r.code || code), missing: missing, warn: warn };
}
function distGateMsg(g) {
  const g2 = g || { missing: [], warn: [] };
  const head = 'التوزيع ممنوع — ناقص ' + g2.missing.length + ' بند: ' + (g2.missing || []).map((m) => m.label + ' (' + m.who + ': ' + m.why + ')').join(' · ');
  const tail = (g2.warn && g2.warn.length) ? (' — وللعلم (مش مانع): ' + g2.warn.map((m) => m.label + ' (' + m.who + ')').join(' · ')) : '';
  return head + tail;
}
// نقطة الخروج للتنفيذ بتنادي دي: بترمي ٤٠٩ برسالة تقول كل الناقص ومين يكمّله
function assertDistributable(offerCode, u) {
  const g = distGate(offerCode);
  if (g.ok) return g;
  try { D.audit(String((u && u.username) || 'system'), 'dist_gate_blocked', 'offers', String(offerCode), { missing: g.missing.map((m) => m.key), warn: g.warn.map((m) => m.key) }); } catch (e) { }
  const e = new Error(distGateMsg(g));
  e.status = 409; e.extra = { code: 'DIST_GATE', missing: g.missing, warn: g.warn };
  throw e;
}
// تأكيد جنب من الجانبين (المبيعات/الأوبريشن) — بيسجل مين وامتى في التدقيق وسجل المسار
function confirmSide(code, side, u) {
  const r = rowOf(code); if (!r) { const e = new Error('الطلب غير موجود'); e.status = 404; throw e; }
  const sd = DIST_RULE.sides[side]; if (!sd) { const e = new Error('جهة تأكيد غير معروفة'); e.status = 400; throw e; }
  const role = roleOf(u), roleFull = roleFullOf(u);
  if (sd.roles.indexOf(role) < 0 && sd.roles.indexOf(roleFull) < 0) { const e = new Error('التأكيد ده لـ' + sd.label + ' بس'); e.status = 403; throw e; }
  const at = D.now(), by = who(u);
  const colAt = side === 'sales' ? 'dist_sales_confirmed_at' : 'dist_ops_confirmed_at';
  const colBy = side === 'sales' ? 'dist_sales_confirmed_by' : 'dist_ops_confirmed_by';
  D.db.prepare('UPDATE offers SET ' + colAt + '=?, ' + colBy + '=? WHERE code=?').run(at, by, r.code);
  D.bump();
  try { D.audit(String((u && u.username) || 'system'), 'dist_confirm_' + side, 'offers', r.code, { at: at, by: by }); } catch (e) { }
  ev(r.code, 'confirm_' + side, { actor: by, role: roleOf(u), note: 'تأكيد ' + sd.label + ' على تفاصيل الطلب' });
  return { ok: true, code: r.code, side: side, at: at, by: by };
}

// الإسناد: للموظف المطلوب، أو لموظف العميل، أو يفضل في طابور المبيعات
function assign(code, o) {
  o = o || {};
  const r = rowOf(code);
  if (!r) { const e = new Error('الطلب غير موجود'); e.status = 404; throw e; }
  if (String(r.approval || '') !== APPROVED) { const e = new Error('الطلب لسه في المراجعة — مفيش توزيع مبيعات قبل الاعتماد.'); e.status = 409; throw e; }
  // DIST-GATE **مش هنا**: التوزيع على مبيعات بيحصل قبل التسعير، والتسعير مرفوض من غير sales_emp
  // (تحت، priceBlockReason) ⇒ بوابة هنا بتقفل الدورة. البوابة على خروج الطلب للتنفيذ (assertDistributable).
  let to = String(o.to || '').trim();
  if (!to) to = clientSalesEmp(r.client);
  if (to) {
    const em = salesPool().find((x) => String(x.code) === to);
    if (!em) { const e = new Error('موظف المبيعات «' + to + '» غير موجود أو مش دوره سيلز.'); e.status = 400; throw e; }
    if (String(r.sales_emp || '') === to) return { ok: true, code: r.code, sales_emp: to, unchanged: true };
    const from = stageOf(r.code).stage;
    D.db.prepare('UPDATE offers SET sales_emp=?, sales_assigned_at=?, sales_assigned_by=? WHERE code=?').run(to, D.now(), who(o.u), r.code);
    D.bump();
    try { D.audit(String((o.u && o.u.username) || 'system'), 'offer_sales_assign', 'offers', r.code, { to: to, by: o.u ? who(o.u) : 'auto' }); } catch (e) { }
    const after = stageOf(r.code).stage;
    ev(r.code, 'assign', { from: from, to: after, actor: who(o.u), role: roleOf(o.u), note: 'مسؤول المبيعات: ' + to });
    notifySales(r.code, to, o.u);
    return { ok: true, code: r.code, sales_emp: to, stage: after };
  }
  return { ok: true, code: r.code, sales_emp: '', stage: 'sales', queued: true };
}
// تلقائي بعد الاعتماد: موظف العميل لو موجود، وإلا يفضل في طابور المبيعات
function autoAssign(code, u) {
  try {
    const r = rowOf(code); if (!r) return null;
    if (String(r.sales_emp || '').trim()) return null;
    const to = clientSalesEmp(r.client);
    if (!to) { ev(r.code, 'queued', { to: 'sales', actor: who(u), role: roleOf(u), note: 'مفيش موظف مبيعات محدد للعميل — الطلب في طابور المبيعات' }); return null; }
    return assign(code, { to: to, u: u });
  } catch (e) { return null; }
}
function notifySales(code, empCode, u) {
  try {
    const NT = require('./notify');
    const ids = D.db.prepare('SELECT id FROM users WHERE active=1 AND employee=?').all(String(empCode)).map((x) => x.id);
    const all = ids.length ? ids : NT.staff(['sales']);
    NT.safe(() => NT.notify(all.filter((id) => !u || id !== u.id), { title: 'طلب جديد على مكتبك', body: 'الطلب ' + code + ' اتوزّع عليك — راجع وثائق العميل وسعّره من طابور التسعير.', url: '/staff/#/orderflow', tag: 'ordflow-' + code, type: 'offers' }));
  } catch (e) { /* الإشعار مش شرط */ }
}

// ---------- الوثائق ----------
function reviewDocs(code, o) {
  o = o || {};
  const u = o.u; const decision = String(o.decision || '');
  if (['approve', 'reject'].indexOf(decision) < 0) { const e = new Error('القرار يجب أن يكون approve أو reject'); e.status = 400; throw e; }
  if (Q.docs.roles.indexOf(roleOf(u)) < 0) { const e = new Error('مراجعة وثائق الطلب للتشغيل بس'); e.status = 403; throw e; }
  const r = rowOf(code);
  if (!r) { const e = new Error('الطلب غير موجود'); e.status = 404; throw e; }
  const info = docsInfo(code);
  if (info.state === DOCS_PASSED) return { ok: true, code: r.code, state: DOCS_PASSED, unchanged: true };
  if (info.state === DOCS_MISSING) { const e = new Error('وثائق العميل ناقصة: ' + ((info.missing || []).join('، ') || info.why || 'غير مكتملة') + ' — مفيش قبول أو رفض لمستند مش مرفوع.'); e.status = 409; throw e; }
  const PD = require('./partydocs');
  const IV = require('./idverify');
  // DOC-KIND-MISMATCH (٢ يناير ٢٠٢٧): المطابقة بالتطبيع (attachkinds — مصدر واحد) بدل قوايم أسماء مكتوبة هنا.
  const _AK = require('./attachkinds'); const _ck = (x) => _AK.canonKind(x, null) || String(x || '');
  const aliases = (k) => (_ck(k) === _ck(IV.NID) ? ['بطاقة الرقم القومي', 'بطاقة / سجل تجاري'] : _ck(k) === _ck(IV.CR) ? ['السجل التجاري', 'سجل تجاري'] : _ck(k) === _ck(IV.TAX) ? ['البطاقة الضريبية', 'بطاقة ضريبية'] : [k]);
  const rows = D.db.prepare("SELECT * FROM attachments WHERE entity='parties' AND ref_code=?").all(String(r.client || ''));
  const need = info.need || [];
  const targets = rows.filter((x) => need.some((n) => aliases(n).some((a) => _ck(a) === _ck(x.kind))));
  if (!targets.length) { const e = new Error('مفيش مستندات مرفوعة على العميل للمراجعة.'); e.status = 409; throw e; }
  const reason = String(o.reason || '').trim();
  if (decision === 'reject' && reason.length < 5) { const e = new Error('سبب الرفض إجباري (٥ حروف على الأقل) — العميل لازم يعرف يصلح إيه.'); e.status = 400; throw e; }
  const done = [];
  for (const a of targets) {
    const pending = String(a.review || '') !== (decision === 'approve' ? 'معتمد' : 'مرفوض');
    if (!pending) continue;
    PD.decide({ u: u, id: a.id, ok: decision === 'approve', reason: reason });   // فشل الاعتماد/الرفض بيوقف الطلب — مفيش سكوت
    done.push(a.id);
  }
  const after = docsInfo(code);
  ev(r.code, decision === 'approve' ? 'docs_pass' : 'docs_reject', { from: 'docs', to: stageOf(r.code).stage, actor: who(u), role: roleOf(u), note: o.reason ? String(o.reason).slice(0, 200) : null });
  try { D.audit(String((u && u.username) || 'system'), 'offer_docs_' + decision, 'offers', r.code, { ids: done, state: after.state, reason: o.reason ? String(o.reason).slice(0, 200) : null }); } catch (e) { }
  return { ok: true, code: r.code, state: after.state, reviewed: done.length, stage: stageOf(r.code).stage };
}

// ---------- التسعير ----------
const PRICE_FIELDS = ['price', 'unit_price'];
function pricingBlocker(code, o) {
  o = o || {};
  const r = rowOf(code);
  if (!r) return 'الطلب غير موجود';
  // PRICE-APPROVAL-DEADLOCK (قرار محمد ٣٠ ديسمبر ٢٠٢٦، عبر main): التسعير مابقاش مستني الاعتماد.
  //   كان: التسعير مرفوض لحد ما approval='معتمد'، والاعتماد الوحيد (offers-accept) بيرفض لو price<=0
  //   ⇒ أي عرض اتعمل من غير سعر مالوش أي مسار يتسعّر. الترتيب الصح: سعّر الأول، والاعتماد يتحقق من السعر.
  //   الاعتماد لسه بيتحقق من السعر (offers-accept.js: price>0) — الشرط اتشال من التسعير بس، مش من الاعتماد.
  if (!String(r.sales_emp || '').trim()) {
    // OFFER-NEEDS-SALES-ASSIGN (٢ يناير ٢٠٢٧، قرار main): كان أي عرض من غير توزيع مقفول على التسعير للأبد —
    //   ولو مفيش موظف مبيعات أصلًا، التوزيع على حد مش موجود مستحيل ⇒ العرض مايتسعّرش. القاعدة:
    //   **مفيش موظف مبيعات ⇒ الأدمن/مدير التشغيل يسعّر من غير توزيع** (وبيتسجل). فيه موظفين ⇒ التوزيع الأول.
    const none = (() => { try { return salesPool().length === 0; } catch (e) { return false; } })();
    const byRole = ['admin', 'ops_mgr'].indexOf(roleOf(o && o.u)) >= 0 || ['admin', 'ops_mgr'].indexOf(roleFullOf(o && o.u)) >= 0;
    if (!(none && byRole)) return 'الطلب لسه مش موزّع على مبيعات — وزّعه الأول من طابور توزيع المبيعات.';
  }
  const d = docsInfo(code);
  if (d.state !== DOCS_PASSED) {
    const why = d.state === DOCS_MISSING ? ('ناقصة: ' + ((d.missing || []).join('، ') || d.why || 'وثائق العميل'))
      : d.state === DOCS_REJECTED ? ('مرفوضة: ' + ((d.rejected || []).join('، ')))
        : ('مستنية مراجعة: ' + ((d.unapproved || []).join('، ')));
    return 'وثائق العميل ما عدّتش (' + why + ') — التسعير مقفول لحد ما تتعتمد من طابور مراجعة الوثائق.';
  }
  return null;
}
// البوابة على أي كتابة سعر من مسار التعديل — الأدمن بس يقدر يتجاوز بسبب مكتوب (بيتسجل)
function assertPricing(code, patch, u, raw) {
  const touches = Object.keys(patch || {}).some((k) => PRICE_FIELDS.indexOf(k) >= 0 && String(patch[k] == null ? '' : patch[k]) !== '');
  if (!touches) return;
  const why = pricingBlocker(code, { u: u });
  if (!why) return;
  // سبب التجاوز بييجي من جسم الطلب الخام (prepare بيرمي أي حقل مش في meta)
  const reason = String(((raw && raw.docs_override_reason) || (patch && patch.docs_override_reason) || '')).trim();
  if (roleOf(u) === 'admin' && reason.length >= 5) {
    try { D.audit(String((u && u.username) || 'system'), 'offer_price_docs_override', 'offers', String(code), { reason: reason.slice(0, 200), blocker: why }); } catch (e) { }
    return;
  }
  const e = new Error(why); e.status = 409; e.code = 'DOCS_NOT_PASSED'; throw e;
}
// التسعير من طابور التسعير: بوابة واحدة بتطبّق نفس قواعد الفلوس القايمة
// (وثائق عدّت · وحدة حساب ليها أساس سعر · بوابة الائتمان) + سبب مكتوب بيتسجل.
// PRICE-UNIT-QTY-CONSISTENT (قرار محمد ١ يناير ٢٠٢٧ عبر main): فحص نقي واحد للتسعير والاعتماد.
// بيرجّع null لو متسق، أو {code,message} لو مش متسق. مفيش أي كتابة هنا.
function checkPriceConsistency(o) {
  o = o || {};
  const price = Number(o.price), up = Number(o.unit_price);
  const tons = Number(o.tons), wkg = Number(o.weight_kg);
  const qty = tons > 0 ? tons : (wkg > 0 ? wkg / 1000 : 0);
  if (!(up > 0) || !(price > 0)) return null;
  if (!(qty > 0)) return { code: 'QTY_MISSING', message: 'الكمية (الوزن) صفر أو ناقصة على الطلب — سجّل الوزن قبل التسعير.' };
  const expect = Math.round(up * qty * 100) / 100;
  if (Math.abs(expect - price) > 0.5) return { code: 'PRICE_UNIT_QTY_MISMATCH',
    message: 'السعر (' + price + ') مش متسق مع سعر الوحدة (' + up + ' × ' + qty + ' = ' + expect + '). عدّل أحد الرقمين.', expect: expect };
  return null;
}
function priceOffer(code, o) {
  o = o || {};
  const u = o.u;
  if (Q.pricing.roles.indexOf(roleOf(u)) < 0 && Q.pricing.roles.indexOf(roleFullOf(u)) < 0) { const e = new Error('التسعير للمبيعات بس'); e.status = 403; throw e; }
  const price = Number(o.price);
  if (!(price > 0)) { const e = new Error('اكتب سعر أكبر من صفر'); e.status = 400; throw e; }
  { const _r0 = rowOf(code); const _bad = checkPriceConsistency({ price: price, unit_price: (o.unit_price != null ? o.unit_price : _r0.unit_price), tons: _r0.tons, weight_kg: _r0.weight_kg });
    if (_bad) { const e = new Error(_bad.message); e.status = 400; e.code = _bad.code; throw e; } }
  const why = pricingBlocker(code, { u: u });   // بوابة الوثائق/التوزيع الأول — هي اللي بتمنع التسعير
  if (why) { const e = new Error(why); e.status = 409; e.code = 'DOCS_NOT_PASSED'; throw e; }
  const reason = String(o.reason || '').trim();
  if (reason.length < 5) { const e = new Error('سبب التسعير مكتوب (٥ حروف على الأقل) — بيتسجل في التدقيق.'); e.status = 400; throw e; }
  // OFFER-NEEDS-SALES-ASSIGN: التسعير من غير توزيع لازم يبان في التدقيق بسببه — مش استثناء صامت
  try { const _r0b = rowOf(code); if (_r0b && !String(_r0b.sales_emp || '').trim()) D.audit(String((u && u.username) || 'system'), 'offer_price_without_sales_assign', 'offers', String(code), { reason: 'مفيش موظف مبيعات', by_role: roleOf(u) }); } catch (e) { }
  const r = rowOf(code);
  const basis = (() => { try { return require('./pricelayer').unitBasis(String(r.unit || '')); } catch (e) { return ''; } })();
  if (!basis) { const e = new Error('حدد وحدة الحساب (طن / بالتة / عربية) قبل تسعير العرض.'); e.status = 400; throw e; }
  let cg = null;
  try { cg = require('./credit-gate').check(r.code); }
  catch (err) { const e = new Error('بوابة الائتمان مش قادرة تحسب الحد — مش هنسعّر قبل ما تتضح.'); e.status = 409; e.code = 'CREDIT_UNEVALUABLE'; throw e; }
  if (cg && cg.blocked) { const e = new Error(String(cg.msg || 'الطلب فوق حد الائتمان')); e.status = 402; e.code = cg.code || 'CREDIT_OVER_LIMIT'; throw e; }
  if (cg && cg.ok === false && cg.code !== 'CREDIT_OVER_WARN') { const e = new Error('بوابة الائتمان مش قادرة تحسب الحد: ' + String(cg.message || cg.code || '')); e.status = 409; e.code = cg.code || 'CREDIT_UNEVALUABLE'; throw e; }
  const from = stageOf(r.code).stage;
  const st = String(r.status || '');
  const nextStatus = (st === 'جديد' || st === 'ناقص بيانات') ? 'قيد التسعير' : st;
  D.db.prepare('UPDATE offers SET price=?, unit_price=COALESCE(?,unit_price), status=?, updated_at=?, updated_by=? WHERE code=?')
    .run(price, (o.unit_price != null && Number(o.unit_price) > 0) ? Number(o.unit_price) : null, nextStatus, D.now(), String((u && u.username) || 'system'), r.code);
  D.bump();
  try { D.audit(String((u && u.username) || 'system'), 'offer_price_from_queue', 'offers', r.code, { price: price, from: r.price == null ? null : r.price, reason: reason.slice(0, 200), stage_from: from }); } catch (e) { }
  ev(r.code, 'priced', { from: from, to: 'priced', actor: who(u), role: roleOf(u), note: reason.slice(0, 200) });
  return { ok: true, code: r.code, price: price, status: nextStatus, stage: 'priced' };
}

// ---------- الشاحنات ----------
function truckIssues(code) {
  try { return require('./licgate').truckIssues(String(code)) || []; } catch (e) { return []; }
}
function truckRow(code) { try { return D.db.prepare('SELECT * FROM trucks WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }
function acceptTruck(code, o) {
  o = o || {};
  const u = o.u;
  if (Q.trucks.roles.indexOf(roleOf(u)) < 0) { const e = new Error('قبول الشاحنات لمسؤول البيانات والإدارة بس'); e.status = 403; throw e; }
  const t = truckRow(code);
  if (!t) { const e = new Error('الشاحنة غير موجودة'); e.status = 404; throw e; }
  if (String(t.approval || '') === APPROVED) return { ok: true, code: t.code, unchanged: true, approval_by: t.approval_by || null };
  const issues = truckIssues(t.code);
  if (issues.length) { const e = new Error('مينفعش قبول الشاحنة: ' + issues.map((x) => x.msg || x).join(' · ')); e.status = 409; throw e; }
  const at = D.now();
  D.db.prepare("UPDATE trucks SET approval=?, approval_by=?, approval_at=? WHERE code=?").run(APPROVED, who(u), at, t.code);
  D.bump();
  try { D.audit(String((u && u.username) || 'system'), 'truck_accept', 'trucks', t.code, { plate: t.head_plate || null, issues: 0 }); } catch (e) { }
  return { ok: true, code: t.code, approval: APPROVED, approval_by: who(u), approval_at: at };
}
function rejectTruck(code, o) {
  o = o || {};
  const u = o.u;
  if (Q.trucks.roles.indexOf(roleOf(u)) < 0) { const e = new Error('رفض الشاحنات لمسؤول البيانات والإدارة بس'); e.status = 403; throw e; }
  const t = truckRow(code);
  if (!t) { const e = new Error('الشاحنة غير موجودة'); e.status = 404; throw e; }
  const why = String(o.reason || '').trim();
  if (why.length < 5) { const e = new Error('سبب الرفض إجباري (٥ حروف على الأقل)'); e.status = 400; throw e; }
  D.db.prepare("UPDATE trucks SET approval=?, approval_by=?, approval_at=?, approval_note=? WHERE code=?").run('مرفوض', who(u), D.now(), why.slice(0, 300), t.code);
  D.bump();
  try { D.audit(String((u && u.username) || 'system'), 'truck_reject', 'trucks', t.code, { reason: why.slice(0, 300) }); } catch (e) { }
  return { ok: true, code: t.code, approval: 'مرفوض' };
}

// ---------- الطوابير ----------
function visible(u, key) {
  const q = Q[key]; if (!q) return false;
  return q.roles.indexOf(roleOf(u)) >= 0;
}
function offerRows() { try { return D.db.prepare('SELECT * FROM offers ORDER BY id DESC LIMIT 2000').all(); } catch (e) { return []; } }
// UJ-ORDER-20 (٢ يناير ٢٠٢٧): مصدر الطلب — قاعدة واحدة في مكان واحد.
// المصدر الحقيقي: offers.requester_role + requester_party (orgteam.js:stampRequester، من ٢٠ ديسمبر).
// الصفوف القديمة اللي requester_role فيها NULL بتُشتق من offers.source — والـNULL الباقي بيتعلّم
// صريح (from:'default') عشان ماينزلش على «تشغيل» بالسكوت.
const ORIGIN_ROLES = { agent: 'وكيل', owner: 'مالك', client: 'عميل', ops: 'تشغيل' };
const OFFICE_SOURCES = ['موظف', 'executive', 'admin', 'مكتب', 'system'];
function originOf(r) {
  const role = String((r && r.requester_role) || '').trim();
  if (ORIGIN_ROLES[role]) return { key: role, label: ORIGIN_ROLES[role], from: 'requester_role', party: String((r && r.requester_party) || '') || null };
  const src = String((r && r.source) || '').trim();
  if (src === 'تطبيق (وكيل)') return { key: 'agent', label: 'وكيل', from: 'source', party: null };
  if (src === 'تطبيق (مالك)') return { key: 'owner', label: 'مالك', from: 'source', party: null };
  // علامات المكتب المعروفة ⇒ تشغيل. أي حاجة تانية (فاضي · 'تطبيق' لوحده · قيمة مش معروفة)
  // ⇒ «غير محدد» صريح: مش بنسمّيه مكتب بالسكوت.
  if (OFFICE_SOURCES.indexOf(src) >= 0) return { key: 'ops', label: 'تشغيل', from: 'source', party: null };
  return { key: 'unknown', label: 'غير محدد', from: 'unknown', party: null };
}
function brief(r, extra) {
  const s = stageOf(r.code);
  return Object.assign({
    code: r.code, client: r.client || '', client_name: r.client_name || clientName(r.client), route: [r.from_place, r.to_place].filter(Boolean).join(' ← '),
    status: r.status || '', approval: r.approval || '', date: r.date || '', created_at: r.created_at || '',
    sales_emp: r.sales_emp || '', sales_name: salesName(r.sales_emp), docs_state: s.docs.state,
    docs_reviewed_by: s.docs.reviewed_by, docs_reviewed_at: s.docs.reviewed_at, docs_note: s.docs.rejected_note,
    price: r.price == null ? null : Number(r.price), stage: s.stage, origin: originOf(r),
  }, extra || {});
}
function clientName(code) { try { const p = D.db.prepare('SELECT name FROM parties WHERE code=?').get(String(code || '')); return p ? String(p.name || code) : ''; } catch (e) { return ''; } }
function queueRows(key, u) {
  if (key === 'trucks') {
    let rows = [];
    try { rows = D.db.prepare("SELECT code,head_plate,type,supplier,approval,approval_by,approval_at,approval_note FROM trucks WHERE COALESCE(approval,'')<>? ORDER BY id DESC LIMIT 300").all(APPROVED); } catch (e) { rows = []; }
    return rows.filter((t) => String(t.approval || '') === PENDING || String(t.approval || '') === 'مرفوض' || !String(t.approval || '')).map((t) => ({
      code: t.code, plate: t.head_plate || '', type: t.type || '', supplier: t.supplier || '', state: String(t.approval || 'بانتظار الموافقة'),
      issues: truckIssues(t.code).map((x) => x.msg || x), reviewed_by: t.approval_by || null, reviewed_at: t.approval_at || null, note: t.approval_note || null,
    }));
  }
  const out = [];
  for (const r of offerRows()) {
    const st = stageOf(r.code);
    if (st.stage === key) out.push(brief(r));
  }
  return out;
}
function queues(u) {
  const out = [];
  for (const key of Object.keys(Q)) {
    if (!visible(u, key)) continue;
    const rows = queueRows(key, u);
    // UJ-ORDER-20: الغير محدد بيتعدّ ويتقال — مش بيسقط على «تشغيل» بالسكوت
    const unknown = rows.filter((r) => r.origin && r.origin.from === 'unknown').length;
    out.push({ key: key, title: Q[key].title, count: rows.length, rows: rows, origin_unknown: unknown });
  }
  return out;
}


// ---------- طابور كل نوع مستخدم (عميل · مالك · وكيل · سواق · مزود خدمة · موظف عميل) ----------
// كل نوع بيشوف شغله هو بس. الملكية من الحساب نفسه (party) — مفيش كود من جسم الطلب.
function partyRow(code) { try { return D.db.prepare('SELECT code,name,type,agent,owner_class,supplier_class,sales_emp FROM parties WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }
function driverCodeOf(u) { try { const r = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u && u.id); return r ? String(r.code || '') : ''; } catch (e) { return ''; } }
function partyKind(p) {
  const t = String((p && p.type) || '');
  if (t.indexOf('عميل') === 0) return 'client';
  if (t.indexOf('بروكر') >= 0 || t.indexOf('وكيل') >= 0) return 'agent';
  if (String((p && p.supplier_class) || '') === 'خدمة') return 'provider';
  if (String((p && p.owner_class) || '') || t.indexOf('مالك') >= 0) return 'owner';
  return 'supplier';
}
const KIND_AR = { client: 'عميل', agent: 'وكيل', owner: 'مالك', provider: 'مزود خدمة', supplier: 'مورد', driver: 'سواق', employee: 'موظف عميل' };
function partyQueue(u) {
  const role = String((u && u.role) || '');
  if (role === 'driver') {
    const dc = driverCodeOf(u);
    if (!dc) return { kind: 'driver', kind_ar: KIND_AR.driver, rows: [], why: 'حسابك مش مربوط بسجل سواق' };
    let rows = []; try { rows = D.db.prepare("SELECT code,status,start_date,delivery_date,truck FROM operations WHERE driver=? ORDER BY id DESC LIMIT 200").all(dc); } catch (e) { rows = []; }
    return { kind: 'driver', kind_ar: KIND_AR.driver, rows: rows.map((r) => ({ code: r.code, label: r.code, status: r.status || '', date: r.start_date || '', truck: r.truck || '' })) };
  }
  if (role !== 'portal' && role !== 'agent' && role !== 'owner' && role !== 'supplier') {
    // ستاف: طوابير الأدوار فوق
    return { kind: 'staff', kind_ar: 'موظف', rows: [], queues: queues(u) };
  }
  const party = String((u && u.party) || '');
  if (!party) return { kind: 'none', kind_ar: '', rows: [], why: 'الحساب مش مربوط بطرف' };
  const p = partyRow(party);
  const kind = role === 'agent' ? 'agent' : partyKind(p);
  if (kind === 'client') {
    let rows = []; try { rows = D.db.prepare("SELECT code,status,approval,date,from_place,to_place,sales_emp,price FROM offers WHERE client=? ORDER BY id DESC LIMIT 200").all(party); } catch (e) { rows = []; }
    return { kind: 'client', kind_ar: KIND_AR.client, party: party, rows: rows.map((r) => ({ code: r.code, label: [r.from_place, r.to_place].filter(Boolean).join(' ← '), status: r.status || '', approval: r.approval || '', date: r.date || '' })) };
  }
  if (kind === 'agent') {
    let rows = []; try { rows = D.db.prepare("SELECT code,status,approval,date,client,from_place,to_place FROM offers WHERE agent_code=? OR client IN (SELECT code FROM parties WHERE agent=?) ORDER BY id DESC LIMIT 200").all(String(p && p.agent || party), String(p && p.agent || party)); } catch (e) { rows = []; }
    return { kind: 'agent', kind_ar: KIND_AR.agent, party: party, rows: rows.map((r) => ({ code: r.code, label: [r.from_place, r.to_place].filter(Boolean).join(' ← '), status: r.status || '', approval: r.approval || '', date: r.date || '', client: r.client || '' })) };
  }
  if (kind === 'owner' || kind === 'supplier') {
    let trucks = []; try { trucks = D.db.prepare("SELECT code,head_plate,approval,status FROM trucks WHERE owner1=? OR owner2=? OR supplier=? ORDER BY id DESC LIMIT 200").all(party, party, party); } catch (e) { trucks = []; }
    return { kind: kind, kind_ar: KIND_AR[kind], party: party, rows: trucks.map((t) => ({ code: t.code, label: t.head_plate || t.code, status: t.approval || t.status || '' })) };
  }
  if (kind === 'provider') {
    let rows = []; try { rows = D.db.prepare("SELECT code,offer,status,price,deadline FROM supplier_quotes WHERE supplier=? ORDER BY id DESC LIMIT 200").all(party); } catch (e) { rows = []; }
    return { kind: 'provider', kind_ar: KIND_AR.provider, party: party, rows: rows.map((r) => ({ code: r.code, label: 'طلب ' + (r.offer || ''), status: r.status || '', price: r.price == null ? null : Number(r.price), date: r.deadline || '' })) };
  }
  return { kind: 'supplier', kind_ar: KIND_AR.supplier, party: party, rows: [] };
}

// ---------- المسارات ----------
async function route(ctx) {
  const { req, res, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (!p || p[0] !== 'orderflow') return false;
  const role = roleOf(u), roleFull = roleFullOf(u);
  if (method === 'GET' && p[1] === 'queues') { return send(res, 200, { queues: queues(u) }), true; }
  if (method === 'GET' && p[1] === 'stage' && p[2]) { const s = stageOf(p[2]); if (s.stage === 'missing') throw nf('الطلب غير موجود'); return send(res, 200, s), true; }
  if (method === 'GET' && p[1] === 'my-queue') { return send(res, 200, partyQueue(u)), true; }
  if (method === 'GET' && p[1] === 'pool') { if (Q.sales.roles.indexOf(role) < 0) throw forbid('قايمة موظفي المبيعات للمبيعات والإدارة'); return send(res, 200, { pool: salesPool() }), true; }
  if (method === 'POST' && p[1] === 'confirm' && p[2] && p[3]) {
    const b = (await readBody(req)) || {};
    return send(res, 200, confirmSide(p[2], String(p[3]), u)), true;
  }
  if (method === 'GET' && p[1] === 'dist-gate' && p[2]) {
    const g = distGate(p[2]);
    return send(res, 200, Object.assign({}, g, { message: g.ok ? 'جاهز للتوزيع' : distGateMsg(g) })), true;
  }
  if (method === 'POST' && p[1] === 'assign' && p[2]) {
    if (Q.sales.roles.indexOf(role) < 0 && Q.sales.roles.indexOf(roleFull) < 0) throw forbid('توزيع الطلبات على المبيعات للمبيعات والإدارة');
    const b = (await readBody(req)) || {};
    let to = String(b.to || '').trim();
    if (!to) { const em = empOf(u); to = em; }   // «خده لنفسي»: الموظف المرتبط بحساب المستخدم
    if (!to) throw bad('حسابك مش مربوط بموظف مبيعات — اختار الموظف من القايمة.');
    return send(res, 200, assign(p[2], { to: to, u: u })), true;
  }
  if (method === 'POST' && p[1] === 'docs-review' && p[2]) {
    const b = (await readBody(req)) || {};
    return send(res, 200, reviewDocs(p[2], { decision: b.decision, reason: b.reason, u: u })), true;
  }
  if (method === 'POST' && p[1] === 'price' && p[2]) {
    const b = (await readBody(req)) || {};
    return send(res, 200, priceOffer(p[2], { price: b.price, unit_price: b.unit_price, reason: b.reason, u: u })), true;
  }
  if (method === 'POST' && p[1] === 'truck-accept' && p[2]) { const b = (await readBody(req)) || {}; return send(res, 200, acceptTruck(p[2], { u: u, note: b.note })), true; }
  if (method === 'POST' && p[1] === 'truck-reject' && p[2]) { const b = (await readBody(req)) || {}; return send(res, 200, rejectTruck(p[2], { u: u, reason: b.reason })), true; }
  if (method === 'GET' && p[1] === 'events' && p[2]) {
    let rows = []; try { rows = D.db.prepare('SELECT * FROM offer_flow_events WHERE offer=? ORDER BY id').all(String(p[2])); } catch (e) { rows = []; }
    return send(res, 200, rows), true;
  }
  throw nf('مسار غير موجود');
}

module.exports = { DIST_RULE, distGate, distGateMsg, assertDistributable, confirmSide, docRows, docRowsFrom, attachRowsOf, checkPriceConsistency, partyQueue, partyKind, Q, OPEN, DOCS_PASSED, DOCS_WAIT, DOCS_MISSING, DOCS_REJECTED, ensure, stageOf, docsInfo, assign, autoAssign, salesPool, reviewDocs, pricingBlocker, assertPricing, priceOffer, acceptTruck, rejectTruck, queues, queueRows, visible, route, originOf };
