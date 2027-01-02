'use strict';
// ============================================================================
// moneyrule.js — قاعدة الفلوس (المكان الوحيد)
//
// ٣١ ديسمبر ٢٠٢٦ (قرار محمد عبر main — النقلة المرجعية: مالك ٨٬٠٠٠ ⇒ عميل ١٠٬٣٠٠ ·
//   تأمين ١٬٣٠٠ · ديزل ٨٠٠ · وكيل ٢٠٠):
//
//   الأساس B = سعر المالك ÷ نسبة المالك (٠٫٨٠)            ⇒ ٨٬٠٠٠ ÷ ٠٫٨٠ = ١٠٬٠٠٠
//   ١) التأمين            = نسبة التأمين × B               ⇒ ٠٫١٣ × B = ١٬٣٠٠
//   ٢) ديزل (الإجمالي)    = نسبة العمولة × B               ⇒ ٠٫٠٨ × B = ٨٠٠
//      ومنه الإداري      = نسبة الإداري × B                ⇒ ٠٫٠٣ × B = ٣٠٠
//      والباقي عمولة صافية = ٨٠٠ − ٣٠٠ = ٥٠٠
//   ٣) الوكيل             = نسبة الوكيل × B                ⇒ ٠٫٠٢ × B = ٢٠٠
//   ٤) سعر النقل للعميل   = B + الإداري                    ⇒ ١٠٬٣٠٠
//   ٥) الضريبة            = نسبة الضريبة × (سعر النقل + الإضافات)
//
//   الهوية: المالك + التأمين + ديزل + الوكيل = سعر النقل + الإداري  (بتقفل على القرش)
//   ٨٬٠٠٠ + ١٬٣٠٠ + ٨٠٠ + ٢٠٠ = ١٠٬٣٠٠ ✓
//
//   مفيش خصم من المالك: المالك بياخد سعره كامل، والعميل بيدفع ١٫٢٨٧٥ فوقه
//   (١٠٬٣٠٠ ÷ ٨٬٠٠٠) لأن ١٫٠٣ ÷ ٠٫٨٠ = ١٫٢٨٧٥. الموديل القديم (٢٠٪ مخصومة من
//   سعر العربية) اتشال بالكامل — كان بيحسب رقم مختلف.
//
// قواعد ثابتة في الملف ده:
//   • مفيش نسبة مكتوبة هنا. الافتراضيات في ratedefaults.js، والشغّال من الإعدادات.
//   • مفيش محرك تاني بيحسب فلوس: pricelayer · clientprice · compute · invoices · bol
//     كلهم بيقروا من هنا.
//   • الإضافات (طريق · عطلة · انتظار) بنود مارّة: بتتضاف على فاتورة العميل بالظبط،
//     من غير نسبة ومن غير إداري.
// ============================================================================
const RD = require('./ratedefaults');

// تقريب القرش — نفس دالة باقي الملفات المالية
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const pctOk = (v, d) => (v == null || v === '' || !Number.isFinite(+v) || +v < 0 || +v >= 0.9) ? d : +v;

// النسب الشغّالة. override بييجي من الإعدادات أو من نداء واحد (شاشة/تيست) — الترتيب: override > الإعدادات > الافتراضي.
function cfg(over, settings) {
  const o = over || {};
  // ٣١ ديسمبر ٢٠٢٦: لو النداء مرّر override جزئي، باقي النسب بتتكمل من الإعدادات (getSettings بيرجّع
  //   DEFAULT_SETTINGS مدمجة) — مش من رقم مكتوب. قبل كده كان S = {} فالنداء الجزئي بيرفض.
  const S = settings || (() => { try { return require('./db').getSettings() || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'moneyrule.js:42' }); return {}; } })();
  // ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد: مفيش احتياطي مخفي): النداء الصريح (override) بيكسب، وبعده الإعداد،
  //   ومفيش قيمة مكتوبة في الكود. الإعداد الناقص = رفض صريح بدل رقم مخفي.
  const need = (k, ov) => {
    const v = ov != null ? ov : S[k];
    if (v == null || String(v).trim() === '') {
      const e = new Error('النسبة «' + k + '» مش مسجّلة في الإعدادات — سجّلها الأول'); e.code = 'RATE_NOT_SET'; e.key = k; throw e;
    }
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n >= 1) {
      const e = new Error('النسبة «' + k + '» غير صالحة (' + v + ') — لازم كسر من ٠ لأقل من ١'); e.code = 'RATE_INVALID'; e.key = k; throw e;
    }
    return n;
  };
  const pick = (k, ov) => need(k, ov);
  // قرار محمد ٢٨٢ (٢ يناير ٢٠٢٧ ٦:٣٨ص): «التأمين يبعد عن المالك دلوقتي خالص».
  //   مفتاح واحد (owner_insurance_on، افتراضي مقفول). الحقل والمعدل بيفضلوا في الموديل،
  //   والنسبة بتتقفل على صفر — ترجع لما يبقى فيه بوليصة حقيقية.
  // COMPANY-INSURANCE-SEPARATE: مفتاح تأمين الشركة مستقل عن مفتاح المالك (owner_insurance_on).
  const insOn = (() => { const v = (o.ins_on != null ? o.ins_on : S.company_insurance_on); return /^(on|true|1|yes|نعم)$/i.test(String(v == null ? 'on' : v).trim()); })();
  return {
    owner: pick('truck_pct', o.owner, RD.DEFAULT_TRUCK_PCT),                  // نصيب المالك من B
    ins_on: insOn,
    ins_reserve: insOn ? pick('insurance_reserve_pct', o.ins_reserve, RD.DEFAULT_INSURANCE_RESERVE_PCT) : 0,
    // نسبة ديزل: مفتاح واحد مقروء بترتيب — diesel_pct (الرسمي) ثم commission_pct ثم diesel_commission_pct القديم.
    //   التلاتة كانوا موجودين في الكود بنسب مختلفة (٠٫٠٧ / ٠٫٠٧ / ٠٫٠٨) — أي واحد مسجّل في الإعدادات بيفضل شغال.
    diesel: need('diesel_pct', o.diesel != null ? o.diesel
      : (S.diesel_pct != null ? S.diesel_pct
      : (S.commission_pct != null ? S.commission_pct
      : (S.diesel_commission_pct != null ? S.diesel_commission_pct : o.comm)))),
    agent: pick('agent_commission_pct', o.agent, RD.DEFAULT_AGENT_PCT),
    // AGENT-MODE-AMOUNT (قرار محمد ٢ يناير ٢٠٢٧ عبر main): الوكيل نسبة أو مبلغ ثابت — زي التأمين بالظبط.
    agent_mode: (String(o.agent_mode != null ? o.agent_mode : (S.agent_mode || '')).trim() === 'amount') ? 'amount' : 'percent',
    agent_fixed: (() => { const v = +(o.agent_fixed != null ? o.agent_fixed : (o.agent_fixed_amount != null ? o.agent_fixed_amount : S.agent_fixed_amount)); return Number.isFinite(v) && v >= 0 ? r2(v) : 0; })(),
    admin: pick('admin_fee_pct', o.admin, RD.DEFAULT_ADMIN_ON_TOP_PCT),
    vat: pick('vat_rate', o.vat),
    // التأمينات نسبة أو مبلغ ثابت لكل نقلة.
    ins_mode: (String(o.ins_mode != null ? o.ins_mode : S.insurance_mode || '').trim() === 'fixed') ? 'fixed' : 'percent',
    ins_fixed: (() => { if (!insOn) return 0; const v = +(o.ins_fixed != null ? o.ins_fixed : S.insurance_fixed_amount); return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : 0; })(),
    // مفتاح صريح للتأمين: صفر مسموح بس لما يتقال صريح. غيابه = التأمين شغال.
    // ١ يناير ٢٠٢٧ (قرار محمد): العميل بيدفع ١٠٣٪ دايمًا. لو التأمين مقفول، الـ١٣٪ بتتحوّل لمين؟
    //   ins_off_share: 'diesel' (الافتراضي — صافي ديزل يبقى ٨٪ + ١٣٪) · 'owner'. القيمة 'client' اتشالت
    //   نهائيًا ١ يناير ٢٠٢٧ (قرار محمد) — العميل ١٠٣٪ في كل الحالات، وأي محاولة لكتابتها بترفض.
    // ١ يناير ٢٠٢٧ (قرار محمد عبر main): القيمة 'client' **اتشالت نهائيًا** — العميل بيدفع ١٠٣٪ في كل
    //   الحالات، ولو حد بعت 'client' النظام يرفضه برسالة واضحة (مش يتجاهله). العلامة تحت بتوصل الرفض
    //   لـbuild/split. القيم المتاحة: diesel (افتراضي) · owner.
    ins_off_share: (() => { const v = String((o.ins_off_share != null ? o.ins_off_share : (S.ins_off_share != null ? S.ins_off_share : 'diesel')) || '').trim().toLowerCase(); return v === 'owner' ? 'owner' : 'diesel'; })(),
    ins_off_share_client_removed: (() => { const v = String((o.ins_off_share != null ? o.ins_off_share : (S.ins_off_share != null ? S.ins_off_share : 'diesel')) || '').trim().toLowerCase(); return v === 'client'; })(),
    // MONEY-PCT-BASIS (قرار محمد ١ يناير ٢٠٢٧ عبر main): 'paid' = الافتراضي — النسب على المدفوع.
    //   'pre' و'legacy' فاضلين للمقارنة والتشخيص بس.
    basis: (() => { const v = String((o.basis != null ? o.basis : (S.money_pct_basis != null ? S.money_pct_basis : 'm436')) || '').trim().toLowerCase(); return (v === 'paid' || v === 'pre' || v === 'm436') ? v : 'm436'; })(),
    ins_off: !insOn ? true : (String(o.ins_off != null ? o.ins_off : (S.insurance_off != null ? S.insurance_off : '')).trim() === '1'
      || String(o.ins_off != null ? o.ins_off : (S.insurance_off != null ? S.insurance_off : '')).trim().toLowerCase() === 'true'),
  };
}

