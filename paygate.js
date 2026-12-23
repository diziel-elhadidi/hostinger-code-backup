'use strict';
// بوابة الدفع قبل «تم التحميل» (بند ٢ — مسار الفلوس، قرار محمد ٢٠٢٦-١٢-١٧):
// مفيش تحميل بضاعة قبل ما يتحقق مستحق مرحلة الوصول (العربون + عند الوصول) من التحصيل المعتمد.
// النسب من paysched.js (المصدر الوحيد — مفيش رقم مكتوب هنا).
// المتحصل = قيود «تحصيل من عميل» المعتمدة على النقلة نفسها + نصيب النقلة من دفعات أمر الشغل،
// وبتتوزع بنسبة قيمة النقلة من إجمالي قيمة نقلات الأمر (عشان العربون اللي بيتدفع على الأمر كله يتحسب).
// الوضع من الإعداد load_pay_gate_mode: warn (يسجل بس) / block (يمنع) / off. الافتراضي warn.
// الاستثناء: مسؤول مالي (scope.moneyBoss) + سبب مكتوب ٥ حروف على الأقل، وبيتسجل في audit باسمه.
const D = require('./db');
const K = require('./compute');
const PS = require('./paysched');

const MODES = ['warn', 'block', 'off'];
// 2026-12-23 (قرار محمد 224344404، ١٢:٤٨ ص): البوابة تفضل **warn** الليلة زي برود دلوقتي —
// تسجّل ومش بتمنع. الرجوع لـblock قرار منفصل بعد ما محمد يشوف أرقام الـwarn.
const DEF_MODE = 'warn';
// PAYGATE-CLASS (قرار محمد ٢٠٢٦-١٢-٢٣): «مفيش تحميل قبل التحصيل» للعميل الفرد.
// الشركة والمصنع تفضل warn — الاتفاق هو اللي يحدد، مش منع تلقائي.
// الفئة بتتقرا من c_class (لقطة tax_class وقت إنشاء النقلة) — نفس الحقل اللي بوابة التحرك بتستخدمه.
// قرار main ٢٠٢٦-١٢-٢٣ (بعد قرار محمد): «مقاول» و«مكتب» كيانات مش أفراد ⇒ warn زي الشركات.
// «فاضي» ⇒ warn + تسجيل (مش منع) — المنع على بيانات ناقصة بيقفل ناس صح، والرقم بيبان في status().
const COMPANY_CLASSES = ['شركة', 'مصنع', 'مقاول', 'مكتب'];
const INDIVIDUAL_CLASSES = ['فرد'];
// المفتاح دايمًا موجود من الإعدادات، فالسطر ده مش بيتنفذ في التشغيل العادي — بس لو حد شاله،
// الحماية مايصحّش ترجع مفتوحة. ده أسوأ حالة ممكنة في بوابة فلوس.
const KEY = 'load_pay_gate_mode';
const MOVE_KEY = 'move_pay_gate_mode';   // UJ-DEP-26: بوابة الديبوزيت قبل التحرك (مرحلة ٥)
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const num = (v) => (Number.isFinite(+v) ? +v : 0);

function mode() {
  let v = '';
  try { v = String((D.getSettings() || {})[KEY] || '').trim().toLowerCase(); } catch (e) { v = ''; }
  if (!MODES.includes(v)) v = String(process.env.LOAD_PAY_GATE_MODE || '').trim().toLowerCase();
  if (MODES.includes(v)) { require('./setaudit').noteSet(KEY); return v; }
  require('./setaudit').noteFallback(KEY, DEF_MODE);   // الافتراضي مقصود — بس بيتسجل مرة عشان يبان
  return DEF_MODE;
}

