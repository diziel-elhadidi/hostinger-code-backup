'use strict';
const { clientIp } = require('./netip');
const { ST: STG } = require('./statuses');   // GATES-KEYED-ON-FREE-TEXT: حالات النقلة من مصدر واحد (STG مش ST — فيه ST محلي في الملف)
// بوابة الأطراف: حساب دخول خاص بكل طرف (عميل / مورد / مالك / بروكر) يرى بياناته هو فقط.
//   /api/portal/*            للطرف نفسه (role = portal). الطرف يُؤخذ من الجلسة دائماً وليس من الطلب.
//   /api/portal-accounts     للإدارة: إنشاء الحسابات وتعطيلها وتحديد صلاحياتها.
// ما يراه كل نوع:
//   العميل: رحلاته (بدون اسم المورد أو سعره).  المورد والمالك: رحلات شاحناتهم وتراخيصها (بدون اسم العميل أو سعره).
//   الأسعار وكشف الحساب تظهر فقط لو صلاحية accounts مفعّلة للحساب.
// الطرف يقدر يضيف من تطبيقه: العميل طلب نقل، والمورد شاحنة أو سائق. كل إضافة تبقى معلّقة حتى توافق الإدارة.
const crypto = require('node:crypto');
const PD = require('./poldeliv');   // UJ-ORDER-13: اختيارات تسليم البوليصة
const M = require('./meta'); const D = require('./db'); const K = require('./compute'); const TR = require('./track'); const AP = require('./approve');
const RD = require('./loudread');   // SILENT-READ-LOUD: فشل قراءة مايتحولش لقايمة فاضية ولا ٤٠٤ كدّاب
const FUEL = require('./fuel');   // وحدة الوقود (بترو اب): تسجيل التعبئة والشحن والحدود والتنبيهات
const OT = require('./orgteam');   // UJ-ORG-16..22: أدوار فريق الوكيل والمالك وصلاحياتهم وسجل تدقيقهم
try { require('./transportplans').ensure(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:transportplans' }); }
// خطة النقل — ٧ بنود (2657 · 2658 · 2659 · 2660 · 2661 · 2662 · 2664): جدول الخطة وإصداراتها
// guarded زي transportplans: الموديول بينزل مع وكيله، ومفيش require لموديول مش موجود يكسر البوابة
if (require('fs').existsSync(require('path').join(__dirname, 'contractplans.js'))) { try { require('./contractplans').ensure(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:contractplans' }); } }
// TRIP-STAGES-WITH-VALUES (٢٨ ديسمبر ٢٠٢٦ — قرار main): قيم المراحل والنولون التقديري وقيمة البضاعة.
//   instance واحد عند الإقلاع وensure مرة واحدة — create() بتعمل DDL جوّاها، فمش تنادي عليها في كل طلب.
const SV_STAGES = (() => {
  try {
    if (!require('fs').existsSync(require('path').join(__dirname, 'stagevalues.js'))) return null;
    return require('./stagevalues').create({ db: require('./db').db, now: require('./db').now, audit: require('./db').audit });
  } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:stagevalues' }); return null; }
})();
if (SV_STAGES) { try { SV_STAGES.ensure(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:stagevalues.ensure' }); } }

// UJ-NOTIF-TYPE (2026-12-22): كل إشعار من بوابة الأطراف بياخد نوعه من المركز،
//   ولو مستلمه فاضي بيتسجل notify_skipped_no_recipients بدل ما يضيع في سلة واحدة.
function _notifyTyped(to, n, type) {
  const NTm = require('./notify');
  const list = (Array.isArray(to) ? to : (to == null ? [] : [to])).filter((x) => x != null && x !== '' && x !== 0);
  if (!list.length) {
    try { D.audit('system', 'notify_skipped_no_recipients', 'notifications', String((n && (n.tag || n.url)) || ''), { type, tag: (n && n.tag) || null, url: (n && n.url) || null }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:37' });}
    return 0;
  }
  return NTm.safe(() => NTm.notify(list, Object.assign({}, n, { type })));
}

const ROLE = 'portal';

// UI-288 (٣١ ديسمبر ٢٠٢٦): كشف الحساب كان بيتنزّل HTML والعميل يبعته لجهة ومايتفتحش صح على الموبايل.
// الحل المختار (قرار main): صفحة طباعة جاهزة — المتصفح بيحوّلها PDF حقيقي (على الموبايل كمان)
// من غير أي مكتبة PDF. الراوت بيرجّع HTML نضيف بس: كشف + ترويسة + @media print + زرار طباعة.
function escHtml(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function statementPrintHtml(s, x) {
  const rows = (s.lines || []).map((l) => '<tr><td>' + escHtml(l.date || '') + '</td><td>' + escHtml(l.description || l.desc || '') + '</td><td>' + (l.invoice != null && +l.invoice ? escHtml(+l.invoice) : '') + '</td><td>' + (l.payment != null && +l.payment ? escHtml(+l.payment) : '') + '</td><td>' + (l.balance != null ? escHtml(+l.balance) : '') + '</td></tr>').join('');
  const t = s.totals || {};
  const party = (x && x.p && (x.p.name || x.p.code)) || s.party_name || '';
  return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
    + '<title>كشف حساب — ' + escHtml(party) + '</title><style>'
    + 'body{font-family:system-ui,"Segoe UI",Tahoma,sans-serif;margin:24px;color:#111}'
    + 'h1{font-size:20px;margin:0 0 4px}.meta{color:#555;font-size:13px;margin-bottom:16px}'
    + 'table{width:100%;border-collapse:collapse;font-size:13px}th,td{border-bottom:1px solid #ddd;padding:6px;text-align:right}'
    + 'th{background:#f4f4f4}.tot{margin-top:14px;font-size:14px}.tot b{display:inline-block;min-width:120px}'
    + '.noprint{margin-bottom:14px}'
    + '@media print{.noprint{display:none}body{margin:0}thead{display:table-header-group}}'
    + '</style></head><body>'
    + '<div class="noprint"><button onclick="window.print()">طباعة / حفظ PDF</button></div>'
    + '<h1>كشف حساب — ' + escHtml(party) + '</h1>'
    + '<div class="meta">العملة: ' + escHtml(s.currency || '') + ' · تاريخ الطباعة: ' + escHtml(new Date().toISOString().slice(0, 10)) + '</div>'
    + '<table><thead><tr><th>التاريخ</th><th>البيان</th><th>فاتورة</th><th>مدفوع</th><th>الرصيد</th></tr></thead><tbody>' + rows + '</tbody></table>'
    + '<div class="tot"><div><b>إجمالي الفواتير</b> ' + escHtml(t.invoiced != null ? t.invoiced : '') + '</div>'
    + '<div><b>إجمالي المدفوع</b> ' + escHtml(t.paid != null ? t.paid : '') + '</div>'
    + '<div><b>المستحق</b> ' + escHtml(t.balance != null ? t.balance : '') + '</div></div>'
    + '<script>window.addEventListener("load",function(){setTimeout(function(){try{window.print()}catch(e){}},150)});</script>'
    + '</body></html>';
}

// NO_PARTY (٢٢ ديسمبر ٢٠٢٦، أمر main): حساب بوابة بلا طرف مش «غير موجود».
//   التسجيل بيعمل حساب active=1 من غير party (الربط بيجي مع الموافقة)، فكل مسار طرف
//   كان بيرجع 404 «مش موجود» لحساب شغال. دلوقتي: 409 + كود NO_PARTY + رسالة تقول إنه مستني ربط.
function noParty() {
  const e = new Error('حسابك لسه مش مربوط بطرف (عميل أو مورد أو مالك)، والإدارة هي اللي بتربطه. مش عطل في حسابك ومش ناقص بيانات منك.');
  e.status = 409; e.code = 'NO_PARTY'; return e;
}

// PORTAL-ACCOUNT-NOT-LINKED-DEADEND (٢٩ ديسمبر ٢٠٢٦): طلبات ربط حساب طرف — حساب مسجّل من غير party بيطلب الربط من الشاشة،
//   والطلب بيتسجل هنا ويتنبّه التشغيل بدل ما العميل يقعد على شاشة فاضية.
try { D.db.prepare("CREATE TABLE IF NOT EXISTS party_link_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, username TEXT, party_code TEXT, phone TEXT, note TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL, ip TEXT)").run(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:link-request-ddl' }); }

// D24: موافقة العميل على التسوية — حقول مستقلة عن موافقة السيارة (client_ok)
try {
  const _c = D.db.prepare("SELECT name FROM pragma_table_info('operations')").all().map(r => r.name);
  for (const [c, ty] of [['settle_client_ok', 'TEXT'], ['settle_client_at', 'TEXT'], ['settle_client_by', 'TEXT'], ['settle_client_note', 'TEXT']]) if (!_c.includes(c)) D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' ' + ty);
  // CLIENT-RECEIVED (٢٨ ديسمبر ٢٠٢٦ — قرار محمد عبر main): إقرار استلام العميل ≠ POD.
  // تسجيل + إشعار بس: **مفيش تغيير حالة نقلة ومفيش أثر مالي** (القفل والفلوس على POD والتشغيل).
  for (const [c, ty] of [['client_received_at', 'TEXT'], ['client_received_by', 'TEXT'], ['client_received_note', 'TEXT']]) if (!_c.includes(c)) D.db.exec('ALTER TABLE operations ADD COLUMN ' + c + ' ' + ty);
} catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:17' }); }
const STAGES = ['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم'];
// 2026-12-14 (قرار محمد): المراحل ١٥ في السجل — العميل بيشوف ١٠ منها بس، والحالة الخمسة زي ما هي (الفلوس ماشية عليها)
const SG = require('./stages');
const CLIENT_STAGE_NOS = SG.CLIENT_STAGES.slice();

// 2026-12-17 (قرار محمد): زيادة موازية — كود ثابت + عربي + إنجليزي جانب النص العربي القديم.
// الأنواع الأربعة المعلّقة (فرداني · رأس · ديل · نقل ربع) بتتبعت بكود null وإنجليزي null لحد ما محمد يحددها.
const TT_I18N = {
  'تريلا ستارة': ['TT_CURTAIN', 'Curtain-side trailer'],
  'تريلا جوانب (صندوق)': ['TT_BOX', 'Box-body trailer'],
  'تريلا فرش (سطحة)': ['TT_FLATBED', 'Flatbed trailer'],
  'تريلا قلاب': ['TT_TIPPER', 'Tipper trailer'],
  'تريلا مبردة': ['TT_REEFER', 'Refrigerated trailer'],
  'تريلا حاويات': ['TT_CONTAINER', 'Container trailer'],
  'تريلا لوبد (معدات ثقيلة)': ['TT_LOWBED', 'Low-bed trailer (heavy equipment)'],
  'تريلا صهريج': ['TT_TANKER', 'Tanker trailer'],
  'تريلا سيارات (ناقلة)': ['TT_CARCARRIER', 'Car carrier'],
  'جامبو': ['TT_JUMBO', 'Jumbo truck'],
  'ونش / رافعة': ['TT_CRANE', 'Crane / recovery truck'],
  'أخرى': ['TT_OTHER', 'Other'],
  'رأس': ['TT_TRACTOR', 'Tractor unit'],
  'فرداني': ['TT_SINGLE', 'Single-unit truck'],
};
// TRUCK-TYPES-ONE-ROW-PER-TYPE (١ يناير ٢٠٢٧): القايمة كانت بترجع نفس النوع مرتين — مرة بكود ومرة
//   بكود null (أسماء قصيرة دخلت الإعدادات) — فالشاشة تعرض ١٤ عنصر مكان ٦، و«تريلا»/«جرار» بأكواد خام.
//   الحكم: صف واحد لكل نوع، وكل صف له كود. الصفوف بلا كود **تتشال من القايمة المعروضة** وتفضل
//   مقروءة للنقلات القديمة (TT_I18N وtypecode زي ما هما، مش بنغيّر أي قيمة متخزنة).
const truckTypesI18n = (list) => {
  const out = []; const seenAr = new Set(), seenCode = new Set(), seenEn = new Set();
  for (const x of (Array.isArray(list) ? list : [])) {
    const ar = typeof x === 'string' ? x : String((x && (x.name || x.label)) || '');
    let m = TT_I18N[ar] || null;
    if (!m || !m[1]) { try { const _c = require('./typecode').codeOf(ar); const _e = _c ? require('./typecode').LABELS_EN[_c] : null; if (_c && _e) m = [m ? m[0] : _c, _e]; } catch (e) { } }
    if (!m || !m[0]) continue;                       // بلا كود ⇒ مش في القايمة المعروضة
    const kAr = String(ar).trim(), kCode = String(m[0]);
    const kEn = String(m[1] || '').trim().toLowerCase();
    if (!kAr || seenAr.has(kAr) || seenCode.has(kCode) || (kEn && seenEn.has(kEn))) continue;   // نوع واحد مرة واحدة (بالاسم أو الكود أو المعنى الإنجليزي)
    seenAr.add(kAr); seenCode.add(kCode); if (kEn) seenEn.add(kEn);
    out.push({ code: m[0], ar, en: m[1] || null, name_ar: ar, name_en: m[1] || null });
  }
  return out;
};
const STATUS_CODES = { 'جاري التنفيذ': 'IN_PROGRESS', 'تم التحميل': 'LOADED', 'في الطريق': 'IN_TRANSIT', 'تم التسليم': 'DELIVERED', 'مقفلة مالياً': 'SETTLED', 'ملغاة': 'CANCELLED', 'جديد': 'NEW', 'مقبول': 'ACCEPTED' };
const statusCode = (st) => STATUS_CODES[String(st || '')] || null;

const CLIENT_STAGE_LIST = CLIENT_STAGE_NOS.map((n) => SG.NAMES[n]);
const clientIdx = (no) => { let i = -1; for (let k = 0; k < CLIENT_STAGE_NOS.length; k++) if (CLIENT_STAGE_NOS[k] <= no) i = k; return i; };
const stageNoOf = (o) => SG.stageNoOf(o);   // آخر حدث مرحلة، وإلا مشتقة من الحالة (٢١٢ نقلة مالهاش أحداث)
const ACTIVE = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const OA = require('./opsaccept');   // موافقة المالك وقبول السواق قبل بداية الرحلة (قرار محمد 2026-12-07)
let _dcReady = false;
function ensureDriverContacts() {   // سجل تواصل العميل مع السائق
  if (_dcReady) return;
  D.db.prepare(`CREATE TABLE IF NOT EXISTS driver_contacts (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, operation TEXT NOT NULL, driver TEXT, driver_code TEXT, party TEXT, user_id INTEGER, username TEXT, channel TEXT NOT NULL, ip TEXT, ua TEXT)`).run();
  D.db.prepare('CREATE INDEX IF NOT EXISTS ix_driver_contacts_op ON driver_contacts(operation)').run();
  _dcReady = true;
}
// الجدول يُنشأ عند التحميل وليس عند أول كتابة (setImmediate = بعد اكتمال تحميل الموديول)
try { setImmediate(() => { try { ensureDriverContacts(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:109' });} }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:109' });}
// UJ-PORTAL-FIELDS-01 (قرار محمد 2026-12-22): قايمة سماح العميل — allow-list مش deny-list.
//   أي حقل جديد يتضاف لصلاحيات «sales» بكرة مايدخلش البوابة بالتعريف: لازم يتكتب هنا بالاسم.
//   ممنوع فيها: أي سعر · مسافة · نسبة · أيام سماح · تفويض حمولة · أي قرار داخلي.
const PORTAL_FIELDS_CREATE = new Set([
  'weigh_tol',
  'pickup_from',
  'pickup_to',
  'client_ref',
  'deliver_by',
  'notify_name',
  'notify_phone',
  'pay_method',
  'parcels',
  'return_leg',
  'receiver_name',
  'receiver_phone',
  'receiver_note',
  'weight_kg',
  'pieces',
  'pallets',
  'cargo_type_other',
  'cargo_codes',
  'price_basis',
  'unit',
  'special_terms',
  'excl_items',
  'cargo_l',
  'cargo_w',
  'cargo_h',
  'cargo_overhang',
  'from_place',
  'to_place',
  'cargo',
  'trip_type',
  'truck_type',
  'tons',
  'trucks_needed',
  'has_custody',
  'need_waybill',
  'terms_ack',      // TERMS-ACK-MISSING: قبول شروط الدفع — مدخل بوابة، بيتشال قبل الكتابة
  'price_accepted', // PRICE-NOT-MANDATORY-61: قبول السعر — مدخل بوابة، بيتشال قبل الكتابة

  'notes',
  'pickup_mode',
  'pickup_at',
  'max_load',
  'calc',
  'country',
  'customs_port',
  'customs_bearer',
  'from_lat',
  'from_lng',
  'to_lat',
  'to_lng',
  'from_desc',
  'to_desc',
  'distance_kind',
  'truck_desc',
  'temp_req',
  'trailer_len',
  'ins_type',
  'cargo_value',
  'pay_notes',
  'pay_due_date',
  'credit_kind',
  'cargo_safety',
  'trip_days',
  'det_on',
  'det_bearer',
  'permit_req',
  'permit_type',
  'permit_no',
  'permit_exp',
  'safety_tools',
  'pricing_state',
  'counter_price',
  'price_hint',
  'expense_bearer',
  'qty_plan',
  'unload_papers',
  'unload_papers_addr',
  'stops',
  'container_no',
  'container_type',
  'container_weight',
  'hazardous'
]);
const PORTAL_FIELDS_EDIT = new Set([
  'weigh_tol',
  'deliver_by',
  'weight_kg',
  'pieces',
  'pallets',
  'price_basis',
  'unit',
  'special_terms',
  'excl_items',
  'cargo_l',
  'cargo_w',
  'cargo_h',
  'cargo_overhang',
  'from_place',
  'to_place',
  'cargo',
  'cargo_codes',
  'cargo_type',
  'cargo_type_other',
  'receiver_name',
  'receiver_phone',
  'receiver_note',
  'parcels',
  'return_leg',
  'trip_type',
  'truck_type',
  'pay_method',
  'tons',
  'trucks_needed',
  'has_custody',
  'need_waybill',
  'terms_ack',      // TERMS-ACK-MISSING: قبول شروط الدفع — مدخل بوابة، بيتشال قبل الكتابة
  'price_accepted', // PRICE-NOT-MANDATORY-61: قبول السعر — مدخل بوابة، بيتشال قبل الكتابة
  'notes',
  'pickup_mode',
  'pickup_at',
  'max_load',
  'calc',
  'country',
  'customs_port',
  'customs_bearer',
  'from_lat',
  'from_lng',
  'to_lat',
  'to_lng',
  'from_desc',
  'to_desc',
  'distance_kind',
  'truck_desc',
  'temp_req',
  'trailer_len',
  'ins_type',
  'cargo_value',
  'pay_notes',
  'pay_due_date',
  'credit_kind',
  'cargo_safety',
  'trip_days',
  'det_on',
  'det_bearer',
  'permit_req',
  'permit_type',
  'permit_no',
  'permit_exp',
  'safety_tools',
  'expense_bearer',
  'qty_plan',
  'unload_papers',
  'unload_papers_addr',
  'price_reason'
]);
// ٢٥ ديسمبر ١١:١٢م: pay_terms في PORTAL_ALLOW بس (مش في CREATE/EDIT) — عشان يوصل لقرار الطبقة قبل الحفظ،
// ومايتكتبش على الصف من المدخل مباشرة (مش في قوايم الـpick).
// DETENTION-NO-STORED-EXPLICITLY: det_declared مسموح من البوابة بس **مش** في قوايم pick —
// prepare بيرمي أي حقل مش في meta، فالكتابة بتتم مباشرة على الصف (portal.js:3123).
const PORTAL_ALLOW = new Set([...PORTAL_FIELDS_CREATE, ...PORTAL_FIELDS_EDIT, 'det_declared', 'code', 'draft', 'photos', 'note', 'expenses', 'pickup_date', 'pickup_time', 'advance_pct_x', 'load_confirm', 'cargo_type', 'project', 'open_contract', 'container_no', 'container_type', 'container_weight', 'stops', 'hazardous', 'ins_declaration', 'from_place_id', 'to_place_id']);   // PLACES-BOOK-CODE: كود مكان التحميل/التسليم اللي جاي من الدفتر أو البحث
// DEF-039 (٣١ ديسمبر ٢٠٢٦): إقرار التأمين (FM-12) كان بيترفض ٤٠٠ «حقل غير معروف» عند بوابة حقول الطلب،
// ثم — لو عدّى — الفلتر تحت بيمسحه قبل ما يوصل لـpersistOnOffer في السطر ٢٨٩٨. يعني إفصاح التأمين
// ماكانش ممكن يتسجل من البوابة أبدًا. الحقل مسموح للعميل ومحتواه بيتحقق في reqsteps.validateInsurance.
const PAY_KIND = 'إيصال تحويل من العميل';
const PERM_LABELS = { owner: 'شخص مفوَّض: يضيف موظفي مؤسسته ويحدد صلاحياتهم', accounts: 'رؤية الحسابات والأسعار', driver_phone: 'رؤية تليفون السائق أثناء الرحلة', map: 'رؤية موقع الشاحنة على الخريطة أثناء الرحلة', request: 'طلب نقل جديد', approve_truck: 'الموافقة على السيارة المرشّحة أو رفضها', fleet: 'إضافة شاحنات وسائقين', quote: 'الرد على طلبات عروض الأسعار', offers: 'اختيار عرض السعر على الطلب (قبول أو رفض)', trusted: 'عميل موثوق: يقدر يطلب آجل أو قسط', fuel_wallet: 'محفظة الوقود: تسجيل الشحن ورؤية رصيد المحفظة', approve_shipment: 'يوافق على الشحنة (بدء الرحلة)', accountant: 'محاسب: يسجل قيود ومصروفات ودفعات صيانة ويشوف الحسابات', finance_read: 'مراجع: يقرا كل الماليات من غير أي كتابة' };   // 2026-12-07 (74474946)   // UJ-ORG-16/18/19/20 (٢٠ ديسمبر ٢٠٢٦): مفاتيح فريق الوكيل والمالك
// أي صلاحية تخص أي نوع طرف (العميل يطلب ويوافق على السيارة، المورد يضيف شاحنات وسائقين)
const PERM_KINDS = { trusted: ['client'], quote: ['supplier'], offers: ['client'], request: ['client', 'supplier', 'owner'], approve_truck: ['client'], driver_phone: ['client'], fleet: ['supplier', 'owner'], map: ['client', 'supplier', 'owner'], fuel_wallet: ['supplier', 'owner'], accounts: ['client', 'supplier', 'owner', 'broker'], approve_shipment: ['supplier', 'owner'], accountant: ['supplier', 'owner'], finance_read: ['supplier', 'owner'] };   // UJ-ORG-16: «يطلب شحنة» مش مقصورة على نوع حساب العميل   // 2026-12-15 (قرار محمد): المالك بيشوف فلوسه — الكشف بيتقرا لطرفه هو بس
const permKeysFor = (kind) => Object.keys(PERM_LABELS).filter(k => !PERM_KINDS[k] || PERM_KINDS[k].includes(kind));
const rawPerms = (u) => { let p = {}; try { p = JSON.parse(u.perms || '{}') || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:275' });} return p; };
// الحسابات التي أنشأتها الشركة أو التسجيل الذاتي هي حساب (المفوَّض) ولها كل صلاحيات التشغيل. وموظف المؤسسة (member) صلاحياته التي حددها المفوَّض فقط.
// D46-supplier-accounts: نوع طرف الحساب (بكاش بسيط) — المورد بيشوف كشفه افتراضيًا
const _pkCache = new Map();
const partyKindOf = (code) => { const k = String(code || ''); if (!k) return null; if (_pkCache.has(k)) return _pkCache.get(k);
  let v = null; try { const r = D.getRow('parties', k); v = r ? kindOf(r) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:280' }); v = null; }
  if (_pkCache.size > 500) _pkCache.clear(); _pkCache.set(k, v); return v; };
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): «صاحب الحساب» = غير عضو. عضو الفريق مايورثش owner من صف users.perms قديم،
// ومش بيتعامل كمالك في حذف الحساب ولا في جلسات الحساب — مفاتيحه دوره + تفويضه.
const isAccountHolder = (x) => !!(x && x.perms && x.perms.owner === true && x.perms.member !== true);
const permsOf = (u, role) => { const p = rawPerms(u); let r = role || null; if (!r) { try { r = require('./partyroles').roleOfUser(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:285' }); r = null; } } return require('./partyroles').permsFor(r, p); };   // ٢٢ ديسمبر ٢٠٢٦: مفيش «client» بالافتراضي — دور مش معروف = صفر صلاحية   // WP-01: الصلاحيات بقت على الدور مش نوع الطرف
// WP-06 (2026-12-20): نطاق المشاريع لموظف المؤسسة في البوابة.
// صاحب الحساب والمفوَّض بيشوفوا كل مشاريع طرفهم. الموظف (member) اللي المفوَّض أسنده لمشاريع
// في project_members بيتقفل على المشاريع دي بس. مفيش صفوف = زي الأول (كل مشاريع الطرف).
const projectScopeOf = (u) => {
  const p = rawPerms(u);
  if (p.member !== true) return null;
  try {
    const rows = D.db.prepare('SELECT project FROM project_members WHERE username=? AND COALESCE(active,?)<>?').all(String(u.username || ''), STG.YES, 'لا');
    if (!rows.length) return null;
    const s = new Set(rows.map((r) => String(r.project || '')).filter(Boolean));
    return s.size ? s : null;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:297' }); return null; }
};
const projOfOp = (c, o) => { try { return require('./projagg').projectOfOp(c, o); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:299' }); return null; } };
const inProj = (scope, code) => !scope || (!!code && scope.has(String(code)));
// WP-06 (2026-12-20، أمر main): صلاحيات الموظف على المشروع بقت **مفروضة في السيرفر** مش معروضة بس.
// صف في project_members بـperms فاضية = كل اللي دوره يسمح بيه. مش عضو = مفيش تقييد.
const memberPermsOf = (u, code) => {
  try {
    const row = D.db.prepare('SELECT perms FROM project_members WHERE username=? AND project=? AND COALESCE(active,?)<>?').get(String(u.username || ''), String(code || ''), STG.YES, 'لا');
    if (!row) return null;
    const list = String(row.perms || '').split(',').map((x) => x.trim()).filter(Boolean);
    return list.length ? new Set(list) : null;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:309' }); return null; }
};
const hasMemberPerm = (u, code, key) => { const s = memberPermsOf(u, code); return !s || s.has(key); };
const scopeOps = (c, u, ops) => { const sc = projectScopeOf(u); return sc ? ops.filter((o) => inProj(sc, projOfOp(c, o))) : ops; };
const MAX_TEAM = 15;
// UJ-AGENT-12 · UJ-OWNER-14 (٢٠ ديسمبر ٢٠٢٦): طلب الشحنة من حساب الوكيل والمالك بنفس دورة العميل،
// وبصلاحية «يطلب شحنة» (UJ-ORG-16) اللي المفوَّض بيمنحها لعضو فريقه — مش من نوع الحساب.
const REQ_ACCT = (x) => !!x && (x.kind === 'client' || x.role === 'agent' || x.role === 'owner' || (() => { try { const pr = require('./partyroles').partyRoleOf(x.p); return pr === 'agent' || pr === 'owner'; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:316' }); return false; } })());
// 2026-12-06 (قرار محمد — تليجرام 67072280): قرار العميل على البوليصة (موافقة/اعتراض) في جدول حقيقي + أثر في audit
try { D.db.prepare("CREATE TABLE IF NOT EXISTS bol_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT NOT NULL, version INTEGER NOT NULL, decision TEXT NOT NULL, reason TEXT, user_id INTEGER, username TEXT, party TEXT, at TEXT NOT NULL, UNIQUE(bol_no, version))").run(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:85' }); }
// 2026-12-07 (قرار محمد): دفتر «أماكني» للعميل + أنواع البضاعة التي كتبها بنفسه («أخرى»)
// 2026-12-24 (بند المستندات ١٩ ديسمبر — docs-1219): إقرار حد ائتماني موقّع قبل أي بيع آجل.
// 2026-12-24: الجدول موجود على التيست بشكل قديم (party_code/limit_egp) — بنحوّله بدل ما نكسر الكتابة عليه
try {
  const _caC = D.db.prepare('PRAGMA table_info(credit_acks)').all();
  if (_caC.length && _caC.some((c) => c.name === 'party_code') && !_caC.some((c) => c.name === 'party')) {
    D.db.exec('ALTER TABLE credit_acks RENAME TO credit_acks_legacy_' + Date.now());
  }
} catch (e) { require('./procsafe').note('credit_acks_shape_check', e); }
try { D.db.prepare("CREATE TABLE IF NOT EXISTS credit_acks (id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, limit_amount REAL, credit_days INTEGER, version TEXT, at TEXT, by TEXT, ip TEXT)").run(); } catch (e) { require('./procsafe').note('portal_ddl_swallow_guard', e); }
function creditAckValid(party) {
  try {
    const p = party || {};
    const limit = Number(p.credit_limit) || 0, days = Number(p.credit_days) || 0;
    if (!(limit > 0) || !(days >= 1)) return { ok: false, why: 'مفيش حد ائتماني محدد على حسابك' };
    const a = D.db.prepare('SELECT * FROM credit_acks WHERE party=? ORDER BY id DESC LIMIT 1').get(String(p.code || ''));
    if (!a) return { ok: false, why: 'مفيش إقرار موقّع' };
    if (Number(a.limit_amount) !== limit || Number(a.credit_days) !== days) return { ok: false, why: 'الإقرار الموقّع على حد قديم' };
    return { ok: true, ack: a };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:338' }); return { ok: false, why: 'تعذر قراءة الإقرار' }; }
}
try { D.db.prepare("CREATE TABLE IF NOT EXISTS client_places (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, label TEXT, name TEXT, addr TEXT, lat REAL, lng REAL, uses INTEGER DEFAULT 1, created_at TEXT NOT NULL, last_used TEXT NOT NULL)").run(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:87' }); }
try { D.db.prepare("CREATE TABLE IF NOT EXISTS client_cargo_types (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(party_code, name))").run(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:88' }); }
try { if (!D.db.prepare('PRAGMA table_info(offers)').all().some((c) => c.name === 'trip_type')) D.db.exec('ALTER TABLE offers ADD COLUMN trip_type TEXT'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:89' }); }
// PLACES-BOOK-CODE (٢ يناير ٢٠٢٧): كود مكان التحميل/التسليم على الطلب — العميل بيختار من الدفتر/البحث فيبقى الكود
//   محفوظ على الطلب نفسه، وشاشة التشغيل بتاخده بالكود مش بمطابقة الاسم. الأعمدة مش في meta فبتتكتب مباشرة.
try { for (const _c of ['from_place_id TEXT', 'to_place_id TEXT']) { const _n = _c.split(' ')[0]; if (!D.db.prepare('PRAGMA table_info(offers)').all().some((x) => x.name === _n)) D.db.exec('ALTER TABLE offers ADD COLUMN ' + _c); } } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:places-cols' }); }   // 2026-12-15: نوع النقلة منفصل عن نوع العربية
// بند 168 (الموانع — متطلب مستشار ٤): تخزين تأكيد العميل الكتابي للسعر النهائي + وقت التأكيد + هوية من أكّد،
// منفصل عن pricing_state (حالة بلا وقت/هوية). بتتسجل أوتوماتيك وقت ما العميل يختار pricing_state='accepted'
// من بوابته (نفس حركته الحالية، مفيش شاشة جديدة) — سطر PUT الطلب تحت في نفس الملف.
try { for (const c of ['price_confirmed_at TEXT', 'price_confirmed_by TEXT']) { const name = c.split(' ')[0]; if (!D.db.prepare('PRAGMA table_info(offers)').all().some((x) => x.name === name)) D.db.exec('ALTER TABLE offers ADD COLUMN ' + c); } } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:93' }); }
// بند 408 (الموانع — شرط ثابت): مفيش طلب يتسعّر من غير ما العميل يأكّد بيانات الطلب نفسها (مكان/نوع بضاعة/وزن/عربية..)
// قبل ما الستاف يبدأ يسعّر. data_confirmed_at/by منفصلين عن price_confirmed_* (دول على السعر النهائي، بند 168).
try { for (const c of ['data_confirmed_at TEXT', 'data_confirmed_by TEXT']) { const name = c.split(' ')[0]; if (!D.db.prepare('PRAGMA table_info(offers)').all().some((x) => x.name === name)) D.db.exec('ALTER TABLE offers ADD COLUMN ' + c); } } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:96' }); }
try { D.db.prepare("CREATE TABLE IF NOT EXISTS client_contracts (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, kind TEXT NOT NULL, trucks_count INTEGER, truck_type TEXT, duration TEXT, from_place TEXT, to_place TEXT, cargo TEXT, quantities TEXT, company TEXT, notes TEXT, status TEXT NOT NULL, price REAL, price_cur TEXT, price_note TEXT, price_by TEXT, price_at TEXT, created_at TEXT NOT NULL)").run(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:97' }); }
try { D.db.prepare("CREATE TABLE IF NOT EXISTS bol_decisions (id INTEGER PRIMARY KEY AUTOINCREMENT, bol_no TEXT NOT NULL, version INTEGER NOT NULL, decision TEXT NOT NULL, reason TEXT, user_id INTEGER, username TEXT, party TEXT, at TEXT NOT NULL, UNIQUE(bol_no, version))").run(); } catch (e) { console.error('portal migrate:', (e && e.message) || e); }
// 2026-12-07 (قرار محمد): دفتر «أماكني» للعميل + أنواع البضاعة اللي كتبها بنفسه («أخرى»)
try { D.db.prepare("CREATE TABLE IF NOT EXISTS client_places (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, label TEXT, name TEXT, addr TEXT, lat REAL, lng REAL, uses INTEGER DEFAULT 1, created_at TEXT NOT NULL, last_used TEXT NOT NULL)").run(); } catch (e) { console.error('portal migrate:', (e && e.message) || e); }
try { D.db.prepare("CREATE TABLE IF NOT EXISTS client_cargo_types (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, name TEXT NOT NULL, created_at TEXT NOT NULL, UNIQUE(party_code, name))").run(); } catch (e) { console.error('portal migrate:', (e && e.message) || e); }
try { if (!D.db.prepare('PRAGMA table_info(offers)').all().some((c) => c.name === 'trip_type')) D.db.exec('ALTER TABLE offers ADD COLUMN trip_type TEXT'); } catch (e) { console.error('portal migrate:', (e && e.message) || e); }   // 2026-12-15: نوع النقلة منفصل عن نوع العربية
try { for (const c of ['agent_code TEXT', 'agent_pct REAL']) { if (!D.db.prepare('PRAGMA table_info(offers)').all().some((x) => x.name === c.split(' ')[0])) D.db.exec('ALTER TABLE offers ADD COLUMN ' + c); } } catch (e) { console.error('portal migrate:', (e && e.message) || e); }   // WP-01: شروط الوكيل على طلبه (كود الوكيل + نسبته وقت الطلب)
try { D.db.prepare("CREATE TABLE IF NOT EXISTS client_contracts (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, kind TEXT NOT NULL, trucks_count INTEGER, truck_type TEXT, duration TEXT, from_place TEXT, to_place TEXT, cargo TEXT, quantities TEXT, company TEXT, notes TEXT, status TEXT NOT NULL, price REAL, price_cur TEXT, price_note TEXT, price_by TEXT, price_at TEXT, created_at TEXT NOT NULL)").run(); } catch (e) { console.error('portal migrate:', (e && e.message) || e); }
const contractsOf = (code) => { try { return D.db.prepare('SELECT * FROM client_contracts WHERE party_code=? ORDER BY id DESC LIMIT 60').all(String(code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:358' }); return []; } };
// 2026-12-07 (قرار محمد 71584180): وسائل التواصل الخاصة بالعميل + توثيق الحساب
try { D.db.exec('ALTER TABLE parties ADD COLUMN social TEXT'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:100' }); }
const socialOf = (p) => { try { const j = JSON.parse((p && p.social) || '{}') || {}; return { facebook: j.facebook || '', instagram: j.instagram || '', linkedin: j.linkedin || '', whatsapp: j.whatsapp || '' }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:361' }); return { facebook: '', instagram: '', linkedin: '', whatsapp: '' }; } };
try { D.db.exec('ALTER TABLE client_places ADD COLUMN pinned INTEGER DEFAULT 0'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:102' }); }   // 2026-12-07: تثبيت الأماكن
// placesbook8-alter: العناوين بقت جوه client_places (دفتر واحد)
try { D.db.exec('ALTER TABLE client_places ADD COLUMN city TEXT'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:104' }); }
try { D.db.exec('ALTER TABLE client_places ADD COLUMN notes TEXT'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:105' }); }
try { D.db.exec('ALTER TABLE client_places ADD COLUMN is_default INTEGER DEFAULT 0'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:106' }); }
// PLACES-BOOK-CODE (٢ يناير ٢٠٢٧): المكان في النظام بيتخزن **كود** (PL-002) مش نص حر. الدفتر بقى بيحفظ الكود
//   اللي جاي من البحث في أماكن ديزل، مش اللي المستخدم كتبه. العمود فاضي للصفوف القديمة (اللي اتحفظت بالاسم بس)
//   وبيتملى أول ما المكان يتختار من قايمة الأماكن — مفيش كود مخترع ولا نص بيتحول لكود.
try { D.db.exec('ALTER TABLE client_places ADD COLUMN place_code TEXT'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:places-code' }); }
try { D.db.exec('ALTER TABLE client_places ADD COLUMN name_en TEXT'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:places-name-en' }); }
try {   // placesbook8-move: نقل عناوين client_addresses لدفتر الأماكن مرة واحدة بس
  const _mk8 = D.db.prepare("SELECT v FROM settings WHERE k='places_book_merged'").get();
  if (!_mk8) {
    let moved = 0;
    try {
      const _ar8 = D.db.prepare('SELECT * FROM client_addresses').all();
      const _ins8 = D.db.prepare('INSERT INTO client_places (party_code,label,name,addr,city,notes,lat,lng,uses,created_at,last_used,pinned,is_default) VALUES (?,?,?,?,?,?,NULL,NULL,0,?,?,0,?)');
      for (const r of _ar8) {
        const nm = String(r.label || '').trim() || String(r.line || '').trim().slice(0, 40);
        _ins8.run(String(r.party_code), String(r.label || '').trim(), nm, String(r.line || '').trim(), String(r.city || '').trim(), String(r.notes || '').trim(), r.created_at || D.now(), r.created_at || D.now(), r.is_default ? 1 : 0);
        moved++;
      }
    } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:111' }); }
    D.db.prepare("INSERT INTO settings(k,v) VALUES('places_book_merged',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify({ at: D.now(), moved })); try { D.bump && D.bump(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:380' }); }   // 2026-12-21: كاش الإعدادات لازم يتلغى بعد أي كتابة خام
  }
} catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:107' }); }
// 2026-12-15 (قرار محمد): لا كود مكان على الشاشة — الاسم من جدول places، وإن كانت القيمة اسمًا أصلًا فترجع كما هي
const placeNameOf = (v) => { const x = String(v || '').trim(); if (!x) return ''; try { const r = D.db.prepare('SELECT name FROM places WHERE code=?').get(x); return (r && r.name) ? String(r.name) : x; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:384' }); return x; } };
// 2026-12-17 (طلب محمد): كل مكان بيتبعت معاه نسخته الإنجليزية جنب العربي — والإنجليزي إنجليزي فعلي، ولو النص حر من العميل يبقى فاضي
const placeNameEnOf = (v) => { const x = String(v || '').trim(); if (!x) return ''; try { const r = D.db.prepare('SELECT name_en FROM places WHERE code=?').get(x); return (r && r.name_en) ? String(r.name_en).trim() : ''; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:386' }); return ''; } };
// PLACES-BOOK-CODE: كود المكان المقبول هو كود موجود وفعّال في جدول places — مش أي نص شبه الكود.
const placeByCode = (v) => { const c = String(v == null ? '' : v).trim(); if (!c || c.length > 24 || !/^[A-Za-z0-9_-]+$/.test(c)) return null;
  try { return D.db.prepare('SELECT code,name,name_en,addr_desc,region,lat,lng FROM places WHERE code=? AND COALESCE(active,1)=1').get(c) || null; }
  catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:placeByCode' }); return null; } };
// نفس القاعدة على مسار الطلب: كود مش مسجّل = رفض بالاسم، مش تخزين كود غلط
const placeCodeOf = (v, label, bad) => { const c = String(v == null ? '' : v).trim(); if (!c) return null; const row = placeByCode(c);
  if (!row) throw require('./msgs').err('PLACE_CODE_UNKNOWN', { field: label || 'المكان', code: c }, bad);
  return String(row.code); };
const placeI18n = (v) => ({ ar: placeNameOf(v), en: placeNameEnOf(v) });
const KIND_EN = { 'رخصة عربية': 'Vehicle licence', 'التأمين': 'Insurance', 'رخصة قيادة': 'Driving licence', 'بطاقة / سجل تجاري': 'ID / commercial register', 'صورة': 'Photo', 'شهادة تحليل مخدرات': 'Drug test certificate', 'فيش جنائي': 'Criminal record', 'تصريح دخول': 'Entry permit', 'تأشيرة': 'Visa', 'بوليصة شحن': 'Waybill', 'مرفقات الطلب': 'Request attachments' };
const kindI18n = (k) => ({ ar: String(k || ''), en: KIND_EN[String(k || '').trim()] || '' });
const DIRECTION_EN = { 'المستحق عليك للشركة': 'Due from you to the company', 'المستحق لك على الشركة': 'Due to you from the company' };
// قرار محمد ٢٥ ديسمبر: لافتة عربية → كود التخزين (نفس أكواد offers.pay_terms على برود)
const PAY_TERMS_CODE = {
  'فوري': 'immediate', 'immediate': 'immediate',
  'مقدم': 'advance', 'advance': 'advance',
  'بعد التفريغ': 'on_delivery', 'عند التسليم': 'on_delivery', 'دفع عند التسليم': 'on_delivery', 'on_delivery': 'on_delivery',
  'آجل': 'credit', 'credit': 'credit',
  'آجل بعدد أيام': 'credit30', 'credit30': 'credit30',
  // WIZ-PAY-REQUESTED (٢٩ ديسمبر ٢٠٢٦): الجدول المسجل للعميل الفرد — اختيار العميل يتسجل كطلب، والائتمان بيحكم.
  'عربون ١٠٪ · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ': 'installments', 'installments': 'installments'
};
const PAY_TERMS_EN = { 'فوري': 'Immediate', 'مقدم': 'Advance', 'بعد التفريغ': 'On delivery', 'آجل بعدد أيام': 'Credit with days', 'آجل': 'Credit', 'قسط': 'Instalments', 'عربون ١٠٪ · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ': 'Deposit 10% · 50% after loading · 40% before unloading' };
const pairI18n = (map, v) => ({ ar: String(v || ''), en: map[String(v || '').trim()] || '' });


const clientBook = (code) => { try { return D.db.prepare('SELECT id,label,name,name_en,place_code,addr,city,notes,lat,lng,COALESCE(uses,0) AS uses,COALESCE(pinned,0) AS pinned,COALESCE(is_default,0) AS is_default FROM client_places WHERE party_code=? ORDER BY COALESCE(is_default,0) DESC, COALESCE(pinned,0) DESC, COALESCE(last_used,\'\') DESC, id DESC LIMIT 100').all(String(code)).map(r => ({ id: r.id, label: r.label || '', name: r.name || '', name_en: r.name_en || '', place_code: r.place_code || '', addr: r.addr || '', city: r.city || '', notes: r.notes || '', lat: r.lat, lng: r.lng, uses: r.uses, pinned: r.pinned, is_default: r.is_default, has_point: (r.lat != null && r.lng != null) })); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:405' }); return []; } };
const bookRow = (code, id) => { try { return D.db.prepare('SELECT * FROM client_places WHERE id=? AND party_code=?').get(+id, String(code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:406' }); return null; } };
// 2026-12-09 (طلب محمد): عناوين محفوظة + طرق دفع محفوظة + توثيق صفحات التواصل في صفحة حساب العميل
try { D.db.prepare("CREATE TABLE IF NOT EXISTS client_addresses (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, label TEXT, line TEXT NOT NULL, city TEXT, notes TEXT, is_default INTEGER DEFAULT 0, created_at TEXT NOT NULL)").run(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:138' }); }
try { D.db.prepare("CREATE TABLE IF NOT EXISTS client_pay_methods (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, kind TEXT NOT NULL, label TEXT, details TEXT, is_default INTEGER DEFAULT 0, created_at TEXT NOT NULL)").run(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:139' }); }
try { D.db.prepare("CREATE TABLE IF NOT EXISTS client_social_checks (party_code TEXT NOT NULL, network TEXT NOT NULL, url TEXT NOT NULL, status TEXT NOT NULL, note TEXT, checked_at TEXT NOT NULL, PRIMARY KEY(party_code, network))").run(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:140' }); }
const clientAddrs = (code) => { try { return D.db.prepare("SELECT id,label,COALESCE(addr,'') AS line,city,notes,COALESCE(is_default,0) AS is_default FROM client_places WHERE party_code=? AND COALESCE(addr,'')<>'' ORDER BY COALESCE(is_default,0) DESC, id DESC LIMIT 50").all(String(code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:411' }); return []; } };   // placesbook8: من الدفتر الواحد
const clientPayMethods = (code) => { try { return D.db.prepare('SELECT id,kind,label,details,COALESCE(is_default,0) AS is_default FROM client_pay_methods WHERE party_code=? ORDER BY COALESCE(is_default,0) DESC, id DESC LIMIT 30').all(String(code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:412' }); return []; } };
const clientSocialChecks = (code) => { try { return D.db.prepare('SELECT network,url,status,note,checked_at FROM client_social_checks WHERE party_code=?').all(String(code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:413' }); return []; } };
const SOCIAL_HOSTS = { facebook: ['facebook.com', 'www.facebook.com', 'm.facebook.com', 'fb.com'], instagram: ['instagram.com', 'www.instagram.com'], linkedin: ['linkedin.com', 'www.linkedin.com'], whatsapp: ['wa.me', 'api.whatsapp.com'] };
const socialHostOk = (net, u) => { try { const hh = new URL(String(u)).hostname.toLowerCase(); return (SOCIAL_HOSTS[net] || []).includes(hh); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:415' }); return false; } };
async function socialFetch(u, ms) {
  const ac = new AbortController(); const tm = setTimeout(() => ac.abort(), ms);
  try { return await fetch(u, { signal: ac.signal, redirect: 'manual', headers: { 'user-agent': 'DizielLinkCheck/1.0 (+https://diziel.app)' } }); } finally { clearTimeout(tm); }
}
async function socialVerify(net, url, partyName, phone) {
  if (!url) return null;
  if (!/^https:\/\//i.test(String(url))) return { status: 'مرفوض', note: 'يجب أن يبدأ الرابط بـhttps' };
  if (!socialHostOk(net, url)) return { status: 'مرفوض', note: 'الرابط ليس على دومين ' + net };
  let cur = String(url);
  for (let hop = 0; hop < 3; hop++) {
    let r; try { r = await socialFetch(cur, 7000); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:426' }); return { status: 'غير متحقق', note: 'الصفحة مردّتش في الوقت' }; }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      const nx = new URL(r.headers.get('location'), cur).toString();
      if (!socialHostOk(net, nx)) return { status: 'مرفوض', note: 'الرابط يحوّل إلى دومين آخر' };
      cur = nx; continue;
    }
    if (!r.ok) return { status: 'غير متحقق', note: 'الصفحة رجّعت ' + r.status };
    let txt = ''; try { txt = (await r.text()).slice(0, 400000).toLowerCase(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:433' }); txt = ''; }
    const words = String(partyName || '').trim().split(/\s+/).filter((w) => w.length > 2).slice(0, 2);
    const digits = String(phone || '').replace(/\D/g, '').slice(-8);
    const hitName = words.length ? words.every((w) => txt.includes(w.toLowerCase())) : false;
    const hitPhone = digits.length >= 6 && txt.includes(digits);
    if (hitName || hitPhone) return { status: 'موثّق', note: hitName ? 'لاقينا اسم الشركة في الصفحة' : 'لاقينا رقم التليفون في الصفحة' };
    return { status: 'غير متحقق', note: 'الصفحة موجودة لكن لا نجد بها اسم الشركة ولا رقم التليفون' };
  }
  return { status: 'مرفوض', note: 'تحويلات كتير' };
}
const clientPlaces = (code) => { try { return D.db.prepare('SELECT id,label,name,name_en,place_code,addr,city,notes,lat,lng,uses,COALESCE(pinned,0) AS pinned,COALESCE(is_default,0) AS is_default FROM client_places WHERE party_code=? ORDER BY COALESCE(pinned,0) DESC, uses DESC, id DESC LIMIT 100').all(String(code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:443' }); return []; } };
// 2026-12-07 (طلب محمد): الدفع أونلاين للعميل. خلف flag: settings.client_pay_enabled. التنفيذ كله عبر paylink.create (نقطة التكامل الوحيدة مع EasyKash).
const clientPayEnabled = () => { const S = D.getSettings() || {}; return S.client_pay_enabled === true || S.client_pay_enabled === 1 || S.client_pay_enabled === '1'; };
const PAY_ERR = { NO_KEY: 'خدمة الدفع الإلكتروني غير متاحة بعد. سنبلغك أول ما تُفعّل.', BOL_NOT_PAYABLE: 'هذه البوليصة غير قابلة للدفع الآن.', NOTHING_DUE: 'لا يوجد مبلغ مستحق على هذه المرحلة.', BAD_MILESTONE: 'مرحلة الدفع غير معروفة.', CREATE_FAILED: 'تعذر إنشاء عملية الدفع. حاول بعد قليل.', BOL_NOT_FOUND: 'البوليصة غير موجودة على حسابك.' };
function clientDuesFor(code) {
  const PLm = require('./paylink'), EKm = require('./easykash'); PLm.ensure();
  const rows = D.db.prepare("SELECT b.id,b.bol_no,b.op_code,b.snapshot FROM bols b JOIN operations o ON o.code=b.op_code JOIN offers f ON f.code=o.offer WHERE 1=1" + D.noTest('bols','b') + " AND b.status='valid' AND UPPER(COALESCE(f.client,''))=UPPER(?) ORDER BY b.id DESC LIMIT 100").all(String(code));
  const order = ['deposit', 'half', 'balance'], out = [];
  for (const r of rows) {
    let sn = {}; try { sn = JSON.parse(r.snapshot || '{}'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:452' }); sn = {}; }
    const total = Number((sn.money || sn).client_prevat); if (!(total > 0)) continue;
    let paid = 0; try { paid = Number(D.db.prepare('SELECT COALESCE(SUM(amount),0) s FROM bol_payments WHERE bol_id=? AND status=?').get(r.id, require('./terms').T.BOL_PAID).s) || 0; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:454' }); paid = 0; }
    const ms = order.map(k => ({ k, label: EKm.MILESTONES[k], due: EKm.milestoneDue({ total, paidTotal: paid, milestone: k }) }));
    const next = ms.find(m => m.due > 0) || null;
    let link = null; try { const l = D.db.prepare('SELECT * FROM bol_pay_links WHERE bol_id=? ORDER BY id DESC LIMIT 1').get(r.id); if (l) link = { state: PLm.stateOf(l), milestone: l.milestone, amount: l.amount, at: l.created_at, token: l.pay_token }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:457' }); link = null; }
    // OVERPAYMENT-NOT-SHOWN (٣١ ديسمبر ٢٠٢٦): دفعة زيادة على سعر العميل كانت بتختفي — `remaining` بيتقفل
    // على صفر بـMath.max(0,…) والزيادة مش بتظهر في أي مكان (OP-2026-130068: مدفوع ٢٢٬١٤٥ وسعر ٢١٬٥٠٠ ⇒ ٦٤٥ ضاعت).
    // بقى فيه حقل صريح `excess` = المدفوع − الإجمالي لما يبقى موجب. عرض بس — مفيش أي رقم بيتغيّر ولا بيتسجل.
    const _diff = Math.round((paid - total) * 100) / 100;
    out.push({ bol_no: r.bol_no, op_code: r.op_code, total, paid, remaining: Math.max(0, Math.round((total - paid) * 100) / 100), excess: _diff > 0 ? _diff : 0, overpaid: _diff > 0, next, milestones: ms, link });
  }
  return out;
}
const clientCargoTypes = (code) => { try { return D.db.prepare('SELECT name FROM client_cargo_types WHERE party_code=? ORDER BY id DESC LIMIT 40').all(String(code)).map(r => r.name); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:462' }); return []; } };
// CARGO-TYPES-ARABIC-ONLY (2026-12-25): قايمة أنواع البضاعة كانت بتتبعت بالعربي بس (name_ar AS name)، والتطبيق
// في الوضع الإنجليزي بيرجع للعربي — فالعميل يشوف ٤٦ نوع بصفر حرف لاتيني. بنبعت الاسم الإنجليزي مع كل صف،
// وكمان قايمة ليبلات {code, ar, en} بالشكل اللي التطبيقات بتقراه (cargo_types_i18n في dz_option).
// CARGO-TYPE-46-DUP (١ يناير ٢٠٢٧): «Potatoes» كانت بتظهر مرتين في قايمة البضاعة — صفوف مكررة
//   في cargo_types (نفس الكود أو نفس الاسم الإنجليزي). صف واحد لكل نوع، والأول بيكسب (ترتيب sort).
const cargoListRows = () => { try { const CT = require('./cargotypes');
  const rows = D.db.prepare('SELECT code,name_ar AS name,name_en,safety_rules FROM cargo_types WHERE active=1 ORDER BY sort, code').all()
    .map((r) => Object.assign({}, r, { name_en: r.name_en || CT.enOf(r.name) || '' }));
  const seen = new Set(); const out = [];
  for (const r of rows) { const k = String(r.code || r.name || '').trim().toUpperCase(); const ke = String(r.name_en || '').trim().toLowerCase();
    if (!k || seen.has('c:' + k) || (ke && seen.has('e:' + ke))) continue;
    seen.add('c:' + k); if (ke) seen.add('e:' + ke); out.push(r); }
  return out;
} catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:466' }); return []; } };
const cargoListI18n = () => { try { return require('./cargotypes').CANON.map(([code, ar, en]) => ({ code, ar, en })); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:467' }); return []; } };
// DEF-RADAR-01 (2026-12-25): نبضة موقع السواق بتتحفظ في truck_positions (رادار العمليات — كل ٥ دقايق)،
// والرادار هنا كان بيقرا device_locs بس. فنبضة جديدة من غير نقلة مفتوحة ما كانتش بتظهر في نتايج الشريك.
// بناخد الأحدث من المصدرين، والقِدَم بيتقاس على الأحدث ده.
const radarFresh = (dev, tp) => {
  const mk = (x, ms) => (x && isFinite(Number(x.lat)) && isFinite(Number(x.lng))) ? { lat: Number(x.lat), lng: Number(x.lng), at: ms } : null;
  const a = dev ? mk(dev, Date.parse(String(dev.at || '')) || Number(dev.at) || 0) : null;
  const b = tp ? mk(tp, Number(tp.ts) || 0) : null;
  if (!a) return b;
  if (!b) return a;
  return b.at > a.at ? b : a;
};
function saveClientPlace(code, p) {
  const name = String((p && (p.name || p.label)) || '').trim().slice(0, 120); if (!name) return null;
  const lat = p && isFinite(+p.lat) && p.lat !== null && p.lat !== '' ? +p.lat : null;
  const lng = p && isFinite(+p.lng) && p.lng !== null && p.lng !== '' ? +p.lng : null;
  const addr = String((p && p.addr) || '').trim().slice(0, 200), label = String((p && p.label) || '').trim().slice(0, 40) || null;
  // PLACES-BOOK-CODE: الكود بيتاخد من أماكن النظام بس. لو مش مسجّل بنخزّن الاسم من غير كود — ولا بنحوّل نص المستخدم لكود.
  const cat = p && p.place_code ? placeByCode(p.place_code) : null;
  const place_code = cat ? String(cat.code) : null;
  const name_en = (cat && String(cat.name_en || '').trim()) ? String(cat.name_en).trim().slice(0, 120) : (String((p && p.name_en) || '').trim().slice(0, 120) || null);
  try {
    const rows = D.db.prepare('SELECT * FROM client_places WHERE party_code=?').all(String(code));
    const hit = rows.find(r => (place_code && String(r.place_code || '') === place_code) || (lat != null && r.lat != null && Math.abs(r.lat - lat) < 0.0006 && Math.abs(r.lng - lng) < 0.0006) || (String(r.name || '').trim() === name && String(r.addr || '').trim() === addr));
    if (hit) { D.db.prepare('UPDATE client_places SET uses=uses+1, last_used=?, place_code=COALESCE(?, place_code), name_en=COALESCE(?, name_en) WHERE id=?').run(D.now(), place_code, name_en, hit.id); return { id: hit.id, label: hit.label, name: hit.name, name_en: name_en || hit.name_en || '', place_code: place_code || hit.place_code || '', addr: hit.addr, lat: hit.lat, lng: hit.lng, uses: (hit.uses || 1) + 1 }; }
    const info = D.db.prepare('INSERT INTO client_places (party_code,label,name,name_en,place_code,addr,lat,lng,uses,created_at,last_used) VALUES (?,?,?,?,?,?,?,?,1,?,?)').run(String(code), label, name, name_en, place_code, addr, lat, lng, D.now(), D.now());
    return { id: Number(info.lastInsertRowid), label, name, name_en: name_en || '', place_code: place_code || '', addr, lat, lng, uses: 1 };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:490' }); return null; }
}
// WP-06 (2026-12-20): فريق المشروع — صفوف project_members على مشروع واحد (المفوَّض بيديرها)
const projectTeam = (code, party) => {
  try {
    let rows = D.db.prepare('SELECT id, project, username, member_name, role, perms, COALESCE(active,?) AS active, created_at FROM project_members WHERE project=? ORDER BY id').all(STG.YES, String(code || ''));
    if (party) { const ok = new Set(D.db.prepare('SELECT username FROM users WHERE party=?').all(String(party)).map((r) => r.username)); rows = rows.filter((r) => ok.has(r.username)); }   // العميل يشوف فريق مؤسسته بس
    return rows.map((r) => ({
      id: r.id, username: r.username, name: r.member_name || '', role: r.role || '',
      perms: String(r.perms || '').split(',').map((s) => s.trim()).filter(Boolean), active: !require('./statuskeys').isYes(r.active), created_at: r.created_at || null }));
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:500' }); return []; }
};
// حسابات فريق المؤسسة اللي ينفع تتسند على مشروع (الموظفين بس — صاحب الحساب شايف كل مشاريعه)
const portalMembers = (party) => {
  try { return D.db.prepare('SELECT id, username, name, perms FROM users WHERE role=? AND party=? AND active=1').all(ROLE, String(party || '')).filter((r) => rawPerms(r).member === true).map((r) => ({ id: r.id, username: r.username, name: r.name || r.username })); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:504' }); return []; }
};
const bolDecision = (bolNo, version) => { try { return D.db.prepare('SELECT decision,reason,username,at FROM bol_decisions WHERE bol_no=? AND version=? ORDER BY id DESC LIMIT 1').get(bolNo, version) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:506' }); return null; } };
const bolDecLabel = (dec, canDecide) => dec ? (dec.decision === 'approved' ? 'موافق عليها' : 'تحت المراجعة') : (canDecide ? 'مستني ردك' : '');   // 2026-12-06 (تليجرام 67182741)
const bolOwned = (x, bolNo) => {   // بوليصة العميل نفسه بس — أي بوليصة تانية 403
  const code = String(bolNo || '').trim().toUpperCase();
  // BOL-PRINT-403-CLIENT (٣١ ديسمبر ٢٠٢٦، بيانات برود DZL-2026-000163 · CD-014): المطابقة كانت
  // UPPER(f.client)=UPPER(party) — بتفشل لو الكود فيه مسافة زيادة، وبتفشل خالص لو العرض من غير عميل
  // (على برود بوليصتين كده) مع إن العميل متسجل على النقلة نفسها. المطابقة بقت TRIM على الطرفين،
  // (operations مفيهاش عمود client — العميل على العرض بس، فالعرض من غير عميل بوليصة بلا صاحب.)
  const _pc = String(x.p.code || '').trim().toUpperCase();
  // BOL-PRINT-403-CHAIN (٣١ ديسمبر ٢٠٢٦، بيانات برود: ORD-2026-000178 → 'CD-014' نضيف): المطابقة
  // كانت بتفشل حتى بالقيمة النضيفة لأن سلسلة الربط نفسها حرفية: b.op_code = o.code و o.offer = f.code.
  // أي مسافة/حالة حروف في أي حلقة (op_code · operations.offer · bol_no) = 403 لصاحب البوليصة.
  // الربط والمقارنة كلهم بقوا TRIM+UPPER، والرفض بيسجّل السلسلة في audit للتشخيص من البيانات.
  const own = D.db.prepare("SELECT 1 FROM bols b JOIN operations o ON TRIM(UPPER(o.code))=TRIM(UPPER(b.op_code)) LEFT JOIN offers f ON TRIM(UPPER(f.code))=TRIM(UPPER(COALESCE(o.offer,''))) WHERE 1=1 AND TRIM(UPPER(b.bol_no))=? AND TRIM(UPPER(COALESCE(f.client,''))) = ?").get(code, _pc);   // 2026-12-15: قراءة سطر واحد بعد فحص الملكية — صفوف الاختبار تُفلتر من القوائم وليس من تحقق صاحب البوليصة
  if (!own) {
    const chain = (() => { try { return D.db.prepare("SELECT b.bol_no, b.op_code, o.code AS op_found, o.offer AS offer_on_op, f.code AS offer_found, f.client AS offer_client FROM bols b LEFT JOIN operations o ON TRIM(UPPER(o.code))=TRIM(UPPER(b.op_code)) LEFT JOIN offers f ON TRIM(UPPER(f.code))=TRIM(UPPER(COALESCE(o.offer,''))) WHERE TRIM(UPPER(b.bol_no))=?").get(code) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:521' }); return null; } })();
    try { require('./db').audit(x && x.p && x.p.code, 'bol_print_denied', 'bols', code, { party: _pc, chain: chain || null }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:522' });}
    const e = new Error(chain ? 'هذه البوليصة ليست على حسابك' : 'البوليصة غير موجودة'); e.status = chain ? 403 : 404; throw e;
  }
  const _b = require('./bol').getByNo(code);
  // 2026-12-15 (قرار main): العميل يفتح البوليصة السارية فقط — الملغاة 410 وليس 200
  if (_b && _b.status !== 'valid') { const e = new Error('هذه البوليصة ملغاة وغير متاحة على حسابك'); e.status = 410; e.code = 'BOL_NOT_VALID'; throw e; }
  return _b;
};
// 2026-12-15 (قرار محمد): المالك والوكيل يريان بوالص النقلات التي على عربياتهما فقط
const bolTruckScope = (x) => {
  const pcode = String(x.p.code || '').trim(); const trucks = new Set(); const ops = new Set();
  if (x.kind === 'owner') { try { for (const t of require('./linking').ownerTruckSet(pcode)) trucks.add(String(t)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:533' });} }
  try { for (const r of D.db.prepare('SELECT truck FROM truck_agent_links WHERE agent_party=? AND status=?').all(pcode, STG.PARTY_ACTIVE)) if (r && r.truck) trucks.add(String(r.truck)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:534' });}
  try { for (const r of D.db.prepare('SELECT code FROM trucks WHERE supplier=?').all(pcode)) if (r && r.code) trucks.add(String(r.code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:535' });}
  try { for (const r of D.db.prepare('SELECT code,truck FROM operations').all()) if (trucks.has(String(r.truck || ''))) ops.add(String(r.code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:536' });}
  return ops;
};
// 2026-12-15 (قرار main): التنضيف عند المصدر — أي مسار جديد يرجّع الصف ما يسرّبش حقول داخلية
// BOL-NO-CLIENT-MONEY-OP (٢٩ ديسمبر ٢٠٢٦، أمر محمد): سعر العميل (client_prevat / client_total) مينفعش يوصل
// للجهة المشغّلة ولا لأي طرف تاني — كان بيتسرّب في JSON البوليصة. العميل نفسه لسه بيشوفه (forClient).
const bolPublic = (b, forClient) => {
  if (!b) return b;
  delete b.issued_by; delete b.is_test; delete b.lawyer_draft;
  if (Array.isArray(b.versions)) b.versions = b.versions.map((v) => ({ version: v.version, changed_at: v.changed_at }));
  try { const m = b.snapshot && b.snapshot.money; if (m) { delete m.margin; delete m.nawlon; delete m.admin3; delete m.supplier_total; delete m.C; delete m.rule; if (!forClient) { delete m.client_prevat; delete m.client_total; delete m.admin_client; } } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:546' });}
  return b;
};
const bolReadable = (x, bolNo) => {
  if (x.kind === 'client') return bolPublic(bolOwned(x, bolNo), true);
  const code = String(bolNo || '').trim().toUpperCase();
  const row = D.db.prepare('SELECT bol_no,op_code FROM bols b WHERE 1=1 AND UPPER(b.bol_no)=?').get(code);   // 2026-12-15: نفس القاعدة — فحص النطاق بعد القراءة
  if (!row) { const e = new Error('البوليصة غير موجودة'); e.status = 404; throw e; }
  if (!bolTruckScope(x).has(String(row.op_code))) { const e = new Error('هذه البوليصة ليست على عربياتك'); e.status = 403; throw e; }
  return bolPublic(require('./bol').getByNo(code), false);   // BOL-NO-CLIENT-MONEY-OP: مش عميل = مفيش سعر عميل
};

// 2026-12-06 (قرار محمد — تليجرام 67132705): طرق الدفع تظهر لكل عميل حسب صلاحياته. المسموح بيتحدد في perms.pay_methods، ومن غير تحديد = كل طرق الشركة.
const payMethodOk = (v) => { const LS = (D.getSettings().lists || {}); const a = Array.isArray(LS.pay_methods) ? LS.pay_methods : ['كاش', 'تحويل بنكي', 'إنستاباي', 'محفظة إيزي كاش', 'شيك']; const b2 = Array.isArray(LS.payment_methods) ? LS.payment_methods : []; return a.includes(v) || b2.includes(v); };   // 2026-12-14: وسيلة السداد على الطلب = pay_methods ∪ payment_methods
const payMethodsFor = (u) => { const S = D.getSettings(); const all = (S.lists && S.lists.payment_methods) || []; const p = rawPerms(u); if (!Array.isArray(p.pay_methods)) return all.slice(); return all.filter(m => p.pay_methods.includes(m)); };
// خصوصية أرقام التواصل (قرار محمد 2026-12-05): الطرف الآخر يرى اسمًا مقنّعًا وزر اتصال/واتساب — وليس الرقم.
// الرقم يبقى في الداتا والسيرفر فقط، ولا يُرسَل في أي JSON لطرف آخر.
const maskName = (v) => String(v || '').trim().split(/\s+/).map(w => (w.match(/[\u0600-\u06FFA-Za-z]/) || [''])[0]).filter(Boolean).map(ch => ch + '.').join(' ');
const contactOpen = (o) => !!o && OA.stateOf(o) === 'accepted';   // التواصل يفتح مع بداية الرحلة — نفس شرط opsaccept (موافقة المالك + قبول السواق)
const waHref = (phone, text) => { const d = String(phone || '').replace(/[^0-9]/g, ''); return d ? 'https://wa.me/' + d + (text ? '?text=' + encodeURIComponent(text) : '') : null; };
// 2026-12-28 (عيب حرج — أمر main): الشرط كان معكوس — `isActive(status)` بيرجّع true للطرف النشط،
// فكان بيمنع الدخول على **كل حساب نشط** ويسمح للموقوف. الصح: المنع على الحالة السالبة صراحةً
// (isInactive: غير نشط · موقوف · inactive). الحالة الفاضية أو المجهولة مش منع دخول — وقف الحساب لازم يكون صريح.
// OLD-CLIENT-TERMS-FIRST-LOGIN (٢٨ ديسمبر ٢٠٢٦): الشروط قبل أي طلب — مش عند الدخول بس.
// الباندل كان بيقرا terms_version في مسار الدخول، والشرط «قبل أي طلب» مكانش متحقق: عميل
// ماعندوش قبول للنصوص المنشورة كان يقدر يطلب. البوابة دي بتقيس **النصوص المنشورة المطلوبة**
// لجمهوره هو؛ لو مفيش نصوص مطلوبة منشورة (الحالة الافتراضية) مابتوقفش حاجة.
function firstRequestLegalGate(u) {
  let pend = [];
  try { pend = require('./legal').pendingFor(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:575' }); pend = []; }
  if (!pend.length) return null;
  const names = pend.map((d) => String(d.title_ar || d.title || d.kind || '').trim()).filter(Boolean).join(' · ');
  return {
    error: 'قبل أي طلب: يجب أن تقرأ وتوافق على ' + (names || 'النصوص القانونية') + ' — افتح «النصوص القانونية» في حسابك واضغط موافق، وبعدها ابعت الطلب.',
    error_en: 'Before any request: read and accept ' + (names || 'the legal terms') + ' — open “Legal texts” in your account, tap agree, then send the request.',
    need_legal: true,
    pending: pend.map((d) => ({ id: d.id, kind: d.kind, title: d.title_ar || d.title, version: d.version })),
  };
}

// CLIENT-SUSPENDED-MSG-WRONG-AUDIENCE (٢٩ ديسمبر ٢٠٢٦): نص الوقف كان موجّه لصاحب حساب قديم بس
// («كلّم الشركة») — العميل الجديد اللي لسه مسجّل ماكانش يعرف إن حسابه مستني تفعيل ولا يعمل إيه.
// النص بقى بيخاطب الجمهورين: الجديد يعرف إنه مستني تفعيل ومش محتاج حاجة، والقديم يلاقي قناة تواصل.
const SUSPENDED_CLIENT_MSG = 'الحساب موقوف حالياً فمش هينفع تدخل. لو لسه مسجّل جديد: حسابك مستني تفعيل الشركة — هنتواصل معاك على الرقم اللي سجّلت بيه، ومش محتاج تعمل حاجة. لو حسابك قديم أو مقفول: كلّم الشركة على واتساب أو الإيميل info@diziel.com وقولهم رقم موبايلك المسجّل.';
const loginBlockReason = (userRow) => {   // 2026-12-10: وقف الطرف/السائق = وقف الدخول
  try { if (userRow.party) { const p = D.db.prepare('SELECT status, is_test FROM parties WHERE code=?').get(String(userRow.party)); if (p && require('./statuskeys').isInactive(p.status)) return SUSPENDED_CLIENT_MSG; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:591' });}
  try { const d = D.db.prepare('SELECT status FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND user_id=?').get(userRow.id); if (d && require('./statuskeys').isInactive(d.status)) return 'حساب السائق موقوف — كلّم الشركة.'; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:592' });}
  return userRow.role === ROLE && rawPerms(userRow).pending === true ? 'الحساب ما زال ينتظر موافقة الشركة. سيُفعّل بمجرد المراجعة.' : null;
};
const teamPending = () => D.db.prepare('SELECT * FROM users WHERE role=? AND active=0 ORDER BY id').all(ROLE).filter(r => rawPerms(r).pending === true).map(r => { const pa = D.getRow('parties', r.party || ''); return { id: r.id, username: r.username, name: r.name, party: r.party, party_name: pa ? pa.name : '', by: rawPerms(r).by || '', at: r.created_at }; });
const extStatus = (s) => require('./statuskeys').keyOf(s) === 'closed' ? 'تم التسليم' : s;    // الإقفال المالي شأن داخلي
const canMap = (kind, perms) => perms.map && kind !== 'broker';
const kindOf = (p) => p.type.startsWith(require('./terms').T.CLIENT_PREFIX) ? 'client' : p.type === STG.PARTY_SUPPLIER ? 'supplier' : p.type === STG.PARTY_OWNER_INDIV ? 'owner' : 'broker';
// ---- ربط السائق بالشاحنة (p54h38): صاحب الشاحنة أو مدير الأسطول بيراجع طلب السائق ويوافق/يرفض ----
const LK_MINE = (c, party, kind) => (t) => !!t && (kind === 'supplier' ? t.supplier === party.code : require('./linking').ownsTruck(t.code, party.code));
const lkDriverUsers = (code) => D.db.prepare("SELECT id FROM users WHERE active=1 AND role='driver' AND party=?").all(String(code || '')).map(r => r.id);
const lkTrips = (c, r) => c.R.operations.filter(o => o.driver === r.driver && o.truck === r.truck).sort((a, b) => (b.start_date || '').localeCompare(a.start_date || '') || b.id - a.id);
// 2026-12-15 (طلب تطبيق الشريك): بيانات القرار على طلب الربط — حالة وثائق السواق والعربية في نفس الرد.
// المصدر واحد ومش حساب جديد: drvgate.gate للسواق (نفس بوابة بدء النقلة)، وحقول compute لحالة تراخيص العربية.
// علامات فقط (ok / missing / expired / expiring_soon) — لا صور ولا أرقام قومية كاملة في الرد.
const DOC_STATE = (exp, alertDays, today) => {
  const d = String(exp || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return 'missing';
  const days = Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(String(today || '').slice(0, 10) + 'T00:00:00Z')) / 86400000);
  if (!Number.isFinite(days)) return 'missing';
  return days < 0 ? 'expired' : days <= (Number(alertDays) || 30) ? 'expiring_soon' : 'ok';
};
const DOC_ROLL = (list) => list.includes('expired') ? 'expired' : list.includes('missing') ? 'missing' : list.includes('expiring_soon') ? 'expiring_soon' : 'ok';
const DOC_DAYS = (exp, today) => { const d = String(exp || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null; const n = Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(String(today || '').slice(0, 10) + 'T00:00:00Z')) / 86400000); return Number.isFinite(n) ? n : null; };
const lkDocs = (c, r) => {
  const t = c.maps.trk.get(r.truck) || {}, dr = c.maps.drv.get(r.driver) || {};
  const al = Number((c.S || {}).alert_days) || 30, today = c.today;
  const g = (() => { try { return require('./drvgate').gate({ driver: r.driver }, c); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:618' }); return { ok: false, missing: [] }; } })();
  const miss = new Set(g.missing || []);
  const dLic = DOC_STATE(dr.license_exp, al, today), dNid = miss.has('nid') ? 'missing' : 'ok', dFace = miss.has('face') ? 'missing' : 'ok';
  const tLic = DOC_STATE(t.head_exp, al, today), tIns = DOC_STATE(t.insurance_exp, al, today);
  return {
    driver: { national_id: { status: dNid }, face_photo: { status: dFace }, license: { status: dLic }, docs_status: DOC_ROLL([dNid, dFace, dLic]) },
    truck: {
      license_no: t.license_no || '', license_exp: t.head_exp || null, license_status: t.license_status || '', license: { status: tLic },
      insurance_exp: t.insurance_exp || null, insurance_status: tIns,
      days_left: DOC_DAYS(t.head_exp, today), insurance_days_left: DOC_DAYS(t.insurance_exp, today), nearest_exp: t.nearest_exp || null,
      trailer_plate: t.trailer_plate || '',
      trailer: (() => { const tl = t.trailer ? c.maps.trl.get(String(t.trailer)) : null; if (!tl) return null; return { code: tl.code, plate: tl.plate || '', type: tl.type || '', license_exp: tl.license_exp || null, license_status: tl.license_status || '', days_left: DOC_DAYS(tl.license_exp, today) }; })(),
      docs_status: DOC_ROLL([tLic, tIns])
    }
  };
};
const lkView = (c, r) => { const t = c.maps.trk.get(r.truck) || {}, dr = c.maps.drv.get(r.driver) || {}; const tp = lkTrips(c, r); const uq = D.db.prepare("SELECT * FROM driver_unlinks WHERE link=? AND status IN ('pending','admin_pending') ORDER BY id DESC LIMIT 1").get(r.id);
  return { id: r.id, status: r.status, note: r.note || '', requested_at: r.requested_at || null, decided_at: r.decided_at || null, end_reason: r.end_reason || '',
    driver: Object.assign({ code: r.driver, driver_code: dr.driver_code || r.driver, name: (dr.name ? String(dr.name).trim().split(/\s+/)[0] : '') || maskName(dr.name), phone_available: !!dr.phone, license_no: dr.license_no || '', license_exp: dr.license_exp || null, license_status: dr.license_status || '' }, lkDocs(c, r).driver),
    truck: Object.assign({ code: r.truck, head_plate: t.head_plate || '', trailer_plate: t.trailer_plate || '', type: t.type || '', tons: t.tons ?? null }, lkDocs(c, r).truck), trips_count: tp.length, last_trip: tp.length ? { code: tp[0].code, date: tp[0].start_date || null, status: tp[0].status } : null, unlink: uq ? { id: uq.id, side: uq.by_side, reason: uq.reason, admin_needed: !!uq.admin_needed } : null }; };
// 2026-12-15 (قرار محمد): الطرف التجريبي يرى صفوفه التجريبية — صفوفه هو فقط، وليس أي صف تيست في النظام.
// is_test عموده TEXT: بيتخزن '1.0' مش '1'. المقارنة النصية بترجّع false دايمًا فالحساب التجريبي بيعدّي كأنه حقيقي.
const isTestFlag = (v) => Number(v) === 1;   // '1.0' · '1' · 1 · true → تجريبي | '0.0' · 0 · '' · null → حقيقي
const partyIsTest = (code) => { try { return isTestFlag((D.db.prepare('SELECT is_test FROM parties WHERE code=?').get(String(code || '')) || {}).is_test); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:641' }); return false; } };
const ownTestOk = (code) => (D.isTestEnv() || partyIsTest(code));
const mineOps = (c, code, kind) => c.R.operations.filter(o => AP.isApproved(o) && (!K.TEST_FLAG(o) || ownTestOk(code))   /* TEST-FILTER: قرار مقصود — الاستثناء بيشتغل على بيئة التيست بس، على برود الطرف مايشوفش تيست */)   /* testparty-sees-own */.filter(o => kind === 'client' ? o.client === code : kind === 'supplier' ? o.supplier === code : kind === 'owner' ? (o._o1 === code || o._o2 === code) : o.broker === code)
  .sort((a, b) => (b.start_date || '').localeCompare(a.start_date || '') || b.id - a.id);
const driverTrips = (c, code) => c.R.operations.filter(o => AP.isApproved(o) && (!K.TEST_FLAG(o) || (D.isTestEnv() && K.TEST_FLAG(c.maps.drv.get(code) || {})))   /* TEST-FILTER: نفس القرار — بيئة التيست بس */ && o.driver === code)   /* testparty-sees-own */;   // قرار Main 2026-12-10: رحلات السواق باسمه وليس باسم مالك العربية

// المستندات المطلوبة والناقصة على النقلة (2026-12-14 — أمر المالك): بوليصة، POD، تصاريح، ووثائق المركبة من إعدادات vehicle_required_docs
const DOC_RULES = [
  { re: /ترخيص|رخصة/, key: 'license', label: 'ترخيص المركبة' },
  { re: /تأمين/, key: 'insurance', label: 'تأمين المركبة' },
  { re: /بوليصة|بوليصه/, key: 'waybill', label: 'بوليصة الشحن' },
  { re: /POD|تسليم/i, key: 'pod', label: 'إثبات التسليم (POD)' },
  { re: /تصريح|تصاريح/, key: 'permit', label: 'تصريح' },
];
const NO_PERMIT = ['غير مطلوب', 'غير مطلوب', 'لا', 'لا يوجد'];
function docsNeed(o, c) {
  const S = (c && c.S) || D.getSettings() || {}; const map = (S.vehicle_required_docs && typeof S.vehicle_required_docs === 'object') ? S.vehicle_required_docs : { '*': ['ترخيص'] };
  const t = o && o.truck && c && c.maps ? c.maps.trk.get(o.truck) : null; const ttype = t ? String(t.type || '').trim() : '';
  const of_ = (o && o.offer && c && c.maps ? c.maps.off.get(o.offer) : null) || {};
  const today = (c && c.today) || require('./dzday').today();
  const names = []; const add = (v) => { if (Array.isArray(v)) for (const x of v) { const n = String(x || '').trim(); if (n && !names.includes(n)) names.push(n); } };
  if (t) { add(map['*']); if (ttype && map[ttype]) add(map[ttype]); }   // وثائق المركبة بتتطلب بس لما تكون فيه عربية مسندة
  const pr = String(of_.permit_req || '').trim(); const permitWant = !!pr && !NO_PERMIT.includes(pr);
  const wayWant = require('./statuskeys').isYes(o.need_waybill);
  const doneSt = ['تم التسليم', 'مقفلة مالياً'].includes(String(o.status || ''));
  if (wayWant) add(['بوليصة شحن']); if (permitWant) add(['تصريح']); if (doneSt) add(['إثبات التسليم (POD)']);
  const dt = (v) => String(v || '').trim().slice(0, 10);
  const okOf = (key) => {
    if (key === 'license') return !!(t && dt(t.head_exp) && dt(t.head_exp) >= today);   // head_exp = انتهاء ترخيص المركبة
    if (key === 'insurance') return !!(t && dt(t.insurance_exp) && dt(t.insurance_exp) >= today);
    if (key === 'waybill') return Number(o._bol || 0) > 0;
    if (key === 'pod') return Number(o._pod || 0) > 0;
    if (key === 'permit') return !!String(of_.permit_no || '').trim() && (!dt(of_.permit_exp) || dt(of_.permit_exp) >= today);
    return null;
  };
  const required = names.map((n) => { const r = DOC_RULES.find((x) => x.re.test(n)); const key = r ? r.key : 'other'; return { name: n, key, label: r ? r.label : n, ok: key === 'other' ? null : okOf(key) }; });
  const missing = required.filter((x) => x.ok === false).map((x) => x.label);
  return { required, missing, ok: missing.length === 0, checked: required.filter((x) => x.ok !== null).length, unchecked: required.filter((x) => x.ok === null).map((x) => x.name) };
}
// BREAKDOWN-EN (٢٢ ديسمبر ٢٠٢٦، أمر main): كل بند فاتورة بياخد l_en جانب l.
//   l نص حر مش enum، فـl_en بيتولّد من نفس التسمية العربية (مش ترجمة تخمين):
//   تسمية ثابتة = قاموس، وتسمية فيها أرقام = قالب إنجليزي بنفس الأرقام. وأي حاجة مش معروفة
//   بترجع '' — التطبيق يرجع للعربي ومفيش شاشة مكسورة.
const L_EN = {
  'النولون': 'Freight', 'بياتات': 'Overnight', 'عطلات': 'Dwell', 'رسوم طريق': 'Road fees',
  'فرق التحويلة': 'FX difference', 'إكرامية (محصّلة من العميل)': 'Tip (collected from client)',
  'الإجمالي': 'Total', 'ضريبة القيمة المضافة': 'VAT', 'يخصم: عهدة': 'Less: custody',
  'يخصم: خصم مكتب': 'Less: office discount', 'يخصم: عجز': 'Less: shortage',
  'القيمة النهائية': 'Net due', 'الدفعات': 'Payments', 'المتبقي': 'Balance',
  'الوزن / العدد': 'Weight / count',
};
function labelEn(l) {
  const t = String(l == null ? '' : l).trim();
  if (!t) return '';
  if (L_EN[t]) return L_EN[t];
  let m = t.match(/^الكمية المحتسبة \((.+)\)$/); if (m) return 'Billed quantity (' + m[1] + ')';
  m = t.match(/^عطلات \(التحميل ([0-9.]+) ساعة، التعتيق ([0-9.]+) ساعة\)$/);
  if (m) return 'Dwell (load ' + m[1] + ' h, waiting ' + m[2] + ' h)';
  m = t.match(/^عطلات \(([0-9]+) يوم\)$/); if (m) return 'Dwell (' + m[1] + ' days)';
  m = t.match(/^عطلات \(بعملة مكان العطلة، (.+)\)$/); if (m) return 'Dwell (at stop currency, ' + m[1] + ')';
  return '';
}
// CUSTODY-PAYER (قرار محمد ٢٨ ديسمبر — رسالة 282502810): قيمة العهدة تظهر للعميل **بس** لما يكون هو اللي دافعها.
//   الدافع مش عمود جديد — العهدة سجلات في جدول custody بـ side («العميل فقط» / «المورد فقط» / «العميل والمورد»)،
//   و compute.js:282 بيجمع c_custody من كل السجلات اللي side <> 'المورد فقط' ⇒ c_custody > 0 = العميل دافع.
//   الحجب هنا على السيرفر: لو العميل مش دافع، الرقم مش بيتبعت أصلاً (مش بيتخفي في الواجهة).
//   المورد والمالك زي ما كانوا بالحرف (شرط perms.accounts) — القرار خاص بشاشة العميل.
function custodyView(kind, perms, o) {
  const cuAmt = +(((kind === 'supplier' ? o.s_custody : o.c_custody)) || 0);
  if (kind === 'client') { const payer = cuAmt > 0 ? 'client' : null; return { payer, amount: payer === 'client' ? cuAmt : null }; }
  return { payer: null, amount: (perms && perms.accounts && cuAmt > 0) ? cuAmt : null };
}
// 2687 CLIENT-STAGES-SCREEN-READ (قرار محمد ٢٨ ديسمبر): شاشة مراحل العميل للقراءة —
// عهدة بقيمتها (**تظهر له بس لو هو دافعها** — CUSTODY-PAYER) · استلام بضاعة (تأمين + وزن/كمية/حالة) ·
// تسليم · تقرير تسليم الشحنة. القراءة من نفس مصادر التشغيل: `custody` · `weigh_tickets` · `podreport`.
// مفيش أي رقم فلوس هنا غير قيمة العهدة اللي هو دافعها: **مفيش تأمين بفلوس، ولا سعر عربية، ولا تليفون سواق**.
function clientStageRead(c, o, perms) {
  const out = {};
  // ١) العهدة — القيمة للدافع بس
  const cv = custodyView('client', perms, o);
  const hasCu = require('./statuskeys').isYes(o.has_custody) || +o.c_custody > 0;
  out.custody = { has: !!hasCu, payer: cv.payer };
  if (cv.payer === 'client' && cv.amount != null) { out.custody.amount = cv.amount; out.custody.currency = o.c_cur || null; }
  // ٢) استلام البضاعة: الوزن والكمية وحالة الاستلام + نوع التأمين (النوع بس — مفيش مبلغ)
  let wt = null;
  try { wt = D.db.prepare('SELECT load_weight, unload_weight, weight_diff, scale_ticket_no, load_at, unload_at, state FROM weigh_tickets WHERE operation=? ORDER BY id DESC LIMIT 1').get(o.code) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:726' }); wt = null; }
  const of_ = (c && c.maps && c.maps.off.get(o.offer)) || {};
  out.receipt = {
    at: (wt && wt.load_at) || null,
    weight_kg: wt && wt.load_weight != null ? +wt.load_weight : (o.qty_plan != null ? +o.qty_plan : null),
    ticket_no: (wt && wt.scale_ticket_no) || null,
    state: (wt && wt.state) || null,
    insurance_type: of_.ins_type || null,
  };
  // ٣) التسليم
  out.delivery = {
    at: (wt && wt.unload_at) || null,
    weight_kg: wt && wt.unload_weight != null ? +wt.unload_weight : null,
    diff_kg: wt && wt.weight_diff != null ? +wt.weight_diff : null,
  };
  // ٤) تقرير تسليم الشحنة — موجود ولا لسه، وبالكود اللي بيفتحه
  out.report = { available: false };
  try {
    const P = require('./podreport');
    const row = P.existingFor(o.code);
    if (row) out.report = { available: true, code: row.code, issued_at: row.issued_at || null, status: row.status || null, url: '/client/#/report/' + String(row.code) };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:747' }); out.report = { available: false }; }
  return out;
}
// 2654: كارت النقلة الجارية — أرقام بتتكلم لوحدها، من غير أي تفاصيل فلوس.
function clientTripCard(c, o) {
  const out = {};
  // ١) الوزن الإجمالي: من تذكرة الميزان، وإلا الوزن المخطط، وإلا وزن الطلب
  let wt = null;
  try { wt = D.db.prepare('SELECT load_weight, unload_weight, weight_diff, state FROM weigh_tickets WHERE operation=? ORDER BY id DESC LIMIT 1').get(o.code) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:755' }); wt = null; }
  const of_ = (c && c.maps && c.maps.off.get(o.offer)) || {};
  // WEIGHT-SHOWN-AS-TONS-ON-CLIENT (البند ٤٠٥٩، ٢ يناير ٢٠٢٧): الوزن بالكيلو بيتحسب من **الوحدة المخزّنة**
  //   على صف النقلة (calc / qty_plan) — مش بضرب أي رقم في ١٠٠٠. `o.tons` هو «الحمولة المطلوبة (طن)» بس،
  //   وفي الحساب بالعدد/اليوم/الشهر/المبلغ المقطوع مفيش وزن بالكيلو أصلًا: الرقم اللي بيتعرض هو الكمية بوحدتها.
  const _calc = String(o.calc || '').trim();
  const _byWeight = _calc === '' || _calc === 'بالوزن (طن)';   // calc فاضي = سلوك قديم (الحمولة بالطن)
  const _qtyPlan = (o.qty_plan != null && o.qty_plan !== '') ? +o.qty_plan : null;
  const planned = !_byWeight ? null : (_qtyPlan != null ? _qtyPlan : (o.tons != null ? +o.tons : (of_.load_gross_ton != null ? +of_.load_gross_ton : null)));
  const loadedKg = wt && wt.load_weight != null ? +wt.load_weight : null;
  out.weight = {
    total_kg: loadedKg != null ? loadedKg : (planned != null ? Math.round(planned * 1000) : null),
    loaded_kg: loadedKg,
    unloaded_kg: wt && wt.unload_weight != null ? +wt.unload_weight : null,
    diff_kg: wt && wt.weight_diff != null ? +wt.weight_diff : null,
    source: loadedKg != null ? 'weigh_ticket' : (planned != null ? 'plan' : null),
    // الكمية المتفق عليها بوحدتها المخزّنة — للعميل اللي حسابه بالعدد/اليوم/الشهر (مفيش وزن يتحسب)
    plan_qty: _qtyPlan,
    plan_unit: (require('./meta').CALC_UNIT[_calc] || (_byWeight ? 'طن' : null)),
    calc: _calc || null,
  };
  // ٢) المسافة: المقطوع من الإجمالي (العدّاد — مقطوعة فعلًا، مش مسافة التسعير)
  let odo = null;
  try { odo = require('./track').odometerOf(o.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:768' }); odo = null; }
  out.distance = {
    done_km: odo && odo.done_km != null ? odo.done_km : null,
    total_km: odo && odo.total_km != null ? odo.total_km : null,
    remaining_km: odo && odo.remaining_km != null ? odo.remaining_km : null,
    pct: odo && odo.pct != null ? odo.pct : null,
    label: 'المسافة المقطوعة فعلاً (العدّاد)',
  };
  // ٣) خطة المراحل والمرحلة الحالية
  const canc = String(o.status || '') === STG.OP_CANCELED;
  const sno = canc ? null : stageNoOf(o);
  const si = canc ? -1 : clientIdx(sno);
  out.plan = CLIENT_STAGE_LIST.map((name, i) => ({ no: i + 1, name: name, done: !canc && si >= 0 && i < si, current: !canc && i === si }));
  out.current_stage = canc ? { no: null, name: 'ملغاة' } : { no: sno != null ? sno : null, name: (si >= 0 ? CLIENT_STAGE_LIST[si] : null) };
  return out;
}
// OFFER-EXPIRY (٢٨ ديسمبر ٢٠٢٦ — سؤال وكيل التطبيقات): مفيش عمود صلاحية للعرض في الجدول،
// فالصلاحية محسوبة: تاريخ العرض + نافذة من الإعدادات (offer_valid_hours، افتراضي ٤٨ ساعة).
// بنبعت الاتنين: اللحظة (offer_expires_at) والباقي بالساعات (offer_expires_in_h، سالب = عدّت).
function offerValidHours(S) { const v = Number(S && S.offer_valid_hours); return Number.isFinite(v) && v > 0 && v <= 24 * 30 ? v : 48; }
function offerExpiry(f, S) {
  const h = offerValidHours(S);
  const base = String((f && (f.created_at || f.date)) || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(base)) return { offer_valid_hours: h, offer_expires_at: null, offer_expires_in_h: null };
  const at = Date.parse(base + 'T00:00:00Z') + h * 3600 * 1000;
  if (!Number.isFinite(at)) return { offer_valid_hours: h, offer_expires_at: null, offer_expires_in_h: null };
  return { offer_valid_hours: h, offer_expires_at: new Date(at).toISOString(), offer_expires_in_h: Math.round((at - Date.now()) / 3600000) };
}
// UI-DESIGN-CLIENT-TERMS (٢٨ ديسمبر ٢٠٢٦): شروط العرض اللي العميل بيقراها قبل ما يقرر.
// القيم من صف الطلب زي ما هي — مفيش أي حساب فلوس هنا، ومفيش حقول داخلية (اعتماد · هامش · سعر مورد).
function offerTerms(f, S) {
  const pt = String((f && f.pay_terms) || '').trim();
  const num = (v) => (v == null || v === '' ? null : Number(v));
  return Object.assign(offerExpiry(f, S), {
    code: f.code,
    pay_terms: pt || null,
    pay_terms_i18n: { ar: pt, en: PAY_TERMS_EN[pt] || '' },
    pay_terms_requested: String(f.pay_terms_requested || '').trim() || null,
    pay_terms_requested_i18n: (() => { const v = String(f.pay_terms_requested || '').trim(); const lbl = ({ immediate: 'فوري', advance: 'مقدم', on_delivery: 'بعد التفريغ', credit: 'آجل بعدد أيام', credit30: 'آجل بعدد أيام', installments: 'عربون ١٠٪ · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ' })[v] || v; return { ar: lbl, en: PAY_TERMS_EN[lbl] || '' }; })(),
    credit_days: num(f.credit_days),
    advance_pct: num(f.advance_pct),
    special_terms: String(f.special_terms || ''),
    ins_type: f.ins_type ? String(f.ins_type) : null,
    cargo_value: num(f.cargo_value),
  });
}
// DBOL-LINK-ORDER-TRIP (٢٩ ديسمبر ٢٠٢٦): الاتجاه الناقص — من الطلب/النقلة للبوليصة.
// قبل كده كان فيه اتجاه واحد بس (من البوليصة للطلب والنقلة)؛ رد تفاصيل الطلب والنقلة
// ماكانش بيرجّع رقم البوليصة خالص. دلوقتي كل رد فيه رقمها وحالتها ولينكها.
function bolLinkOf(opCode) {
  const empty = { bol_no: null, bol_version: null, bol_status: null, bol_link: null };
  try {
    const list = require('./bol').listByOp(String(opCode || '')) || [];
    const b = list[0] || null;
    if (!b) return empty;
    return { bol_no: b.bol_no, bol_version: b.version == null ? 1 : b.version, bol_status: b.status || null, bol_link: '/portal/bols/' + b.bol_no };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:824' }); return empty; }
}

function shipment(c, o, kind, perms) {
  const of_ = c.maps.off.get(o.offer) || {}; const d = c.maps.drv.get(o.driver); const st = extStatus(o.status);
  const _oe = offerExpiry(of_, c.S);
  const s = Object.assign(offerExpiry(of_, c.S), { offer: o.offer || null, trucks_needed: of_.trucks_needed ?? null, code: o.code, start_date: o.start_date, project: of_.project || null, from_place: o.from_place || '', from_place_name: placeNameOf(o.from_place), to_place: o.to_place || '', to_place_name: placeNameOf(o.to_place), from_name: placeNameOf(o.from_place), to_name: placeNameOf(o.to_place), cargo: o.cargo || of_.cargo || '', tons: o.tons ?? of_.tons ?? null, status: st, stage: clientIdx(stageNoOf(o)), stage_no: stageNoOf(o), stage_name: CLIENT_STAGE_LIST[clientIdx(stageNoOf(o))] || null, stage_i18n: require('./i18n').statePair(CLIENT_STAGE_LIST[clientIdx(stageNoOf(o))] || ''), status_i18n: require('./i18n').statePair(st), from_place_i18n: placeI18n(o.from_place), to_place_i18n: placeI18n(o.to_place), cancelled: o.status === STG.OP_CANCELED, delivery_date: o.delivery_date || null, on_time: o.on_time || null });
  Object.assign(s, { pickup_from: of_.pickup_from || null, pickup_to: of_.pickup_to || null, client_ref: of_.client_ref || null, deliver_by: of_.deliver_by || null, notify_name: of_.notify_name || null, notify_phone: of_.notify_phone || null, receiver_name: of_.receiver_name || null, receiver_phone: of_.receiver_phone || null, receiver_note: of_.receiver_note || null, weight_kg: of_.weight_kg == null ? null : +of_.weight_kg, pieces: of_.pieces == null ? null : +of_.pieces, pallets: of_.pallets == null ? null : +of_.pallets, parcels: parseJson(of_.parcels), return_leg: parseJson(of_.return_leg) });   // 2026-12-14: المستلم والطرود والراجعة على النقلة
  Object.assign(s, cargoInfo({ cargo: o.cargo || of_.cargo || '', cargo_codes: of_.cargo_codes || o.cargo_codes || '', cargo_type_other: of_.cargo_type_other || '' }));   // نوع البضاعة للعميل/المورد
  // كود + اسم مستخدم للعميل قبل بدء الرحلة، والرقم بيتكشف بعد البدء بس
  s.driver_name = (d && d.name ? String(d.name).trim().split(/\s+/)[0] : '') || o.driver_name || ''; s.driver_code = (d && d.driver_code) || o.driver || ''; s.driver_username = (d && d.display_handle) || '';
  if (kind === 'client') {
    const _st = OA.stateOf(o);
    const _done = ['تم التسليم', 'مقفلة مالياً', 'ملغاة'].includes(String(o.status || ''));
    // TRACK-CLIENT-HIDDEN-FIELDS (قرار محمد ٢٨ ديسمبر — رسالة 282149726): رقم السواق **مش** بيوصل للعميل
    //   خالص، حتى لو الحساب عنده صلاحية driver_phone. التواصل بيتم من محادثة النقلة (مكتوبة/صوتية).
    //   الرقم لسه بيظهر للسواق نفسه وللعمليات.
    s.driver_phone_available = false;
    delete s.driver_phone;   // TRACK-CLIENT-HIDDEN-FIELDS: الحقل نفسه مايتصدّرش للعميل (مش بس قيمته null)
    s.driver_contact_open = (_st === 'accepted' && !_done);
    s.driver_started = (_st === 'accepted');
    s.accept_state = _st;
  }
  if (kind !== 'client') { const _st = OA.stateOf(o); s.accept = { state: _st, label: OA.label(_st), can_act: _st === 'pending_owner' }; }   // المالك يرى ما ينتظر موافقته
  if (kind === 'supplier' || kind === 'owner') s.truck = o.truck;
  Object.assign(s, bolLinkOf(o.code));   // DBOL-LINK-ORDER-TRIP: النقلة ⇒ البوليصة
  // RADAR-PLATE-HIDDEN-UNTIL-AGREED (قرار محمد 282016341): لوحة العربية تظهر للعميل **بعد «تم الاتفاق» بس**.
  // قبل كده الحقل مش موجود خالص (مش null) — والعميل بيشوف الحالة والمرحلة من غير هوية العربية.
  if (kind === 'client') {
    const _agreed = (() => { try { const of2 = o.offer ? c.maps.off.get(String(o.offer)) : null; return String((of2 && of2.status) || '') === STG.OFFER_AGREED; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:853' }); return false; } })();
    if (_agreed) { const t2 = o.truck ? c.maps.trk.get(String(o.truck)) : null; s.plate = (t2 && t2.head_plate) || null; }
  }
  // TRIPS-MOVING-COUNT-CONTRADICTION (٣١ ديسمبر ٢٠٢٦): شاشة التتبع (ويب وتطبيق) كانت بتعرض **اللي بيبعت موقع بس**،
  //   فحساب عنده ١٢ رحلة جارية ومفيش ولا واحدة بعتت موقع كان بيشوف «مفيش رحلات بتتحرك» — تناقض مع قايمة الرحلات.
  //   الحل: كل رحلة جارية ليها track_state، وشاشة التتبع بتعرض الجارية كلها والموقع بيبان للي بيبعت بس.
  if (canMap(kind, perms)) {
    if (ACTIVE.includes(o.status)) {
      const lv = TR.live(o.code, true);
      if (lv) { s.live = lv; s.track_state = (lv.state === 'live') ? 'live' : 'stale'; }
      else s.track_state = 'no_signal';       // جارية ومسندة/بدأت، بس مفيش نقطة موقع — مش «مش بتتحرك»
    } else s.track_state = 'finished';
  }
  // CLIENT-SHIPMENT-EXTRAS (٢٨ ديسمبر ٢٠٢٦ — طلب main لتطبيق العميل): القيم كلها من السيرفر، والتطبيق بيعرضها زي ما هي.
  // ١) سرعة فورية بالكم/س جنب الموقع وعمر التحديث. العمود track_points.speed مخزّن **بالمتر/ثانية** (زي ما الجهاز بيبعت)،
  //    فالتحويل هنا في السيرفر مرة واحدة — مفيش حساب سرعة في التطبيق.
  if (s.live && s.live.speed != null && Number.isFinite(+s.live.speed)) s.live.speed_kmh = Math.round(+s.live.speed * 3.6);
  // ٢) المستحق لحد دلوقتي من العطلة — من dwell.compute (نفس محرك الفاتورة)، مش حساب في التطبيق.
  if (kind === 'client') { try { const _dw = require('./dwell').compute(o); s.dwell_accrued_egp = _dw && _dw.fee_egp != null ? Number(_dw.fee_egp) : 0; s.dwell_state = (_dw && _dw.state) || null; s.dwell_hours = _dw ? _dw.hours : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:871' }); s.dwell_accrued_egp = null; } }
  // ٣) تحذير قبل انتهاء رخصة/تأمين العربية — نفس مصدر شاشة ربط السواق (DOC_STATE/DOC_DAYS) وبنفس الحقول.
  if (kind === 'client' && o.truck) {
    try {
      const _t = c.maps.trk.get(String(o.truck)) || {}; const _al = Number((c.S || {}).alert_days) || 30;
      s.truck = { code: o.truck, plate: s.plate || null, type: _t.type || '', tons: _t.tons ?? null,
        license_exp: _t.head_exp || null, insurance_exp: _t.insurance_exp || null,
        license_status: DOC_STATE(_t.head_exp, _al, c.today), insurance_status: DOC_STATE(_t.insurance_exp, _al, c.today),
        days_left: DOC_DAYS(_t.head_exp, c.today), insurance_days_left: DOC_DAYS(_t.insurance_exp, c.today),
        nearest_exp: _t.nearest_exp || null };
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:881' }); s.truck = null; }
  }
  if (perms.accounts && kind === 'client') Object.assign(s, { currency: o.c_cur, price: o.client_price ?? null, invoiced: o.cinv, paid: o.camt, remaining: o.crem, pay_status: o.cst }, o._kx ? { commission: { currency: o.k_cur, invoiced: o.kinv, paid: o.kamt, remaining: o.krem } } : {});
  // VAT-BREAKDOWN-CLIENT (قرار محمد ٣١ ديسمبر ٢٠٢٦): العميل كان بيشوف «المطلوب» شامل الضريبة من غير ما يشوف إن
  //   منه ضريبة، فكان يدفع «المتبقي» اللي فاكره ويتبقى عليه فرق. عرض بس — من غير أي تغيير في أي حساب.
  if (perms.accounts && kind === 'client') {
    try {
      const _iv = D.db.prepare('SELECT invoice_no,subtotal,vat_rate,vat_amount,total,currency FROM invoices WHERE op_code=? ORDER BY id DESC LIMIT 1').get(o.code);
      if (_iv) s.invoice = { invoice_no: _iv.invoice_no, currency: _iv.currency, subtotal: _iv.subtotal, vat_rate: _iv.vat_rate, vat_amount: _iv.vat_amount, total: _iv.total, paid: o.camt, remaining_total: Math.max(0, Math.round((Number(_iv.total) || 0) - (Number(o.camt) || 0))), note: 'المتبقي شامل الضريبة (' + (_iv.subtotal ?? '') + ' + ضريبة ' + (_iv.vat_amount ?? '') + ')' };
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:890' }); /* مفيش فاتورة = مفيش تفصيل */ }
  }
  if (perms.accounts && kind === 'supplier') Object.assign(s, { currency: o.s_cur, price: o.supplier_price ?? null, invoiced: o.sinv, paid: o.samt, remaining: o.srem, pay_status: o.sst, settle_status: o.settle_status });
  if (kind === 'client' || kind === 'supplier' || kind === 'owner') { const dv = K.detView(o, kind === 'client' ? 'client' : 'supplier', !!perms.accounts && kind !== 'owner'); if (dv) s.det = dv; }
  if (kind !== 'broker') { const cv = K.calcView(o); if (cv) s.calc = cv; }
  if (kind === 'client' || kind === 'supplier') { const rv = require('./rent').partyView(o, kind, !!perms.accounts); if (rv) s.rent = rv; }   // فواتير الإيجار المعتمدة على الرحلة   // طريقة الحساب والكمية (من غير أسعار)
  if (kind === 'supplier') s.pod = o._pod > 0;
  try { s.docs = docsNeed(o, c); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:897' });}
  try { s.entry_permit = require('./entrypermits').ofOp(o.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:898' }); s.entry_permit = null; }   // تصريح الدخول على النقلة
  let cc = []; try { cc = o.custody_confirms ? JSON.parse(o.custody_confirms) : []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:899' });}
  const cuAmt = +(((kind === 'supplier' ? o.s_custody : o.c_custody)) || 0);   // العهدة الفعلية على الرحلة: العلم لوحده كان بيقول «لا» وفي نفس الوقت فيه عهدة مخصومة من الحساب
  const _cv = custodyView(kind, perms, o);   // CUSTODY-PAYER: الدافع والقيمة من مصدر واحد
  Object.assign(s, { has_custody: (require('./statuskeys').isYes(o.has_custody) || cuAmt > 0) ? 'نعم' : 'لا', custody_amount: _cv.amount, custody_payer: _cv.payer, custody_currency: kind === 'supplier' ? o.s_cur : o.c_cur, custody_hint: o.custody_hint ?? null, custody_confirms: Array.isArray(cc) ? cc : [], custody_state: (() => { try { return require('./custodyflow').summary(o.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:902' }); return null; } })(), need_waybill: o.need_waybill || 'لا', waybill_status: o.waybill_status || (require('./statuskeys').isYes(o.need_waybill) ? 'مطلوبة' : 'غير مطلوبة'), load_weight: o.load_weight ?? null, unload_weight: o.unload_weight ?? null, weight_diff: o.weight_diff ?? null });
  if (kind === 'client') { try { s.stages_read = clientStageRead(c, o, perms); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:903' }); } }   // 2687: شاشة المراحل للقراءة
  // 2654 CLIENT-TRIP-CARD-METRICS (قرار محمد ٢٨ ديسمبر): كارت النقلة الجارية للعميل —
  // الوزن الإجمالي · المسافة المقطوعة من الإجمالي · خطة المراحل والمرحلة الحالية.
  // المسافة من العدّاد (مقطوعة فعلًا) مقابل المسافة المتفق عليها — **مش مسافة التسعير**.
  if (kind === 'client') { try { s.card = clientTripCard(c, o); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:907' }); } }

  if (kind === 'client' && o.client_ok) { const t = c.maps.trk.get(o.truck); Object.assign(s, { client_ok: o.client_ok, client_ok_note: o.client_ok_note || '', truck_type: t ? t.type || '' : '', trailer: o.trailer || '', can_decide: perms.approve_truck && require('./statuskeys').keyOf(o.status) === 'in_progress' && o.client_ok !== STG.CLIENT_APPROVED }); }
  return s;
}
// مراحل الرحلة بأوقاتها، من سجل التدقيق
function timeline(code) {
  // 2026-12-14: بأسماء المراحل — أحداث المراحل أولًا، وبعدها تغييرات الحالة التي لم تُسجل كمرحلة بعد
  const out = []; const seen = new Set();
  try { for (const r of SG.view(code)) { if (seen.has(r.name)) continue; seen.add(r.name); out.push({ status: r.name, at: r.event_at, key: 'stage', stage: r.stage, approx: !!r.approx, params: {} }); } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:916' });}
  for (const r of D.db.prepare("SELECT at, action, detail FROM audit WHERE entity='operations' AND code=? ORDER BY id").all(code)) {
    let d = {}; try { d = JSON.parse(r.detail || '{}') || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:918' });}
    const st = r.action === 'create' ? (d.status || 'جاري التنفيذ') : ((r.action === 'update' || r.action === 'op_cancel') && d.status ? d.status : null); if (!st) continue;
    if (String(st) === STG.OP_CANCELED) { if (!seen.has('ملغاة')) { seen.add('ملغاة'); out.push({ status: 'ملغاة', at: r.at, key: 'canceled', params: { status: st } }); } continue; }
    const nm = SG.NAMES[SG.STATUS_STAGE[extStatus(st)] || SG.NUM.CREATE]; if (!nm || seen.has(nm)) continue;
    seen.add(nm); out.push({ status: nm, at: r.at, key: r.action === 'create' ? 'created' : 'status_changed', params: { status: st } });
  }
  try {
    const EV_AR = { driver_accept: 'السائق قبل الرحلة', driver_reject: 'السواق رفض الرحلة', owner_accept: 'المالك وافق على الرحلة', owner_reject: 'المالك رفض الرحلة', accept: 'قبول', reject: 'رفض', pod: 'إثبات تسليم', close: 'إقفال', client_report: 'بلاغ على مرحلة', diversion_request: 'طلب تحويلة', diversion_approve: 'تحويلة معتمدة', diversion_reject: 'تحويلة مرفوضة' };   // WP-09: أحداث التحويلة والبلاغ على المرحلة بأسماء عربية
    for (const r of require('./pflow').listFor({ op: code, limit: 50 })) {
      const lbl = EV_AR[r.kind] || r.kind;
      out.push({ status: lbl, at: r.at, key: 'event', params: { kind: r.kind, role: r.by_role || null } });
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:930' });}
  return out.sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
}
// طلب النقل كما يراه العميل
// بند ٥ (قرار محمد 2026-12-07): فترة سماح الإلغاء الذاتي للعميل ١٠ دقايق من إنشاء الطلب
const CANCEL_MIN = 10;
function cancelInfo(f, c) {
  const no = { can_cancel: false, cancel_left: null };
  // GATES-195/188: مفيش مقارنة نص — مفتاح الحالة + المسند الواحد «فيه رحلة غير ملغاة».
  const _G = require('./gates');
  if (!f || ['cancelled', 'rejected', 'closed', 'approved'].indexOf(require('./statuskeys').resolveStatusKey(f.status).key) >= 0) return no;
  if (c && c.R && Array.isArray(c.R.operations) && _G.hasNonCancelledTrip(c.R.operations.filter(o => o.offer === f.code))) return no;
  // ORDER-DRAFT-LOCKOUT (٣٠ ديسمبر): المسودة قابلة للإلغاء في أي وقت — مفيش نافذة سماح، والزرار لازم يظهر.
  if (require('./statuskeys').resolveStatusKey(f.status).key === 'draft') return { can_cancel: true, cancel_left: '0:00' };
  const t0 = Date.parse(f.created_at || ''); if (!(t0 > 0)) return no;
  const left = t0 + CANCEL_MIN * 60000 - Date.now(); if (!(left > 0)) return no;
  const s = Math.ceil(left / 1000); return { can_cancel: true, cancel_left: Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') };
}
// UJ-CLIENT-15: قرار إلغاء الطلب من تطبيق العميل — نفس قواعد المسار في مكان واحد قابل للاختبار.
// مقفول: مقفول بالفعل (400) · بعد الاتفاق: نسجل الطلب ونبعته للتشغيل (409) · بعد فتح رحلة أو بعد فترة السماح (409).
const LATE_CANCEL_MSG = 'فترة الإلغاء الذاتي انتهت. أرسل لنا على واتساب وسنلغيه لك.';
const AGREEMENT_CANCEL_MSG = 'هذا الطلب وصل إلى مرحلة الاتفاق، فلا يُلغى من التطبيق. سجلنا طلبك وأرسلناه للتشغيل، وسيتواصل معك بالمستحق قبل الإلغاء.';
function cancelRule(o) {
  const x = o || {};
  // GATES-195: القرار كله في gates.clientCanCancel (مفتاح حالة + مسندات الرحلات)، ومفيش مقارنة نص هنا.
  const _G = require('./gates');
  const _trips = Array.isArray(x.trips) ? x.trips : (x.has_open_trip ? [{ status: 'في الطريق' }] : []);
  const _d = _G.clientCanCancel({ status: x.status, accepted_quotes: x.accepted_quotes, agreed: x.agreed === true }, _trips);
  if (!_d.ok) {
    const _reason = _d.code === 'AGREEMENT_REVIEW' ? 'agreement' : _d.code === 'TRIP_STARTED' ? 'trip_open' : _d.code === 'TRIP_DELIVERED' ? 'delivered' : _d.code === 'ALREADY_CLOSED' ? 'closed' : 'unknown';
    const _err = _d.code === 'TRIP_STARTED' || _d.code === 'TRIP_DELIVERED' ? LATE_CANCEL_MSG : _d.message_ar;
    return { ok: false, code: _d.code === 'ALREADY_CLOSED' ? 400 : 409, reason: _reason, cancel_requested: _d.cancel_requested === true, error: _err, gate: _d.code };
  }
  // ORDER-DRAFT-LOCKOUT: المسودة مش مربوطة بنافذة سماح — تتلغي في أي وقت.
  try { if (require('./statuskeys').resolveStatusKey(x.status).key === 'draft') return { ok: true, left_ms: 0, minutes_left: 0 }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:964' });}
  const t0 = Date.parse(x.created_at || ''); const left = t0 > 0 ? t0 + CANCEL_MIN * 60000 - (+x.now || Date.now()) : 0;
  if (!(left > 0)) return { ok: false, code: 409, reason: 'window', error: LATE_CANCEL_MSG };
  return { ok: true, left_ms: left, minutes_left: Math.round(left / 60000) };
}
const REQ_STATE = { 'ناقص بيانات': 'ناقص بيانات', 'جديد': 'جاري التسعير', 'قيد التسعير': 'جاري التسعير', 'مرسل للعميل': 'تم إرسال عرض السعر', 'تفاوض': 'تم إرسال عرض السعر', 'تم الاتفاق': 'تم الاتفاق', 'مرفوض': 'مرفوض', 'ملغي': 'ملغي' };

// UJ-PRICE-03 (١ يناير ٢٠٢٧): فحص «ناقص بيانات» كان بيدوّر على نص البضاعة العربي، والبضاعة بتتخزن كود
// (STEEL) — فشرط أبعاد الحديد ما كانش بيتفعّل أبدًا. الفحص بقى بالكود + اسمه العربي.
function cargoArFor(v) { try { const r = require('./cargotypes').resolve(v); return (String((r && r.ar) || '') + ' ' + String(v == null ? '' : v)).trim(); } catch (e) { return String(v == null ? '' : v); } }
function missingFor(o) {
  const unit = String((o && o.calc) || '').trim(); const isTon = /طن/.test(unit);
  const wt = Number(o && o.weight_kg), tn = Number(o && o.tons);
  const miss = [];
  if (isTon && !(wt > 0) && !(tn > 0)) miss.push('الوزن بالطن');   // 2026-12-07: العدد إثبات تسليم وليس أساس حساب — ولم يعد إجباريًا
  if (/حديد|مهيات/.test(cargoArFor(o && o.cargo)) && !(Number(o && o.cargo_l) > 0 && Number(o && o.cargo_w) > 0 && Number(o && o.cargo_h) > 0)) miss.push('أبعاد البضاعة (طول × عرض × ارتفاع)');
  return miss;
}// أبناء الطلب (2026-12-14 — أمر المالك): كل نقلة بسطورها — كود، حالة، مرحلة، كمية، سعر، فاتورة
// ORDER-BOLS-SCREEN (٢٩ ديسمبر ٢٠٢٦): شاشة الطلب بكل بوالصه.
//   الطلب رقم واحد جوّاه نقلة أو أكتر، وكل نقلة ليها بوليصة واحدة.
//   الشاشة بتعرض أرقام البوالص وحالة كل واحدة، وحالة الطلب بتتجمّع منهم.
//   المصدر واحد: bols على كود كل نقلة (مفيش إدخال مكرر ومفيش جدول وسيط).
const BOL_AGG = { none: 'مفيش بوالص', all_valid: 'كل النقلات ليها بوليصة سارية', partial: 'بعض النقلات ليها بوليصة', canceled: 'كل البوالص ملغية' };
function orderBols(f, c) {
  const code = String((f && f.code) || '').toUpperCase();
  const ops = ((c && c.R && c.R.operations) || []).filter((o) => String(o.offer || '').toUpperCase() === code);
  const B = require('./bol');
  const items = [];
  for (const o of ops) {
    let rows = [];
    try { rows = B.listByOp(o.code) || []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:983' }); rows = []; }
    const b = rows[0] || null;
    items.push({
      op_code: o.code,
      trip_status: o.status || null,
      bol_no: b ? b.bol_no : null,
      bol_version: b ? (b.version == null ? 1 : b.version) : null,
      bol_status: b ? (b.status || null) : null,
      issued_at: b ? (b.issued_at || null) : null,
      link: b ? '/portal/bols/' + b.bol_no : null,
    });
  }
  const live = items.filter((x) => x.trip_status !== 'ملغاة');
  const withBol = live.filter((x) => x.bol_no && x.bol_status !== 'canceled');
  const onlyCanceled = items.length > 0 && items.every((x) => x.bol_status === 'canceled');
  const state = !items.length ? 'none' : onlyCanceled ? 'canceled' : withBol.length === 0 ? 'none' : withBol.length === live.length ? 'all_valid' : 'partial';
  return {
    count: items.length,
    issued: withBol.length,
    missing: live.length - withBol.length,
    state: state,
    state_ar: BOL_AGG[state] || BOL_AGG.none,
    items: items,
  };
}

function reqChildren(f, perms, c) {
  const code = String((f && f.code) || '').toUpperCase();
  const list = (c.R.operations || []).filter((o) => String(o.offer || '').toUpperCase() === code);
  if (!list.length) return [];
  const invBy = new Map();
  try {
    const q = 'SELECT invoice_no,op_code,total,status,issue_date FROM invoices WHERE op_code IN (' + list.map(() => '?').join(',') + ')';
    for (const r of D.db.prepare(q).all(...list.map((o) => o.code))) invBy.set(r.op_code, r);
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1017' }); /* جدول الفواتير غير موجود في قاعدة قديمة */ }
  const seeMoney = !!(perms && perms.accounts);
  return list.sort((a, b) => String(a.start_date || '').localeCompare(String(b.start_date || '')) || (a.id - b.id)).map((o) => {
    const canc = o.status === STG.OP_CANCELED; const st = canc ? 'ملغاة' : extStatus(o.status); const sno = canc ? null : stageNoOf(o); const si = canc ? null : clientIdx(sno);
    const row = { code: o.code, status: st, status_code: canc ? 'CANCELLED' : statusCode(st), stage: si, stage_no: sno, stage_name: canc ? 'ملغاة' : (si != null && si >= 0 ? CLIENT_STAGE_LIST[si] : null), stage_i18n: require('./i18n').statePair(canc ? 'ملغاة' : (si != null && si >= 0 ? CLIENT_STAGE_LIST[si] : '')), cancelled: canc, date: o.start_date || null, delivery_date: o.delivery_date || null, plate: o.plate || '', quantity: o._qc != null ? o._qc : null, unit: (K.calcUnit ? K.calcUnit(o) : '') || 'طن' };
    // CLIENT-TRIP-ODOMETER (بند العميل): العدّاد = المسافة المقطوعة فعلاً من نقاط التتبع —
    // **مش مسافة التسعير**. مسافة التسعير مجمّدة على قيمتها وقت الاتفاق، والاسم هنا بيقول كده.
    row.traveled_km = (() => { try { const _m = require('./track').odometerOf(o.code); return _m && _m.done_km != null ? _m.done_km : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1024' }); return null; } })();
    row.traveled_label = 'مسافة مقطوعة فعلاً (العدّاد) — مش مسافة التسعير';
    // ── إثبات التسليم في قايمة أبناء الطلب (طلب main ٢٨ ديسمبر) ─────────────────────────
    // pod: من stages.deliveryProofOk (POD مرفوع أو بوليصة موقّعة) — نفس الدالة اللي بتستخدمها بوابة التسليم.
    // pod_docs: مستندات الإثبات من attachments (entity=operations · ref_code=النقلة · kind=POD_KIND).
    // received_by: من snapshot البوليصة (bols.receiver_name) — مفيش عمود مستلم على النقلة نفسها، فمفيش عمود جديد.
    row.pod = (() => { try { const r = require('./stages').deliveryProofOk(o.code); return { ok: !!r.ok, via: r.via || null, why: r.why || null }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1030' }); return { ok: false, via: null, why: null }; } })();
    row.pod_docs = (() => { try { return D.db.prepare("SELECT id, name, created_at FROM attachments WHERE entity='operations' AND ref_code=? AND kind=?").all(String(o.code), require('./compute').POD_KIND).map((x) => ({ id: x.id, name: x.name || '', at: x.created_at || null })); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1031' }); return []; } })();
    row.received_by = (() => { try { const b = D.db.prepare('SELECT receiver_name FROM bols WHERE op_code=? ORDER BY id DESC LIMIT 1').get(String(o.code)); return (b && b.receiver_name) ? String(b.receiver_name) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1032' }); return null; } })();
    const inv = invBy.get(o.code) || null;
    if (inv) row.invoice = Object.assign({ no: inv.invoice_no || null, date: inv.issue_date || null, status: inv.status || '' }, seeMoney ? { total: inv.total == null ? null : inv.total } : {});
    if (seeMoney) { const _pr = canc ? null : ((o.client_price != null && o.client_price !== 0) ? o.client_price : ((o.cinv != null && o.cinv !== 0) ? o.cinv : null)); row.price = _pr; }
    Object.assign(row, bolLinkOf(o.code));   // DBOL-LINK-ORDER-TRIP: ابن الطلب ⇒ بوليصته   // النقلة الملغاة ليس لها سعر مستحق // سعر النقلة للعميل — null إن لم يُسجل بعد (وليس صفرًا مضللًا)
    return row;
  });
}
// 2026-12-14 (قرار محمد): نوع البضاعة بند من cargo_types + «أخرى» بخانة حرة
function jsonText(v, max) {   // 2026-12-14: الطرود والراجعة بتتخزن JSON نصي
  if (v == null || v === '') return null;
  let t = typeof v === 'string' ? v.trim() : JSON.stringify(v);
  if (!t) return null;
  try { JSON.parse(t); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1045' }); return null; }
  return t.length > (max || 8000) ? null : t;
}
function parseJson(v) { try { return v ? JSON.parse(v) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1048' }); return null; } }
function normalizeCargo(b, bad) {
  if (b.cargo_type != null && !b.cargo_codes) b.cargo_codes = [String(b.cargo_type).trim()];
  let cc = Array.isArray(b.cargo_codes) ? b.cargo_codes : String(b.cargo_codes || '').split(',');
  cc = [...new Set(cc.map((x) => String(x).trim()).filter(Boolean))];
  if (!cc.length) return false;
  const okm = new Map(D.db.prepare('SELECT code,name_ar FROM cargo_types WHERE active=1').all().map((r) => [r.code, r.name_ar]));
  if (cc.some((c) => !okm.has(c))) throw bad('نوع بضاعة غير معروف. اختر من القائمة.');
  const oth = String(b.cargo_type_other || '').trim().slice(0, 80);
  if (cc.includes('other')) {
    if (!oth) throw bad('اخترت «أخرى» — اكتب نوع البضاعة في الخانة الحرة.');
    b.cargo_type_other = oth; b.cargo = oth;
  } else {
    b.cargo_type_other = null;
    if (!String(b.cargo || '').trim()) b.cargo = cc.map((c) => okm.get(c)).filter(Boolean).join('، ').slice(0, 200);
  }
  // CARGO-FREE-TEXT: النص الحر بيتوحّد على اسم النوع الرسمي لو بيطابقه
  try {
    const _names = D.db.prepare('SELECT code,name_ar FROM cargo_types WHERE active=1').all();
    if (b.cargo_type_other) b.cargo_type_other = require('./cargotext').canonical(b.cargo_type_other, _names) || b.cargo_type_other;
    b.cargo = require('./cargotext').canonical(b.cargo, _names) || b.cargo;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1069' });}
  b.cargo_codes = cc.join(',');
  return true;
}
function cargoInfo(f) {
  const codes = String(f.cargo_codes || '').split(',').map((x) => x.trim()).filter(Boolean);
  const other = String(f.cargo_type_other || '').trim();
  let code = codes[0] || null; if (!code && other) code = 'other';
  let label = '', labelEn = '';
  if (code === 'other') { label = other || String(f.cargo || '').trim() || 'أخرى'; labelEn = ''; }
  else if (code) { try { const r = D.db.prepare('SELECT name_ar, name_en FROM cargo_types WHERE code=?').get(code); label = r ? r.name_ar : code; labelEn = (r && r.name_en) ? r.name_en : ''; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1079' }); label = code; } }
  else { label = String(f.cargo || '').trim(); try { const r2 = D.db.prepare('SELECT name_en FROM cargo_types WHERE name_ar=? AND active=1').get(label); labelEn = (r2 && r2.name_en) ? r2.name_en : ''; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1080' }); labelEn = ''; } }   // 2026-12-17: صفوف قديمة بنص حر — بنطابق النص العربي على قاموس cargo_types
  // 2026-12-17 (قرار محمد): وصف البضاعة بلغتين — التطبيق يختار، والنص الحر مالوش مقابل إنجليزي فبيرجع فاضي.
  return { cargo_type: code, cargo_type_other: other || null, cargo_type_label: label || null, cargo_type_label_en: labelEn || null };
}
// 2026-12-17 (قرار محمد): «الطلب اتسعّر» بتعريف واحد للسيرفر — نفس تعريف التطبيق (portal_service.dart → priced) + سعر الشركة
function isPriced(f) {
  if (Number(f.price || 0) > 0) return true;
  if (Number(f.counter_price || 0) > 0) return true;
  if (['accepted', 'counter'].includes(String(f.pricing_state || '').trim().toLowerCase())) return true;
  if (String(f.status || '').trim() === STG.OFFER_AGREED) return true;
  try {
    const q = D.db.prepare('SELECT count(*) c FROM supplier_quotes WHERE offer=? AND price IS NOT NULL AND price > 0 AND status NOT IN (?,?,?)').get(f.code, require('./terms').T.QUOTE_CANCELED, require('./terms').T.QUOTE_EXCUSED, require('./terms').T.QUOTE_UNPICKED);
    if (q && q.c > 0) return true;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1093' });}
  return false;
}
function requestView(f, perms, c, owner) {
  const _S = (c && c.S) || (() => { try { return D.getSettings() || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1097' }); return {}; } })();
  // CANCEL-STATUS-STILL-NEW (١ يناير ٢٠٢٧): حالة الاعتماد كانت بتغلب حالة الإلغاء، فطلب ملغي بانتظار الموافقة
  //   كان بيتعرض «بانتظار موافقة الشركة». الإلغاء بيغلب أي حالة اعتماد.
  const _skW = require('./statuskeys').resolveStatusKey(f.status).key;
  const st = _skW === 'cancelled' ? (REQ_STATE[f.status] || f.status) : f.status === STG.OFFER_DRAFT ? STG.OFFER_DRAFT : f.approval === AP.PENDING ? 'بانتظار موافقة الشركة' : f.approval === AP.NO ? 'مرفوض' : (REQ_STATE[f.status] || f.status);   // 2026-12-06: المسودة حالتها مسودة وليست بانتظار الموافقة
  const r = Object.assign(offerExpiry(f, _S), { code: f.code, parent_offer: f.parent_offer || null, is_addon: !!f.parent_offer, status: f.status, date: f.date, from_place: f.from_place || '', from_place_name: placeNameOf(f.from_place), to_place: f.to_place || '', to_place_name: placeNameOf(f.to_place), from_name: placeNameOf(f.from_place), to_name: placeNameOf(f.to_place), from_place_i18n: placeI18n(f.from_place), to_place_i18n: placeI18n(f.to_place), cargo: f.cargo || '', insurance_type: f.ins_type || null, cargo_value: f.cargo_value == null ? null : +f.cargo_value, trip_type: f.trip_type || '', truck_type: f.truck_type || '', tons: f.tons ?? null, trucks_needed: f.trucks_needed ?? null, pickup_mode: f.pickup_mode || 'حجز الآن', pickup_at: f.pickup_at || null, max_load: f.max_load ?? null, project: f.project || null, calc: f.calc || null, country: f.country || null, customs_port: f.customs_port || null, from_lat: f.from_lat ?? null, from_lng: f.from_lng ?? null, to_lat: f.to_lat ?? null, to_lng: f.to_lng ?? null, from_desc: f.from_desc || null, to_desc: f.to_desc || null, distance_km: f.distance_km ?? null, distance_kind: f.distance_kind || null, truck_desc: f.truck_desc || null, cargo_codes: f.cargo_codes || null, trip_days: f.trip_days ?? null, det_on: f.det_on || null, det_rate: f.det_rate == null ? null : +f.det_rate, det_free_load: f.det_free_load == null ? null : +f.det_free_load, det_free_unload: f.det_free_unload == null ? null : +f.det_free_unload, det_bearer: f.det_bearer || null, special_terms: f.special_terms || null, installment_count: f.installment_count == null ? null : +f.installment_count, pricing_state: f.pricing_state || null, counter_price: f.counter_price ?? null, price_hint: f.price_hint ?? null, safety_tools: f.safety_tools, cargo_safety: f.cargo_safety || null || null, permit: f.permit_req ? { req: f.permit_req, type: f.permit_type || null, no: f.permit_no || null, exp: f.permit_exp || null, cargo_auth: f.permit_cargo_auth || null } : null, state: st, state_i18n: require('./i18n').statePair(st), note: f.approval === AP.NO ? (f.approval_note || '') : (['مرفوض', 'ملغي'].includes(f.status) ? f.reason || '' : ''), trips: f.ops_count || 0, currency: K.curOf(f.currency), approval: f.approval || null, approved_at: f.approval_at || null,
    receiver_name: f.receiver_name || null, receiver_phone: f.receiver_phone || null, receiver_note: f.receiver_note || null,
    pickup_from: f.pickup_from || null, pickup_to: f.pickup_to || null, client_ref: f.client_ref || null, deliver_by: f.deliver_by || null, notify_name: f.notify_name || null, notify_phone: f.notify_phone || null,
    weight_kg: f.weight_kg == null ? null : +f.weight_kg, pieces: f.pieces == null ? null : +f.pieces, pallets: f.pallets == null ? null : +f.pallets,
    parcels: parseJson(f.parcels), return_leg: parseJson(f.return_leg),
    stops: parseJson(f.stops) || null, container_no: f.container_no || null, container_type: f.container_type || null, container_weight: f.container_weight == null ? null : +f.container_weight,
    attachments: (() => { try { return D.db.prepare('SELECT id,name,mime,size FROM attachments WHERE entity=? AND ref_code=? AND kind=? ORDER BY id').all('offers', f.code, require('./terms').T.ATTACH_OFFER_DOCS).map(a => ({ id: a.id, name: a.name, mime: a.mime, size: a.size })); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1105' }); return []; } })() }, cargoInfo(f));   // EX-125: العميل يرى أن طلبه اعتمد (ومتى) — ومرحلة «تم النشر» لا تختلط بـ«جاري التسعير»
  // CLIENT-FIELDS-NOT-ECHOED (أمر main ١ يناير ٢٠٢٧): ٣١ حقل عميل كان بيتخزن ويرجع غايب من رد الطلب —
  //   العميل بيدخله ومابيشوفهوش تاني، وprice_basis بيغيّر اللي بيدفعه. الحقول الداخلية (price_accepted ·
  //   terms_ack · credit_kind) مش بتترجع عن قصد: مش حقول عرض، وبعضها قرار سيرفر.
  Object.assign(r, {
    det_declared: f.det_declared || null, price_basis: f.price_basis || null, unload_papers: f.unload_papers || null, unload_papers_addr: f.unload_papers_addr || null,
    need_waybill: f.need_waybill || null, ins_type: f.ins_type || null, cargo_value: f.cargo_value == null ? null : +f.cargo_value,
    hazardous: f.hazardous || null, temp_req: f.temp_req || null, notes: f.notes || null, pay_notes: f.pay_notes || null,
    pay_due_date: f.pay_due_date || null, qty_plan: f.qty_plan || null, trailer_len: f.trailer_len == null ? null : +f.trailer_len,
    weigh_tol: f.weigh_tol == null ? null : +f.weigh_tol, excl_items: f.excl_items || null, customs_bearer: f.customs_bearer || null,
    expense_bearer: f.expense_bearer || null, has_custody: f.has_custody || null, cargo_type_other: f.cargo_type_other || null,
    cargo_l: f.cargo_l == null ? null : +f.cargo_l, cargo_w: f.cargo_w == null ? null : +f.cargo_w, cargo_h: f.cargo_h == null ? null : +f.cargo_h,
    cargo_overhang: f.cargo_overhang || null, unload_papers_ok: !!f.unload_papers,
  });
  // price-own (2026-12-10): سعر الطلب يظهر لصاحب الطلب نفسه — وصلاحية accounts تمنع أموال غيره، وليس أمواله
  if (perms.accounts && require('./pricevis').visibleToClient(f)) r.price = f.price ?? null;
  { const _pm = String(f.pay_method || '').trim(), _pt = String(f.pay_terms || '').trim(), _apRaw = (f.advance_pct == null || f.advance_pct === '') ? null : Number(f.advance_pct);
    const _ptLabel = ({ immediate: 'فوري', advance: 'مقدم', on_delivery: 'بعد التفريغ', credit: 'آجل بعدد أيام' })[_pt] || _pt || null;
    if (_pm || _pt || _apRaw != null) r.pay = { method: _pm || null, terms: _pt || null, terms_label: _ptLabel, terms_i18n: pairI18n(PAY_TERMS_EN, _ptLabel), advance_pct: Number.isFinite(_apRaw) ? _apRaw : null, installment_count: f.installment_count == null ? null : +f.installment_count };
    const _ptr = String(f.pay_terms_requested || '').trim();   // WIZ-PAY-REQUESTED: اللي العميل طلبه — عرض بس، مش قيمة ملزمة
    if (_ptr) { r.pay = r.pay || {}; const _lbl = ({ immediate: 'فوري', advance: 'مقدم', on_delivery: 'بعد التفريغ', credit: 'آجل بعدد أيام', credit30: 'آجل بعدد أيام', installments: 'عربون ١٠٪ · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ' })[_ptr] || _ptr; r.pay.requested = _ptr; r.pay.requested_label = _lbl; } }   // PH-PAYLINE: طريقة السداد في تفاصيل الطلب
  // EX-110 (بند فلوس ٩): السعر الاسترشادي اللي حدده التشغيل — العميل بيشوفه ومش بيعدّله.
  if (f.indicative_price != null) r.indicative = { price: Number(f.indicative_price), note: f.indicative_note || null, at: f.indicative_at || null };
  if (f.det_terms) r.det = { terms: f.det_terms, rate: 'price' in r ? f.det_rate ?? null : null };
  if (f.calc_terms) r.calc = { terms: f.calc_terms, label: f.calc_terms, unit: K.calcUnit(f), unit_price: 'price' in r && K.calcBasis(f) ? f.unit_price ?? null : null };   // طريقة الحساب: البند للكل، وسعر الوحدة لمن يرى السعر   // بند العطلات: الشرط للكل، وسعر اليوم لمن يرى السعر
  // الطلب منشور للموردين: العميل يشوف العروض بسعر العميل ويختار
  // state-agreed (2026-12-10): override السوق يعمل على الطلبات التي ما زالت تُسعّر — وطلب «تم الاتفاق» تبقى حالته الحقيقية كما هي
  if (c && perms.offers && ![STG.OFFER_REJECTED, STG.OFFER_CANCELED].includes(f.status)) { const m = require('./quotes').forClient(c, f, D.now()); if (m) { r.market = m; if (m.chosen > 0 && require('./statuskeys').isApproved(f.status)) r.state = m.left > 0 ? 'اتفق جزئيًا — ناقص ' + m.left + ' شاحنة' : 'محجوز'; else if (m.left > 0 && require('./statuskeys').isApproved(f.status) && f.approval !== AP.PENDING && f.approval !== AP.NO) r.state = m.offers.some(o => o.can_choose) ? 'اختار من العروض' : 'بنجمع لك عروض'; } }   // عرض حُجز = الحالة «محجوز» وليس «مستني عروض»
  { const _ops = (c.R.operations || []).filter((o) => String(o.offer || '').toUpperCase() === String(f.code || '').toUpperCase()); r.trips = _ops.filter((o) => o.status !== STG.OP_CANCELED).length; r.trips_total = _ops.length; }   // 2026-12-14 (أمر المالك): trips = النقلات الحية بس، والملغاة بتظهر في children بحالة «ملغاة»
  r.children = reqChildren(f, perms, c);   // أبناء الطلب: كل نقلة بسطورها (كود/حالة/مرحلة/كمية/سعر/فاتورة)
  try { r.bols = orderBols(f, c); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1122' }); r.bols = null; }   // ORDER-BOLS-SCREEN: كل بوالص الطلب وحالتها المجمّعة
  Object.assign(r, cancelInfo(f, c));   // بند ٥: هل الطلب ما زال في فترة السماح؟
  // CANCEL-STATUS-STILL-NEW / ORDER-PAGE-HIDES-CANCELLATION (١ يناير ٢٠٢٧): الرد مكنش فيه `cancelled`
  //   ولا `reason` خالص — فصفحة الطلب فضلت «بانتظار موافقة الشركة» والكارت عرض سبب الإلغاء كأنه الحالة.
  //   الحالة من مصدرها الواحد (statuskeys)، والسبب ووقت الإلغاء بيوصلوا للعميل.
  { const _ck = require('./statuskeys').resolveStatusKey(f.status).key;
    r.cancelled = (_ck === 'cancelled');
    if (r.cancelled) { r.cancel_reason = f.reason || null; r.cancelled_at = f.cancelled_at || f.updated_at || null; } }
  return r;
}
// شروط الوكيل (WP-01 / UJ-AGENT-09): الوكيل بيطلب كعميل، لكن شروطه من سجل الوكيل مش شروط العميل الائتمانية.
function agentTermsOf(partyCode) {
  try {
    const code = String(partyCode || '');
    if (!code) return null;
    const a = D.db.prepare('SELECT code,name,status,reg_fee,trip_pct FROM agents WHERE own_party=? OR code=? ORDER BY (status=?) DESC, id LIMIT 1').get(code, code, STG.PARTY_ACTIVE);
    if (!a) return null;
    return { kind: 'agent', role: 'agent', agent: a.code, name: a.name || a.code, trip_pct: +a.trip_pct || 0, reg_fee: +a.reg_fee || 0, pay_basis: 'per_trip', credit: false, trusted_required: false, note: 'الوكيل بيطلب بشرطه: عمولته على النقلات المنفذة، ومفيش آجل على طلبه.' };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1134' }); return null; }
}
// CLIENT-OWN-STATEMENT-403 (٢ يناير ٢٠٢٧): صاحب الحساب كان بياخد ٤٠٣ على كشفه هو.
//   صلاحية «الحسابات والأسعار» (MONEY-EXPLICIT، ١ يناير) بتحكم بيانات غيره/موظفيه؛ كشفه هو مسار
//   الملكية (OWN-SCOPE-MONEY، ٢٩ ديسمبر). الكشف بيقرا طرف الحساب نفسه بس — مفيش توسيع هنا.
const ownStatementOk = (xs) => !!(xs && xs.perms && (xs.perms.accounts === true || (xs.perms.owner === true && xs.perms.member !== true)));

function context(u) { const c = K.computeAll(); let _ap = u.party; let _role = null; try { const _PR = require('./partyroles'); _ap = _PR.activeParty(u) || u.party; _role = _PR.activeRole(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1136' });} const p = c.maps.par.get(_ap); if (!p) { const _pc = String(u.party || '').trim(); if (_pc) throw Object.assign(new Error('حسابك مش مربوط بطرف في النظام (كود ' + _pc + ') — كلّم الدعم عشان يظبطوا الحساب.'), { status: 409, extra: { code: 'ACCOUNT_NOT_LINKED', party: _pc } }); return null; } const _perms = permsOf(u, _role);
  // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): عضو الفريق بياخد كمان اللي المالك فوّضه صراحة (ownerdelegation).
  // owner (صاحب الحساب) ما بيتغيّرش — التفويض بيوسّع العضو في حدود دوره، مش بيخلّيه صاحب حساب.
  try { const _OD = require('./ownerdelegation'); for (const _k of _OD.accountKeys(u)) _perms[_k] = true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1139' });}
  return { c, p, kind: kindOf(p), role: _role || kindOf(p), perms: _perms }; }

// 2684 CLIENT-HOME-TRACKING-SCOPE (قرار محمد ٢٨ ديسمبر): التتبع في الشاشة الرئيسية للعميل —
// نطاق تلاتة (عربية / طلب / الكل) + **٥ حالات** للتتبع. القراءة من `track.live` (نفس مصدر الخريطة)
// وحالة النقلة من نفس مصدر باقي الشاشات. مفيش لوحة عربية قبل «تم الاتفاق»، ومفيش تليفون سواق.
const TRACK_STATES = {
  live: 'إشارة حية',
  stale: 'إشارة قديمة',
  no_signal: 'مفيش إشارة',
  not_started: 'لسه ما بدأتش',
  finished: 'خلصت',
};
const TRACK_SCOPES = ['truck', 'request', 'all'];
function clientHomeTracking(c, partyCode, opts) {
  const x = opts || {};
  const scope = TRACK_SCOPES.includes(String(x.scope)) ? String(x.scope) : 'all';
  const want = String(x.code || '').trim().toUpperCase();
  const ops = mineOps(c, partyCode, 'client');
  const counts = { live: 0, stale: 0, no_signal: 0, not_started: 0, finished: 0 };
  const items = [];
  for (const o of ops) {
    const of_ = (c && c.maps && c.maps.off.get(o.offer)) || {};
    const agreed = String(of_.status || '') === STG.OFFER_AGREED;
    const plate = agreed && o.truck ? ((c.maps.trk.get(String(o.truck)) || {}).head_plate || null) : null;   // RADAR-PLATE-HIDDEN-UNTIL-AGREED
    const isActive = ACTIVE.includes(String(o.status || ''));
    let st = 'finished';
    if (isActive) {
      let lv = null; try { lv = TR.live(o.code, true); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1167' }); lv = null; }
      if (!lv) st = (o.driver || o.truck || o.accept_state) ? 'no_signal' : 'not_started';
      else st = (lv.state === 'live') ? 'live' : 'stale';
    }
    // النطاق: عربية = عربية محددة · طلب = طلب محدد · الكل = كل النقلات
    if (scope === 'truck' && want && String(o.truck || '').toUpperCase() !== want) continue;
    if (scope === 'request' && want && String(o.offer || '').toUpperCase() !== want) continue;
    counts[st] = (counts[st] || 0) + 1;
    const it = { code: o.code, offer: o.offer || null, state: st, state_label: TRACK_STATES[st], truck_plate: plate };
    if (st === 'live' || st === 'stale') { try { const lv = TR.live(o.code, true); if (lv) { it.lat = lv.lat; it.lng = lv.lng; it.at = lv.at; it.age_min = lv.age_min; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1176' }); } }
    items.push(it);
  }
  const order = ['live', 'stale', 'no_signal', 'not_started', 'finished'];
  const state = order.find((k) => counts[k] > 0) || 'not_started';
  return { scope, scopes: TRACK_SCOPES, states: order.map((k) => ({ key: k, label: TRACK_STATES[k] })), state, state_label: TRACK_STATES[state], counts, items: items.slice(0, 100) };
}
function home(u, q) {
  const x = context(u); if (!x) return null; const { c, p, kind, perms } = x; const S = c.S; const _scope = projectScopeOf(u); const ops = scopeOps(c, u, mineOps(c, p.code, kind)); const month = c.today.slice(0, 7); const mineTruck = require('./linking').ownerTruckSet(p.code);
  const _RV = (() => { try { return require('./partyroles').view(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1185' }); return { active_party: p.code, roles: [] }; } })();
  // PENDING-REVIEW-BANNER (٢٩ ديسمبر ٢٠٢٦، قرار محمد): الحساب اللي بانتظار المراجعة يقدر يطلب،
  //   بس لازم يشوف إنه لسه تحت المراجعة. العلم بيتحسب من الطرف نفسه (approval) — مفيش كتابة.
  // SIGNUP-EMAIL-RULES (٢٩ ديسمبر ٢٠٢٦): «بانتظار المراجعة» مش معناها واحد لكل الحسابات —
  //   اللي سجّل بإيميل بيكمّل طلبه الأول، واللي من غير إيميل مستني اعتماد الشركة. الشاشة لازم تقول الحقيقة.
  const _needsApproval = (() => { try { return require('./onboard').needsApprovalBeforeOrder(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1190' }); return false; } })();
  // PENDING-REVIEW-LIVE (١ يناير ٢٠٢٧): الحقل ده قرار بيخفي طلبات ويقلق عميل — بيقرا صف الطرف حي
  //   من الجدول مش من الكاش (الكاش بيبقى قديم لو حد عدّل بـSQL مباشر).
  const _liveApproval = (() => { try { const r = D.db.prepare('SELECT approval FROM parties WHERE code=?').get(String(p.code)); return String((r && r.approval) || ''); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1224' }); return String(p.approval || ''); } })();
  const _pendingReview = _liveApproval === 'بانتظار الموافقة' || _needsApproval;
  const _pendingMsg = _needsApproval
    ? 'حسابك مستني اعتماد الشركة قبل أول طلب — لأنك سجّلت من غير إيميل. هنكلّمك على الرقم اللي سجّلت بيه لما يتم الاعتماد، ومش محتاج تعمل حاجة.'
    : (_pendingReview ? 'حسابك تحت المراجعة — تقدر تعمل طلبك الأول، والموافقة بتوصل قريب.' : null);
  const out = { pending_review: _pendingReview, pending_review_msg: _pendingMsg, needs_approval: _needsApproval,
    party: { code: p.code, name: p.name, name_en: (p.name_en || p.name || ''), type: p.type }, kind, party_role: x.role, role_label: (() => { try { return require('./partyroles').ROLE_LABELS[x.role] || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1196' }); return null; } })(), active_party: _RV.active_party, roles: _RV.roles, perms, company: { name: S.company_name, whatsapp: S.emergency_whatsapp || '' }, settings: { unload_papers_required: S.unload_papers_required !== false, unload_papers_courier_cost: Number(String(S.unload_papers_courier_cost || 0).toString().replace(/[^0-9.]/g, '')) || 0, cancel_whatsapp: S.cancel_whatsapp || '', emergency_whatsapp: S.emergency_whatsapp || S.company_phone || '', eta_factor: Number(String(S.eta_factor || '').replace('%','')) || 2.5, expense_per_km: Number(String(S.expense_per_km || '').replace('%','')) || 0, unit_weight_ton: Number(String(S.unit_weight_ton || '').replace('%','')) || null },   // بند ٥: رقم واتساب الإلغاء من الإعدادات (ولو مش متسجل بنستخدم رقم الشركة)
    tenders: (kind === 'client' ? (() => { try { return require('./clienttenders').tab(p.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1197' }); return { available: true, open_count: 0, late_count: 0 }; } })() : undefined),
    // CLIENT-WALLET: علامة المحفظة في الرئيسية — رصيد المتاح وطلبات الشحن المعلّقة (قراءة بس)
    wallet: (kind === 'client' ? (() => { try { return require('./clientwallet').tab(p.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1199' }); return { available: false, balance: null, pending_topup: null, currency: 'جنيه' }; } })() : undefined),
    tracking: (kind === 'client' ? (() => { try { return clientHomeTracking(c, p.code, { scope: q && q.get ? q.get('track_scope') : null, code: q && q.get ? q.get('track_code') : null }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1200' }); return null; } })() : undefined),
    summary: { total: ops.length, need_ok: kind === 'client' && perms.approve_truck ? ops.filter(o => require('./statuskeys').keyOf(o.status) === 'in_progress' && o.client_ok && o.client_ok !== STG.CLIENT_APPROVED).length : 0, active: ops.filter(o => ACTIVE.includes(o.status)).length, delivered_month: ops.filter(o => ['تم التسليم', 'مقفلة مالياً'].includes(o.status) && (o.delivery_date || '').startsWith(month)).length, weight_alerts: ops.filter(o => o.weight_diff != null && o.weight_diff > 0).length },
    // DOCS-MISSING (٢٨ ديسمبر ٢٠٢٦ — أمر main): كل شحنة بتيجي ومعاها مستنداتها الناقصة،
    // عشان تطبيق العميل يبني «مستندات ناقصة» من غير نداء لكل رحلة. حساب واحد على السيرفر،
    // والنتيجة متكاشة لكل عربية جوه نفس الطلب (نقلات كتير بنفس العربية = حساب واحد).
    shipments: (() => {
      const _ds = (() => { try { return require('./docscore'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1206' }); return null; } })();
      const _cache = new Map();
      const _docsOf = (truck) => {
        if (!_ds || !truck) return { codes: [], ar: [], ready: null };
        const k = String(truck);
        if (_cache.has(k)) return _cache.get(k);
        let v = { codes: [], ar: [], ready: null };
        try { const cc = _ds.compute('trucks', k); if (cc) v = { codes: cc.missing_codes || [], ar: cc.missing || [], ready: !!cc.ready }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1213' }); }
        _cache.set(k, v); return v;
      };
      return ops.slice(0, 150).map(o => {
        const s = shipment(c, o, kind, perms);
        if (s.live) { try { s.path = TR.pathOf(o.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1218' }); s.path = []; } }
        const dm = _docsOf(o.truck);
        s.docs_missing = dm.codes;          // أكواد المستندات الناقصة (فاضية = مكتملة)
        s.docs_missing_ar = dm.ar;          // نفس النواقص بالعربي للتوافق مع الشاشات القديمة
        s.docs_ready = dm.ready;            // null = مفيش عربية مسندة لسه
        return s;
      });
    })() };   // 2026-12-08: خط سير كل عربية على خريطة العميل
  // 2026-12-15 (قرار محمد): إعدادات البيانة تبان في البوابة — التطبيق يعرضها من غير ما يكتبها بإيده
  // DOCS-MISSING (٢٨ ديسمبر ٢٠٢٦ — أمر main): نواقص مستندات الحساب على الرد نفسه.
  try {
    const _pds = require('./docscore').partyScoreOf(p.code);
    out.account_docs_missing = (_pds && _pds.missing_codes) || [];
    out.account_docs_missing_ar = (_pds && _pds.missing) || [];
    out.account_docs_pct = _pds ? _pds.pct : null;
    // PARTY-VERIFICATION-PERCENT (٢٨ ديسمبر ٢٠٢٦): النسبة لكل **حساب** (مش عربية) + حالة الإعفاء من الديبوزيت.
    // القاعدة موجودة ومقررة في docscore.partyScore: فئة «شركة» + ١٠٠٪ بس. الواجهة بتعرضها، مابتحسبهاش.
    out.account_docs_total = _pds ? _pds.total : null;
    out.account_docs_done = _pds ? _pds.done : null;
    out.account_docs_group = _pds ? _pds.group : null;
    out.account_docs_exempt = _pds ? !!_pds.exempt : false;
    out.account_docs_exempt_reason = _pds ? String(_pds.exempt_reason || '') : '';
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1240' }); out.account_docs_missing = []; out.account_docs_missing_ar = []; out.account_docs_pct = null; out.account_docs_exempt = false; out.account_docs_exempt_reason = ''; }
  out.dwell = { free_load_hours: (S.free_load_hours == null ? 6 : Number(S.free_load_hours)), free_unload_hours: (S.free_unload_hours == null ? 6 : Number(S.free_unload_hours)), dwell_hour_fee_egp: (S.dwell_hour_fee_egp == null ? 500 : Number(S.dwell_hour_fee_egp)), dwell_fee_scope: (S.dwell_fee_scope || 'per_truck'), dwell_block_hours: (S.dwell_block_hours == null ? 6 : Number(S.dwell_block_hours)), dwell_block_fee_egp: (S.dwell_block_fee_egp == null ? 500 : Number(S.dwell_block_fee_egp)) };
  if (kind === 'owner') { try { out.agents = D.db.prepare('SELECT code,name,name_ar,status,area,track FROM agents WHERE status=? ORDER BY code').all(STG.PARTY_ACTIVE).map((a) => ({ code: a.code, name: a.name_ar || a.name || a.code, status: a.status, area: a.area || '', track: a.track || '' })); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1242' }); out.agents = []; } }
  if (perms.accounts) out.account = { currency: K.BASE, fx: (p._fx || []).map(x => ({ cur: x.cur, invoiced: x.invoiced, paid: x.paid, balance: x.balance, overdue: x.overdue, pending: x.pending ?? null })), invoiced: p.invoiced, paid: p.paid, balance: p.balance, overdue: p.overdue, pending: p.pending ?? null, direction: kind === 'client' ? 'المستحق عليك للشركة' : 'المستحق لك على الشركة', direction_i18n: pairI18n(DIRECTION_EN, kind === 'client' ? 'المستحق عليك للشركة' : 'المستحق لك على الشركة'), credit_days: p.credit_days ?? null };
  if (kind === 'owner' && perms.accounts) {
    try {
      const PA = require('./partneracct');
      const sc = PA.scopeFor({ id: u.id, role: u.role, party: p.code }, null);
      const tt = PA.totalsOf(PA.buildLines(sc).lines);
      const b0 = tt.find(x => x.cur === K.BASE) || { due: 0, paid: 0, balance: 0, pending: 0, ops: 0 };
      out.account = { currency: K.BASE, fx: tt.filter(x => x.cur !== K.BASE).map(x => ({ cur: x.cur, invoiced: x.due, paid: x.paid, balance: x.balance, overdue: 0, pending: x.pending })), invoiced: b0.due, paid: b0.paid, balance: b0.balance, overdue: 0, pending: b0.pending, direction: 'المستحق لك على الشركة', credit_days: null, basis: 'truck_ownership', ops: b0.ops };
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1251' });}
  }
  if (kind === 'supplier' || kind === 'owner') out.trucks = c.R.trucks.filter(t => kind === 'supplier' ? t.supplier === p.code : mineTruck.has(t.code)).map(t => {
    const tl = t.trailer ? c.maps.trl.get(t.trailer) : null;
    let docs = []; try { docs = D.db.prepare("SELECT id,kind,name,mime,size,created_at FROM attachments WHERE entity='trucks' AND ref_code=? ORDER BY id DESC").all(t.code).map(a => ({ id: a.id, kind: a.kind || '', name: a.name || '', mime: a.mime || '', size: a.size || 0, created_at: a.created_at })); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1255' }); docs = []; }
    const myOps = ops.filter(o => o.truck === t.code);
    const trips = myOps.slice(0, 5).map(o => ({ code: o.code, date: o.date, from: o.from_place || '', from_name: placeNameOf(o.from_place), to: o.to_place || '', to_name: placeNameOf(o.to_place), status: o.status || '', status_i18n: require('./i18n').statePair(o.status || ''), from_place_i18n: placeI18n(o.from_place), to_place_i18n: placeI18n(o.to_place) }));
    return { code: t.code, head_plate: t.head_plate, trailer_plate: t.trailer_plate || '', trailer: tl ? { code: tl.code, plate: tl.plate, type: tl.type || '', license_exp: tl.license_exp || null, license_status: tl.license_status || '', days_left: tl.days_left == null ? null : tl.days_left } : null,
      type: t.type, body_type: t.body_type || '', tons: t.tons == null ? null : t.tons, brand: t.brand || '', model: t.model || '', year: t.year == null ? null : t.year,
      license_owner_name: t.license_owner_name || '', traffic_dept: t.traffic_dept || '', license_start: t.license_start || null, poa_state: t.poa_state || '', axles: t.axles == null ? null : t.axles, len_m: t.len_m == null ? null : t.len_m, cool_brand: t.cool_brand || '', cool_no: t.cool_no || '',
      work_areas: (() => { try { const a = JSON.parse(t.work_areas || '[]'); return Array.isArray(a) ? a : []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1261' }); return []; } })(), safety: (() => { try { const o = JSON.parse(t.safety || '{}'); return o && typeof o === 'object' ? o : {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1261' }); return {}; } })(),
      status: t.status, license_status: t.license_status, head_exp: t.head_exp || null, insurance_exp: t.insurance_exp || null, nearest_exp: t.nearest_exp, days_left: t.days_left, approval: t.approval, approval_note: t.approval_note || '',
      supplier_name: t.supplier_name || '', notes: t.notes || '', docs, trips, trips_count: myOps.length,
      expenses: (() => { try {
        const ex = (c.R.expenses || []).filter(e => e.truck === t.code).sort((a, b2) => String(b2.date || '').localeCompare(String(a.date || '')));
        const codes = ex.slice(0, 60).map(e => e.code);
        let withProof = new Map();
        if (codes.length) { try { for (const r of D.db.prepare("SELECT id, ref_code FROM attachments WHERE entity='expenses' AND ref_code IN (" + codes.map(() => '?').join(',') + ") ORDER BY id").all(...codes)) withProof.set(r.ref_code, r.id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1268' }); withProof = new Map(); } }
        const mon = c.today.slice(0, 7);
        return { rows: ex.slice(0, 40).map(e => ({ code: e.code, date: e.date || null, category: e.category || '', amount: e.amount == null ? null : e.amount, details: e.details || '', status: e.status || '', method: e.method || '', proof_id: withProof.get(e.code) || null })), month_total: ex.filter(e => String(e.date || '').startsWith(mon)).reduce((a, e) => a + (+e.amount || 0), 0), total: ex.reduce((a, e) => a + (+e.amount || 0), 0), count: ex.length };
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1271' }); return { rows: [], month_total: 0, total: 0, count: 0 }; } })(),
      // OWNER-SELF-TRUCK (١ يناير ٢٠٢٧): صور الزوايا الناقصة — للعربيات اللي لسه في المراجعة بس
      // (المعتمدة مالهاش لازمة نعدّد صورها في كل فتحة للبوابة، والحساب بيتعمل مرة واحدة لكل عربية معلّقة).
      photos: (() => { try { if (require('./approvalstate').isApproved(t)) return null; const g = require('./truckphotos').gaps(t.code, 'trucks'); return { complete: !!g.complete, have: (g.have || []).length, missing: g.missing || [], missing_keys: g.missing_keys || [], percent: g.percent }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:truck-photos' }); return null; } })(),
      trailer_log: (() => { try { return D.db.prepare("SELECT at,user,action,detail FROM audit WHERE entity='trucks' AND code=? AND action IN ('truck_trailer_link','truck_trailer_unlink','trailer_move') ORDER BY id DESC LIMIT 10").all(t.code).map(r => ({ at: r.at, user: r.user, action: r.action, detail: r.detail })); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1272' }); return []; } })() };
  });
  if (kind === 'supplier' || kind === 'owner') { try { out.fuel = FUEL.home(c, p, kind, perms); } catch (e) { console.error('fuel home:', e && e.message); } }
  if (kind === 'supplier' || kind === 'owner') {
    const invRows = D.db.prepare('SELECT di.*, d.name AS driver_name, d.phone AS driver_phone FROM driver_invites di LEFT JOIN drivers d ON d.code=di.driver WHERE di.party=? ORDER BY di.id DESC LIMIT 50').all(p.code);
    const linked = new Set([...(c.maps.supDrivers.get(p.code) || []), ...invRows.filter(i => i.status === require('./terms').T.QUOTE_ACCEPTED).map(i => i.driver)]);
    out.drivers = c.R.drivers.filter(d => linked.has(d.code)).map(d => {
      const lk = D.db.prepare("SELECT * FROM driver_links WHERE driver=? AND status='active'").get(d.code) || null;
      const tk = lk ? c.maps.trk.get(lk.truck) : null;
      let nd = 0; try { nd = D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='drivers' AND ref_code=?").get(d.code).c; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1281' }); nd = 0; }
      const dl = d.license_exp ? Math.round((Date.parse(String(d.license_exp).slice(0, 10)) - Date.parse(c.today)) / 86400000) : null;
      const docs_state = dl != null && dl < 0 ? 'منتهي' : (nd === 0 || dl == null) ? 'ناقص' : dl <= 30 ? 'قرب يخلص' : 'سليم';
      return { code: d.code, name: d.name, phone_available: !!d.phone, status: d.status, license_status: d.license_status, license_exp: d.license_exp || null, approval: d.approval, approval_note: d.approval_note || '', docs: nd, docs_state, truck: tk ? { code: tk.code, plate: tk.head_plate || tk.code, type: tk.type || '' } : null, link_id: lk ? lk.id : null };
    });
    out.invites = invRows.map(i => ({ id: i.id, driver: i.driver, driver_name: maskName(i.driver_name || i.driver), phone_available: !!i.driver_phone, status: i.status, note: i.note || '', created_at: i.created_at, decided_at: i.decided_at || null }));
  }
  // UJ-VENDOR-14: المورد بيشوف تقييمه وتجديداته — تقييم القوة والالتزام (rating.js) + اللي داخل على الانتهاء
  if (kind === 'supplier') {
    try {
      const RT = require('./rating'); let me = (c.R.parties || []).find(x => x.code === p.code) || null;
      if (me && !me._power) RT.fill(c, { dayDiff: K.dayDiff || ((a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000)), N: (v) => +v || 0 });
      out.rating = (me && RT.viewOf(me, false)) || { score: null, label: '', factors: [] };
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1294' }); out.rating = { score: null, label: '', factors: [] }; }
    try {
      const mineT = (c.R.trucks || []).filter(t => t.supplier === p.code);
      const expiring = mineT.filter(t => ['منتهي', 'ينتهي قريباً'].includes(t.license_status));
      const meP = (c.R.parties || []).find(x => x.code === p.code) || {};
      out.renewals = {
        trucks: expiring.map(t => ({ code: t.code, plate: t.head_plate || t.code, state: t.license_status, days_left: t.days_left, date: t.nearest_exp || null })).slice(0, 50),
        transport_license: { state: meP.transport_license_state || null, days_left: meP.transport_license_days == null ? null : meP.transport_license_days, exp: meP.transport_license_exp || null },
        counts: { trucks: mineT.length, expiring: expiring.length },
        note: 'التجديد مش تلقائي: النظام بيقول اللي داخل على الانتهاء قبلها، والتجديد بيتطلب من ديزل ويتسجل من التشغيل.',
      };
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1305' }); out.renewals = { trucks: [], counts: { trucks: 0, expiring: 0 }, note: '' }; }
  }
  if (kind === 'supplier' && perms.quote) { out.quotes = require('./quotes').forSupplier(c, p.code, true); out.summary.quotes_open = out.quotes.filter(q => q.status === require('./terms').T.PENDING_REPLY && q.open).length; }
  // CLIENT-TRUCK-TYPES-SERVER-GUARD (أمر main 2026-12-22): التنقية في المصدر — الويب والتطبيق بياخدو القايمة من هنا
  const _CTT = require('./clienttrucktypes');
  // CLIENT-TT-FALLBACK (٢٩ ديسمبر ٢٠٢٦): مفيش lists ⇒ القايمة الافتراضية زي فرع المالك/المورد، مش [].
  const _clientTT = _CTT.clientTruckTypes((S.lists && S.lists.truck_types && S.lists.truck_types.length ? S.lists.truck_types : (M.DEFAULT_LISTS.truck_types || [])));
  if ((kind === 'supplier' || kind === 'owner') && !perms.fleet) out.lists = { truck_types_i18n: truckTypesI18n((S.lists && S.lists.truck_types) || M.DEFAULT_LISTS.tru), truck_types: (S.lists && S.lists.truck_types) || M.DEFAULT_LISTS.truck_types };   // 2026-12-09: الأنواع تصل حتى بدون صلاحية أسطول، لكي توضح الشاشة السبب بدل قائمة فارغة
  if ((kind === 'supplier' || kind === 'owner') && perms.fleet) out.lists = { truck_types_i18n: truckTypesI18n(S.lists.truck_types), truck_types: S.lists.truck_types, brands: S.lists.brands, license_classes: S.lists.license_classes, std_body: S.lists.std_body || M.DEFAULT_LISTS.std_body, trailer_types: S.lists.trailer_types || M.DEFAULT_LISTS.trailer_types };
  // TRUCK-TYPE-FIELD-DEAD-END-53 (١ يناير ٢٠٢٧): القايمة اللي **السيرفر بيقبلها فعلاً** في طلب جديد
  //   (typecode.LABELS = نفس قايمة trucktype.assert) بعد تنقية الأنواع الممنوعة على العميل.
  //   كانت الشاشة بتاخد lists.truck_types (٣ أنواع فيها «جرار» اللي السيرفر بيرفضه ٤٠٠) فالبيكر
  //   كان بيوعد بحاجات السيرفر مايقبلهاش. المصدر الواحد بقى هنا.
  if (kind === 'client') out.lists = { truck_types_i18n: truckTypesI18n(_clientTT), truck_types: _clientTT, truck_type_specs: _CTT.clientTruckSpecs(M.truckSpecs(S.lists)), transport_types: (S.lists && S.lists.transport_types) || M.DEFAULT_LISTS.transport_types || [], payment_methods: payMethodsFor(u), calc_units: M.CALCS, dropdowns: uiLists(), project_roles: (S.lists && S.lists.project_roles) || M.FIXED.project_roles, project_member_perms: (S.lists && S.lists.project_member_perms) || M.FIXED.project_member_perms, cargo_types: /* بند 194 (FM-30): قواعد السلامة بتوصل للعميل مع نوع البضاعة نفسه */ cargoListRows(), cargo_types_i18n: cargoListI18n(), cargo_safety: (() => { try { return D.db.prepare('SELECT code,name_ar AS name FROM cargo_safety WHERE active=1 ORDER BY sort, code').all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1314' }); return []; } })(), truck_type_allowed: _CTT.clientTruckTypes(require('./trucktype').allowedLabels()) };   // 2026-12-06: أنواع النقل وطرق الدفع — والدفع حسب صلاحية الحساب (قرار محمد)
  // TRUCK-TYPE-FIELD-DEAD-END-53 (١ يناير ٢٠٢٧): truck_type_allowed = القايمة اللي السيرفر **بيقبلها فعلاً**
  //   في طلب جديد (typecode.LABELS = نفس اللي trucktype.assert بيقبل بيه) بعد تنقية الأنواع الممنوعة على العميل.
  //   الشاشة كانت بتاخد lists.truck_types (٣ أنواع فيهم «جرار» اللي السيرفر بيرفضه ٤٠٠) ⇒ بيكر بيوعد بحاجة مرفوضة.
  if (kind === 'client') { const _LPC = (() => { try { return require('./latepenalty').cfg(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1315' }); return null; } })(); const _lp = _LPC ? Number(_LPC.pct_per_day) : null, _ep = Number(String(S.easykash_pct || '').replace('%','')) || null; out.pay_cfg = { late_penalty_pct: _lp, late_penalty_cap_pct: _LPC ? Number(_LPC.cap_pct) : null, late_penalty_grace_h: _LPC ? Number(_LPC.grace_hours) : null, easykash_pct: _ep }; }   // LATE-PENALTY-ONE-SOURCE: البوابة كانت بتقرا S.late_penalty_pct اللي مش موجود في الإعدادات ⇒ null دايمًا. بقت من latepenalty.cfg() — نفس مصدر الحساب   // 2026-12-07 (74450760): النسب من الإعدادات
  if (kind === 'client') { let up = {}; try { up = u.prefs ? JSON.parse(u.prefs) : {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1316' }); up = {}; } const okPm = payMethodsFor(u); out.pay_method = (up.pay_method && okPm.includes(up.pay_method)) ? up.pay_method : null; }   // 2026-12-06: الطريقة المحفوظة فقط إن كانت ما زالت مسموحة للحساب
  // PENDING-REVIEW-REQUESTS (١ يناير ٢٠٢٧ — عيب منتج): العميل بيعمل طلب وياخد كود، وبعدها قايمة
  //   طلباته فاضية — لأن الرد بيتبني من كاش compute اللي اتحسب قبل الصف. بنقرا صفوفه من القاعدة
  //   ونضمها للكاش (القاعدة تكسب) — وكل طلباته بترجع بحالتها الحقيقية، حتى اللي تحت المراجعة.
  const _myOffers = (() => {
    let dbRows = [];
    try { dbRows = D.db.prepare("SELECT * FROM offers WHERE UPPER(COALESCE(client,''))=UPPER(?)").all(String(p.code)); }
    catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:myoffers' }); dbRows = []; }
    const byCode = new Map();
    for (const r of (c.R.offers || [])) if (String(r.client || '') === String(p.code)) byCode.set(String(r.code), r);
    // CACHE-FIRST: صف الكاش فيه الحقول المحسوبة (state/market/trips/calc) — الصف الخام بيكمّل الناقص بس
    //   (الطلب اللي اتعمل للتو مش في الكاش). لو الخام غطّى الكاش، الحقول المحسوبة بتضيع والوحدات/الحالة بتختلف.
    for (const r of dbRows) { const k = String(r.code); if (!byCode.has(k)) byCode.set(k, r); }
    return [...byCode.values()];
  })();
  if (kind === 'client') out.requests = _myOffers.filter(f => f.client === p.code && (f.project ? inProj(_scope, f.project) : true) && hasMemberPerm(u, f.project, 'requests')   /* REQ-NO-PROJECT-VISIBLE (١ يناير ٢٠٢٧): طلب بلا مشروع مش بيتخفي لو الحساب ليه scope مشاريع */ && (!K.TEST_FLAG(f) || D.isTestEnv())   /* TEST-FILTER-FIX (١ يناير ٢٠٢٧): وسم الطرف مش داخل في القرار — عرض تيست يبان في بيئة تيست ويتخفي في برود، مش يختفي على صاحبه */   /* TEST-FILTER: نفس القرار — بيئة التيست بس */)   /* testparty-sees-own: على تيست كل الصفوف موسومة، فكان العميل بيشوف صفر طلبات */.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id).slice(0, 60).map(f => requestView(f, perms, c, p.code));
  if (x.role === 'agent') {   // WP-01: الوكيل يشوف طلباته هو (اللي عملها بشخصية العميل) وشروطه
    out.terms = agentTermsOf(p.code);
    out.requests = _myOffers.filter(f => f.client === p.code && (f.project ? inProj(_scope, f.project) : true) && hasMemberPerm(u, f.project, 'requests')   /* REQ-NO-PROJECT-VISIBLE (١ يناير ٢٠٢٧): طلب بلا مشروع مش بيتخفي لو الحساب ليه scope مشاريع */ && (!K.TEST_FLAG(f) || D.isTestEnv())   /* TEST-FILTER-FIX (١ يناير ٢٠٢٧): وسم الطرف مش داخل في القرار — عرض تيست يبان في بيئة تيست ويتخفي في برود، مش يختفي على صاحبه */).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id).slice(0, 60).map(f => requestView(f, perms, c, p.code));
    out.summary.requests_active = (out.requests || []).filter(r => !r.is_addon && !['مرفوض', 'ملغي'].includes(r.state)).length;   // بند ٢٦٦٥: الإضافة مش طلب جديد
  }
  out.reports = D.db.prepare('SELECT code, date, type, status, operation, op_stage, details, resolution FROM incidents WHERE party=? ORDER BY id DESC LIMIT 20').all(p.code).map(r => ({ code: r.code, date: r.date, type: r.type, status: r.status, shipment: r.operation || null, stage: r.op_stage || null, details: r.details || '', resolution: ['تم الحل', 'مغلق بدون حل'].includes(r.status) ? r.resolution || '' : '' }));
  { const _codes = out.reports.map((r) => r.code).filter(Boolean); const _ph = {};   // complaint-photos: بلاغات الطرف فقط (أقصاها ٢٠) — لا تحميل لصور عملاء آخرين
    if (_codes.length) { try { for (const a of D.db.prepare('SELECT id,ref_code FROM attachments WHERE entity=? AND kind=? AND ref_code IN (' + _codes.map(() => '?').join(',') + ') ORDER BY id').all('incidents', require('./terms').T.ATTACH_PHOTO, ..._codes)) { const k = String(a.ref_code || ''); (_ph[k] = _ph[k] || []).push(a.id); } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1325' });} }
    out.reports = out.reports.map((r) => Object.assign({}, r, { photos: _ph[r.code] || [] })); }
  { const _RT = (D.getSettings().lists || {});   // report-types-home: القائمة التي يعرضها التطبيق تأتي من الإعدادات وليس من الكود
    const _cr = _RT.client_report_types, _it = _RT.incident_types;
    const _rt = kind === 'client'
      ? (Array.isArray(_cr) && _cr.length ? _cr : ['تأخير', 'تلف بضاعة', 'حادث', 'نزاع مالي', 'شكوى عميل', 'أخرى'])
      : (Array.isArray(_it) && _it.length ? _it : M.DEFAULT_LISTS.incident_types);
    out.report_types = (_rt || []).filter((t) => typeof t === 'string' && t.trim()).map((t) => String(t).trim()).slice(0, 15); }
  if (kind === 'client' && (perms.accounts || perms.owner)) out.payments_sent = D.db.prepare('SELECT id, note, created_at FROM attachments WHERE entity=? AND ref_code=? AND kind=? ORDER BY id DESC LIMIT 20').all('parties', p.code, PAY_KIND).map(r => ({ id: r.id, note: r.note || '', at: r.created_at }));
  if (kind === 'client') out.can_cancel = c.R.offers.filter(f => f.client === p.code && ![STG.OFFER_REJECTED, STG.OFFER_CANCELED].includes(f.status) && !c.R.operations.some(o => o.offer === f.code && o.status !== STG.OP_CANCELED)).map(f => f.code);
  if (kind === 'client') {   // 2026-12-06 (تليجرام 67220358): أرقام التابات + الملخص السريع في الرئيسية
    try { out.summary.bols_pending = D.db.prepare("SELECT COUNT(*) c FROM bols b JOIN operations o ON o.code=b.op_code JOIN offers f ON f.code=o.offer LEFT JOIN bol_decisions d ON d.bol_no=b.bol_no AND d.version=b.version WHERE 1=1" + (ownTestOk(p.code) ? '' : D.noTest('bols','b')) + " AND UPPER(COALESCE(f.client,''))=UPPER(?) AND b.status='valid' AND d.id IS NULL").get(p.code).c; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1336' }); out.summary.bols_pending = 0; }
    try { out.summary.projects_open = D.db.prepare("SELECT COUNT(*) c FROM projects WHERE UPPER(COALESCE(client,''))=UPPER(?)" + (_scope ? " AND code IN (" + [..._scope].map(() => '?').join(',') + ")" : '')).get(p.code, ...(_scope ? [..._scope] : [])).c; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1337' }); out.summary.projects_open = 0; }
    out.summary.requests_active = (out.requests || []).filter(r => !['مرفوض', 'ملغي'].includes(r.state)).length;
  }
  // PENDING-REVIEW-COUNTS (١ يناير ٢٠٢٧): رقم واحد «total» كان بيعدّ النقلات بس، فالعميل اللي عنده
  //   طلب يقول له صفر. بقى في عدّادين منفصلين، والإجمالي = طلبات + نقلات.
  if (out.requests) { out.summary.requests_count = (out.requests || []).length; out.summary.shipments_count = (ops || []).length; out.summary.total = (out.requests || []).length + (ops || []).length; }
  // DRAFTS-COUNT (١ يناير ٢٠٢٧، قرار main): المستخدم يشوف مسوداته قبل ما الحد (٥) يقفل عليه.
  //   نفس مصدر «طلباتي» (_myOffers) ⇒ نفس فلتر القراءة واستثناء صاحب الصف شغالين عليه تلقائي.
  //   صفر لما مفيش (مش null ومش حقل ناقص)، والمسودات الأحدث الأول، بحد أقصى ٢٠ كود.
  try {
    const _dr = (_myOffers || [])
      .filter((f) => String(f.client || '') === String(p.code) && String(f.status || '') === String(STG.OFFER_DRAFT))
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .map((f) => String(f.code));
    out.drafts = _dr.slice(0, 20);
    out.drafts_count = _dr.length;
  } catch (e) { out.drafts = []; out.drafts_count = 0; }
  if (out.requests) { out.summary.offers_open = out.requests.filter(r => r.market && r.market.left > 0 && r.market.offers.some(o => o.can_choose)).length; out.summary.offers_gone = out.requests.filter(r => r.market && r.market.withdrawn.length).length; }
  return out;
}
function oneShipment(u, code) {
  const x = context(u); if (!x) return null; const _sc = projectScopeOf(u); const o = mineOps(x.c, x.p.code, x.kind).find(r => r.code === code); if (!o) return null;
  if (_sc && !inProj(_sc, projOfOp(x.c, o))) return null;   // WP-06: نقلة مشروع تاني متتقراش لموظف متقفل على مشاريعه
  const s = shipment(x.c, o, x.kind, x.perms); if (s.live) s.path = TR.pathOf(o.code);
  if (x.perms.accounts && (x.kind === 'client' || x.kind === 'supplier')) {   // تفاصيل حساب النقلة لصاحبها فقط (جانبه هو)
    const cl = x.kind === 'client'; const has = cl ? o.c_rate != null : o.s_rate != null; const n = (v) => +v || 0;
    if (has) s.breakdown = [[K.calcBasis(o) ? `الكمية المحتسبة (${K.calcUnit(o)})` : 'الوزن / العدد', (cl ? o._qc : o._qs) ?? null, 'num'], ['النولون', n(cl ? (n(o.c_rate) + (o._kx ? 0 : n(o.commission_amt))) : o.s_rate)]   /* UJ-CLIENT-08: العمولة متضمّنة في نولون العميل — مفيش سطر عمولة ومفيش فجوة تتطرح */, ['بياتات', n(cl ? o.c_overnight : o.s_overnight)], [o._det_hours_hit ? `عطلات (التحميل ${+o.det_load_hours || 0} ساعة، التعتيق ${+o.det_unload_hours || 0} ساعة)` : o._det_on && (cl ? o.det_days : o.det_days_s) ? `عطلات (${cl ? o.det_days : o.det_days_s} يوم)` : 'عطلات', n(cl ? o.c_det : o.s_det)], ...(o._det_hours_hit ? (cl ? (o._det_cx || []) : (o._det_sx || [])).map(g => [`عطلات (بعملة مكان العطلة — ${g.cur})`, n(g.amt)]) : []), ['رسوم طريق', n(cl ? o.c_road : o.s_road)], ...(cl && n(o.c_div) ? [['فرق التحويلة', n(o.c_div)]] : []),   /* فرق التحويلة جوّه client_price — لازم يبان عشان البنود تجمع للإجمالي */ ...(cl && n(o.s_tip) && o.c_cur === o.s_cur ? [['إكرامية (محصّلة من العميل)', n(o.s_tip)]] : []), ['الإجمالي', cl ? K.round2(o.client_price + (o.c_cur === o.s_cur ? n(o.s_tip) : 0)) : o.supplier_price, 'sum'],
      ...(cl && n(o.cp_admin) > 0 ? [['مصاريف إدارية', n(o.cp_admin)]] : []), ...(cl && o.c_vat_amt ? [['ضريبة القيمة المضافة', o.c_vat_amt]] : []), ['يخصم: عهدة', n(cl ? o.c_custody : o.s_custody)], ['يخصم: خصم مكتب', n(cl ? o.c_office : o.s_office)], ['يخصم: عجز', n(cl ? o.c_short : o.s_short)], [cl ? 'الإجمالي' : 'القيمة النهائية', cl ? K.round2(o.cinv + (o.c_cur === o.s_cur ? n(o.s_tip) : 0)) : o.sinv, 'sum'], ...(cl || o._settled ? [['الدفعات', cl ? o.camt : o.samt], ['المتبقي', cl ? o.crem : o.srem, 'sum']] : [])].filter(r => r[2] === 'sum' || (r[1] != null && r[1] !== 0)).map(([l, v, k]) => ({ l, l_en: labelEn(l), v, k: k || '' }));
  }
  // ٢٨ ديسمبر ٢٠٢٦ (UJ-CLIENT-08 — محمد عبر main): الإجمالي = client_price، والبنود الظاهرة لازم
  // تجمع له بالظبط، ومفيش سطر عمولة. النولون = الإجمالي − مجموع البنود التانية، فمستحيل تبقى فيه فجوة
  // ومستحيل العمولة تتضاف مرتين (كانت البنود ٢٤١٦٫٢٥ والإجمالي ١١٢٥، والنولون لوحده ٢٠٩١٫٢٥).
  // بيتعامل مع الشكلين: [label, value, kind] و { l, v, k }.
  try {
    if (Array.isArray(s.breakdown) && s.breakdown.length) {
      const _n2 = (v) => +v || 0;
      const _lab = (y) => (Array.isArray(y) ? y[0] : (y && y.l)) || '';
      const _val = (y) => (Array.isArray(y) ? y[1] : (y && y.v));
      const _kind = (y) => (Array.isArray(y) ? y[2] : (y && y.k)) || '';
      const _set = (y, v) => (Array.isArray(y) ? [y[0], v, y[2]] : Object.assign({}, y, { v: v }));
      const _sumLine = s.breakdown.find((y) => _kind(y) === 'sum' || _lab(y) === 'الإجمالي');
      const _tot = _sumLine ? _n2(_val(_sumLine)) : (x.kind === 'client' ? _n2(o.client_price) : _n2(o.supplier_price));
      const _i = s.breakdown.findIndex((y) => _lab(y) === 'النولون');
      if (_i >= 0 && Number.isFinite(_tot)) {
        const _other = s.breakdown.reduce((a, y, idx) => (idx === _i || _kind(y) === 'sum' || _kind(y) === 'num') ? a : a + _n2(_val(y)), 0);
        s.breakdown[_i] = _set(s.breakdown[_i], K.round2(_tot - _other));
      }
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1371' }); /* العرض مش بوابة فلوس — فشل التنسيق مايوقفش الشاشة */ }
  try { s.docs = docsNeed(o, x.c); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1372' }); s.docs = { required: [], missing: [], ok: true, error: e && e.message }; }
  try { s.doc_access = require('./shipdoc').forShipment(x.c, o); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1373' }); s.doc_access = { error: 'docs_unavailable' }; }   // 2026-12-15: رخص السواق والعربية والرقم القومي للعميل — على نقلته وبعد موافقة السواق   // المطلوب والناقص على النقلة
  try { Object.assign(s, require('./pflow').state(o.code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1374' });}
  // WP-09 (UJ-LOAD-37): التحويلات على النقلة — المفتوحة والتاريخ — وتقدر تطلب واحدة لو الشحنة اتحركت
  try { const TD = require('./tripdiversion'); const _op = TD.openOf(o.code); s.diversions = TD.list(o.code).slice(0, 10).map(TD.view); s.diversion_open = TD.view(_op); s.can_diversion = TD.MOVED.includes(String(o.status || '')) && !_op && (kind !== 'client' || !!x.perms.request); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1376' }); s.diversions = []; s.diversion_open = null; s.can_diversion = false; }
  // UJ-CLOSE-05 + UJ-CLOSE-05-1 (2026-12-22): العميل بيشوف شاشة موافقة الإقفال — بنود الإقفال والفرق والمستندات.
  //   قبل كده كان بيشوف «تم التسليم» وبس، والراوت (settle-ok) موجود من غير واجهة بتناديه.
  if (x.kind === 'client') {
    const _dec = String(o.settle_client_ok || '');
    const _need = require('./statuskeys').keyOf(o.status) === 'delivered' && !o._settled && _dec !== STG.CLIENT_APPROVED && !!x.perms.accounts;
    const _agreed = (o.client_price != null ? +o.client_price : (o.price != null ? +o.price : null));
    const _final = (o.cinv != null ? +o.cinv : null);
    const _delta = (_agreed != null && _final != null) ? K.round2(_final - _agreed) : null;
    // UJ-CLOSE-05-1-FACTS: العميل بيوافق على الإقفال من غير ما يشوف الشرطين اللي البوابة بتقيسهم.
    // الحقيقتين موجودين في السيرفر ومستخدمين في المنع (stages.deliveryProofOk · ownerlock) — بنبعتهما للعميل.
    let _pod = { ok: false, via: null, why: null }, _own = { locked: false, amount: null };
    try { const _dp = require('./stages').deliveryProofOk(o.code); _pod = { ok: !!_dp.ok, via: _dp.via || null, why: _dp.why || null }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1388' }); _pod = { ok: false, via: null, why: null, error: true }; }
    try { const _OL = require('./ownerlock'); _own = { locked: !!_OL.isLocked(o.code), amount: _OL.amountOf(o.code) }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1389' }); _own = { locked: false, amount: null, error: true }; }
    s.close = {
      code: o.code,
      pod: _pod,
      // CLIENT-SEES-SUPPLIER-SHARE (٣٠/١٢/٢٠٢٦): كان بيتبعت للعميل owner.amount = حق صاحب العربية (١٩٬٥٠٠ = سعر المورد).
      //   العميل ميشوفش سعر المورد ولا كلمة «محجوز» — يشوف بس إن إثبات التسليم موجود (pod) والفرق.
      owner: { locked: !!_own.locked },
      // UJ-CLOSE-05-1-FACTS (أمر main ٢٢ ديسمبر): _due هو نفس المفتاح اللي cinv بيتحسب منه في compute.js:448
      //   (o.cinv = o._due && hasC ? ... : 0). فـ final=0 مع is_due=false معناها «لسه مش مستحق» مش «صفر» —
      //   والتطبيق لازم يفرّق بينهم بالحقل ده، مش يخمّن من الرقم.
      is_due: !!o._due,
      need: _need,
      decided: _dec || null,
      decided_at: o.settle_client_at || null,
      decided_by: o.settle_client_by || null,
      note: o.settle_client_note || null,
      // شكل بند الفاتورة (المفاتيح الوحيدة): { l: التسمية, v: الرقم, k: '' | 'num' | 'sum' }
      //   مثال حقيقي من اللي بيتولد فوق: { l: 'النولون', v: 12000, k: '' } و{ l: 'الإجمالي', v: 12000, k: 'sum' }.
      //   مفيش name/label/title/item/kind/desc — أي حد بيقرا البنود يقراها بـl وv وk وبس.
      items: (s.breakdown || []),
      diff: { agreed: _agreed, final: _final, delta: _delta },
      docs: (s.docs || { required: [], missing: [], ok: true }),
      // UJ-CLOSE-05-1-FACTS (أمر main ٢٢ ديسمبر): كود الحالة جانب النص — نفس علاج note_code في docscore.js:275.
      //   الشاشة كانت بتعرض النص العربي جوّه الواجهة الإنجليزية. التطبيق يترجم state_code، ولو مش موجود يرجع لـstate.
      state_code: _dec === STG.CLIENT_APPROVED ? 'approved_by_client' : _dec === STG.CLIENT_REJECTED ? 'rejected_by_client' : _need ? 'awaiting_client_approval' : (o._settled ? 'closed' : 'settling'),
      state: _dec === STG.CLIENT_APPROVED ? 'مقفولة بموافقة العميل' : _dec === STG.CLIENT_REJECTED ? 'مرفوضة من العميل' : _need ? 'مستنية موافقة العميل' : (o._settled ? 'مقفولة' : 'تحت التسوية')
    };
  }
  return Object.assign(s, { timeline: timeline(o.code), stages: CLIENT_STAGE_LIST, stages_i18n: CLIENT_STAGE_LIST.map(x => require('./i18n').statePair(x)) });
}
// CUR-UNIFY (٢٩ ديسمبر ٢٠٢٦، أمر main): نفس الجنيه مكتوب «جنيه» في الفواتير و«EGP» في الدفعات،
//   فالكشف كان بيطلع صفين. بنوحّد *القراءة* بس — مفيش أي تعديل على البيانات.
const normCur = (v) => { const s = String(v || '').trim(); const u = s.toUpperCase(); return (s === 'جنيه' || u === 'EGP') ? 'EGP' : (s === 'دولار' || u === 'USD') ? 'USD' : (s === 'ريال' || u === 'SAR') ? 'SAR' : u; };
// ٢٩ ديسمبر ٢٠٢٦ (قرار محمد): العميل مايشوفش عمود عمولة. النولون الظاهر = سعر الوحدة اللي بيدفعه فعلًا
// (الإجمالي ÷ الكمية)، والتفكيك (بياتات/عطلات/طريق/عمولة) بيتشال من عرضه — قيمه جوّه الإجمالي، فمفيش أي مبلغ بيتغيّر.
// ٤ خانات عشرية مش ٢: عشان الكمية × النولون ترجع الإجمالي بالقرش بعد التقريب (خطأ أقصى = الكمية × 0.00005).
// لو الكمية صفر أو واحد أو مش موجودة: النولون = الإجمالي.
// سطر العمولة بعملة تانية بياخد وصف «مصاريف إدارية» (مبلغ بيتحصّل من العميل ومينفعش يبقى بلا وصف).
const cliLine = (l) => {
  const { code, ref_no, notes, doc_no, ...y } = l;
  if (y.kind === 'trip' && y.total != null && y.total !== '') {
    const _q = Number(y.qty);
    const _tot = Number(y.total) || 0;
    const _r = (_q > 1 ? Math.round((_tot / _q) * 10000) / 10000 : _tot);
    Object.assign(y, { rate: _r, overnight: 0, detention: 0, det_days: null, road: 0, extra: 0 });
  } else { Object.assign(y, { extra: 0 }); }
  if (y.type === 'عمولة') y.type = 'مصاريف إدارية';
  return y;
};
function statement(u, cur) {
  const x = context(u); if (!x || !ownStatementOk(x)) return null;   // CLIENT-OWN-STATEMENT-403: صاحب الحساب بيشوف كشفه هو
  // WP-06: موظف متقفل على مشاريع ومفيش ولا مشروع منها بصلاحية «money» = مفيش كشف
  { const sc0 = projectScopeOf(u); if (sc0) { const any = [...sc0].some((c) => hasMemberPerm(u, c, 'money')); if (!any) return null; } }
  const s = K.statement(x.p.code, cur);
  // دمج أي عملة تانية بتوصل لنفس الكود (جنيه/EGP) في كشف واحد — نفس الصفوف مجموعها مرة واحدة.
  try {
    if (s && !cur) {
      const seen = new Set(s.lines.map(l => String(l._id || l.code || '') + '|' + String(l.date || '')));
      const alias = [];
      try { for (const k of (x.p._cur ? x.p._cur.keys() : [])) { if (normCur(k) === normCur(s.currency) && String(k) !== String(s.currency)) alias.push(String(k)); } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1448' }); }
      for (const a of alias) {
        const s2 = K.statement(x.p.code, a); if (!s2 || !s2.lines) continue;
        for (const l of s2.lines) { const key = String(l._id || l.code || '') + '|' + String(l.date || ''); if (seen.has(key)) continue; seen.add(key); s.lines.push(l); }
      }
      if (alias.length) { s.lines.sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))); }
      s.currency = normCur(s.currency);
      if (Array.isArray(s.currencies)) { const m = new Map(); for (const c2 of s.currencies) { const k = normCur(c2.cur); if (!m.has(k)) m.set(k, Object.assign({}, c2, { cur: k })); } s.currencies = [...m.values()]; }
      s.lines = s.lines.map(l => (l.currency ? Object.assign({}, l, { currency: normCur(l.currency) }) : l));
    }
  } catch (e) { try { require('./procsafe').note('statement_cur_unify', e); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1458' }); } }
  // CANCELLED-TRIP-VISIBLE (١ يناير ٢٠٢٧ — قرار main): النقلة الملغاة اللي ليها بوليصة أو فاتورة
  //   **بتظهر** في كشف العميل بعلامة «ملغاة» — العميل اللي شاف بوليصة ورقم مابقاش موجود = «ديزل بتخبي».
  //   و**مابتتحسبش** في أي إجمالي: كل مبالغ السطر صفر، والفلوس نفسها في dbol.finance زي ما هي.
  try {
    const _cl = String(x.p.code || '').toUpperCase();
    const _cn = D.db.prepare("SELECT o.code AS op, o.status, f.code AS offer FROM operations o JOIN offers f ON f.code=o.offer WHERE UPPER(f.client)=? AND (o.status LIKE '%ملغا%' OR o.status LIKE '%ملغي%' OR o.status='cancelled')").all(_cl);
    if (_cn.length) {
      const _seenOp = new Set((s.lines || []).map((l) => String(l.operation || '')));
      for (const r of _cn) {
        if (_seenOp.has(String(r.op))) continue;
        let hasDoc = null;
        try { hasDoc = D.db.prepare('SELECT bol_no FROM bols WHERE op_code=? LIMIT 1').get(r.op); } catch (e) { hasDoc = null; }
        if (!hasDoc) { try { hasDoc = D.db.prepare('SELECT invoice_no FROM invoices WHERE op_code=? LIMIT 1').get(r.op); } catch (e) { hasDoc = null; } }
        if (!hasDoc) continue;
        s.lines.push({ date: '', operation: r.op, code: r.op, desc: 'نقلة ملغاة', invoice: 0, payment: 0, cancelled: true, label: 'ملغاة', status: r.status || 'ملغاة' });
        _seenOp.add(String(r.op));
      }
      try { s.lines.sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))); } catch (e) { }
    }
  } catch (e) { try { require('./procsafe').note('cancelled_trip_visible', e); } catch (e2) { } }
  const sc = projectScopeOf(u);
  if (sc) {
    const keep = (l) => { if (!l.operation) return false; const o = x.c.maps.ops.get(String(l.operation)); return inProj(sc, projOfOp(x.c, o)); };
    let bal = 0; const lines = s.lines.filter(keep).map((l) => { bal = Math.round((bal + (Number(l.invoice) || 0) - (Number(l.payment) || 0)) * 100) / 100; return Object.assign({}, l, { balance: bal }); });
    const invoiced = Math.round(lines.reduce((a, l) => a + (Number(l.invoice) || 0), 0) * 100) / 100;
    const paid = Math.round(lines.reduce((a, l) => a + (Number(l.payment) || 0), 0) * 100) / 100;
    return { currency: s.currency, currencies: s.currencies, credit_limit: (s.party && s.party.credit_limit) ?? null, credit_status: (s.party && s.party.credit_status) ?? null, direction: x.kind === 'client' ? 'المستحق عليك للشركة' : 'المستحق لك على الشركة', direction_i18n: pairI18n(DIRECTION_EN, x.kind === 'client' ? 'المستحق عليك للشركة' : 'المستحق لك على الشركة'), scoped: true,
      totals: { invoiced, paid, balance: Math.round((invoiced - paid) * 100) / 100, overdue: 0, pending: null },
      insurance: s.insurance ? { total: s.insurance.total, approved: s.insurance.approved } : null, extra_label: '', lines: lines.map(cliLine) };
  }
  const _invSum = Math.round((s.lines || []).reduce((a, l) => a + (Number(l.invoice) || 0), 0) * 100) / 100;
  const _paidSum = Math.round((s.lines || []).reduce((a, l) => a + (Number(l.payment) || 0), 0) * 100) / 100;
  // DEC-317780703 (قرار محمد ٣١/١٢): حد الائتمان وحالته يوصلوا لشاشة العميل — الكارت يظهر بس لو فيه حد محدد
  return { currency: s.currency, currencies: s.currencies, credit_limit: (s.party && s.party.credit_limit) ?? null, credit_status: (s.party && s.party.credit_status) ?? null, direction: x.kind === 'client' ? 'المستحق عليك للشركة' : 'المستحق لك على الشركة', direction_i18n: pairI18n(DIRECTION_EN, x.kind === 'client' ? 'المستحق عليك للشركة' : 'المستحق لك على الشركة'), // DEF-020 (قرار محمد ٣١/١٢): مصدر واحد للأرقام — نفس أرقام المحرّك (compute.statement → s.party)،
  // مش إعادة حساب من الصفوف المعروضة. إعادة الحساب كانت بتخلي رصيد الكشف يختلف عن رصيد الرئيسية.
  // 2026-12-31 (META-TRUCK-TYPES-STATEMENT-1229): الإجماليات كانت من تجميعة العملة الأساسية
  // (s.party) فبتطلع صفر لما الفواتير على عملة تانية أو لما التجميعة مش محسوبة — والصفوف نفسها مليانة.
  // بقت من الصفوف اللي على الشاشة، زي فرع المشروع فوق بالظبط؛ المتأخر والمعلّق بيفضلوا من التجميعة (لهم حساب أعمار).
  totals: { invoiced: _invSum, paid: _paidSum, balance: Math.round((_invSum - _paidSum) * 100) / 100, overdue: s.party.overdue, pending: s.party.pending ?? null },   /* ٢٩ ديسمبر ٢٠٢٦: الإجمالي من الصفوف اللي على الشاشة — كانت من تجميعة العملة الأساسية فبتطلع صفر لو الفواتير على عملة تانية */
    insurance: s.insurance ? { total: s.insurance.total, approved: s.insurance.approved } : null, extra_label: '', lines: s.lines.map(cliLine) };   // الملاحظات ورقم المستند بيانات داخلية لا تظهر للطرف
}

// ---------- إدارة حسابات الأطراف (للإدارة) ----------
const PW_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';   // بدون الحروف والأرقام المتشابهة (0/o, 1/l/i)
const tempPassword = () => Array.from({ length: 10 }, () => PW_CHARS[crypto.randomInt(PW_CHARS.length)]).join('');
const accStatus = (r) => (r && r.active ? { code: 'ACTIVE', ar: 'نشط', en: 'Active' } : (rawPerms(r).pending === true ? { code: 'PENDING_ACTIVATION', ar: 'بانتظار التفعيل', en: 'Pending activation' } : { code: 'SUSPENDED', ar: 'موقوف', en: 'Suspended' }));
const accRow = (r) => ({ id: r.id, username: r.username, name: r.name, active: !!r.active, status_i18n: accStatus(r), perms: permsOf(r), must_change: !!r.must_change, last_login: r.last_login || null, created_at: r.created_at, member: rawPerms(r).member === true, pending: rawPerms(r).pending === true, by: rawPerms(r).by || '' });
const newUsername = (party) => { const baseName = party.code.toLowerCase(); let username = baseName, n = 1; while (D.db.prepare('SELECT 1 FROM users WHERE username=?').get(username)) username = `${baseName}-${++n}`; return username; };

// ---------- خريطة الطلب: عربيات الطلب الواحدة + مواقعها في رد واحد ----------
// إحداثيات المدن الرئيسية (خط مستقيم). أي مكان مسجل في الأماكن بإحداثياته يأخذ الأولوية عليه.
const normPlace = (s) => String(s || '').split(/[—\-–(]/)[0].trim().replace(/^ال/, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ');
// إحداثيات المدن الرئيسية (خط مستقيم). وأي مكان مسجل في «الأماكن» بإحداثياته يأخذ الأولوية على هذا القاموس.
const CITY_RAW = {
  'القاهرة': [30.04442, 31.235712], 'الإسكندرية': [31.200092, 29.918739], 'أسيوط': [27.178312, 31.185926], 'أسوان': [24.088938, 32.899829],
  'الجيزة': [30.013056, 31.208853], 'شبرا الخيمة': [30.128611, 31.242222], 'بنها': [30.466667, 31.183333], 'طنطا': [30.788457, 31.001862],
  'المحلة الكبرى': [30.970633, 31.166667], 'كفر الشيخ': [31.111735, 30.939737], 'دمنهور': [31.034082, 30.468233], 'دمياط': [31.416479, 31.813327],
  'المنصورة': [31.040948, 31.37847], 'الزقازيق': [30.58768, 31.502], 'بورسعيد': [31.265289, 32.301866], 'الإسماعيلية': [30.596492, 32.271455],
  'السويس': [29.966834, 32.549807], 'العين السخنة': [29.6005, 32.3306], 'شبين الكوم': [30.554971, 31.009018], 'مدينة السادات': [30.366667, 30.533333],
  'السادس من أكتوبر': [29.928542, 30.918805], 'العاشر من رمضان': [30.293714, 31.744227], 'برج العرب': [30.918805, 29.547502], 'الفيوم': [29.308376, 30.84285],
  'بني سويف': [29.066132, 31.099428], 'المنيا': [28.109878, 30.750299], 'ملوي': [27.7314, 30.8416], 'أسيوط الجديدة': [27.1907, 31.2569],
  'سوهاج': [26.559719, 31.694793], 'جرجا': [26.3372, 31.8916], 'طهطا': [26.7693, 31.4953], 'قنا': [26.155124, 32.716013],
  'الأقصر': [25.687243, 32.639636], 'إدفو': [24.9776, 32.8747], 'كوم أمبو': [24.4764, 32.9465], 'الغردقة': [27.257896, 33.811607],
  'سفاجا': [26.7457, 33.9365], 'مرسى علم': [25.0698, 34.9007], 'شرم الشيخ': [27.915817, 34.32995], 'مرسى مطروح': [31.354344, 27.237322],
  'سيوة': [29.2032, 25.5195], 'الواحات البحرية': [28.3486, 28.8653], 'الخارجة': [25.4514, 30.5464], 'الداخلة': [25.5101, 28.9726],
};
const CITY_LL = (() => { const o = {}; for (const k in CITY_RAW) o[normPlace(k)] = CITY_RAW[k]; return o; })();
function llOf(c, name) {
  const nm = normPlace(name); if (!nm) return null;
  for (const pl of ((c && c.R && c.R.places) || [])) {
    const a = normPlace(pl.name), al = normPlace(pl.alias);
    if (!a || (a !== nm && al !== nm)) continue;
    const la = +(pl.lat != null ? pl.lat : pl.latitude), ln = +(pl.lng != null ? pl.lng : pl.longitude);
    if (Number.isFinite(la) && Number.isFinite(ln) && la && ln) return [la, ln];
  }
  return CITY_LL[nm] || null;
}
const kmBetween = (a, b) => { if (!a || !b) return null; const R = 6371, r = (d) => d * Math.PI / 180; const dLat = r(b[0] - a[0]), dLng = r(b[1] - a[1]); const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLng / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const bearBetween = (a, b) => { if (!a || !b) return null; const r = (d) => d * Math.PI / 180; const dLng = r(b[1] - a[1]); const y = Math.sin(dLng) * Math.cos(r(b[0])); const x = Math.cos(r(a[0])) * Math.sin(r(b[0])) - Math.sin(r(a[0])) * Math.cos(r(b[0])) * Math.cos(dLng); return Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360); };
// ---------- حارس المواقع: لا عربية تظهر في البحر أو خارج حدود مصر ----------
let GEO = null; try { GEO = require('./geo-guard'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1519' }); GEO = null; }
const geoSeen = new Map();
// 2026-12-07 (محمد 71950262): ميعاد الدفع. أعمدة العقود تُضاف عند أول استخدام لأن الجدول يُعمل في ملف آخر
const ensureCtPayCols = () => { try { const cols = D.db.prepare("PRAGMA table_info(client_contracts)").all().map(r => r.name); for (const [c, t] of [['pay_terms', 'TEXT'], ['advance_pct', 'REAL']]) if (!cols.includes(c)) D.db.exec('ALTER TABLE client_contracts ADD COLUMN ' + c + ' ' + t); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:634' }); } };
function geoAlert(code, plate, why, ll) {
  try {
    const k = code + '|' + why; const now = Date.now();
    if (geoSeen.get(k) && now - geoSeen.get(k) < 10 * 60000) return;   // تنبيه واحد كل ١٠ دقايق لنفس الحالة
    geoSeen.set(k, now);
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1528' });}
  try { console.warn('[geo-guard] ' + code + ' | ' + (plate || '') + ' | ' + why + ' | ' + (+ll[0]).toFixed(5) + ',' + (+ll[1]).toFixed(5)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1529' });}
  try { if (typeof D.audit === 'function') D.audit('system', 'geo_pos_alert', 'operations', code, { why: why, lat: +ll[0], lng: +ll[1], plate: plate || null }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1530' });}
  try { const NT = require('./notify');
        if (out.status === require('./terms').T.OP_INCOMPLETE) {   // مهمة لمسؤول التشغيل يكمّل البيانات قبل ما الرحلة تتسند لسواق
          try { const asg = NT.opsEmployee(); if (asg) D.insert('tasks', { title: ('ناقص بيانات — ' + code + ' ' + (out.from_place || '') + ' ← ' + (out.to_place || '')).slice(0, 200), assignee: asg, status: 'جديدة', priority: 'عالية', kind: 'مخرج', scope: 'شغل', related: code, party: party.code, link_state: 'مرتبط تلقائي', details: ('الطلب ناقص: ' + out.missing_data + '. المطلوب: تكميل البيانات قبل ما الرحلة تتسند لسواق.').slice(0, 600), requested_by: u.username, needs_approval: 'لا' }, u.username); } catch (e) { console.error('missing task', e.message); }
        } _notifyTyped(NT.staff(['operations', 'admin', 'executive']), { title: 'تنبيه موقع عربية', body: (plate || code) + ': ' + why, url: '/staff/#/operations/' + code, tag: 'geo-' + code }, 'trip'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1534' });}
}
function lastRaw(opCode) {
  try { return D.db.prepare('SELECT lat,lng,acc,speed,ts,unverified FROM track_points WHERE operation=? ORDER BY ts DESC, id DESC LIMIT 1').get(opCode) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1537' }); return null; }
}
function orderView(u, code) {
  const x = context(u); if (!x) return null; const { c, p, kind, perms } = x;
  if (kind !== 'client') return null;                       // خريطة الطلب للعميل صاحب الطلب بس
  const f = (c.R.offers || []).find(r => r.code === code && r.client === p.code);
  if (!f) return null;
  const from_ll = llOf(c, f.from_place), to_ll = llOf(c, f.to_place);
  const ops = mineOps(c, p.code, kind).filter(o => o.offer === code);
  const trucks = ops.map(o => {
    const s = shipment(c, o, kind, perms);
    const t = { code: o.code, truck: o.truck || null, driver_name: o.driver_name || '', status: o.status, stage: s.stage, cancelled: !!s.cancelled, client_ok: s.client_ok || null, can_decide: !!s.can_decide, live: s.live || null, path: (function () { try { return require('./track').pathOf(o.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1548' }); return []; } })() };
    // RADAR-PLATE-HIDDEN-UNTIL-AGREED (قرار محمد 282016341): خريطة الطلب للعميل كمان — اللوحة بعد «تم الاتفاق» بس.
    if (String((f && f.status) || '') === STG.OFFER_AGREED) t.plate = o.plate || null;
    if (t.live) {
      let trail = [];
      try { trail = D.db.prepare('SELECT lat,lng FROM track_points WHERE operation=? AND ts>=? ORDER BY ts, id').all(o.code, Date.now() - 10 * 60000).map(r => [r.lat, r.lng]); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1553' }); trail = []; }
      if (trail.length > 80) { const step = Math.ceil(trail.length / 80); trail = trail.filter((_, i) => i % step === 0); }
      t.trail = trail;
      if (GEO) {
        const raw = lastRaw(o.code) || { lat: t.live.lat, lng: t.live.lng, acc: t.live.acc, speed: t.live.speed, ts: Date.parse(t.live.at) || Date.now(), unverified: t.live.unverified ? 1 : 0 };
        const g = GEO.guard([+raw.lat, +raw.lng], from_ll, to_ll);
        if (!g.ok) { geoAlert(o.code, t.plate, g.why, [raw.lat, raw.lng]); t.live = null; t.pos_flag = 'hidden'; t.pos_note = g.why; return t; }
        if (g.corrected) {
          const age = Math.max(0, Math.round((Date.now() - Number(raw.ts)) / 60000));
          t.live = { lat: g.ll[0], lng: g.ll[1], acc: raw.acc, speed: raw.speed, at: new Date(Number(raw.ts)).toISOString(), age_min: age, unverified: !!raw.unverified, state: t.live.state, corrected: true };
          t.pos_flag = 'corrected'; t.pos_note = g.why;
          geoAlert(o.code, t.plate, g.why, [raw.lat, raw.lng]);
        }
        if (g.off_area) { t.pos_flag = 'off_area'; t.pos_note = g.why; geoAlert(o.code, t.plate, g.why, [raw.lat, raw.lng]); }   // برّه قائمة الدول المسموحة: تنبيه فقط — الموقع يبقى ظاهر
        if (t.trail && t.trail.length) { const okTrail = t.trail.filter(q => GEO.isLand(+q[0], +q[1])); t.trail = okTrail.length > 1 ? okTrail : []; }
      }
      const ll = [t.live.lat, t.live.lng];
      t.bearing = trail.length > 1 ? bearBetween(trail[trail.length - 2], trail[trail.length - 1]) : (from_ll ? bearBetween(from_ll, ll) : null);
      const left = to_ll ? kmBetween(ll, to_ll) : null;
      t.km_left = left == null ? null : Math.round(left);
      const sp = t.live.speed && t.live.speed > 5 ? t.live.speed : 50;   // خط مستقيم: سرعة الشاحنة الحالية، وإلا 50 كم/س
      t.eta_min = left == null ? null : Math.max(1, Math.round(left / sp * 60));
    }
    return t;
  });
  return { code: f.code, trucks_needed: f.trucks_needed != null ? f.trucks_needed : null, state: f.status || f.state || null, cargo: f.cargo || '', tons: f.tons != null ? f.tons : null, from_place: f.from_place || '', from_place_name: placeNameOf(f.from_place), to_place: f.to_place || '', to_place_name: placeNameOf(f.to_place), from_ll, to_ll, trucks };
}
// 2026-12-15 (قرار محمد): حد الحمولة لكل نوع عربية — تحذير حتى +tol%، ورفض على السيرفر فوق ذلك
let _lcReady = false;
function ensureLoadCols() {
  if (_lcReady) return; _lcReady = true;
  try { const cols = new Set(D.db.prepare('PRAGMA table_info(offers)').all().map(r => r.name)); for (const [c, t] of [['load_limit_ton', 'REAL'], ['load_over_pct', 'REAL'], ['load_confirm_by', 'TEXT'], ['load_confirm_at', 'TEXT'], ['load_gross_ton', 'REAL'], ['load_tare_ton', 'REAL']]) if (!cols.has(c)) D.db.exec('ALTER TABLE offers ADD COLUMN ' + c + ' ' + t); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:694' }); }
  try { const tc = new Set(D.db.prepare('PRAGMA table_info(trucks)').all().map(r => r.name)); if (!tc.has('empty_weight_ton')) D.db.exec('ALTER TABLE trucks ADD COLUMN empty_weight_ton REAL'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:695' }); }
}
// 2026-12-15 (قرار محمد): «نقل متعدد» و«نقل حاويات» — أعمدة حقيقية على الطلب والنقلة (إضافة بس)
let _tcReady = false;
function ensureTripCols() {
  if (_tcReady) return; _tcReady = true;
  const cols = [['stops', 'TEXT'], ['container_no', 'TEXT'], ['container_type', 'TEXT'], ['container_weight', 'REAL']];
  for (const tbl of ['offers', 'operations']) {
    try { const have = new Set(D.db.prepare('PRAGMA table_info(' + tbl + ')').all().map(r => r.name)); for (const [c, t] of cols) if (!have.has(c)) D.db.exec('ALTER TABLE ' + tbl + ' ADD COLUMN ' + c + ' ' + t); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:703' }); }
  }
}
const STOP_TYPE = { load: 'load', 'تحميل': 'load', pickup: 'load', unload: 'unload', 'تسليم': 'unload', delivery: 'unload' };
function normalizeStops(b, bad) {
  const raw = b.stops;
  if (raw == null || raw === '') { delete b.stops; return; }
  let arr = raw; if (typeof raw === 'string') { try { arr = JSON.parse(raw); } catch (e) { throw bad('stops يجب أن تكون مصفوفة نقاط. أرسلها كـJSON array مثل [{"type":"load","place":"المخزن"}].'); } }
  if (!Array.isArray(arr)) throw bad('stops يجب أن تكون مصفوفة نقاط مرتّبة. أرسلها كـJSON array من الكائنات.');
  if (arr.length > 12) throw bad('أقصى عدد نقاط في الرحلة 12 وانت بعت ' + arr.length + '. قلّل النقاط لـ12، أو قسّم الرحلة على أكثر من طلب.');
  const out = arr.map((s, i) => {
    if (!s || typeof s !== 'object') throw bad('النقطة رقم ' + (i + 1) + ' غير صالحة. كل نقطة يجب أن تكون أوبجكت به type و place.');
    const type = STOP_TYPE[String(s.type || s.kind || '').trim()];
    if (!type) throw bad('نوع النقطة رقم ' + (i + 1) + ' يجب أن يكون load (تحميل) أو unload (تسليم). عدّلها وأرسل الطلب مرة أخرى.');
    const place = String(s.place || s.place_name || '').trim().slice(0, 120);
    if (!place) throw bad('نقطة رقم ' + (i + 1) + ': اكتب المكان في الحقل place، وبعدها أرسل مرة أخرى.');
    const date = String(s.date || '').trim();
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw bad('نقطة رقم ' + (i + 1) + ': التاريخ يجب أن يكون YYYY-MM-DD مثل 2026-12-16 — عدّله وأرسل مرة أخرى.');
    return { seq: i + 1, type, place, date: date || null, notes: String(s.notes || s.note || '').trim().slice(0, 200) || null };
  });
  if (!out.length) { delete b.stops; return; }
  b.stops = JSON.stringify(out);
}
function normalizeContainer(b, bad) {
  const cn = String(b.container_no || '').trim().toUpperCase();
  if (cn) { if (!/^[A-Z0-9-]{4,20}$/.test(cn)) throw bad('رقم الحاوية (container_no) يجب أن يكون 4 إلى 20 حرفًا/رقمًا إنجليزيًا مثل MSKU1234567. اكتبه وأرسل مرة أخرى.'); b.container_no = cn; } else delete b.container_no;
  const ct = String(b.container_type || '').trim().slice(0, 30);
  if (ct) b.container_type = ct; else delete b.container_type;
  if (b.container_weight == null || String(b.container_weight).trim() === '') delete b.container_weight;
  else { const cw = Number(String(b.container_weight).replace(/[,\s]/g, '')); if (!(cw > 0) || cw > 45000) throw bad('وزن الحاوية (container_weight) بالكيلوجرام يجب أن يكون بين 1 و45000 — اكتب الوزن بالكيلو زي 28000.'); b.container_weight = Math.round(cw * 100) / 100; }
  if (String(b.trip_type || '').indexOf(require('./terms').T.CONTAINERS) !== -1 && !b.container_no) throw bad('نوع النقل «حاويات» ويحتاج رقم الحاوية. اكتب container_no، أو غيّر نوع النقل إن لم يكن حاويات.');
}
function loadGuard(truckType, cargoTon, b, u, bad) {
  ensureLoadCols();
  const S = D.getSettings();
  const specs = M.truckSpecs(S.lists);
  const sp = specs[String(truckType || '').trim()];
  const gross = sp && Number(sp.gross_kg) > 0 ? Math.round(Number(sp.gross_kg) / 10) / 100 : null;
  const tare = sp && Number(sp.empty_kg) > 0 ? Math.round(Number(sp.empty_kg) / 10) / 100 : null;
  const load = Number(cargoTon) || 0;
  if (!(load > 0)) return null;
  const allowed = sp && sp.max_load_kg != null && Number(sp.max_load_kg) > 0 ? Math.round(Number(sp.max_load_kg) / 10) / 100 : null;
  // قرار محمد 2026-12-15: نوع بدون مواصفة أو بدون حد مسجل = تحذير وليس رفضًا — فالرفض بسبب بياناتنا وليس ذنب العميل
  if (!(allowed > 0)) return { gross, tare, allowed: null, over: null, fee: 0, by: null, at: null, needs_confirm: true, warning: 'حد هذا النوع غير مسجل، راجع الحمولة مع فريق ديزل' };
  const over = Math.round((load - allowed) / allowed * 10000) / 100;
  const tol = Number(S.load_tolerance_pct == null ? 30 : S.load_tolerance_pct);
  const free = Number(S.load_free_pct == null ? 5 : S.load_free_pct);
  const feePer = Number(S.load_over_fee_egp == null ? 35 : S.load_over_fee_egp);
  const maxAllowed = Math.round(allowed * (1 + tol / 100) * 100) / 100;
  if (over > tol) throw bad('الحمولة ' + load + ' طن للعربية، والمسموح لنوع «' + truckType + '» ' + allowed + ' طن (وزن إجمالي على المحاور ' + gross + ' − وزن فارغ ' + tare + ') — أقصى تجاوز مدفوع ' + tol + '% = ' + maxAllowed + ' طن، وما فوق ذلك ممنوع على الكباري. قلّل الحمولة أو زد عدد العربيات.');
  let fee = 0;
  if (over > 0) {
    const ok = b && (b.load_confirm === true || b.load_confirm === 1 || b.load_confirm === '1');
    if (!ok) throw bad('الحمولة أعلى من المسموح لنوع «' + truckType + '» بـ' + over + '% (' + load + ' من ' + allowed + ' طن) — مسموح لحد ' + tol + '% بتأكيد صريح' + (over > free ? '، وفوق ' + free + '% بيتحسب ' + feePer + ' ج عن كل طن زايد' : '') + '. أكّد الزيادة (load_confirm=true) أو قلّل الحمولة.');
    if (over > free) fee = Math.round((load - allowed) * feePer * 100) / 100;
    return { gross, tare, allowed, over, fee, by: u.username, at: D.now() };
  }
  return { gross, tare, allowed, over: 0, fee: 0, by: null, at: null };
}

// إسناد/تغيير العربية والسواق على نقلة — نفس المنطق لبوابة المالك وللوكيل المدير (قرار محمد 2026-12-15)
function assignOp(xa, u, o, ba) {
  // 2653: بعد الإسناد، العميل بيوصله إشعار إن عربية مستنية موافقته (يفتح صفحة النقلة)
  const _assignOut = _assignOp(xa, u, o, ba);
  try { if (o && o.client) require('./notifbell').truckApprovalNeeded({ code: o.code, client: o.client }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1657' });}
  return _assignOut;
}
function _assignOp(xa, u, o, ba) {
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const forbid = (m) => Object.assign(new Error(m), { status: 403 });
  const nf = (m) => Object.assign(new Error(m), { status: 404 });
  if (!o) throw nf('الرحلة ليست على حسابك');
  const PAST = require('./opsaccept').PAST_START;
  if (PAST.indexOf(String(o.status || '')) >= 0 || String(o.status || '') === STG.OP_CANCELED) throw bad('الرحلة بدأت أو ملغاة — لا تغيير بعد البداية');
  const tk = xa.c.maps.trk.get(String(ba.truck || o.truck || '').toUpperCase());
  if (!tk) throw bad('اختار عربية من أسطولك');
  const mineT = (xa.kind === 'supplier' && tk.supplier === xa.p.code) || require('./truckmanagers').isManager(tk.code, xa.p.code);
  if (!mineT) throw forbid('هذه العربية ليست على حسابك');
  if (!AP.isApproved(tk)) throw bad('العربية غير معتمدة من الإدارة');
  { try { require('./truckgate').assertAssign(tk.code, o.truck, { user: u && u.username, op: o.code, path: 'portal' }); } catch (_tg) { if (_tg && _tg.status === 400) throw bad(_tg.message); throw _tg; } }   // 2026-12-31 (قرار محمد 319276076): عربية موقوفة ما تتسندش — الفحص قبل بوابة الرخصة
  // ASSIGN-TRUCK-BUSY-BYPASS (٢ يناير ٢٠٢٧): عربية واحدة = نقلة نشطة واحدة. الفحص ده كان في مسار الإنشاء بس،
  //   فالمالك/الوكيل كان يقدر يسند نفس العربية لنقلة تانية من البوابة. بقى نفس دالة server.js (truckgate.assertFree).
  require('./truckgate').assertFree(tk.code, o.code, { user: u && u.username, path: 'portal' });
  { const _tl = require('./licgate').truckAssignIssues(tk.code, o.truck, xa.c.today); if (_tl.length) throw bad('لن تُسند العربية قبل الرخصة: ' + _tl.map(i => i.msg).join(' · ')); }   // 2026-12-20 (أمر main)
  if (['في صيانة', 'خارج الخدمة'].indexOf(String(tk.status || '')) >= 0) throw bad('العربية حالتها «' + tk.status + '» — غيّر حالتها الأول');
  const dcode = String(ba.driver || o.driver || '').toUpperCase();
  const dr = xa.c.R.drivers.find(r => r.code === dcode);
  if (!dr) throw bad('اختار سواق من سواقينك');
  const mineD = (xa.c.maps.supDrivers.get(xa.p.code) || new Set()).has(dcode) || !!D.db.prepare('SELECT 1 FROM driver_invites WHERE party=? AND driver=?').get(xa.p.code, dcode) || !!D.db.prepare('SELECT 1 FROM driver_links WHERE party=? AND driver=?').get(xa.p.code, dcode) || !!D.db.prepare('SELECT 1 FROM drivers WHERE code=? AND agent=?').get(dcode, xa.p.code);
  if (!mineD) throw forbid('هذا السواق ليس على حسابك');
  if (!AP.isApproved(dr)) throw bad('السواق غير معتمد من الإدارة');
  try { require('./assigngate').assertAssign(dcode); } catch (_ag) { if (_ag && _ag.status === 400) throw bad(_ag.message); throw _ag; }   // 2026-12-17 (أمر محمد): بوابة الإسناد نفسها — هذا المسار يكتب على النقلة دون أن يمر على server.js
  // OWNER-APPROVE-ASSIGN-500 (٢٠٢٦-١٢-٣٠): كان بينادي send() جوه _assignOp وsend مش في نطاقها ⇒ ReferenceError ⇒ ٥٠٠ لكل إسناد من المالك.
  //   الدالة بترجّع القيمة والراوت هو اللي بيبعت (زي باقي الفروع).
  if (String(o.truck || '') === tk.code && String(o.driver || '') === dcode) return { ok: true, unchanged: true, truck: tk.code, driver: dcode };
  const oldA = { truck: o.truck || null, driver: o.driver || null };
  // TRUCK-CHANGE-NEEDS-REASON (٢٠٢٦-١٢-٣٠، قرار محمد 313726452): تغيير العربية أو السواق ممنوع إلا بسبب مسجّل.
  //   العربية بالسواق اتحاد واحد — التغيير بلا سبب بيضيّع قبول السواق وموافقة المالك ويبوّظ الرحلة.
  { const _tc = String(oldA.truck || '') !== String(tk.code || ''); const _dc = String(oldA.driver || '') !== String(dcode || '');
    const _why = String(ba.change_reason || ba.reason || '').trim();
    if ((_tc || _dc) && _why.length < 3) throw bad('تغيير العربية أو السواق ممنوع إلا بسبب مسجّل (عطل · حادث · عربية خرجت من الخدمة). اكتب السبب.');
    // CLIENT-NOTIFY-TRUCK-CHANGE (٣٠/١٢/٢٠٢٦، محمد 313734763): «والعميل يتبلغ» — إشعار بالعربية القديمة والجديدة والسبب،
    //   والتبليغ يتسجل (مين اتبلغ ومتى). لو التبليغ فشل أو مفيش حساب للعميل بيفضل في «محتاج تبليغ» (activities مفتوح).
    if (_tc) { try {
      const _now = new Date().toISOString();
      let _cl = ''; try { const _of = o.offer ? D.get('offers', o.offer) : null; _cl = (_of && _of.client) || o.client || ''; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1695' });}
      let _uid = 0; try { const _pt = _cl ? D.get('parties', _cl) : null; _uid = _pt && _pt.user_id ? +_pt.user_id : 0; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1696' });}
      const _msg = 'اتغيرت عربية النقلة ' + o.code + ': من ' + (oldA.truck || '—') + ' إلى ' + tk.code + '. السبب: ' + _why;
      D.insert('activities', { ref_e: 'operation', ref_code: o.code, kind: 'تبليغ تغيير عربية', note: _msg, done: 0, created_at: _now, created_by: u.username });
      if (_uid) { const _n = _notifyTyped([_uid], { title: 'تغيير عربية في نقلتك', body: _msg, url: '#/ops/' + o.code, tag: 'truck_change:' + o.code }, 'truck_change');
        if (_n) { try { D.run("UPDATE activities SET notified_at=?, done=1 WHERE ref_code=? AND kind='تبليغ تغيير عربية' AND notified_at IS NULL", [_now, o.code]); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1700' });} } }
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1701' });} }
    if (_why) { try { D.audit(u.username, 'truck_change_reason', 'operations', o.code, { from: oldA, to: { truck: tk.code, driver: dcode }, reason: _why.slice(0, 300), truck_changed: _tc, driver_changed: _dc }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1702' });} } }
  const atA = D.now();
  D.tx(() => {
    D.update('operations', o.code, { truck: tk.code, driver: dcode, supplier_snap: (tk.supplier || null), assigned_at: atA, assigned_by: u.username, assigned_source: (xa.kind === 'agent' ? 'agent_portal' : 'owner_portal'), client_ok: (String(o.truck || '') !== String(tk.code || '') ? 'بانتظار موافقة العميل' : o.client_ok), client_ok_at: (String(o.truck || '') !== String(tk.code || '') ? null : o.client_ok_at), owner_ok: null, owner_ok_at: null, owner_ok_by: null, owner_ok_note: null, driver_ok: null, driver_ok_at: null, driver_ok_by: null, driver_ok_note: null }, u.username);
    D.audit(u.username, 'op_owner_assign', 'operations', o.code, { from: oldA, to: { truck: tk.code, driver: dcode }, at: atA });
    try { require('./pflow').event(o.code, 'owner_assign', xa.kind, u.username, null, (oldA.truck || '—') + ' → ' + tk.code + ' · ' + (oldA.driver || '—') + ' → ' + dcode, 'portal'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1707' });}
  });
  try { require('./stages').ensureAssigned(o.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1709' });}
  try { const NTA = require('./notify'); NTA.notify(NTA.driverUsers(dcode), { title: 'نقلة جديدة عليك', body: 'النقلة ' + o.code + '. افتح التطبيق للتفاصيل.', url: '/driver/#/home', tag: 'drv-assign-' + o.code + '-' + atA, type: 'trip', ref_type: 'trip', ref_code: o.code }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1710' });}
  D.bump();
  return { ok: true, truck: tk.code, driver: dcode, from: oldA, at: atA };
}

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf } = ctx;
  // CLIENT-WALLET (٢٩ ديسمبر ٢٠٢٦ — بنود CLIENT-WALLET · -CORE · -TOPUP · -PAY-TRIP · -REFUND):
  //   محفظة العميل فوق نفس رصيد client_credits (مفيش رصيد تاني)، والحسابات بتعتمد الشحن والاسترجاع.
  if ((p[0] === 'portal' || p[0] === 'fin') && p[1] === 'wallet') {
    const CW = require('./clientwallet');
    let _wb = null;
    if (method === 'POST' || method === 'PUT') {
      const _hasWB = Number(req.headers['content-length'] || 0) > 0 || String(req.headers['transfer-encoding'] || '').length > 0;
      _wb = _hasWB ? await readBody(req, 20000) : {};
    }
    if (CW.serve(p, method, { u, b: _wb, res, send, bad, nf, forbid, context })) return true;
  }
  if (p[0] === 'portal' && await require('./dwell').route({ req, res, p, method, u, send, readBody, bad, forbid, nf })) return true;   // 2026-12-15: العطلة — تأكيد العميل وقراءة الحالة
  if (p[0] === 'portal' && await require('./weigh').route({ req, res, p, method, u, send, readBody, bad, forbid, nf })) return true;   // 2026-12-15: الميزان
  if (p[0] === 'portal' && await require('./tripagree').route({ req, res, p, method, u, send, readBody, bad, forbid, nf })) return true;   // ٢٠٢٨-١٢-٢٨: بطاقة اتفاق النقلة — العميل يشوف سطور الفاتورة ويأكد بالبصمة

  // 2026-12-24 (docs-1219): قراءة وتوقيع إقرار الجدارة الائتمانية
  if (p[0] === 'portal' && p[1] === 'credit-ack' && !p[2]) {
    const _xc = context(u); const party = _xc && _xc.p;
    if (!party) throw forbid('الحساب مش مربوط بطرف');
    if (method === 'GET') {
      const limit = Number(party.credit_limit) || 0, days = Number(party.credit_days) || 0;
      const a = D.db.prepare('SELECT * FROM credit_acks WHERE party=? ORDER BY id DESC LIMIT 1').get(String(party.code || ''));
      const _ackOut = a ? { signed_at: a.at || null, limit_egp: Number(a.limit_amount) || 0, days: Number(a.credit_days) || 0, version: a.version || null } : null;
      return send(res, 200, { limit_egp: limit, days: days, ack: _ackOut, valid: creditAckValid(party).ok }), true;
    }
    if (method === 'POST') {
      const bb = await readBody(req, 2000);
      if (bb.accept !== true) throw bad('اكتب موافقتك على الإقرار.');
      // CLIENT-CREDIT-ACK (٢٩ ديسمبر ٢٠٢٦ — قرار محمد): الائتمان الافتراضي **صفر**، والإقرار لازم يشتغل
      // على الصفر كوضع عادي (الدفع كاش/قبل التحميل) مش يترفض كأنه «مفيش حد». الحد الموجب هو اللي محتاج أيام.
      const limit = Number(party.credit_limit) || 0, days = Number(party.credit_days) || 0;
      if (limit > 0 && !(days >= 1)) throw bad('الحد الائتماني محدد من غير عدد أيام سداد — كلّم الشركة الأول.');
      // CLIENT-CREDIT-ACK (٢٩ ديسمبر ٢٠٢٦): `ip` مش موجود في نطاق route (كان ReferenceError ⇒ الإقرار عمره ما اتسجل).
      const _ipAck = String((req && req.socket && req.socket.remoteAddress) || '');
      D.db.prepare('INSERT INTO credit_acks(party,limit_amount,credit_days,version,at,by,ip) VALUES(?,?,?,?,?,?,?)')
        .run(String(party.code || ''), limit, days, '2026-12-19', D.now(), String(u.username || party.code || ''), _ipAck);   // 2026-12-24 (أمر-٣٠٥): ترتيب القيم كان مزحوم — version/at/by/ip
      return send(res, 200, { ok: true, limit_egp: limit, days: days }), true;
    }
  }
  if (p[0] === 'portal' && p[1] === 'role' && !p[2]) {   // 2026-12-15 (قرار محمد): تبديل الدور النشط على الجلسة
    if (u.role !== ROLE) throw forbid('هذه الصفحة لحسابات الأطراف فقط');
    if (method === 'GET') return send(res, 200, Object.assign({ ok: true }, require('./partyroles').view(u))), true;
    if (method !== 'POST') throw bad('استخدم POST لتبديل الدور.');
    const b = (await readBody(req, 2000)) || {};
    try {
      const hit = require('./partyroles').setActive(u, b.party, b.party_role);
      const v = require('./partyroles').view(u);
      return send(res, 200, { ok: true, active_party: v.active_party, party_role: hit.party_role, kind: hit.kind, party: { code: hit.party, name: hit.name, name_en: (hit.name_en || hit.name || '') }, roles: v.roles, message: 'بقى الدور النشط: ' + hit.name + '. الشاشات ستتغير على هذا الدور، وترجع لأي دور آخر من نفس الزرار.' }), true;
    } catch (e) { if (e.status === 403) throw forbid(e.message); throw bad(e.message); }
  }

  // PORTAL-ACCOUNT-NOT-LINKED-DEADEND (٢٩ ديسمبر ٢٠٢٦): كان الحساب المسجّل من غير طرف بيشوف شاشة فاضية ورسالة
  //   «حسابك مش مربوط بطرف» مكررة، ومفيش أي مسار يربطه. بقى: طلب ربط متسجل + تنبيه للتشغيل + حالة بتظهر للعميل.
  if (p[0] === 'portal' && p[1] === 'link-request' && !p[2]) {
    if (u.role !== ROLE) throw forbid('هذه الصفحة لحسابات الأطراف فقط');
    const _ip = String((req && req.socket && req.socket.remoteAddress) || '');
    const latest = () => D.db.prepare('SELECT id,party_code,phone,note,status,created_at FROM party_link_requests WHERE user_id=? ORDER BY id DESC LIMIT 1').get(u.id) || null;
    if (method === 'GET') return send(res, 200, { ok: true, linked: !!u.party, party: u.party || null, request: latest() }), true;
    if (method !== 'POST') throw bad('استخدم POST لإرسال طلب الربط.');
    if (u.party) throw bad('حسابك مربوط بالفعل — مفيش حاجة تتربط.');
    const b = (await readBody(req, 3000)) || {};
    const pc = String(b.party_code || '').trim().slice(0, 40);
    const ph = String(b.phone || '').replace(/[^0-9+]/g, '').slice(0, 20);
    const note = String(b.note || '').trim().slice(0, 400);
    if (!pc && !ph && !note) throw bad('اكتب كود الشركة أو رقم موبايلك المتعامل بيه مع ديزل، أو ملاحظة قصيرة — عشان نلاقي حسابك.');
    const open = latest();
    if (open && open.status === 'بانتظار الربط') {
      D.db.prepare("UPDATE party_link_requests SET party_code=COALESCE(NULLIF(?,''),party_code), phone=COALESCE(NULLIF(?,''),phone), note=COALESCE(NULLIF(?,''),note) WHERE id=?").run(pc, ph, note, open.id);
    } else {
      D.db.prepare('INSERT INTO party_link_requests(user_id,username,party_code,phone,note,status,created_at,ip) VALUES(?,?,?,?,?,?,?,?)').run(u.id, String(u.username || ''), pc || null, ph || null, note || null, 'بانتظار الربط', D.now(), _ip);
    }
    try { const NT = require('./notify'); const ids = NT.staff(['admin', 'executive', 'ops']); if (ids.length) NT.safe(() => NT.notify(ids, { title: 'طلب ربط حساب طرف', title_en: 'Party link request', body: 'حساب ' + String(u.username || '') + ' عايز يتربط بطرف' + (pc ? ' (' + pc + ')' : '') + '.', body_en: 'Account ' + String(u.username || '') + ' asked to be linked to a party' + (pc ? ' (' + pc + ')' : '') + '.', url: '/staff/#/users', tag: 'linkreq-' + u.id, type: 'accounts' })); } catch (e) { require('./procsafe').note('swallowed_notify:linkreq', e, { where: 'portal.js:link-request' }); }
    try { D.audit(String(u.username || ''), 'portal_link_request', 'users', String(u.id), { party_code: pc || undefined, has_phone: !!ph }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1789' }); }
    return send(res, 200, { ok: true, request: latest() }), true;
  }

  if (p[0] === 'portal') {
    if (u.role !== ROLE) throw forbid('هذه الصفحة لحسابات الأطراف فقط');
    // UJ-PLAN-1 (2026-12-22): الجسم ماكانش بيتبعت للموزّع أصلًا (b مش معرّف في route) — فأي POST/PUT للخطط
    // كان بيوصل بـ b=null وبيرجع 400 «اكتب المسار». بنقرا الجسم هنا ونمرّره.
    // UJ-PLAN-12: DELETE بييجي من غير جسم — readBody كان بيرمي «JSON غير صالح» فالحذف ماكانش بيشتغل.
    { const _hasBody = Number(req.headers['content-length'] || 0) > 0 || String(req.headers['transfer-encoding'] || '').length > 0;
      const _pb = (method === 'POST' || method === 'PUT' || method === 'DELETE') ? (_hasBody ? await readBody(req, 13e6) : null) : (typeof b !== 'undefined' ? b : null);
      if (require('./transportplans').serve(p, method, { u, b: _pb, res, send, bad, nf, forbid, context })) return true;
      // خطة النقل: نفس التوقيع ونفس الـcontext — وبنفس الحماية (وجود الملف) عشان مايكسرش البوابة لو لسه ماوصلش
      if (require('fs').existsSync(require('path').join(__dirname, 'contractplans.js')) && require('./contractplans').serve(p, method, { u, b: _pb, res, send, bad, nf, forbid, context })) return true;
      // TRIP-STAGES-WITH-VALUES: قراءة مراحل النقلة وتسجيل قيمة المرحلة من العميل/الوكيل صاحب النقلة
      // PORTAL-ACCOUNT-NOT-LINKED-DEADEND: حساب بلا طرف كان بيضرب TypeError هنا (500) بدل ما المسار يرفض بـNO_PARTY
      if (SV_STAGES && SV_STAGES.serve(p, method, { party: (context(u) || { p: {} }).p.code, b: _pb, res, send, forbid })) return true; }
    if (p[1] === 'tenders' && !p[2] && method === 'POST') {   // TENDER-CREATE-MISSING: العميل ينشئ مناقصة بنفسه
      const _xtc = context(u); if (!_xtc) throw noParty();
      if (_xtc.kind !== 'client') throw forbid('إنشاء مناقصة من حساب العميل بس.');
      return send(res, 200, require('./clienttenders').create(_xtc.p.code, u, await readBody(req, 40000))), true;
    }
    // CLIENT-THEME-SETTINGS (٢٩ ديسمبر ٢٠٢٦): الثيم واللغة على الحساب مش على الجهاز
    { const _CP = require('./clientprefs');
      if (_CP.serve(p, method, { u, b: (method === 'PUT' || method === 'POST') ? await readBody(req, 4000) : null, res, send, bad })) return true; }
    // بند ٤١٤: طلبات تعديل العميل بعد التسعير/التعاقد (reqchange.js) — العميل ينشئ ويقرأ طلباته هو بس
    if (p[1] === 'request-changes' && !p[2]) {
      const RC = require('./reqchange'); const xr = context(u); if (!xr) throw noParty();
      if (method === 'POST') return send(res, 200, { ok: true, row: RC.create(await readBody(req, 20000), xr.p.code, u) }), true;
      if (method === 'GET') { const qc = (req.url || '').match(/[?&]code=([^&]+)/); return send(res, 200, { rows: RC.rows({ party: xr.p.code, code: qc ? decodeURIComponent(qc[1]) : null }) }), true; }
    }
    // ---- WP-13: إقرار العميل على دفع العهدة (المسار الإلكتروني من التطبيق) ----
    if (p[1] === 'ops' && p[2] && p[3] === 'custody-ack') {
      if (method !== 'POST') throw nf('طريقة غير مدعومة');
      const xc = context(u); if (!xc) throw noParty();
      if (xc.kind !== 'client') throw forbid('إقرار العهدة من حساب العميل بس');
      const code = String(p[2]).trim().toUpperCase();
      const o = mineOps(xc.c, xc.p.code, xc.kind).find(r => r.code === code);
      if (!o) throw nf('الرحلة مش على حسابك');
      // GATES-198: البوابة دالة نقية — ممنوع إقرار على ملغية/باطلة، والحالة غير المعروفة ممنوعة.
      { const _AK = require('./gates').canAcknowledgeCustody(o); if (!_AK.ok) { const _e = bad(_AK.message_ar); _e.code = _AK.code; throw _e; } }
      const bc = (await readBody(req, 4000)) || {};
      try {
        const ack = require('./custodyflow').recordClientAck(code, { mode: 'electronic', signer_kind: bc.signer_kind === 'delegate' ? 'delegate' : 'client', signer_name: bc.signer_name || xc.p.name || u.name, signer_role: bc.signer_role || null, note: bc.note || null, by_user: u.username, ip: require('./netip').clientIp(req) });
        return send(res, 200, { ok: true, ack: { at: ack.at, signer_name: ack.signer_name, signer_kind: ack.signer_kind }, custody_state: require('./custodyflow').summary(code) }), true;
      } catch (e) { if (e.status === 403) throw forbid(e.message); throw bad(e.message); }
    }
    // ---- موافقة/رفض المالك على رحلة شاحنته (قرار محمد 2026-12-07) ----
    if (p[1] === 'ops' && p[2] && p[3] === 'owner') {
      if (method !== 'POST') throw nf('طريقة غير مدعومة');
      const xo = context(u); if (!xo) throw noParty();
      if (xo.kind !== 'supplier' && xo.kind !== 'owner') throw forbid('موافقة المالك من حساب المورد أو المالك فقط');
      let bo = {}; try { bo = (await readBody(req, 4000)) || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1841' }); bo = {}; }
      // UJ-SEC-PARTYROLES (قرار محمد ٢١ ديسمبر ٢٠٢٦): بوابة الاعتماد الواحدة في opsaccept.approveAuthority —
      // مالك العربية أو مسؤول التشغيل اللي المالك عيّنه، وعلى عربيته هو بس. مفيش فحص تاني هنا عشان تفضل بوابة واحدة.
      try { const rr = OA.decideOwner(u, xo.p.code, String(p[2]).trim(), bo.ok === true, bo.note); OT.log({ party: xo.p.code, u, action: bo.ok === true ? 'ship_approve' : 'ship_reject', ref_type: 'operations', ref_code: String(p[2]).trim(), detail: { note: bo.note || null } }); return send(res, 200, rr), true; }
      catch (e) { if (e.status === 403) throw forbid(e.message); if (e.status === 404) throw nf(e.message); throw bad(e.message); }
    }
    // ---- إسناد/تغيير العربية والسواق من المالك أو المورد (قرار محمد 2026-12-15: لازم مالك العربية يسند عربيته) ----
    // ---- OWNER-CANNOT-CREATE-TRIP (٣٠/١٢/٢٠٢٦): المالك ينشئ نقلة — على عربيته هو بس، ومن غير أي حقول فلوس ----
    if (p[1] === 'ops' && !p[2] && method === 'POST') {
      const xo3 = context(u); if (!xo3) throw noParty();
      if (xo3.kind !== 'owner') throw forbid('إنشاء النقلة من حساب المالك فقط في المسار ده');
      const b3 = (await readBody(req, 4000)) || {};
      const truck3 = String(b3.truck || '').trim();
      if (!truck3) throw bad('اختر العربية');
      let owns3 = false;
      try { owns3 = require('./linking').ownsTruck(truck3, xo3.p.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1856' }); owns3 = false; }
      if (!owns3) throw forbid('العربية ' + truck3 + ' مش على حسابك — المالك ينشئ نقلات على عربيته بس.');
      // OWNER-CREATE-TRIP-UNKNOWN-COLUMNS (١ يناير ٢٠٢٧): جدول operations **مفيهوش** from_place/to_place —
      //   الأعمدة الحقيقية `from_place_id` و`to_place_id` (مراجع لجدول places، ومطلوبة على أي نقلة جديدة —
      //   server.js:1071). الراوت كان بيكتب الأسماء على أعمدة مش موجودة ⇒ DINSERT-UNKNOWN-COLUMN ⇒ ٥٠٠.
      //   بنكتب على الأعمدة الحقيقية: الكود لو اتبعت، وإلا الاسم بيتحوّل لكود من الأماكن المسجّلة.
      const placeCode3 = (nameRaw, idRaw, label) => {
        const id = String(idRaw || '').trim();
        if (id) { const row = D.db.prepare('SELECT code FROM places WHERE code=?').get(id); if (!row) throw bad(label + ': المكان (' + id + ') مش مسجل في الأماكن.'); return row.code; }
        const nm = String(nameRaw || '').replace(/\s+/g, ' ').trim();
        if (!nm) throw bad(label + ' مطلوب — اختار المكان.');
        const key = nm.toLowerCase();
        const all = (() => { try { return D.db.prepare('SELECT code, name, name_en FROM places WHERE COALESCE(active,1)=1').all(); } catch (e) { return []; } })();
        const norm = (v) => String(v || '').replace(/\s+/g, ' ').trim().toLowerCase();
        const hit = all.find((x) => norm(x.name) === key) || all.find((x) => norm(x.name_en) === key);
        if (!hit) throw bad(label + ': «' + nm + '» مش مسجل في الأماكن — اختار المكان من القايمة.');
        return hit.code;
      };
      // الحقول المسموحة للمالك: بيانات الرحلة بس. مفيش أسعار ولا عميل ولا مورد ولا أي مبلغ.
      const row3 = {
        truck: truck3,
        driver: String(b3.driver || '').trim() || null,
        from_place_id: placeCode3(b3.from_place, b3.from_place_id, 'مكان التحميل'),
        to_place_id: placeCode3(b3.to_place, b3.to_place_id, 'مكان التنزيل'),
        cargo: String(b3.cargo || '').trim() || null,
        tons: b3.tons != null && b3.tons !== '' ? +b3.tons : null,
        start_date: String(b3.start_date || '').trim() || null,
        status: 'طلب'
      };
      const code3 = D.insert('operations', row3, u.username);
      try { require('./stages').rec(code3, 1, { user: u.username, role: 'owner' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1870' }); }
      try { D.audit(u.username, 'owner_create_trip', 'operations', code3, { truck: truck3, party: xo3.p.code }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1871' }); }
      return send(res, 200, { ok: true, code: code3, truck: truck3 }), true;
    }
    if (p[1] === 'ops' && p[2] && p[3] === 'assign') {
      if (method !== 'POST') throw nf('طريقة غير مدعومة');
      const xa = context(u); if (!xa) throw noParty();
      if (xa.kind !== 'supplier' && xa.kind !== 'owner') throw forbid('الإسناد من حساب المورد أو المالك فقط');
      const ba = (await readBody(req, 4000)) || {};
      const o = mineOps(xa.c, xa.p.code, xa.kind).find(r => r.code === String(p[2]).trim());
      if (!o) throw nf('الرحلة ليست على حسابك');
      // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): «يدير رحلة» صلاحية المالك يوزّعها — عضو الفريق محتاج تفويضها.
      if (xa.perms.member === true && !xa.perms.trip_manage && !xa.perms.owner) throw forbid('إدارة الرحلة محتاجة تفويض «إدارة رحلة» من صاحب الحساب.');
      const rr = assignOp(xa, u, o, ba);
      return send(res, 200, rr), true;
    }
    // ---- تسجيل تواصل العميل مع السائق (واتساب/اتصال) — بعد قبول السواق بس ----
    if (p[1] === 'contact' && p[2]) {
      if (method !== 'POST') throw nf('طريقة غير مدعومة');
      const xc = context(u); if (!xc) throw noParty();
      if (xc.kind !== 'client') throw forbid('التواصل مع السائق من حساب العميل فقط');
      const opCode = String(p[2]).trim();
      const op = (xc.c.R.operations || []).find(o => String(o.code) === opCode);
      if (!op) throw nf('الرحلة غير موجودة');
      if (!xc.perms.driver_phone) throw forbid('لا صلاحية لرؤية تليفون السائق على حسابك');
      if (OA.stateOf(op) !== 'accepted') throw forbid('التواصل مع السائق يفتح بعد قبول السواق للرحلة');
      const drv = xc.c.maps.drv.get(op.driver) || {};
      if (!drv.phone) throw bad('تليفون السائق غير مسجل');
      let bb = {}; try { bb = (await readBody(req, 2000)) || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:1898' }); bb = {}; }
      const ch = bb.channel === 'call' ? 'call' : 'whatsapp';
      ensureDriverContacts();
      const at = D.now();
      D.db.prepare('INSERT INTO driver_contacts(at,operation,driver,driver_code,party,user_id,username,channel,ip,ua) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run(at, opCode, op.driver || null, drv.driver_code || op.driver || null, xc.p.code, u.id, u.username, ch,
          clientIp(req, 60),
          String(req.headers['user-agent'] || '').slice(0, 200) || null);
      D.audit(u.username, 'driver_contact', 'operations', opCode, { channel: ch, driver: op.driver || null, driver_code: drv.driver_code || op.driver || null, party: xc.p.code });
      return send(res, 200, { ok: true, at, channel: ch }), true;
    }
    if (p[1] === 'driver' && !p[2]) {   // p54h41: سجل سائق للمالك نفسه بنفس حساب البوابة (drivers.user_id)
      const gx = context(u); if (!gx) throw noParty(); const gk = gx.kind;
      if (gk !== 'supplier' && gk !== 'owner') throw forbid('وضع السائق لأصحاب الشاحنات فقط');
      if (!gx.perms.owner) throw forbid('وضع السائق لصاحب المؤسسة أو المفوَّض بصلاحية المالك.');
      const DOCS = ['رخصة قيادة', 'بطاقة / سجل تجاري', 'صورة'];
      if (u.role !== 'portal') throw forbid('وضع السائق لحسابات البوابة فقط');   // أي ربط لحساب موظف مرفوض في الكود
      const row = D.db.prepare('SELECT * FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND user_id=?').get(u.id);
      const docs = (code) => D.db.prepare("SELECT id,kind,name,mime,size,created_at,created_by FROM attachments WHERE entity='drivers' AND ref_code=? ORDER BY id DESC").all(String(code || ''));
      if (method === 'GET') return send(res, 200, { driver: row ? { code: row.code, name: row.name, phone: row.phone, license_no: row.license_no || '', license_exp: row.license_exp || null, status: row.status, approval: row.approval } : null, docs: row ? docs(row.code) : [], kinds: DOCS }), true;
      if (method === 'POST') {
        if (row) throw bad('عندك سجل سائق بالفعل (' + row.code + ')');
        const b = await readBody(req);
        const name = String(b.name || u.name || '').trim().slice(0, 80); if (name.length < 3) throw bad('اكتب الاسم كامل');
        const phone = String(b.phone || '').replace(/[^0-9]/g, ''); if (!/^01[0-9]{9}$/.test(phone)) throw bad('اكتب رقم موبايل صحيح (11 رقم يبدأ بـ01)');
        if (D.db.prepare('SELECT 1 FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND phone=?').get(phone)) throw bad('هذا الرقم مسجل لسائق آخر');
        const license_no = String(b.license_no || '').trim().slice(0, 40) || null;
        const license_exp = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(b.license_exp || '')) ? String(b.license_exp) : null;
        const code = D.insert('drivers', { name, phone, license_no, license_exp, status: 'نشط', join_date: D.now().slice(0, 10), approval: 'بانتظار الموافقة', approval_note: 'بند 460: سجل مالك-سائق اتفتح من البوابة — محتاج تحقق الإدارة من رخصة القيادة والرقم القومي قبل أي اعتماد (لا يوجد اعتماد ذاتي)', source: 'البوابة (مالك سايق)', user_id: u.id }, u.username);
        D.db.prepare('UPDATE drivers SET user_id=? WHERE code=?').run(u.id, code);   // drivers.user_id ليس من حقول النموذج، فيُكتب بعد الإنشاء
        D.audit(u.username, 'owner_driver_create', 'drivers', code, { user: u.username, approval: 'بانتظار الموافقة', note: 'بند 460: يحتاج تحقق الإدارة' });
        return send(res, 200, { ok: true, code }), true;
      }
    }
    if (p[1] === 'driver' && p[2] === 'docs' && method === 'POST') {   // رفع/استبدال مستند لسجل السائق من البوابة
      const gx = context(u); if (!gx) throw noParty();
      if (!gx.perms.owner && !gx.perms.fleet) throw forbid('رفع مستندات السائق يحتاج صلاحية المالك أو الأسطول.');
      const DOCS = ['رخصة قيادة', 'بطاقة / سجل تجاري', 'صورة'];
      const row = D.db.prepare('SELECT * FROM drivers WHERE 1=1' + D.noTest('drivers') + ' AND user_id=?').get(u.id); if (!row) throw nf('لا يوجد سجل سائق مربوط بحسابك');
      if (TR.tooMany('pdrvdocs|' + u.id, 12)) throw bad('محاولات كثيرة. انتظر دقيقة وحاول مرة أخرى.');
      const b = await readBody(req, 12e6); const kind = DOCS.includes(b.kind) ? b.kind : null; if (!kind) throw bad('اختار نوع المستند: رخصة قيادة أو بطاقة/سجل أو صورة');
      const EX2 = require('./extras'); const f = EX2.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
      const prev = D.db.prepare("SELECT id FROM attachments WHERE entity='drivers' AND ref_code=? AND kind=? ORDER BY id DESC LIMIT 1").get(row.code, kind);
      const id = D.tx(() => { const r = D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('drivers', row.code, kind, f.name, f.mime, f.size, f.stored, prev ? 'استبدال للمرفق #' + prev.id : 'رفع من البوابة', D.now(), u.username);
        D.audit(u.username, prev ? 'driver_docs_replace' : 'driver_docs_upload', 'drivers', row.code, { kind, name: f.name, id: Number(r.lastInsertRowid), replaced: prev ? prev.id : undefined }); return Number(r.lastInsertRowid); });
      D.bump(); return send(res, 200, { ok: true, id, replaced: prev ? prev.id : null }), true;
    }
    if (method === 'PUT' && p[1] === 'me' && !p[2]) {   // 2026-12-06 (تليجرام 67758968): العميل يعدل بياناته الشخصية
      const mx = context(u); if (!mx) throw noParty();
      const b = await readBody(req);
      const cl = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
      const name = cl(b.name, 80); if (name && name.length < 3) throw bad('اكتب الاسم كامل');
      const phone = cl(b.phone, 20).replace(/[^0-9+]/g, '');
      if (phone && !/^\+?[0-9]{7,15}$/.test(phone)) throw bad('اكتب رقم موبايل صحيح');
      const email = cl(b.email, 120);
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('الإيميل غير صحيح');
      // الحقل غير المُرسل (أو null) يبقى كما هو. والمُرسل فارغًا "" يُمسح، والاسم الفارغ يُترك كما كان.
      const has = (k) => b[k] != null;
      const write = (table, sets, key, val) => { const cols = Object.keys(sets); if (cols.length) D.db.prepare('UPDATE ' + table + ' SET ' + cols.map((c) => c + '=?').join(', ') + ' WHERE ' + key + '=?').run(...cols.map((c) => sets[c]), val); };
      write('users', { ...(name ? { name } : {}), ...(has('phone') ? { phone: phone || null } : {}), ...(has('email') ? { email: email || null } : {}) }, 'id', u.id);
      const ps = { ...(has('address') ? { address: cl(b.address, 300) || null } : {}), ...(has('contact') ? { contact: cl(b.contact, 80) || null } : {}) };
      if (Object.keys(ps).length) write('parties', { ...ps, updated_at: D.now() }, 'code', mx.p.code);
      D.bump(); D.audit(u.username, 'portal_profile_update', 'parties', mx.p.code, { name: !!name, phone: !!phone, email: !!email, address: !!cl(b.address, 300) });
      return send(res, 200, { ok: true }), true;
    }
    if (method === 'POST' && p[1] === 'me' && p[2] === 'logout-all') {   // خروج من كل الأجهزة ما عدا الجلسة الحالية
      const n = D.db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(u.id, u.token).changes;
      D.audit(u.username, 'portal_logout_all', 'users', u.username, { n });
      return send(res, 200, { ok: true, n }), true;
    }
    if (method === 'POST' && p[1] === 'sessions' && p[2] && p[3] === 'revoke') {   // 2026-12-06 (تليجرام 67758968): خروج من جهاز واحد من أجهزة صاحب الحساب نفسه
      const DV = require('./devices'); const r = DV.revoke(u.id, p[2], u.token);
      if (r === 'self') throw bad('هذه هي الجلسة التي أنت عليها. استخدم «خروج» إن أردت إغلاقها.');
      if (!r) throw nf('الجلسة غير موجودة');
      D.audit(u.username, 'portal_session_revoke', 'users', u.username, { id: p[2] });
      return send(res, 200, { ok: true }), true;
    }
    if (method === 'GET' && p[1] === 'fuel' && p[2] === 'statement') {   // كشف وقود شهر لعربيات الطرف
      const xf = context(u); if (!xf) throw noParty();
      if (xf.kind !== 'supplier' && xf.kind !== 'owner') throw forbid('وحدة الوقود لحسابات الموردين والملاك.');
      const mo = String((url.searchParams && url.searchParams.get('month')) || xf.c.today.slice(0, 7));
      if (!/^[0-9]{4}-[0-9]{2}$/.test(mo)) throw bad('شهر غير صحيح');
      return send(res, 200, { month: mo, rows: FUEL.statement(xf.c, xf.p, xf.kind, mo) }), true;
    }
    if (method === 'GET' && p[1] === 'notif-prefs') {   // 2026-12-06 (تليجرام 67758968): تفضيلات الإشعارات لكل نوع حدث
      const NT = require('./notify'); const saved = NT.prefsOf(u.id);
      return send(res, 200, { events: NT.EVENTS.map(e => Object.assign({}, e, { on: saved[e.key] !== false })), note: 'إن أوقفت نوعًا فلن يصلك أي إشعار منه، لا في التطبيق ولا على الموبايل.' }), true;
    }
    if (method === 'POST' && p[1] === 'notif-prefs') {
      const NT = require('./notify'); const b = (await readBody(req)) || {};
      if (!NT.EVENTS.some(e => e.key === b.key)) throw bad('نوع إشعار غير معروف');
      const on = b.on !== false; NT.setPref(u.id, b.key, on);
      D.audit(u.username, 'portal_notif_pref', 'users', u.username, { type: b.key, on });
      return send(res, 200, { ok: true, key: b.key, on }), true;
    }
    if (method === 'POST' && p[1] === 'account' && p[2] === 'delete') {   // 2026-12-15 (قرار main): مسار واحد للحذف — طلب في نفس الطابور، والحساب يبقى شغال حتى التنفيذ
      const x = context(u); if (!x) throw noParty();
      if (!isAccountHolder(x)) throw forbid('حذف الحساب لصاحب الحساب فقط. كلّم الشخص المفوَّض في مؤسستك.');
      const b = await readBody(req);
      if (String(b.confirm || '').trim() !== require('./terms').T.DELETED) throw bad('للتأكيد اكتب كلمة «حذف» في الخانة.');
      const AD = require('./accountdel'); AD.ensure();
      // قرار محمد 2026-12-17: الرفض يصل إلى العميل قبل أي خروج — هذا هو المسار الذي يناديه تطبيق العميل فعلًا.
      { const ADel = require('./account-delete');
        let _blocks = [], _chk = null;
        try { _blocks = ADel.blocked(x.kind, x.p.code) || []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2002' }); _chk = e; _blocks = []; }
        // 2026-12-17 (main): سقوط الفحص لا يعني «لا موانع» — الحذف عملية مالية/قانونية، فنجعلها fail-closed.
        if (_chk) {
          try { require('./actionlog').log({ action: 'account_delete_check_failed', entity: 'users', entity_id: String(u.id), detail: String((_chk && _chk.message) || _chk).slice(0, 300), ok: 0, username: u.username, role: u.role, surface: 'app', ip: clientIp(req, 60) }); } catch (e) { console.error('account_delete_check_failed log:', e && e.message); }
          try { D.audit(u.username, 'account_delete_check_failed', 'users', u.username, { surface: 'app' }); } catch (e) { console.error('audit check_failed:', e && e.message); }
          return send(res, 503, { ok: false, blocked: true, check_failed: true, error: 'تعذر التحقق من الحساب الآن، حاول بعد قليل' });
        }
        if (_blocks.length) {
          try { require('./actionlog').log({ action: 'account_delete_blocked_request', entity: 'users', entity_id: String(u.id), detail: JSON.stringify(_blocks).slice(0, 400), ok: 0, username: u.username, role: u.role, surface: 'app' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2010' });}
          D.audit(u.username, 'account_delete_blocked_request', 'users', u.username, { blocks: _blocks, surface: 'app' });
          return send(res, 409, { ok: false, blocked: true, blocks: _blocks, messages: _blocks.map((z) => z.msg || z.why), error: ADel.blockMessage(_blocks) || 'الحذف متوقف مؤقتًا.' }), true;
        } }
      const note = String(b.note || '').trim().slice(0, 300);
      const dup = D.db.prepare('SELECT id, due_at FROM account_delete_requests WHERE user_id=? AND executed_at IS NULL AND status IN (?,?) ORDER BY id DESC LIMIT 1').get(u.id, require('./terms').T.DELREQ_NEW, require('./terms').T.DELREQ_QUEUED);
      let id, due;
      if (dup) { id = dup.id; due = dup.due_at; }
      else {
        const now = D.now();
        due = new Date(Date.parse(now) + AD.DUE_DAYS * 86400000).toISOString();
        id = Number(D.db.prepare('INSERT INTO account_delete_requests(user_id,username,party,status,note,at,source,contact,due_at,verified_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
          .run(u.id, u.username, x.p.code, 'بانتظار التنفيذ', note, now, 'app', (u.phone || u.email) ? AD.mask(u.phone || u.email) : x.p.code, due, now).lastInsertRowid);   // 2026-12-15 (main): لا موبايل/إيميل → كود الطرف لكي يعرف الدعم صاحب الطلب
      }
      D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);   // تسجيل خروج — الحساب نفسه ما زال شغالًا
      require('./fcm').remove(u.id);   // ومعه توكنات الإشعارات: التطبيق لن يقدر على إزالتها بعد إلغاء الجلسة
      try {
        require('./actionlog').log({
          action: 'account_delete_request', entity: 'users', entity_id: String(u.id),
          before: { active: u.active, party: x.p.code, username: u.username },
          after: { request: id, source: 'app', due_at: due, active: u.active },
          detail: 'طلب حذف من التطبيق — الحساب فضل شغال لحد التنفيذ',
          username: u.username, role: u.role, surface: 'portal', ip: clientIp(req, 60), request_id: 'accdel-' + id
        });
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2034' });}
      D.audit(u.username, 'portal_account_delete_request', 'users', u.username, { request: id, party: x.p.code, due_at: due, source: 'app' });
      try { const NT = require('./notify'); _notifyTyped(NT.staff([...M.MANAGERS]), { title: 'طلب حذف حساب', body: `${require('./notifytext').cleanName(x.p.name) || 'حساب'} طلب حذف حسابه من التطبيق. التنفيذ بعد ٣٠ يوم (${String(due).slice(0, 10)}).`, url: '/staff/#/acctdel', tag: 'accdel-' + id }, 'account'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2036' });}
      return send(res, 200, { ok: true, id, due_at: due }), true;
    }
    // ---- complaint-photos-route: صورة من صور الشكوى — بتتقرا من صاحب البلاغ بس (GET، بره بلوك الكتابة) ----
    if ((method === 'GET' || method === 'HEAD') && p[1] === 'reports' && p[2] && p[3] === 'photo' && p[4]) {
      const xr = context(u); if (!xr) throw noParty();
      const inc = D.db.prepare('SELECT code FROM incidents WHERE code=? AND party=?').get(String(p[2]), xr.p.code);
      if (!inc) throw nf('الصورة غير موجودة');
      const att = D.db.prepare('SELECT * FROM attachments WHERE id=? AND entity=? AND ref_code=? AND kind=?').get(+p[4], 'incidents', inc.code, require('./terms').T.ATTACH_PHOTO);
      if (!att) throw nf('الصورة غير موجودة');
      return require('./extras').sendStored(res, url, att.stored, att.name, nf), true;
    }
    // 2026-12-14: مرفق طلب — بيتقرا من صاحب الطلب بس
    if ((method === 'GET' || method === 'HEAD') && p[1] === 'requests' && p[2] && p[3] === 'photo' && p[4]) {
      const xa = context(u); if (!xa) throw noParty();
      const fq = D.db.prepare('SELECT code FROM offers WHERE code=? AND client=?').get(String(p[2]), xa.p.code);
      if (!fq) throw nf('المرفق غير موجود');
      const att = D.db.prepare('SELECT * FROM attachments WHERE id=? AND entity=? AND ref_code=? AND kind=?').get(+p[4], 'offers', fq.code, require('./terms').T.ATTACH_OFFER_DOCS);
      if (!att) throw nf('المرفق غير موجود');
      return require('./extras').sendStored(res, url, att.stored, att.name, nf), true;
    }
    // UJ-ORG-22 (٢٠ ديسمبر ٢٠٢٦): سجل تدقيق أفعال المحاسب والمراجع في لوحة الوكيل والمالك
    if (method === 'GET' && p[1] === 'org' && p[2] === 'audit' && !p[3]) {
      const xa = context(u); if (!xa) throw noParty();
      const ro = OT.accountRole(xa); if (ro !== 'agent' && ro !== 'owner') throw forbid('سجل التدقيق في لوحة الوكيل والمالك فقط');
      const pa = OT.permsForAccount(u, xa);
      if (pa.finance_read !== true && pa.accountant !== true && !xa.perms.owner) throw forbid('سجل التدقيق للمفوَّض والمحاسب والمراجع');
      return send(res, 200, { party: xa.p.code, actions: OT.auditList({ party: xa.p.code, limit: url.searchParams.get('limit'), action: url.searchParams.get('action'), actor: url.searchParams.get('actor') }), roles: OT.rolesView(), labels: OT.LABELS }), true;
    }
    // DEF-001-READINESS (٢ يناير ٢٠٢٧): الواجهة كانت بتقول «جاهز للإرسال» والسيرفر بيرفض —
    //   لأن الفحص في الواجهة على الحقول بس، والسيرفر بيفحص **حالة الحساب** كمان.
    //   الراوت ده بيشغّل نفس الحراس **في وضع قراءة** ويرجّعهم للواجهة قبل الإرسال.
    //   الحراس على مسار الإنشاء ما اتغيّروش: ده عرض، مش تخفيف.
    if (method === 'GET' && p[1] === 'request-readiness') {
      const xr = context(u); if (!xr) throw noParty();
      const blockers = [];
      // (١) صلاحية طلب نقل
      try { if (OT.permsForAccount(u, xr).request !== true) blockers.push({ kind: 'perm', code: 403, message: 'حسابك لا يملك صلاحية طلب نقل. تواصل مع الشخص المفوَّض في مؤسستك.', href: '#/team' }); }
      catch (e) { blockers.push({ kind: 'perm', code: 403, message: String((e && e.message) || 'تعذّر قراءة صلاحية الحساب'), href: '#/team' }); }
      // (٢) النصوص القانونية المعلّقة
      try { const lg = firstRequestLegalGate(u); if (lg) blockers.push({ kind: 'legal', code: 403, message: String(lg.error || 'نصوص قانونية معلّقة'), href: '#/legal' }); }
      catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:request-readiness-legal' }); }
      // (٣) المتأخرات / إيقاف الخدمة — نفس الحارس اللي بيرمي ٤٠٠ وقت الإنشاء
      try { require('./collect').guardOrThrow(xr.p.code, u, {}); }
      catch (e) { if (e && (e.status === 400 || e.status === 409 || e.status === 402)) blockers.push({ kind: 'collect', code: Number(e.status) || 400, message: String((e && e.message) || 'عليه مستحقات'), href: '#/payments' }); else require('./procsafe').note('swallowed_read', e, { where: 'portal.js:request-readiness-collect' }); }
      // (٤) أنواع العربيات المسموحة للعميل (القايمة للعرض، مش رمي)
      let truck_types = null;
      try { truck_types = require('./clienttrucktypes').allowedFor ? require('./clienttrucktypes').allowedFor(xr.p.code) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:request-readiness-tt' }); }
      return send(res, 200, { ok: blockers.length === 0, blockers: blockers, truck_types: truck_types }), true;
    }
    // D44-request-read: العميل يفتح طلبه هو فقط — وأي كود ليس له 403 + audit
    if (method === 'GET' && p[1] === 'requests' && p[2] && !p[3]) {
      const xq = context(u); if (!xq) throw noParty();
      if (!REQ_ACCT(xq)) throw forbid('فتح الطلبات من حساب العميل أو الوكيل أو المالك فقط');   // UJ-AGENT-12 / UJ-OWNER-14
      const rq = String(p[2]).trim();
      let f = (xq.c.R.offers || []).find(o => String(o.code || '').toUpperCase() === rq.toUpperCase());
      // REQ-GET-CACHE-ONLY (١ يناير ٢٠٢٧): القراءة كانت من الكاش **بس** — الطلب اللي اتعمل بعد آخر بناء
      //   كاش بيرجع ٤٠٤ «الطلب غير موجود» لصاحبه، وهو موجود في القاعدة (ORD-2027-000048). الصف الخام
      //   مصدر تاني للقراءة، زي `_myOffers` بالحرف.
      if (!f) {
        try { f = D.db.prepare('SELECT * FROM offers WHERE UPPER(COALESCE(code,\'\'))=UPPER(?)').get(rq) || null; }
        catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:req-get-raw' }); f = null; }
      }
      if (!f) throw nf('الطلب غير موجود');
      // MULTI-ROLE-READS-OWN (١ يناير ٢٠٢٧، قرار main): الطلب ملك الشخص مش ملك الدور النشط.
      //   عميل عنده دورين وبدّل الدور مايفقدش رؤية طلباته — f.client يكفي يكون أي طرف من أطراف المستخدم.
      const _myParties = (() => { const set = new Set([String(xq.p.code).toUpperCase()]); try { for (const r of require('./partyroles').listFor(u)) if (r && r.party) set.add(String(r.party).toUpperCase()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2099' }); } const up = String(u.party || '').toUpperCase(); if (up) set.add(up); return set; })();
      if (!_myParties.has(String(f.client || '').toUpperCase())) {
        try { D.audit(u.username, 'party_request_other_blocked', 'offers', f.code, { ip: clientIp(req, 60), role: u.role }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2073' });}
        throw nf('الطلب غير موجود');   // 2026-12-14 (قرار محمد): طلب ليس لك = نفس رد الطلب غير الموجود — لا فرق يكشف لأحد أن هذا الكود موجود
      }
      return send(res, 200, requestView(f, xq.perms, xq.c, xq.p.code)), true;
    }
    // UI-DESIGN-CLIENT-TERMS (٢٨ ديسمبر ٢٠٢٦): شروط العرض عند العميل — نفس فحص الملكية، قراءة بس.
    // DRAFTS-REACHABLE (١ يناير ٢٠٢٧): مسح مسودة — صاحبها بس، ومسودة بس. كان مفيش مسار خالص،
    //   فالمسودات بتتراكم والعميل يتقفل عليه عند ٥ من غير أي طريقة ينضّفها.
    if (method === 'DELETE' && p[1] === 'requests' && p[2] && !p[3]) {
      const _x = context(u); if (!_x) throw noParty(); const _p = _x.p;
      const _row = D.db.prepare('SELECT code,status,client FROM offers WHERE code=?').get(String(p[2]));
      if (!_row || String(_row.client) !== String(_p.code)) throw nf('الطلب غير موجود');
      if (String(_row.status) !== String(STG.OFFER_DRAFT)) throw bad('مش مسودة — الطلب المرسل مايتمسحش.');
      D.tx(() => { D.db.prepare('DELETE FROM offers WHERE code=?').run(String(p[2])); D.audit(u.username, 'request_draft_deleted', 'offers', String(p[2]), { client: _p.code }); });
      try { D.bump(); } catch (e) { }   // الكاش لازم يبطل — القراءة بعد المسح كانت لسه بتلاقي الصف
  return send(res, 200, { ok: true, code: String(p[2]) }), true; }
    if (method === 'GET' && p[1] === 'requests' && p[2] && p[3] === 'terms' && !p[4]) {
      const xq = context(u); if (!xq) throw noParty();
      if (!REQ_ACCT(xq)) throw forbid('فتح الطلبات من حساب العميل أو الوكيل أو المالك فقط');
      const rq = String(p[2]).trim();
      let f = (xq.c.R.offers || []).find(o => String(o.code || '').toUpperCase() === rq.toUpperCase());
      // REQ-TERMS-CACHE-ONLY (١ يناير ٢٠٢٧، أمر main): نفس عيب f702b7f33 — القراءة كانت من الكاش بس،
      // فالطلب الأحدث من آخر بناء كاش بيرجع ٤٠٤ «الطلب غير موجود» لصاحبه. الصف الخام مصدر تاني.
      if (!f) { try { f = D.db.prepare('SELECT * FROM offers WHERE UPPER(COALESCE(code,\'\'))=UPPER(?)').get(rq) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:req-terms-raw' }); f = null; } }
      if (!f) throw nf('الطلب غير موجود');
      const _myP = (() => { const set = new Set([String(xq.p.code).toUpperCase()]); try { for (const r of require('./partyroles').listFor(u)) if (r && r.party) set.add(String(r.party).toUpperCase()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:req-terms-own' }); } return set; })();
      if (!_myP.has(String(f.client || '').toUpperCase())) throw nf('الطلب غير موجود');
      return send(res, 200, offerTerms(f, xq.c.S)), true;
    }
    // entry-permits-read: العميل يرى تصاريح الدخول التي على نقلاته هو فقط
    if (method === 'GET' && p[1] === 'entry-permits' && !p[2]) {
      const xg = context(u); if (!xg) throw noParty();
      if (xg.kind !== 'client') throw forbid('تصاريح الدخول من حساب العميل فقط');
      const EP = require('./entrypermits');
      const setC = new Set(mineOps(xg.c, xg.p.code, 'client').map((o) => String(o.code).toUpperCase()));
      const rows = D.db.prepare('SELECT * FROM entry_permits ORDER BY id DESC LIMIT 200').all().filter((r) => setC.has(String(r.op_code).toUpperCase())).map(EP.view);
      return send(res, 200, { permits: rows, statuses: EP.STATUS.map((k) => ({ code: k, label: EP.LABEL[k] })) }), true;
    }
    // UI-144: إيصالات التحويل اللي العميل رفعها — مطالبات بحالة (مستني مراجعة/معتمد/مرفوض بسبب).
    //   مصدرها created_by = 'portal:<user>'، ومفيش أي أثر على الرصيد أو الكشف قبل اعتماد المالية.
    if (method === 'GET' && p[1] === 'transfer-receipts' && !p[2]) {
      const xg = context(u); if (!xg) throw noParty();
      if (xg.kind !== 'client') throw forbid('إيصالات التحويل من حساب العميل فقط');
      const PR = require('./paymentreceipts');
      // ٢٨ ديسمبر ٢٠٢٦: العميل لازم يشوف مطالباته هو — في بيئة التيست الصف بيتسجل بعلامة تيست،
      //   والقراءة المفلترة كانت بترجّع له قايمة فاضية بعد ما رفع الإيصال. القراءة هنا بتشمل صفوف التيست.
      const _mineList = () => (PR.list({ client: xg.p.code }).rows || []);
      const rows = (D.withTest ? D.withTest(_mineList) : _mineList()).filter((r) => /^portal:/i.test(String(r.created_by || '')));
      return send(res, 200, { receipts: rows }), true;
    }
      // ===== UJ-CLAIM-01 / UJ-TRUCK-01 (2026-12-22): مسارات بوابة العميل للمطالبات وجواز الشاحنة =====
      //   العقود دي بيبني عليها وكيل تطبيق العميل — الأسماء والحقول بالحرف.
      //   كل حاجة scoped على الطرف اللي داخل: كود مش بتاعه = 404 (مش 403، لأن 403 بتقول إن الحاجة موجودة).
      const _xcR = (p[1] === 'claims' || p[1] === 'truck') ? context(u) : null;
      const _partyR = _xcR ? _xcR.p : null, _kindR = _xcR ? _xcR.kind : null;
      const _cJSON = (v) => { try { const x = JSON.parse(v || '[]'); return Array.isArray(x) ? x : []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2113' }); return []; } };
      const _cRow = (code, partyCode) => { const r = D.db.prepare('SELECT * FROM claims WHERE code=?').get(String(code || '')); return (r && String(r.party || '').toUpperCase() === String(partyCode || '').toUpperCase()) ? r : null; };
      const _cType = (incident) => { try { const r = D.db.prepare('SELECT type FROM incidents WHERE code=?').get(String(incident || '')); return (r && r.type) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2115' }); return null; } };
      const _cErrs = [];   // SILENT-READ-LOUD: أخطاء قراءة مرفقات المطالبة بترجع للشاشة مع الرد
      const _cAtts = (code) => RD.tryRead('portal.claims.attachments', () => D.db.prepare("SELECT id,name,mime,size,created_at FROM attachments WHERE entity='claims' AND ref_code=? ORDER BY id").all(code), [], _cErrs);
      if (p[1] === 'claims' && _kindR === 'client' && (method === 'GET' || method === 'HEAD')) {
        // 2026-12-22 (عيب ستيدج 130d9059): الجدول بيتعمل من claimstore.ensure — لو مفيش مطالبة اتفتحت قبل كده
        // الجدول مش موجود وprepare بيرمي → ٥٠٠ على قايمة فاضية. بنضمن الجدول وبنرجع فاضي بدل ما نقع.
        try { require('./claimstore').ensure(); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:claims.ensure' }); } catch (_) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2121' });} }
        if (!p[2]) {
          let rows = [];
          // 2026-12-22 (مراجعة main): الفشل ميتخفاش. لو الجدول مش موجود بعد ensure → قايمة فاضية (حالة مشروعة).
          // ولو الاستعلام نفسه بيرمي (عمود ناقص/قاعدة مقفولة) → الخطأ بيطلع 500 مش 200 كدّاب.
          const _hasClaims = (() => { try { return !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='claims'").get(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2126' }); return false; } })();
          if (_hasClaims) rows = D.db.prepare("SELECT * FROM claims WHERE UPPER(COALESCE(party,''))=UPPER(?) ORDER BY id DESC LIMIT 200").all(_partyR.code);
          else { try { require('./procsafe').note('swallowed_write', new Error('claims table missing after ensure'), { where: 'portal.js:claims.list' }); } catch (_) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2128' });} rows = []; }
          return send(res, 200, { claims: rows.map((r) => {
            const docs = _cJSON(r.docs); const hist = _cJSON(r.history);
            const lastAt = (hist.length && (hist[hist.length - 1].at || hist[hist.length - 1].created_at)) || r.decided_at || r.notified_at || r.created_at || r.date || null;
            return { code: r.code, type: _cType(r.incident), status: r.status || null, created_at: r.created_at || r.date || null, amount: r.amount == null ? null : +r.amount, docs_count: docs.length + _cAtts(r.code).length, last_update: lastAt };
          }) }), true;
        }
        if (p[2] && !p[3]) {
          const row = _cRow(decodeURIComponent(p[2]), _partyR.code); if (!row) throw nf('المطالبة غير موجودة');
          const hist = _cJSON(row.history);
          const timeline = hist.map((h) => ({ at: h.at || h.created_at || null, label: h.label || h.status || h.action || '', note: h.note || h.reason || '' }));
          if (!timeline.length) timeline.push({ at: row.created_at || row.date || null, label: 'فتح المطالبة', note: '' });
          const legacy = _cJSON(row.docs).map((nm, k) => ({ id: 'n:' + k, name: String(nm), mime: null, size: null, uploaded_at: null }));
          const files = _cAtts(row.code).map((a) => ({ id: String(a.id), name: a.name || '', mime: a.mime || null, size: a.size == null ? null : +a.size, uploaded_at: a.created_at || null }));
          return send(res, 200, {
            code: row.code, type: _cType(row.incident), status: row.status || null, errors: _cErrs,
            timeline, docs: legacy.concat(files),
            amount: row.amount == null ? null : +row.amount,
            payout: { amount: null, paid_at: null, status: null }   // مفيش صرف مطالبة مسجّل في claims — بيتسجل في الحسابات
          }), true;
        }
        if (p[3] === 'doc' && p[4]) {
          const row = _cRow(decodeURIComponent(p[2]), _partyR.code); if (!row) throw nf('المستند غير موجود');
          const att = D.db.prepare("SELECT * FROM attachments WHERE id=? AND entity='claims' AND ref_code=?").get(+p[4], row.code);
          if (!att) throw nf('المستند غير موجود');
          return require('./extras').sendStored(res, url, att.stored, att.name, nf), true;
        }
        throw nf();
      }
      if (p[1] === 'truck' && p[2] && _kindR === 'client' && (method === 'GET' || method === 'HEAD')) {
        const t = D.db.prepare('SELECT * FROM trucks WHERE code=?').get(String(p[2]));
        const _tErrs = [];   // SILENT-READ-LOUD: أخطاء قراءة بيانات العربية بترجع للشاشة
        const owned = !!t && (() => { try { return require('./linking').ownsTruck(t.code, _partyR.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2160' }); return false; } })();
        // 2026-12-22 (عيب ستيدج): العربية المسندة لرحلة العميل مش ملكه — كانت بترجع ٤٠٤ وهي مسندة له فعلًا.
        // نفس مصدر docscore.clientView: عربيات نقلات العميل.
        const assignedToMe = !!t && !!RD.tryRead('portal.truck.assigned', () => D.db.prepare("SELECT 1 FROM operations o JOIN offers f ON f.code=o.offer WHERE o.truck=? AND UPPER(COALESCE(f.client,''))=UPPER(?) AND " + require('./opsfilter').active('o') + " LIMIT 1").get(t.code, _partyR.code), false, _tErrs);
        const mineT = !!t && (owned || assignedToMe || String(t.supplier || '') === String(_partyR.code) || String(t.owner1 || '') === String(_partyR.code) || String(t.owner2 || '') === String(_partyR.code));
        if (!mineT) throw nf('الشاحنة غير موجودة');   // ٤٠٤ مش ٤٠٣
        if (p[3] === 'photo' && p[4]) {
          const att = D.db.prepare("SELECT * FROM attachments WHERE id=? AND entity='trucks' AND ref_code=? AND kind IN ('photo','صورة','صور العربية')").get(+p[4], t.code);
          if (!att) throw nf('الصورة غير موجودة');
          return require('./extras').sendStored(res, url, att.stored, att.name, nf), true;
        }
        if (p[3]) throw nf();
        const today = K.todayISO();
        const doc = (exp) => { const d = String(exp || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return { expires_at: null, ok: null }; return { expires_at: d, ok: d >= today }; };
        const photos = RD.tryRead('portal.truck.photos', () => D.db.prepare("SELECT id FROM attachments WHERE entity='trucks' AND ref_code=? AND kind IN ('photo','صورة','صور العربية') ORDER BY id").all(t.code).map((a) => '/api/portal/truck/' + encodeURIComponent(t.code) + '/photo/' + a.id), [], _tErrs);
        const drv = RD.tryRead('portal.truck.driver', () => {
            const op = D.db.prepare('SELECT driver FROM operations WHERE truck=? AND COALESCE(driver,\'\')<>\'\' AND status NOT IN (?,?,?) ORDER BY id DESC LIMIT 1').get(t.code, STG.OP_CANCELED, STG.OP_DELIVERED, STG.OP_FIN_CLOSED);
            if (!op) return null;
            const d = D.db.prepare('SELECT name, phone FROM drivers WHERE code=?').get(String(op.driver));
            if (!d) return null;
            const ph = String(d.phone || '').replace(/\D/g, '');
            // PHONE-MASK-REVEALS-3-DIGITS: قناع كامل — مفيش أي جزء من الرقم (آخر ٣ أرقام كانت بتكشف جزء من رقم السواق).
            return { name: d.name || '', phone_masked: ph ? '*'.repeat(8) : null };
        }, null, _tErrs);
        return send(res, 200, {
          code: t.code, plate: t.head_plate || t.plate || null, make_model: [t.brand, t.model].filter(Boolean).join(' ') || null, year: t.year == null ? null : +t.year, status: t.status || null,
          docs: { license: doc(t.license_exp), insurance: doc(t.insurance_exp), inspection: doc(t.inspection_exp) },   // مفيش حقل فحص دوري على العربيات — بيرجع nulls
          assigned_driver: drv, photos, errors: _tErrs
        }), true;
      }

    if (method === 'POST' || (method === 'DELETE' && p[1] === 'team' && p[2]) || (method === 'DELETE' && p[1] === 'requests' && p[2] && !p[3]) || (method === 'PUT' && ((p[1] === 'team' && p[2]) || (p[1] === 'requests' && p[2] && !p[3])))) {
      const x = context(u); if (!x) throw noParty(); const { c, p: party, kind } = x;
      // CLIENT-DOCS-GATE: أوراق العميل إجبارية قبل أي طلب نقل من الشاشة (ويب) — نفس بوابة reqquote
      if (method === 'POST' && kind === 'client' && ((p[1] === 'requests' && !p[2] && !p[3]) || (p[1] === 'contracts' && (!p[2] || p[3] === 'order')))) {   // PORTAL-DRAFT-ROUTE-ALWAYS-400 (٢٨ ديسمبر): المسودة (p[2]='draft') مش طلب — البوابة على الإرسال بس
        // 2653: لو الناقص مستندات، العميل بيوصله إشعار في الجرس بنوعه ورابط صفحة المستندات
        { try { const _dq = require('./reqquote').clientDocs(party.code); if (_dq && _dq.ok === false && _dq.missing && _dq.missing.length) require('./notifbell').docMissing(party.code, _dq.missing); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2196' });} }
        // SIGNUP-EMAIL-RULES (٢٩ ديسمبر ٢٠٢٦): اللي سجّل من غير إيميل مايعملش أول طلب قبل ما الشركة تعتمده.
        // الحارس مركزي في onboard.needsApprovalBeforeOrder (عنده إيميل ⇒ مفيش انتظار · من غير إيميل وصف التسجيل لسه بانتظار ⇒ مفيش طلب).
        { const _ne = require('./onboard').needsApprovalBeforeOrder(u); if (_ne) throw bad('حسابك مستني اعتماد الشركة قبل أول طلب — لأنك سجّلت من غير إيميل. هنكلّمك على الرقم اللي سجّلت بيه لما يتم الاعتماد، ومش محتاج تعمل حاجة.'); }
        // GATE-ORDER-TERMS-FIRST (قرار main ١ يناير ٢٠٢٧): الشروط قبل المستندات — العميل مايتلزمش بمستندات
        //   قبل ما يقبل الشروط اللي بتحكمها. الشروط أخف (تشيك بوكس) من رفع مستندات، والأخف الأول.
        { const _lg0 = firstRequestLegalGate(u); if (_lg0) return send(res, 403, _lg0), true; }
        require('./reqquote').assertClientDocs(x, bad);
        // TERMS-ACCEPT-RECORD-V1 / بند فلوس ٥: بوابة شروط الدفع على إرسال الطلب — الوضع من الإعدادات
        // (off · warn · enforce). في enforce مفيش طلب قبل قبول مسجل على الإصدار الحالي.
        { const _pt0 = require('./payterms').gate(u); var _ptGate = _pt0.ok ? null : _pt0; }   // TERMS-ACK-MISSING: الحكم النهائي بعد قراءة الـbody
      } const b = await readBody(req, ['payments', 'reports'].includes(p[1]) ? 12e6 : (p[1] === 'requests' ? 13e6 : undefined)); const isAgent = OT.accountRole(x) === 'agent';   // UJ-AGENT-12: الوكيل بيتحدد من طرفه (سجل agents) مش من role الحساب — كان بياخد مسار عميل
      const pick = (keys) => Object.fromEntries(keys.filter(k => b[k] != null && b[k] !== '').map(k => [k, b[k]]));
      // PRICE-NOT-MANDATORY-61 (١ يناير ٢٠٢٧): مفيش طلب من غير قبول السعر — الحارس على السيرفر مش الشاشة بس.
      if (p[1] === 'requests' && !p[2]) { const _pa = b && (b.price_accepted === true || b.price_accepted === 'true' || b.price_accepted === 1);
        if (!_pa) throw bad('لازم توافق على السعر قبل إرسال الطلب — علّم على «أوافق على السعر الاسترشادي» في خطوة التسعير.'); }
      // TERMS-ACK-MISSING (١ يناير ٢٠٢٧): الموافقة بقت كنترول في خطوة المراجعة وبتيجي في الـbody — بنسجلها وبنعيد الفحص.
      if (typeof _ptGate !== 'undefined' && _ptGate) { const PT = require('./payterms');
        if (b && (b.terms_ack === true || b.terms_ack === 'true' || b.terms_ack === 1 || b.terms_ack === 'نعم')) { try { PT.record(u); } catch (e) { } }
        const _pt1 = PT.gate(u); if (!_pt1.ok) throw bad('لازم توافق على شروط الدفع قبل إرسال الطلب — علّم على «أوافق على شروط الدفع» في خطوة المراجعة.'); }
      // ---- تصاريح الدخول (2026-12-14 — قرار محمد): العميل يطلع تصريح دخول لسواق وعربية على نقلة بعينها ----
      if (p[1] === 'entry-permits' && kind === 'client' && !p[2]) {
        const EP = require('./entrypermits');
        const opc = String(b.op_code || b.op || '').trim();
        const mine = mineOps(c, party.code, 'client').find((o) => String(o.code).toUpperCase() === opc.toUpperCase());
        if (!mine) throw bad('النقلة غير موجودة على حسابك: ' + (opc || '—'));
        const _ep = EP.issue(mine.code, { site_name: b.site_name, by: u.username, role: u.role, c });
        return send(res, _ep.ok ? 200 : 400, _ep), true;
      }
      // UI-144: رفع إيصال تحويل من العميل = مطالبة pending للمالية، مش دفعة.
      //   مفيش قيد ولا حركة في الفاتورة أو الكشف ولا خصم من الرصيد — الاعتماد بيمشي على مسار الإيصالات الموجود.
      if (p[1] === 'transfer-receipts' && kind === 'client' && !p[2]) {
        const TRL = require('./track'); if (TRL.tooMany('ptr|' + u.id, 30)) throw bad('محاولات كتير على رفع الإيصالات. استنى دقيقة وجرّب تاني.');
        const PR = require('./paymentreceipts'); PR.ensure(); const EXU = require('./extras');   // ensure: أعمدة الشيك (cheque_no/bank/cheque_date) موجودة قبل الكتابة
        const amtRaw = String(b.amount == null ? '' : b.amount).replace(/[,\s]/g, '');
        const amount = Number(amtRaw);
        if (!(amount > 0)) throw bad('اكتب مبلغ التحويل');
        // CHEQUE-NO (٢٨ ديسمبر ٢٠٢٦ — أمر main، قرار محمد): الشيك من غير رقمه مرفوض على السيرفر.
        // تحويل بنكي/إنستاباي زي ما هما: رقم مرجع التحويل إجباري.
        const METHOD_MAP = { 'تحويل بنكي': 'bank_transfer', 'إنستاباي': 'instapay', 'شيك': 'cheque', bank_transfer: 'bank_transfer', instapay: 'instapay', cheque: 'cheque' };
        const method = METHOD_MAP[String(b.method == null ? 'تحويل بنكي' : b.method).trim()];
        if (!method) throw bad('طريقة الدفع غير معروفة — تحويل بنكي أو إنستاباي أو شيك');
        const chequeNo = String(b.cheque_no == null ? '' : b.cheque_no).replace(/[\u0660-\u0669]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
        if (method === 'cheque') {
          if (!/^[A-Za-z0-9\u0660-\u0669-]{3,20}$/.test(String(chequeNo).replace(/[\u0660-\u0669]/g,function(d){return String(d.charCodeAt(0)-0x0660)}))) throw bad('رقم الشيك إجباري — أرقام من ٣ لـ ٢٠ خانة');
        } else if (chequeNo) throw bad('رقم الشيك بيتكتب مع الشيك فقط — غيّر طريقة الدفع أو امسح الرقم');
        const reference = method === 'cheque' ? chequeNo : String(b.reference || '').trim();
        if (method !== 'cheque' && reference.length < 2) throw bad('رقم مرجع التحويل إجباري (من البنك)');
        const receivedAt = String(b.received_at || '').trim().slice(0, 10);
        if (receivedAt && !/^\d{4}-\d{2}-\d{2}$/.test(receivedAt)) throw bad('تاريخ التحويل غير صحيح');
        if (!String(b.data || '').trim()) throw bad('ارفع صورة إيصال التحويل');
        const f = EXU.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf']);
        const aid = Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)')
          .run('parties', party.code, 'إيصال تحويل', f.name, f.mime, f.size, f.stored, 'إيصال تحويل رفعه العميل من بوابته', D.now(), u.username).lastInsertRowid);
        // CHEQUE-BANK (٢٨ ديسمبر ٢٠٢٦ — قرار main): الشيك بيتسجل ببنكه — الخانة إجبارية على الفورم وبيتحقق منها هنا كمان.
        const bank = String(b.bank == null ? '' : b.bank).trim();
        if (method === 'cheque' && bank.length < 2) throw bad('اسم البنك إجباري للشيك');
        // PR-CREATE-ONLY (٢٨ ديسمبر ٢٠٢٦ — قرار main): الـworkaround اللي كان بيكتب الصف مباشرة بـis_test=0
        //   ثابت اتشال. مصدر السطر الوحيد = paymentreceipts.create() ⇒ نفس الترقيم والأعمدة وسطر التدقيق،
        //   والصف بيتسجل بعلامة التيست الصح بدل ما يتكتب كصف «حقيقي» جوه بيئة تيست.
        const received = receivedAt || D.now().slice(0, 10);
        // منع رفع نفس الإيصال مرتين: نفس العميل + نفس الطريقة + نفس المرجع + نفس المبلغ ولسه pending
        const dup = D.withTest ? D.withTest(() => D.db.prepare("SELECT receipt_no FROM payment_receipts WHERE client_id=? AND method=? AND ifnull(reference,'')=? AND amount=? AND status='pending'").get(party.code, method, reference, amount)) : null;
        if (dup) throw bad('الإيصال ده مسجل عندنا بالفعل ومستني مراجعة المالية — مش محتاج ترفعه تاني');
        const rec = PR.create({ client_id: party.code, amount, method, reference, received_at: received, status: 'pending',
          note: String(b.note || '').trim().slice(0, 500), attachment_doc_id: aid,
          cheque_no: method === 'cheque' ? chequeNo : null, bank: method === 'cheque' ? bank : null }, { username: 'portal:' + u.username });
        const no = rec && rec.receipt_no;
        if (!no) throw bad('تعذر تسجيل المطالبة — حاول مرة أخرى');
        return send(res, 200, { ok: true, receipt: rec }), true;
      }
      if (p[1] === 'entry-permits' && p[2] && p[3] === 'cancel' && kind === 'client') {
        const EP = require('./entrypermits');
        const pr = EP.row(String(p[2])); if (!pr) throw nf('التصريح غير موجود');
        const mine = mineOps(c, party.code, 'client').find((o) => String(o.code).toUpperCase() === String(pr.op_code).toUpperCase());
        if (!mine) throw nf('التصريح غير موجود');
        try { return send(res, 200, EP.cancel(pr.code, { by: u.username, role: u.role, reason: b.reason, c })), true; }
        catch (e) { throw bad(e.message); }
      }
      if (p[1] === 'requests' && !p[3] && b && typeof b === 'object') {   // d43-values — UJ-BID-01: الفاليديتور لمسار الطلب نفسه بس، مش لمسارات فرعية زي requests/<code>/offers/<id>: قيم موحّدة + رفض المفاتيح الغريبة على مسار الطلبات
        const _up = String(b.unload_papers == null ? '' : b.unload_papers).trim();
        if (require('./statuskeys').isYes(_up)) b.unload_papers = PD.VALUES[0];
        else if (require('./statuskeys').isNo(_up)) b.unload_papers = PD.VALUES[1];   // UJ-ORDER-20: كان isYes مرتين ⇒ «لا» ترمي ٤٠٠ بدل «تسليم واتساب»
        else if (_up) { const _c = PD.canon(_up); if (!_c) throw bad('البوليصة: القيم المقبولة ' + PD.VALUES.join(' · ') + ' — و«نعم» تتحول لورقية من العميل، و«لا» لتسليم واتساب.'); b.unload_papers = _c; }
        const _cl = String(b.calc == null ? '' : b.calc).trim();
        if (_cl && !M.CALCS.includes(_cl)) throw bad('وحدة الحساب (calc): القيم المقبولة ' + M.CALCS.join(' · '));   // d43-values
        // PAY-TERMS-CODES (قرار محمد ٢٥ ديسمبر): اللافتة العربية بتتحول لكود قبل التخزين — نفس مفردات برود
        if (b.pay_terms != null && String(b.pay_terms).trim()) { const _pt0 = String(b.pay_terms).trim(); b.pay_terms = (PAY_TERMS_CODE[_pt0] || _pt0); }
        // HAZARDOUS-CLIENT-ONLY: مسار التعديل كان بيبلّع hazardous صامت (prepare بيرميه لأنه مش حقل في meta).
        // الرفض الصريح أحسن من السكوت: العميل مايفتكرش إنه أعلن مواد خطرة ومحصلش حاجة.
        if (b.hazardous !== undefined) require('./hazmat').assertAllowed(b.hazardous, bad);
        const _known = new Set(['custody_amount', 'settle_amount', 'pickup_date', 'pickup_time', 'expenses', 'note', 'draft', 'photos', 'advance_pct_x', 'code', 'cargo_type', 'load_confirm', 'stops', 'container_no', 'container_type', 'container_weight', 'hazardous'].concat(D.stored('offers').map(f => f.k), [...PORTAL_ALLOW]));   // UJ-CLIENT-06: أي حقل في قايمة سماح العميل مقبول — كانت cargo_w/cargo_h بترجع ٤٠٠ «حقل غير معروف»   /* UJ-HAZ-01: hazardous كان بيترفض «حقل غير معروف» مع إن التطبيق بيبعته */   // 2026-12-14: cargo_type كود نوع البضاعة (cargo_type_other عمود على offers)
        // UJ-PORTAL-FIELDS-01 (قرار محمد 2026-12-22): قايمة حقول البوابة = قايمة سماح العميل.
        //   ممنوع يكتب قرار داخلي أو سعر أو مسافة أو نسبة: سعر يوم العطلة · المسافة (السيرفر بيحسبها) ·
        //   أيام السماح في العطلة · نسبة سماح مطابقة الكمية (سياسة ديزل — الافتراضي من compute).
        // قرار محمد 2026-12-22: النسبة دي بتحدد إمتى فرق الوزن يبقى مخالفة — مين يحددها؟ ديزل.
        //   إنشاء: الافتراضي 0.003 على كل طلب جديد. تعديل: الحقل بيتشال خالص فاللي الستاف حاطه بيفضل زي ما هو.
        const _unknown = Object.keys(b).filter(k => !_known.has(k));
        if (_unknown.length) throw bad('حقول غير معروفة في الطلب: ' + _unknown.join(' · ') + '. الحقول المقبولة هي حقول الطلب المعروفة (منها calc, unit, unload_papers, need_waybill, ins_type, pay_terms) — أزل الحقل الغريب وأرسل مرة أخرى.');
        // UJ-PORTAL-FIELDS-01: أي مفتاح مش في قايمة سماح العميل بيتشال — حتى لو السيلز مسموح له بيه
        try { if (b && b.pay_terms != null) b._raw_pay_terms = String(b.pay_terms); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2286' });}   // ٢٥ ديسمبر ١١:١٧م: للـتسجيل بس — مش قيمة
        for (const _ak of Object.keys(b)) if (!PORTAL_ALLOW.has(_ak) && _ak !== '_raw_pay_terms') delete b[_ak];   // أ٤: _raw_pay_terms للتدقيق بس — كان بيتحط قبل الفلتر وبيمسح معاه فسطر الرفض ماكانش بيتكتب
        // بعد الحذف: النسبة افتراضي ديزل على الإنشاء، وبتتشال من تعديل العميل فحق الستاف محفوظ
        if (p[2]) delete b.weigh_tol; else b.weigh_tol = 0.003;
      }
      // بند ٦ (قرار محمد 2026-12-07 عبر Main): 2FA إجباري للعميل — السيرفر يرفض أي كتابة من حساب عميل من غير تحقق بخطوتين
      // قرار محمد 2026-12-07 (عبر Main): الأوثنتيكيتور للموظفين والإدارة فقط — لا بوابة أوثنتيكيتور على حساب العميل. وتحقق العميل = كود الإيميل عند التسجيل والدخول.
      const waiting = (e, f) => c.R[e].filter(r => f(r) && r.approval === AP.PENDING).length;
      // ---- فريق المؤسسة: المفوَّض يضيف موظفيه ويحدد صلاحياتهم. الحساب الجديد يشتغل بعد موافقة الشركة. ----
      if (p[1] === 'pay' && p[2] === 'start' && !p[3] && kind === 'client') {   // 2026-12-07: ابدأ دفع مرحلة على بوليصة العميل. المبلغ يُحسب على السيرفر ولا يأتي من العميل.
        if (!clientPayEnabled()) throw bad('الدفع أونلاين غير مفعّل على النظام بعد.');
        const mine = clientDuesFor(party.code).find(d => d.bol_no === String(b.bol_no || '')); if (!mine) throw bad(PAY_ERR.BOL_NOT_FOUND);
        if (!mine.next) throw bad(PAY_ERR.NOTHING_DUE);
        const rawAmt = (b.amount === undefined || b.amount === null || String(b.amount).trim() === '') ? NaN : Number(String(b.amount).replace(/[,٬\s]/g, ''));   // pay_amount_over: الحد الأقصى = المتبقي على البوليصة، والسيرفر هو الذي يفرضه
        if (!Number.isFinite(rawAmt) || !(rawAmt > 0)) throw bad('اكتب مبلغ أكبر من صفر.');
        const amt = Math.round(rawAmt * 100) / 100; if (!(amt > 0)) throw bad('اكتب مبلغ أكبر من صفر.');
        { const _due = Math.round((Number(mine.total) - Number(mine.paid)) * 100) / 100;   // 2026-12-08 (بند ١٠ مالي): سقف صريح = المتبقي على البوليصة
          if (!(_due > 0)) throw bad(PAY_ERR.NOTHING_DUE);
          if (amt > _due + 0.005) throw bad('المبلغ أكبر من المتبقي على البوليصة (' + _due + '). عدّل المبلغ.');
          if (TR.tooMany('paystart|' + u.id, 10)) throw bad('محاولات كثيرة. انتظر دقيقة وحاول مرة أخرى.'); }
        const _reuse_pending = (() => {   // 2026-12-09: منع لينكات دفع معلّقة متعددة لنفس البوليصة/المرحلة (عيب دفع زيادة)
          const PLp = require('./paylink');
          let bid = null; try { const br = D.db.prepare('SELECT id FROM bols WHERE 1=1' + D.noTest('bols') + ' AND bol_no=?').get(String(mine.bol_no || '')); bid = br ? br.id : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2308' }); bid = null; }
          if (!bid) return { same: null, pending: 0 };
          let same = null, pending = 0;
          try {
            const rows = D.db.prepare("SELECT * FROM bol_pay_links WHERE bol_id=? AND status NOT IN ('paid','failed','cancelled') ORDER BY id DESC").all(bid);
            for (const r of rows) {
              if (PLp.stateOf(r) === 'paid') continue;
              if (String(r.milestone) === String((mine.next || {}).k) && !same) same = r;
              pending += Number(r.amount || 0);
            }
          } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2318' }); same = null; pending = 0; }
          return { same, pending };
        })();
        if (_reuse_pending.same) {   // فيه لينك شغال لنفس المرحلة: نرجّعه بدل ما نعمل واحد جديد
          const _l = _reuse_pending.same; let _base = '';
          try { _base = String(require('./paylink').cfg().redirectBase || process.env.PUBLIC_URL || 'https://test.diziel.app').replace(/\/+$/, ''); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2323' }); _base = ''; }
          return send(res, 200, { ok: true, reused: true, url: _l.redirect_url || null, result_url: _base + '/pay/result?t=' + _l.pay_token, amount: Number(_l.amount || 0), milestone: _l.milestone, bol_no: mine.bol_no, note: 'يوجد رابط دفع شغال على هذه المرحلة — أكمله بدل فتح رابط جديد.' }), true;
        }
        { const _cap = Math.round((Math.round((Number(mine.total) - Number(mine.paid)) * 100) / 100 - _reuse_pending.pending) * 100) / 100;   // السقف = المتبقي ناقص اللينكات المعلّقة
          if (!(_cap > 0)) throw bad('توجد روابط دفع معلقة على هذه البوليصة بكامل المتبقي. أكملها أو انتظر انتهاءها.');
          if (amt > _cap + 0.005) throw bad('المبلغ أكبر من المتبقي القابل للدفع (' + _cap + '). عدّل المبلغ.'); }
        const ms = mine.next;
        const alloc = require('./easykash').allocate({ total: mine.total, paidBefore: mine.paid, amount: amt });
        const PLm = require('./paylink');
        try {
          const o = await PLm.create({ key: mine.bol_no, milestone: ms.k, amount: amt, user: u, cfgv: PLm.cfg() });
          return send(res, 200, { ok: true, url: o.url, result_url: o.result_url, amount: o.amount, milestone: ms.k, bol_no: mine.bol_no, allocation: alloc, partial: alloc.some(x => x.partial), credit_part: (alloc.find(x => x.k === 'over') || {}).amount || 0 }), true;
        } catch (e) { throw bad(PAY_ERR[e && e.code] || (e && e.status === 400 && e.message) || 'تعذر بدء الدفع. حاول بعد قليل.'); }   // رسائل التحقق بتاعتنا (زي الحد الأدنى) توصل للعميل زي ما هي
      }
      if (p[1] === 'pay-method' && !p[2] && kind === 'client') {   // 2026-12-06: حفظ طريقة الدفع على حساب العميل
        const methods = payMethodsFor(u);
        const mv = String(b.method || '').trim(); if (!methods.includes(mv)) throw bad('اختار طريقة دفع من الطرق المتاحة لحسابك');
        let up = {}; try { up = u.prefs ? JSON.parse(u.prefs) : {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2340' }); up = {}; }
        up.pay_method = mv; D.db.prepare('UPDATE users SET prefs=? WHERE id=?').run(JSON.stringify(up), u.id);
        D.audit(u.username, 'pay_method_set', 'users', String(u.id), { method: mv });
        return send(res, 200, { ok: true, current: mv }), true;
      }
      if (p[1] === 'bols' && p[2] && p[3] === 'decision' && kind === 'client') {   // 2026-12-06 (قرار محمد — تليجرام 67072280): العميل يوافق على البوليصة أو يقدّم اعتراض بسبب مكتوب
        const row = bolOwned(x, p[2]);
        if (row.status !== 'valid') throw bad('هذه البوليصة ' + (row.status === 'canceled' ? 'ملغاة' : 'نسخة قديمة مستبدلة') + '، لا يمكن الموافقة أو الاعتراض عليها.');
        const ok = b.ok === true; const why = String(b.reason || '').trim();
        if (!ok && why.length < 10) throw bad('اكتب سبب الاعتراض (10 حروف على الأقل)');
        const dec = ok ? 'approved' : 'objected';
        D.tx(() => {
          D.db.prepare("INSERT INTO bol_decisions(bol_no,version,decision,reason,user_id,username,party,at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(bol_no,version) DO UPDATE SET decision=excluded.decision, reason=excluded.reason, user_id=excluded.user_id, username=excluded.username, at=excluded.at").run(row.bol_no, row.version, dec, ok ? null : why.slice(0, 1000), u.id, u.username, party.code, D.now());
          D.audit(u.username, ok ? 'bol_approve' : 'bol_object', 'bols', row.bol_no, { version: row.version, decision: dec, reason: ok ? undefined : why.slice(0, 300), party: party.code });
        });
        D.bump();
        try { const NT2 = require('./notify'); _notifyTyped(NT2.staff(M.MANAGERS), { title: ok ? 'العميل وافق على بوليصة' : 'العميل قدّم اعتراض على بوليصة', body: `${row.bol_no} (إصدار ${row.version}) — ${party.name}` + (ok ? '' : ': ' + why.slice(0, 120)), url: '/staff/#/bol/' + encodeURIComponent(row.bol_no), tag: 'boldec-' + row.bol_no }, 'contract'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2356' });}
        // 2026-12-18 (بند ١٧١): التحفظ يوصل للناقل نفسه — مش للمدراء بس
        if (!ok) {
          try {
            // 2026-12-21: supplier مش عمود على operations — من لقطة النقلة أو من العربية (كان الاستعلام بيرمي فالإشعار ما بيخرجش)
            // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
            const _op = D.db.prepare('SELECT o.code, COALESCE(NULLIF(o.supplier_snap,\'\'), (SELECT t.supplier FROM trucks t WHERE t.code=o.truck)) AS supplier FROM operations o WHERE o.code=(SELECT op_code FROM bols WHERE bol_no=?)').get(row.bol_no);
            const _ids = _op && _op.supplier ? require('./notify').party(_op.supplier) : [];
            if (_ids.length) { const _n = require('./bolobj').objectionNotice(row.bol_no, why); if (_n) require('./notify').safe(() => require('./notify').notify(_ids, _n)); }
          } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2365' });}
        }
        return send(res, 200, { ok: true, decision: dec, at: D.now() }), true;
      }
      if (p[1] === 'projects' && !p[2] && kind === 'client') {   // 2026-12-06: إنشاء مشروع (عقد مفتوح) للعميل — WP-06: + المكان والأدوار المطلوبة
        if (!x.perms.owner) throw forbid('إضافة المشاريع للشخص المفوَّض فقط');
        const nm = String(b.name || '').trim(); if (!nm) throw bad('اكتب اسم المشروع');
        const L = (D.getSettings().lists || {}); const ROLES_OK = L.project_roles || M.FIXED.project_roles;
        const roles = (Array.isArray(b.roles_required) ? b.roles_required : String(b.roles_required || '').split(','))
          .map((s) => String(s).trim()).filter((s) => ROLES_OK.includes(s)).slice(0, 12);
        const out = { name: nm, status: ['نشط', 'منتهي', 'متوقف'].includes(b.status) ? b.status : 'نشط', due: b.due || null, details: b.details || null, client: party.code,
          place: String(b.place || '').trim().slice(0, 120) || null, place_id: String(b.place_id || '').trim() || null, roles_required: roles.join(',') || null };
        const code = D.tx(() => D.insert('projects', out, u.username));
        D.audit(u.username, 'project_create', 'projects', code, { name: nm, client: party.code, place: out.place, roles: roles });
        return send(res, 200, { code }), true;
      }
      if (p[1] === 'projects' && p[2] && p[3] === 'team' && !p[4] && kind === 'client') {   // WP-06: إسناد موظف على مشروع بدور وصلاحيات
        if (!x.perms.owner && !x.perms.team_manage) throw forbid('إدارة فريق المشروع لصاحب الحساب أو مدير الفريق اللي عيّنه');
        const row = D.db.prepare("SELECT code, name FROM projects WHERE code=? AND UPPER(COALESCE(client,''))=UPPER(?)").get(String(p[2]), party.code);
        if (!row) throw nf('المشروع مش موجود على حسابك');
        const un = String(b.username || '').trim();
        const t = D.db.prepare('SELECT * FROM users WHERE username=? AND role=? AND party=?').get(un, ROLE, party.code);
        if (!t) throw bad('الموظف مش موجود في فريق مؤسستك');
        if (rawPerms(t).member !== true) throw bad('الإسناد لفريق المؤسسة بس — صاحب الحساب شايف كل مشاريعه');
        const L = (D.getSettings().lists || {}); const ROLES_OK = L.project_roles || M.FIXED.project_roles; const PERMS_OK = L.project_member_perms || M.FIXED.project_member_perms;
        const role = ROLES_OK.includes(b.role) ? b.role : ROLES_OK[0];
        const perms = (Array.isArray(b.perms) ? b.perms : String(b.perms || '').split(',')).map((s) => String(s).trim()).filter((k) => PERMS_OK.includes(k));
        const ex = D.db.prepare('SELECT id FROM project_members WHERE project=? AND username=?').get(row.code, un);
        if (ex) D.db.prepare('UPDATE project_members SET role=?, perms=?, member_name=?, active=?, updated_at=? WHERE id=?').run(role, perms.join(','), t.name || un, STG.YES, D.now(), ex.id);
        else D.db.prepare('INSERT INTO project_members(project,username,member_name,role,perms,active,created_at,created_by,added_by) VALUES(?,?,?,?,?,?,?,?,?)')
          .run(row.code, un, t.name || un, role, perms.join(','), 'نعم', D.now(), u.username, u.username);
        D.audit(u.username, 'project_member_set', 'projects', row.code, { username: un, role, perms }); D.bump();
        return send(res, 200, { team: projectTeam(row.code) }), true;
      }
      if (p[1] === 'projects' && p[2] && p[3] === 'team' && p[4] && p[5] === 'delete' && kind === 'client') {   // WP-06: شيل موظف من المشروع
        if (!x.perms.owner && !x.perms.team_manage) throw forbid('إدارة فريق المشروع لصاحب الحساب أو مدير الفريق اللي عيّنه');
        const row = D.db.prepare("SELECT code FROM projects WHERE code=? AND UPPER(COALESCE(client,''))=UPPER(?)").get(String(p[2]), party.code);
        if (!row) throw nf('المشروع مش موجود على حسابك');
        const r = D.db.prepare('DELETE FROM project_members WHERE id=? AND project=?').run(+p[4], row.code);
        D.audit(u.username, 'project_member_del', 'projects', row.code, { id: +p[4], removed: !!(r && r.changes) }); D.bump();
        return send(res, 200, { ok: !!(r && r.changes), team: projectTeam(row.code) }), true;
      }
      if (p[1] === 'team') {
        if (method === 'DELETE') {
          // ٢٠٢٦-١٢-٣١ (277): شيل عضو من الفريق — صاحب الحساب أو مدير الفريق المفوَّض بس.
          //   بيعطّل الحساب ويقفل جلساته وتوكناته ويسجل الحدث. ممنوع تشيل نفسك، وصاحب الحساب محمي في الدالة.
          if (!x.perms.owner && !x.perms.team_manage) throw forbid('إدارة موظفي المؤسسة لصاحب الحساب أو مدير الفريق اللي عيّنه');
          if (String(p[2]).toLowerCase() === String(u.username).toLowerCase()) throw bad('مش هتقدر تشيل نفسك من الفريق');
          const _rm = OT.removeMember({ username: p[2], party: party.code, by: u.username });
          if (_rm && _rm.err) { if (_rm.err.indexOf('صاحب الحساب') >= 0) throw forbid(_rm.err); throw bad(_rm.err); }
          D.audit(u.username, 'team_remove', 'parties', party.code, { username: p[2], sessions_killed: _rm.sessions_killed });
          try { D.bump(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2416' });}
          return send(res, 200, _rm), true;
        }
        if ((method === 'PUT') !== !!p[2]) throw nf();
        // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): إدارة الفريق مش محتاجة إنك «صاحب الحساب» —
        // المالك بيفوّض «إدارة الفريق» لمدير العمليات أو مدير الحسابات (ownerdelegation).
        if (!x.perms.owner && !x.perms.team_manage) throw forbid('إدارة موظفي المؤسسة لصاحب الحساب أو مدير الفريق اللي عيّنه');
        // ٢٨ ديسمبر ٢٠٢٦ (قرار محمد): اللي بيفوّض ما يمنحش صلاحية مش عنده. صاحب الحساب عنده الكل؛
        // مدير الفريق المفوَّض بيمنح من مفاتيحه هو بس (شاملة اللي اتفوّض له).
        const allowed = permKeysFor(kind).filter(k => k !== 'owner' && (x.perms.owner === true || x.perms[k] === true));   // FIN_GATE: accounts بتتعرض دايمًا للمفوَّض   // المفوَّض لا يمنح صلاحية ليست عنده
        const teamPerms = (src, base) => { const o = Object.assign({}, base); for (const k of Object.keys(PERM_LABELS)) if (k !== 'owner') o[k] = allowed.includes(k) && !!(src && src[k]); const allPm = ((D.getSettings().lists || {}).payment_methods) || []; if (src && Array.isArray(src.pay_methods)) { const pickPm = src.pay_methods.filter(m => allPm.includes(m)); if (pickPm.length && pickPm.length < allPm.length) o.pay_methods = pickPm; else delete o.pay_methods; } else delete o.pay_methods; return OT.normalizePerms(o); };   // UJ-ORG-19/20: المحاسب بياخد القراءة، والمراجع مالوش كتابة
        if (!p[2]) {
          const name = String(b.name || '').trim().slice(0, 80); if (name.length < 3) throw bad('اكتب اسم الموظف');
          if (D.db.prepare('SELECT COUNT(*) c FROM users WHERE role=? AND party=?').get(ROLE, party.code).c > MAX_TEAM) throw require('./msgs').err('TEAM_LIMIT_REACHED', { max: MAX_TEAM }, bad);
          const em2 = String(b.email || '').trim().toLowerCase();   // قرار محمد 110220055: إيميل إجباري لكل حساب بوابة
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em2)) throw bad('بريد الموظف إجباري — يُرسل إليه كود الدخول.');
          if (D.db.prepare('SELECT 1 FROM users WHERE lower(email)=?').get(em2)) throw bad('هذا الإيميل مستخدم على حساب آخر.');
          const username = newUsername(party); const pw = tempPassword(); const hh = D.hashPw(pw); const perms = teamPerms(b.perms, { member: true, pending: true, owner: false, by: u.username });
          const id = D.db.prepare('INSERT INTO users(username,name,role,salt,hash,party,perms,must_change,active,created_at,email) VALUES(?,?,?,?,?,?,?,1,0,?,?)').run(username, name, ROLE, hh.salt, hh.hash, party.code, JSON.stringify(perms), D.now(), em2).lastInsertRowid;
          D.audit(u.username, 'team_create', 'parties', party.code, { username, name, perms }); D.bump();
          try { require('./persons').onAccountCreated({ username, party: party.code }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2436' }); }   // persons-link-hook: عضو الفريق بياخد شخص الطرف
          return send(res, 200, { id: Number(id), username, password: pw, pending: true }), true;      // كلمة المرور المؤقتة تظهر مرة واحدة فقط
        }
        const t = D.db.prepare('SELECT * FROM users WHERE id=? AND role=? AND party=?').get(+p[2], ROLE, party.code); if (!t || rawPerms(t).member !== true) throw nf('الحساب غير موجود'); const cur = rawPerms(t); const out = { ok: true }; const log = {};
        if ('name' in b && String(b.name).trim().length >= 3) { D.db.prepare('UPDATE users SET name=? WHERE id=?').run(String(b.name).trim().slice(0, 80), t.id); log.name = true; }
        if ('perms' in b) { const np = teamPerms(b.perms, cur); D.db.prepare('UPDATE users SET perms=? WHERE id=?').run(JSON.stringify(np), t.id); log.perms = np; }
        if ('active' in b) { if (b.active && cur.pending) throw bad('الحساب ما زال ينتظر موافقة الشركة'); if (b.active && cur.rejected) throw bad('الشركة رفضت هذا الحساب. تواصل مع الشركة.'); D.db.prepare('UPDATE users SET active=? WHERE id=?').run(b.active ? 1 : 0, t.id); if (!b.active) { try { log.sessions = require('./sessionkill').killAll(D, t.id, 'team_deactivate'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2442' }); try { require('./authtok').endSessions(t.id); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2442' }); } } } log.active = !!b.active; }   // بند إبطال جلسات عضو الفريق (رسالة محمد 281724836): تعطيل العضو = إنهاء جلساته وإلغاء توكنات التحديث + صف session_kill في سجل الحركة
        if (b.reset) { const pw = tempPassword(); const hh = D.hashPw(pw); D.db.prepare('UPDATE users SET salt=?, hash=?, must_change=1 WHERE id=?').run(hh.salt, hh.hash, t.id); require('./authtok').endSessions(t.id); out.password = pw; out.username = t.username; log.reset = true; }
        D.audit(u.username, 'team_update', 'parties', party.code, Object.assign({ username: t.username }, log)); D.bump();
        return send(res, 200, out), true;
      }
      if (p[1] === 'social' && !p[2]) {   // 2026-12-07 (قرار محمد): روابط السوشيال ميديا على حساب العميل
        const x2 = context(u); if (!x2) throw noParty();
        const out2 = {};
        for (const k of ['facebook', 'instagram', 'linkedin', 'whatsapp']) {
          const v = String((b && b[k]) || '').trim().slice(0, 200);
          if (v && !/^https?:\/\//i.test(v)) throw bad('يجب أن يبدأ بـ http أو https');
          out2[k] = v;
        }
        D.db.prepare('UPDATE parties SET social=? WHERE code=?').run(JSON.stringify(out2), x2.p.code);
        D.audit(u.username, 'portal_social', 'parties', x2.p.code, out2);
        return send(res, 200, { ok: true, social: out2 }), true;
      }
      if (require('./reqquote').serve(p, method, { u, b: (typeof b !== 'undefined' ? b : null), res, send, bad, nf, forbid, context })) return true;   /* reqquote-post */
      if (p[1] === 'contracts' && kind === 'client') {   // 2026-12-07 (قرار محمد): طلبات متعددة (open) أو عقد مفتوح — طلب عرض (long)
        const cl = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
        if (p[2] && p[3] === 'order') {   // اطلب نقلة بضغطة من عقد متسعّر
          const c = D.db.prepare('SELECT * FROM client_contracts WHERE id=? AND party_code=?').get(+p[2], party.code);
          if (!c) throw nf('العقد غير موجود'); if (c.status !== require('./terms').T.PRICED) throw bad('العقد لم يُسعّر بعد — انتظر تسعير العمليات');
          const dupWin = new Date(Date.now() - 120000).toISOString();   // 2026-12-07: ضغطة مكررة على «اطلب نقلة» ما تعملش طلبين
          const dupRow = D.db.prepare('SELECT code FROM offers WHERE 1=1' + D.noTest('offers') + ' AND client=? AND notes LIKE ? AND created_at > ? ORDER BY id DESC LIMIT 1').get(party.code, '%من عقد ' + (c.kind === 'open' ? 'مفتوح' : 'طويل') + ' #' + c.id + '%', dupWin);
          if (dupRow) return send(res, 200, { ok: true, code: dupRow.code, duplicate: true }), true;
          require('./createguard').guard(party.code, u, b || {}, { value: Number(c.price) || Number(c.client_price) || 0, where: 'portal.contract_order', payTerms: c.pay_terms || null });   // ٢٦ ديسمبر (بند ١): شرط الدفع من العقد (الشركة) مش من جسم العميل   // CREATE-GUARD-PATHS: بعد فحص التكرار وقبل أي كتابة
          // TRUCK-TYPE-CONTRACT-GUARD (١ يناير ٢٠٢٧): عقد قديم مخزّن بنوع شاحنة غلط مايولّدش طلب غلط.
          if (c.truck_type) { try { require('./trucktype').assert(c.truck_type); } catch (e) { throw bad('نوع الشاحنة في العقد «' + c.truck_type + '» غير صالح — عدّل العقد الأول (' + String(e && e.message || '') + ')'); } }
          const code = D.insert('offers', { date: K.todayISO(), client: party.code, from_place: c.from_place, to_place: c.to_place, cargo: c.cargo || 'حسب العقد', truck_type: c.truck_type || null, tons: Number(b.tons) > 0 ? Number(b.tons) : null, trucks_needed: Math.max(1, Number(b.trucks_needed) || 1), status: 'جديد', ins_type: c.ins_type || 'uninsured', cargo_value: c.cargo_value || null, pay_terms: c.pay_terms || null, advance_pct: c.pay_terms === 'advance' ? (c.advance_pct || null) : null, credit_days: c.pay_terms === 'credit' && c.pay_days > 0 ? c.pay_days : null, notes: 'من عقد ' + (c.kind === 'open' ? 'مفتوح' : 'طويل') + ' #' + c.id + (c.price ? ' — سعر متفق ' + c.price + ' ' + (c.price_cur || 'EGP') : ''), source: 'تطبيق' }, u.username);
          D.audit(u.username, 'contract_order', 'client_contracts', String(c.id), { offer: code });
          try { require('./orgteam').stampRole(code, 'client', party.code); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:contract_order-stampRole' }); } catch (e2) {} }
          return send(res, 200, { ok: true, code }), true;
        }
        if (!p[2]) {
          if (OT.permsForAccount(u, x).request !== true) throw forbid('حسابك لا يملك صلاحية طلب نقل. تواصل مع الشخص المفوَّض في مؤسستك.');
          const kind2 = b.kind === 'long' ? 'long' : 'open';
          const from = cl(b.from_place, 120), to = cl(b.to_place, 120);
          const sd0 = /^\d{4}-\d{2}-\d{2}$/.test(String(b.start_date || '')) ? String(b.start_date) : '';
          const ed0 = /^\d{4}-\d{2}-\d{2}$/.test(String(b.end_date || '')) ? String(b.end_date) : '';
          const dur = cl(b.duration, 60) || (sd0 && ed0 ? sd0 + ' — ' + ed0 : '');
          if (!from || !to) throw bad('اكتب المسار: مكان التحميل ومكان التسليم');
          if (!dur) throw bad('اكتب مدة العقد (تاريخ البداية والنهاية)');
          if (kind2 === 'long' && !cl(b.company, 120)) throw bad('اكتب اسم الشركة / الجهة');
          const tc = Math.trunc(+b.trucks_count);
          if (kind2 === 'open' && !(tc > 0)) throw bad('اكتب عدد العربيات المطلوبة');
          const qType = b.qty_type === 'tons' ? 'tons' : 'trips';
          const qVal = Number(b.qty_value);
          if (!(qVal > 0)) throw bad(qType === 'tons' ? 'اكتب إجمالي الأطنان المتفق عليها' : 'اكتب عدد النقلات المتفق عليها');
          const qUnit = cl(b.qty_unit, 20) || (qType === 'tons' ? 'طن' : 'نقلة');
          const sd = /^\d{4}-\d{2}-\d{2}$/.test(String(b.start_date || '')) ? String(b.start_date) : '';
          const ed = /^\d{4}-\d{2}-\d{2}$/.test(String(b.end_date || '')) ? String(b.end_date) : '';
          if (!sd || !ed) throw bad('اكتب تاريخ بداية ونهاية العقد');
          if (ed <= sd) throw bad('تاريخ النهاية يجب أن يكون بعد تاريخ البداية');
          // ٢٥ ديسمبر ٢٠٢٦ (PORTAL-PRICE-FIELDS-WRITABLE — قرار main ١٠:٤٠م): العميل مايحددش شروطه ولا مقدمه ولا أيام الأجل بنفسه.
          // pay_terms · advance_pct · pay_days بتتجاهل من مدخل العميل وبتتسجل في التدقيق كـ«مرفوضة»، والقيمة بتتحدد من شروط المشروع/التسعير بعد كده.
          const payM = ['cash', 'transfer', 'credit'].includes(String(b.pay_method)) ? String(b.pay_method) : 'cash';
          const _rejected = [];
          if (b.pay_terms != null && String(b.pay_terms) !== '') _rejected.push('pay_terms');
          if (b.advance_pct != null && String(b.advance_pct) !== '') _rejected.push('advance_pct');
          if (b.pay_days != null && String(b.pay_days) !== '') _rejected.push('credit_days');
          const payD = 0;
          const ptm = null;
          const advPct = null;
          // UI-135 (قرار محمد ٢٥ ديسمبر): البنود القياسية مقفولة — العميل مايقدرش يشيل أي بند منها ولو بعت قائمة ناقصة من الـAPI.
          //   البنود الإضافية بتتبعت في terms_text. 'liab' بند قديم اتوحد في 'liability' فمش بيتطبع في عقود جديدة.
          const CTR_STD = ['scope', 'qty', 'sched', 'prices', 'vat', 'roadfees', 'permits', 'fines', 'pay', 'clientdata', 'packing', 'prohibited', 'docs', 'receipt', 'delivery', 'licensure', 'incident', 'privacy', 'liability', 'cancel', 'force', 'disputes', 'amend'];
          const termsJson = JSON.stringify(CTR_STD);
          if (String(b.ins_type) !== 'insured' && String(b.ins_type) !== 'uninsured') throw bad('حدد التأمين (ins_type): insured (مؤمن) أو uninsured (غير مؤمن).');
          const insType = String(b.ins_type);
          const cargoVal = Number(b.cargo_value) > 0 ? Number(b.cargo_value) : null;
          if (insType === 'insured' && !cargoVal) throw bad('اكتب القيمة المعلنة للبضاعة للتأمين');
          const termsText = cl(b.terms_text, 2000) || null;
          const vehBody = cl(b.veh_body, 40) || null;
          const vehTons = Number(b.veh_tons) > 0 ? Number(b.veh_tons) : null;
          const vehAxles = Math.trunc(+b.veh_axles) > 0 ? Math.trunc(+b.veh_axles) : null;
          const vehDims = cl(b.veh_dims, 60) || null;
          const vehReqs = JSON.stringify(Array.isArray(b.veh_reqs) ? b.veh_reqs.slice(0, 10).map((x) => cl(x, 30)) : []);
          // TRUCK-TYPE-CONTRACT-GUARD (١ يناير ٢٠٢٧): نوع الشاحنة على العقد كان بيتخزن بقصّ نص بس (cl) — بقى يتراجع.
          { const _ctt = cl(b.truck_type, 80); if (_ctt) { try { require('./trucktype').assert(_ctt); } catch (e) { throw bad(String(e && e.message || 'نوع الشاحنة غير صالح')); } } }
          const info2 = D.db.prepare('INSERT INTO client_contracts (party_code,kind,trucks_count,truck_type,duration,from_place,to_place,cargo,quantities,company,notes,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)').run(party.code, kind2, kind2 === 'open' ? tc : null, cl(b.truck_type, 80) || null, dur, from, to, cl(b.cargo, 120) || null, cl(b.quantities, 200) || null, cl(b.company, 120) || null, cl(b.notes, 400) || null, 'بانتظار تسعير', D.now());
          const id = Number(info2.lastInsertRowid);
          D.db.prepare('UPDATE client_contracts SET qty_type=?, qty_value=?, qty_unit=?, start_date=?, end_date=?, terms_json=?, terms_text=?, pay_method=?, pay_days=?, veh_body=?, veh_tons=?, veh_axles=?, veh_dims=?, veh_reqs=? WHERE id=?')
            .run(qType, qVal, qUnit, sd, ed, termsJson, termsText, payM, payD, vehBody, vehTons, vehAxles, vehDims, vehReqs, id);
          D.db.prepare('UPDATE client_contracts SET ins_type=?, cargo_value=? WHERE id=?').run(insType, cargoVal, id);
          ensureCtPayCols(); D.db.prepare('UPDATE client_contracts SET pay_terms=?, advance_pct=? WHERE id=?').run(ptm, advPct || null, id);

          try { const NTc = require('./notify'); _notifyTyped(NTc.staffExact(['sales', 'admin', 'executive']), { title: kind2 === 'open' ? 'طلبات متعددة جديدة محتاج تسعير' : 'عقد مفتوح جديد — طلب عرض', body: `${party.name}: ${from} ← ${to} • ${dur}${kind2 === 'open' ? ' • ' + tc + ' عربية' : ''}`, url: '/staff/#/contracts', tag: 'contract-' + id }, 'offers'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2524' });}
          if (_rejected.length) { try { D.audit(u.username, 'client_payfields_rejected', 'client_contracts', String(id), { fields: _rejected, note: 'العميل بعت شروط دفع/مقدم/أجل — اترفضت واتسجلت، والقيمة بتتحدد من التسعير' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2525' });} }
          D.audit(u.username, 'contract_create', 'client_contracts', String(id), { kind: kind2 });
          return send(res, 200, { ok: true, id, contracts: contractsOf(party.code) }), true;
        }
      }
      if (p[1] === 'cargo-types' && (kind === 'client' || kind === 'owner')) {   // placesbook6   // 2026-12-07: إدارة أنواع البضاعة المحفوظة (إضافة/حذف) من حسابي ← أماكني وبضاعتي
        const nmc = String((b && b.name) || '').trim().slice(0, 60);
        if (p[2] === 'delete' && !p[3]) { D.db.prepare('DELETE FROM client_cargo_types WHERE party_code=? AND name=?').run(party.code, nmc); return send(res, 200, { ok: true, custom: clientCargoTypes(party.code) }), true; }
        if (p[2] === 'rename' && !p[3]) {   // cargo-rename: إعادة تسمية نوع محفوظ — ولو الاسم الجديد موجود بيتدمجو
          const rf = String((b && b.from) || '').trim().slice(0, 60), rt = String((b && b.to) || '').trim().slice(0, 60);
          if (!rf || !rt) throw bad('اكتب الاسم القديم والجديد');
          if (rf !== rt) { D.db.prepare('INSERT OR IGNORE INTO client_cargo_types (party_code,name,created_at) VALUES (?,?,?)').run(party.code, rt, D.now()); D.db.prepare('DELETE FROM client_cargo_types WHERE party_code=? AND name=?').run(party.code, rf); }
          return send(res, 200, { ok: true, custom: clientCargoTypes(party.code) }), true;
        }
        if (!p[2]) { if (!nmc) throw bad('اسم نوع البضاعة مطلوب'); D.db.prepare('INSERT OR IGNORE INTO client_cargo_types (party_code,name,created_at) VALUES (?,?,?)').run(party.code, nmc, D.now()); return send(res, 200, { ok: true, custom: clientCargoTypes(party.code) }), true; }
      }
      if (p[1] === 'addresses' && kind === 'client') {   // placesbook8-addr-post: العناوين بقت جوه الدفتر الواحد
        if (p[2] && p[3] === 'delete') { D.db.prepare('DELETE FROM client_places WHERE id=? AND party_code=?').run(+p[2], party.code); return send(res, 200, { ok: true, addresses: clientAddrs(party.code), items: clientBook(party.code) }), true; }
        if (p[2] && p[3] === 'update') {
          const ar = bookRow(party.code, p[2]); if (!ar) throw bad('العنوان غير موجود على حسابك');
          const lb2 = b.label !== undefined ? String(b.label || '').trim().slice(0, 40) : ar.label;
          const ln2 = b.line !== undefined ? String(b.line || '').trim().slice(0, 200) : (ar.addr || ''); if (!ln2) throw bad('العنوان مطلوب');
          const ct2 = b.city !== undefined ? String(b.city || '').trim().slice(0, 60) : ar.city;
          const nt2 = b.notes !== undefined ? String(b.notes || '').trim().slice(0, 120) : ar.notes;
          const dv2 = b.is_default !== undefined ? (b.is_default ? 1 : 0) : (ar.is_default ? 1 : 0);
          if (dv2) D.db.prepare('UPDATE client_places SET is_default=0 WHERE party_code=?').run(party.code);
          D.db.prepare('UPDATE client_places SET label=?, name=?, addr=?, city=?, notes=?, is_default=? WHERE id=?').run(lb2, String(ar.name || ln2).slice(0, 120), ln2, ct2, nt2, dv2, +p[2]);
          return send(res, 200, { ok: true, addresses: clientAddrs(party.code), items: clientBook(party.code) }), true;
        }
        if (!p[2]) {
          const ln3 = String(b.line || '').trim().slice(0, 200); if (!ln3) throw bad('اكتب العنوان');
          if (clientBook(party.code).length >= 100) throw bad('وصلت الحد الأقصى (١٠٠ عنصر). احذف واحد الأول.');
          const dv3 = b.is_default ? 1 : 0; if (dv3) D.db.prepare('UPDATE client_places SET is_default=0 WHERE party_code=?').run(party.code);
          D.db.prepare('INSERT INTO client_places (party_code,label,name,addr,city,notes,lat,lng,uses,created_at,last_used,pinned,is_default) VALUES (?,?,?,?,?,?,NULL,NULL,0,?,?,0,?)').run(party.code, String(b.label || '').trim().slice(0, 40), String(b.label || '').trim() || ln3.slice(0, 40), ln3, String(b.city || '').trim().slice(0, 60), String(b.notes || '').trim().slice(0, 120), D.now(), D.now(), dv3);
          return send(res, 200, { ok: true, addresses: clientAddrs(party.code), items: clientBook(party.code) }), true;
        }
      }
      if (p[1] === 'addresses' && kind === 'client') {   // 2026-12-09: عناوين محفوظة — إضافة/تعديل/حذف
        if (p[2] && p[3] === 'delete') { D.db.prepare('DELETE FROM client_addresses WHERE id=? AND party_code=?').run(+p[2], party.code); return send(res, 200, { ok: true, addresses: clientAddrs(party.code) }), true; }
        if (p[2] && p[3] === 'update') {
          const ar = D.db.prepare('SELECT * FROM client_addresses WHERE id=? AND party_code=?').get(+p[2], party.code); if (!ar) throw bad('العنوان غير موجود على حسابك');
          const lb2 = b.label !== undefined ? String(b.label || '').trim().slice(0, 40) : ar.label;
          const ln2 = b.line !== undefined ? String(b.line || '').trim().slice(0, 200) : ar.line; if (!ln2) throw bad('العنوان مطلوب');
          const ct2 = b.city !== undefined ? String(b.city || '').trim().slice(0, 60) : ar.city;
          const nt2 = b.notes !== undefined ? String(b.notes || '').trim().slice(0, 120) : ar.notes;
          const dv2 = b.is_default !== undefined ? (b.is_default ? 1 : 0) : (ar.is_default ? 1 : 0);
          if (dv2) D.db.prepare('UPDATE client_addresses SET is_default=0 WHERE party_code=?').run(party.code);
          D.db.prepare('UPDATE client_addresses SET label=?, line=?, city=?, notes=?, is_default=? WHERE id=?').run(lb2, ln2, ct2, nt2, dv2, +p[2]);
          return send(res, 200, { ok: true, addresses: clientAddrs(party.code) }), true;
        }
        if (!p[2]) {
          const ln3 = String(b.line || '').trim().slice(0, 200); if (!ln3) throw bad('اكتب العنوان');
          if (clientAddrs(party.code).length >= 20) throw bad('وصلت الحد الأقصى (٢٠ عنوان). احذف واحد الأول.');
          const dv3 = b.is_default ? 1 : 0; if (dv3) D.db.prepare('UPDATE client_addresses SET is_default=0 WHERE party_code=?').run(party.code);
          D.db.prepare('INSERT INTO client_addresses (party_code,label,line,city,notes,is_default,created_at) VALUES (?,?,?,?,?,?,?)').run(party.code, String(b.label || '').trim().slice(0, 40), ln3, String(b.city || '').trim().slice(0, 60), String(b.notes || '').trim().slice(0, 120), dv3, D.now());
          return send(res, 200, { ok: true, addresses: clientAddrs(party.code) }), true;
        }
      }
      if (p[1] === 'pay-methods' && kind === 'client') {   // 2026-12-09: طرق دفع محفوظة (بيانات للرجوع — والدفع أونلاين غير متاح بعد)
        const KINDS = ['تحويل بنكي', 'محفظة إلكترونية', 'نقدي', 'شيك'];
        if (p[2] && p[3] === 'delete') { D.db.prepare('DELETE FROM client_pay_methods WHERE id=? AND party_code=?').run(+p[2], party.code); return send(res, 200, { ok: true, methods: clientPayMethods(party.code) }), true; }
        if (p[2] && p[3] === 'update') {
          const pr = D.db.prepare('SELECT * FROM client_pay_methods WHERE id=? AND party_code=?').get(+p[2], party.code); if (!pr) throw bad('طريقة الدفع غير موجودة على حسابك');
          const dv4 = b.is_default !== undefined ? (b.is_default ? 1 : 0) : (pr.is_default ? 1 : 0);
          if (dv4) D.db.prepare('UPDATE client_pay_methods SET is_default=0 WHERE party_code=?').run(party.code);
          D.db.prepare('UPDATE client_pay_methods SET label=?, details=?, is_default=? WHERE id=?').run(b.label !== undefined ? String(b.label || '').trim().slice(0, 40) : pr.label, b.details !== undefined ? String(b.details || '').trim().slice(0, 200) : pr.details, dv4, +p[2]);
          return send(res, 200, { ok: true, methods: clientPayMethods(party.code) }), true;
        }
        if (!p[2]) {
          const kd = String(b.kind || '').trim(); if (!KINDS.includes(kd)) throw bad('اختار نوع طريقة الدفع');
          if (clientPayMethods(party.code).length >= 10) throw bad('وصلت الحد الأقصى (١٠ طرق). احذف واحدة الأول.');
          const dv5 = b.is_default ? 1 : 0; if (dv5) D.db.prepare('UPDATE client_pay_methods SET is_default=0 WHERE party_code=?').run(party.code);
          D.db.prepare('INSERT INTO client_pay_methods (party_code,kind,label,details,is_default,created_at) VALUES (?,?,?,?,?,?)').run(party.code, kd, String(b.label || '').trim().slice(0, 40), String(b.details || '').trim().slice(0, 200), dv5, D.now());
          return send(res, 200, { ok: true, methods: clientPayMethods(party.code) }), true;
        }
      }
      if (p[1] === 'social-check' && !p[2] && kind === 'client') {   // 2026-12-09: توثيق صفحات التواصل (فحص اللينكات)
        const _pf = D.getRow('parties', party.code) || party;   // account-extras2: قراءة حديثة (الكاش يبقى قديمًا بعد حفظ السوشيال)
        const soc = socialOf(_pf);
        const out = [];
        for (const net of ['facebook', 'instagram', 'linkedin', 'whatsapp']) {
          const url = String(soc[net] || '').trim(); if (!url) continue;
          const rr = await socialVerify(net, url, _pf.name, _pf.phone);
          if (!rr) continue;
          D.db.prepare('INSERT OR REPLACE INTO client_social_checks (party_code,network,url,status,note,checked_at) VALUES (?,?,?,?,?,?)').run(party.code, net, url, rr.status, rr.note || '', D.now());
          out.push({ network: net, url, status: rr.status, note: rr.note || '' });
        }
        D.audit(u.username, 'portal_social_check', 'parties', party.code, { results: out.map((o) => o.network + ':' + o.status) });
        return send(res, 200, { ok: true, checks: out, saved: clientSocialChecks(party.code) }), true;
      }
      if (p[1] === 'book' && (kind === 'client' || kind === 'owner')) {   // placesbook8-book-post — الأماكن والعناوين مع بعض
        if (p[2] && p[3] === 'delete') { const r = D.db.prepare('DELETE FROM client_places WHERE id=? AND party_code=?').run(+p[2], party.code); return send(res, 200, { ok: !!(r && r.changes), items: clientBook(party.code) }), true; }
        if (p[2] && p[3] === 'update') {
          const id8 = +p[2]; const row8 = bookRow(party.code, id8); if (!row8) throw bad('العنصر غير موجود على حسابك');
          const nm8 = b.name !== undefined ? String(b.name || '').trim().slice(0, 120) : row8.name; if (!nm8) throw bad('الاسم مطلوب');
          const lb8 = b.label !== undefined ? String(b.label || '').trim().slice(0, 40) : row8.label;
          const ad8 = b.addr !== undefined ? String(b.addr || '').trim().slice(0, 200) : row8.addr;
          const ct8 = b.city !== undefined ? String(b.city || '').trim().slice(0, 60) : row8.city;
          const nt8 = b.notes !== undefined ? String(b.notes || '').trim().slice(0, 120) : row8.notes;
          const pn8 = b.pinned !== undefined ? (b.pinned ? 1 : 0) : (row8.pinned ? 1 : 0);
          const dv8 = b.is_default !== undefined ? (b.is_default ? 1 : 0) : (row8.is_default ? 1 : 0);
          const la8 = (b.lat !== undefined && b.lat !== null && b.lat !== '' && isFinite(+b.lat)) ? +b.lat : row8.lat;
          const ln8 = (b.lng !== undefined && b.lng !== null && b.lng !== '' && isFinite(+b.lng)) ? +b.lng : row8.lng;
          if (dv8) D.db.prepare('UPDATE client_places SET is_default=0 WHERE party_code=?').run(party.code);
          D.db.prepare('UPDATE client_places SET label=?, name=?, addr=?, city=?, notes=?, pinned=?, is_default=?, lat=?, lng=? WHERE id=?').run(lb8, nm8, ad8, ct8, nt8, pn8, dv8, la8, ln8, id8);
          return send(res, 200, { ok: true, items: clientBook(party.code) }), true;
        }
        if (!p[2]) {
          const nm9 = String(b.name || '').trim().slice(0, 120) || String(b.addr || '').trim().slice(0, 40); if (!nm9) throw bad('اكتب اسم المكان أو العنوان');
          if (clientBook(party.code).length >= 100) throw bad('وصلت الحد الأقصى (١٠٠ عنصر). احذف واحد الأول.');
          const dv9 = b.is_default ? 1 : 0; if (dv9) D.db.prepare('UPDATE client_places SET is_default=0 WHERE party_code=?').run(party.code);
          const la9 = (b.lat !== undefined && b.lat !== null && b.lat !== '' && isFinite(+b.lat)) ? +b.lat : null;
          const ln9 = (b.lng !== undefined && b.lng !== null && b.lng !== '' && isFinite(+b.lng)) ? +b.lng : null;
          const pc9 = (b.place_code != null && String(b.place_code).trim()) ? placeCodeOf(b.place_code, 'المكان', bad) : null;   // PLACES-BOOK-CODE
          const ne9 = (pc9 && placeByCode(pc9) && String(placeByCode(pc9).name_en || '').trim()) ? String(placeByCode(pc9).name_en).trim().slice(0, 120) : (String(b.name_en || '').trim().slice(0, 120) || null);
          const inf9 = D.db.prepare('INSERT INTO client_places (party_code,label,name,name_en,place_code,addr,city,notes,lat,lng,uses,created_at,last_used,pinned,is_default) VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?,0,?)').run(party.code, String(b.label || '').trim().slice(0, 40), nm9, ne9, pc9, String(b.addr || '').trim().slice(0, 200), String(b.city || '').trim().slice(0, 60), String(b.notes || '').trim().slice(0, 120), la9, ln9, D.now(), D.now(), dv9);
          return send(res, 200, { ok: true, id: Number(inf9.lastInsertRowid), items: clientBook(party.code) }), true;
        }
      }
      if (p[1] === 'places' && (kind === 'client' || kind === 'owner')) {   // 2026-12-07 (قرار محمد): أماكني — إضافة/تعديل أو حذف
        if (p[2] && p[3] === 'delete') { const r = D.db.prepare('DELETE FROM client_places WHERE id=? AND party_code=?').run(+p[2], party.code); return send(res, 200, { ok: !!(r && r.changes), places: clientPlaces(party.code) }), true; }
        if (p[2] && p[3] === 'update') {   // places/:id/update — تسمية/تعديل الاسم/تثبيت
          const pid = +p[2]; const row = D.db.prepare('SELECT * FROM client_places WHERE id=? AND party_code=?').get(pid, party.code); if (!row) throw bad('المكان غير موجود على حسابك');
          const lab = b.label !== undefined ? String(b.label || '').trim().slice(0, 40) : row.label; const nm = b.name !== undefined ? String(b.name || '').trim().slice(0, 120) : row.name; if (!nm) throw bad('اسم المكان مطلوب');
          const pin = b.pinned !== undefined ? (b.pinned ? 1 : 0) : (row.pinned ? 1 : 0);
          const ad = b.addr !== undefined ? String(b.addr || '').trim().slice(0, 200) : row.addr;   // places-point: العنوان والنقطة قابلين للتعديل
          const la = (b.lat !== undefined && isFinite(+b.lat)) ? +b.lat : row.lat;
          const ln = (b.lng !== undefined && isFinite(+b.lng)) ? +b.lng : row.lng;
          D.db.prepare('UPDATE client_places SET label=?, name=?, pinned=?, addr=?, lat=?, lng=? WHERE id=?').run(lab, nm, pin, ad, la, ln, pid);
          return send(res, 200, { ok: true, places: clientPlaces(party.code) }), true;
        }
        if (!p[2]) {   // PLACES-BOOK-CODE: كود المكان لو اتبعت لازم يكون مسجّل — مفيش كود مخترع بيتخزن
          if (b && b.place_code != null && String(b.place_code).trim()) b.place_code = placeCodeOf(b.place_code, 'المكان', bad);
          const pl = saveClientPlace(party.code, b || {}); if (!pl) throw bad('يجب أن يكون للمكان اسم'); return send(res, 200, { ok: true, place: pl, places: clientPlaces(party.code) }), true; }
      }
      if (p[1] === 'requests' && p[2] === 'draft' && !p[3] && REQ_ACCT(x)) {   // 2026-12-06 (تليجرام 67459358): مسودة برقم من أول الفلو   // WP-01: الوكيل بيطلب كعميل
        if (OT.permsForAccount(u, x).request !== true) throw forbid('حسابك لا يملك صلاحية طلب نقل. تواصل مع الشخص المفوَّض في مؤسستك.');
        { const _lg = firstRequestLegalGate(u); if (_lg) return send(res, 403, _lg), true; }   // OLD-CLIENT-TERMS-FIRST-LOGIN: الشروط قبل أي طلب (حتى المسودة)
        const c = x.c;   // مصدر واحد لحالة الحساب (الاتنين كانوا بياخدوه: TRIP-01 و ORDER-DRAFT-LOCKOUT)
        // TRIP-01 (٣١ ديسمبر ٢٠٢٦ — عيب WIZARD-EACH-ADVANCE-CREATES-DRAFT): كل «التالي» في المعالج كان
        // بيعمل مسودة جديدة، فبقى للحساب الواحد ٤ مسودات لنفس الطلب. المسودة بقت واحدة مفتوحة لكل حساب:
        // لو موجودة بنرجّعها بكودها، والطلب بيتكمّل عليها عند الإرسال (draftRow تحت).
        let _openCode = null;
        {   // المسودة المفتوحة بتتقرا من كاش الـcompute (نفس مصدر waiting تحت) — مش من استعلام جديد.
          // DRAFT-REUSE-EXPLICIT (١ يناير ٢٠٢٧): البحث على offers بقى بـD.noTest صريح — القراءة من الكاش كانت بتسقط
          // المسودة المفتوحة في البيئات اللي فيها فلتر، فالمعالج بيعمل مسودة جديدة مع كل «التالي» (WIZARD-EACH-ADVANCE-CREATES-DRAFT).
          const _rows = (() => { try { const a = D.db.prepare('SELECT * FROM offers WHERE 1=1' + D.noTest('offers') + ' ORDER BY id').all(); if (a && a.length) return a; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2665' }); } return (c && c.R && Array.isArray(c.R.offers)) ? c.R.offers : []; })();
          const _open = _rows.filter((r) => r.client === party.code && r.status === STG.OFFER_DRAFT)[0];   // TEST-FLAG-DROP: في بيئة الاختبار كل الصفوف is_test=1 — الفلتر كان بيمنع إعادة الاستعمال هناك بس
          if (_open && _open.code) _openCode = _open.code; }   // DRAFT-STEP-SAVE-LOST (٣١ ديسمبر ٢٠٢٦): كان return هنا قبل بلوك الحفظ — فكل حقول الخطوة (السداد وغيره) كانت بتضيع على أي حساب عنده مسودة مفتوحة. بقى بيكمّل على نفس المسودة.
        // ORDER-DRAFT-LOCKOUT (٣٠ ديسمبر): الرسالة لازم تدّي العميل طريق — أكواد مسوداته نفسه عشان
        // الشاشة تعرضها بلينك مباشر بدل ما يقف عند سدّ من غير مخرج.
        const _drafts = (() => { try { return D.db.prepare('SELECT code FROM offers WHERE 1=1' + D.noTest('offers') + ' AND client=? AND status=?').all(String(party.code), String(STG.OFFER_DRAFT)).map(r => String(r.code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2703' }); return (c.R.offers || []).filter(r => String(r.client || '') === String(party.code) && String(r.status || '') === String(STG.OFFER_DRAFT)).map(r => String(r.code)); } })();   // ORDER-DRAFT-LOCKOUT: استعلام صريح بـnoTest بدل الكاش
        if (_drafts.length >= 5) return send(res, 400, { error: 'عندك مسودات كتير مفتوحة. كمّل واحدة منها الأول.', error_en: 'You have too many open drafts. Finish one first.', code: 'TOO_MANY_DRAFTS', drafts: _drafts }), true;
        // WIZ-DRAFT-EMPTY (٢٩ ديسمبر ٢٠٢٦): المسودة كانت بتتعمل بصف فاضي (from_place/to_place فاضيين ومفيش نوع نقل)،
        //   فأي مسودة بتتفتح من «تعديل بيانات الطلب» تلاقي نوع النقل فاضي والفحص يطلبه ومفيش كنترول. بقى بنحفظ
        //   بيانات الخطوة اللي العميل واقف عليها (نوع النقل · الميعاد · الأطراف · الوزن · طريقة الحساب · السداد).
        const _drIn = (() => { const o = {}; const K2 = ['truck_type', 'deliver_by', 'from_place', 'to_place', 'tons', 'calc', 'pickup_mode', 'pickup_at', 'pay_terms', 'pay_method', 'cargo', 'special_terms'];
          for (const k of K2) { const v = (b && (k === 'pay_terms' ? (b._raw_pay_terms != null && String(b._raw_pay_terms) !== '' ? b._raw_pay_terms : b.pay_terms) : b[k])); if (v == null) continue; const t = String(v).trim(); if (t) o[k] = t; } return o; })();
        const dr = ctx.prepare('offers', Object.assign({ client: party.code, status: 'مسودة', from_place: '', to_place: '', source: 'تطبيق' }, _drIn), { role: u.role, username: u.username, name: u.name }, null, { source: 'تطبيق', selfParty: isAgent ? party.code : null, allowFields: ['client', 'status', 'from_place', 'to_place', 'source'] });
        let dcode = _openCode;
        if (dcode) {   // DRAFT-STEP-SAVE-LOST: مسودة موجودة ⇒ نحدّث نفس الحقول اللي كانت بتتحفظ عند الإنشاء
          try { const _u = Object.assign({}, dr.out); delete _u.client; delete _u.code; delete _u.status;
            const _c = Object.keys(_u).filter((k) => _u[k] !== undefined && _u[k] !== null);
            if (_c.length) { D.db.prepare('UPDATE offers SET ' + _c.map((c) => c + '=?').join(', ') + ' WHERE code=?').run(..._c.map((c) => _u[c]), dcode); D.bump(); } } catch (e) { try { require('./procsafe').note('draft_step_update', e); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2682' });} }
        } else { dcode = D.tx(() => D.insert('offers', dr.out, u.username)); }
        // الحقول اللي prepare مابيسمحش بيها على المسودة (نوع الشجرة · السداد · الميعاد) بتتحفظ هنا بعد تحقق صريح.
        try {
          const sets = [], vals = [];
          const put = (col, v) => { sets.push(col + '=?'); vals.push(v); };
          if (_drIn.truck_type) { require('./clienttrucktypes').assertClientTruckType(_drIn.truck_type, bad); put('truck_type', _drIn.truck_type); }
          if (_drIn.deliver_by) { const _db2 = String(_drIn.deliver_by).trim(); if (/^\d{4}-\d{2}-\d{2}$/.test(_db2)) put('deliver_by', _db2); }
          if (_drIn.pay_terms) { const _pt2 = String(_drIn.pay_terms).trim(); put('pay_terms_requested', (PAY_TERMS_CODE[_pt2] || _pt2)); }
          if (_drIn.pay_method) put('pay_method', String(_drIn.pay_method).trim().slice(0, 60));
          if (_drIn.pickup_mode) put('pickup_mode', String(_drIn.pickup_mode).trim().slice(0, 20));
          if (_drIn.pickup_at) put('pickup_at', String(_drIn.pickup_at).trim().slice(0, 40));
          if (_drIn.calc) put('calc', String(_drIn.calc).trim().slice(0, 40));
          if (_drIn.tons && Number(_drIn.tons) > 0) put('tons', Number(_drIn.tons));
          if (_drIn.cargo) put('cargo', String(_drIn.cargo).trim().slice(0, 200));   // DEF-089 (٣١ ديسمبر ٢٠٢٦): cargo كان بيتوه — prepare بيرمي أي حقل مش في allowFields، والحفظ الصريح ده كان ناسيه
          if (_drIn.special_terms) put('special_terms', String(_drIn.special_terms).trim().slice(0, 500));   // DEF-089: نفس السبب — الشروط الخاصة كانت بتضيع من المسودة
          if (sets.length) { vals.push(dcode); D.db.prepare('UPDATE offers SET ' + sets.join(', ') + ' WHERE code=?').run(...vals); D.bump(); }
        } catch (e) { if (e && e.status === 400) throw e; }
        OT.stampRequester(dcode, x, party.code, u);   // UJ-ORDER-20: مصدر الطلب على العرض
        return send(res, 200, { code: dcode, status: 'مسودة', reused: !!_openCode }), true;
      }
      // 1718 FM-12: حفظ خطوة من خطوات الطلب (١ شحنة · ٢ تواصل · ٣ إقرار تأمين) + التسليم النهائي
      if (p[1] === 'request' && p[2] === 'steps' && p[3] && method === 'POST' && REQ_ACCT(x)) {
        const RS = require('./reqsteps');
        if (p[3] === 'submit') { const out = RS.submit(party.code); return send(res, out.ok ? 200 : 400, out), true; }
        const out = RS.save(party.code, p[3], b || {});
        return send(res, out.ok ? 200 : 400, out), true;
      }
      if (p[1] === 'requests' && !p[2] && REQ_ACCT(x)) {       // طلب نقل جديد من العميل   // WP-01: أو من الوكيل بشروط الوكيل
        const IDM = require('./idem'); const _ik = IDM.keyOf(req); const _pr = _ik ? IDM.prior(u.id, 'portal/requests', _ik) : null;
        if (_pr) return send(res, 200, IDM.replay(_pr)), true;   // 2026-12-15: نفس Idempotency-Key = الطلب نفسه، وليس طلبًا جديدًا (عيب «فشل الاتصال» والطلب وصل)
        if (OT.permsForAccount(u, x).request !== true) throw forbid('حسابك لا يملك صلاحية طلب نقل. تواصل مع الشخص المفوَّض في مؤسستك.');
        { const _lg2 = firstRequestLegalGate(u); if (_lg2) return send(res, 403, _lg2), true; }   // OLD-CLIENT-TERMS-FIRST-LOGIN: الشروط قبل أي طلب
        // UJ-PAY-01-3 (2026-12-22): عميل متأخر ما يفتحش طلب من بوابته — نفس حارس server.js بالظبط.
        //   block = 400 بالسبب · warn = صف تدقيق والطلب يعدّي · off = مفيش فحص. الافتراضي warn زي ما هو.
        try { require('./collect').guardOrThrow(party.code, u, b || {}); }
        catch (e) { if (e && e.status === 400) throw bad(e.message); throw e; }
        if (!String(b.from_place || '').trim() || !String(b.to_place || '').trim()) throw bad('اكتب مكان التحميل ومكان التسليم');
        // PLACES-BOOK-CODE (٢ يناير ٢٠٢٧): العميل لما يختار من الدفتر/البحث بنستقبل **كود المكان** كمان، والكود
        //   لازم يكون مكان مسجّل وفعّال — كود مش مسجّل = رفض بالاسم بدل ما يتخزن كود غلط على الطلب.
        b.from_place_id = placeCodeOf(b.from_place_id, 'مكان التحميل', bad);
        b.to_place_id = placeCodeOf(b.to_place_id, 'مكان التسليم', bad);
        if (!(Number(b.tons) > 0)) throw bad('اكتب حمولة الطلب بالطن — الوزن هو الأساس الذي يُحدد عليه السعر.');
        if (!String(b.truck_type || '').trim()) throw bad('اختار نوع النقل — إجباري في الطلب.');
        // CLIENT-TRUCK-TYPES-SERVER-GUARD (قرار محمد 217223490): الستة الممنوعة تترفض على الإنشاء برسالة 400 واضحة
        require('./clienttrucktypes').assertClientTruckType(b.truck_type, bad);
        // 2026-12-15 (تغيير عقد): trip_type نوع النقلة، وtruck_type نوع العربية — بيقبلوا الاتنين مع بعض
        { const _tv = String(b.trip_type || '').trim().slice(0, 40); const _ls = (D.getSettings().lists || {}).trip_types || [];
          b.trip_type = _tv ? (_ls.includes(_tv) ? _tv : (_ls.find((x) => String(x).includes(_tv) || _tv.includes(String(x))) || _tv)) : null; }
        {   // 2026-12-06 (تليجرام 67220358 — بند 8): النقل الدولي بيطلب الدولة والمنفذ الجمركي
          const isIntl = /دولي|دولى|international/i.test(String(b.trip_type || b.truck_type || ''));
          if (isIntl) {
            if (!String(b.country || '').trim()) throw bad('النقل الدولي يتطلب كتابة الدولة.');
            if (!String(b.customs_port || '').trim()) throw bad('النقل الدولي يتطلب كتابة المنفذ الجمركي.');
          }
        }
        {   // 2026-12-06 (تليجرام 67290944 + 67266404 — مرحلة 1): العنوان المكتوب + نقطة على الخريطة للتحميل والتسليم، ووصف العربية — إجباريين
          const has = (v) => v != null && String(v).trim() !== '';
          const num = (v, lo, hi) => { if (!has(v)) return null; const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
          const fl = num(b.from_lat, -90, 90), fg = num(b.from_lng, -180, 180), tl = num(b.to_lat, -90, 90), tg = num(b.to_lng, -180, 180);
          if (fl == null || fg == null) throw bad('حدد نقطة التحميل على الخريطة — إجبارية.');
          if (tl == null || tg == null) throw bad('حدد نقطة التسليم على الخريطة — إجبارية.');
          b.from_lat = fl; b.from_lng = fg; b.to_lat = tl; b.to_lng = tg;
          try { const rk = await require('./geo').roadKm(fl, fg, tl, tg); if (rk) { b.distance_km = rk.km; b.distance_kind = rk.kind; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2741' });}   // 2026-12-07: مسافة الطريق بتتسجل على الطلب
          // وصف الشاحنة (truck_desc) اتنقل للمرحلة 2 (تليجرام 67324154 + 67327543): هنا اختياري ولو اتبعت بيتراجع طوله بس
          const td = String(b.truck_desc || '').trim();
          if (td.length > 160) throw bad('وصف الشاحنة طويل (أقصى 160 حرف).');   // 2026-12-07: بقى فيه تفاصيل نوع النقل جواه
          b.truck_desc = td || null;
          { const tq = String(b.temp_req || '').trim(); b.temp_req = tq ? tq.slice(0, 40) : null;
            const tn = Number(b.trailer_len); b.trailer_len = Number.isFinite(tn) && tn > 0 && tn < 40 ? tn : null; }
          // أنواع البضاعة (تليجرام 67340117): اختيار متعدد من جدول cargo_types في النظام، والتحقق على السيرفر
          if (!normalizeCargo(b, bad) && !String(b.cargo || '').trim()) throw bad('اختار نوع البضاعة — إجباري (واحد على الأقل).');   // 2026-12-14: «أخرى» بخانتها الحرة
          if ('parcels' in b) { b.parcels = jsonText(b.parcels, 8000); if (b.parcels && Array.isArray(parseJson(b.parcels)) && parseJson(b.parcels).length > 50) throw bad('أقصى ٥٠ طرد في الطلب.'); }
          if ('return_leg' in b) b.return_leg = jsonText(b.return_leg, 2000);
          // متطلبات أمان البضاعة (تليجرام 67385248 + 67489521): إجباري اختيار واحد على الأقل من جدول cargo_safety
          // 2026-12-06 (telegram 67526312): safety requirements are optional free text from the client
          b.cargo_safety = String(b.cargo_safety || '').trim().slice(0, 300) || null;
        }
        {   // 2026-12-06 (قرار محمد — تليجرام 67137085): ميعاد التحميل + أقصى حمولة لكل شاحنة + وحدة الحساب
          const mode = (b.pickup_mode === 'scheduled' || b.pickup_mode === require('./terms').T.PICKUP_SCHEDULED) ? 'scheduled' : 'now';
          if (mode === 'scheduled') {
            const d = String(b.pickup_date || '').trim(), t = String(b.pickup_time || '').trim();
            if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !/^\d{2}:\d{2}$/.test(t)) throw bad('اختار تاريخ ووقت التحميل — إجباريين في «ميعاد محدد».');
            b.pickup_at = d + 'T' + t + ':00'; b.pickup_mode = require('./terms').T.PICKUP_SCHEDULED;
            { const cairoToday = require('./dzday').today(); if (d < cairoToday) throw bad('ميعاد التحميل في الماضي — اختر تاريخ اليوم أو ما بعده.'); }   // 2026-12-08 (عيب D-I): ميعاد في الماضي كان بيتقبل ويتحفظ
          } else { b.pickup_mode = 'حجز الآن'; b.pickup_at = D.now(); }
          // 2026-12-14 (قرار محمد): نافذة تحميل بالساعة + مرجع العميل + آخر ميعاد تسليم + مُخطر إضافي
          { const _f = String(b.pickup_from || '').trim(), _t = String(b.pickup_to || '').trim();
            if (_f || _t) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(_f) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(_t)) throw bad('نافذة التحميل يجب أن تكون بالشكل HH:MM — من وإلى الاتنين.'); if (_t <= _f) throw bad('نافذة التحميل: «إلى» يجب أن يكون بعد «من».'); b.pickup_from = _f; b.pickup_to = _t; }
            else { b.pickup_from = null; b.pickup_to = null; } }
          { const _cr = String(b.client_ref || '').trim(); if (_cr.length > 60) throw bad('مرجع العميل أطول من ٦٠ حرف.'); b.client_ref = _cr || null; }
          { const _db = String(b.deliver_by || '').trim(); if (_db) { if (!/^\d{4}-\d{2}-\d{2}$/.test(_db)) throw bad('آخر ميعاد تسليم يجب أن يكون تاريخ YYYY-MM-DD.'); const _ct = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10); if (_db < _ct) throw bad('آخر ميعاد تسليم في الماضي.'); b.deliver_by = _db; } else b.deliver_by = null; }
          { const _nn = String(b.notify_name || '').trim().slice(0, 60), _np = String(b.notify_phone || '').replace(/[^0-9+]/g, '');
            if ((_nn && !_np) || (_np && !_nn)) throw bad('المُخطر الإضافي: الاسم والتليفون الاتنين مع بعض أو سيبهم فاضيين.');
            if (_np && !/^\+?\d{7,15}$/.test(_np)) throw bad('تليفون المُخطر غير صالح.'); b.notify_name = _nn || null; b.notify_phone = _np || null; }
          // mload-order (2026-12-10): العدد الأول (من العميل أو من حمولة نوع الشاحنة)، وبعده max_load = الحمولة الكلية ÷ العدد
          if (!(Number(b.trucks_needed) > 0) && Number(b.tons) > 0) { try { const _PR = require('./pricing'); const _cap = _PR.capacityOf(_PR.get(), String(b.truck_type || '')); if (_cap > 0) b.trucks_needed = Math.max(1, Math.ceil(Number(b.tons) / _cap)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2774' });} }   // mload-order: العدد من حمولة نوع الشاحنة الأول
          const nT = Math.max(1, Number(b.trucks_needed) || 1);
          // LOAD-MAXLOAD-BYPASS-38 (قرار محمد ١ يناير ٢٠٢٧): أقصى حمولة أقل من الحمولة المطلوبة لكل شاحنة
          //   (الحمولة الكلية ÷ عدد الشاحنات) = تعارض مستحيل — عربية مش هتشيل نصيبها من الحمولة.
          //   كان بيعدّي صامت لأن max_load الجاي من العميل بيتاخد زي ما هو («بنحترمها» تحت)، ولشاحنة
          //   واحدة كان بيتستبدل بالحمولة الكلية أصلًا فالرقم اللي العميل كتبه بيضيع. الرفض برسالة واضحة
          //   بدل ما الطلب يتسجل بحمولة مستحيلة. حارس الحمولة/نوع العربية فوق ما اتغيّرش.
          const _mlRaw = Number(b.max_load);   // أقصى حمولة زي ما جت من العميل — قبل أي اشتقاق
          if (nT > 1) {
            const ml = Number(b.max_load);
            if (ml > 0) b.max_load = ml;                                                                 // العميل بعت أقصى حمولة بنفسه — بنحترمها
            else if (Number(b.tons) > 0) b.max_load = Math.round((Number(b.tons) / nT) * 100) / 100;      // mload-order: الحمولة الكلية ÷ عدد الشاحنات
            else throw bad('اكتب أقصى حمولة لكل شاحنة (الحمولة الكلية ÷ عدد الشاحنات).');
          }
          else b.max_load = Number(b.tons) || null;
          {
            const _needPer = Number(b.tons) > 0 ? Math.round((Number(b.tons) / nT) * 100) / 100 : null;
            if (_needPer > 0 && _mlRaw > 0 && _mlRaw < _needPer) {
              throw bad('الحمولة المطلوبة أعلى من حمولة العربية — الحمولة الكلية ' + Number(b.tons) + ' طن على ' + nT + ' شاحنة = ' + _needPer + ' طن لكل شاحنة، وأقصى حمولة مسجّلة ' + _mlRaw + ' طن. زوّد عدد الشاحنات أو صحّح أقصى حمولة.');
            }
          }

          if (!String(b.calc || '').trim()) throw bad('اختار وحدة الحساب (calc). القيم المقبولة: ' + M.CALCS.join(' · '));
        }
        let draftRow = null;   // 2026-12-06 (تليجرام 67459358): لو الطلب جاي من مسودة، بنكمّلها بدل ما نعمل صف جديد
        if (String(b.code || '').trim()) {
          draftRow = D.db.prepare('SELECT * FROM offers WHERE 1=1' + D.noTest('offers') + ' AND code=? AND client=?').get(String(b.code).trim(), party.code);
          // REQ-NEW-01 (١ يناير ٢٠٢٧): كود مسودة مش موجود (مسودة اتمسحت · حساب تاني · كود قديم في الذاكرة)
          //   كان بيرمي ٤٠٠ «رقم الطلب غير معروف» وبيقفل الطلب كله بعد ما العميل كمّل ٦ خطوات.
          //   القرار بقى في draftDecision: الكود الغريب = طلب جديد، مش خطأ. حارس التكرار تحت بيمنع المطابق.
          const _dd = draftDecision(draftRow, String(b.code || '').trim());
          if (_dd.error) throw bad(_dd.error);
          if (!_dd.use) { try { D.audit(u.username, 'request_draft_missing', 'offers', String(b.code).trim(), { client: party.code, reason: _dd.reason }); } catch (e) { } delete b.code; draftRow = null; }
        }
        if (!draftRow && waiting('offers', r => r.client === party.code && r.status !== STG.OFFER_DRAFT && !K.TEST_FLAG(r)) >= 20) throw bad('لديك طلبات كثيرة ما زالت قيد المراجعة. انتظر الرد عليها أولًا.');
        {   // p54h30 (PH-19-F22): منع طلب متطابق ما زال تحت المراجعة من العميل نفسه
          const nz = (v) => String(v == null ? '' : v).trim().toLowerCase(), same = ['from_place', 'to_place', 'cargo', 'tons', 'trucks_needed'];
          const dup = D.db.prepare("SELECT * FROM offers WHERE 1=1" + D.noTest('offers') + " AND client=? AND status=?").all(party.code, STG.OFFER_NEW).find((r) => same.every((k) => nz(r[k]) === nz(b[k])));
          if (dup) throw require('./msgs').err('ORDER_ALREADY_SUBMITTED', { code: dup.code }, bad);
        }
        { const pmList = payMethodsFor(u); if (b.pay_method && !pmList.includes(String(b.pay_method)) && !payMethodOk(String(b.pay_method))) { b._pay_method_raw = String(b.pay_method); delete b.pay_method; } else if (!b.pay_method) { try { const up0 = u.prefs ? JSON.parse(u.prefs) : {}; if (up0 && pmList.includes(up0.pay_method)) b.pay_method = up0.pay_method; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2797' });} } }   // 2026-12-06: طريقة الدفع من الحساب/الطلب
        // 2026-12-06 (تليجرام 67385248): بند العطلة والتصريح ومدة الرحلة
        if (b.det_on != null) { const _d = String(b.det_on).trim(); const _no = ['', 'لا', 'لا توجد', '0', 'false', 'off'], _yes = ['نعم', '1', 'true', 'on'];
          // DETENTION-NO-STORED-EXPLICITLY (١ يناير ٢٠٢٧): «لا» كانت بتتحول لغياب الحقل ⇒ NULL، فمش بتتفرّق
          // عن «مختارش». القرار بقى بيتحفظ في det_declared (نعم/لا) وdet_on تفضل زي ما هي عشان مفيش كود فلوس يقرا الجديد.
          if (_no.includes(_d)) { delete b.det_on; b.det_declared = 'لا'; }
          else if (_yes.includes(_d)) { b.det_declared = 'نعم'; b.det_on = 'التحميل والتعتيق'; }
          else if (!['التحميل والتعتيق', 'التحميل فقط', 'التعتيق فقط'].includes(_d)) throw bad('العطلة تتحسب في: التحميل والتعتيق / التحميل فقط / التعتيق فقط.');
          else { b.det_declared = 'نعم'; b.det_on = _d; } }
        // DETENTION-NO-STORED-EXPLICITLY: الشاشة (public/app.js:15093) مابتبعتش det_on خالص لما العميل يختار
        // «لا» في التحميل والتفريغ — الحقل بيغيب، وغيابه هو نفس «مختارش». فالبوابة بتقبل القرار صريح كمان:
        // det_declared='لا' من غير det_on معناها «العميل قال مفيش عطلة» — مش «محدش سأل».
        if (b.det_declared != null) { const _dd = String(b.det_declared).trim();
          if (['لا', 'لا توجد', '0', 'false', 'off', 'no'].includes(_dd)) b.det_declared = 'لا';
          else if (['نعم', '1', 'true', 'on', 'yes'].includes(_dd)) b.det_declared = 'نعم';
          else delete b.det_declared; }
        if (b.det_bearer != null) { const _bb = ({ client: 'العميل', company: 'الشركة', 'العميل': 'العميل', 'الشركة': 'الشركة' })[String(b.det_bearer).trim()]; if (!_bb) delete b.det_bearer; else b.det_bearer = _bb; }
        for (const _k of ['det_rate', 'det_free_load', 'det_free_unload']) { if (b[_k] == null || b[_k] === '') continue; const _n = Number(b[_k]); if (!Number.isFinite(_n) || _n < 0) delete b[_k]; else b[_k] = _n; }
        if (b.permit_req === require('./terms').T.REQUESTED && !(String(b.permit_type || '').trim() && String(b.permit_no || '').trim() && String(b.permit_exp || '').trim())) throw bad('التصريح مطلوب: اكتب نوع التصريح ورقمه وتاريخ صلاحيته.');
        if (b.trip_days != null && String(b.trip_days).trim() !== '') { const td = +b.trip_days; if (!(td > 0) || td > 365) throw bad('مدة الرحلة (أيام): رقم بين 1 و365.'); b.trip_days = td; } else delete b.trip_days;
        // 2026-12-06 (تليجرام 67707384): رد العميل على السعر الاسترشادي
        if (b.pricing_state && !['accepted', 'counter', 'needs_quotes'].includes(String(b.pricing_state))) delete b.pricing_state;
        // PORTAL-PRICE-FIELDS-WRITABLE (قرار محمد 2026-12-25): السعر المقترح من العميل بيتسجل
        // طلب للمراجعة في ملاحظات الطلب — ومش بيتحفظ كسعر على النقلة (isPriced كانت بتعدّه سعرًا).
        if (b.pricing_state === 'counter') {
          const cp = +b.counter_price; if (!(cp > 0)) throw bad('السعر المقترح: اكتب رقم أكبر من صفر.');
          b.notes = [String(b.notes || '').trim(), 'سعر مقترح من العميل: ' + cp + ' ج.م — للمراجعة (مش سعر على النقلة)'].filter(Boolean).join(' · ').slice(0, 900);
          delete b.pricing_state;
        }
        delete b.counter_price;
        if (b.price_hint != null && String(b.price_hint).trim() !== '' && +b.price_hint > 0) b.price_hint = +b.price_hint; else delete b.price_hint;
        // UI-124 (قرار main ٢٥ ديسمبر): مفيش pricing_state=accepted من غير سعر — التطبيق كان بيبعتها لما جلب السعر يفشل،
        // والسيرفر كان بيخزنها كأنها موافقة على سعر محدش شافه. السيرفر بيرفض بخطأ واضح (النص في التطبيق بيتسجل في «مستني بيلد»).
        { const _ps = require('./pricingstate').check({ pricing_state: b.pricing_state, price_hint: b.price_hint, counter_price: b.counter_price });
          if (!_ps.ok) throw bad(_ps.error);
          if (!_ps.state) delete b.pricing_state; else b.pricing_state = _ps.state; }
        if (b.pricing_state === 'counter') { const cp = +b.counter_price; if (!(cp > 0)) throw bad('السعر المقترح: اكتب رقم أكبر من صفر.'); b.counter_price = cp; } else delete b.counter_price;
        {   // request_ins_required: التأمين إجباري قبل التسعير (قرار محمد 9:40). مؤمن = القيمة المعلنة إجبارية
          const it = String(b.ins_type || ''); if (it !== 'insured' && it !== 'uninsured') throw bad('حدد التأمين (ins_type): insured (مؤمن) أو uninsured (غير مؤمن).');
          b.ins_type = it; const cvv = Number(String(b.cargo_value == null ? '' : b.cargo_value).replace(/[,\s]/g, ''));
          // APP-CARGO-VALUE-FIELD: القيمة المعلنة للبضاعة حقل إجباري مستقل — مش جوه شرط التأمين،
          // ومابتتمسحش من الطلب غير المؤمن (كانت `else delete b.cargo_value`).
          if (!(cvv > 0)) throw bad('اكتب القيمة المعلنة للبضاعة — إجبارية على كل طلب.');
          b.cargo_value = Math.round(cvv * 100) / 100;
        }
        // بند 413 (2026-12-17 — قرار محمد): شروط الآجل والتقسيط مش من جسم طلب العميل — القيمة من سجل العميل على السيرفر بس
        delete b.credit_kind; delete b.installment_count; delete b.credit_days;
        // 2026-12-17 (قرار محمد): العميل يطلب عدد أقساط — بيتسجل كطلب مش كقيمة نافذة، وميتفعّلش أي حاجة مالية بسببه
        // ٣١ ديسمبر ٢٠٢٦ (قرار محمد «ايوا مايظهرش ميزه ليه»): العميل مابيطلبش تقسيط.
        //   حقل الطلب اتشال من البوابة — التقسيط بيتفتح من الشركة وشروطه في إعدادات الطلب.
        {   // ميعاد الدفع إجباري قبل التسعير (محمد 10:00)
          // 2026-12-14 (قرار محمد): ميعاد السداد بيقبل العربي أو الكود، ووسيلة السداد من القايمة، وعدد الأقساط للآجل
          const PT_MAP = { 'فوري': 'immediate', 'بعد التفريغ': 'on_delivery', 'آجل بعدد أيام': 'credit', immediate: 'immediate', advance: 'advance', on_delivery: 'on_delivery', credit: 'credit' };   // فوري = دفع كامل فوري، ومقدم (advance) ما زال مقبولًا للحالات القديمة
          // ٢٥ ديسمبر ٢٠٢٦ ١٠:٥٤م (قرار محمد): ميعاد السداد مايتاخدش من العميل — الافتراضي من إعدادات الشركة، والطلب بيتسجل عادي.
          { const _st = (() => { try { return D.getSettings() || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2839' }); return {}; } })();
            const _rejC = [];
            // pay_terms مش بيتشال من b هنا: بيتحول لكود ويستخدمه قرار الطبقة (عميل ⇒ فرض · وكيل/موظف ⇒ زي ما هو).
            // ومش في قايمة السماح فمش بيتسرب للصف من هنا.
            for (const _k of ['advance_pct', 'unit_price', 'custody_amount', 'settle_amount'])
              if (b[_k] != null && String(b[_k]) !== '') { _rejC.push(_k); delete b[_k]; }
            if (b._raw_pay_terms != null && String(b._raw_pay_terms) !== '') _rejC.push('pay_terms');   // من الـbody الخام (الفلتر شاله من b)
            if (_rejC.length) { try { D.audit(u.username, 'client_payfields_rejected', 'offers', '', { fields: _rejC, where: 'portal.request_create', client: party.code }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2846' });} }
            // ٢٥ ديسمبر ٢٠٢٦ ١٠:٥٦م (قرار محمد عبر main): العميل مايكتبش pay_terms — النظام بيحسبها.
            // فرد ⇒ عربون ١٠٪ (advance) · مؤسسة ⇒ شروط المشروع/الإعدادات، والافتراضي فوري.
            const _def = _st.defaults || {};
            const _isIndiv = require('./gates').isIndividualParty(party);
            const _defPT = PT_MAP[String(_def.pay_terms || '')] || (String(b.project || '').trim() ? 'advance' : (_isIndiv ? 'advance' : 'advance'));   // ٢٥ ديسمبر ١٠:٥٨م: الافتراضي كاش بدفعات ١٠/٥٠/٤٠ = عربون ١٠٪
            if (b.pay_terms != null && String(b.pay_terms) !== '') { try { D.audit(u.username, 'client_payfields_rejected', 'offers', '', { fields: ['pay_terms'], where: 'portal.request_create', got: String(b.pay_terms).slice(0, 40) }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2852' });} }
            // ٢٥ ديسمبر ١١:١٢م: ممنوع نكتب على b.pay_terms هنا — ده كان بيمسح قيمة الطالب قبل قرار الطبقة في سطر ~٢١٧٣.
            b._defPT = _defPT; delete b.advance_pct_x;
            if (_defPT === 'advance') { const _ap = Math.trunc(Number(_def.advance_pct) || 10); b.advance_pct = (_ap >= 1 && _ap <= 99) ? _ap : 10; } }
          const pt = b.pay_terms;
          if (pt === 'credit' && isAgent) throw bad('الوكيل بيسدد فوري أو بعد التفريغ — الآجل للعملاء المعتمدين فقط.');   // WP-01: شروط الوكيل مفيش فيها آجل (قبل أي تحقق تاني عشان الرسالة تبان)
          { const _LS = D.getSettings().lists || {};
            const _pms = Array.isArray(_LS.pay_methods) && _LS.pay_methods.length ? _LS.pay_methods : ['كاش', 'تحويل بنكي', 'إنستاباي', 'محفظة إيزي كاش', 'شيك'];
            const _pmv = String(b.pay_method || b._pay_method_raw || '').trim(); delete b._pay_method_raw;
            if (_pmv) { if (!_pms.includes(_pmv) && !payMethodOk(_pmv)) throw bad('وسيلة السداد غير معروفة — اختار من: ' + _pms.join(' · ')); b.pay_method = _pmv; }
            if (pt === 'credit') {
              // ٣١ ديسمبر ٢٠٢٦: القايمة دي كانت بتتحسب ومابتتقراش — عدد الأقساط تحدده الشركة على الطلب،
              //   والكتالوج (installment_plans في الداتابيز) مجرد خطط متاحة للإدارة. اتشالت.
              b.installment_count = 0;   // بند 413: عدد الأقساط تحدده الشركة، مش العميل
            } else { b.installment_count = 0; } }
          // ٢٥ ديسمبر ٢٠٢٦ (PORTAL-PRICE-FIELDS-WRITABLE — قرار main ١٠:٤٠م): نسبة المقدم مايتاخدش من مدخل العميل.
          // العميل يختار «مقدم» كتوقيت، لكن النسبة بتتحدد من الشركة. الرفض بيتسجل.
          if (b.advance_pct != null && String(b.advance_pct) !== '') { try { D.audit(u.username, 'client_payfields_rejected', 'offers', null, { fields: ['advance_pct'], where: 'portal.offer_create' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2868' });} }
          delete b.advance_pct;
          if (pt === 'credit') {   // بند 413 (2026-12-18): الآجل بقى متاح للعميل المسجل — شرط parties.trusted اتشال بقرار المالك
            const cd = Math.trunc(Number(party.credit_days) || 0); if (!(cd >= 1 && cd <= 365)) throw bad('أيام الآجل غير محددة على حسابك — كلّم الشركة لتحددها أولًا.'); b.credit_days = cd; b.credit_kind = 'آجل';
            const _ack = creditAckValid(party); if (!_ack.ok) throw bad('البيع الآجل يحتاج إقرار موقّع على الحد الحالي — ' + _ack.why); }
        }
        if (b.note != null && !String(b.notes || '').trim()) b.notes = String(b.note).trim().slice(0, 500);
        { const raw = b.weigh_tol; const wt = (raw == null || String(raw).trim() === '') ? 0.003 : Number(raw); if (!(wt > 0) || wt > 0.1) throw bad('نسبة السماح يجب أن تكون أكبر من صفر وأقل من 10٪ — مثال: 0.003 = ٠٫٣٪'); b.weigh_tol = wt; }   // 2026-12-10: الافتراضي 0.003 لقيمة العرض (لا افتراضي وقت التشغيل — النقلة تقرأ المثبت أو صفر) بدل الإجبارية — والفورم لا يرسل الحقل // قرار محمد ٩ ديسمبر ٢٠٢٦
        // 2026-12-15 (قرار محمد): نقاط الرحلة المتعددة وحقول الحاوية — تتحقق قبل أي كتابة
        ensureTripCols(); normalizeStops(b, bad); normalizeContainer(b, bad);
        // UJ-HAZ-01 (2026-12-22): تصريح المواد الخطرة لازم يتسجل على الطلب — التطبيق بيبعته والسيرفر كان بيرفضه كحقل غريب.
        { try { const _hc = new Set(D.db.prepare('PRAGMA table_info(offers)').all().map((c) => c.name)); if (!_hc.has('hazardous')) D.db.exec('ALTER TABLE offers ADD COLUMN hazardous TEXT'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:hazardous.col' }); } catch (_) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2879' });} }
          // HAZARDOUS-CLIENT-ONLY: التطبيق بيرفض المواد الخطرة، والسيرفر كان بيقبلها من الـAPI.
          if (b.hazardous !== undefined) { require('./hazmat').assertAllowed(b.hazardous, bad); b.hazardous = (b.hazardous === true || b.hazardous === 'true' || b.hazardous === 1 || b.hazardous === '1') ? 'نعم' : 'لا';
            try { D.audit(u.username, require('./statuskeys').isYes(b.hazardous) ? 'request_hazardous_declared' : 'request_hazardous_no', 'offers', null, { ip: clientIp(req, 60), cargo: b.cargo || null, cargo_codes: b.cargo_codes || null }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2882' });} } }
        // UJ-HAZ-02 (قرار محمد 2026-12-22): تفويض الحمولة (permit_cargo_auth) بيتحط من موظف بعد ما يشوف
        // التصريح الكتابي — مش من العميل. فمش مقبول في جسم طلب البوابة (لا إنشاء ولا تعديل).
        const { out, after } = ctx.prepare('offers', Object.assign(pick([...PORTAL_FIELDS_CREATE]), { client: party.code, status: 'جديد', project: (() => { const pj = String(b.project || '').trim(); if (!pj) return null; return D.db.prepare("SELECT code FROM projects WHERE code=? AND UPPER(COALESCE(client,''))=UPPER(?)").get(pj, party.code) ? pj : null; })(), open_contract: (() => { const oc = String(b.open_contract || '').trim().toUpperCase(); if (!oc) return null; let ok = null; try { ok = D.db.prepare("SELECT code FROM open_contracts WHERE UPPER(code)=? AND UPPER(client)=? AND status='active'").get(oc, party.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2885' }); ok = null; } if (!ok) throw bad('العقد المفتوح «' + oc + '» مش موجود أو مش ساري على حسابك'); return oc; })() }), { role: u.role, username: u.username, name: u.name }, null, { source: 'تطبيق', selfParty: isAgent ? party.code : null, allowFields: [...PORTAL_FIELDS_CREATE, 'client', 'status', 'project', 'open_contract'] });
        // ٢٥ ديسمبر ٢٠٢٦ ١٠:٥٧م: pay_terms مش من العميل ومش من قايمة السماح — النظام بيحسبها ويحطها على الصف.
        { const _st0 = (() => { try { return D.getSettings() || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2887' }); return {}; } })();
          const _d0 = _st0.defaults || {};
          const _ind = require('./gates').isIndividualParty(party);
          const _PTM = { 'فوري': 'immediate', 'بعد التفريغ': 'on_delivery', 'آجل بعدد أيام': 'credit', immediate: 'immediate', advance: 'advance', on_delivery: 'on_delivery', credit: 'credit' };
          // ٢٥ ديسمبر ١٠:٥٨م (قرار محمد): إعدادات الشركة ← شروط المشروع ← الافتراضي كاش بدفعات ١٠/٥٠/٤٠ (عربون ١٠٪)
          const _sp = _PTM[String(_d0.pay_terms || '')] || (String((_d0.project_terms && _d0.project_terms.pay_terms) || '') ? _PTM[String(_d0.project_terms.pay_terms)] : null) || 'advance';
          // ٢٥ ديسمبر ١١:٠٩م (قرار main): الفرض على طبقة العميل بس. الوكيل/الموظف بيبعت توقيته — بيتحول لكود وينزل زي ما هو.
          const _isClientRole = String(u.role || '') === 'client' && !isAgent;   // الوكيل بيبعت توقيته — الفرض على العميل بس
          const _clientPT = null;   // العميل مايحددش pay_terms — القيمة من الإعدادات/المشروع/الافتراضي بس
          const _fallback = b._defPT || _sp;
          // قرار عملي: توقيت السداد اللي العميل/الوكيل بعته بيتحول لكود وينزل زي ما هو؛ والافتراضي (إعدادات ← مشروع ← عربون ١٠٪) بيتطبق لما مايبعتش حاجة.
          out.pay_terms = _clientPT || _fallback;
          // أ٤ (مراجعة كلود ٢٥ ديسمبر): العميل بعت pay_terms والنظام فرض قيمته — الرفض يتسجل، مش يتشال في صمت.
          { const _rawPT = (b._raw_pay_terms != null && String(b._raw_pay_terms) !== '') ? b._raw_pay_terms : ((b.pay_terms != null && String(b.pay_terms) !== '') ? b.pay_terms : null);
            if (_rawPT != null) { try { D.audit(u.username, 'client_payfields_rejected', 'offers', '', { fields: ['pay_terms'], where: 'portal.request_create', got: String(_rawPT).slice(0, 40), applied: out.pay_terms || null }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2901' });} } }
          if (_sp === 'advance') { const _ap0 = Math.trunc(Number(_d0.advance_pct) || 10); out.advance_pct = (_ap0 >= 1 && _ap0 <= 99) ? _ap0 : 10; }
          // ٢٥ ديسمبر ١١:٠١م (قرار main): النظام بيملا وسيلة السداد وأيام الأجل كمان — مش العميل.
          // كاش ١٠/٥٠/٤٠ ⇒ pay_method=cash · credit_days=0. شروط المشروع آجل ⇒ pay_method=credit · credit_days من الشروط.
          const _proj = String(b.project || '').trim();
          const _projCredit = Math.trunc(Number((_d0.project_terms && _d0.project_terms.credit_days) || 0));
          if (_sp === 'credit' || (_proj && _projCredit > 0)) { out.pay_method = 'credit'; out.credit_days = _projCredit > 0 ? _projCredit : (Math.trunc(Number(_d0.credit_days) || 0)); }
          else { out.pay_method = 'cash'; out.credit_days = 0; } }
        // WIZ-PAY-REQUESTED: اختيار العميل لجدول السداد يتسجل كطلب على الصف (pay_terms نفسه بيفضل للائتمان).
        try { const _rawPT2 = (b._raw_pay_terms != null && String(b._raw_pay_terms) !== '') ? String(b._raw_pay_terms).trim() : ((b.pay_terms != null && String(b.pay_terms) !== '') ? String(b.pay_terms).trim() : '');
          if (_rawPT2) D.db.prepare('UPDATE offers SET pay_terms_requested=? WHERE code=?').run(PAY_TERMS_CODE[_rawPT2] || _rawPT2, out.code); } catch (e) { try { require('./procsafe').note('pay_terms_requested_write', e); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2911' });} }
        { try { const _wc = new Set(D.db.prepare('PRAGMA table_info(offers)').all().map((c) => c.name)); if (!_wc.has('weigh_tol_at_create')) D.db.exec('ALTER TABLE offers ADD COLUMN weigh_tol_at_create TEXT'); } catch (e) { require('./procsafe').note('portal_ddl_swallow_guard', e); }
          try { D.db.prepare('UPDATE offers SET weigh_tol_at_create=? WHERE code=?').run(D.now(), out.code); } catch (e) { require('./procsafe').note('portal_ddl_swallow_guard', e); } }
        // UJ-HAZ-01: prepare بياخد أعمدة offers المعروفة وقت التحميل، فالعمود الجديد بيتكتب مباشرة بعد الإنشاء
        // 2026-12-15 (قرار محمد): أي طلب جاي من طرف موسوم اختبار، الشارة تتحط في نص الطلب نفسه
        if (party && isTestFlag(party.is_test) && String(out.notes || '').indexOf(require('./terms').T.TEST_MARK) === -1) {
          out.notes = ('[اختبار ' + K.todayISO() + '] ' + String(out.notes || '')).trim().slice(0, 500);
        }
        {   // 2026-12-15: حد الحمولة لنوع العربية — تحذير/تأكيد/رفض قبل أي كتابة
          const _pt = Number(out.max_load) > 0 ? Number(out.max_load) : (Number(out.tons) > 0 ? Number(out.tons) / Math.max(1, Number(out.trucks_needed) || 1) : 0);
          const _lg = loadGuard(out.truck_type, _pt, b, u, bad);
          if (_lg) { out.load_gross_ton = _lg.gross; out.load_tare_ton = _lg.tare; out.load_limit_ton = _lg.allowed; out.load_over_pct = _lg.over; out.load_confirm_by = _lg.by; out.load_confirm_at = _lg.at; }
        }
        {   // 2026-12-07 (قرار محمد): العدد إجباري حسب وحدة الحساب، والوزن إجباري بس لو الوحدة طن. الناقص ميمنعش الطلب — حالة «ناقص بيانات» + مهمة لمسؤول التشغيل
          const unit = String(out.calc || '').trim(); const isTon = /طن/.test(unit);
          const wt = Number(out.weight_kg), tn = Number(out.tons);
          const miss = missingFor(out);
          if (isTon && !(wt > 0) && tn > 0) out.weight_kg = Math.round(tn * 1000);
          if (!isTon && !(wt > 0)) delete out.weight_kg;
          if (miss.length) { out.status = 'ناقص بيانات'; out.missing_data = miss.join('، ').slice(0, 200); }
        }
        { const S2v = D.getSettings(); const ansv = String(b.unload_papers || '').trim();   // 2026-12-08 (عيب D-G): التحقق قبل الكتابة — كان بيرمي 400 بعد ما الصف اتحفظ، فبتتخلق طلبات وهمية من محاولات مرفوضة
          if (S2v.unload_papers_required !== false && !ansv) throw bad('حدد طريقة تسليم البوليصة (ورقية من العميل / واتساب / توقيع إلكتروني).'); }
        {   // 2026-12-14: تحقق مرفقات الطلب قبل أي كتابة — كان بيتحقق بعد الحفظ فبيسيب طلب وهمي لو المرفق مرفوض
          if (b.photos !== undefined && b.photos !== null) {
            if (!Array.isArray(b.photos)) throw bad('مرفقات الطلب لازم تكون ليستة');
            if (b.photos.length > 6) throw bad('أقصى ٦ مرفقات للطلب');
            let tot = 0;
            for (const it of b.photos) {
              const raw = String((it && it.data) || '').replace(/^data:[^,]*,/, ''); const approx = Math.floor(raw.length * 3 / 4);
              if (!(approx > 0)) throw bad('هناك مرفق فارغ. أزله وأرسل مرة أخرى.');
              if (approx > 2 * 1024 * 1024) throw bad('المرفق «' + String((it && it.name) || '') + '» أكبر من ٢ ميجا.');
              if (tot + approx > 6 * 1024 * 1024) throw bad('مجموع المرفقات أكبر من ٦ ميجا — صغّر الصور وأرسل مرة أخرى.');
              tot += approx;
            }
          }
        }
        // PRICE-ACCEPTED-NOT-STORED (١ يناير ٢٠٢٧): price_accepted/terms_ack مدخلات بوابة، مش أعمدة على offers — لو دخلوا الصف الكتابة بترمي DINSERT-UNKNOWN-COLUMN
        try { delete out.price_accepted; delete out.terms_ack; } catch (e) {}
        require('./createguard').guard((out && out.client) || party.code, u, b || {}, { value: Number(out.price) || Number(out.client_price) || 0, where: 'portal.request_submit', payTerms: out.pay_terms || null });   // ٢٦ ديسمبر (بند ١): شرط الدفع المحسوب على السيرفر مش كلام العميل   // CREATE-GUARD-PATHS: مسار الحفظ والمسار التعديل — الاتنين فوق البوابة
        const code = draftRow ? D.tx(() => { D.update('offers', draftRow.code, Object.assign({}, out, { status: out.status || 'جديد' }), u.username); D.audit(u.username, 'request_submitted', 'offers', draftRow.code, { from_draft: true }); return draftRow.code; }) : D.tx(() => D.insert('offers', out, u.username)); const NT = require('./notify');
        OT.stampRequester(code, x, party.code, u);   // UJ-ORDER-20: مصدر الطلب (عميل/وكيل/مالك) على العرض نفسه
        // ٢٥ ديسمبر ٢٠٢٦: prep.after كان بيتنادى في server.js:3909 وبيتنسى هنا — تحويل نوع البضاعة كان بيحصل والتحويل مش بيتسجل.
        if (after) after(code);
        const _agentTerms = isAgent ? agentTermsOf(party.code) : null;   // WP-01: شروط الوكيل بتتحفظ على الطلب نفسه
        // UJ-HAZ-01: hazardous مش حقل في meta فـprepare بيرميه — بيتكتب هنا بعد ما الكود يتولّد
        // DETENTION-NO-STORED-EXPLICITLY (١ يناير ٢٠٢٧): نفس السبب — det_declared مش حقل في meta،
        // فـprepare بيرميه. القرار بيتكتب مباشرة على الصف بعد الإنشاء (زي hazardous)، وقيمته جاية من
        // المطبّع فوق (portal.js:2963). det_on نفسها مالمسناها — كود الفلوس بيقراها زي الأول.
        if (b.det_declared) { try { D.db.prepare('UPDATE offers SET det_declared=? WHERE code=?').run(b.det_declared, code); out.det_declared = b.det_declared; } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:3130' }); } }
        // PLACES-BOOK-CODE (٢ يناير ٢٠٢٧): from_place_id/to_place_id أعمدة على offers ومش في meta — prepare بيرميها،
        //   فبتتكتب على الصف بعد الإنشاء زي hazardous. القيمة كود متحقق منه فوق (placeCodeOf) — مفيش كود مخترع.
        if (b.from_place_id || b.to_place_id) { try { D.db.prepare('UPDATE offers SET from_place_id=COALESCE(?, from_place_id), to_place_id=COALESCE(?, to_place_id) WHERE code=?').run(b.from_place_id || null, b.to_place_id || null, code); out.from_place_id = b.from_place_id || null; out.to_place_id = b.to_place_id || null; } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:places-book-code' }); } }
        if (b.hazardous) { try { D.db.prepare('UPDATE offers SET hazardous=? WHERE code=?').run(b.hazardous, code); out.hazardous = b.hazardous; } catch (e) { console.error('HAZWRITE', e && e.message); try { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:hazardous.write' }); } catch (_) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2958' });} } }
        // 1718 FM-12: إقرار التأمين (إفصاح إجباري) بيتسجل على الطلب نفسه — مفيش سعر تأمين في الرد
        if (b.ins_declaration) { const _ir = require('./reqsteps').persistOnOffer(code, b.ins_declaration); if (!_ir.ok) throw bad(_ir.message); out.ins_declaration = { by: _ir.by, policy_no: _ir.policy_no || null, ack: !!_ir.ack }; }
        if (_agentTerms) { try { D.db.prepare('UPDATE offers SET agent_code=?, agent_pct=?, source=? WHERE code=?').run(_agentTerms.agent, _agentTerms.trip_pct, 'تطبيق (وكيل)', code); } catch (e) { console.error('portal migrate:', (e && e.message) || e); } try { D.audit(u.username, 'agent_request', 'offers', code, { agent: _agentTerms.agent, trip_pct: _agentTerms.trip_pct }); } catch (e) { console.error('portal migrate:', (e && e.message) || e); } }
        {   // 2026-12-14 (قرار محمد): مرفقات الطلب (صور بضاعة/بوليصة) — كانت متعامل كصور شكوى بس
          if (Array.isArray(b.photos) && b.photos.length) {
            const EXP = require('./extras'); const phFiles = [];
            for (const it of b.photos) phFiles.push(EXP.storeUpload((it && it.name) || 'photo.jpg', String((it && it.data) || '').replace(/^data:[^,]*,/, ''), bad, ['.jpg', '.jpeg', '.png', '.webp', '.pdf']));
            for (const f of phFiles) D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('offers', code, 'مرفقات الطلب', f.name, f.mime, f.size, f.stored, 'من تطبيق العميل', D.now(), u.username);
            D.audit(u.username, 'request_attachments', 'offers', code, { count: phFiles.length });
          }
        }
        {   // 2026-12-07 (قرار محمد): أوراق التفريغ
          const S2 = D.getSettings();
          const ans = String(b.unload_papers || '').trim();
          if (S2.unload_papers_required !== false && !ans) throw bad('حدد طريقة تسليم البوليصة (ورقية من العميل / واتساب / توقيع إلكتروني).');
          if (PD.needsPaper(ans)) {
            const addr = [out.to_place, out.to_desc].filter(Boolean).join(' — ').slice(0, 300);
            const cost = Number(String(S2.unload_papers_courier_cost || 0).toString().replace(/[^0-9.]/g, '')) || 0;
            D.tx(() => {
              D.update('offers', code, { unload_papers: PD.VALUES[0], unload_papers_addr: addr, unload_papers_cost: cost }, u.username);   // unload-canonical: القيمة المعتمدة ليست 'نعم'
              D.db.prepare("CREATE TABLE IF NOT EXISTS request_expenses(id INTEGER PRIMARY KEY AUTOINCREMENT, offer_code TEXT, kind TEXT, bearer TEXT, amount REAL, created_at TEXT)").run();
              D.db.prepare("INSERT INTO request_expenses(offer_code,kind,bearer,amount,created_at) VALUES(?,?,?,?,?)").run(code, 'إرسال أوراق التفريغ', 'manager', cost, new Date().toISOString());
            });
            const roles = String(S2.unload_papers_notify_roles || 'operations').split(',').map(x => x.trim()).filter(Boolean);
            try {
              const ids = roles.length ? NT.staff(roles) : [];   // أدوار حقيقية + مديري الأقسام (كان ops_mgr ومش دور موجود)
              _notifyTyped(ids, { title: 'طلب يحتاج أوراق تفريغ', body: 'الطلب' + (require('./notifytext').offerLabel(code).has_route ? ' ' + require('./notifytext').offerLabel(code).ar : '') + ' محتاج أوراق من التفريغ. العنوان: ' + (addr || '—') + '. تكلفة الإرسال على مدير الشاحنة.', url: '/staff/#/offers/' + code, tag: 'unloadpapers-' + code }, 'offers');
            } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:2986' });}
          } else if (ans) { D.tx(() => D.update('offers', code, { unload_papers: ans, unload_papers_addr: null, unload_papers_cost: null }, u.username)); }   // واتساب + توقيع إلكتروني: لا ورق ولا تكلفة
        }
        {   // 2026-12-07 (محمد — 74593402): مصروفات الطلب في جدول مستقل (نوع + مبلغ لكل سطر)
          try {
            const exs = Array.isArray(b.expenses) ? b.expenses : [];
            D.db.prepare("CREATE TABLE IF NOT EXISTS request_expenses(id INTEGER PRIMARY KEY AUTOINCREMENT, offer_code TEXT, kind TEXT, bearer TEXT, amount REAL, created_at TEXT)").run();
            if (exs.length) D.db.prepare("DELETE FROM request_expenses WHERE offer_code=?").run(code);
            const ins = D.db.prepare("INSERT INTO request_expenses(offer_code,kind,bearer,amount,created_at) VALUES(?,?,?,?,?)");
            exs.forEach((x) => { const k = String((x && x.kind) || '').slice(0, 60), a = Math.round((+((x && x.amount) || 0)) * 100) / 100; const br = String((x && x.bearer) || 'customer') === 'company' ? 'company' : 'customer'; if (a > 0 || br === 'company') ins.run(code, k, br, a, D.now()); });
          } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:1559' }); }
        }
        {   // 2026-12-07 (قرار محمد): المكان يُحفظ في «أماكني» أول ما يستخدمه العميل، ونوع البضاعة الحر يُحفظ له
          try {
            saveClientPlace(party.code, { name: b.from_place, addr: b.from_desc, lat: b.from_lat, lng: b.from_lng, label: 'تحميل', place_code: b.from_place_id });   // PLACES-BOOK-CODE
            saveClientPlace(party.code, { name: b.to_place, addr: b.to_desc, lat: b.to_lat, lng: b.to_lng, label: 'تنزيل', place_code: b.to_place_id });
            if (!String(b.cargo_codes || '').trim() && String(b.cargo || '').trim()) D.db.prepare('INSERT OR IGNORE INTO client_cargo_types (party_code,name,created_at) VALUES (?,?,?)').run(party.code, String(b.cargo).trim().slice(0, 60), D.now());
          } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:1568' }); }
        }
        _notifyTyped(NT.staff(M.MANAGERS), { title: 'طلب نقل جديد من عميل', body: `${party.name}: ${out.from_place} ← ${out.to_place}. محتاج مراجعتك وموافقتك.`, url: '/staff/#/approvals', tag: code }, 'approvals');
        if (_ik) { try { IDM.save(u.id, 'portal/requests', _ik, { code }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3006' }); } }
        if (out.load_limit_ton != null) { try { require('./actionlog').log({ action: 'create', entity: 'offers', entity_id: code, after: { truck_type: out.truck_type || null, cargo_ton: Number(out.max_load) > 0 ? Number(out.max_load) : (Number(out.tons) > 0 ? Math.round(Number(out.tons) / Math.max(1, Number(out.trucks_needed) || 1) * 100) / 100 : null), load_gross_ton: out.load_gross_ton, load_tare_ton: out.load_tare_ton, load_allowed_ton: out.load_limit_ton, load_over_pct: out.load_over_pct, load_confirm_by: out.load_confirm_by || null }, username: u.username, role: u.role, detail: out.load_over_pct > 0 ? ('حمولة أعلى من المسموح بـ' + out.load_over_pct + '% — اتأكدت من ' + (out.load_confirm_by || '') + ' — إجمالي ' + out.load_gross_ton + ' − فارغ ' + out.load_tare_ton + ' = ' + out.load_limit_ton + ' طن') : 'داخل حد الحمولة' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3007' }); } }
        const _terms = _agentTerms || { kind: 'client', role: 'client', pay_terms: out.pay_terms || null, credit_days: out.credit_days || null, trusted: !!party.trusted };   // WP-01: الراوت بيرجّع شروط صاحب الطلب (وكيل أو عميل)
        // ٢٥ ديسمبر ١١:٠٤م (قرار محمد): الرد بيرجّع الشروط اللي اتحفظت فعلًا + رسالة إن الشروط بتتحدد من ديزل — مش اللي العميل بعته.
        return send(res, 200, { code, terms: _terms,
          pay_terms: out.pay_terms || null,
          advance_pct: out.advance_pct == null ? null : out.advance_pct,
          pay_method: out.pay_method || null,
          credit_days: out.credit_days == null ? null : out.credit_days,
          terms_notice: 'شروط السداد بتتحدد من ديزل' }), true;
      }
      // ---- تعديل الطلب قبل الموافقة (2026-12-09): العميل كان مالوش غير الإلغاء وإعادة الطلب ----
      if (method === 'PUT' && p[1] === 'requests' && p[2] && !p[3] && REQ_ACCT(x)) {
        // بند فلوس ٩: العميل مابيكتبش السعر الاسترشادي — بيتشال من جسم الطلب مهما اتبعت
        { for (const _k of ['indicative_price', 'indicative_note', 'indicative_by', 'indicative_at']) { if (b && typeof b === 'object' && _k in b) delete b[_k]; } }
        if (OT.permsForAccount(u, x).request !== true) throw forbid('حسابك لا يملك صلاحية على الطلبات. تواصل مع الشخص المفوَّض في مؤسستك.');
        const cur = D.getRow('offers', String(p[2])); if (!cur || String(cur.client || '').toUpperCase() !== String(party.code).toUpperCase()) throw nf('الطلب غير موجود');
        // 2026-12-15: طلب بدون حالة مسجلة = قابل للتعديل — ورسالة «خرج من مرحلة التعديل ()» غير مفهومة
        const curSt = String(cur.status || '').trim() || 'جديد';
        // بند ٤١٤ (قرار محمد ٢١ ديسمبر): بعد التسعير، المواعيد والملاحظات وبيانات المستلم تتعدل مباشرة،
        // وأي حاجة تلمس المسار/الوزن/البضاعة/السعر بتبقى «طلب تعديل» مكتوب للتشغيل (reqchange.js).
        const SAFE_AFTER_PRICE = ['pickup_at', 'pickup_mode', 'notes', 'receiver_name', 'receiver_phone', 'receiver_note'];
        const _safeOnly = Object.keys(b).filter((k) => b[k] != null && b[k] !== '').every((k) => SAFE_AFTER_PRICE.includes(k));
        // GATES-194/183/184/185/197: بوابة تعديل واحدة — gates.clientCanEditOrder.
        // ١٩٤ و١٨٣ على الأشدّ (أمر main ٢٨ ديسمبر): أي رحلة مفتاحها مش cancelled تقفل التعديل، والمسلّمة كمان.
        // ١٩٧: أول ما الرحلة تبدأ، التعديل يتقفل على الكل — حتى الحقول الآمنة.
        const _GT = c.R.operations.filter(o => o.offer === cur.code);
        const _ED = require('./gates').clientCanEditOrder({ code: cur.code, status: curSt, approval: cur.approval, priced: isPriced(cur) }, _GT);
        if (_ED.code === 'TRIP_STARTED' || _ED.code === 'ORDER_LOCKED_BY_TRIP') throw bad(_ED.message_ar);
        if (!_safeOnly && !_ED.ok) throw bad(_ED.message_ar);
        // ٢٥ ديسمبر ٢٠٢٦ ١٠:٥٤م (قرار محمد): حقول الفلوس مش من مدخل العميل — ترفض وتتسجل، والقيمة من إعدادات الشركة/شروط المشروع.
        { const _rej = [];
          for (const _k of ['pay_terms', 'advance_pct', 'unit_price', 'custody_amount', 'settle_amount'])
            if (b[_k] != null && String(b[_k]) !== '') _rej.push(_k);
          if (_rej.length) { try { D.audit(u.username, 'client_payfields_rejected', 'offers', String(cur.code || ''), { fields: _rej, where: 'portal.request_update' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3040' });} }
          for (const _k of _rej) delete b[_k]; }
        const patch = pick([...PORTAL_FIELDS_EDIT]);
        // DETENTION-NO-STORED-EXPLICITLY (أمر main ١ يناير ٢٠٢٧): «العميل قال مفيش عطلة والنظام بيحسب غرامة» =
        // تحصيل غلط، مش قرار مالي. نفس مطبّع الإنشاء بالحرف: «لا» ⇒ القرار يتسجل وdet_on تتفضّى (صفر غرامة)،
        // «نعم» ⇒ القرار يتسجل والعطلة تتحسب زي الأول.
        if (patch.det_on != null) { const _d2 = String(patch.det_on).trim(); const _no2 = ['', 'لا', 'لا توجد', '0', 'false', 'off', 'no'], _yes2 = ['نعم', '1', 'true', 'on', 'yes'];
          if (_no2.includes(_d2)) { delete patch.det_on; patch.det_declared = 'لا'; }
          else if (_yes2.includes(_d2)) { patch.det_declared = 'نعم'; patch.det_on = 'التحميل والتعتيق'; }
          else if (!['التحميل والتعتيق', 'التحميل فقط', 'التعتيق فقط'].includes(_d2)) throw bad('العطلة تتحسب في: التحميل والتعتيق / التحميل فقط / التعتيق فقط.');
          else { patch.det_declared = 'نعم'; patch.det_on = _d2; } }
        if (patch.det_declared != null) { const _dd2 = String(patch.det_declared).trim();
          if (['لا', 'لا توجد', '0', 'false', 'off', 'no'].includes(_dd2)) patch.det_declared = 'لا';
          else if (['نعم', '1', 'true', 'on', 'yes'].includes(_dd2)) patch.det_declared = 'نعم';
          else delete patch.det_declared; }
        if (b.note != null && !String(b.notes || '').trim()) patch.notes = String(b.note).trim().slice(0, 500);
        if ('cargo_codes' in patch || 'cargo_type' in patch || 'cargo_type_other' in patch) normalizeCargo(patch, bad);
        if ('parcels' in patch) patch.parcels = jsonText(patch.parcels, 8000);
        if ('return_leg' in patch) patch.return_leg = jsonText(patch.return_leg, 2000);   // نوع البضاعة + «أخرى»
        if (!Object.keys(patch).length) throw bad('لا يوجد أي تعديل في الطلب');
        // UJ-CLIENT-06 (2026-12-22): آخر ميعاد تسليم — نفس تحقق مسار الإنشاء بالظبط (الشاشتين بيجمعوه)
        if (patch.deliver_by != null) { const _db = String(patch.deliver_by).trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(_db)) throw bad('آخر ميعاد تسليم يجب أن يكون تاريخ YYYY-MM-DD.'); const _ct = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 10); if (_db < _ct) throw bad('آخر ميعاد تسليم في الماضي.'); patch.deliver_by = _db; }
        if (!patch.price_reason && (patch.tons != null || patch.unit_price != null)) patch.price_reason = 'تعديل العميل للطلب قبل الموافقة';   // سجل التفاوض: سبب التعديل من العميل نفسه
        if (patch.from_place != null && patch.to_place != null && String(patch.from_place).trim() === String(patch.to_place).trim()) throw bad('نقطة التحميل ونقطة التسليم يجب أن يكونوا مختلفين.');
        if (patch.tons != null && !(Number(patch.tons) > 0)) throw bad('الوزن لازم يكون أكبر من صفر.');
        if (patch.ins_type != null && !['insured', 'uninsured'].includes(String(patch.ins_type))) delete patch.ins_type;
        if (patch.truck_type != null) require('./clienttrucktypes').assertClientTruckType(patch.truck_type, bad);   // CLIENT-TRUCK-TYPES-SERVER-GUARD — التعديل برضه
        if (patch.pay_terms != null) { const _m = { 'فوري': 'immediate', 'بعد التفريغ': 'on_delivery', 'آجل بعدد أيام': 'credit', immediate: 'immediate', advance: 'advance', on_delivery: 'on_delivery', credit: 'credit' }; const _p = _m[String(patch.pay_terms).trim()]; if (_p) patch.pay_terms = _p; else delete patch.pay_terms; }
        if (patch.pay_method != null) { const _LS = D.getSettings().lists || {}; const _pms = Array.isArray(_LS.pay_methods) && _LS.pay_methods.length ? _LS.pay_methods : ['كاش', 'تحويل بنكي', 'إنستاباي', 'محفظة إيزي كاش', 'شيك']; if (!_pms.includes(String(patch.pay_method).trim()) && !payMethodOk(String(patch.pay_method).trim())) throw bad('وسيلة السداد غير معروفة — اختار من: ' + _pms.join(' · ')); patch.pay_method = String(patch.pay_method).trim(); }
        delete patch.credit_kind; delete patch.credit_days; delete patch.installment_count;   // بند 413: شروط الآجل من سجل العميل بس
        const actor = { role: u.role, username: u.username, name: u.name };   // PORTAL-FAKE-SALES-ROLE: رول المستخدم الحقيقي
        const { out } = ctx.prepare('offers', patch, actor, cur, { source: 'تطبيق', allowFields: Object.keys(patch) });
        // DETENTION-NO-STORED-EXPLICITLY: prepare بيرمي det_declared (مش حقل في meta). و«لا» بتفضّي det_on كمان
        // عشان مفيش غرامة عطلة تتحسب على جواب العميل.
        if (patch.det_declared === 'لا') { try { D.db.prepare('UPDATE offers SET det_declared=?, det_on=NULL WHERE code=?').run('لا', cur.code); out.det_declared = 'لا'; out.det_on = null; } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:3238' }); } }
        else if (patch.det_declared === 'نعم') { try { D.db.prepare('UPDATE offers SET det_declared=? WHERE code=?').run('نعم', cur.code); out.det_declared = 'نعم'; } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:3239' }); } }
        {   // 2026-12-15: نفس حد الحمولة على التعديل
          const _tt = patch.truck_type != null ? patch.truck_type : cur.truck_type;
          const _tons = patch.tons != null ? patch.tons : cur.tons;
          const _trk = patch.trucks_needed != null ? patch.trucks_needed : cur.trucks_needed;
          const _ml = patch.max_load != null ? patch.max_load : cur.max_load;
          const _pt2 = Number(_ml) > 0 ? Number(_ml) : (Number(_tons) > 0 ? Number(_tons) / Math.max(1, Number(_trk) || 1) : 0);
          const _lg2 = loadGuard(_tt, _pt2, b, u, bad);
          if (_lg2) { out.load_gross_ton = _lg2.gross; out.load_tare_ton = _lg2.tare; out.load_limit_ton = _lg2.allowed; out.load_over_pct = _lg2.over; out.load_confirm_by = _lg2.by; out.load_confirm_at = _lg2.at; }
        }
        const keys = Object.keys(out).filter(k => String(out[k] == null ? '' : out[k]) !== String(cur[k] == null ? '' : cur[k]));
        if (!keys.length) throw bad('لا يوجد أي تعديل في الطلب');
        D.tx(() => { D.update('offers', cur.code, out, u.username); D.audit(u.username, 'client_request_edit', 'offers', cur.code, { fields: keys.slice(0, 30) }); });
        {   // PLACES-BOOK-CODE: العميل عدّل اسم المكان ⇒ الكود القديم بيتشال — مفيش كود مربوط باسم تاني
          const _clr = []; if (patch.from_place != null) _clr.push('from_place_id=NULL'); if (patch.to_place != null) _clr.push('to_place_id=NULL');
          if (_clr.length) { try { D.db.prepare('UPDATE offers SET ' + _clr.join(', ') + ' WHERE code=?').run(cur.code); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:places-code-clear' }); } } }
        {   // UJ-PRICE-03 (١ يناير ٢٠٢٧): التصحيح بيرفع «ناقص بيانات» — قبل كده الطلب كان بيفضل معلَّم ناقص للأبد
          if (String(cur.status || '').trim() === 'ناقص بيانات' && !missingFor(Object.assign({}, cur, out)).length) {
            D.tx(() => { D.db.prepare("UPDATE offers SET missing_data=NULL, status='جديد' WHERE code=?").run(cur.code); D.audit(u.username, 'request_data_completed', 'offers', cur.code, { was: 'ناقص بيانات' }); });
          }
        }
        try { const NT3 = require('./notify'); _notifyTyped(NT3.staff(M.MANAGERS), { title: 'العميل عدّل طلبه', body: `${party.name}: ${out.from_place || cur.from_place} ← ${out.to_place || cur.to_place} — تعديل: ${keys.slice(0, 6).join('، ')}. راجعه من جديد.`, url: '/staff/#/offers', tag: 'edit-' + cur.code }, 'offers'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3072' });}
        D.bump(); return send(res, 200, { ok: true, code: cur.code, changed: keys }), true;
      }
      // بند 408 (الموانع — شرط ثابت): العميل يأكّد بيانات الطلب نفسه (مش السعر) قبل ما الستاف يبدأ يسعّر.
      // متاح طول ما الطلب لسه قبل التسعير (زي شرط تعديل الطلب PUT فوق)، وبيتسجل في data_confirmed_at/by.
      if (method === 'POST' && p[1] === 'requests' && p[2] && p[3] === 'confirm-data' && !p[4] && REQ_ACCT(x)) {
        if (OT.permsForAccount(u, x).request !== true) throw forbid('حسابك لا يملك صلاحية على الطلبات. تواصل مع الشخص المفوَّض في مؤسستك.');
        const cur = D.getRow('offers', String(p[2])); if (!cur || String(cur.client || '').toUpperCase() !== String(party.code).toUpperCase()) throw nf('الطلب غير موجود');
        if (!['جديد', 'ناقص بيانات', 'قيد التسعير'].includes(String(cur.status || '').trim()) || isPriced(cur)) throw bad('هذا الطلب سُعِّر بالفعل أو خرج من مرحلة تأكيد البيانات.');
        D.tx(() => { D.update('offers', cur.code, { data_confirmed_at: D.now(), data_confirmed_by: (u.name || u.username) + ' (' + party.name + ')' }, u.username); D.audit(u.username, 'client_data_confirm', 'offers', cur.code, {}); });
        try { const NT5 = require('./notify'); _notifyTyped(NT5.staff(M.MANAGERS.concat(['sales'])), { title: 'العميل أكّد بيانات طلبه', body: `${party.name} راجع وأكّد بيانات الطلب ${cur.code} — جاهز للتسعير.`, url: '/staff/#/offers/' + cur.code, tag: 'dataconfirm-' + cur.code }, 'offers'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3082' });}
        D.bump(); return send(res, 200, { ok: true, code: cur.code, data_confirmed: true }), true;
      }
      // بند 168 (متطلب مستشار ٤ — الموانع): العميل يأكّد كتابةً السعر النهائي بالظبط، ويتسجل وقت التأكيد
      // وهوية من أكّد، منفصل عن pricing_state (كان بلا وقت/هوية) ومنفصل عن offers-accept.js (قبول داخلي
      // للتشغيل، كان ممكن يقفل الطلب «تم الاتفاق» من غير ما العميل يتسأل خالص). مفيش تأكيد يتسجّل إلا
      // على السعر الموجود فعليًا وقت الطلب (b.price لازم يطابق cur.price بالظبط).
      if (method === 'POST' && p[1] === 'requests' && p[2] && p[3] === 'confirm-price' && !p[4] && REQ_ACCT(x)) {
        if (OT.permsForAccount(u, x).request !== true) throw forbid('حسابك لا يملك صلاحية على الطلبات. تواصل مع الشخص المفوَّض في مؤسستك.');
        const cur = D.getRow('offers', String(p[2])); if (!cur || String(cur.client || '').toUpperCase() !== String(party.code).toUpperCase()) throw nf('الطلب غير موجود');
        if (!['مرسل للعميل', 'تفاوض'].includes(String(cur.status || '').trim())) throw bad('هذا الطلب لا يوجد له سعر مرسل تؤكده بعد، أو تجاوز مرحلة التسعير.');
        const sentPrice = Number(cur.price); if (!(sentPrice > 0)) throw bad('لا يوجد سعر مرسل على هذا الطلب بعد.');
        const given = Number(b.price); if (!Number.isFinite(given) || Math.round(given * 100) !== Math.round(sentPrice * 100)) throw bad('السعر الذي أرسلته غير مطابق للسعر المرسل من ديزل (' + sentPrice + '). حدّث الصفحة وأكّد السعر الظاهر فعليًا.');
        D.tx(() => { D.update('offers', cur.code, { price_confirmed_at: D.now(), price_confirmed_by: (u.name || u.username) + ' (' + party.name + ')', pricing_state: 'accepted' }, u.username); D.audit(u.username, 'client_price_confirm', 'offers', cur.code, { price: sentPrice }); });
        try { const NT4 = require('./notify'); _notifyTyped(NT4.staff(M.MANAGERS.concat(['operations'])), { title: 'العميل أكّد السعر', body: `${party.name} أكّد السعر النهائي (${sentPrice}) على الطلب ${cur.code} كتابةً.`, url: '/staff/#/offers/' + cur.code, tag: 'priceconfirm-' + cur.code }, 'offers'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3096' });}
        D.bump(); return send(res, 200, { ok: true, code: cur.code, price_confirmed: true }), true;
      }
      if (p[1] === 'requests' && p[2] && p[3] === 'offers' && p[4] && REQ_ACCT(x)) return send(res, 200, (b && b.counter != null ? require('./quotes').clientCounter(ctx, x, p[2], p[4], b) : require('./quotes').clientDecide(ctx, x, p[2], p[4], b)), true);   // العميل: قبول/رفض عرض، أو اقتراح سعر (تفاوض)   // العميل يقبل أو يرفض عرض مورد على طلبه
      // 475: العميل بيأكد كود الموافقة اللي اتبعتله بالإيميل لحظة «تم الاتفاق». تسجيل في سجل التأكيدات بس (audit) —
      // من غير ما يقفل أو يمنع أي حاجة تانية (منع بدء الرحلة نفسه بند 168 منفصل، لما يجي دوره).
      if (p[1] === 'requests' && p[2] && p[3] === 'agreement-code' && !p[4] && kind === 'client') {   // كود الاتفاق للعميل بس — زي ما كان (اختبار 475 بيثبت الحصر ده)
        const f = c.R.offers.find(r => r.code === p[2] && r.client === party.code); if (!f) throw nf('الطلب غير موجود');
        const AC = require('./agreementcode');
        const code = String((b && b.code) || '').trim();
        if (!code) throw bad('اكتب كود الموافقة');
        const ok = AC.verify(f.code, code, f.price == null ? null : +f.price, u.username, clientIp(req, 60));
        if (!ok) return send(res, 409, { error: 'الكود غلط أو منتهي.', ok: false }), true;
        return send(res, 200, { ok: true }), true;
      }
      // UJ-CLOSE-09 (٢٨ ديسمبر): العميل يقفل نقلته من البوابة — بنفس دالة الإقفال الموجودة (pflow.close)،
      //   مفيش منطق إقفال جديد. الضوابط: نقلته هو بس (mineOps)، إثبات التسليم شرط، وأول طرف يقفل بيثبت.
      if (p[1] === 'shipments' && p[2] && p[3] === 'close' && kind === 'client' && method === 'POST') {
        const o = mineOps(c, party.code, kind).find(r => r.code === p[2]); if (!o) throw nf('الرحلة غير موجودة');
        const PF = require('./pflow');
        const r = PF.close(o, 'client', u.username, b && b.pod_doc_id, b && b.note);
        if (r && r.locked) throw Object.assign(new Error('النقلة مقفولة من ' + r.closed_by + ' في ' + r.closed_at), { status: 409 });
        if (r && r.need_pod) throw bad('ارفع إثبات التسليم الأول');
        return send(res, 200, r), true;
      }
      // 2026-12-13: دورة النقلة من ناحية الشريك — قبول/رفض، إثبات تسليم، إقفال
      if (p[1] === 'shipments' && p[2] && ['accept', 'pod', 'close'].includes(String(p[3])) && method === 'POST') {
        if (kind !== 'supplier' && kind !== 'owner') throw forbid('دورة هذه النقلة للشريك أو المالك فقط');
        const o = mineOps(c, party.code, kind).find(r => r.code === p[2]); if (!o) throw nf('الرحلة غير موجودة');
        const PF = require('./pflow');
        if (p[3] === 'accept') {
          const _auth = OA.approveAuthority(u, party.code, o.truck);   // UJ-SEC-PARTYROLES: بدء الرحلة بنفس بوابة الاعتماد — مالك العربية أو مسؤول التشغيل اللي عيّنه
          if (!_auth.ok) throw forbid(_auth.why);
          return send(res, 200, PF.accept(o, kind, u.username, b && b.ok === true, b && b.reason)), true;
        }
        if (p[3] === 'pod') {
          if (!b || !b.name || !b.data) throw bad('ارفع صورة أو PDF لإثبات التسليم');
          const EX2 = require('./extras');
          const r = PF.pod(o, kind, u.username, b, (n, d) => EX2.storeUpload(n, d, bad, ['.jpg', '.jpeg', '.png', '.pdf']));
          if (r.locked) throw Object.assign(new Error('النقلة مقفولة — الإثبات مرفوع من ' + (r.proof_by || r.closed_by) + ' في ' + (r.proof_at || r.closed_at)), { status: 409 });
          return send(res, 200, r), true;
        }
        const r2 = PF.close(o, kind, u.username, b && b.pod_doc_id, b && b.note);
        if (r2.locked) throw Object.assign(new Error('النقلة مقفولة من ' + r2.closed_by + ' في ' + r2.closed_at), { status: 409 });
        if (r2.need_pod) throw bad('ارفع إثبات التسليم الأول');
        return send(res, 200, r2), true;
      }
      // UI-013 (٢٨ ديسمبر): تطبيق العميل بينادي POST portal/shipments/:code/share و share-stop ومفيش كان
      //   لهم handler — زرار «مشاركة التتبع» ماكانش بيعمل حاجة. بقى بيفتح/يقفل جلسة مشاركة حية على النقلة
      //   بتاعته، بنفس share_sessions اللي share.js بيستخدمها (تنفيذ واحد مش نسخة تانية).
      if (p[1] === 'shipments' && p[2] && (p[3] === 'share' || p[3] === 'share-stop') && method === 'POST') {
        const o = mineOps(c, party.code, kind).find(r => r.code === p[2]); if (!o) throw nf('الرحلة غير موجودة');
        const SH = require('./share');
        const _sip = (ctx && ctx.ip) || '-';
        const out = p[3] === 'share'
          ? SH.startSession(u, Object.assign({}, b || {}, { op: o.code }), _sip, bad, forbid, nf)
          : SH.stopSession(u, Object.assign({}, b || {}, { reason: (b && b.reason) || 'إيقاف من التطبيق' }), _sip, bad, forbid, nf);
        return send(res, 200, out), true;
      }
      // TRACK-LINK-NO-REVOKE (٢٨ ديسمبر): العميل بيوقف مشاركة تتبع رحلته — رقم التتبع العام بيتقفل فعلاً
      //   واللينك اللي اتبعت لأي حد بيرد ٤٠٤ من بعدها. قبل كده مفيش مسار إيقاف خالص.
      //   POST /api/portal/shipments/<code>/track/stop
      // CLIENT-RECEIVED (٢٨ ديسمبر ٢٠٢٦ — قرار محمد عبر main): العميل يأكد الاستلام من التطبيق.
      // **إقرار منفصل عن POD**: بيسجل مين أكّد وامتى وملاحظة، ويبعت إشعار للتشغيل.
      // مفيش تغيير حالة، ومفيش أي أثر مالي — النقلة بتتقفل من التشغيل والفلوس على الـPOD.
      // CLIENT-CHEQUE-PAYMENTS (بند فلوس ٤ — «سداد بالشيكات للشركات والأفراد»): العميل بيسجل شيك
      // برقمه وبنكه وتاريخ استحقاقه. الإيصال بيتعمل pending على مسار إيصالات الدفع الموجود،
      // ومفيش أي أثر مالي لحد ما المحاسب يعتمده (الاعتماد هو اللي بيكتب قيد التحصيل).
      if (p[1] === 'cheques' && !p[2] && method === 'POST') {
        const xq = context(u); if (!xq) throw noParty();
        const PRq = require('./paymentreceipts');
        const bb = b || {};
        let opc = String(bb.operation || '').trim();
        if (opc && !mineOps(c, party.code, kind).some(r => r.code === opc)) opc = '';
        let v;
        try {
          v = PRq.create({
            client_id: xq.p.code, amount: bb.amount, method: 'cheque', reference: bb.cheque_no,
            cheque_no: bb.cheque_no, bank: bb.bank, cheque_date: bb.cheque_date,
            received_at: bb.received_at, note: bb.note, operation: opc || undefined, status: 'pending',
          }, u);
        } catch (e) { throw bad(e && e.message ? e.message : 'تعذر تسجيل الشيك'); }
        try { const NT6 = require('./notify'); _notifyTyped(NT6.staff(M.MANAGERS.concat(['accountant'])), { title: 'شيك جديد من ' + (party.name || xq.p.code), body: `إيصال ${v.receipt_no} — ${v.amount} — بنك ${v.bank || ''} — استحقاق ${v.cheque_date || ''}`, url: '/staff/#/paymentreceipts', tag: 'cheque-' + v.receipt_no }, 'money'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3178' });}
        return send(res, 200, v), true;
      }
      if (p[1] === 'shipments' && p[2] && p[3] === 'received' && kind === 'client' && method === 'POST') {
        const o = mineOps(c, party.code, kind).find(r => r.code === p[2]); if (!o) throw nf('الرحلة غير موجودة');
        const at = D.now(); const by = String(u.name || u.username || '').trim().slice(0, 60) || 'العميل';
        const note = String((b && b.note) || '').trim().slice(0, 300) || null;
        D.db.prepare('UPDATE operations SET client_received_at=COALESCE(client_received_at,?), client_received_by=COALESCE(client_received_by,?), client_received_note=COALESCE(?,client_received_note) WHERE code=?').run(at, by, note, o.code);
        try { D.audit(u.username, 'client_received', 'operations', o.code, { note: note || null, at }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3186' });}
        try { const NT5 = require('./notify'); _notifyTyped(NT5.staff(M.MANAGERS.concat(['operations'])), { title: 'العميل أكّد استلام النقلة ' + o.code, body: `${party.name}: ${o.from_place || ''} ← ${o.to_place || ''}${note ? ' — ' + note : ''}`, url: '/staff/#/operations/' + o.code, tag: 'recv-' + o.code }, 'trip'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3187' });}
        const row = D.db.prepare('SELECT client_received_at, client_received_by, client_received_note FROM operations WHERE code=?').get(o.code);
        return send(res, 200, { ok: true, code: o.code, client_received_at: row.client_received_at, client_received_by: row.client_received_by, client_received_note: row.client_received_note }), true;
      }
      if (p[1] === 'shipments' && p[2] && p[3] === 'track' && p[4] === 'stop' && method === 'POST') {
        const o = mineOps(c, party.code, kind).find(r => r.code === p[2]); if (!o) throw nf('الرحلة غير موجودة');
        const PT = require('./pubtrack'); const no = PT.trackNoOf(o.code);
        if (!no) throw bad('مفيش لينك تتبع متولّد على الرحلة دي');
        const rv = PT.revoke(no, u.username || u.name || 'portal');
        if (!rv.ok) throw bad(rv.error || 'تعذّر إيقاف اللينك');
        try { require('./notify'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3197' }); }
        return send(res, 200, { ok: true, track_no: no, stopped: true }), true;
      }
      // العطلة بالساعات استرشادية: العميل يوافق على مبلغها أو يرفضه بسبب قبل ما تدخل حسابه وحساب المورد
      //   POST /api/portal/shipments/<code>/detention   { ok: true }  أو  { ok: false, note }
      if (p[1] === 'shipments' && p[2] && p[3] === 'detention' && kind === 'client') {
        if (!x.perms.accounts && !x.perms.owner) throw forbid('حسابك لا يملك صلاحية على الحسابات. تواصل مع الشخص المفوَّض في مؤسستك.');
        const o = mineOps(c, party.code, kind).find(r => r.code === p[2]); if (!o) throw nf('الرحلة غير موجودة'); if (!o._det_client_wait) throw bad('لا توجد عطلة تنتظر موافقتك على هذه الرحلة');
        const ok = b.ok === true; const note = String(b.note || '').trim().slice(0, 300); if (!ok && !note) throw bad('اكتب سبب الرفض');
        D.tx(() => { D.update('operations', o.code, { det_client: ok ? M.DETC_OK : M.DETC_NO, det_client_by: u.name || u.username, det_client_at: D.now(), det_client_note: ok ? null : note }, u.username); D.audit(u.username, ok ? 'detention_client_ok' : 'detention_client_reject', 'operations', o.code, { amount: o.det_hours_c_amt, currency: o.det_hours_c_cur, note: note || undefined }); });
        const NT = require('./notify'); _notifyTyped(NT.staff(['operations', 'admin', 'executive']), { title: ok ? 'العميل وافق على العطلة' : 'العميل رفض العطلة', body: `${party.name} ${ok ? 'وافق على' : 'رفض'} عطلة الرحلة ${o.code}${ok ? '' : ': ' + note}.`, url: '/staff/#/operations/' + o.code, tag: 'det-' + o.code + '-trip' }, 'trip');
        if (ok) _notifyTyped(NT.party(o.supplier), { title: 'عطلة على رحلتك', body: `اتعتمدت عطلة الرحلة ${o.code} ودخلت حسابك.`, url: '/supplier/#/shipment/' + o.code, tag: 'det-' + o.code + '-trip' }, 'trip');
        return send(res, 200, { ok: true }), true;
      }
      if (p[1] === 'shipments' && p[2] && p[3] === 'truck' && kind === 'client') {   // العميل يوافق على السيارة والسائق المرشحين لرحلته أو يرفضهم بسبب
        if (!x.perms.approve_truck) throw forbid('حسابك لا يملك صلاحية الموافقة على السيارات. تواصل مع الشخص المفوَّض في مؤسستك.');
        const o = mineOps(c, party.code, kind).find(r => r.code === p[2]); if (!o) throw nf('الرحلة غير موجودة'); // MOVE-GATE-CLIENT-WINDOW-CLOSES (٣٠/١٢/٢٠٢٦): النافذة كانت بتتقفل بمجرد إن client_ok فاضي (أو المالك/السواق وافقوا قبل العميل)،
        //   والعميل كان بياخد ٤٠٠ «مش محتاجة موافقتك» والبوابة مستنية موافقته. النافذة مفتوحة لحد ما مرحلة التحرك تعدي.
        if (require('./statuskeys').isApproved(o.client_ok) || String(o.client_ok || '') === 'مرفوض') throw bad('موافقتك على السيارة مسجلة بالفعل');
        if (o.status !== STG.OP_IN_PROGRESS || (() => { try { return require('./stages').has(o.code, SG.NUM.MOVE_LOAD); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3216' }); return false; } })()) throw bad('الرحلة بدأت بالفعل'); if (o.client_ok === STG.CLIENT_APPROVED) throw bad('وافقت على هذه السيارة بالفعل');
        const ok = b.ok === true; const note = String(b.note || '').trim().slice(0, 300); if (!ok && !note) throw bad('اكتب سبب الرفض لنرشّح سيارة مناسبة');
        // أمر-١٨١: صاحب الحساب = العميل نفسه. عضو فريق عنده = موظف عند العميل مسؤول عن التشغيل،
        // فموافقته بتتسجل «بدل العميل» بالاسم والوقت. والنقلات متقصورة عليه أصلًا (mineOps على طرفه).
        const _onb = !!(x.perms && x.perms.member && ok);
        if (ok) require('./assignmentgates').pass(o, 'client', u.username);   // ASSIGNMENT-GATES: client -> owner -> settle
        D.tx(() => { D.update('operations', o.code, { client_ok: ok ? 'موافق' : 'مرفوض', client_ok_at: D.now(), client_ok_by: _onb ? ((u.name || u.username) + ' (بدل العميل)') : (u.name || u.username), client_ok_note: ok ? (_onb ? 'بدل العميل — موظف عند العميل مسؤول عن التشغيل' : null) : note }, u.username); D.audit(u.username, ok ? (_onb ? 'client_truck_ok_onbehalf' : 'client_truck_ok') : 'client_truck_reject', 'operations', o.code, { truck: o.truck, driver: o.driver, on_behalf: _onb || undefined, note: note || undefined }); });
        return send(res, 200, { ok: true }), true;
      }

      // WP-09 (UJ-LOAD-37): العميل يطلب تحويلة — تغيير وجهة بعد ما الشحنة تتحرك. مفيش وجهة بتتغير ولا سعر
      // بيتحسب غير بعد تسعير من التشغيل واعتماد الإدارة (tripdiversion.js).
      //   POST /api/portal/shipments/<code>/diversion  { to_place, km_added?, note? }
      // 2026-12-21 (قرار محمد — ٣ تأكيدات قبل تنفيذ التحويلة): العميل والمالك/الوكيل بيأكدوا من بوابتهم هنا.
      //   قبل كده كان التأكيد مفتوح على راوتر الموظفين بس، واللي بيرفض حسابات البوابة — يعني التحويلة ماكانتش تتنفذ أبدًا.
      //   POST /api/portal/shipments/<code>/diversion/confirm
      if (p[1] === 'shipments' && p[2] && p[3] === 'diversion' && p[4] === 'confirm' && method === 'POST') {
        const o = mineOps(c, party.code, kind).find(r => r.code === p[2]); if (!o) throw nf('الرحلة غير موجودة');
        const TD = require('./tripdiversion'); const _open = TD.openOf(o.code); if (!_open) throw bad('مفيش طلب تحويلة مفتوح على الرحلة دي');
        const _want = (kind === 'owner' || kind === 'supplier') ? 'owner' : 'client';
        try { return send(res, 200, { ok: true, diversion: TD.confirm(_open.id, _want, { u }) }), true; }
        catch (e) { if (e && e.status === 409) return send(res, 409, { error: e.message }), true; if (e && e.status === 403) throw forbid(e.message); if (e && e.status === 404) throw nf(e.message); throw bad(e.message); }
      }
      if (p[1] === 'shipments' && p[2] && p[3] === 'diversion' && kind === 'client' && method === 'POST' && !p[4]) {
        if (OT.permsForAccount(u, x).request !== true) throw forbid('حسابك ليس لديه صلاحية طلب تحويلة. تواصل مع الشخص المفوَّض في مؤسستك.');
        const o = mineOps(c, party.code, kind).find(r => r.code === p[2]); if (!o) throw nf('الرحلة غير موجودة');
        const TD = require('./tripdiversion');
        try { return send(res, 200, { ok: true, diversion: TD.request({ op: o.code, to_place: b.to_place, to_place_id: b.to_place_id, km_added: b.km_added, note: b.note, u, role: kind }) }), true; }
        catch (e) { if (e && e.status === 409) return send(res, 409, { error: e.message }), true; if (e && e.status === 404) throw nf(e.message); throw bad(e.message); }
      }
      if (p[1] === 'shipments' && p[2] && p[3] === 'settle-ok' && kind === 'client') {   // D24: العميل يوافق على التسوية نفسها (وليس على السيارة)
        if (!(x.perms.accounts || x.perms.owner || x.perms.approve_truck)) throw forbid('حسابك لا يملك صلاحية الموافقة على التسوية. تواصل مع الشخص المفوَّض في مؤسستك.');
        const o = mineOps(c, party.code, kind).find(r => r.code === p[2]); if (!o) throw nf('الرحلة غير موجودة');
        if (o._settled) throw bad('التسوية معتمدة بالفعل — لا شيء يتطلب موافقتك');
        // GATES-187: البوابة بقت دالة نقية واحدة (gates.canApproveSettlement) — مفيش مقارنة نص هنا.
        const _AP = require('./gates').canApproveSettlement(o, { pod: require('./gates').hasCompletePod(o.code), qty: o.qty, weight: o.weight_kg });   // POD-MISSING-TWO-SOURCES: نفس الدالة الواحدة
        if (!_AP.ok) { const _e = bad(_AP.message_ar); _e.code = _AP.code; throw _e; }
        const ok = b.ok === true; const note = String(b.note || '').trim().slice(0, 300); if (!ok && !note) throw bad('اكتب سبب عدم الموافقة');
        // UJ-CLOSE-05-2 (قرار محمد 2026-12-22): مفيش إقفال حساب رحلة قبل شرطين مع بعض:
        //   ١) إثبات تسليم مرفوع (POD على النقلة أو بوليصة موقّعة).
        //   ٢) حق صاحب العربية مقفول (owner_payables · status=مقفول) — والقفل بيتكتب لحظة «تم التحميل»،
        //      فالنقلة الطبيعية بتعدّي، والبوابة بتمسك الحالات الشاذة بس (مستورد · قفل اتعاد فتحه · نقلة قديمة).
        let _ownerWarn = null;
        if (ok) {
          const _dp = require('./stages').deliveryProofOk(o.code);
          if (!_dp.ok) throw bad(_dp.why);
          const _OL = require('./ownerlock');
          if (!_OL.isLocked(o.code)) { try { D.audit(u.username, 'settle_client_block_owner', 'operations', o.code, { reason: 'no_owner_lock' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3263' });} throw bad('حق صاحب العربية مش محجوز على الرحلة — مفيش إقفال قبل ما حقه يتقفل.'); }
          if (_OL.amountOf(o.code) === 0) { _ownerWarn = 'حق صاحب العربية مقفول بصفر'; try { D.audit(u.username, 'settle_client_owner_zero', 'operations', o.code, { amount: 0 }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3264' });} }
        }
        const _at = D.now();   // UJ-CLOSE-05: نفس الطابع الزمني في القرار وفي الرد
        // موجة ١: نفس المفتاح = قرار تسوية واحد
        const _IDMs = require('./idem'); const _iks = _IDMs.keyOf(req);
        D.tx(() => _IDMs.once(_iks, 'portal/settle', () => { D.update('operations', o.code, { settle_client_ok: ok ? 'موافق' : 'مرفوض', settle_client_at: _at, settle_client_by: u.name || u.username, settle_client_note: ok ? null : note }, u.username); D.audit(u.username, ok ? 'client_settle_ok' : 'client_settle_reject', 'operations', o.code, { note: note || undefined }); }));
        const NT = require('./notify'); _notifyTyped(NT.staff(['operations', 'admin', 'executive', 'accountant']), { title: ok ? 'العميل وافق على التسوية' : 'العميل رفض التسوية', body: `${party.name} ${ok ? 'وافق على' : 'رفض'} تسوية الرحلة ${o.code}${ok ? '' : ': ' + note}`, url: '/ops/#/operations/' + o.code, tag: 'setok-' + o.code }, 'trip');
        return send(res, 200, { ok: true, status: ok ? 'مقفولة بموافقة العميل' : 'مرفوضة من العميل', settle_client_ok: ok ? 'موافق' : 'مرفوض', settle_client_at: _at, settle_client_by: u.name || u.username, owner_warn: _ownerWarn, note: ok ? null : note }), true;
      }

      // UJ-CLAIM-01: العميل يرفع مستند على مطالبة بتاعته (صورة أو PDF · ١٠ ميجا)
      if (p[1] === 'claims' && p[2] && p[3] === 'doc' && !p[4] && kind === 'client') {
        const _cw = _cRow(decodeURIComponent(p[2]), party.code); if (!_cw) throw nf('المطالبة غير موجودة');
        if (!b || !b.name || !b.data) throw bad('ارفع صورة أو PDF للمستند');
        const raw = String(b.data || '').replace(/^data:[^,]*,/, '');
        if (Buffer.from(raw, 'base64').length > 10 * 1024 * 1024) { const e = new Error('حجم الملف كبير — الحد ١٠ ميجا'); e.status = 413; throw e; }
        const EX3 = require('./extras');
        const f = EX3.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.pdf']);   // نوع غلط = 400 من storeUpload
        const insA = D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES('claims',?,?,?,?,?,?,?,?,?)")
          .run(_cw.code, 'claim_doc', f.name, f.mime, f.size, f.stored, String(b.note || '').slice(0, 300), D.now(), u.username);
        const docId = Number(insA.lastInsertRowid);
        try { require('./claimstore').addDoc(_cw.code, f.name, u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3285' }); /* الاسم في JSON اختياري — الملف هو المصدر */ }
        D.audit(u.username, 'claim_doc_client', 'claims', _cw.code, { doc: f.name, size: f.size });
        D.bump();
        return send(res, 200, { ok: true, doc: { id: String(docId), name: f.name } }), true;
      }

      // ---- العميل يلغي طلبه: مجاني قبل ما تتفتح رحلة على الطلب. بعدها الإدارة بتحدد المستحق. ----
      // ---- CLIENT-DATA-IMPORT (بند 2638): استيراد مرجعية بس — مفيش أوامر ولا نقلات ولا نقاط سابقة ----
      if (p[1] === 'import' && p[2] === 'preview' && method === 'POST' && REQ_ACCT(x)) {
        const b2 = b || {};
        const rv = require('./clientimport').review(b2.kind, b2.rows || b2.csv || '');
        return send(res, rv.ok ? 200 : 400, rv), true;
      }
      if (p[1] === 'import' && p[2] === 'commit' && method === 'POST' && REQ_ACCT(x)) {
        const b3 = b || {};
        const out = require('./clientimport').commit(party.code, b3.kind, b3.rows || b3.csv || '');
        if (!out.ok) return send(res, 400, out), true;
        // الملف المرفوض بيتنزّل بنفس الأسباب
        const csv = require('./clientimport').rejectedCsv(out);
        return send(res, 200, Object.assign({}, out, { rejected_csv: csv || null })), true;
      }
      // ---- CLIENT-CALCULATOR (بند 2652): مسافة ووقت ومدى تقديري — مفيش تكلفة ولا هامش ولا معادلة للعميل ----
      if (p[1] === 'calc' && !p[2] && method === 'POST' && REQ_ACCT(x)) {
        const CE = require('./calcest');
        const est = CE.estimate(b || {});
        // زرار «حوّلها لطلب»: نفس مسار إنشاء الطلب الموجود — مفيش مسار تاني
        return send(res, est.ok ? 200 : 400, Object.assign({}, est, { to_order: { method: 'POST', path: '/api/portal/requests' } })), true;
      }
      // ---- CLIENT-BULK-ORDER-EXCEL (بند 2639): طلب مجمع من ملف — معاينة الأول، وكل صف غلط بيترفض لوحده ----
      if (p[1] === 'requests' && p[2] === 'bulk' && (p[3] === 'preview' || p[3] === 'commit') && !p[4] && method === 'POST' && REQ_ACCT(x)) {
        if (OT.permsForAccount(u, x).request !== true) throw forbid('حسابك لا يملك صلاحية على الطلبات. تواصل مع الشخص المفوَّض في مؤسستك.');
        const BO = require('./bulkorder');
        if (p[3] === 'preview') {
          const rv = BO.review(b);
          if (!rv.rows.length) throw bad('الملف فاضي أو مفيهوش صفوف — تأكد من الأعمدة: من · إلى · التاريخ · الوزن');
          const rej = rv.rows.filter((r) => !r.ok).map((r) => ({ row: r.row, errors: r.errors }));
          return send(res, 200, { ok: true, preview: true, total: rv.rows.length, valid: rv.ok, rejected: rv.rejected,
            rows: rv.rows.map((r) => ({ row: r.row, ok: r.ok, errors: r.errors, data: r.ok ? r.data : null })),
            rejected_csv: rej.length ? BO.rejectedCsv(rej) : '' }), true;
        }
        const out = BO.commit(b, { client: party.code, user: u.username });
        try { D.audit(u.username, 'client_bulk_order', 'offers', String((out.created[0] || {}).code || ''), { created: out.created.length, failed: out.failed }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3326' });}
        return send(res, 200, { ok: true, created: out.created, rejected: out.rejected, created_count: out.ok, rejected_count: out.failed,
          rejected_csv: out.rejected.length ? require('./bulkorder').rejectedCsv(out.rejected) : '' }), true;
      }
      // ---- CLIENT-ADDON-ON-ACTIVE-ORDER (بند 2665): العميل اللي عنده طلب شغال يطلب أي حاجة إضافية ----
      // الطلب الإضافي بيتربط بالطلب الأصلي (`parent_offer`) ومش بيتحسب طلب جديد في عدّاد الطلبات المفتوحة.
      // شروط: الطلب الأصلي للعميل نفسه، ومش ملغي ولا مقفول. مفيش أي سعر هنا — التشغيل بيسعّره زي أي طلب.
      if (p[1] === 'requests' && p[2] && p[3] === 'addon' && !p[4] && REQ_ACCT(x)) {
        if (OT.permsForAccount(u, x).request !== true) throw forbid('حسابك لا يملك صلاحية على الطلبات. تواصل مع الشخص المفوَّض في مؤسستك.');
        const parent = D.getRow('offers', String(p[2]));
        if (!parent || String(parent.client || '').toUpperCase() !== String(party.code).toUpperCase()) throw nf('الطلب غير موجود');
        const _SK = require('./statuskeys');
        const _pk = _SK.keyOf(parent.status);
        if (['cancelled', 'rejected', 'closed'].indexOf(_pk) >= 0) throw bad('الطلب الأصلي مقفول أو ملغي — مينفعش يتضاف عليه. اعمل طلب جديد.');
        const _liveOps = c.R.operations.filter(o => o.offer === parent.code);
        const _anyLive = _liveOps.some(o => _SK.keyOf(o.status) !== 'cancelled');
        if (!_anyLive && !['submitted', 'under_review', 'priced', 'approved', 'assigned', 'in_progress'].includes(_pk)) throw bad('الطلب الأصلي مش شغال — مينفعش يتضاف عليه. اعمل طلب جديد.');
        const why = String(b.reason || b.note || '').trim().slice(0, 500);
        if (why.length < 3) throw bad('اكتب المطلوب الإضافي.');
        const _add = { client: parent.client, from_place: parent.from_place || '', to_place: parent.to_place || '',
          cargo: String(b.cargo || '').slice(0, 200), notes: why, status: 'جديد', date: D.now().slice(0, 10),
          created_at: D.now(), created_by: u.username, parent_offer: parent.code, project: parent.project || null };
        let code2 = null;
        D.tx(() => { code2 = D.insert('offers', _add, u.username);
          // parent_offer مش من حقول meta، وD.insert بيفلتر على الحقول المعروفة — فبيتكتب بتحديث صريح في نفس المعاملة
          if (code2) D.db.prepare('UPDATE offers SET parent_offer=? WHERE code=?').run(parent.code, String(code2));
          D.audit(u.username, 'client_addon_request', 'offers', String(code2 || ''), { parent: parent.code, note: why }); });
        try { const NT2 = require('./notify'); _notifyTyped(NT2.staff(['operations', 'sales', 'admin']), { title: 'طلب إضافي على طلب شغال', body: party.name + ' طلب إضافة على ' + parent.code + ': ' + why, tag: 'addon-' + String(code2 || '') }, 'offers'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3353' });}
        return send(res, 200, { ok: true, code: code2, parent_offer: parent.code }), true;
      }
      if (p[1] === 'search-requests' && !p[2] && REQ_ACCT(x)) {   // طلب بحث عن عربيات: بيتحوّل للتشغيل بإشعار — مفيش قايمة عربيات للعميل
        const _sx = context(u); if (!_sx) throw noParty();
        if (_sx.kind !== 'client' && _sx.kind !== 'agent') throw forbid('طلب البحث من حساب العميل أو الوكيل فقط');
        const _sr = require('./clientsearch').create(_sx.p.code, b || {}, u);
        return send(res, 200, { ok: true, request: _sr }), true;
      }
      if (p[1] === 'requests' && p[2] && p[3] === 'cancel' && REQ_ACCT(x)) {
        if (OT.permsForAccount(u, x).request !== true) throw forbid('حسابك لا يملك صلاحية على الطلبات. تواصل مع الشخص المفوَّض في مؤسستك.');
        const f = c.R.offers.find(r => r.code === p[2] && r.client === party.code); if (!f) throw nf('الطلب غير موجود');
        const fLive = D.getRow('offers', f.code);   // الحالة من قاعدة البيانات وليس من الكاش
        const _accQ = D.db.prepare('SELECT COUNT(*) c FROM supplier_quotes WHERE offer=? AND status=?').get(f.code, require('./terms').T.QUOTE_ACCEPTED).c;
        const _rule = cancelRule({ status: String(fLive ? fLive.status : f.status), accepted_quotes: _accQ, trips: c.R.operations.filter(o => o.offer === f.code), created_at: f.created_at });
        if (!_rule.ok) {
          if (_rule.reason === 'closed') throw bad(_rule.error);
          if (_rule.reason === 'agreement') {
            const _why = String(b.reason || '').trim().slice(0, 300);
            D.audit(u.username, 'client_cancel_after_agreement', 'offers', f.code, { reason: _why, status: String(fLive ? fLive.status : f.status), accepted_quotes: _accQ });
            const NT2 = require('./notify'); _notifyTyped(NT2.staff([...M.MANAGERS, 'operations', 'sales']), { title: 'العميل طلب إلغاء بعد الاتفاق', body: `${party.name}: ${f.from_place || ''} ← ${f.to_place || ''} • ${_why || 'من غير سبب'} — الإلغاء محتاج موافقة الشركة وتحديد المستحق قبل التنفيذ.`, url: '/staff/#/offers', tag: 'cancelreq-' + f.code }, 'offers');
            return send(res, 409, { error: _rule.error, cancel_requested: true }), true;
          }
          return send(res, 409, { error: _rule.error }), true;
        }
        const _leftMs = _rule.left_ms;
        // CANCEL-MESSAGE-DUPLICATED (١ يناير ٢٠٢٧): البادئة كانت بتتحط على سبب افتراضي هو نفس البادئة
        //   ⇒ «العميل ألغى خلال فترة السماح: العميل ألغى خلال فترة السماح». النص مرة واحدة.
        const _why = String(b.reason || '').trim().slice(0, 300);
        const reason = _why ? ('العميل ألغى خلال فترة السماح: ' + _why) : 'العميل ألغى خلال فترة السماح';
        const QT = require('./quotes'); const accepted = D.db.prepare('SELECT COUNT(*) c FROM supplier_quotes WHERE offer=? AND status=?').get(f.code, require('./terms').T.QUOTE_ACCEPTED).c;
        D.tx(() => { D.update('offers', f.code, { status: 'ملغي', reason: reason }, u.username); QT.onOfferClosed(f.code, u.username); D.audit(u.username, 'client_cancel', 'offers', f.code, { reason, within_grace: true, minutes_left: Math.round(_leftMs / 60000) }); D.bump(); });
        const NT = require('./notify'); _notifyTyped(NT.staff([...M.MANAGERS, 'operations', 'sales']), { title: 'العميل لغى طلبه (خلال فترة السماح)', body: `${party.name}: ${f.from_place || ''} ← ${f.to_place || ''} • ${reason}${accepted ? ' • فيه مورد اتقبل عرضه، بلّغه.' : ''}`, url: '/staff/#/offers', tag: 'cancel-' + f.code }, 'offers');
        return send(res, 200, { ok: true, status: 'ملغي' }), true;
      }
      // ---- بلاغ مشكلة من العميل أو المورد: يُسجل في النزاعات والحوادث ويذهب للإدارة والتشغيل ----
      if (p[1] === 'reports' && !p[2]) {
        // 2026-12-15: إعادة المحاولة من الطابور (أوفلاين) بنفس client_event_id أو Idempotency-Key = البلاغ نفسه، لا بلاغ مكرر
        const IDM = require('./idem'); const _ik = IDM.keyOf(req) || String(b.client_event_id || '').trim().slice(0, 120); const _prv = IDM.prior(u.id, 'portal/reports', _ik);
        if (_prv) return send(res, 200, IDM.replay(_prv)), true;
        // crtypes-consume: العميل على client_report_types، المورد على incident_types
        const _LS = D.getSettings().lists || {}; const types = _LS[kind === 'client' ? 'client_report_types' : 'incident_types'] || _LS.incident_types || []; const type = types.includes(String(b.type || '')) ? String(b.type) : (types.includes(require('./terms').T.OTHER) ? require('./terms').T.OTHER : String(b.type || require('./terms').T.OTHER).slice(0, 40));
        const details = String(b.details || '').trim().slice(0, 1500); if (details.length < 5) throw bad('اكتب تفاصيل المشكلة');
        // REPORT-OWN-TRIP (٢٢ ديسمبر ٢٠٢٦، أمر main): البلاغ على النقلة مسموح لصاحبها حتى لو لسه
        //   «بانتظار الموافقة» — الاعتماد داخلي وشغلنا، والعميل لازم يقدر يبلّغ على نقلته.
        const _minePlusOwn = mineOps(c, party.code, kind).concat((c.R.operations || []).filter(o => String(o.client || '') === String(party.code || '') && !mineOps(c, party.code, kind).some(x => x.code === o.code)));
        let op = null; if (b.shipment) { const o = _minePlusOwn.find(r => r.code === String(b.shipment)); if (!o) throw nf('الرحلة غير موجودة'); op = o.code; }
        // WP-09 (UJ-DISP-05 / UJ-DISP-05-1): البلاغ مربوط بمرحلة محددة في سجل الرحلة — العميل يختار المرحلة اللي حصل فيها
        // المشكلة، والبلاغ بيتسجل عليها. مفيش بلاغ على مرحلة مش مسجلة، ومفيش بلاغ بمرحلة من غير رحلة.
        let opStage = null;
        if (b.stage != null && String(b.stage).trim() !== '') {
          if (!op) throw bad('اختار الرحلة الأول عشان البلاغ يتربط بالمرحلة');
          const st = Number(b.stage); if (!SG.CLIENT_STAGES.includes(st)) throw bad('المرحلة دي مش من مراحل الشحنة اللي بتشوفها');
          let rec = false; try { rec = SG.has(op, st); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3403' }); rec = false; }
          if (!rec) throw bad('المرحلة «' + (SG.NAMES[st] || st) + '» لسه ما اتسجلتش على الرحلة — اختار مرحلة وصلتلها فعلاً.');
          opStage = st;
        }
        if (D.db.prepare('SELECT COUNT(*) c FROM incidents WHERE party=? AND status=?').get(party.code, require('./terms').T.INCIDENT_OPEN).c >= 20) throw bad('عندك بلاغات كتير مفتوحة. فريق ديزل هيرد عليها الأول.');
        // complaint-photos: نتحقق من الصور ونخزنها قبل ما البلاغ يتسجل — صورة مرفوضة = الطلب كله مرفوض
        const EXP = require('./extras'); const phFiles = [];
        if (b.photos !== undefined && b.photos !== null) {
          if (!Array.isArray(b.photos)) throw bad('يجب أن تكون صور الشكوى قائمة');
          if (b.photos.length > 3) throw bad('أقصى ٣ صور للشكوى');
          let phTotal = 0;
          for (const it of b.photos) {
            const rawData = String((it && it.data) || '').replace(/^data:[^,]*,/, '');
            const approx = Math.floor(rawData.length * 3 / 4);
            if (!(approx > 0)) throw bad('هناك صورة فارغة. أزلها وأرسل مرة أخرى.');
            if (approx > 2 * 1024 * 1024) throw bad('الصورة «' + String((it && it.name) || '') + '» أكبر من ٢ ميجا. صغّرها وأرسل مرة أخرى — البلاغ لم يُسجل.');
            if (phTotal + approx > 5 * 1024 * 1024) throw bad('مجموع الصور أكبر من ٥ ميجا. قلّل عدد الصور أو صغّرها — البلاغ ماتسجلش.');
            phTotal += approx;
          }
          for (const it of b.photos) phFiles.push(EXP.storeUpload((it && it.name) || 'photo.jpg', String((it && it.data) || '').replace(/^data:[^,]*,/, ''), bad, ['.jpg', '.jpeg', '.png', '.webp']));
        }
        const code = D.tx(() => D.insert('incidents', { date: K.todayISO(), type, status: 'مفتوح', title: (type + (op ? ' • ' + op : '') + (opStage ? ' • ' + SG.NAMES[opStage] : '') + ' • ' + party.name).slice(0, 120), operation: op, op_stage: opStage, party: party.code, details, reported_by: 'من التطبيق: ' + (u.name || u.username) }, u.username));
        for (const f of phFiles) D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('incidents', code, 'صورة', f.name, f.mime, f.size, f.stored, 'صورة من العميل مع البلاغ', D.now(), u.username);   // complaint-photos
        const NT = require('./notify'); _notifyTyped(NT.staff([...M.MANAGERS, 'operations']), { title: 'بلاغ جديد من ' + (kind === 'client' ? 'عميل' : 'مورد'), body: `${party.name} • ${type}${op ? ' • ' + op : ''}${opStage ? ' • المرحلة: ' + SG.NAMES[opStage] : ''}: ${details.slice(0, 120)}`, url: '/staff/#/incidents', tag: code }, 'incident');
        if (opStage) { try { require('./pflow').event(op, 'client_report', kind, u.username, null, 'بلاغ العميل على المرحلة «' + SG.NAMES[opStage] + '»: ' + details.slice(0, 120), 'portal'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3427' });} }   // WP-09: البلاغ بيبان في سجل النقلة على مرحلته
        { const _o = { code, photos: phFiles.length }; IDM.save(u.id, 'portal/reports', _ik, _o); return send(res, 200, _o), true; }   // complaint-photos
      }
      // ---- العميل يرفع صورة التحويل: تُحفظ على ملفه وتذهب إلى الحسابات لتسجيلها (لا قيد يُعمل تلقائيًا) ----
      if (p[1] === 'payments' && !p[2] && kind === 'client') {
        if (!x.perms.accounts && !x.perms.owner) throw forbid('رفع إيصالات الدفع تحتاج صلاحية الحسابات. كلّم الشخص المفوَّض في مؤسستك.');
        if (TR.tooMany('pay|' + u.id, 10)) throw bad('محاولات كثيرة. انتظر دقيقة وحاول مرة أخرى.');
        const amount = Number(String(b.amount ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/,/g, '')); if (!(amount > 0 && amount < 1e9)) throw bad('اكتب المبلغ الذي حوّلته');
        const METHODS = ['تحويل بنكي', 'إنستاباي', 'محفظة إلكترونية', 'نقدي', 'شيك']; const method = METHODS.includes(b.method) ? b.method : null; if (!method) throw bad('اختار طريقة الدفع');
        // ٢٨ ديسمبر ٢٠٢٦ (بند CLIENT-CHEQUE-PAYMENTS صف ٢٦٤٠ «سداد بالشيكات للشركات والأفراد» — عبر main ٥:٣٦م):
        // المنع عن العميل الفرد اتشال. وقرار main ٦:٠١م: **رقم الشيك حقل إجباري** — كود الطلب مش كفاية للمحاسبة.
        // دورة حياة الشيك (تحصيل/إرجاع) مش في البند — مش متعملة هنا.
        // CHEQUE-NO-STRICT (٢٨ ديسمبر ٢٠٢٦ — قرار main): نفس قاعدة transfer-receipts بالحرف —
        // أرقام ٣ لـ ٢٠ خانة بس (بعد تحويل الأرقام العربية). كان length<2 فبيمرّر «١٢» وحروف.
        const chequeNo = String(b.cheque_no == null ? '' : b.cheque_no).replace(/[\u0660-\u0669]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
        if (method === require('./terms').T.PAY_CHEQUE && !/^[A-Za-z0-9\u0660-\u0669-]{3,20}$/.test(String(chequeNo).replace(/[\u0660-\u0669]/g,function(d){return String(d.charCodeAt(0)-0x0660)}))) throw bad('رقم الشيك إجباري — أرقام من ٣ لـ ٢٠ خانة');
        let ref = null; if (b.ref) { const k = String(b.ref); const ok = c.R.offers.some(f => f.code === k && f.client === party.code) || mineOps(c, party.code, kind).some(o => o.code === k); if (!ok) throw nf('الطلب أو الرحلة غير موجودة'); ref = k; }
        { const _bal = Number(party.balance); const _why = String(b.reason || b.over_reason || '').trim();   // 2026-12-08 (بند ٣ مالي): لا تحصيل أكبر من المتبقي بدون سبب مكتوب
          if (Number.isFinite(_bal) && _bal > 0 && amount > _bal + 0.005) {
            if (_why.length < 10) throw bad('المبلغ أكبر من المتبقي على حسابك (' + Math.round(_bal * 100) / 100 + '). لو كان المبلغ صحيحًا فاكتب سببًا واضحًا (10 حروف على الأقل) — الحسابات ستراجعه قبل أي ترحيل.');
            D.audit(u.username, 'payment_over_due', 'parties', party.code, { amount, due: _bal, reason: _why.slice(0, 300) });
          } }
        // مفتاح التكرار: **قبل أي رفع أو صف**. نفس المفتاح = نفس الرد المحفوظ،
        // مش 409 — العميل اللي أعاد بعد نت مقطوع لازم يشوف نجاح، مش خطأ على
        // دفعة اتسجلت. وده كمان بيمنع إن الملف نفسه يتخزن مرتين.
        const _IDMp = require('./idem'); const _ikp = _IDMp.keyOf(req);
        const _prvP = _IDMp.prior(u.id, 'portal/payment', _ikp);
        if (_prvP) return send(res, 200, _IDMp.replay(_prvP)), true;
        const EX = require('./extras'); const fl = EX.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.pdf']); const note = String(b.note || '').trim().slice(0, 200);
        const text = `المبلغ ${amount} ج.م • ${method}${chequeNo ? ' • شيك رقم ' + chequeNo : ''}${ref ? ' • ' + ref : ''}${note ? ' • ' + note : ''}`;
        // موجة ١: نفس مفتاح التكرار = مرفق واحد وليس اثنين
        const id = D.tx(() => _IDMp.once(_ikp, 'portal/payment', () => { const r = D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('parties', party.code, PAY_KIND, fl.name, fl.mime, fl.size, fl.stored, text, D.now(), u.username); D.audit(u.username, 'attach', 'parties', party.code, { name: fl.name, kind: PAY_KIND, amount, method, ref: ref || undefined }); return Number(r.lastInsertRowid); })); D.bump();
        _IDMp.save(u.id, 'portal/payment', _ikp, { ok: true, id });
        D.bump();
        // UJ-CLIENT-13 (2026-12-22): الإيصال بيدخل طابور مراجعة الحسابات كصف تحويل «مستني تأكيد التحويل».
        // قبل كده كان تنبيه وبس — مفيش أثر مالي. القيد بيتكتب عند تأكيد الحسابات (paytransfer.confirm) مش هنا.
        try {
          const PTx = require('./paytransfer');
          let _opCode = null;
          if (ref) {
            try { const _r = D.db.prepare('SELECT o.code FROM operations o JOIN offers f ON f.code=o.offer WHERE UPPER(o.code)=UPPER(?) AND UPPER(COALESCE(f.client, \'\'))=UPPER(?) LIMIT 1').get(ref, party.code); _opCode = _r ? _r.code : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3467' }); _opCode = null; }
            if (!_opCode) { try { const _r2 = D.db.prepare('SELECT o.code FROM operations o JOIN offers f ON f.code=o.offer WHERE UPPER(f.code)=UPPER(?) AND UPPER(COALESCE(f.client, \'\'))=UPPER(?) ORDER BY o.id DESC LIMIT 1').get(ref, party.code); _opCode = _r2 ? _r2.code : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3468' }); _opCode = null; } }
          }
          if (_opCode) {
            const _ins = D.db.prepare('INSERT INTO client_transfers(operation,party,amount,cur,channel,ref_no,transfer_ref,status,note,receipt_name,receipt_mime,receipt_size,receipt_stored,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
              .run(_opCode, party.code, amount, 'EGP', method, 'PORTAL-' + id, 'PT-' + id, PTx.PENDING, note || null, fl.name, fl.mime, fl.size, fl.stored, u.username, D.now());
            D.audit(u.username, 'client_transfer_from_portal', 'client_transfers', String(_ins.lastInsertRowid), { operation: _opCode, amount, method, attachment: id });
          } else { D.audit(u.username, 'client_transfer_unlinked', 'parties', party.code, { amount, method, attachment: id, why: 'الإيصال مش مربوط بنقلة — صف التحويل محتاج نقلة عشان الحسابات تأكّده' }); }
        } catch (e) { try { D.audit(u.username, 'client_transfer_from_portal_failed', 'parties', party.code, { amount, method, attachment: id, err: String((e && e.message) || e).slice(0, 200) }); } catch (_) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3475' });} }
        const NT = require('./notify'); NT.safe(() => _notifyTyped(NT.staff([...M.MANAGERS, ...M.MONEY]), { title: 'عميل رفع إيصال تحويل', body: `${party.name} • ${text}. راجع الإيصال وسجّل الدفعة.`, url: '/staff/#/parties/' + party.code, tag: 'pay-' + id }, 'account'));
        return send(res, 200, { ok: true, id }), true;
      }
      if (p[1] === 'quotes' && p[2] && kind === 'supplier') return send(res, 200, require('./quotes').portalReply(ctx, x, p[2], b)), true;   // المورد يرد على طلب عرض سعر
      // UJ-OWNER-04 (٢١ ديسمبر ٢٠٢٦): نفس الحاجز على المالك — عضو فريق المالك من غير صلاحية الأسطول ما يضيفش عربية.
      // FLEET-PERM-SCOPE (٢٨ ديسمبر ٢٠٢٦ — أمر main، قرار محمد «الصلاحيات مقفولة افتراضيًا»):
      // `perms.fleet` يحرس **إضافة عربيات وسواقين** بس. مصروفات العربية وسقف المصروف
      // بيحرسهم **الملكية** (`ownsTruck`) — حارس بيمنع مالك من مصروف عربيته شلل مش أمان.
      // OWNER-SELF-TRUCK (١ يناير ٢٠٢٧ — أمر محمد «ابنيه»): صاحب العربية (المالك/المورد صاحب الحساب، مش عضو فريق)
      //   بيسجّل عربيته بنفسه من غير منحة «الأسطول». قرار ٢٢ ديسمبر (إضافة عربية = منح صريح) كان بيمنع
      //   صاحب العربية من تسجيل عربيته أصلًا، وده اللي محمد طلب فتحه. المنحة فضلت شرط للعضو (member)
      //   ولأي إضافة تانية (سواقين · مستندات · مصروفات · ربط مقطورة).
      const _selfTruckReg = p[1] === 'trucks' && !p[2] && x.perms.owner === true && x.perms.member !== true;
      const _fleetAddOnly = ['trucks', 'drivers'].includes(p[1]) && !_selfTruckReg && !(p[1] === 'trucks' && p[2] && ['expenses', 'expense-cap'].includes(String(p[3] || '')));
      if (_fleetAddOnly && (kind === 'supplier' || kind === 'owner') && !x.perms.fleet) throw forbid('حسابك لا يملك صلاحية إضافة شاحنات أو سائقين. تواصل مع الشخص المفوَّض في مؤسستك.');
      // OWNER-ONLY-403 (٢٨ ديسمبر ٢٠٢٦ — أمر main): وحدة الوقود ومصروفات العربية للمالك/المورد.
      // حساب عميل على أي مسار منهم بيرد **٤٠٣ صريح** — مش ٢٠٠ فاضي ولا سقوط على ٤٠٤،
      // لأن الشاشة بتقرا الرد الفاضي «مفيش بيانات» وده أخطر من الفتح.
      if (kind === 'client' && p[1] && (p[1] === 'fuel' || (p[1] === 'trucks' && p[2] && ['expenses', 'expense-cap'].includes(String(p[3] || ''))))) throw forbid('وحدة الوقود ومصروفات العربيات لحسابات الملاك والموردين.');
      if (p[1] === 'fuel' && p[2] && (kind === 'supplier' || kind === 'owner')) {   // وحدة الوقود (2026-12-09)
        const FX = { bad, forbid, nf, prepare: ctx.prepare, perms: x.perms };
        if (p[2] === 'fills') return send(res, 200, FUEL.addFill(FX, u, party, kind, c, b)), true;
        if (p[2] === 'topups') return send(res, 200, FUEL.addTopup(FX, u, party, kind, c, b)), true;
        if (p[2] === 'cards') return send(res, 200, FUEL.setCard(FX, u, party, kind, c, b)), true;
        if (p[2] === 'limits') return send(res, 200, FUEL.setLimit(FX, u, party, kind, c, b)), true;
        if (p[2] === 'alerts' && p[3] && p[4] === 'seen') return send(res, 200, FUEL.seenAlert(FX, u, p[3])), true;
      }
      if (p[1] === 'trucks' && p[2] && p[3] === 'expense-cap' && (kind === 'supplier' || kind === 'owner')) {   // 2026-12-08 (بند ١٧): سقف المصروف بيتحدده صاحب العربية نفسه بس
        if (kind !== 'owner') throw forbid('سقف المصروف يحدده صاحب العربية نفسه. والمورد لا يحدد السقف.');
        const tk = c.maps.trk.get(String(p[2]).toUpperCase()); if (!tk) throw nf('العربية غير موجودة');
        const mineC = require('./linking').ownsTruck(tk.code, party.code);
        if (!mineC) throw forbid('العربية دي مش على حسابك — مصروفها وسقفها لصاحبها.');   // ٢٨ ديسمبر: الملكية تحرس المصروف، والرفض ٤٠٣ صريح
        const rawC = b.cap !== undefined ? b.cap : (b.amount !== undefined ? b.amount : '');
        const numC = Number(String(rawC).replace(/[\u0660-\u0669]/g, (d) => '\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'.indexOf(d)).replace(/,/g, ''));
        if (!Number.isFinite(numC) || numC < 0 || numC > 1e9) throw bad('اكتب سقفًا شهريًا صحيحًا للعربية (اكتب 0 إن لم ترد سقفًا)');
        const valC = numC > 0 ? Math.round(numC * 100) / 100 : null;
        const oldC = (tk.expense_cap === undefined || tk.expense_cap === null) ? null : Number(tk.expense_cap);
        D.tx(() => { D.db.prepare('UPDATE trucks SET expense_cap=?, updated_at=?, updated_by=? WHERE code=?').run(valC, D.now(), u.username, tk.code); D.audit(u.username, 'truck_expense_cap', 'trucks', tk.code, { cap: valC, old: oldC }); });
        D.bump(); return send(res, 200, { ok: true, truck: tk.code, cap: valC }), true;
      }
      if (p[1] === 'trucks' && p[2] && p[3] === 'expenses' && (kind === 'supplier' || kind === 'owner')) {   // مصروف/صيانة على الشاحنة من البوابة (2026-12-08)
        if ((kind === 'supplier' || (kind === 'owner' && x.perms.member === true)) && !x.perms.fleet) throw forbid('تسجيل مصروفات العربيات يحتاج صلاحية الأسطول.');
        const tk = c.maps.trk.get(String(p[2]).toUpperCase()); if (!tk) throw nf('العربية غير موجودة');
        const mineT = kind === 'supplier' ? tk.supplier === party.code : require('./linking').ownsTruck(tk.code, party.code);
        if (!mineT) throw forbid('العربية دي مش على حسابك — مصروفها لصاحبها.');   // ٢٨ ديسمبر: الملكية تحرس المصروف، والرفض ٤٠٣ صريح
        if (TR.tooMany('ptrkexp|' + u.id, 30)) throw bad('محاولات كثيرة. انتظر دقيقة وحاول مرة أخرى.');
        const actor2 = { role: u.role, username: u.username, name: u.name };   // PORTAL-FAKE-STAFF-ROLE: رول المستخدم الحقيقي، مش 'data'
        const inp = { date: String(b.date || K.todayISO()).slice(0, 10), category: String(b.category || '').trim(), amount: b.amount, details: String(b.details || '').trim(), truck: tk.code };
        if (b.method) inp.method = String(b.method);
        // 2026-12-08 (بند ١٧): السقف الشهري للعربية — لا حد أدنى من الشركة ولا تجاوز من الستاف
        const _cap = Number(tk.expense_cap) || 0;
        let _capFlag = null;
        if (_cap > 0) {
          const _amt = Number(inp.amount);
          const _m = String(inp.date || K.todayISO()).slice(0, 7);
          let _used = 0;
          try { const _r = D.db.prepare('SELECT COALESCE(SUM(amount),0) AS c FROM expenses WHERE 1=1' + D.noTest('expenses') + ' AND truck=? AND status IN (?,?) AND substr(date,1,7)=?').get(tk.code, require('./terms').T.OP_AWAIT_APPROVAL, STG.APPROVED, _m); _used = Number(_r && _r.c) || 0; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3527' }); _used = 0; }
          const _left = Math.round((_cap - _used) * 100) / 100;
          if (!Number.isFinite(_amt) || _amt <= 0) throw bad('اكتب مبلغ المصروف');
          if (_amt > _left + 0.005) throw bad('المبلغ ' + _amt + ' ج.م أكبر من المتاح على سقف العربية ' + tk.code + ' (السقف ' + _cap + ' ج.م شهريًا، المستخدم ' + _used + ' ج.م، المتبقي ' + _left + ' ج.م). كلّم صاحب العربية لو يحتاج سقف أعلى.');
        } else { _capFlag = 'بدون سقف محدد'; }
        const prep = ctx.prepare('expenses', inp, actor2, null, { source: 'تطبيق', allowFields: Object.keys(inp) });   // PORTAL-FAKE-STAFF-ROLE: القايمة الصريحة بتحمي
        const exCode = D.tx(() => {
          const code2 = D.insert('expenses', prep.out, u.username); if (prep.after) prep.after(code2);
          if (b.name && b.data) { const EX4 = require('./extras'); const f4 = EX4.storeUpload(b.name, b.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
            D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('expenses', code2, 'فاتورة', f4.name, f4.mime, f4.size, f4.stored, 'فاتورة مصروف من البوابة', D.now(), u.username); }
          D.audit(u.username, 'truck_expense_add', 'trucks', tk.code, { expense: code2, amount: inp.amount, category: inp.category });
          return code2;
        });
        if (_capFlag) { try { D.db.prepare('UPDATE expenses SET details=? WHERE code=?').run(((String(inp.details || '') + ' \u2022 ' + _capFlag).trim()), exCode); D.audit(u.username, 'expense_no_cap', 'expenses', exCode, { truck: tk.code, amount: inp.amount }); } catch (e) { require('./procsafe').alert('audit_write_failed', e, { where: 'portal.js:1824' }); } }
        D.bump(); return send(res, 200, { ok: true, code: exCode }), true;
      }
      if (p[1] === 'trucks' && p[2] && p[3] === 'trailer' && (kind === 'supplier' || kind === 'owner')) {   // ربط/فك مقطورة بعد الإنشاء (قرار محمد 2026-12-08)
        if ((kind === 'supplier' || (kind === 'owner' && x.perms.member === true)) && !x.perms.fleet) throw forbid('ربط المقطورات تحتاج صلاحية الأسطول. كلّم الشخص المفوَّض في مؤسستك.');
        const tk = c.maps.trk.get(String(p[2]).toUpperCase()); if (!tk) throw nf('العربية غير موجودة');
        const mineT = kind === 'supplier' ? tk.supplier === party.code : require('./linking').ownsTruck(tk.code, party.code);
        if (!mineT) throw nf('العربية غير موجودة');
        const act2 = String(b.action || 'link');
        if (act2 === 'unlink') {
          if (!tk.trailer) throw bad('لا توجد مقطورة مربوطة بهذه العربية');
          const oldT = tk.trailer;
          D.tx(() => { D.update('trucks', tk.code, { trailer: null }, u.username); D.audit(u.username, 'truck_trailer_unlink', 'trucks', tk.code, { trailer: oldT, by_name: u.name || u.username }); });
          D.bump(); return send(res, 200, { ok: true, trailer: null }), true;
        }
        const plate = String(b.plate || '').trim(); if (!plate) throw bad('اكتب لوحة المقطورة');
        const ID = require('./identity'); const pk2 = ID.plateKey(plate);
        const ex = c.R.trailers.find(r => ID.plateKey(r.plate) === pk2);
        if (ex && ex.supplier !== party.code) throw bad('المقطورة ' + plate + ' مسجلة لمورد آخر');
        if (ex) { const on = c.R.trucks.find(t => t.trailer === ex.code && t.code !== tk.code); if (on) throw bad('المقطورة ' + plate + ' مربوطة بالقاطرة ' + (on.head_plate || on.code) + '. افكها منها الأول.'); }
        let tcode = ex ? ex.code : null;
        D.tx(() => {
          if (!tcode) {
            const prep = ctx.prepare('trailers', { plate, supplier: party.code, type: String(b.type || '').trim() || null, license_exp: b.license_exp || null }, { role: u.role, username: u.username, name: u.name }, null, { source: 'تطبيق', allowFields: ['plate','supplier','type','license_exp'] });   // PORTAL-FAKE-STAFF-ROLE
            tcode = D.insert('trailers', prep.out, u.username); if (prep.after) prep.after(tcode);
          }
          D.update('trucks', tk.code, { trailer: tcode }, u.username);
          D.audit(u.username, 'truck_trailer_link', 'trucks', tk.code, { trailer: tcode, plate, created: !ex, by_name: u.name || u.username });
        });
        D.bump(); return send(res, 200, { ok: true, trailer: tcode, created: !ex }), true;
      }
      if (p[1] === 'trucks' && p[2] && p[3] === 'docs' && (kind === 'supplier' || kind === 'owner')) {   // رفع مستند لعربية من البوابة (2026-12-08)
        if ((kind === 'supplier' || (kind === 'owner' && x.perms.member === true)) && !x.perms.fleet) throw forbid('رفع مستندات العربيات تحتاج صلاحية الأسطول. كلّم الشخص المفوَّض في مؤسستك.');
        const tk = c.maps.trk.get(String(p[2]).toUpperCase()); if (!tk) throw nf('العربية غير موجودة');
        const mine = kind === 'supplier' ? tk.supplier === party.code : require('./linking').ownsTruck(tk.code, party.code);
        if (!mine) throw nf('العربية غير موجودة');
        const TK_DOCS = ['رخصة العربية', 'رخصة المقطورة', 'التوكيل', 'شهادة ميلاد', 'تأمين', 'صورة العربية', 'محضر فحص', 'أخرى'];
        const bd = b; const dk = TK_DOCS.includes(bd.kind) ? bd.kind : null; if (!dk) throw bad('اختار نوع المستند');
        if (TR.tooMany('ptrkdocs|' + u.id, 20)) throw bad('محاولات كثيرة. انتظر دقيقة وحاول مرة أخرى.');
        const EX3 = require('./extras'); const f3 = EX3.storeUpload(bd.name, bd.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
        const id3 = D.tx(() => { const r3 = D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('trucks', tk.code, dk, f3.name, f3.mime, f3.size, f3.stored, 'رفع من البوابة', D.now(), u.username);
          D.audit(u.username, 'truck_docs_upload', 'trucks', tk.code, { kind: dk, name: f3.name, id: Number(r3.lastInsertRowid) }); return Number(r3.lastInsertRowid); });
        if (dk === require('./terms').T.ATTACH_POA && String(tk.poa_state || '') === STG.POA_WAIT) { D.db.prepare('UPDATE trucks SET poa_state=?, approval_note=NULL, updated_at=? WHERE code=?').run(STG.POA_RAISED, D.now(), tk.code); D.audit(u.username, 'truck_poa_uploaded', 'trucks', tk.code, {}); }
        D.bump(); return send(res, 200, { ok: true, id: id3 }), true;
      }
      // UJ-OWNER-04 (٢١ ديسمبر ٢٠٢٦): المالك بيضيف عربيته من حسابه — كان المسار للمورد بس، فالمالك ما كانش يقدر
      // يسجّل عربية أصلًا. نفس الفورم ونفس الفحوصات؛ اللي يختلف مين بيتكتب على العربية (مالك أو مورد).
      if (p[1] === 'trucks' && !p[2] && (kind === 'supplier' || kind === 'owner')) {       // المورد أو المالك يضيف شاحنة (مواصفة محمد 2026-12-08)
        const _mineTruck = (r) => (kind === 'owner' ? (String(r.owner1 || '') === party.code || String(r.owner2 || '') === party.code) : r.supplier === party.code);
        if (waiting('trucks', _mineTruck) >= 50) throw bad('لديك شاحنات كثيرة ما زالت قيد المراجعة. انتظر اعتمادها أولًا.');
        const actor = { role: u.role, username: u.username, name: u.name };   // PORTAL-FAKE-STAFF-ROLE: رول المستخدم الحقيقي، مش 'data'
        const g = (k) => String(b[k] == null ? '' : b[k]).trim();
        const miss = [['head_plate', 'لوحة الرأس'], ['type', 'نوع المركبة'], ['tons', 'أقصى حمولة'], ['brand', 'الماركة'], ['chassis', 'رقم الشاسيه'], ['license_owner_name', 'اسم المالك في الرخصة']].filter(([k]) => !g(k)).map(x => x[1]);
        if (miss.length) throw bad('لازم تكمل: ' + miss.join('، '));
        const tp = g('trailer_plate'); const hasTr = !!tp || g('has_trailer') === 'yes';
        if (hasTr && !tp) throw bad('قلت إن توجد مقطورة — اكتب لوحة المقطورة');
        if (hasTr && !g('trailer_type')) throw bad('اختار نوع المقطورة');
        // شرط الاسم: الاسم في الرخصة لازم يطابق اسم المالك المسجل، وإلا الطلب يقف «مستني توكيل» لحد ما يرفع التوكيل
        const norm = (v) => String(v || '').replace(/[\s\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
        const licOwner = g('license_owner_name');
        const poa = norm(licOwner) === norm(party.name) ? 'مطابق' : 'مستني توكيل';
        const note = poa === STG.POA_WAIT ? ('مستني توكيل — الاسم في الرخصة (' + licOwner + ') مختلف عن اسم المالك المسجل (' + party.name + ')') : null;
        const FIELDS = ['head_plate', 'type', 'body_type', 'brand', 'model', 'year', 'tons', 'axles', 'len_m', 'chassis', 'motor', 'color', 'license_start', 'head_exp', 'insurance_exp', 'license_unit', 'traffic_dept', 'cool_brand', 'cool_no', 'notes'];
        const bodyIn = {}; FIELDS.forEach(k => { const v = g(k); if (v !== '') bodyIn[k] = v; });
        bodyIn.license_owner_name = licOwner; bodyIn.poa_state = poa;
        { const STD = (require('./cargo').stdBodyNames() || []); if (!STD.includes(String(bodyIn.body_type || '').trim())) bodyIn.body_type = STD.includes(require('./terms').T.BODY_OPEN) ? require('./terms').T.BODY_OPEN : (STD[0] || bodyIn.body_type); }
        if (Array.isArray(b.work_areas) && b.work_areas.length) bodyIn.work_areas = JSON.stringify(b.work_areas.map(x => String(x).trim()).filter(Boolean).slice(0, 40));
        if (b.safety && typeof b.safety === 'object') bodyIn.safety = JSON.stringify(b.safety);
        if (poa === STG.POA_WAIT) bodyIn.approval_note = note;
        // UJ-OWNER-04: المالك بيتكتب owner1 (ملكية)، والمورد بيتكتب supplier — الاعتماد عند ديزل في الحالتين
        // OWNER-SELF-TRUCK (١ يناير ٢٠٢٧): العمود اللي بيتكتب هو **supplier**، وowner1 بيتزامن منه في
        //   db.js (OWNER-DUAL-COLUMN-MERGE) — كتابة owner1 هنا كانت بتضيع مرتين: الحقل noform فـprepare()
        //   بيتخطاه، وقاعدة الحقول (fieldgate) بتسمح بكتابته للإدارة بس. النتيجة كانت العربية تتسجل
        //   **بلا مالك** وتضيع من حساب صاحبها — وده سبب «المالك مش قادر يسجل عربيته» بالظبط.
        const _onTruck = { supplier: party.code };
        // OWNER-SELF-TRUCK: الحقول اللي الفورم بيجمعها ومسكها الهاندلر (اسم المالك في الرخصة · حالة التوكيل
        //   المحسوبة هنا · مناطق التشغيل · مهمات الأمان) كانت **برضه** بتتسقط بصمت: مش في FIELDS، فقاعدة
        //   الحقول بترفضها لدور البوابة (كتابتها للإدارة). المالك كان بيسجّل عربية بلا مالك وبلا اسم رخصة.
        const _allow = FIELDS.concat(['license_owner_name', 'poa_state', 'work_areas', 'safety', 'supplier']);
        const { out } = ctx.prepare('trucks', Object.assign(bodyIn, _onTruck), actor, null, { source: 'تطبيق', allowFields: _allow });   // PORTAL-FAKE-STAFF-ROLE: القايمة الصريحة بتحمي
        let tl = null;
        if (hasTr) { const ID = require('./identity'); const k = ID.plateKey(tp); const ex = c.R.trailers.find(r => ID.plateKey(r.plate) === k);
          if (ex && ex.supplier !== party.code) throw require('./msgs').err('TRAILER_TAKEN_BY_SUPPLIER', { trailer: tp }, bad);
          if (ex) tl = { code: ex.code };
          else tl = ctx.prepare('trailers', { plate: tp, supplier: party.code, type: g('trailer_type'), len_m: g('trailer_len') || null, axles: g('trailer_axles') || null, license_exp: g('trailer_exp') || null }, actor, null, { source: 'تطبيق', allowFields: ['plate','supplier','type','len_m','axles','license_exp'] }).out; }
        const code = D.tx(() => { let tcode = tl && tl.code; if (tl && !tl.code) tcode = D.insert('trailers', tl, u.username); if (tcode) out.trailer = tcode; const cc = D.insert('trucks', out, u.username);
          // OWNER-SELF-TRUCK: عربية من غير صاحبها = سجل يتيم يضيع من حساب المالك ومايتلاقاش تاني. يضرب بدل ما يتسجل بصمت.
          { const _chk = D.db.prepare('SELECT owner1, supplier FROM trucks WHERE code=?').get(cc) || {};
            if (String(_chk.owner1 || '') !== party.code && String(_chk.supplier || '') !== party.code) throw bad('تعذر ربط العربية بحسابك — التسجيل اتلغى. جرّب تاني، ولو اتكرر كلّم الدعم.'); }
          D.audit(u.username, 'truck_create_portal', 'trucks', cc, { poa, trailer: tcode || null, areas: bodyIn.work_areas || null, kind }); return cc; });
        return send(res, 200, { code, poa_state: poa, poa_note: note }), true;
      }
      if (p[1] === 'drivers' && p[2] === 'invite' && (kind === 'supplier' || kind === 'owner')) {
        if ((kind === 'supplier' || (kind === 'owner' && x.perms.member === true)) && !x.perms.fleet) throw forbid('حسابك لا يملك صلاحية دعوة سائقين. تواصل مع الشخص المفوَّض في مؤسستك.');
        const q = String(b.target || b.driver || b.phone || '').trim(); if (!q) throw bad('اكتب كود السائق أو رقم موبايله');
        const OB = require('./onboard'); const ph = OB.phoneNorm(q);
        const d = c.R.drivers.find(dr => dr.code.toUpperCase() === q.toUpperCase() || (ph && OB.phoneNorm(dr.phone) === ph));
        if (!d) throw nf('السائق غير مسجّل. السائق يسجّل نفسه أولاً ثم أرسل له دعوة ربط.');
        if (!AP.isApproved(d) || d.status === STG.INACTIVE) throw bad('حساب السائق غير نشط أو بانتظار اعتماد الإدارة');
        if (D.db.prepare('SELECT 1 FROM driver_invites WHERE party=? AND driver=? AND status=?').get(party.code, d.code, require('./terms').T.PENDING_REPLY)) throw bad('توجد دعوة ربط مفتوحة لهذا السائق بالفعل');
        const note = String(b.note || '').trim().slice(0, 200) || null;
        const id = Number(D.db.prepare('INSERT INTO driver_invites(party,driver,status,note,created_at,created_by) VALUES(?,?,?,?,?,?)').run(party.code, d.code, require('./terms').T.PENDING_REPLY, note, D.now(), u.username).lastInsertRowid);
        D.audit(u.username, 'driver_invite', 'drivers', d.code, { party: party.code, id });
        const du = D.db.prepare("SELECT id FROM users WHERE role='driver' AND active=1 AND party=?").all(d.code).map(r => r.id);
        _notifyTyped(du, { title: 'دعوة ربط جديدة', body: `${party.name} بعت لك دعوة للربط مع أسطوله.`, url: '/driver/', tag: 'dinv-' + id }, 'drivers');
        return send(res, 200, { ok: true, id, driver: { code: d.code, name: d.name } }), true;
      }
      if (p[1] === 'links' && p[2] && p[3] && ['unlink', 'unlink-approve'].includes(p[3]) && (kind === 'supplier' || kind === 'owner')) {
        if ((kind === 'supplier' || (kind === 'owner' && x.perms.member === true)) && !x.perms.fleet) throw forbid('حسابك لا يملك صلاحية إدارة الأسطول. تواصل مع الشخص المفوَّض في مؤسستك.');
        const lk = D.db.prepare("SELECT * FROM driver_links WHERE id=? AND status='active'").get(+p[2]); if (!lk || !LK_MINE(c, party, kind)(c.maps.trk.get(lk.truck))) throw nf('الربط غير موجود');
        const open = D.db.prepare("SELECT * FROM driver_unlinks WHERE link=? AND status IN ('pending','admin_pending') ORDER BY id DESC LIMIT 1").get(lk.id);
        const busy = c.R.operations.some(o => o.driver === lk.driver && o.truck === lk.truck && K.ACTIVE.has(o.status));
        const NT = require('./notify'); const dr = c.maps.drv.get(lk.driver) || {}; const ids = lkDriverUsers(lk.driver); const plate = (c.maps.trk.get(lk.truck) || {}).head_plate || lk.truck;
        if (p[3] === 'unlink') {   // صاحب الشاحنة يطلب فك الربط
          if (open) throw bad('يوجد طلب فك مفتوح بالفعل على هذا الربط');
          const reason = String(b.reason || '').trim().slice(0, 200); if (!reason) throw bad('اكتب سبب الفك');
          const id = Number(D.db.prepare("INSERT INTO driver_unlinks(link,by_side,by_user,reason,status,admin_needed,created_at) VALUES(?,'party',?,?,'pending',?,?)").run(lk.id, u.username, reason, busy ? 1 : 0, D.now()).lastInsertRowid);
          D.audit(u.username, 'party_unlink_request', 'drivers', lk.driver, { link: lk.id, truck: lk.truck, admin_needed: busy ? 1 : 0 });
          if (busy) { const st = NT.staff(['admin', 'operations']); _notifyTyped(st, { title: 'طلب فك ربط أثناء رحلة جارية', body: `${party.name} طلب فك ربط ${dr.name || lk.driver} بالشاحنة ${plate} وفيه رحلة جارية.`, url: '/staff/#/drivers', tag: 'drvunlink-' + id }, 'drivers'); }
          else _notifyTyped(ids, { title: 'طلب فك ربط', body: `${party.name} طلب فك الربط بالشاحنة ${plate}: ${reason}`, url: '/driver/', tag: 'drvunlink-' + id }, 'drivers');
          return send(res, 200, { ok: true, id, admin_needed: busy ? 1 : 0 }), true;
        }
        if (!open || open.by_side !== 'driver') throw bad('لا يوجد طلب فك من السائق');
        if (open.admin_needed) { D.db.prepare("UPDATE driver_unlinks SET status='admin_pending', decided_by=?, decided_at=? WHERE id=?").run(u.username, D.now(), open.id); D.audit(u.username, 'party_unlink_agreed', 'drivers', lk.driver, { link: lk.id, waiting: 'admin' }); return send(res, 200, { ok: true, waiting: 'admin' }), true; }
        D.tx(() => { D.db.prepare("UPDATE driver_unlinks SET status='approved', decided_by=?, decided_at=? WHERE id=?").run(u.username, D.now(), open.id); D.db.prepare("UPDATE driver_links SET status='ended', ended_by=?, ended_at=?, end_reason=? WHERE id=?").run(u.username, D.now(), open.reason || 'فك الربط', lk.id); });
        D.audit(u.username, 'party_unlink_approved', 'drivers', lk.driver, { link: lk.id, truck: lk.truck });
        _notifyTyped(ids, { title: 'تم فك الربط', body: `الربط بالشاحنة ${plate} اتفك.`, url: '/driver/', tag: 'drvunlink-ok-' + open.id }, 'drivers');
        return send(res, 200, { ok: true, status: 'ended' }), true;
      }
      if (p[1] === 'links' && p[2] && p[3] && ['approve', 'reject'].includes(p[3]) && (kind === 'supplier' || kind === 'owner')) {
        if ((kind === 'supplier' || (kind === 'owner' && x.perms.member === true)) && !x.perms.fleet) throw forbid('حسابك لا يملك صلاحية إدارة الأسطول. تواصل مع الشخص المفوَّض في مؤسستك.');
        const r = D.db.prepare('SELECT * FROM driver_links WHERE id=?').get(+p[2]); if (!r) throw nf('الطلب غير موجود');
        const t = c.maps.trk.get(r.truck); if (!LK_MINE(c, party, kind)(t)) throw nf('الطلب غير موجود');
        if (r.status !== 'pending') throw bad('تم البتّ في الطلب بالفعل');
        const NT = require('./notify'); const now = D.now();
        if (p[3] === 'approve') {
          if (D.db.prepare("SELECT 1 FROM driver_links WHERE driver=? AND status='active' AND id<>?").get(r.driver, r.id)) throw bad('السائق مربوط بشاحنة أخرى الآن. يجب فكه أولًا.');
          if (D.db.prepare("SELECT 1 FROM driver_links WHERE truck=? AND status='active' AND id<>?").get(r.truck, r.id)) throw bad('الشاحنة مربوطة بسائق آخر بالفعل.');
          const others = D.db.prepare("SELECT * FROM driver_links WHERE truck=? AND status='pending' AND id<>?").all(r.truck, r.id);
          D.tx(() => {
            D.db.prepare("UPDATE driver_links SET status='active', decided_by=?, decided_at=? WHERE id=?").run(u.username, now, r.id);
            for (const o of others) D.db.prepare("UPDATE driver_links SET status='withdrawn', ended_by=?, ended_at=?, end_reason=? WHERE id=?").run(u.username, now, 'العربية أُخذت بسائق آخر', o.id);
          });
          D.audit(u.username, 'driver_link_approve', 'drivers', r.driver, { id: r.id, truck: r.truck, withdrawn: others.map(o => o.driver) });
          const plate = (c.maps.trk.get(r.truck) || {}).head_plate || r.truck;
          for (const o of others) { const ids = lkDriverUsers(o.driver); _notifyTyped(ids, { title: 'طلب ربطك اتسحب', body: `الشاحنة ${plate} أُخذت بسائق آخر. اختر شاحنة أخرى.`, url: '/driver/', tag: 'drvlink-wd-' + o.id }, 'drivers'); }
          const ids = lkDriverUsers(r.driver); _notifyTyped(ids, { title: 'تم قبول طلب الربط', body: `${party.name} وافق على ربطك بالشاحنة ${plate}.`, url: '/driver/', tag: 'drvlink-ok-' + r.id }, 'drivers');
          return send(res, 200, { ok: true, status: 'active', withdrawn: others.length }), true;
        }
        const reason = String(b.reason || '').trim().slice(0, 200); if (!reason) throw bad('اكتب سبب الرفض — يراه السائق في تاريخه');
        D.db.prepare("UPDATE driver_links SET status='ended', decided_by=?, decided_at=?, ended_by=?, ended_at=?, end_reason=? WHERE id=?").run(u.username, now, u.username, now, reason, r.id);
        D.audit(u.username, 'driver_link_reject', 'drivers', r.driver, { id: r.id, truck: r.truck, reason });
        const ids = lkDriverUsers(r.driver); _notifyTyped(ids, { title: 'طلب الربط اترفض', body: `${party.name}: ${reason}`, url: '/driver/', tag: 'drvlink-no-' + r.id }, 'drivers');
        return send(res, 200, { ok: true, status: 'ended' }), true;
      }
      if (p[1] === 'drivers' && !p[2] && (kind === 'supplier' || kind === 'owner')) {      // السائق يسجّل نفسه بنفسه فقط
        throw bad('السائق يسجّل نفسه بنفسه؛ أرسل دعوة ربط بكود السائق أو موبايله.');
      }
      throw nf();
    }
    if (method !== 'GET' && !(p[1] === 'driver' && (p[2] === 'docs' || !p[2]))) throw nf();   // p54h41: وضع السائق بيقبل POST
    if (p[1] === 'me' && !p[2] && method === 'GET') {   // 2026-12-06 (تليجرام 67758968): بيانات الحساب والأمان لصفحة الحساب في تطبيق العميل
      const mx = context(u); if (!mx) throw noParty();
      const ur = D.db.prepare('SELECT name,username,phone,email,last_login,totp_enabled FROM users WHERE id=?').get(u.id) || {};
      const sess = D.db.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id=? AND expires>?').get(u.id, Date.now()).c;
      // WP-01 (UJ-ORG-11): شاشة الدور النشط والصلاحيات — الأدوار المتاحة، الدور الشغال، وصلاحيات كل دور على نفس الحساب
      const PRm = require('./partyroles'); const _roles = (() => { try { return PRm.view(u).roles; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3695' }); return []; } })();
      const _raw = rawPerms(u);
      return send(res, 200, {
        profile: { name: ur.name || mx.p.name || '', username: ur.username || u.username, phone: ur.phone || mx.p.phone || '', email: ur.email || '', email_verified: !!ur.email_verified, address: mx.p.address || '', contact: mx.p.contact || '' },
        party: { name: mx.p.name, name_en: (mx.p.name_en || mx.p.name || ''), code: mx.p.code, kind: mx.kind, verified: String(mx.p.approval || '') === STG.APPROVED, approval: mx.p.approval || '' },
        roles: _roles,
        active_role: mx.role,
        active_party: mx.p.code,
        permissions: {
          role: mx.role, label: PRm.ROLE_LABELS[mx.role] || null, values: mx.perms,
          labels: PERM_LABELS, labels_i18n: (() => { try { const i = require('./i18n').permsI18n(); return Object.fromEntries(Object.keys(PERM_LABELS).map((k) => [k, { ar: PERM_LABELS[k], en: (i[k] || {}).en || PERM_LABELS[k] }])); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3705' }); return null; } })(),
          by_role: _roles.map((r) => ({ party: r.party, party_role: r.party_role, name: r.name, active: r.active, values: PRm.permsFor(r.party_role, _raw) })),
        },
        social: socialOf(mx.p),
        security: { last_login: ur.last_login || null, twofa: !!ur.totp_enabled, sessions: sess }
      }), true;
    }
    if (p[1] === 'sessions' && !p[2] && method === 'GET') {   // 2026-12-06: أجهزة العميل — جلسات صاحب الحساب نفسه بس، بنفس محرك devices
      const DV = require('./devices');
      return send(res, 200, DV.list(u.id, u.token)), true;
    }
    if (p[1] === 'export' && !p[2] && method === 'GET') {   // 2026-12-06: تصدير بياناتي — ملف JSON فيه بيانات الطرف وطلباته ومستنداته
      const x = context(u); if (!x) throw noParty();
      const ur = D.db.prepare('SELECT username,name,phone,email,last_login,created_at FROM users WHERE id=?').get(u.id) || {};
      const ops = mineOps(x.c, x.p.code, x.kind).map(o => Object.assign({ code: o.code, date: o.date, from: o.from_place, to: o.to_place, status: o.status, cargo: o.cargo, tons: o.tons, trucks: o.trucks_needed }, x.perms.accounts ? { price: o.price ?? null, currency: o.currency || K.BASE } : {}));
      const docs = D.db.prepare("SELECT id,kind,name,size,created_at FROM attachments WHERE entity='parties' AND ref_code=? ORDER BY id").all(x.p.code).map(a => ({ name: a.name, kind: a.kind, kind_i18n: kindI18n(a.kind), size: a.size, at: a.created_at }));
      const out = { exported_at: D.now(), party: { code: x.p.code, name: x.p.name, name_en: (x.p.name_en || x.p.name || ''), type: x.p.type, address: x.p.address || '', contact: x.p.contact || '' },
        account: { username: ur.username || u.username, name: ur.name || '', phone: ur.phone || '', email: ur.email || '', email_verified: !!ur.email_verified, last_login: ur.last_login || null, joined_at: ur.created_at || null },
        requests: ops, documents: docs };
      D.audit(u.username, 'portal_export', 'parties', x.p.code, { requests: ops.length, docs: docs.length });
      const body = Buffer.from(JSON.stringify(out, null, 1), 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Content-Disposition': `attachment; filename="diziel-data-${encodeURIComponent(x.p.code)}-${D.now().slice(0, 10)}.json"`, 'Cache-Control': 'private, no-store' });
      res.end(body); return true;
    }
    if (p[1] === 'home') { const _q = (() => { try { return new URL(req.url, 'http://x').searchParams; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3729' }); return null; } })(); const h = home(u, _q); if (!h) throw noParty();
      // INSTALMENTS-PER-ENTITY-FLAG: الواجهة تعرف المفتاح من غير طلب زيادة — التبويب مقفول افتراضيًا
      try { h.installments_per_entity = require('./installments').cfg().perEntity === true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3731' }); h.installments_per_entity = false; }
      // 2651 CLIENT-NOTIF-ONLY-FOR-GAPS: النواقص والمستنيات بتتبعت **إشعار في الجرس** عند فتح الرئيسية.
      // مفيش كارت ولا تاب ليها — الحساب حي والمنع من التكرار جوه sweep.
      try { if (h.kind === 'client' && h.party && h.party.code) require('./notifbell').sweep(h.party.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3734' });}
      return send(res, 200, h), true; }
    if (p[1] === 'links' && (p[3] !== 'file')) {
      const gx = context(u); if (!gx) throw noParty(); const gc = gx.c, gp = gx.p, gk = gx.kind;
      if (gk !== 'supplier' && gk !== 'owner') throw forbid('طلبات الربط لأصحاب الشاحنات فقط');
      if ((gk === 'supplier' || (gk === 'owner' && gx.perms.member === true)) && !gx.perms.fleet) throw forbid('حسابك لا يملك صلاحية إدارة الأسطول. تواصل مع الشخص المفوَّض في مؤسستك.');
      if (p[2]) {
        const r = D.db.prepare('SELECT * FROM driver_links WHERE id=?').get(+p[2]); if (!r || !LK_MINE(gc, gp, gk)(gc.maps.trk.get(r.truck))) throw nf('الطلب غير موجود');
        const dr = gc.maps.drv.get(r.driver) || {}; const IMG = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];
        const files = D.db.prepare('SELECT id,kind,name,mime,size,created_at FROM attachments WHERE entity=? AND ref_code=? ORDER BY id DESC').all('drivers', r.driver).filter(a => IMG.includes(String(a.name || '').toLowerCase().slice(-4)) || IMG.includes(String(a.name || '').toLowerCase().slice(-5)));
        D.audit(u.username, 'driver_docs_view', 'drivers', r.driver, { link: r.id });
        return send(res, 200, { link: lkView(gc, r), driver: Object.assign({ code: dr.code, name: maskName(dr.name), phone_available: !!dr.phone, license_no: dr.license_no || '', license_exp: dr.license_exp || null, license_status: dr.license_status || '', address: dr.address || '' }, lkDocs(gc, r).driver), truck: Object.assign({ code: r.truck, head_plate: (gc.maps.trk.get(r.truck) || {}).head_plate || '' }, lkDocs(gc, r).truck), files: files.map(a => ({ id: a.id, kind: a.kind, name: a.name, mime: a.mime })) }), true;
      }
      const mine = LK_MINE(gc, gp, gk); const rows = D.db.prepare("SELECT * FROM driver_links ORDER BY id DESC LIMIT 300").all().filter(r => mine(gc.maps.trk.get(r.truck)));
      const pick = (st) => rows.filter(r => st.includes(r.status)).map(r => lkView(gc, r));
      return send(res, 200, { pending: pick(['pending']), active: pick(['active']), history: pick(['ended', 'withdrawn']).slice(0, 30) }), true;
    }
    if (p[1] === 'expenses' && p[2] && p[3] === 'file' && p[4]) {   // فاتورة مصروف — لصاحب العربية بس
      const fx = context(u); if (!fx) throw noParty();
      if ((fx.kind === 'supplier' || (fx.kind === 'owner' && fx.perms.member === true)) && !fx.perms.fleet) throw forbid('حسابك لا يملك صلاحية الأسطول.');
      const ex = D.db.prepare('SELECT * FROM expenses WHERE 1=1' + D.noTest('expenses') + ' AND code=?').get(String(p[2]).toUpperCase()); if (!ex) throw nf('المصروف غير موجود');
      const tk = ex.truck ? fx.c.maps.trk.get(ex.truck) : null; if (!tk) throw nf('العربية غير موجودة');
      const mineT = fx.kind === 'supplier' ? tk.supplier === fx.p.code : require('./linking').ownsTruck(tk.code, fx.p.code);
      if (!mineT) throw nf('المصروف غير موجود');
      const a = D.db.prepare('SELECT * FROM attachments WHERE id=? AND entity=? AND ref_code=?').get(+p[4], 'expenses', ex.code); if (!a) throw nf('المرفق غير موجود');
      const path = require('path'), fs = require('fs'); const full = path.join(D.DATA_DIR, 'files', a.stored); if (!fs.existsSync(full)) throw nf('الملف غير موجود على السيرفر');
      const ext = path.extname(a.name).toLowerCase(); const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf' };
      res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': fs.statSync(full).size, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.name)}`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
      fs.createReadStream(full).pipe(res); return true;
    }
    if (p[1] === 'drivers' && p[2] && !p[3]) {   // ملف السواق عند صاحب العربية (2026-12-08)
      const gx = context(u); if (!gx) throw noParty();
      if (gx.kind !== 'supplier' && gx.kind !== 'owner') throw forbid('ملف السواق لأصحاب العربيات فقط');
      const gcode = String(p[2]).toUpperCase(); const d = gx.c.R.drivers.find(r => r.code === gcode); if (!d) throw nf('السائق غير موجود');
      const mine = (gx.c.maps.supDrivers.get(gx.p.code) || new Set()).has(d.code) || !!D.db.prepare('SELECT 1 FROM driver_invites WHERE party=? AND driver=?').get(gx.p.code, d.code) || !!D.db.prepare("SELECT 1 FROM driver_links WHERE party=? AND driver=?").get(gx.p.code, d.code);
      if (!mine) throw nf('السواق غير موجود');
      const docs = D.db.prepare('SELECT id,kind,name,mime,size,created_at FROM attachments WHERE entity=? AND ref_code=? ORDER BY id DESC').all('drivers', d.code);
      const lk = D.db.prepare("SELECT * FROM driver_links WHERE driver=? AND status='active'").get(d.code) || null;
      const tk = lk ? gx.c.maps.trk.get(lk.truck) : null;
      const trips = driverTrips(gx.c, d.code).slice(0, 10).map(o => ({ code: o.code, date: o.date, from: o.from_place || '', to: o.to_place || '', status: o.status || '' }));
      const hist = D.db.prepare("SELECT * FROM driver_links WHERE driver=? AND status IN ('ended','withdrawn') ORDER BY id DESC LIMIT 10").all(d.code).map(r2 => ({ truck: r2.truck, ended_at: r2.ended_at || r2.requested_at || null, reason: r2.end_reason || '' }));
      const gxMine = require('./linking').ownerTruckSet(gx.p.code); const trucks = gx.c.R.trucks.filter(t => (gx.kind === 'supplier' ? t.supplier === gx.p.code : gxMine.has(t.code)) && AP.isApproved(t)).map(t => ({ code: t.code, plate: t.head_plate || t.code }));
      return send(res, 200, { events: require('./pflow').listFor({ driver: d.code, limit: 20 }), driver: { code: d.code, name: d.name, phone_available: !!d.phone, license_no: d.license_no || '', license_exp: d.license_exp || null, license_status: d.license_status || '', status: d.status, approval: d.approval, approval_note: d.approval_note || '' }, docs: docs.map(a => ({ id: a.id, kind: a.kind || '', name: a.name || '', created_at: a.created_at })), truck: tk ? { code: tk.code, plate: tk.head_plate || tk.code, type: tk.type || '' } : null, link: lk ? { id: lk.id, since: lk.decided_at || lk.requested_at || null } : null, trips, history: hist, trucks }), true;
    }
    if (p[1] === 'drivers' && p[2] && p[3] === 'file' && p[4]) {   // مستند سواق لصاحب العربية
      const fx = context(u); if (!fx) throw noParty();
      if (fx.kind !== 'supplier' && fx.kind !== 'owner') throw forbid('مستندات السواق لأصحاب العربيات فقط');
      const dcode = String(p[2]).toUpperCase();
      const mine = (fx.c.maps.supDrivers.get(fx.p.code) || new Set()).has(dcode) || !!D.db.prepare('SELECT 1 FROM driver_invites WHERE party=? AND driver=?').get(fx.p.code, dcode) || !!D.db.prepare("SELECT 1 FROM driver_links WHERE party=? AND driver=?").get(fx.p.code, dcode);
      if (!mine) throw nf('السواق غير موجود');
      const a = D.db.prepare('SELECT * FROM attachments WHERE id=? AND entity=? AND ref_code=?').get(+p[4], 'drivers', dcode); if (!a) throw nf('المرفق غير موجود');
      const path = require('path'), fs = require('fs'); const full = path.join(D.DATA_DIR, 'files', a.stored); if (!fs.existsSync(full)) throw nf('الملف غير موجود على السيرفر');
      const ext = path.extname(a.name).toLowerCase(); const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf' };
      res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': fs.statSync(full).size, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.name)}`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
      fs.createReadStream(full).pipe(res); return true;
    }
    // سجل العربية: كل الأحداث التي نزلت عليها (قبول/رفض/إقفال)
    if (p[1] === 'trucks' && p[2] && p[3] === 'record') {
      const rx = context(u); if (!rx) throw noParty();
      const rk = rx.c.maps.trk.get(String(p[2]).toUpperCase()); if (!rk) throw nf('العربية غير موجودة');
      const mineR = rx.kind === 'supplier' ? rk.supplier === rx.p.code : require('./linking').ownsTruck(rk.code, rx.p.code);
      if (!mineR) throw nf('العربية غير موجودة');
      return send(res, 200, { ok: true, truck: rk.code, plate: rk.head_plate || '', events: require('./pflow').listFor({ truck: rk.code, limit: 50 }) }), true;
    }
    if (p[1] === 'trucks' && p[2] && p[3] === 'file' && p[4]) {   // مستند عربية لصاحبها (2026-12-08)
      const fx = context(u); if (!fx) throw noParty();
      if ((fx.kind === 'supplier' || (fx.kind === 'owner' && fx.perms.member === true)) && !fx.perms.fleet) throw forbid('حسابك لا يملك صلاحية الأسطول.');
      const tk = fx.c.maps.trk.get(String(p[2]).toUpperCase()); if (!tk) throw nf('العربية غير موجودة');
      const mineT = fx.kind === 'supplier' ? tk.supplier === fx.p.code : require('./linking').ownsTruck(tk.code, fx.p.code);
      if (!mineT) throw nf('العربية غير موجودة');
      const a = D.db.prepare('SELECT * FROM attachments WHERE id=? AND entity=? AND ref_code=?').get(+p[4], 'trucks', tk.code); if (!a) throw nf('المرفق غير موجود');
      const path = require('path'), fs = require('fs'); const full = path.join(D.DATA_DIR, 'files', a.stored); if (!fs.existsSync(full)) throw nf('الملف غير موجود على السيرفر');
      D.audit(u.username, 'truck_docs_view', 'trucks', tk.code, { attachment: a.id, kind: a.kind });
      const ext = path.extname(a.name).toLowerCase(); const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf' };
      res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': fs.statSync(full).size, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.name)}`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'" });
      fs.createReadStream(full).pipe(res); return true;
    }
    if (p[1] === 'links' && p[2] && p[3] === 'file' && p[4]) {   // صورة مرفق للسائق — للمراجعة قبل الموافقة بس، وبتتسجل في الأوديت
      const fx = context(u); if (!fx) throw noParty();
      if ((fx.kind === 'supplier' || (fx.kind === 'owner' && fx.perms.member === true)) && !fx.perms.fleet) throw forbid('حسابك لا يملك صلاحية إدارة الأسطول.');
      const r = D.db.prepare('SELECT * FROM driver_links WHERE id=?').get(+p[2]); if (!r || !LK_MINE(fx.c, fx.p, fx.kind)(fx.c.maps.trk.get(r.truck))) throw nf('الطلب غير موجود');
      const a = D.db.prepare('SELECT * FROM attachments WHERE id=? AND entity=? AND ref_code=?').get(+p[4], 'drivers', r.driver); if (!a) throw nf('المرفق غير موجود');
      const path = require('path'), fs = require('fs'); const full = path.join(D.DATA_DIR, 'files', a.stored); if (!fs.existsSync(full)) throw nf('الملف غير موجود على السيرفر');
      D.audit(u.username, 'driver_docs_view', 'drivers', r.driver, { link: r.id, attachment: a.id, kind: a.kind });
      const ext = path.extname(a.name).toLowerCase(); const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf' };
      res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': fs.statSync(full).size, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(a.name)}`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'" });
      fs.createReadStream(full).pipe(res); return true;
    }
    if (p[1] === 'contact' && p[2] === 'wa' && p[3]) {   // لينك واتساب للسائق: يُولَّد في السيرفر بعد التحقق، والرقم لا يصل للواجهة
      const x = context(u); if (!x) throw noParty();
      if (x.kind !== 'client') throw forbid('الواتساب مع السواق من بوابة العميل فقط');
      const o = mineOps(x.c, x.p.code, x.kind).find(r => r.code === p[3]); if (!o) throw nf('الرحلة غير موجودة');
      if (!contactOpen(o)) throw forbid('التواصل يفتح بعد بداية الرحلة');
      const dr = x.c.maps.drv.get(o.driver); const S = D.getSettings(); const dcode = (dr && dr.driver_code) || o.driver || '';
      const cn0 = String(S.company_contact_number || S.company_phone || S.emergency_whatsapp || '').replace(/\D/g, ''); const cn = cn0.startsWith('0') ? '2' + cn0 : cn0;   // صيغة دولية لواتساب
      const href = waHref(cn, 'استفسار عن الشحنة ' + o.code + (dcode ? ' — السواق ' + dcode : ''));
      if (!href) throw nf('رقم الشركة غير مسجل في الإعدادات');
      D.audit(u.username, 'contact_wa_open', 'operations', o.code, {});
      res.writeHead(302, { Location: href, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }); return res.end();
    }
    // 1718 FM-12: طلب النقل الأونلاين في ٣ خطوات — الحالة محفوظة على الخادم
    if (p[1] === 'request' && p[2] === 'steps' && !p[3] && method === 'GET') {
      const _xs = context(u); if (!_xs) throw noParty();
      return send(res, 200, require('./reqsteps').state(_xs.p.code)), true;
    }
    // 2663 CLIENT-TENDERS-TAB: مناقصات العميل (قراءة) — تحت «طلب جديد»
    // «طلب بحث عن عربيات» (الخيار أ — ٢٨ ديسمبر ٢٠٢٦): العميل بيطلب بحث، مفيش عربيات ولا أسعار موردين.
    if (p[1] === 'search-requests' && !p[2] && method === 'GET') {
      const _xs = context(u); if (!_xs) throw noParty();
      if (_xs.kind !== 'client' && _xs.kind !== 'agent') throw forbid('طلب البحث من حساب العميل أو الوكيل فقط');
      return send(res, 200, require('./clientsearch').listFor(_xs.p.code)), true;
    }
    if (p[1] === 'tenders' && !p[2] && method === 'GET') {
      const _xt = context(u); if (!_xt) throw noParty();
      if (_xt.kind !== 'client' && _xt.kind !== 'agent' && _xt.kind !== 'owner') throw forbid('المناقصات من حساب العميل أو الوكيل أو المالك فقط');
      return send(res, 200, require('./clienttenders').listFor(_xt.p.code, { accounts: !!(_xt.perms && _xt.perms.accounts) })), true;
    }
    if (p[1] === 'tenders' && p[2] && method === 'GET') {
      const _xt2 = context(u); if (!_xt2) throw noParty();
      if (_xt2.kind !== 'client' && _xt2.kind !== 'agent' && _xt2.kind !== 'owner') throw forbid('المناقصات من حساب العميل أو الوكيل أو المالك فقط');
      const _c = require('./clienttenders').cardFor(_xt2.p.code, p[2]);
      if (!_c) throw nf('المناقصة غير موجودة');   // مناقصة مش بتاعته = نفس رد غير الموجود
      return send(res, 200, _c), true;
    }
    // 2638 CLIENT-DATA-IMPORT: أنواع الاستيراد المتاحة (مرجعية بس)
    if (p[1] === 'import' && !p[2] && method === 'GET') { const _xi = context(u); if (!_xi) throw noParty(); if (!REQ_ACCT(_xi)) throw forbid('الاستيراد من حساب العميل أو الوكيل أو المالك فقط'); return send(res, 200, { kinds: require('./clientimport').kinds() }), true; }
    if (p[1] === 'shipment' && p[2]) { const s = oneShipment(u, p[2]); if (!s) throw nf('الرحلة غير موجودة'); return send(res, 200, s), true; }
    if (p[1] === 'order' && p[2]) { const o = orderView(u, p[2]); if (!o) throw nf('الطلب غير موجود'); return send(res, 200, o), true; }
    if (p[1] === 'team') { const x = context(u); if (!x) throw nf(); if (!x.perms.owner && !x.perms.team_manage) throw forbid('إدارة موظفي المؤسسة لصاحب الحساب أو مدير الفريق اللي عيّنه');
      const keys = permKeysFor(x.kind).filter(k => k !== 'owner' && (!['accounts', 'driver_phone', 'map'].includes(k) || x.perms[k]));
      const rows = D.db.prepare('SELECT * FROM users WHERE role=? AND party=? ORDER BY id').all(ROLE, x.p.code).filter(r => rawPerms(r).member === true);
      return send(res, 200, { members: rows.map(r => Object.assign(accRow(r), { rejected: rawPerms(r).rejected === true, pay_methods: Array.isArray(rawPerms(r).pay_methods) ? rawPerms(r).pay_methods : null })), labels: Object.fromEntries(keys.map(k => [k, PERM_LABELS[k]])), pay_methods: payMethodsFor(u), max: MAX_TEAM, roles: OT.rolesView(), org_labels: OT.LABELS }), true; }
    if (require('./reqquote').serve(p, method, { u, b: (typeof b !== 'undefined' ? b : null), res, send, bad, nf, forbid, context })) return true;   /* reqquote-get */
    if (p[1] === 'contracts' && !p[2]) {   // 2026-12-07 (قرار محمد): عقود العميل (مفتوح / طويل)
      const kx = context(u); if (!kx) throw noParty();
      if (kx.kind !== 'client') throw forbid('العقود للعملاء فقط');
      return send(res, 200, { contracts: contractsOf(kx.p.code) }), true;
    }
    if (p[1] === 'contracts' && p[2] && p[3] === 'clauses') {   // 2026-12-07: مراجعة العميل لبنود العقد بند بند
      const kc = context(u); if (!kc) throw noParty();
      if (kc.kind !== 'client') throw forbid('العقود للعملاء فقط');
      const cid = Math.trunc(+p[2]);
      const c = D.db.prepare('SELECT * FROM client_contracts WHERE id=? AND party_code=?').get(cid, kc.p.code);
      if (!c) throw nf('العقد غير موجود');
      const TP = require('./ctrtpl');
      if (method === 'GET') {
        let votes = []; try { votes = JSON.parse(c.clause_votes || '[]') || []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3880' }); votes = []; }
        return send(res, 200, { id: c.id, status: c.status, template: TP.templateFor(c), votes }), true;
      }
      if (method === 'POST') {
        if (!['بانتظار العميل', 'متسعّر'].includes(String(c.status))) throw bad('العقد ليس في مرحلة مراجعة البنود');
        const b = await readBody(req);
        const tpl = TP.templateFor(c);
        const given = Array.isArray(b.votes) ? b.votes : [];
        const byId = {}; given.forEach((v) => { if (v && v.id != null) byId[String(v.id)] = v; });
        const out = [];
        for (const cl of tpl.terms) {
          const v = byId[cl.id];
          if (!v) throw bad('حدد موقفك من كل بند: ' + cl.title);
          const dec = v.decision === 'change' ? 'change' : (v.decision === 'ok' ? 'ok' : null);
          if (!dec) throw bad('اختيار غير صحيح لبند: ' + cl.title);
          const reason = String(v.reason || '').trim();
          if (dec === 'change' && reason.length < 10) throw bad('سبب طلب التعديل إلزامي (١٠ أحرف على الأقل): ' + cl.title);
          out.push({ id: cl.id, title: cl.title, text: cl.text, decision: dec, reason: dec === 'change' ? reason.slice(0, 500) : '', status: dec === 'change' ? 'pending' : 'accepted', admin_reason: '', at: D.now(), by: u.username });
        }
        const changes = out.filter((x) => x.decision === 'change').length;
        const st = changes ? 'بانتظار الإدارة' : 'معتمد';
        D.db.prepare('UPDATE client_contracts SET clause_votes=?, status=?, clause_at=? WHERE id=?').run(JSON.stringify(out), st, D.now(), c.id);
        D.audit(u.username, 'contract_clauses_review', 'client_contracts', String(c.id), { changes, status: st });
        if (changes) { try { const NTc = require('./notify'); _notifyTyped(NTc.staffExact(['sales', 'admin', 'executive']), { title: 'طلب تعديل بنود عقد #' + c.id, body: `${kc.p.name}: ${changes} بند مطلوب تعديله`, url: '/staff/#/contracts', tag: 'contract-' + c.id }, 'contract'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3903' });} }
        return send(res, 200, { ok: true, status: st, votes: out }), true;
      }
    }
    if (p[1] === 'addresses' && !p[2]) {   // placesbook8-addr-get: من الدفتر الواحد
      const ax = context(u); if (!ax) throw noParty();
      return send(res, 200, { addresses: clientAddrs(ax.p.code) }), true;
    }
    if (p[1] === 'addresses' && !p[2]) {   // 2026-12-09: عناوين محفوظة
      const ax = context(u); if (!ax) throw noParty();
      return send(res, 200, { addresses: clientAddrs(ax.p.code) }), true;
    }
    if (p[1] === 'pay-methods' && !p[2]) {   // 2026-12-09: طرق دفع محفوظة
      const qx = context(u); if (!qx) throw noParty();
      return send(res, 200, { methods: clientPayMethods(qx.p.code) }), true;
    }
    if (p[1] === 'social-checks' && !p[2]) {   // 2026-12-09: حالة توثيق صفحات التواصل
      const sx = context(u); if (!sx) throw noParty();
      return send(res, 200, { checks: clientSocialChecks(sx.p.code) }), true;
    }
    if (p[1] === 'places' && p[2] === 'search') {   // PLACES-BOOK-CODE: بحث العميل في أماكن ديزل المسجّلة — بيرجّع الكود مع الاسم
      const sx = context(u); if (!sx) throw noParty();
      if (sx.kind !== 'client' && sx.kind !== 'owner') throw forbid('البحث في الأماكن للعملاء وأصحاب العربيات فقط');
      const qs0 = String(url.searchParams.get('q') || '').trim().slice(0, 60);
      let rows = [];
      try {
        const like = '%' + qs0.replace(/[%_]/g, '') + '%';
        rows = qs0
          ? D.db.prepare("SELECT code,name,name_en,addr_desc,region,lat,lng FROM places WHERE COALESCE(active,1)=1 AND (name LIKE ? OR COALESCE(name_en,'') LIKE ? OR COALESCE(addr_desc,'') LIKE ? OR COALESCE(region,'') LIKE ?) ORDER BY name LIMIT 20").all(like, like, like, like)
          : D.db.prepare("SELECT code,name,name_en,addr_desc,region,lat,lng FROM places WHERE COALESCE(active,1)=1 ORDER BY name LIMIT 20").all();
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:places-search' }); rows = []; }
      return send(res, 200, { places: rows.map((r) => ({ code: r.code, name: r.name || '', name_en: r.name_en || '', addr: r.addr_desc || '', region: r.region || '', lat: r.lat, lng: r.lng })) }), true;
    }
    if (p[1] === 'book' && !p[2]) {   // placesbook8: الدفتر الواحد
      const bx8 = context(u); if (!bx8) throw noParty();
      if (bx8.kind !== 'client' && bx8.kind !== 'owner') throw forbid('دفتر الأماكن والعناوين للعملاء وأصحاب العربيات فقط');
      return send(res, 200, { items: clientBook(bx8.p.code) }), true;
    }
    if (p[1] === 'places' && !p[2]) {   // 2026-12-07 (قرار محمد): دفتر أماكني
      const px = context(u); if (!px) throw noParty();
      if (px.kind !== 'client' && px.kind !== 'owner') throw forbid('أماكني للعملاء وأصحاب العربيات فقط');
      return send(res, 200, { places: clientPlaces(px.p.code) }), true;
    }
    if (p[1] === 'cargo-types' && !p[2]) {   // 2026-12-07: أنواع البضاعة التي كتبها العميل بنفسه
      const cx2 = context(u); if (!cx2) throw noParty();
      if (cx2.kind !== 'client' && cx2.kind !== 'owner') throw forbid('أنواع البضاعة المحفوظة للعملاء وأصحاب العربيات فقط');
      return send(res, 200, { custom: clientCargoTypes(cx2.p.code) }), true;
    }
    if (p[1] === 'projects' && !p[2]) {   // WP-06 (2026-12-20): مشاريع العميل — قايمة بملخص كل مشروع (مكان + أدوار + نقلات + فلوس + تقدم)
      const x = context(u); if (!x) throw nf(); if (x.kind !== 'client') throw nf();
      const sc = projectScopeOf(u); const PA = require('./projagg');
      const rows = D.db.prepare('SELECT * FROM projects WHERE UPPER(COALESCE(client,\'\'))=UPPER(?) AND COALESCE(internal,?)<>? ORDER BY COALESCE(due,\'\') , id').all(x.p.code, require('./terms').T.NO, 'نعم');   // مشاريع داخلية مش بتظهر للعميل
      const list = rows.filter(r => inProj(sc, r.code)).map((r) => { const mp = memberPermsOf(u, r.code); const _m = !!x.perms.accounts && (!mp || mp.has('money')); const _t = (!mp || mp.has('tasks')); const sum0 = PA.summary(x.c, r, { money: _m, tasks: _t }); if (mp && !mp.has('trips')) { sum0.trips = { total: 0, active: 0, delivered: 0, open: 0, pct: 0 }; sum0.progress_pct = 0; } return Object.assign(sum0, { updated_at: r.updated_at || r.created_at || null, can_manage: !!x.perms.owner, perms: mp ? [...mp] : null }); });
      return send(res, 200, { projects: list, can_create: !!x.perms.owner, scoped: !!sc }), true;
    }
    if (p[1] === 'projects' && p[2] && !p[3]) {   // WP-06: تفاصيل مشروع — نقلاته وفلوسه وتقدمه (معزول على عميل الطرف)
      const x = context(u); if (!x) throw nf(); if (x.kind !== 'client') throw nf();
      const row = D.db.prepare('SELECT * FROM projects WHERE code=? AND UPPER(COALESCE(client,\'\'))=UPPER(?) AND COALESCE(internal,?)<>?').get(String(p[2]), x.p.code, require('./terms').T.NO, 'نعم');
      if (!row) throw nf('المشروع مش موجود على حسابك');   // عزل: مشروع عميل تاني = مش موجود
      const sc = projectScopeOf(u); if (sc && !inProj(sc, row.code)) throw forbid('المشروع ده مش ضمن مشاريعك');
      const PA = require('./projagg'); const mp = memberPermsOf(u, row.code); const canTrips = !mp || mp.has('trips'), canMoney = !!x.perms.accounts && (!mp || mp.has('money')), canTasks = !mp || mp.has('tasks');
      const sum = PA.summary(x.c, row, { money: canMoney, tasks: canTasks });
      const trips = canTrips ? PA.opsOf(x.c, row.code).slice(0, 100).map(o => shipment(x.c, o, x.kind, x.perms)) : [];
      // بند ٢١٢: نفس المسار بيرجع شكل التفاصيل القديم كمان (project + operations + operations_count)
      // عشان الشاشات والاختبارات القديمة تفضل شغالة مع شكل WP-06 الجديد — إضافة مش استبدال.
      const legacyOps = canTrips ? PA.opsOf(x.c, row.code).map((o) => ({ code: o.code, status: o.status || '', date: o.delivery_date || o.start_date || null, from_place: o.from_place || '', to_place: o.to_place || '' })) : [];
      return send(res, 200, Object.assign(sum, {
        project: { code: row.code, name: row.name, status: row.status || 'نشط', due: row.due || null, details: row.details || '', created_at: row.created_at || null, updated_at: row.updated_at || row.created_at || null },
        operations: legacyOps, operations_count: legacyOps.length, can_create: !!x.perms.owner,
        trips_list: trips, team: x.perms.owner ? projectTeam(row.code, x.p.code) : null, can_manage: !!x.perms.owner, perms: mp ? [...mp] : null })), true;
    }
    if (p[1] === 'projects' && p[2] && p[3] === 'team' && !p[4]) {   // WP-06: فريق المشروع وصلاحيات الموظفين عليه
      const x = context(u); if (!x) throw nf(); if (x.kind !== 'client') throw nf();
      if (!x.perms.owner && !x.perms.team_manage) throw forbid('إدارة فريق المشروع لصاحب الحساب أو مدير الفريق اللي عيّنه');
      const row = D.db.prepare("SELECT code FROM projects WHERE code=? AND UPPER(COALESCE(client,''))=UPPER(?)").get(String(p[2]), x.p.code);
      if (!row) throw nf('المشروع مش موجود على حسابك');
      const L = (D.getSettings().lists || {});
      return send(res, 200, { team: projectTeam(row.code), members: portalMembers(x.p.code), roles: (L.project_roles || M.FIXED.project_roles), perms: (L.project_member_perms || M.FIXED.project_member_perms) }), true;
    }
    // بند «رادار» (٢٠٢٦-١٢-١٨): شاحنات قريبة من العميل — إتاحة = نبضة موقع أقل من ١٠ دقايق + مفيش نقلة مفتوحة.
    if (p[1] === 'trucks' && p[2] === 'nearby' && !p[3] && method === 'GET') {
      const xr = context(u); if (!xr) throw noParty();
      if (xr.kind !== 'client') throw forbid('الرادار لحساب العميل فقط');
      // RADAR-INSIDE-REQUEST (قرار محمد ٢٨ ديسمبر ٢٠٢٦ — رسالة 282580503: «إما يفتح طلب فقط»):
      // الرادار بيشتغل **جوه إنشاء الطلب** بس. من غير طلب مفتوح/مسودة على حساب العميل ده ⇒ ٤٠٣.
      // ده استثناء محدود على قرار ١٩ ديسمبر، مش إلغاء له: بره الطلب الرادار مقفول زي ما هو.
      const _openReq = (() => {
        try {
          const CLOSED = [STG.OFFER_AGREED, 'مرفوض', 'ملغي', 'ملغى', 'منتهي', 'مقفول'];
          const r = D.db.prepare("SELECT code FROM offers WHERE client=? AND ifnull(status,'') NOT IN (" + CLOSED.map(() => '?').join(',') + ") ORDER BY id DESC LIMIT 1").get(String(xr.p.code), ...CLOSED);
          return r ? String(r.code) : null;
        } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3981' }); return null; }
      })();
      if (!_openReq) { const e = forbid('الرادار بيفتح جوه طلب جديد بس — ابدأ طلب الأول وحدد المسار.'); e.code = 'RADAR_NEEDS_REQUEST'; throw e; }
      const q = new URL(req.url, 'https://x').searchParams;
      const rawLat = q.get('lat'), rawLng = q.get('lng');
      const lat = Number(rawLat), lng = Number(rawLng);
      if (rawLat == null || rawLng == null || String(rawLat).trim() === '' || String(rawLng).trim() === '' || !isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw bad('حدد موقعك (lat/lng) صح');
      const tons = Number(q.get('tons')) || 0;
      const FRESH = 10 * 60 * 1000;
      const OPEN_ST = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
      const now = Date.now();
      const hav = (a, b, c, d) => { const R = 6371, t = (x) => x * Math.PI / 180; const dLat = t(c - a), dLng = t(d - b); const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a)) * Math.cos(t(c)) * Math.sin(dLng / 2) ** 2; return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10; };
      const openTrucks = new Set();
      try { for (const r of D.db.prepare("SELECT DISTINCT truck FROM operations WHERE truck IS NOT NULL AND status IN (" + OPEN_ST.map(() => '?').join(',') + ") AND CAST(ifnull(is_test,'0') AS INTEGER)=0").all(...OPEN_ST)) openTrucks.add(String(r.truck)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3994' });}
      const userOfDriver = (drv) => {
        try { const d = D.db.prepare('SELECT user_id FROM drivers WHERE code=?').get(String(drv)); if (d && d.user_id) return Number(d.user_id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3996' });}
        try { const r = D.db.prepare("SELECT id FROM users WHERE role='driver' AND party=? AND active=1").get(String(drv)); if (r) return Number(r.id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:3997' });}
        return null;
      };
      let trucks = [];
      try { trucks = D.db.prepare("SELECT * FROM trucks WHERE CAST(ifnull(is_test,'0') AS INTEGER)=0").all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4001' }); trucks = []; }
      const out = [];
      for (const t of trucks) {
        if (openTrucks.has(String(t.code))) continue;
        let drv = '';
        try { const r = D.db.prepare("SELECT driver FROM driver_links WHERE truck=? AND status='active' LIMIT 1").get(String(t.code)); if (r) drv = String(r.driver || ''); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4006' });}
        if (!drv) continue;
        const uid = userOfDriver(drv); if (!uid) continue;
        let devLoc = null; try { devLoc = D.db.prepare('SELECT lat,lng,ts AS at FROM device_locs WHERE user_id=? ORDER BY id DESC LIMIT 1').get(uid); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4009' });}
        let tpLoc = null; try { tpLoc = D.db.prepare('SELECT lat,lng,ts FROM truck_positions WHERE truck=?').get(String(t.code)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4010' });}   // DEF-RADAR-01
        const loc = radarFresh(devLoc, tpLoc);
        if (!loc) continue;
        const at = loc.at;
        if (!at || (now - at) > FRESH) continue;
        const cap = Number(t.rated_capacity_ton) || Number(t.tons) || 0;
        if (tons > 0 && cap > 0 && cap < tons) continue;
        // RADAR-DOTS-ONLY: نقط للسياق مش للإغراء — مفيش لوحة ولا كود عربية ولا نوع ولا حمولة ولا اسم مالك ولا سعر.
        // المؤهل (الحمولة) بيتفلتر فوق بالسيرفر، لكن مايتقالش للعميل.
        out.push({ id: 't' + (out.length + 1), lat: Number(loc.lat), lng: Number(loc.lng), minutes_ago: Math.round((now - at) / 60000), distance_km: hav(lat, lng, Number(loc.lat), Number(loc.lng)) });
      }
      out.sort((a, b) => a.distance_km - b.distance_km);
      // العدد الدقيق مايتبعتش (قرار محمد): بنقول فيه نقط ولا لأ، ومش بنعدّها للعميل.
      // RADAR-CLIENT-SCREEN (٢٨ ديسمبر ٢٠٢٦): الشاشة محتاجة «متاحة الآن» و«أقرب شاحنة» ومصدر المسافة،
      // من غير أي هوية للعربية (لوحة/كود/سعر/تليفون) — والمسافة مسافة **خط مستقيم**، والفوتر لازم يقول كده.
      const _nearest = out.length ? { distance_km: out[0].distance_km, minutes_ago: out[0].minutes_ago } : null;
      return send(res, 200, { has_points: out.length > 0, request: _openReq, fresh_minutes: 10, available_now: out.length, nearest: _nearest, distance_source: 'خط مستقيم بين موقعك وموقع العربية — مش مسافة طريق', plate_visible: false, points: out.slice(0, 20), note: 'نقط عربيات قريبة — للسياق بس. الأجرة بتتحسب لما تحدد الوجهة.' }), true;
    }
    if (p[1] === 'bols' && !p[2]) {   // 2026-12-06: بوالص الشحن — العميل على طلباته، والمالك والوكيل على عربياتهم (2026-12-15)
      const x = context(u); if (!x) throw nf(); if (!['client', 'owner', 'supplier'].includes(x.kind)) throw nf();
      const ST = { valid: 'صالحة', superseded: 'مستبدلة', canceled: 'ملغاة' };
      // العميل على النقلة ليس عمودًا في operations — يأتي من الطلب (operations.offer → offers.client)
      const rows = x.kind === 'client'
        ? D.db.prepare("SELECT b.bol_no,b.op_code,b.version,b.status,b.issued_at,b.verify_code,b.snapshot FROM bols b JOIN operations o ON o.code=b.op_code JOIN offers f ON f.code=o.offer WHERE 1=1" + (ownTestOk(x.p.code) ? '' : D.noTest('bols','b')) + " AND UPPER(COALESCE(f.client,''))=UPPER(?) ORDER BY b.id DESC LIMIT 100").all(x.p.code)
        : (() => { const sc = bolTruckScope(x); return D.db.prepare("SELECT b.bol_no,b.op_code,b.version,b.status,b.issued_at,b.verify_code,b.snapshot FROM bols b WHERE 1=1" + (ownTestOk(x.p.code) ? '' : D.noTest('bols','b')) + " ORDER BY b.id DESC LIMIT 200").all().filter((r) => sc.has(String(r.op_code))); })();
      const _bsc = projectScopeOf(u); const rows2 = _bsc ? rows.filter((r) => inProj(_bsc, projOfOp(x.c, x.c.maps.ops.get(String(r.op_code))))) : rows;   // WP-06: بوالص مشاريعه بس
      return send(res, 200, { bols: rows2.map(r => { let sn = {}; try { sn = JSON.parse(r.snapshot); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4036' }); sn = {}; } const rt = sn.route || {}; const cg = sn.cargo || {}; const tr = sn.truck || {}; const dec = bolDecision(r.bol_no, r.version); const canDecide = r.status === 'valid' && x.kind === 'client'; return { bol_no: r.bol_no, op_code: r.op_code, version: r.version, status: ST[r.status] || r.status, issued_at: r.issued_at, verify_code: r.verify_code || '', from_place: rt.from_place || '', from_place_name: placeNameOf(rt.from_place), to_place: rt.to_place || '', to_place_name: placeNameOf(rt.to_place), cargo: cg.desc || '', tons: cg.tons ?? null, plate: tr.plate || '', decision: dec ? dec.decision : null, dec_label: bolDecLabel(dec, canDecide), can_decide: canDecide }; }) }), true;
    }
    if (p[1] === 'bols' && p[2] && p[3] === 'print') {   // 2026-12-06: مستند البوليصة للعميل — نفس مستند bol.js الحقيقي (printHtml)
      const x = context(u); if (!x) throw nf(); if (!['client', 'owner', 'supplier'].includes(x.kind)) throw nf();
      const row = bolReadable(x, p[2]);
      const BOL = require('./bol');
      // SILENT-READ-LOUD (٣١ ديسمبر ٢٠٢٦ — أمر main): الضريبي والسجل التجاري بيطلعوا مطبوعين على البوليصة.
      // فشل قراءتهم كان بيتبلع في catch فاضي، فالبوليصة تطبع ناقصة ومحدش يعرف. بقى يتسجل والطباعة تتوقف.
      const _bolFail = (where, e) => {
        try { require('./procsafe').note('swallowed_read', e, { where: String(where) }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4045' }); }
        res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(require('./htmlmsg').msgPage(req, { titleAr: 'تعذر فتح البوليصة', titleEn: 'Could not open the waybill', raw: true, bodyStyle: 'font-family:system-ui;padding:48px;text-align:center;font-size:20px', bodyAr: 'تعذر تحميل بيانات البوليصة الآن — حاول تاني أو كلّم ديزل. (مفيش بوليصة ناقصة اتعملت)', bodyEn: 'Could not load the waybill data — try again or contact Diziel. (No incomplete waybill was issued)' }));
        return true;
      };
      const st = {};
      try { for (const r of D.db.prepare("SELECT k,v FROM settings WHERE k IN ('company_tax_id','company_cr','bol_vat_base_ready')").all()) { try { st[r.k] = JSON.parse(r.v); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4051' }); st[r.k] = r.v; } } }
      catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4052' }); return _bolFail('portal.bol.print.settings', e); }
      //       2026-12-15 (قرار main): البوابة تتحقق للعميل أيضًا — رسالة عربية بسيطة من غير كود تقني
      try {
        const BOLc = require('./bol'); const _st2 = {};
        for (const r2 of D.db.prepare("SELECT k,v FROM settings WHERE k IN ('company_tax_id','company_cr','bol_vat_base_ready')").all()) { try { _st2[r2.k] = JSON.parse(r2.v); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4056' }); _st2[r2.k] = r2.v; } }
        const _tr2 = BOLc.termsReview ? BOLc.termsReview() : { approved: true };
        const _g2 = BOLc.gateReasons(row.snapshot, { lawyer_draft: !_tr2.approved, broker_reg_ready: !!(_st2.company_tax_id && _st2.company_cr), vat_base: (_st2.bol_vat_base_ready === true) ? true : (BOLc.vatBaseCheck ? BOLc.vatBaseCheck(row.snapshot, row.op_code) : true) });
        if (_g2.length) {
          res.writeHead(409, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(require('./htmlmsg').msgPage(req, { titleAr: 'البوليصة غير جاهزة', titleEn: 'The waybill is not ready', raw: true, bodyStyle: 'font-family:system-ui;padding:48px;text-align:center;font-size:20px', bodyAr: 'البوليصة غير جاهزة للطباعة الآن — تواصل مع ديزل.', bodyEn: 'This waybill is not ready to print yet — contact Diziel.' }));
          return true;
        }
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4064' }); return _bolFail('portal.bol.print.gate', e); }   // فشل فحص البوابة = مفيش طباعة (مستند قانوني)
      const sigs = (row.signatures || []).filter(y => y.version === row.version).map(y => ({ role: y.role, name: y.signer_name, at: y.signed_at, method: y.method === 'driver_app' ? 'من التطبيق' : 'كود على الإيميل' }));
      // BOL-PRINT-BY-ROLE (٢٩ ديسمبر ٢٠٢٦، أمر محمد): النسخة المطبوعة تتبع دور اللي بيطبع — مش 'client' للكل.
      // BOL-PORTAL-PRINT-CLIENT-COPY (٢٩ ديسمبر ٢٠٢٦): المالك/الوكيل لازم يقدروا يطبعوا نسخة العميل
      // بأسعار العميل (مش نسخة الناقل). الطلب صريح بـ?copy=client، والافتراضي زي ما هو حسب الدور.
      const _reqCopy = String(new URL(req.url, 'http://x').searchParams.get('copy') || '').trim();
      const _copyKey = (function () {
        if (_reqCopy === 'client' && ['client', 'owner', 'supplier', 'agent'].includes(x.kind)) return 'client';
        // AGENT-PRINT-OWN-COPY (٢٩ ديسمبر ٢٠٢٦): الوكيل بيطبع نسخته BOL-A-v1 من بوابته، مش نسخة المشغّل
        return x.kind === 'client' ? 'client' : x.kind === 'owner' ? 'owner' : x.kind === 'agent' ? 'agent' : 'carrier';
      })();
      const html = BOL.printHtml(Object.assign({}, row, { signatures: sigs }), _copyKey, { gate: false, lawyer_draft: !!row.lawyer_draft, broker_reg_ready: !!(st.company_tax_id && st.company_cr), vat_base_ready: st.bol_vat_base_ready === true, fontPath: '/fonts' });
      try { require('./actionlog').log({ action: 'read', entity: 'bols', entity_id: row.bol_no, username: u.username, role: u.role, detail: 'فتح البوليصة من «مستنداتي»' }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4076' }); }
      // 2026-12-15 (إثبات حي): طباعة العميل كانت بلا أي سجل — بقى ليها bol_printed زي الموظف
      try {
        D.db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)')
          .run(D.now(), u.username || 'anon', 'bol_printed', 'bols', row.bol_no,
            JSON.stringify({ op_code: row.op_code, version: row.version, copy: _copyKey, preview: false, source: 'portal-print', gate: 'open', kind: x.kind }), null);
      } catch (e) { require('./procsafe').alert('audit_write_failed', e, { where: 'portal.js:2209' }); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
      return true;
    }
    if (p[1] === 'bols' && p[2] && !p[3]) {   // 2026-12-06: بيانات بوليصة واحدة + قرار العميل عليها
      const x = context(u); if (!x) throw nf(); if (!['client', 'owner', 'supplier'].includes(x.kind)) throw nf();
      const row = bolReadable(x, p[2]);
      const dec = bolDecision(row.bol_no, row.version); const canDecide = row.status === 'valid' && x.kind === 'client';
      return send(res, 200, { bol_no: row.bol_no, op_code: row.op_code, status: row.status, version: row.version, issued_at: row.issued_at, verify_code: row.verify_code || '', decision: dec ? dec.decision : null, reason: dec ? (dec.reason || '') : '', decided_at: dec ? dec.at : null, can_decide: canDecide, dec_label: bolDecLabel(dec, canDecide) }), true;
    }
    if (p[1] === 'instalments' && !p[2]) {   // 2026-12-06 (قرار #36): أقساط العميل من الجداول الحقيقية الموجودة فعلًا
      const x = context(u); if (!x) throw nf();
      const has = (t) => !!D.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
      const out = { available: false, source: null, plans: [] };
      // INSTALMENTS-PER-ENTITY-FLAG (بند ٢٦٤١ — ٢٩ ديسمبر ٢٠٢٦): تبويب «إدارة المدفوعات» مقفول افتراضيًا.
      // المفتاح settings.installments_per_entity مقفول افتراضيًا، ولحد ما يتفتح الخدمة مش معروضة للعميل.
      const _perEntity = (() => { try { return require('./installments').cfg().perEntity === true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4099' }); return false; } })();
      out.per_entity = _perEntity;
      if (!_perEntity) { out.locked = 'per_entity_off'; out.message_ar = 'خدمة التقسيط لكل كيان لسه مقفولة — هتتفتح لما الإدارة تشغّلها من الإعدادات.'; return send(res, 200, out), true; }
      if (has('installment_plans')) {   // موديول التقسيط (provider + schedule)
        out.available = true; out.source = 'installment_plans';
        const rows = D.db.prepare("SELECT code,provider,method,tenor_months,fee_pct,cash_amount,deposit_amount,financed_amount,financed_total,monthly_amount,first_due,due_day,status,operation,invoice_no,created_at FROM installment_plans WHERE UPPER(COALESCE(customer,''))=UPPER(?) ORDER BY id DESC LIMIT 50").all(x.p.code);
        out.plans = rows.map(r => {
          const sch = has('installment_schedule') ? D.db.prepare("SELECT seq,due_date,amount,paid_at,paid_amount,late_fee,status FROM installment_schedule WHERE plan=? ORDER BY seq").all(r.code) : [];
          const paid = sch.reduce((a, q) => a + (q.paid_at ? (Number(q.paid_amount) || Number(q.amount) || 0) : 0), 0);
          const total = sch.reduce((a, q) => a + (Number(q.amount) || 0), 0);
          return { code: r.code, provider: r.provider || '', method: r.method || '', tenor: r.tenor_months ?? null, fee_pct: r.fee_pct ?? null, cash: r.cash_amount ?? null, deposit: r.deposit_amount ?? null, financed: r.financed_amount ?? null, total: r.financed_total ?? (total || null), monthly: r.monthly_amount ?? null, first_due: r.first_due || null, due_day: r.due_day ?? null, status: r.status || '', operation: r.operation || null, invoice_no: r.invoice_no || null, paid, remaining: total ? Math.max(total - paid, 0) : null, lines: sch.map(q => ({ seq: q.seq, due: q.due_date, amount: q.amount, paid_at: q.paid_at || null, paid_amount: q.paid_amount ?? null, late_fee: q.late_fee ?? null, status: q.status || '' })) };
        });
      } else if (has('dz_installments')) {   // الموديول الأحدث (party_id + lines)
        out.available = true; out.source = 'dz_installments';
        const rows = D.db.prepare("SELECT id,ref,total,down_payment,n,interval_days,first_due,currency,status,note,operation_id,invoice_ref,rate_pct,provider,financed_amount,interest_amount,total_payable,created_at FROM dz_installments WHERE party_id=? ORDER BY id DESC LIMIT 50").all(x.p.id);
        out.plans = rows.map(r => {
          const lines = has('dz_installment_lines') ? D.db.prepare("SELECT seq,due_date,amount,status,paid_at FROM dz_installment_lines WHERE plan_id=? ORDER BY seq").all(r.id) : [];
          const paid = lines.reduce((a, q) => a + (q.paid_at ? (Number(q.amount) || 0) : 0), 0);
          return { code: r.ref, provider: r.provider || '', method: '', tenor: r.n ?? null, fee_pct: r.rate_pct ?? null, cash: r.total ?? null, deposit: r.down_payment ?? null, financed: r.financed_amount ?? null, total: r.total_payable || (Number(r.total) || 0) + (Number(r.interest_amount) || 0), monthly: null, first_due: r.first_due || null, due_day: null, status: r.status || '', operation: null, invoice_no: r.invoice_ref || null, paid, remaining: null, currency: r.currency || null, lines: lines.map(q => ({ seq: q.seq, due: q.due_date, amount: q.amount, paid_at: q.paid_at || null, paid_amount: null, late_fee: null, status: q.status || '' })) };
        });
      }
        try { out.next_due = require('./payfields').nextDue(xc.p.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4120' }); out.next_due = []; }   // 2026-12-14: القسط الجاي بتاريخه ووسيلته للعميل
      return send(res, 200, out), true;
    }
    if (p[1] === 'credit' && !p[2] && method === 'GET') {   // رصيد العميل الدائن (عرض بس)
      const xc = context(u); if (!xc) throw noParty(); if (!xc.perms.accounts) throw forbid('الكشف والأرقام المالية محتاجة صلاحية «الحسابات والأسعار». كلّم الشخص المفوَّض في مؤسستك.');
      // 2026-12-21 (UJ-MONEY-03): الرصيد اللي بيتعرض للعميل من invoices.creditOf — اللي بيجمع remaining
      // لصفوف refund_state='رصيد' بس. قبل كده كان credits.summary بيجمع amount، يعني أرصدة اتخصمت خلاص
      // وأرصدة حالتها «رد مطلوب» كانت بتظهر للعميل كرصيد متاح. والقراءة الفاشلة بتظهر «تعذّر تحميل الرصيد»
      // مش صفر — الصفر ادعاء «مفيش رصيد» ومش صحيح لما القراءة نفسها تكون واقعة.
      const _IV = require('./invoices'), _code = String(xc.p.code || '').toUpperCase();
      let _bal = null, _why = null;
      try {
        const _vars = D.db.prepare('SELECT DISTINCT party_code pc, COALESCE(currency,?) cur FROM client_credits WHERE UPPER(party_code)=?').all(require('./terms').T.CUR_EGP, _code);
        _bal = 0; for (const v of _vars) _bal = Math.round((_bal + _IV.creditOf(v.pc, v.cur)) * 100) / 100;
      } catch (e) {
        _bal = null; _why = 'تعذّر تحميل الرصيد — الرقم مش معروض لحد ما القراءة ترجع.';
        try { require('./procsafe').alert('portal_credit_read', e, { where: 'portal.js:credit' }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4136' });}
      }
      const _S = require('./credits')(D).summary(xc.p.code);
      return send(res, 200, Object.assign({}, _S, { balance: _bal, unavailable: _bal === null, message_ar: _why, message_en: _bal === null ? 'Could not load the balance — no figure is shown until the read works.' : null })), true;
    }
    if (p[1] === 'collections' && !p[2] && method === 'GET') {   // collections: تذاكر تحصيلات بمواعيد وقيمة (العميل)
      const xc = context(u); if (!xc) throw noParty(); if (!xc.perms.accounts) throw forbid('التحصيلات محتاجة صلاحية «الحسابات والأسعار». كلّم الشخص المفوَّض في مؤسستك.');
      const today = require('./dzday').today();
      const rows = [];
      if (xc.kind === 'client') {
        for (const d of clientDuesFor(xc.p.code)) {
          if (!(d.remaining > 0)) continue;
          let off = null;
          try { off = D.db.prepare("SELECT f.code AS order_code, f.pay_due_date, f.credit_kind, f.credit_days, o.code AS op_code, o.delivery_date FROM bols b JOIN operations o ON o.code=b.op_code JOIN offers f ON f.code=o.offer WHERE 1=1" + D.noTest('bols','b') + " AND b.bol_no=? LIMIT 1").get(d.bol_no); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4149' }); off = null; }
          const _dd = (off && off.delivery_date) ? String(off.delivery_date).slice(0, 10) : '';   // collections-due-auto: الميعاد = تاريخ التسليم + أيام السماح
          const _cd = Number((off && off.credit_days) || (xc.p && xc.p.credit_days) || 0);   // السماح: من الطلب، وإلا من كارت العميل
          const _auto = (_dd && _cd > 0) ? (() => { const t = new Date(_dd + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + _cd); return t.toISOString().slice(0, 10); })() : null;
          const due = (off && off.pay_due_date) || _auto || null;
          const due_source = (off && off.pay_due_date) ? 'manual' : (_auto ? 'auto' : 'none');
          rows.push({ bol_no: d.bol_no, op_code: (off && off.op_code) || d.op_code || null, order_code: (off && off.order_code) || null, amount: d.remaining, total: d.total, paid: d.paid, due_date: due, due_source, due_source_i18n: require('./i18n').dueSourcePair(due_source), credit_days: _cd || null, delivered_on: _dd || null, kind: (off && off.credit_kind) || null, late: !!(due && due < today) });
        }
      }
      rows.sort((a, b) => String(a.due_date || '9999-12-31').localeCompare(String(b.due_date || '9999-12-31')));
      const sum = rows.reduce((z, r) => z + Number(r.amount || 0), 0);
      return send(res, 200, { rows, total: Math.round(sum * 100) / 100, today, kind: xc.kind }), true;
    }
    if (p[1] === 'credit-limit' && !p[2] && method === 'GET') {   // credit-limit: شروط السداد للعميل والتعرّض وسجل القرار
      const xc2 = context(u); if (!xc2) throw noParty(); if (!xc2.perms.accounts) throw forbid('شروط السداد محتاجة صلاحية «الحسابات والأسعار». كلّم الشخص المفوَّض في مؤسستك.');
      const pc2 = xc2.p;
      let decisions = [];
      try {
        decisions = D.db.prepare("SELECT at, user, detail FROM audit WHERE action='credit_change' AND entity='parties' AND code=? ORDER BY id DESC LIMIT 5").all(pc2.code).map((r) => {
          let dd = {}; try { dd = JSON.parse(r.detail || '{}'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4168' }); dd = {}; }
          const nm = dd.field === 'credit_limit' ? 'شروط السداد' : dd.field === 'credit_days' ? 'أيام السماح' : (dd.field || '');   // CREDIT-GATE: العميل مايشوفش المصطلح المحظور
          const to = (dd.to == null || dd.to === '') ? 'غير محدد' : Number(dd.to).toLocaleString('en-US');
          return { at: r.at, by: r.user || '', field: dd.field || '', to: dd.to, label: nm + ' ← ' + to + ' — اعتمده ' + (r.user || '-') + ' في ' + String(r.at || '').slice(0, 10) };
        });
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4173' }); decisions = []; }
      return send(res, 200, { limit: Number(pc2.credit_limit || 0), days: Number(pc2.credit_days || 0), balance: Number(pc2.balance || 0), open_wo_value: Number(pc2.open_wo_value || 0), credit_status: pc2.credit_status || '', status: pc2.credit_status || '', decisions })   // CREDIT-STATUS-KEY: الشاشة بتقرا credit_status), true;
    }
    // CLIENT-CHEQUE-PAYMENTS (بند فلوس ٤ — «سداد بالشيكات للشركات والأفراد»):
    // العميل بيسجل شيك برقمه وبنكه وتاريخ استحقاقه. الإيصال بيتعمل pending ومفيش أي أثر مالي
    // لحد ما المحاسب يعتمده من مسار إيصالات الدفع نفسه (الاعتماد هو اللي بيكتب قيد التحصيل).
    if (p[1] === 'cheques' && !p[2] && method === 'GET') {
      const xq = context(u); if (!xq) throw noParty();
      const PRq = require('./paymentreceipts');
      const l = PRq.list({ client: xq.p.code, method: 'cheque' });
      return send(res, 200, { rows: l.rows, pending_count: l.pending_count }), true;
    }
    if (p[1] === 'service-providers' && !p[2] && method === 'GET') {   // بند ٦٤٩ (٢٠٢٦-١٢-١٨): دليل مزودي الخدمة المعتمدين — ظاهر لأصحاب العربيات/الموردين بس
      const xsp = context(u); if (!xsp) throw noParty(); if (!['supplier', 'owner'].includes(xsp.kind)) throw forbid('دليل مزودي الخدمة لأصحاب العربيات والموردين فقط');
      let rows = [];
      try { rows = D.db.prepare("SELECT code,name,phone,phone2,contact,address,provider_specialty FROM parties WHERE type=? AND supplier_class=? AND approval=? ORDER BY provider_specialty, name").all(STG.PARTY_SUPPLIER, STG.SUPPLIER_SERVICE, STG.APPROVED); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4188' }); rows = []; }
      return send(res, 200, { providers: rows.map(r => ({ code: r.code, name: r.name, specialty: r.provider_specialty || '', phone: r.phone || '', phone2: r.phone2 || '', contact: r.contact || '', address: r.address || '' })) }), true;
    }
    if (p[1] === 'partner-tasks' && !p[2] && method === 'GET') {   // بند ٦٤٣ (٢٠٢٦-١٢-١٨): مهام الشريك — تذكيرات تلقائية + مهام يسندها الستاف (كلاهما باختيار محمد)
      const xt = context(u); if (!xt) throw noParty(); if (!['supplier', 'owner'].includes(xt.kind)) throw forbid('مهام الشريك لأصحاب العربيات والموردين فقط');
      const { c: ct, p: pt, kind: kt } = xt; const mineTruckT = require('./linking').ownerTruckSet(pt.code);
      const myTrucks = ct.R.trucks.filter(t => kt === 'supplier' ? t.supplier === pt.code : mineTruckT.has(t.code));
      const myDriverCodes = new Set(ct.maps.supDrivers.get(pt.code) || []);
      const myDrivers = ct.R.drivers.filter(d => myDriverCodes.has(d.code) || d.supplier === pt.code);
      const reminders = [];
      const addRem = (key, level, title, detail, link) => reminders.push({ key, level, title, detail: detail || '', link: link || null });
      for (const t of myTrucks) {
        if (['منتهي', 'ينتهي قريباً'].includes(t.license_status)) addRem('lic:' + t.code, require('./statuskeys').isExpired(t.license_status) ? 'bad' : 'warn', 'ترخيص الشاحنة ' + t.license_status + ': ' + (t.head_plate || t.code), (t.days_left < 0 ? 'منتهي من ' + (-t.days_left) + ' يوم' : 'باقي ' + t.days_left + ' يوم') + ' (' + (t.nearest_exp || '') + ')', '#/trucks/' + t.code);
        if (Number(t.missing || 0) > 0) addRem('miss:' + t.code, 'warn', 'بيانات ناقصة على الشاحنة ' + (t.head_plate || t.code), String(t.docs_missing || ''), '#/trucks/' + t.code);
      }
      for (const d of myDrivers) if (['منتهية', 'تنتهي قريباً'].includes(d.license_status)) addRem('dlic:' + d.code, require('./statuskeys').isExpired(d.license_status) ? 'bad' : 'warn', 'رخصة قيادة ' + d.license_status + ': ' + (d.name || d.code), 'تاريخ الانتهاء ' + (d.license_exp || ''), '#/drivers/' + d.code);
      if (kt === 'supplier' && require('./statuskeys').isGeneral(pt.supplier_class)) {   // نفس حساب compute.js's alerts() لرخصة النقل البري (بند ٢) — بدون الاعتماد على mutation جانبي ممكن ما يكونش اتعمل في هذا الطلب
        const _ex = pt.transport_license_exp ? String(pt.transport_license_exp).slice(0, 10) : null;
        const _dl = _ex && /^\d{4}-\d{2}-\d{2}$/.test(_ex) ? Math.round((Date.parse(_ex) - Date.parse(ct.today)) / 86400000) : null;
        const _st = _dl === null ? 'غير مسجل' : _dl < 0 ? 'منتهي' : _dl <= (ct.S.alert_days || 30) ? 'ينتهي قريباً' : 'ساري';
        if (require('./statuskeys').isValidLicence(_st)) addRem('cl:' + pt.code, require('./statuskeys').isExpired(_st) ? 'bad' : 'warn', 'رخصة النقل البري ' + _st, _dl === null ? 'تاريخ الانتهاء غير مسجل' : (_dl < 0 ? 'منتهية من ' + (-_dl) + ' يوم' : 'باقي ' + _dl + ' يوم') + (_ex ? ' (' + _ex + ')' : ''), '#/party/' + pt.code);
      }
      try {
        const pend = D.db.prepare('SELECT di.*, d.name AS driver_name FROM driver_invites di LEFT JOIN drivers d ON d.code=di.driver WHERE di.party=? AND di.status=? ORDER BY di.id DESC').all(pt.code, require('./terms').T.PENDING_REPLY);
        for (const r of pend) addRem('inv:' + r.id, 'info', 'دعوة ربط سائق مستنية الرد: ' + (r.driver_name || r.driver), 'ابعت الدعوة تاني للسائق لو مكّنش رد', '#/drivers');
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4213' });}
      let tasks = [];
      try {
        tasks = D.db.prepare('SELECT code,title,status,priority,due,details,kind,created_at FROM tasks WHERE party=? AND audience=? ORDER BY id DESC LIMIT 200').all(pt.code, require('./terms').T.AUDIENCE_PARTNER)
          .map(r => ({ code: r.code, title: r.title, status: r.status || '', priority: r.priority || '', due: r.due || null, details: r.details || '', kind: r.kind || '', created_at: r.created_at || '' }));
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4218' }); tasks = []; }
      return send(res, 200, { reminders, tasks }), true;
    }
    if (p[1] === 'dues' && !p[2]) {   // 2026-12-07: مستحقات العميل للدفع أونلاين
      const xd = context(u); if (!xd) throw noParty(); if (xd.kind !== 'client') throw forbid('الدفع أونلاين للعملاء فقط'); if (!xd.perms.accounts && !xd.perms.owner) throw forbid('المستحقات محتاجة صلاحية «الحسابات والأسعار». كلّم الشخص المفوَّض في مؤسستك.');
      // CLIENT-APP-PAY-START (2680) — سطر التوصيل: ملخّص المستحقات من clientdues.js (موديول وكيل تاني).
      // محمي: لو الموديول لسه ماوصلش في دفعة الدمج، /api/portal/dues يفضل شغال وdues_summary بترجع null.
      const _dues = clientDuesFor(xd.p.code);
      let _ds = null; try { _ds = require('./clientdues').summary(_dues); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4226' }); _ds = null; }
      return send(res, 200, { enabled: clientPayEnabled(), dues: _dues, dues_summary: _ds }), true;
    }
    if (p[1] === 'pay-method' && !p[2]) {   // 2026-12-06: طرق الدفع المتاحة + اختيار العميل المحفوظ
      const x = context(u); if (!x) throw nf();
      const methods = payMethodsFor(u);
      let up = {}; try { up = u.prefs ? JSON.parse(u.prefs) : {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4232' }); up = {}; }
      const curPm = (up.pay_method && methods.includes(up.pay_method)) ? up.pay_method : null;
      return send(res, 200, { methods, current: curPm, saved: up.pay_method || null }), true;
    }
    if (p[1] === 'statement' && p[2] === 'print' && method === 'GET') {   // UI-288: صفحة طباعة/PDF للكشف
      const xs = context(u); if (!xs) throw noParty();
      if (!ownStatementOk(xs)) throw forbid('كشف الحساب تحتاج صلاحية «الحسابات والأسعار». كلّم الشخص المفوَّض في مؤسستك.');
      const sp = statement(u, url.searchParams.get('cur'));
      if (!sp) throw forbid('غير مسموح');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
      res.end(statementPrintHtml(sp, xs));
      return true;
    }
    if (p[1] === 'statement') { { const xs = context(u); if (!xs) throw noParty(); if (!ownStatementOk(xs)) throw forbid('كشف الحساب تحتاج صلاحية «الحسابات والأسعار». كلّم الشخص المفوَّض في مؤسستك.'); } const s = statement(u, url ? url.searchParams.get('cur') : null); if (!s) throw forbid('غير مسموح'); return send(res, 200, s), true; }

    if (p[1] === 'statement') { { const xs = context(u); if (!xs) throw noParty(); if (!ownStatementOk(xs)) throw forbid('كشف الحساب تحتاج صلاحية «الحسابات والأسعار». كلّم الشخص المفوَّض في مؤسستك.'); } const s = statement(u, url ? url.searchParams.get('cur') : null); if (!s) throw forbid('غير مسموح');
      // DEF-021 (UI-270): «مفيش تصدير Excel/CSV، طباعة PDF بس» — التصدير على نفس مسار الكشف وبنفس صلاحيته،
      //   بنفس أعمدة الجدول اللي على الشاشة. BOM في الأول عشان العربي يفتح صح في Excel، والتنسيق CSV (Excel بيفتحه مباشرة).
      const _fmt = String((url && url.searchParams.get('format')) || '').toLowerCase();
      if (_fmt === 'csv' || _fmt === 'xlsx') {
        const x0 = context(u) || {};
        const q = (v) => { const t = (v == null ? '' : String(v)); return /[",\n\r;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
        const head = ['التاريخ', 'البيان', 'العملية', 'النوع', 'الكمية', 'النولون', 'بياتات', 'عطلات', 'رسوم طريق', 'إكرامية', 'الإجمالي', 'الضريبة', 'عهدة', 'دفعة', 'القيمة النهائية', 'الرصيد', 'ملاحظات'];
        const rows = [head.map(q).join(',')];
        for (const l of (s.lines || [])) {
          const isPay = l.kind === 'pay';
          const label = isPay ? [l.type, l.method, l.doc_no, l.operation ? ('على ' + l.operation) : ''].filter(Boolean).join(' • ') : '';
          rows.push([String(l.date || '').slice(0, 10), label, l.operation || '', l.type || '', isPay ? '' : l.qty, isPay ? '' : l.rate, isPay ? '' : l.overnight, isPay ? '' : l.detention, isPay ? '' : l.road, isPay ? '' : l.tip, isPay ? '' : l.total, isPay ? '' : l.vat, isPay ? '' : l.custody, isPay ? l.payment : '', isPay ? '' : l.invoice, l.balance, l.notes || ''].map(q).join(','));
        }
        const _fn = 'statement-' + String((x0 && x0.p && x0.p.code) || 'party').replace(/[^A-Za-z0-9_-]/g, '') + '-' + D.now().slice(0, 10) + '.csv';
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + _fn + '"', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
        res.end('\ufeff' + rows.join('\r\n') + '\r\n');
        try { D.audit(u.username, 'statement_export', 'parties', String((x0 && x0.p && x0.p.code) || ''), { format: 'csv', lines: (s.lines || []).length, cur: s.currency || null }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4253' });}
        return true;
      }
      return send(res, 200, s), true; }
    throw nf();
  }

  if (p[0] === 'portal-accounts') {
    if (!M.MANAGERS.includes(u.role)) throw forbid('إدارة حسابات الأطراف لمدير النظام والمدير التنفيذي');
    if (method === 'GET') { const code = url.searchParams.get('party');
      const rows = code ? D.db.prepare('SELECT * FROM users WHERE role=? AND party=? ORDER BY id').all(ROLE, code) : D.db.prepare('SELECT * FROM users WHERE role=? ORDER BY id').all(ROLE);
      const pa = code ? D.getRow('parties', code) : null; const keys = pa ? permKeysFor(kindOf(pa)) : Object.keys(PERM_LABELS);
      return send(res, 200, { accounts: rows.map(r => Object.assign(accRow(r), { party: r.party })), perm_labels: Object.fromEntries(keys.map(k => [k, PERM_LABELS[k]])), perm_labels_i18n: Object.fromEntries(keys.map(k => { const _i = require('./i18n').permsI18n()[k] || {}; return [k, { code: _i.code || k, ar: PERM_LABELS[k], en: _i.en || PERM_LABELS[k] }]; })) }), true; }
    const b = await readBody(req);
    // صلاحيات يحددها موظف الشركة: تحافظ على علامات الحساب (موظف مؤسسة / بانتظار الموافقة)
    const cleanPerms = (x, cur) => { const c0 = cur || {}; const o = { accounts: !!(x && x.accounts), driver_phone: !!(x && x.driver_phone === true), map: !(x && x.map === false) };
      for (const k of ['request', 'approve_truck', 'fleet']) o[k] = c0.member ? !!(x && x[k]) : !(x && x[k] === false);
      o.owner = c0.member ? false : !(x && x.owner === false); for (const k of ['member', 'pending', 'rejected', 'by']) if (c0[k] !== undefined) o[k] = c0[k]; return JSON.stringify(o); };
    if (method === 'POST' && !p[1]) {
      const party = D.getRow('parties', String(b.party || '')); if (!party) throw bad('الطرف غير موجود'); if (party.status === STG.INACTIVE) throw bad('الطرف غير نشط'); if (!AP.isApproved(party)) throw bad('الطرف ما زال ينتظر موافقة الإدارة');
      const em = String(b.email || '').trim().toLowerCase();   // قرار محمد 110220055: إيميل إجباري — الكود يُرسَل عليه عند الدخول
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) throw bad('بريد العميل إجباري عند إنشاء الحساب — يُرسل إليه كود الدخول.');
      if (D.db.prepare('SELECT 1 FROM users WHERE lower(email)=?').get(em)) throw bad('هذا البريد مستخدم على حساب آخر. اكتب بريدًا آخر.');
      const username = newUsername(party);
      const pw = tempPassword(); const h = D.hashPw(pw); const name = String(b.name || party.contact || party.name).trim().slice(0, 80);
      const id = D.db.prepare('INSERT INTO users(username,name,role,salt,hash,party,perms,must_change,active,created_at,email) VALUES(?,?,?,?,?,?,?,1,1,?,?)').run(username, name, ROLE, h.salt, h.hash, party.code, cleanPerms(b.perms), D.now(), em).lastInsertRowid;
      D.audit(u.username, 'portal_account_create', 'parties', party.code, { username, perms: JSON.parse(cleanPerms(b.perms)) });
      try { require('./persons').onAccountCreated({ username, party: party.code }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4280' });}   // persons-link-hook: المسؤول = من فتح الحساب
      return send(res, 200, { id: Number(id), username, password: pw }), true;      // كلمة المرور المؤقتة تظهر مرة واحدة فقط
    }
    if (method === 'PUT' && p[1]) {
      const t = D.db.prepare('SELECT * FROM users WHERE id=? AND role=?').get(+p[1], ROLE); if (!t) throw nf('الحساب غير موجود'); const out = { ok: true }; const log = {};
      if ('name' in b && String(b.name).trim()) { D.db.prepare('UPDATE users SET name=? WHERE id=?').run(String(b.name).trim().slice(0, 80), t.id); log.name = true; }
      if ('perms' in b) { const np = cleanPerms(b.perms, rawPerms(t)); D.db.prepare('UPDATE users SET perms=? WHERE id=?').run(np, t.id); log.perms = JSON.parse(np); }
      // موافقة الشركة على حساب موظف أضافه المفوَّض (أو رفضه بسبب)
      if ('approve' in b) { const cur = rawPerms(D.db.prepare('SELECT * FROM users WHERE id=?').get(t.id)); if (!cur.pending) throw bad('الحساب لا ينتظر موافقة');
        if (b.approve) { delete cur.pending; delete cur.rejected; D.db.prepare('UPDATE users SET perms=?, active=1 WHERE id=?').run(JSON.stringify(cur), t.id); log.approved = true; }
        else { const note = String(b.note || '').trim().slice(0, 300); if (!note) throw bad('اكتب سبب الرفض'); delete cur.pending; cur.rejected = true; cur.reject_note = note; D.db.prepare('UPDATE users SET perms=?, active=0 WHERE id=?').run(JSON.stringify(cur), t.id); log.rejected = note; }
        D.bump(); }
      if ('active' in b && !('approve' in b)) { if (b.active && rawPerms(D.db.prepare('SELECT * FROM users WHERE id=?').get(t.id)).pending) throw bad('الحساب مستني الموافقة. استخدم زر (اعتماد الحساب).'); D.db.prepare('UPDATE users SET active=? WHERE id=?').run(b.active ? 1 : 0, t.id); if (!b.active) { try { log.sessions = require('./sessionkill').killAll(D, t.id, 'portal_account_deactivate'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4292' }); try { require('./authtok').endSessions(t.id); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4292' }); } } } log.active = !!b.active; }   // بند إبطال جلسات عضو الفريق (رسالة محمد 281724836): تعطيل العضو = إنهاء جلساته وإلغاء توكنات التحديث + صف session_kill في سجل الحركة
      if (b.reset) { const pw = tempPassword(); const h = D.hashPw(pw); D.db.prepare('UPDATE users SET salt=?, hash=?, must_change=1 WHERE id=?').run(h.salt, h.hash, t.id); require('./authtok').endSessions(t.id); out.password = pw; out.username = t.username; log.reset = true; }
      D.audit(u.username, 'portal_account_update', 'parties', t.party, Object.assign({ username: t.username }, log));
      return send(res, 200, out), true;
    }
    throw nf();
  }
  return false;
}
// REQ-NEW-01: قرار كود المسودة عند الإرسال — دالة صافية عشان تتقاس بتيست من غير سيرفر.
//   codeGiven فاضي ⇒ طلب جديد · الكود مش موجود ⇒ طلب جديد (مش ٤٠٠) · موجود بس مش مسودة ⇒ مرفوض برسالته.
function draftDecision(draftRow, codeGiven) {
  if (!codeGiven) return { use: false, reason: 'new' };
  if (!draftRow) return { use: false, reason: 'missing' };
  if (String(draftRow.status) !== String(STG.OFFER_DRAFT)) return { use: false, reason: 'already_sent', error: 'هذا الطلب أُرسل بالفعل.' };
  return { use: true, reason: 'draft' };
}
module.exports = { draftDecision, PERM_KINDS, statementPrintHtml, bolPublic, bolLinkOf, orderBols, custodyView, PAY_TERMS_CODE, labelEn, L_EN, route, ROLE, home, oneShipment, statement, permsOf, kindOf, tempPassword, PERM_LABELS, SUSPENDED_CLIENT_MSG, loginBlockReason, teamPending, assignOp, context, isPriced, cancelRule, CANCEL_MIN, LATE_CANCEL_MSG, AGREEMENT_CANCEL_MSG };

// ---- 2026-12-07 (محمد): قوائم صفحة الطلب تؤخذ من شيت «قوائم منسدله» (diziel.xlsx) ومخزنة في قاعدة البيانات وليس في الكود ----
const UI_LISTS = {
  car_brand: ['مرسيدس', 'مان', 'افيكو', 'اسكانيا', 'فولفو', 'شكمان', 'رينو', 'ماجروس', 'زيل'],
  trailer_brand: ['اباظة', 'عالمية', 'صالحية', 'بريما', 'كنف', 'الاصلية', 'اكومان'],
  safety: ['مشمع جلد للشتا', 'مشمع عادي اجباري', 'بوم', 'جنازير', 'كساتم', 'كساتم طويلة', 'سلب', 'شرايط', 'جي بي اس', 'زوي حديد', 'سفتي سائق'],
  equipment: ['سطحه', 'كنتر', 'جوانب', 'قلاب', 'براد', 'حافظة', 'ستارة', 'كساحة', 'خلاطه', 'اوناش', 'بامب', 'سايلون', 'حاملة سيارات', 'مولدات', 'تلسكوب', 'تانك مايه', 'تانك بترول', 'تانك كحول', 'قاطرة', 'مقطورة'],
  // DEF-337 (٣١ ديسمبر ٢٠٢٦، أمر main): «وحدة الحساب» مصدرها واحد = price_units اللي السيرفر بيتحقق عليها
  // (meta.js:152 · settings.lists.price_units). كانت هنا قايمة من الشيت فيها «بالته» (ه) و«شحنه» و«حاوية 20»
  // و«جامبو صغير» — أغلبها مش في القايمة المقبولة، فأي عميل يختارها كان بياخد ٤٠٠ «القيمة (بالته) ليست من القائمة».
  // UNIT-DEAD-OPTIONS-01 (١ يناير ٢٠٢٧): قايمة الاختيار = القابلة للاختيار بس (طن · كيلو · عربية).
  //   الوحدات الميتة (متر · م3 · لتر · بالتة) فضلت في price_units للتحقق وللطلبات القديمة،
  //   لكن مش بتتعرض كخيار جديد — وكانت بتظهر في الواجهة كـ«m · L · 3? · pallets».
  unit: (M.DEFAULT_LISTS && Array.isArray(M.DEFAULT_LISTS.price_units_selectable) && M.DEFAULT_LISTS.price_units_selectable.length ? M.DEFAULT_LISTS.price_units_selectable.slice() : (M.DEFAULT_LISTS && Array.isArray(M.DEFAULT_LISTS.price_units) ? M.DEFAULT_LISTS.price_units.slice() : ['طن', 'كيلو', 'عربية'])),
  cargo: ['حاوية مغلقه', 'بطاطس', 'دريس', 'تبن', 'قش', 'قمح', 'ذرة', 'بنجر', 'اعلاف', 'كيماوي', 'اسمنت شكاير', 'اسمنت سايب', 'مواد غذائية معبئة', 'مهيات', 'معدات ثقيلة', 'معدات خفيفة', 'سيراميك', 'مواد محجرية سائبة', 'رخام', 'مواد بترولية', 'فاكهه وخضروات', 'لحم مجمده', 'منظفات وزيوت', 'طوب', 'اخري']
};
const UI_TITLES = { car_brand: 'ماركة السيارة', trailer_brand: 'ماركة المقطورة', safety: 'تجهيزات أمان', equipment: 'تجهزات تشغيل الشاحنة', unit: 'وحدة الحساب', cargo: 'البضاعة' };
function seedUiLists() {
  try {
    D.db.prepare('CREATE TABLE IF NOT EXISTS ui_lists (key TEXT PRIMARY KEY, title TEXT, items TEXT NOT NULL, updated_at TEXT)').run();
    const ins = D.db.prepare('INSERT OR IGNORE INTO ui_lists(key,title,items,updated_at) VALUES(?,?,?,?)');
    for (const k of Object.keys(UI_LISTS)) ins.run(k, UI_TITLES[k] || k, JSON.stringify(UI_LISTS[k]), D.now());
  } catch (e) { console.error('ui_lists seed', e.message); }
}
function uiLists() {
  const o = {}; try { for (const r of D.db.prepare('SELECT key,items FROM ui_lists').all()) { try { o[r.key] = JSON.parse(r.items); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4324' });} } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4324' });}
  // DEF-337: الصف المخزَّن في ui_lists بيتزرع بـINSERT OR IGNORE، فبيفضل بقيمته القديمة على أي قاعدة موجودة.
  // قايمة الوحدة بتتقرا من المصدر الحقيقي — settings.lists.price_units — مش من الصف القديم.
  try {
    const pu = ((D.getSettings() || {}).lists || {}).price_units;
    if (Array.isArray(pu) && pu.length) o.unit = pu.map((x) => String((x && x.label) || x || '').trim()).filter(Boolean);
    else if (M.DEFAULT_LISTS && Array.isArray(M.DEFAULT_LISTS.price_units)) o.unit = M.DEFAULT_LISTS.price_units.slice();
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'portal.js:4331' });}
  return o;
}
seedUiLists();
try {   // 2026-12-07 (محمد): قائمة البضاعة في صفحة الطلب تأتي من الشيت أيضًا — تُزرع في جدول cargo_types
  const have = new Set(D.db.prepare('SELECT name_ar FROM cargo_types').all().map((r) => r.name_ar));
  const ins = D.db.prepare('INSERT OR IGNORE INTO cargo_types(code,name_ar,active,sort) VALUES(?,?,1,?)');
  (UI_LISTS.cargo || []).forEach((n, i) => { if (!have.has(n)) { try { ins.run('SH' + String(i + 1).padStart(2, '0'), n, 900 + i); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'portal.js:2368' }); } } });
} catch (e) { console.error('cargo seed', e.message); }
try {   // 2026-12-07: أعمدة صفحة الطلب الجديدة (الوزن/العدد/البالتات/أساس السعر/سعر الوحدة/شروط خاصة/بنود غير شاملة/ناقص بيانات)
  for (const c of ['weight_kg', 'pieces', 'pallets', 'price_basis', 'unit_price', 'special_terms', 'excl_items', 'missing_data', 'unit', 'cargo_l', 'cargo_w', 'cargo_h', 'cargo_overhang']) {
    if (!D.db.prepare('PRAGMA table_info(offers)').all().some((x) => x.name === c)) D.db.exec('ALTER TABLE offers ADD COLUMN ' + c + ' TEXT');
  }
} catch (e) { console.error('offer cols', e.message); }