// قراءة الإعدادات من قاعدة النظام. الفشل بيرجع الافتراضيات — الحساب مايوقعش، والافتراضي هو قرار محمد.
function cfgFromDb(over) {
  let S = {};
  try { S = require('./db').getSettings() || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'moneyrule.js:81' }); S = {}; }
  return cfg(over, S);
}

// الأساس B من سعر المالك — الدالة الوحيدة اللي بتعرّفه.
// B-IS-INPUT (قرار محمد ٢ يناير ٢٠٢٧ عبر main، 12:12 ص): خانة «سعر المورد» بتشيل **الناولون (B) نفسه**
//   — مفيش قسمة على نسبة المالك. المالك = نسبة المالك × B (٨٠٪ منه). الحجة من أرقامه: عرض ١٠٠ ج على النقلة
//   ⇒ العميل ١٠٣٬٠٠٠ · المالك ٨٠٪ = ٨٠٬٠٠٠ · والباقي لديزل. قبل كده كان المدخل بيتفسر كنصيب المالك
//   وبيتقسم على ٠٫٨٠ — فكان بيطلع B = ١٢٥٬٠٠٠ وسعر عميل ١٢٨٬٧٥٠ لنفس المدخل.
function baseB(ownerPrice, c) {
  const P = +ownerPrice;
  const share = +(c && c.owner);
  if (!(P > 0) || !(share > 0)) return null;
  return r2(P);
}