// UJ-DEP-26 (2026-12-20): بوابة الديبوزيت قبل **التحرك للتحميل** (مرحلة ٥) — مفيش تحرك قبل العربون.
// بتمنع التحرك وبس: صفر خصم وصفر حركة فلوس تلقائية — نفس فلسفة بوابة التحميل، ونفس جدول السداد.
function moveMode() {
  let v = '';
  try { v = String((D.getSettings() || {})[MOVE_KEY] || '').trim().toLowerCase(); } catch (e) { v = ''; }
  if (!MODES.includes(v)) v = String(process.env.MOVE_PAY_GATE_MODE || '').trim().toLowerCase();
  if (MODES.includes(v)) { require('./setaudit').noteSet(MOVE_KEY); return v; }
  require('./setaudit').noteFallback(MOVE_KEY, DEF_MODE);
  return DEF_MODE;
}

// PAYGATE-CLASS: الوضع الفعلي = الوضع العام مضروب في فئة العميل.
//   شركة/مصنع ⇒ warn (تسجيل وتدقيق) · فرد ⇒ block · فئة غير معروفة/فاضية ⇒ سلوك الوضع العام + تسجيل
//   (الفاضي مش إعفاء — نفس فلسفة PAY-GATE-FAIL-CLOSED — بس مش بنحوّله لمنع من غير قرار مكتوب.)
function classModeOf(o, m) {
  const cls = String((o && o.c_class) || '').trim();
  if (m === 'off') return { mode: 'off', cls: cls, known: true };
  if (COMPANY_CLASSES.indexOf(cls) >= 0) return { mode: 'warn', cls: cls, known: true };
  if (INDIVIDUAL_CLASSES.indexOf(cls) >= 0) return { mode: 'block', cls: cls, known: true };
  return { mode: m, cls: cls, known: false };
}

// المتحصل المعتمد على النقلة (بعملة حساب العميل على النقلة)
function paidFor(comp, opCode) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return { own: 0, offer_level: 0, share: 0, collected: 0 };
  const cur = K.curOf(o.c_cur);
  let rows = [];
  try {
    rows = D.db.prepare(
      "SELECT operation, offer, net, currency FROM ledger" +
      " WHERE type='تحصيل من عميل' AND COALESCE(void,'')<>'نعم' AND COALESCE(review,'')='معتمد'" +
      " AND (operation=? OR (offer=? AND COALESCE(operation,'')=''))"
    ).all(opCode, o.offer || '');
  } catch (e) { require('./gatefail').throwGate('paygate.paidFor', e, { op: String(opCode || '') }); }   // كان rows = []: «مفيش مستحقات» = البوابة تعدي
  let own = 0, offerLevel = 0;
  for (const r of rows) {
    if (K.curOf(r.currency) !== cur) continue;
    if (String(r.operation || '') === opCode) own += num(r.net);
    else if (!r.operation && o.offer && String(r.offer || '') === o.offer) offerLevel += num(r.net);
  }
  let share = 0;
  if (offerLevel > 0) {
    const trips = (comp.R.operations || []).filter((x) => x.offer === o.offer && x.status !== 'ملغاة' && K.curOf(x.c_cur) === cur);
    const totalVal = trips.reduce((a, x) => a + num(x.client_price), 0);
    const mine = num(o.client_price);
    if (totalVal > 0 && mine > 0) share = offerLevel * mine / totalVal;
  }
  return { own: r2(own), offer_level: r2(offerLevel), share: r2(share), collected: r2(own + share) };
}

// المستحق عند التحميل = (عربون + عند الوصول) × سعر النقلة للعميل قبل الضريبة
function required(comp, opCode) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return 0;
  const p = PS.pcts();
  return r2(num(o.client_price) * (p[0] + p[1]) / 100);
}

// المستحق قبل التحرك = العربون فقط (أول نسبة في جدول السداد) × سعر النقلة للعميل قبل الضريبة
function requiredDeposit(comp, opCode) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return 0;
  return r2(num(o.client_price) * PS.pcts()[0] / 100);
}


