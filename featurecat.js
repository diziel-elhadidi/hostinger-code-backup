'use strict';
// ============================================================================
// featurecat.js — صفحات المميزات لكل دور (بند ١٥ من قايمة محمد:
//   «صفحة هبوط: صفحة لكل ميزة داخل صفحة كل مستخدم»)
//
//   الكتالوج هنا مش نص تسويقي مخترع: كل ميزة مربوطة بشاشة موجودة فعلاً في النظام
//   (href لمسار التطبيق)، وكل دور ليه مميزاته هو — فالعميل مايشوفش صفحات المالك،
//   والمندوب مايشوفش صفحات المحاسب. مفيش أي رقم سعر أو وعد هنا: الأرقام من الشاشات.
//
//   كل نص عربي معاه إنجليزي في نفس السطر (title_en/body_en) — والزوج بيتزامن مع
//   i18n/catalog.json في نفس الكوميت (CATALOG-PAIR-SAME-COMMIT).
// ============================================================================

const ROLES = [
  { key: 'client', label: 'العميل', label_en: 'Client', blurb: 'تطلب نقل، تختار العرض، وتتابع لحد التسليم والفاتورة.', blurb_en: 'Request transport, choose the offer, and follow it through to delivery and invoice.' },
  { key: 'supplier', label: 'المالك / المورد', label_en: 'Owner / supplier', blurb: 'تسجّل عربياتك ومستنداتها، تستلم الطلبات، وتقدّم أسعارك.', blurb_en: 'Register your trucks and their documents, receive requests, and quote your prices.' },
  { key: 'driver', label: 'السائق', label_en: 'Driver', blurb: 'تستلم الرحلة، تأكّد العهدة، وترفع مستندات التحميل والتسليم.', blurb_en: 'Take the trip, confirm the cargo, and upload loading and delivery documents.' },
  { key: 'agent', label: 'الوكيل', label_en: 'Agent', blurb: 'كل مميزات المالك والعميل معاك، وكمان أدواتك كوسيط: استقطاب وربط ومتابعة وعمولة.', blurb_en: 'Every owner and client feature is yours too, plus your broker tools: recruiting, linking, follow-up and commission.' },
  { key: 'staff', label: 'التشغيل', label_en: 'Operations', blurb: 'تراجع الطلبات، تسعّر، تسند، وتتابع التنفيذ على الخريطة.', blurb_en: 'Review requests, price, assign, and follow execution on the map.' },
  { key: 'owner', label: 'الإدارة والمالك', label_en: 'Management and owner', blurb: 'مستخدمون وصلاحيات، تدقيق، تقارير، ونسخ احتياطي.', blurb_en: 'Users and permissions, audit, reports, and backups.' },
];

const F = (role, slug, title, title_en, body, body_en, bullets, href, own) => ({ role, slug, title, title_en, body, body_en, bullets, href, own: own === true });
// ٢٨ ديسمبر (قاعدة محمد عبر main): «الوكيل عنده كل مميزات المالك + كل مميزات العميل، ويقدر يستخدم ديزل في أعماله الخاصة.»
// فالوكيل = اتحاد (المالك ∪ العميل) + مميزاته الخاصة كوسيط — والاتحاد بيتحسب تحت، مش قايمة منفصلة تنقص مع الوقت.
const AGENT_UNION = ['supplier', 'client'];