// ---------------------------------------------------------------------------
// build(ownerPrice, opts) — كل أرقام القاعدة من سعر المالك لوحده.
//   ownerPrice : سعر المالك المتفق عليه — الرقم الوحيد المطلوب.
//   opts.extras      : بنود مارّة على العميل (طريق · عطلة · انتظار · مصروفات) — من غير إداري.
//   opts.hasAgent    : false = مفيش وكيل على العربية ⇒ نصيب الوكيل صفر ويروح لديزل.
//   opts.cfg / opts.settings : تجاوز النسب (شاشة/تيست).
// ---------------------------------------------------------------------------
function build(ownerPrice, opts) {
  const o = opts || {};
  const P = +ownerPrice;
  if (!(P > 0)) return { ok: false, code: 'NO_OWNER_PRICE', message: 'سعر المالك المتفق عليه مش مسجّل — القاعدة محتاجة رقم موجب' };
  const c = (o.cfg || o.settings) ? cfg(o.cfg || {}, o.settings) : cfgFromDb(o);
  if (o.basis === 'paid' || o.basis === 'pre' || o.basis === 'm436') c.basis = o.basis;   // MONEY-PCT-BASIS: النداء الصريح بيكسب
  const B = baseB(P, c);
  // INS-OFF-SHARE-CLIENT-REMOVED (قرار محمد ١ يناير ٢٠٢٧): 'client' مابقتش قيمة — العميل ١٠٣٪ دايمًا.
  if (c.ins_off_share_client_removed) return { ok: false, code: 'INS_OFF_SHARE_CLIENT_REMOVED',
    message: 'قيمة ins_off_share «client» اتشالت: العميل بيدفع ١٠٣٪ في كل الحالات. القيم المتاحة: diesel (افتراضي) أو owner.' };
  if (!B) return { ok: false, code: 'BAD_OWNER_PCT', message: 'نسبة المالك غير صالحة (' + c.owner + ') — مش ممكن نطلع الأساس B' };
  const hasAgent = o.hasAgent !== false;
  // AGENT-IS-COST (قرار محمد ٢ يناير ٢٠٢٧ عبر main، 12:15 ص): «ديزل ممكن تدفع للوكيل أكتر من النسبة —
  //   يعني تكلفة مش نسبة». ٢٪ × نصيب المالك = **افتراضي** لما مفيش مبلغ متسجل للوكيل على النقلة؛
  //   لو فيه مبلغ متسجل (أكتر أو أقل) هو اللي بيتحسب. المالك ما بيتأثرش، وديزل = الباقي.
  const _agentRec = (o.agentAmount != null && Number.isFinite(+o.agentAmount) && +o.agentAmount >= 0) ? r2(+o.agentAmount) : null;
  const extras = r2(Math.max(0, +o.extras || 0));

  // التأمين: نسبة من B، أو مبلغ ثابت بالجنيه، أو صفر **معلن** بمفتاح صريح.
  let insuranceReserve;
  if (c.ins_mode === 'fixed') insuranceReserve = r2(c.ins_fixed);
  else if (c.ins_off) insuranceReserve = 0;
  else insuranceReserve = r2(B * c.ins_reserve);
  if (c.ins_mode !== 'fixed' && !c.ins_off && !(insuranceReserve > 0)) {
    return {
      ok: false, code: 'INSURANCE_ZERO',
      message: 'التأمين طلع صفر — نسبة التأمين مش مسجّلة أو صفر. الحساب بيقف بدل ما التأمين يسقط بصمت. '
        + 'سجّل النسبة (insurance_reserve_pct) أو أعلن إيقافه صريح (insurance_off=1).',
    };
  }

  // ١ يناير ٢٠٢٧ (قرار محمد — التأمين المقفول): العميل بيدفع ١٠٣٪ برضه (نولون + ٣٪ إداري + ١٣٪ تأمين).
  //   لو التأمين مقفول، الـ١٣٪ **مش بتتشال من السعر** — بتتحوّل حسب ins_off_share: ديزل (افتراضي) أو المالك أو العميل.
  const insOffAmt = (c.ins_mode !== 'fixed' && c.ins_off) ? r2(B * c.ins_reserve) : 0;
  const _insToOwner = insOffAmt > 0 && c.ins_off_share === 'owner' ? insOffAmt : 0;
  const _insToDiesel = insOffAmt > 0 && c.ins_off_share !== 'owner' && c.ins_off_share !== 'client' ? insOffAmt : 0;
  const owner = r2(P + _insToOwner);
  // PRICELAYER-AGENT-BASE (قرار محمد ١ يناير ٢٠٢٧): عمولة الوكيل = ٢٪ × **نصيب العربية** (مش الأساس)،
  //   والفرق بيتخصم من عمولة ديزل. مثال محمد: ناولون ١٠٬٠٠٠ / عربية ٨٬٠٠٠ ⇒ الوكيل ١٦٠ بدل ٢٠٠
  //   وصافي ديزل +٤٠. سطر العميل ما بيتغيّرش (١٠٣٪ في كل الحالات) لأن الفرق بيروح لديزل مش للعميل.
  // M436 (قرار محمد ١ يناير ٢٠٢٧ — M-436): من سعر المالك لسعر العميل.
  //   B = سعر المالك ÷ ٠٫٨٠ · الإداري ٣٪ × B · العميل = B + الإداري · وكيل ٢٪ × سعر المالك · ديزل ٨٪ × B + فرق الوكيل.
  if (c.basis === 'm436') {
    // CLIENT103 (قرار محمد ٢ يناير ٢٠٢٧ عبر main): سعر العميل = سعر العربية + ٣٪ (مش × ١٫٢٠) ·
    //   المالك = ٨٠٪ × الناولون · الوكيل = ٢٪ × نصيب المالك · **التأمين = ١٣٪ × سعر العميل** ·
    //   وديزل = الباقي. مثال محمد: ناولون ١٠٠٬٠٠٠ ⇒ عميل ١٠٣٬٠٠٠ · مالك ٨٠٬٠٠٠ · وكيل ١٬٦٠٠ ·
    //   تأمين ١٣٬٣٩٠ · ديزل ٨٬٠١٠. قبل كده كان التأمين ١٣٪ × B = ١٣٬٠٠٠ وديزل ٨٬٤٠٠ (فرق ٣٩٠).
    // ADMIN-ON-CLIENT-TOTAL (قرار محمد ٢ يناير ٢٠٢٧ — 345234926): الإداري ٣٪ على إجمالي سعر العميل
    //   (الناولون + الإضافات) مش على الناولون لوحده. ناولون ١٠٬٠٠٠ + إضافة ١٬٠٠٠ ⇒ إداري ٣٣٠ (كان ٣٠٠).
    // TRIP-DISCOUNT (قرار محمد ٢ يناير ٢٠٢٧ — 345258508): الخصم حقل على النقلة، بيتحدد عند تأكيد الحسابات
    //   بصلاحية أدمن/حسابات، والإداري ٣٪ بيتحسب **بعده** (على اللي العميل بيدفعه فعلاً).
    const _disc = r2(Math.max(0, +o.discount || 0));
    const admin = r2(r2(B + extras - _disc) * c.admin);
    const _T = r2(B + admin);
    // قرار محمد ٢٨٢ (٢ يناير ٢٠٢٧ ٦:٣٨ص): المالك = الناولون − عمولة ديزل بس (مفيش تأمين عليه)،
    //   والوكيل بند تكلفة ٢٪ × الناولون (أو المبلغ المتسجل). مثال محمد بالحرف:
    //   ناولون ١٠٬٠٠٠ ⇒ عميل ١٠٬٣٠٠ · مالك ٩٬٣٠٠ · وكيل ٢٠٠ · ديزل ٨٠٠.
    const agent = hasAgent ? (_agentRec != null ? _agentRec : (c.agent_mode === 'amount' ? r2(c.agent_fixed) : r2(B * c.agent))) : 0;
    // M436-INSURANCE-OWNER (قرار محمد ٢ يناير ٢٠٢٧ ٣:٣٩م عبر main — رسالة 343893714):
    //   «تسعير مع النقلة ١٠٠ / إدارية ٣ / عميل ١٠٣ / مالك ٨٠ / ديزل ٢٣ تدفع منهم الوكيل والتأمين».
    //   التأمين ١٣٪ × الناولون بيتخصم من المالك (مش بند على العميل)، وديزل = الباقي بعد المالك
    //   والتأمين والوكيل = ٨٪. مثال محمد على ١٠٬٠٠٠: عميل ١٠٬٣٠٠ · مالك ٨٬٠٠٠ · تأمين ١٬٣٠٠
    //   · ديزل ١٬٠٠٠ (منها وكيل ٢٠٠) ⇒ صافي ٨٠٠. ده **بيلغي** قرار ٢٨٢ (٦:٣٨ص نفس اليوم).
    //   الحساب بيتنادى وقت إنشاء النقلة — النقلات والفواتير وكشوف الملاك القديمة مش بتتحسب تاني.
    // M436-DIESEL-POOLS (قرار محمد ٢ يناير ٢٠٢٧ ٣:٥٥م عبر main): «ديزل 23 وتوزع من ديزل».
    //   المالك = ٨٠٪ × الناولون **ثابت** (مش ٩٣ ناقص تأمين)، وديزل = الباقي = ٢٣٪ (فيه الإداري ٣٪)،
    //   والوكيل ٢٪ والتأمين ١٣٪ **مصروفين من ديزل** ⇒ صافي ديزل ٨٪. تأمين مقفول ⇒ صافي ٢١٪ والمالك ٨٠.
    //   (بيلغي نموذج «التأمين من المالك» اللي كان مكتوب هنا قبل ٣:٥٥م — متعملوش.)
    const ownerShare = r2(B * c.owner);
    const _insAmt = c.ins_mode === 'fixed' ? r2(c.ins_fixed) : (c.ins_off ? 0 : r2(B * c.ins_reserve));
    const dieselTotal = r2(_T - ownerShare);                    // ديزل = الباقي بعد المالك (فيه الإداري)
    const dieselNetAfter = r2(r2(dieselTotal - agent) - _insAmt);   // صافي ديزل بعد الوكيل والتأمين = ٨٪
    const commissionNet = r2(dieselNetAfter - admin);           // تعريف commission_net القديم (بعد الإداري)
    // INSURANCE-ANY-AMOUNT (قرار محمد ٢ يناير ٢٠٢٧): «تحاسب التأمين مهما كان المبلغ» — مفيش سقف ومفيش
    //   رفض بسبب كبر التأمين. الرفض الوحيد إن العميل مابيغطيش المالك + التأمين + الوكيل (نصيب ديزل ≤ ٠).
    //   لو الإداري أكبر من نصيب ديزل، الصافي بيطلع سالب وبيتسجل تحذير — النقلة بتعدّي مش بتتقفل.
    // AGENT/INSURANCE-ARE-COSTS (قرار محمد ٢ يناير ٢٠٢٧): مفيش رفض بسبب نصيب ديزل — «تحذير مش رفض».
    //   الوكيل والتأمين تكاليف، وديزل الباقي؛ ممكن يطلع سالب وبيتسجل تحذير والفاتورة بتكمل.
    const preVat = r2(_T + extras);
    const _sum = r2(ownerShare + dieselTotal);
    return { ok: true, closes: _sum === r2(_T), model: 'm436', pct_basis: 'm436',
      truck: ownerShare, owner: ownerShare, base_b: B, diff: r2(_T - ownerShare), client_price: _T, rule_client: _sum, deviation: r2(_T - _sum),
      insurance_reserve: _insAmt, agent, admin, admin_base: B,
      diesel: dieselTotal, diesel_net: commissionNet, commission_net: commissionNet, diesel_plus_admin: dieselTotal, diesel_net_after_agent: dieselNetAfter, diesel_net_after_agent_and_insurance: dieselNetAfter,
      extras, pre_vat: preVat, vat: r2(preVat * c.vat), total: r2(preVat + r2(preVat * c.vat)),
      pct: { owner: c.owner, admin: c.admin, agent: hasAgent ? c.agent : 0, ins_reserve: c.ins_reserve, vat: c.vat, diesel: (B > 0 ? r2(dieselTotal / B) : c.diesel) },
      insurance_mode: c.ins_mode, insurance_fixed: c.ins_fixed, insurance_off: c.ins_off,
      has_agent: hasAgent,
      warnings: (() => {
        const w = [];
        if (!(dieselTotal > 0)) w.push('نصيب ديزل بالسالب (' + dieselTotal + '): المالك ' + ownerShare + ' + التأمين ' + _insAmt + ' + الوكيل ' + agent + ' أكبر من سعر العميل ' + _T + ' — النقلة عدّت بتحذير');
        else if (!(commissionNet > 0)) w.push('صافي ديزل بالسالب (' + commissionNet + '): الإداري ' + admin + ' أكبر من نصيب ديزل ' + dieselTotal + ' — النقلة عدّت بتحذير');
        return w;
      })() };
  }
  // ==========================================================================
  // MONEY-PCT-BASIS 'paid' (قرار محمد ١ يناير ٢٠٢٧ عبر main): النسب على المدفوع.
  //   الـgross-up بقى بيحل المعادلة: T = (سعر المالك + تأمين ثابت) ÷ (١ − ديزل − وكيل − تأمين).
  //   المالك بياخد سعره كامل، وديزل/التأمين/الوكيل نسب من T، والمجموع بيقفل على T.
  // ==========================================================================
  if (c.basis !== 'legacy') {
    const _insPct = c.ins_mode === 'fixed' ? 0 : (c.ins_off ? 0 : c.ins_reserve);
    const _ourPct = r2(c.diesel + (hasAgent ? c.agent : 0) + _insPct);
    const _den = r2(1 - _ourPct);
    if (!(_den > 0)) return { ok: false, code: 'BAD_PERCENTAGES', message: 'مجموع النسب (' + _ourPct + ') مش سايب حصة للمالك — راجع الإعدادات' };
    const _fixedIns = c.ins_mode === 'fixed' ? r2(c.ins_fixed) : 0;
    const _T = r2((P + _fixedIns) / _den);
    const admin = r2(_T * c.admin);
    const agentLine = r2(_T * c.agent);
    const agent = hasAgent ? agentLine : 0;
    const dieselTotal = r2(_T * c.diesel + (hasAgent ? 0 : agentLine));
    const commissionNet = r2(dieselTotal - admin);
    const insuranceReserve = c.ins_mode === 'fixed' ? _fixedIns : (c.ins_off ? 0 : r2(_T * c.ins_reserve));
    const preVat = r2(_T + extras);
    const vat = r2(preVat * c.vat);
    const closes = r2(r2(r2(P + insuranceReserve) + dieselTotal) + agent) === r2(_T);
    return { ok: true, closes, model: 'pct-' + c.basis, pct_basis: c.basis,
      truck: P, owner: P, base_b: B, diff: r2(_T - P), client_price: _T, insurance_reserve: insuranceReserve,
      diesel: dieselTotal, diesel_net: commissionNet, commission_net: commissionNet, admin, diesel_plus_admin: dieselTotal,
      agent, extras, pre_vat: preVat, vat, total: r2(preVat + vat),
      pct: { owner: c.owner, admin: c.admin, agent: hasAgent ? c.agent : 0, ins_reserve: c.ins_reserve, vat: c.vat, diesel: (B > 0 ? r2(dieselTotal / B) : c.diesel) },
      insurance_mode: c.ins_mode, insurance_fixed: c.ins_fixed, insurance_off: c.ins_off,
      has_agent: hasAgent, warnings: [] };
  }
  const agentLine = r2(B * c.agent);                 // المرجع القديم: ٢٪ × الأساس
  const agentShare = r2(owner * c.agent);            // الجديد: ٢٪ × نصيب العربية
  // تحديث ٢ يناير ٢٠٢٧ (main بأرقام محمد في 343893714 · 344048445): الوكيل بقى **٢٪ × B** مش × نصيب العربية —
  //   على ١٠٠: ٢٣ − ٢ − ١٣ = ٨ (ولو على نصيب العربية: ٢٣ − ١٫٦ − ١٣ = ٨٫٤، مش رقمه). الفرع الشغّال (m436) على B.
  const _agentToDiesel = r2(agentLine - agentShare); // الفرق بيروح صافي ديزل
  // قرار محمد ٣١ ديسمبر ٢٠٢٦ (322895746): من غير وكيل، نصيبه كله **بيتحول لديزل** وسعر العميل ما بينزلش.
  const dieselTotal = r2(B * c.diesel + (hasAgent ? _agentToDiesel : agentLine) + _insToDiesel);   // اللي ديزل بتقبضه (فيه الإداري)
  const admin = r2(B * c.admin);                              // جزء من اللي ديزل بتقبضه
  const commissionNet = r2(dieselTotal - admin);              // العمولة الصافية (فيها نصيب الوكيل لو مفيش وكيل)
  const agent = hasAgent ? agentShare : 0;
  // سعر النقل قبل الإداري = المالك + التأمين + العمولة الصافية + الوكيل — ثابت في الحالتين
  const clientFreight = r2(owner + insuranceReserve + commissionNet + agent);
  const preVat = r2(clientFreight + admin + extras);           // اللي العميل بيدفعه قبل الضريبة
  const vat = r2(preVat * c.vat);
  const total = r2(preVat + vat);

  const warnings = [];
  if (!hasAgent && +c.agent > 0) warnings.push('مفيش وكيل على العربية: نصيب الوكيل (' + agentShare + ') اتحوّل لديزل — سعر العميل ما اتغيّرش');
  if (commissionNet < 0) warnings.push('العمولة الصافية بالسالب (' + commissionNet + '): الإداري أكبر من إجمالي نصيب ديزل — راجع النسب');
  if (extras > 0) warnings.push('إضافات مارّة ' + extras + ' على العميل: من غير إداري ومن غير نسبة');

  // الإقفال: المالك + التأمين + ديزل (الإجمالي، فيه الإداري) + الوكيل = اللي العميل بيدفعه قبل الضريبة
  // ١ يناير ٢٠٢٧ (إصلاح علامة التشخيص — MONEY-MODEL-CLOSES-EXTRAS): الإضافات **مارّة** على العميل
  // (من غير إداري ومن غير نسبة — سطر ١٣٤ فوق)، فمش جزء من التوزيع. المقارنة كانت بتضيفها على طرف
  // اللي العميل بيدفعه من غير ما تضيفها على طرف الأنصبة ⇒ closes:false مع أي extras > 0.
  // الإصلاح: نقارن التوزيع باللي بيتوزع فعلًا. **صفر تغيير في أي رقم.**
  const closes = r2(r2(r2(owner + insuranceReserve) + dieselTotal) + agent) === r2(clientFreight + admin);

  return {
    ok: true, closes, model: 'b-owner-80',
    truck: owner, owner, base_b: B, diff: r2(clientFreight + admin - owner),
    client_price: clientFreight, insurance_reserve: insuranceReserve,
    diesel: dieselTotal, diesel_net: commissionNet, commission_net: commissionNet,
    admin, diesel_plus_admin: dieselTotal,
    agent, extras, pre_vat: preVat, vat, total,
    pct: { owner: c.owner, admin: c.admin, agent: hasAgent ? c.agent : 0, ins_reserve: c.ins_reserve, vat: c.vat, diesel: (B > 0 ? r2(dieselTotal / B) : c.diesel) },
    insurance_mode: c.ins_mode, insurance_fixed: c.ins_fixed, insurance_off: c.ins_off,
    has_agent: hasAgent, warnings,
  };
}