// فحص من غير أي كتابة. why موجود = الحالة مش قابلة للحساب (مش خطأ في النقلة)
function check(opCode, comp) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return { ok: true, why: 'NO_OP', mode: mode() };
  if (String(o.status || '') === 'ملغاة') return { ok: true, why: 'CANCELED', mode: mode() };
  const base = num(o.client_price);
  const mc = classModeOf(o, mode());   // PAYGATE-CLASS
  const m = mc.mode;
  if (m === 'off') return { ok: true, why: 'OFF', mode: m, client_class: mc.cls, class_known: mc.known };
  if (!(base > 0)) return { ok: true, why: 'NO_PRICE', mode: m, required: 0, collected: 0, missing: 0, cur: K.curOf(o.c_cur), client_class: mc.cls, class_known: mc.known };
  const paid = paidFor(comp, opCode);
  const req = required(comp, opCode);
  const missing = r2(Math.max(0, req - paid.collected));
  return {
    ok: missing <= 0.009, mode: m, cur: K.curOf(o.c_cur),
    required: req, collected: paid.collected, missing,
    own: paid.own, offer_share: paid.share, base,
    pcts: PS.pcts(), client_class: mc.cls, class_known: mc.known,
  };
}

// الحارس اللي بيتنادى من مسارات الكتابة. بيرمي خطأ 400 في وضع block.
function guard(opCode, u, input, comp) {
  const m0 = mode();
  if (m0 === 'off') return { ok: true, why: 'OFF', mode: m0 };
  // PAY-GATE-FAIL-CLOSED (قرار main ٢٢ ديسمبر ٢٠٢٦): الحساب اللي وقع مايفتحش البوابة.
  // قبل كده كان بيرجع ok:true — يعني أي عطل في الحساب يفتح الصرف. دلوقتي بيقفل ويمشي على
  // نفس مسار الاستثناء: مسؤول مالي + سبب مكتوب ٥ حروف + تسجيل في التدقيق باسمه.
  let compFail = null;
  if (!comp) { try { comp = K.computeAll(); } catch (e) { compFail = (e && e.message) || 'compute failed'; } }
  const r = compFail ? { ok: false, why: 'COMPUTE_FAILED', mode: m, required: 0, collected: 0, missing: 0, cur: K.curOf(null), error: compFail, message: 'حساب النقلة وقع — بوابة الدفع مقفولة لحد ما الحساب يرجع.' } : check(opCode, comp);
  const m = compFail ? m0 : (r && r.mode ? r.mode : m0);   // PAYGATE-CLASS: الوضع الفعلي بقى حسب فئة العميل
  // فئة غير معروفة: بنسجلها عشان تبان وتتصحح، والسلوك بيفضل زي الوضع العام (مش بنمنع من غير قرار مكتوب).
  if (!compFail && r && r.class_known === false && m === 'warn') {
    try { D.audit((u && (u.name || u.username)) || 'system', 'load_pay_gate_class_unknown', 'operations', opCode, { client_class: r.client_class || '', required: r.required || 0, collected: r.collected || 0, missing: r.missing || 0, cur: r.cur || '' }); } catch (e) {}
  }
  if (r.ok) {
    if (r.why === 'NO_PRICE' && m === 'block') return r;   // من غير سعر مفيش مبلغ نحاسبه — بنسجل ومش بنمنع
    return r;
  }
  const who = (u && (u.name || u.username)) || 'system';
  const why = String((input && (input.pay_gate_override || input.load_override)) || '').trim().slice(0, 300);
  let boss = false;
  try { boss = require('./scope').moneyBoss(u); } catch (e) { boss = false; }
  if (boss && why.length >= 5) {
    try { D.audit(who, 'load_pay_gate_override', 'operations', opCode, { required: r.required, collected: r.collected, missing: r.missing, cur: r.cur, reason: why, pcts: r.pcts }); } catch (e) {}
    return Object.assign({ override: true }, r);
  }
  if (m === 'warn') {
    try { D.audit(who, 'load_pay_gate_warn', 'operations', opCode, { required: r.required, collected: r.collected, missing: r.missing, cur: r.cur, role: (u && u.role) || null, pcts: r.pcts }); } catch (e) {}
    return Object.assign({ warn: true }, r);
  }
  // COMPUTE_FAILED معندوش نسب ولا مبالغ — رسالته جاهزة، ومابيمشيش على نص النسب (كان بيرمي TypeError)
  if (r.why === 'COMPUTE_FAILED') {
    const e0 = new Error(String(r.message || 'حساب النقلة وقع — بوابة الدفع مقفولة.') + ' المالية تقدر تفتح البوابة بسبب مكتوب من مسؤول مالي، والاستثناء بيتسجل باسمه.');
    e0.status = 400; e0.code = 'PAY_GATE';
    throw e0;
  }
  const msg = (r.client_class ? 'فئة العميل: ' + r.client_class + '. ' : '') + 'مفيش تحميل قبل الدفع: مستحق مرحلة الوصول (' + r.pcts[0] + '% + ' + r.pcts[1] + '%) = ' +
    r.required.toLocaleString('en-US') + ' ' + r.cur + '، والمتحصل المعتمد على النقلة ' + r.collected.toLocaleString('en-US') +
    ' ' + r.cur + ' — ناقص ' + r.missing.toLocaleString('en-US') + ' ' + r.cur + '. ' +
    'سجّل التحصيل من شاشة الحسابات، أو استثناء بسبب مكتوب من مسؤول مالي.';
  const e = new Error(msg);
  e.status = 400; e.code = 'PAY_GATE';
  throw e;
}