const FEATURES = [
  // ---------- العميل ----------
  F('client', 'request-trip', 'طلب نقل جديد', 'New transport request',
    'تدخل مكان التحميل والتسليم ونوع البضاعة والحمولة، والطلب بيروح للشركة تراجعه قبل ما يتوزّع على الموردين.',
    'Enter the pickup and delivery places, the cargo type and the load; the request goes to the company for review before it is distributed to suppliers.',
    [['المسار ونوع البضاعة والحمولة في فورم واحد', 'Route, cargo type and load in one form'], ['عدد الشاحنات لو البضاعة أكبر من شاحنة', 'Truck count when the cargo needs more than one'], ['ملاحظات: ميعاد التحميل وأي اشتراطات', 'Notes: loading time and any requirements']], '/client/#/request'),
  F('client', 'offers', 'مقارنة العروض واختيار الأنسب', 'Comparing offers and choosing the best one',
    'أول ما الموردين يبعتوا أسعارهم تلاقيها تحت طلبك، وتقدر تقبل أو ترفض بسبب — مش ملزم بأول عرض.',
    'As soon as suppliers send their prices you find them under your request, and you can accept or reject with a reason — you are not bound to the first offer.',
    [['سعر الشاحنة الواحدة ومن إمتى متاحة', 'Price per truck and from when it is available'], ['نسبة التزام المورد بالميعاد وتاريخه معاك', 'The supplier on-time record and history with you'], ['قبول أو رفض بسبب مكتوب', 'Accept, or reject with a written reason']], '/client/#/requests'),
  F('client', 'truck-approval', 'موافقة على الشاحنة والسائق', 'Approving the truck and driver',
    'قبل ما الرحلة تتحرك بتراجع بيانات الشاحنة والسائق وتوافق أو ترفض — وبدون موافقتك مفيش تحرك.',
    'Before the trip moves you review the truck and driver details and approve or reject — without your approval nothing moves.',
    [['بيانات الشاحنة ونوعها والسائق', 'Truck details, type and driver'], ['قرارك متسجل باسمك ووقته', 'Your decision recorded with your name and time'], ['رفض بسبب يرجّع الترشيح للتشغيل', 'A rejection with a reason sends the nomination back to operations']], '/client/#/home'),
  F('client', 'tracking', 'متابعة الرحلة على الخريطة', 'Following the trip on the map',
    'تشوف مراحل التنفيذ وموقع الشاحنة لحظة بلحظة لما تكون بترسل موقعها، مع سرعتها وآخر تحديث.',
    'You see the execution stages and the truck position live while it is sharing its location, with its speed and last update.',
    [['المراحل: جاري التنفيذ ← تم التحميل ← في الطريق ← تم التسليم', 'Stages: in progress, loaded, on the road, delivered'], ['الموقع والسرعة وآخر تحديث', 'Position, speed and last update'], ['مفيش موقع = مفيش خريطة (مش بنعرض وهم)', 'No location means no map — nothing is shown as a guess']], '/client/#/home'),
  F('client', 'bol-receipt', 'البوليصة وإقرار الاستلام', 'Waybill and receipt acknowledgement',
    'تراجع بوليصة الشحن وإثبات التسليم، وتؤكد استلامك للشحنة بإقرار منفصل عن إثبات السواق.',
    'You review the waybill and the proof of delivery, and acknowledge receipt with a separate confirmation from the driver proof.',
    [['موافقة أو تحفّظ على البوليصة', 'Approve the waybill or note an objection'], ['إقرار استلام بملاحظة اختيارية', 'Receipt acknowledgement with an optional note'], ['الإقرار بيتسجل باسمك ووقته', 'The acknowledgement is recorded with your name and time']], '/client/#/home'),
  F('client', 'invoice-statement', 'الفاتورة وكشف الحساب', 'Invoice and account statement',
    'الفواتير والدفعات وكشف الحساب في مكان واحد، وكل رقم جاي من حسابات النقلة نفسها.',
    'Invoices, payments and the account statement in one place, with every number coming from the trip accounts themselves.',
    [['فاتورة لكل نقلة', 'An invoice per trip'], ['المتبقي عليك وحالة السداد', 'What is left on you and the payment status'], ['كشف حساب بالحركة', 'A statement of movements']], '/client/#/account'),

  // ---------- المالك / المورد ----------
  F('supplier', 'truck-docs', 'تسجيل الشاحنة ومستنداتها', 'Registering the truck and its documents',
    'تضيف بيانات الشاحنة والمقطورة وتراخيصها، والمستندات المطلوبة حسب نوع المركبة يجب أن تكون مرفوعة قبل الاعتماد.',
    'You add the truck and trailer details and their licences, and the documents required for the vehicle type must be uploaded before approval.',
    [['لوحة الشاحنة ونوعها وحمولتها', 'Plate, type and capacity'], ['مستندات حسب نوع المركبة', 'Documents by vehicle type'], ['تنبيه قبل انتهاء الترخيص والتأمين', 'An alert before the licence or insurance expires']], '/supplier/#/trucks'),
  F('supplier', 'quote-request', 'استلام طلبات الأسعار', 'Receiving quote requests',
    'الطلبات المطابقة لنوع شاحنتك وتقييمك توصلك، وتقدّم سعرك وتتابع حالة القبول.',
    'Requests matching your truck type and rating reach you; you submit your price and follow the acceptance status.',
    [['الطلبات المطابقة لنوع شاحنتك', 'Requests matching your truck type'], ['تقديم عرض بسعرك', 'Submit your own price'], ['متابعة القبول أو الاعتذار', 'Follow acceptance or an apology']], '/supplier/#/quotes'),
  F('supplier', 'assignment', 'استلام الإسناد', 'Receiving the assignment',
    'لما يتم اختيارك تشوف تفاصيل الرحلة المسندة لشاحنتك وتجهّز السائق والمستندات.',
    'When you are chosen you see the trip details assigned to your truck and prepare the driver and documents.',
    [['تفاصيل الرحلة المسندة', 'The assigned trip details'], ['ربط السائق بالكود أو الموبايل', 'Link the driver by code or mobile'], ['تأكيدات العهدة والأوزان', 'Cargo and weight confirmations']], '/supplier/#/home'),
  F('supplier', 'settlement', 'التسوية والمستحقات', 'Settlement and dues',
    'مستحقاتك واعتماد التسوية في كشف الحساب، وكل حركة مربوطة برحلتها.',
    'Your dues and the settlement approval in the account statement, with every movement tied to its trip.',
    [['اعتماد التسوية', 'Settlement approval'], ['كشف حساب بالحركة', 'A statement of movements'], ['المتبقي والمستحق', 'What remains and what is due']], '/supplier/#/account'),

  // ---------- السائق ----------
  F('driver', 'trip-accept', 'استلام الرحلة', 'Taking the trip',
    'تشوف الرحلة الحالية أو دعوات الربط من الملاك والوكلاء، وتقبل وتبدأ التنفيذ.',
    'You see the current trip or link invitations from owners and agents, accept, and start execution.',
    [['تفاصيل الرحلة قبل القبول', 'Trip details before accepting'], ['دعوات الربط بالكود أو الموبايل', 'Link invitations by code or mobile'], ['حالة الرحلة في كل مرحلة', 'The trip status at every stage']], '/driver/#/home'),
  F('driver', 'cargo-confirm', 'تأكيد العهدة', 'Confirming the cargo',
    'تأكّد استلام العهدة قبل التحرك، وتسجّل وزن التحميل بعد التحميل — العهدة مسؤولية موثّقة.',
    'You confirm receiving the cargo before moving, and record the loading weight after loading — the cargo is a documented responsibility.',
    [['تأكيد العهدة قبل التحرك', 'Confirm the cargo before moving'], ['وزن التحميل بعد التحميل', 'Loading weight after loading'], ['وزن التفريغ عند التسليم', 'Unloading weight at delivery']], '/driver/#/home'),
  F('driver', 'docs-upload', 'رفع مستندات التحميل والتسليم', 'Uploading loading and delivery documents',
    'ترفع صورة مستند الاستلام وإثبات التسليم الموقّع من الشاشة نفسها.',
    'You upload the receipt document photo and the signed proof of delivery from the same screen.',
    [['صورة مستند الاستلام', 'A photo of the receipt document'], ['إثبات تسليم موقّع', 'A signed proof of delivery'], ['مستندات مربوطة بالرحلة', 'Documents tied to the trip']], '/driver/#/home'),
  F('driver', 'share-location', 'مشاركة الموقع أثناء السير', 'Sharing location while driving',
    'تشارك موقعك المباشر من التحميل لحد التفريغ، والعميل والتشغيل بيشوفوا التقدم.',
    'You share your live location from loading to unloading, and the client and operations see the progress.',
    [['موقع مباشر أثناء السير', 'Live location while driving'], ['السرعة وآخر تحديث', 'Speed and last update'], ['يتوقف لما الرحلة تخلص', 'Stops when the trip ends']], '/driver/#/home'),
  F('driver', 'road-expenses', 'مصاريف الطريق', 'Road expenses',
    'ترفع إيصالات مصروفات الطريق في مستندات الرحلة، فمتتحسبش عليك.',
    'You upload road expense receipts into the trip documents so they are not charged to you.',
    [['رفع إيصال لكل مصروف', 'Upload a receipt per expense'], ['مربوط بالرحلة', 'Tied to the trip'], ['مراجعة التشغيل قبل الاعتماد', 'Operations review before approval']], '/driver/#/docs'),

  // ---------- الوكيل ----------
  F('agent', 'recruit', 'استقطاب وربط السائقين والملاك', 'Recruiting and linking drivers and owners',
    'تشارك رابط التسجيل الخاص بك، وتربط المسجلين بالكود أو الموبايل بحسابك.',
    'You share your own registration link and link registrants to your account by code or mobile.',
    [['رابط تسجيل باسمك', 'A registration link under your name'], ['دعوة ربط بالكود أو الموبايل', 'A link invitation by code or mobile'], ['متابعة حالة كل مسجّل', 'Follow each registrant status']], '/agent/#/home', true),
  F('agent', 'approval-followup', 'متابعة الاعتماد', 'Following approval',
    'تتابع اعتماد مستندات وحسابات المسجلين عن طريقك قبل ما يشتغلوا.',
    'You follow the document and account approval of the people registered through you before they start working.',
    [['حالة المستندات لكل مسجّل', 'Document status per registrant'], ['الاعتماد أو الرفض بسبب', 'Approval, or rejection with a reason'], ['تنبيه بالناقص', 'An alert for what is missing']], '/agent/#/home', true),
  F('agent', 'commission', 'العمولة', 'Commission',
    'عمولاتك المستحقة والمدفوعات من لوحة الوكيل، مربوطة بالرحلات اللي اتنفذت.',
    'Your due commissions and payments from the agent panel, tied to the trips that were executed.',
    [['عمولة كل رحلة', 'Commission per trip'], ['المستحق والمدفوع', 'Due and paid'], ['كشف حساب بالحركة', 'A statement of movements']], '/agent/#/home', true),

  // ---------- التشغيل ----------
  F('staff', 'request-review', 'مراجعة الطلبات', 'Reviewing requests',
    'تفتح الطلبات الجديدة وتتأكد من المسار والكمية والعهدة والبوليصة قبل التسعير.',
    'You open new requests and verify the route, quantity, cargo and waybill before pricing.',
    [['الطلب كما كتبه العميل', 'The request as the client wrote it'], ['نواقص الطلب', 'What the request is missing'], ['قرار: للتسعير أو للتوضيح', 'A decision: to pricing or back for clarification']], '/staff/#/offers'),
  F('staff', 'pricing-offers', 'التسعير وإرسال العروض', 'Pricing and sending offers',
    'تسعّر الطلب وتبعت العرض للعميل، وتختار من عروض الموردين اللي جت.',
    'You price the request and send the offer to the client, and choose among the supplier offers received.',
    [['تسعير من شرائح الأسعار', 'Pricing from the rate tiers'], ['إرسال العرض للعميل', 'Send the offer to the client'], ['مقارنة عروض الموردين', 'Compare supplier offers']], '/staff/#/quotes'),
  F('staff', 'assign', 'الإسناد لمالك أو وكيل', 'Assigning to an owner or agent',
    'تفتح أمر الشغل وتسند الشاحنة والسائق، ورابط التتبع بيتولد تلقائيًا.',
    'You open the work order and assign the truck and driver, and the tracking link is generated automatically.',
    [['إسناد الشاحنة والسائق', 'Assign the truck and driver'], ['رابط تتبع للعميل', 'A tracking link for the client'], ['بدء التنفيذ', 'Start execution']], '/staff/#/operations'),
  F('staff', 'execution-followup', 'متابعة المراحل والخريطة', 'Following stages and the map',
    'تراقب التحميل والطريق والتسليم وتأكيدات العهدة على الخريطة في نفس الشاشة.',
    'You watch loading, the road and delivery, and the cargo confirmations on the map in the same screen.',
    [['كل الرحلات الجارية', 'Every running trip'], ['تأكيدات العهدة', 'Cargo confirmations'], ['تنبيه لو الرحلة واقفة', 'An alert when a trip stalls']], '/staff/#/tracking'),
  F('staff', 'shortage-incident', 'العجز والنزاعات', 'Shortages and disputes',
    'تراجع فروق الأوزان وحوادث التشغيل وتقرر: اعتماد أو تحفّظ أو نزاع.',
    'You review weight differences and operations incidents and decide: approve, note, or dispute.',
    [['فرق الوزن بين التحميل والتسليم', 'The weight difference between loading and delivery'], ['حادث مربوط بالرحلة', 'An incident tied to the trip'], ['قرار مسجّل باسمك', 'A decision recorded under your name']], '/staff/#/shortages'),

  // ---------- الإدارة ----------
  F('owner', 'users-perms', 'المستخدمون والصلاحيات', 'Users and permissions',
    'تضيف الموظفين وتحدد صلاحيات كل واحد بقسم، وكل واحد يشوف اللي يخصه بس.',
    'You add staff and set each one\'s permissions by section, and each sees only what concerns them.',
    [['دور وصلاحيات لكل مستخدم', 'A role and permissions per user'], ['أقسام مسموحة وممنوعة', 'Sections allowed and denied'], ['سجل من فتح إيه', 'A log of who opened what']], '/staff/#/users'),
  F('owner', 'audit', 'سجل التدقيق', 'Audit log',
    'كل حركة حساسة بتتسجل: مين عملها وامتى وعلى أنهي سجل — من غير مسح.',
    'Every sensitive action is recorded: who did it, when, and on which record — with no deletion.',
    [['من وامتى وأنهي سجل', 'Who, when, and which record'], ['تغيير الإعدادات والحذف', 'Settings changes and deletions'], ['بحث وفلترة', 'Search and filter']], '/staff/#/audit'),
  F('owner', 'reports', 'التقارير', 'Reports',
    'تقارير التشغيل والتحصيل والمؤشرات من نفس البيانات، والأرقام من الحسابات مش محسوبة في الواجهة.',
    'Operations, collection and KPI reports from the same data, with numbers from the accounts and nothing computed in the UI.',
    [['تقارير جاهزة ومفلترة', 'Ready, filterable reports'], ['تصدير من أي شاشة فيها جدول', 'Export from any screen with a table'], ['نفس الرقم في كل شاشة', 'The same number on every screen']], '/staff/#/reports'),
  F('owner', 'backup', 'النسخ الاحتياطي', 'Backup',
    'نسخة منزّلة على جهازك وتنبيه لو عدّى أسبوع من غير نسخة.',
    'A copy downloaded to your device and an alert if a week passes without one.',
    [['نسخة كاملة بضغطة', 'A full copy in one click'], ['تنبيه التقادم', 'A staleness alert'], ['استعادة من نسخة', 'Restore from a copy']], '/staff/#/backup'),
];