// ---------------------------------------------------------------------------
// من سعر عميل معروف لسعر المالك: B = (سعر النقل − الإداري) ⇒ المالك = B × نسبة المالك.
// ---------------------------------------------------------------------------
function ownerFromClient(clientPrice, over) {
  const c = over ? cfg(over) : cfgFromDb();
  const T = +clientPrice;
  if (!(T > 0)) return null;
  const B = r2(T / (1 + c.admin));
  return r2(B * c.owner);
}

// ---------------------------------------------------------------------------
// split(clientPrice, ownerPrice, opts) — توزيع سعر عميل **متفق عليه بالفعل**.
//   سعر العميل مايتغيّرش، والتوزيع كله على الأساس B المشتق من سعر المالك المسجّل:
//   تأمين = نسبة × B · وكيل = نسبة × B · الإداري = نسبة × B · وديزل = الباقي بعد التلاتة (فيه الإداري).
//   أي زيادة في السعر المتفق عليه فوق القاعدة تروح لديزل، وأي نقص تحته يروح على ديزل كمان (وسالب ⇒ رفض).
//   deviation = الفرق بين السعر المتفق عليه وسعر القاعدة — للمراجعة، مش بيتعدّل تلقائيًا.
// ---------------------------------------------------------------------------
function split(clientPrice, ownerPrice, opts) {
  const o = opts || {};
  const T = +clientPrice, P = +ownerPrice;
  // OWNER_PRICE_MISSING (أمر main ١ يناير ٢٠٢٧): سبب الرفض بيتقال صريح — سعر المالك مش مسجّل.
  //   ملاحظة: على M-436 نصيب ديزل = ٨٪ × B وB = سعر المالك ÷ نسبته، فمن غير سعر مالك مفيش عمولة كمان.
  if (!(T > 0)) return { ok: false, code: 'MISSING_PRICE', message: 'سعر العميل لازم يكون موجب' };
  if (!(P > 0)) return { ok: false, code: 'OWNER_PRICE_MISSING', owner: null, message: 'سعر المالك مش مسجّل على النقلة — من غيره مفيش أساس B ولا نصيب مالك ولا عمولة' };
  const c = (o.cfg || o.settings) ? cfg(o.cfg || {}, o.settings) : cfgFromDb(o);
  if (o.basis === 'paid' || o.basis === 'pre' || o.basis === 'm436') c.basis = o.basis;   // MONEY-PCT-BASIS: النداء الصريح بيكسب
  const B = baseB(P, c);
  // INS-OFF-SHARE-CLIENT-REMOVED (قرار محمد ١ يناير ٢٠٢٧): 'client' مابقتش قيمة — العميل ١٠٣٪ دايمًا.
  if (c.ins_off_share_client_removed) return { ok: false, code: 'INS_OFF_SHARE_CLIENT_REMOVED',
    message: 'قيمة ins_off_share «client» اتشالت: العميل بيدفع ١٠٣٪ في كل الحالات. القيم المتاحة: diesel (افتراضي) أو owner.' };
  if (!B) return { ok: false, code: 'BAD_OWNER_PCT', message: 'نسبة المالك غير صالحة (' + c.owner + ')' };
  const hasAgent = o.hasAgent !== false;
  // AGENT-IS-COST (قرار محمد ٢ يناير ٢٠٢٧ عبر main، 12:15 ص): «ديزل ممكن تدفع للوكيل أكتر من النسبة —
  //   يعني تكلفة مش نسبة». ٢٪ × نصيب المالك = **افتراضي** لما مفيش مبلغ متسجل للوكيل على النقلة؛
  //   لو فيه مبلغ متسجل (أكتر أو أقل) هو اللي بيتحسب. المالك ما بيتأثرش، وديزل = الباقي.
  const _agentRec = (o.agentAmount != null && Number.isFinite(+o.agentAmount) && +o.agentAmount >= 0) ? r2(+o.agentAmount) : null;
  const extras = r2(Math.max(0, +o.extras || 0));
  // ==========================================================================
  // M436 (قرار محمد ١ يناير ٢٠٢٧ عبر main — M-436): التوزيع النهائي.
  //   الوكيل = ٢٪ × سعر المالك · التأمين = ١٣٪ × B (أو الثابت) · ديزل = ٨٪ × B + فرق الوكيل (زي الموديل المرجعي)،
  //   و**المالك = T − ديزل − تأمين − وكيل** (الباقي) ⇒ الفصال بينزل على المالك، وديزل تفضل بنسبتها.
  //   مثال محمد بالحرف: عربية ٨٠٬٠٠٠ ⇒ B ١٠٠٬٠٠٠ · العميل ١٠٣٬٠٠٠ · تأمين ١٣٬٠٠٠ · وكيل ١٬٦٠٠ · ديزل ٨٬٤٠٠.
  //   الإداري (٣٪ × B) سطر تفصيل جوّه الـ٨٪ — مش فوق T.
  // ==========================================================================
  if (c.basis === 'm436') {
    // CLIENT103 (قرار محمد ٢ يناير ٢٠٢٧ عبر main): التوزيع على سعر العميل المتفق عليه:
    //   المالك = سعره (٨٠٪ × الناولون) · الوكيل = ٢٪ × نصيب المالك · التأمين = ١٣٪ × **سعر العميل** ·
    //   ديزل = الباقي. أي فصال بينزل على ديزل، والمالك والوكيل والتأمين ما بينزلوش.
    const _ownerExp = r2(Math.max(0, +o.ownerExpenses || 0));
    // ADMIN-ON-CLIENT-TOTAL (قرار محمد ٢ يناير ٢٠٢٧ — 345234926): الإداري ٣٪ على إجمالي سعر العميل
    //   (الناولون + الإضافات) مش على الناولون لوحده. ناولون ١٠٬٠٠٠ + إضافة ١٬٠٠٠ ⇒ إداري ٣٣٠ (كان ٣٠٠).
    // TRIP-DISCOUNT (قرار محمد ٢ يناير ٢٠٢٧ — 345258508): الخصم حقل على النقلة، بيتحدد عند تأكيد الحسابات
    //   بصلاحية أدمن/حسابات، والإداري ٣٪ بيتحسب **بعده** (على اللي العميل بيدفعه فعلاً).
    const _disc = r2(Math.max(0, +o.discount || 0));
    const admin = r2(r2(B + extras - _disc) * c.admin);
    // قرار محمد ٢٨٢ (٢ يناير ٢٠٢٧ ٦:٣٨ص): المالك = الناولون − عمولة ديزل بس، والتأمين بعيد عنه خالص.
    // الوكيل: المبلغ المتسجل على النقلة لو موجود، وإلا ٢٪ × الناولون
    const agent = hasAgent ? (_agentRec != null ? _agentRec : (c.agent_mode === 'amount' ? r2(c.agent_fixed) : r2(B * c.agent))) : 0;
    // M436-INSURANCE-OWNER (قرار محمد ٢ يناير ٢٠٢٧ ٣:٣٩م عبر main — رسالة 343893714): نفس قاعدة build —
    //   التأمين ١٣٪ × الناولون بيتخصم من المالك، مش بند على العميل.
    // M436-DIESEL-POOLS (قرار محمد ٣:٥٥م): المالك ٨٠٪ ثابت · ديزل الباقي ٢٣٪ · الوكيل والتأمين من ديزل.
    const owner = r2(B * c.owner);
    const _insAmt = c.ins_mode === 'fixed' ? r2(c.ins_fixed) : (c.ins_off ? 0 : r2(B * c.ins_reserve));
    const dieselTotal = r2(r2(T - _disc) - owner);              // ديزل = الباقي بعد الخصم (فيه الإداري)
    const dieselNetAfter = r2(r2(dieselTotal - agent) - _insAmt);   // صافي ديزل بعد الوكيل والتأمين
    const commissionNet = r2(dieselNetAfter - admin);
    const preVat = r2(r2(T + extras - _disc) + _ownerExp);       // اللي العميل بيدفعه بعد الخصم
    if (owner < 0) {
      return { ok: false, code: 'OWNER_NEGATIVE', client_price: T, base_b: B, pct_basis: 'm436',
        insurance_reserve: _insAmt, agent, admin, diesel: dieselTotal, commission_net: commissionNet,
        owner: 0, shortfall: r2(-owner),
        message: 'نصيب المالك بالسالب (' + owner + ') — المتفق عليه أقل من التأمين + عمولتنا + الوكيل بـ ' + r2(-owner) + ' جنيه. ده اتفاق تحت التكلفة.' };
    }
    // DIESEL-NET-GUARD (أمر main ٢ يناير ٢٠٢٧): النقلة اللي **صافي ديزل** فيها بالسالب بتترفض.
    //   ده إرجاع لحارس كنت شلته ٧:٢٨م (كان على نصيب ديزل)، بس على أساس جديد: صافي ديزل بعد الوكيل والتأمين.
    //   السبب: الرفض القديم OWNER_NEGATIVE بقى أعمى — المالك ثابت على ٨٠٪ × B ومش بينزل تحت الصفر أبدًا،
    //   فنقلة بـ١٥٬٠٠٠ كانت بتعدّي ok:true بصافي ديزل −٨٠٬٠٠٠.
    //   التعدية مسموحة لـ admin/executive بسبب مكتوب، والسبب بيتسجل في التدقيق مع الأرقام.
    const _minPrice = r2(r2(owner + _insAmt) + agent);   // أقل سعر مقبول = صافي ديزل عنده صفر
    const _reason = String(o.allowReason || '').trim();
    const _override = o.allowUnderCost === true && !!o.allowBy && _reason.length >= 5;
    if (dieselNetAfter < 0 && !_override) {
      return { ok: false, code: 'DIESEL_NET_NEGATIVE', client_price: T, base_b: B, pct_basis: 'm436',
        owner, insurance_reserve: _insAmt, agent, admin, diesel: dieselTotal,
        diesel_net_after_agent_and_insurance: dieselNetAfter, commission_net: commissionNet,
        shortfall: r2(-dieselNetAfter), min_price: _minPrice,
        message: 'النقلة تحت التكلفة: صافي ديزل ' + dieselNetAfter + ' على ناولون ' + B + '. أقل سعر مقبول = ' + _minPrice + '.' };
    }
    if (dieselNetAfter < 0 && _override) {
      try { require('./db').audit(String(o.allowBy), 'under_cost_override', 'operations', String(o.operation || ''),
        { reason: _reason.slice(0, 200), client_price: T, base_b: B, diesel_net_after_agent_and_insurance: dieselNetAfter, min_price: _minPrice }); }
      catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'moneyrule.js:under_cost_override' }); }
    }
    // ممنوع نقلة بدون مكسب (قرار محمد ١ يناير ٢٠٢٧ عبر main): نصيب ديزل الصافي ≤ ٠ ⇒ حظر صريح.
    //   مش رقم سالب ومش صفر — النقلة ماتنفذش. PRICE_BELOW_COST تفضل تحذير لحالة «السعر أقل من التكلفة».
    // AGENT/INSURANCE-ARE-COSTS (قرار محمد ٢ يناير ٢٠٢٧): مفيش رفض بسبب نصيب ديزل — تحذير بس.
    const _marginWarn = (!(dieselTotal > 0)
      ? ['نصيب ديزل بالسالب (' + dieselTotal + '): المالك ' + owner + ' + التأمين ' + _insAmt + ' + الوكيل ' + agent + ' أكبر من سعر العميل ' + T + ' — النقلة عدّت بتحذير']
      : (!(commissionNet > 0) ? ['صافي ديزل بالسالب (' + commissionNet + '): الإداري ' + admin + ' أكبر من نصيب ديزل ' + dieselTotal + ' — النقلة عدّت بتحذير'] : []));
    const _sum = r2(r2(owner + _insAmt) + dieselTotal + agent);
    return { ok: true, closes: _sum === r2(T), model: 'm436', pct_basis: 'm436', truck: owner, owner,
      owner_gross: owner, owner_expenses: _ownerExp, base_b: B, client_price: T, rule_client: _sum, deviation: r2(T - _sum),
      insurance_reserve: _insAmt, agent, admin, admin_base: B,
      diesel: dieselTotal, diesel_net: commissionNet, commission_net: commissionNet,
      diesel_net_after_agent_and_insurance: dieselNetAfter,
      diesel_plus_admin: dieselTotal, extras, pre_vat: preVat, vat: r2(preVat * c.vat), total: r2(preVat + r2(preVat * c.vat)),
      pct: { owner: c.owner, admin: c.admin, agent: hasAgent ? c.agent : 0, ins_reserve: c.ins_reserve, vat: c.vat, diesel: (B > 0 ? r2(dieselTotal / B) : c.diesel) },
      insurance_mode: c.ins_mode, insurance_fixed: c.ins_fixed, insurance_off: c.ins_off,
      has_agent: hasAgent, warnings: _marginWarn };
  }
  // ==========================================================================
  // MONEY-PCT-BASIS (main ٧:٢٨ م — قرار محمد معلّق: مين بيتحمّل الخصم؟):
  //   الفرع ده بيشتغل بس لما basis = 'paid' أو 'pre' (من settings.money_pct_basis أو opts.basis).
  //   'paid' = النسب على المدفوع بعد الفصال ⇒ ديزل بتشارك في الخصم.
  //   'pre'  = النسب على السعر قبل الفصال ⇒ الخصم كله على المالك.
  //   في الحالتين: ديزل نسبة من موجب فمستحيل تطلع سالبة · المالك = الباقي · الرفض بس لو نصيبه سالب.
  //   الافتراضي 'legacy' = حساب الملف القديم بالحرف — مفيش رقم بيتغيّر قبل قرار محمد.
  // ==========================================================================
  if (c.basis !== 'legacy') {
    const preP = +o.prePrice > 0 ? +o.prePrice : T;                    // السعر قبل الفصال (لأساس 'pre')
    const baseAmt = c.basis === 'pre' ? preP : T;
    const _ownerExp = r2(Math.max(0, +o.ownerExpenses || 0));
    // ADMIN-BASE: لو النقلة مسجّلة وعاء إداري صريح (السعر − الإضافات) الإداري بيتحسب عليه — نفس سلوك المسار القديم.
    const _admBase = +o.adminBase > 0 ? r2(+o.adminBase) : baseAmt;
    const admin = r2(_admBase * c.admin);
    const agentLine = r2(baseAmt * c.agent);
    const agent = hasAgent ? agentLine : 0;
    const dieselTotal = r2(baseAmt * c.diesel + (hasAgent ? 0 : agentLine));   // من غير وكيل: نصيبه بيروح لديزل
    const commissionNet = r2(dieselTotal - admin);
    const insuranceReserve = c.ins_mode === 'fixed' ? r2(c.ins_fixed) : (c.ins_off ? 0 : r2(baseAmt * c.ins_reserve));
    const ownerGross = r2(T - dieselTotal - insuranceReserve - agent);  // المالك = الباقي ⇒ هو اللي بيتحمّل الفصال
    const owner = ownerGross;
    const preVat = r2(T + extras + _ownerExp);
    if (owner < 0) {
      return { ok: false, code: 'OWNER_NEGATIVE', client_price: T, base_amt: baseAmt, pct_basis: c.basis,
        insurance_reserve: insuranceReserve, agent, admin, diesel: dieselTotal, commission_net: commissionNet,
        owner: 0, shortfall: r2(-owner),
        message: 'نصيب المالك بالسالب (' + owner + ') — المتفق عليه أقل من التأمين + عمولتنا + الوكيل بـ ' + r2(-owner) + ' جنيه. ده اتفاق تحت التكلفة: ارفع السعر أو راجع النسب.' };
    }
    const _ruleC = r2(ownerGross + insuranceReserve + dieselTotal + agent);
    return { ok: true, model: 'pct-' + c.basis, pct_basis: c.basis, truck: owner, owner, owner_gross: ownerGross,
      owner_expenses: _ownerExp, base_b: B, client_price: T, rule_client: _ruleC, deviation: r2(T - _ruleC),
      insurance_reserve: insuranceReserve, agent, admin, admin_base: _admBase,
      diesel: dieselTotal, diesel_net: commissionNet, commission_net: commissionNet,
      diesel_net_after_agent_and_insurance: dieselNetAfter,
      diesel_plus_admin: dieselTotal, extras, pre_vat: preVat, vat: r2(preVat * c.vat), total: r2(preVat + r2(preVat * c.vat)),
      pct: { owner: c.owner, admin: c.admin, agent: hasAgent ? c.agent : 0, ins_reserve: c.ins_reserve, vat: c.vat, diesel: (B > 0 ? r2(dieselTotal / B) : c.diesel) },
      insurance_mode: c.ins_mode, insurance_fixed: c.ins_fixed, insurance_off: c.ins_off,
      has_agent: hasAgent, warnings: [] };
  }

  // ٣١ ديسمبر ٢٠٢٦ (نموذج محمد النهائي): **المالك = نسبة المالك × الناولون** (٨٠٪ × T).
  //   سعر المورد المسجّل بيان مرجعي مش مبلغ الصرف، وديزل إجمالي = الباقي (٢٠٪ × T).
  // OWNER-ON-B (١ يناير ٢٠٢٧، أمر main): كان المالك = نسبة المالك × T. لو T شامل الإداري (١٠٣٬٠٠٠)
  //   المالك يطلع ٨٢٬٤٠٠ بدل ٨٠٬٠٠٠ المقفول. المالك نسبة × **الأساس B** دايمًا (B = سعر المالك ÷ نسبة المالك).
  const ownerGross = r2(B * c.owner);
  // EXPENSES-ON-TRUCK (قرار محمد ١ يناير ٢٠٢٧، ٣٢٨٧١٩٧٦٥ «المصاريف تزيد على حساب العربية مهما كان الرقم ما لم يتفق على غير ذلك»):
  //   مصاريف النقلة المعتمدة اللي مسؤولها «على المورد» (المالك) بتتخصم من نصيب العربية، **فوق** سعرها.
  //   مفيش سقف ومفيش رفض — التحذير بس لما تتعدى نصيبها.
  // EXPENSES-ON-CLIENT (تصحيح محمد ١ يناير ٢٠٢٧ · ٣٢٨٧٦٤٩٦٧): «تفضل على العميل ما لم يتفق على غير ذلك».
  //   مصاريف النقلة المعتمدة بتتضاف على إجمالي العميل (زي extras) — ونصيب العربية كامل زي ما هو.
  const ownerExpenses = r2(Math.max(0, +o.ownerExpenses || 0));
  const owner = ownerGross;
  // ٣١ ديسمبر ٢٠٢٦ (SHARES-ON-B): التأمين والوكيل زي الإداري — نسبة × **B** (سعر المالك) مش × السعر اللي جاي.
  //   كلام محمد بالحرف: «نقلة ب ١٠٠٬٠٠٠ · العميل يدفع ١٠٣٬٠٠٠ · الوكيل ٢٬٠٠٠ · ديزل ٨٬٠٠٠ · التأمين ١٣٬٠٠٠»
  //   ⇒ الوكيل ٢٪ × ١٠٠٬٠٠٠ · ديزل ٨٪ × ١٠٠٬٠٠٠ · التأمين ١٣٪ × ١٠٠٬٠٠٠.
  //   قبل كده كانوا بيتحسبوا من T: الوكيل والتأمين بيكبروا مع سعر العميل بدل ما يفضلوا على سعر المالك،
  //   ونفس المدخلات كانت تطلع أرقام مختلفة في `build` (B) و`split` (T).
  // ٣١ ديسمبر ٢٠٢٦ (نموذج محمد 324132424 + 324153878): النسب كلها على **الناولون** (أول مدخل = سعر العميل).
  //   ⚠️ تصحيح ١ يناير ٢٠٢٧ (RULE-MONEY-MODEL-FINAL · main): كان مكتوب هنا «والمالك بياخد سعره المسجّل كامل»
  //   — ده **غلط** وبيتناقض مع سطر ١٩٠ اللي فوق. المالك = نسبة المالك × الناولون (٨٠٪ × T)،
  //   وسعر المورد المسجّل **بيان مرجعي مش مبلغ الصرف**. الكومنت المتضاد ده هو اللي ولّد خلاف
  //   split-order-1228. التأمين والوكيل بيتخصموا من إجمالي ديزل، مش بيتضافوا على العميل.
  // INSURANCE-ON-B (١ يناير ٢٠٢٧، أمر main): كان × T (إجمالي العميل) — ١٣٪ × ١٠٣٬٠٠٠ = ١٣٬٣٩٠،
  //   والموديل المقفول ١٣٪ × ١٠٠٬٠٠٠ = ١٣٬٠٠٠. الفرق ٣٩٠ كان بيكسر جمع البنود على الإجمالي
  //   (١٠٣٬٣٩٠ على عميل بيدفع ١٠٣٬٠٠٠). زي الوكيل: النسبة على B (سعر المالك) مش على T.
  const insuranceReserve = c.ins_mode === 'fixed' ? r2(c.ins_fixed) : (c.ins_off ? 0 : r2(B * c.ins_reserve));
  // PRICELAYER-AGENT-BASE (قرار محمد ١ يناير ٢٠٢٧): ٢٪ × نصيب العربية، والفرق بيزيد صافي ديزل
  // تحديث ٢ يناير ٢٠٢٧ (main بأرقام محمد في 343893714 · 344048445): الوكيل بقى **٢٪ × B** مش × نصيب العربية —
  //   على ١٠٠: ٢٣ − ٢ − ١٣ = ٨ (ولو على نصيب العربية: ٢٣ − ١٫٦ − ١٣ = ٨٫٤، مش رقمه). الفرع الشغّال (m436) على B.
  //   (سعر العميل T مدخل ومابيتغيّرش).
  const agent = hasAgent ? (c.agent_mode === 'amount' ? r2(c.agent_fixed) : r2(ownerGross * c.agent)) : 0;
  // ٣١ ديسمبر ٢٠٢٦ (انحدار p7): الإداري بيتحسب على الوعاء المسجّل على النقلة (السعر − الإضافات)
  //   لو اتبعت `adminBase`. من غيره: B زي ما هو — مفيش تغيير في أي رقم قائم.
  // ٣١ ديسمبر ٢٠٢٦ (ADMIN-BASE-B): أساس الإداري هو الأساس B (سعر المالك) — مش السعر اللي جاي.
  //   دليل محمد: «نقلة ب ١٠٠٬٠٠٠ · العميل يدفع ١٠٣٬٠٠٠» ⇒ الإداري ٣٪ × سعر المالك.
  //   قبل كده كان adminBase = T، فأي سعر داخل فيه الإداري كان بيتضاعف (١٠٣٬٠٠٠ ⇒ إداري ٣٬٠٩٠ بدل ٣٬٠٠٠).
  // ADMIN-BASE-DEFAULT-B (أمر main ٢ يناير ٢٠٢٧): الافتراضي بقى **B** (الناولون) مش T.
  //   الافتراضي الصامت على T هو اللي خلّى الإداري ٢٬٤٠٠ على B = ١٠٠٬٠٠٠ بدل ٣٬٠٠٠. أي نداء بيستخدم
  //   الافتراضي بيتسجّل في اللوج — الافتراض الصامت ممنوع (نفس فكرة DEFAULT_VAT_RATE).
  const _adminBaseGiven = +o.adminBase > 0;
  if (!_adminBaseGiven) {
    try { require('./procsafe').note('default_admin_base', { base: 'B', b: B, t: T, where: 'moneyrule.js:split' }); } catch (e) { }
  }
  const adminBase = _adminBaseGiven ? r2(+o.adminBase) : r2(B);
  const admin = r2(adminBase * c.admin);
  const _ruleNet = r2(r2(B * c.diesel) - admin);   // العمولة الصافية بالقاعدة
  const ruleClient = r2(ownerGross + insuranceReserve + _ruleNet + agent);   // سعر النقل قبل الإداري
  const commissionNet = r2(T - ownerGross - insuranceReserve - agent);   // العمولة الصافية = الباقي بعد المالك والتأمين والوكيل
  // ADMIN-NOT-DOUBLE (١ يناير ٢٠٢٧، أمر main): لما السعر الجاي **شامل** الإداري (adminBase مسجّل وأصغر من T)
  //   الإداري متحسب جوّه T خلاص — فمايتضافش تاني على ديزل. قبل كده: ٨٠٬٠٠٠+١٣٬٠٠٠+١٬٦٠٠+ديزل = ١٠٦٬٠٠٠
  //   على عميل بيدفع ١٠٣٬٠٠٠. الإداري بيتضاف لما T يبقى **قبل** الإداري بس.
  const _TIncludesAdmin = _adminBaseGiven ? (r2(+o.adminBase) < r2(T)) : (r2(B) < r2(T));
  const dieselTotal = r2(_TIncludesAdmin ? commissionNet : commissionNet + admin);   // اللي ديزل بتقبضه (فيه الإداري)
  const preVat = r2((_TIncludesAdmin ? T : T + admin) + extras + ownerExpenses);   // المصاريف على العميل — جوّه الوعاء قبل الضريبة
  const vat = r2(preVat * c.vat);
  const warnings = [];

  if (r2(ruleClient - T) !== 0) warnings.push('السعر المتفق عليه مش مطابق للقاعدة: الفرق الحقيقي ' + r2(T - owner) + ' والقاعدة ' + r2(ruleClient - owner) + ' (فرق ' + r2(T - ruleClient) + ')');
  // MONEY-PCT-BASIS (main ٧:٢٨ م): رفض DIESEL_NEGATIVE اتشال. ديزل مش بتترفض عشان رقم سالب في موديل
  //   بيتبدّل أصلاً؛ التحذير بيفضل مسجّل والرقم بيطلع زي ما هو بدل ما النقلة تتقفل. الرفض الحقيقي بقى
  //   على نصيب المالك (OWNER_NEGATIVE) في مسارات النسب الجديدة.
  const dieselNegative = commissionNet < 0;
  if (dieselNegative) warnings.push('نصيب ديزل بالسالب (' + commissionNet + '): السعر المتفق عليه أقل من المالك + التأمين + الوكيل + الإداري بـ ' + r2(-commissionNet) + ' جنيه — النقلة عدّت بتحذير');
  return {
    ok: true, model: 'b-owner-80', pct_basis: 'legacy', diesel_negative: dieselNegative, truck: owner, owner, owner_gross: ownerGross, owner_expenses: ownerExpenses, base_b: B,
    client_price: T, rule_client: ruleClient, deviation: r2(T - ruleClient),
    insurance_reserve: insuranceReserve, agent, admin, admin_base: adminBase,
    diesel: dieselTotal, diesel_net: commissionNet, commission_net: commissionNet,
    diesel_plus_admin: dieselTotal, extras, pre_vat: preVat, vat, total: r2(preVat + vat),
    pct: { owner: c.owner, admin: c.admin, agent: hasAgent ? c.agent : 0, ins_reserve: c.ins_reserve, vat: c.vat, diesel: (B > 0 ? r2(dieselTotal / B) : c.diesel) },
    insurance_mode: c.ins_mode, insurance_fixed: c.ins_fixed, insurance_off: c.ins_off,
    has_agent: hasAgent, warnings,
  };
}

module.exports = { cfg, cfgFromDb, baseB, build, split, ownerFromClient, truckFromClient: ownerFromClient, r2 };