// ---- بوابة التحرك من غير ديبوزيت (UJ-DEP-26) ----
// المطلوب قبل التحرك هو نصيب العربون وحده من جدول السداد (paysched[0])، مش نصيب الوصول كمان.
// نفس الوضع والاستثناء بتاع بوابة التحميل: warn بيسجل، block بيمنع، off بيسيبها.
function requiredMove(comp, opCode) {
  const o = comp.maps.ops.get(opCode);
  if (!o) return 0;
  const p = PS.pcts();
  return r2(num(o.client_price) * p[0] / 100);
}

function checkMove(opCode, comp) {
  // UJ-MOVE-GATE-ONE: نسخة واحدة بس من الدالة. كانت مكررة مرتين — التانية بتقرا mode() (بوابة التحميل)
  // بدل moveMode() (بوابة التحرك)، فمفتاح move_pay_gate_mode ماكانش بيعمل حاجة.
  const m = moveMode();
  if (m === 'off') return { ok: true, why: 'OFF', mode: m };
  if (!comp) { try { comp = K.computeAll(); } catch (e) { return { ok: false, why: 'COMPUTE_FAILED', mode: m, error: (e && e.message) || null }; } }
  const o = comp && comp.maps && comp.maps.ops ? comp.maps.ops.get(opCode) : null;
  // UJ-MOVE-FAILCLOSED: كل «مش عارف» = مقفول (قرار محمد 2026-12-22: الحارس يفضل مقفول عند العطل)
  if (!o) return { ok: false, why: 'NO_OP', mode: m };
  // CANCELED: الفحص بيرجع مقفول (زي payoutgate) — بس الحارس بيمرّرها برسالتها، مش برسالة ديبوزيت.
  if (String(o.status || '') === 'ملغاة') return { ok: false, why: 'CANCELED', mode: m };
  // PAY-GATE-FAIL-CLOSED (قرار main ٢٢ ديسمبر ٢٠٢٦): «الفاضي مش إعفاء».
  // الإعفاء لازم فئة معروفة ومكتوبة — عميل من غير فئة بيدفع، ولو فيه سبب حقيقي للإعفاء
  // يتكتب في الفئة مش في الفراغ. (ده يقلب قرارًا أقدم كان بيعفي «فاضي» كمان.)
  const cls = String(o.c_class || '').trim();
  // قرار محمد ١٩ ديسمبر (٢٠٢٦/١٢/٠٧٠): «العميل الفرد لازم يدفع عربون قبل ما العربية تتحرك ·
  // الشركة أو المصنع الكبير الموثوق ممكن يمشي بدون عربون». فالإعفاء: شركة ومصنع بس.
  // مقاول ومكتب مش في قراره — بيدفعوا. والفاضي بيدفع كمان.
  const EXEMPT_CLASSES = ['شركة', 'مصنع'];
  if (cls && EXEMPT_CLASSES.indexOf(cls) >= 0) return { ok: true, why: 'CLIENT_EXEMPT', mode: m, client_class: cls };
  const base = num(o.client_price);
  if (!(base > 0)) return { ok: true, why: 'NO_PRICE', mode: m, required: 0, collected: 0, missing: 0, cur: K.curOf(o.c_cur), pct: PS.pcts()[0], client_class: cls };
  const paid = paidFor(comp, opCode);
  const req = requiredMove(comp, opCode);
  const missing = r2(Math.max(0, req - paid.collected));
  return {
    ok: missing <= 0.009, mode: m, cur: K.curOf(o.c_cur), pct: PS.pcts()[0], deposit_pct: PS.pcts()[0], client_class: cls,
    required: req, collected: paid.collected, missing, base,
  };
}
// حارس مرحلة «تحرك للتحميل» (٥): بيرمي 400 في وضع block، وبيسجل في warn.
// UJ-MOVE-GATE-ONE: نداء واحد مشترك — بيتنادى من مسار الإدارة (stages.js) ومن مسار السائق (driver.js).
function guardMove(opCode, u, input, comp) {
  const m = moveMode();
  if (m === 'off') return { ok: true, why: 'OFF', mode: m };
  const r = checkMove(opCode, comp);
  if (r.ok) return r;
  // نقلة ملغاة: مفيش تحرك أصلًا، والحارس اللي بيمنعها هو حارس الحالة — مفيش داعي نرمي «ناقص ديبوزيت».
  if (r.why === 'CANCELED') return { ok: true, why: 'CANCELED', mode: m, note: 'النقلة ملغاة — مفيش تحرك عليها.' };
  const who = (u && (u.name || u.username)) || 'system';
  const why = String((input && (input.pay_gate_override || input.move_override)) || '').trim().slice(0, 300);
  // التجاوز: مدير النظام بس (قرار محمد 2026-12-22) — مش أي مسؤول مالي
  let admin = false;
  try { admin = String((u && u.role) || '') === 'admin' && !!require('./scope').moneyBoss(u); } catch (e) { admin = false; }
  if (admin && why.length >= 5) {
    try { D.audit(who, 'move_pay_gate_override', 'operations', opCode, { required: r.required || 0, collected: r.collected || 0, missing: r.missing || 0, cur: r.cur || '', reason: why, pct: r.pct || null, why_code: r.why || null, at: new Date().toISOString() }); } catch (e) {}
    return Object.assign({ override: true }, r);
  }
  if (m === 'warn') {
    try { D.audit(who, 'move_pay_gate_warn', 'operations', opCode, { required: r.required || 0, collected: r.collected || 0, missing: r.missing || 0, cur: r.cur || '', role: (u && u.role) || null, why_code: r.why || null }); } catch (e) {}
    return Object.assign({ warn: true }, r);
  }
  const fmt = (v) => Number(v || 0).toLocaleString('en-US');
  let msg;
  if (r.why === 'NO_OP') msg = 'مش قادر أقرا النقلة ' + opCode + ' — البوابة مقفولة لحد ما البيانات تتقرا صح.';
  else if (r.why === 'CANCELED') msg = 'النقلة ' + opCode + ' ملغاة — مفيش تحرك عليها.';
  else if (r.why === 'COMPUTE_FAILED') msg = 'حساب النقلة وقع — بوابة التحرك مقفولة لحد ما الحساب يرجع (مش بنفتح على العميان).';
  else msg = 'مفيش تحرك للتحميل قبل ديبوزيت الحجز: العربون (' + r.pct + '%) = ' + fmt(r.required) + ' ' + r.cur +
    '، والمتحصل المعتمد على النقلة ' + fmt(r.collected) + ' ' + r.cur + ' — ناقص ' + fmt(r.missing) + ' ' + r.cur + '. ' +
    'سجّل التحصيل من شاشة الحسابات، أو استثناء بسبب مكتوب من مدير النظام.';
  const e = new Error(msg);
  e.status = 400; e.code = 'MOVE_PAY_GATE'; e.gate = { why: r.why || null, required: r.required || 0, collected: r.collected || 0, missing: r.missing || 0, cur: r.cur || '' };
  throw e;
}
// حالة البوابة للأسبوع التجريبي: الوضع + عدّاد التحذيرات والاستثناءات + آخر الصفوف
function status() {
  const since = new Date(Date.now() - 7 * 24 * 3600e3).toISOString();
  const n = (sql, args) => { try { const r = D.db.prepare(sql).get.apply(D.db.prepare(sql), args || []); return Number(r && r.n) || 0; } catch (e) { return 0; } };
  const rows = (sql, args) => { try { const st = D.db.prepare(sql); return st.all.apply(st, args || []); } catch (e) { return []; } };
  return {
    mode: mode(),
    move_mode: moveMode(),
    pcts: PS.pcts(),
    threshold_pct: PS.pcts()[0] + PS.pcts()[1],
    warns_7d: n("SELECT COUNT(*) n FROM audit WHERE action='load_pay_gate_warn' AND at>=?", [since]),
    move_warns_7d: n("SELECT COUNT(*) n FROM audit WHERE action='move_pay_gate_warn' AND at>=?", [since]),
    move_overrides_7d: n("SELECT COUNT(*) n FROM audit WHERE action='move_pay_gate_override' AND at>=?", [since]),
    overrides_7d: n("SELECT COUNT(*) n FROM audit WHERE action='load_pay_gate_override' AND at>=?", [since]),
    // PAYGATE-CLASS: عدّاد الفئة الفاضية — الرقم اللي محمد طلب يبان ويتظبط.
    class_unknown_7d: n("SELECT COUNT(*) n FROM audit WHERE action='load_pay_gate_class_unknown' AND at>=?", [since]),
    class_empty_ops: n("SELECT COUNT(*) n FROM operations WHERE TRIM(COALESCE(c_class,''))=''", []),
    class_empty_real: n("SELECT COUNT(*) n FROM operations WHERE TRIM(COALESCE(c_class,''))='' AND COALESCE(is_test,0)=0", []),
    last: rows("SELECT at, \"user\", action, code, detail FROM audit WHERE action IN ('load_pay_gate_warn','load_pay_gate_override') ORDER BY id DESC LIMIT 15", []),
  };
}

async function route({ res, p, method, u, send, forbid, nf }) {
  if (!p || p[0] !== 'pay-gate') return false;
  const FIN = ['admin', 'executive', 'accountant', 'fin_mgr'];
  if (method === 'GET' && p[1] === 'status') {
    if (!u || !FIN.includes(u.role)) throw forbid('حالة بوابة الدفع للمالية والإدارة بس');
    return send(res, 200, status()), true;
  }
  if (method === 'GET' && p[1] === 'move-check' && p[2]) {
    if (!u || !FIN.includes(u.role)) throw forbid('فحص بوابة التحرك للمالية والإدارة بس');
    return send(res, 200, checkMove(decodeURIComponent(p[2]), K.computeAll())), true;
  }
  if (method === 'GET' && p[1] === 'check' && p[2]) {
    if (!u || !FIN.includes(u.role)) throw forbid('فحص بوابة الدفع للمالية والإدارة بس');
    return send(res, 200, check(decodeURIComponent(p[2]), K.computeAll())), true;
  }
  throw nf();
}

module.exports = { mode, moveMode, check, checkMove, guard, guardMove, paidFor, required, requiredMove, requiredDeposit, status, route, MODES, KEY, MOVE_KEY, DEF_MODE };