const byKey = (role) => ROLES.find((r) => r.key === role) || null;
// مميزات دور: الوكيل = (المالك ∪ العميل) + الخاصة به. كل ميزة معاها via (مين أصلها)
// وown:true للميزة الخاصة بالوكيل — فالفرق بين الاتحاد والخاص ظاهر للشاشة والتيست.
function featsOf(role) {
  if (role === 'agent') {
    const out = []; const seen = new Set();
    for (const src of AGENT_UNION) {
      for (const f of FEATURES.filter((x) => x.role === src)) {
        if (seen.has(f.slug)) continue; seen.add(f.slug);
        const { role: _x, ...rest } = f; out.push(Object.assign(rest, { via: src, own: false }));
      }
    }
    for (const f of FEATURES.filter((x) => x.role === 'agent')) {
      if (seen.has(f.slug)) continue; seen.add(f.slug);
      const { role: _x, ...rest } = f; out.push(Object.assign(rest, { via: 'agent', own: true }));
    }
    return out;
  }
  return FEATURES.filter((f) => f.role === role).map(({ role: _x, ...f }) => Object.assign(f, { via: role }));
}
function list(role) {
  const r = byKey(role); if (!r) return null;
  return { role: r, features: featsOf(role) };
}
function get(role, slug) {
  const r = byKey(role); if (!r) return null;
  const sibs = featsOf(role);
  const i = sibs.findIndex((x) => x.slug === slug); if (i < 0) return null;
  return { role: r, feature: sibs[i], prev: i > 0 ? { slug: sibs[i - 1].slug, title: sibs[i - 1].title } : null, next: i < sibs.length - 1 ? { slug: sibs[i + 1].slug, title: sibs[i + 1].title } : null };
}
function roles() { return ROLES.map((r) => ({ key: r.key, label: r.label, blurb: r.blurb, count: featsOf(r.key).length, own_count: r.key === 'agent' ? FEATURES.filter((f) => f.role === 'agent').length : null })); }

async function route({ req, res, url, p, method, u, send, bad }) {
  if (p[0] !== 'featurecat') return false;
  if (!u) throw bad('سجّل الدخول الأول');
  if (method === 'GET' && !p[1]) return send(res, 200, { roles: roles() }), true;
  if (method === 'GET' && p[1] && !p[2]) {
    const r = list(String(p[1])); if (!r) { send(res, 404, { error: 'دور غير معروف' }); return true; }
    return send(res, 200, r), true;
  }
  if (method === 'GET' && p[1] && p[2]) {
    const r = get(String(p[1]), String(p[2])); if (!r) { send(res, 404, { error: 'صفحة ميزة غير موجودة' }); return true; }
    return send(res, 200, r), true;
  }
  return false;
}

module.exports = { route, ROLES, FEATURES, AGENT_UNION, featsOf, roles, list, get };
