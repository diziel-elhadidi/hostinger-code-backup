'use strict';
// warngate.js — وضع موحّد لكل بوابات التحقق: off / warn / block.
//   off   : البوابة مش شغالة — التطبيق يتصرف بالظبط زي ما كان. (مش الافتراضي بعد ٢٥ ديسمبر — الافتراضي warn)
//   warn  : البوابة ماتمنعش، بتسجل كل حالة كانت هتترفض في جدول dz_<name>_warn + سطر audit.
//   block : تمنع (السلوك الأصلي للبوابة).
// المفتاح لكل بوابة: <name>_gate_mode في الإعدادات (وبديل من البيئة <NAME>_GATE_MODE).
const D = require('./db');
const MODES = ['off', 'warn', 'block'];
// 2026-12-21 (بند ٣٦٦): بوابة التعاقد التزام مش تحذير — تقفل افتراضيًا، والباقي زي ما هو.
// ٢٥ ديسمبر ٢٠٢٦ ٦:٤٥ م (قرار محمد): بوابة اعتماد السعر = **منع من أول يوم في النشرة دي** —
// «تم الاتفاق» مايبقاش اتفاق ملزم من غير اعتماد مدير الحساب. المفتاح `priceapprove_gate_mode`
// لسه بيغيّرها من الإعدادات لو احتاج.
// ٢٥ ديسمبر: اتنقلت لمستوى الموديول عشان شاشة البوابات تقرا مصدر الوضع.
// منع دائم — قرار محمد ٢٥ ديسمبر: contractgate · orgteam (التحذير فيها بيقلب صاحب الحساب عضو فريق ⇒ تغيير صلاحية، مش تحذير)
const HARD = { contractgate: 'block', orgteam: 'block' };
// منع دائم — قرار محمد ٢٥ ديسمبر: customerowner · axleload (block، مش منع دايم — بيتغيّروا من الإعداد لو محمد قرر)
// قرار محمد ٢٥ ديسمبر ٢٠٢٦ (أمر-٢٧٧): البوابات **منع افتراضي**، والاستثناء بالاسم مش بالدور.
// الاستثناء: قايمة gate_override_allow في الإعدادات (محمد بس دلوقتي).
const WARN_ONLY = { closedocs: 'warn', places_docs: 'warn' };   // البندين دول تحذير مش منع (قرار محمد)
const DEF_MODE = 'block';   // 313 (٢٥ ديسمبر): البوابات مايصحّ ترجع مطفية بالسكوت. warn = تسجل كل حالة كانت هتترفض في dz_<name>_warn + audit، ومش بتمنع. بعد ما الأرقام تتجمع القرار block بمحمد.
// مؤقت — مستني قياس كلود لقرار محمد: customerowner · orgteam · axleload · axleweigh (block زي الباقي لحد القياس)
const NAMES = ['periodlock', 'ownerlock', 'linking_pay', 'priceapprove', 'customerowner', 'contractgate',
  'closeguard', 'closedocs', 'places_docs', 'ownergate', 'linking_owner', 'orgteam', 'axleload', 'axleweigh', 'credithold',
  'finclose', 'offerpayterms', 'priceguard_trip'];   // UJ-RT-5 (٣١ ديسمبر): فتح نقلة على سعر تحت المرجع — افتراضي block لحد موافقة المدير   // OFFERS-EMPTY-PAY-TERMS (٢٥ ديسمبر): قبول عرض من غير شروط دفع   // 429-ب (٢٥ ديسمبر): الإقفال المالي من غير فاتورة — بوابة جديدة، وضعها من finclose_gate_mode
const key = (name) => String(name).replace(/[^a-z0-9_]/gi, '') + '_gate_mode';
const tbl = (name) => 'dz_' + String(name).replace(/[^a-z0-9_]/gi, '') + '_warn';
// 2026-12-22 (قرار محمد): الإعداد بيتقرا كـboolean مش كنص — «true»/true/«1» = منع، «false»/false/«0» = مقفولة.
// نفس عيب docs_gate_enforce: قيمة منطقية كانت بتتقرا كنص فماتأثرش في البوابة خالص.
function norm(raw) {
  if (raw == null) return '';
  if (raw === true || raw === 1) return 'block';
  if (raw === false || raw === 0) return 'off';
  let v = String(raw).trim();
  if (!v) return '';
  try { const j = JSON.parse(v); if (typeof j === 'boolean') return j ? 'block' : 'off'; if (typeof j === 'string') v = j.trim(); } catch (e) {}
  const s = v.toLowerCase();
  if (MODES.includes(s)) return s;
  if (['true', 'on', 'yes', '1', 'منع'].indexOf(s) >= 0) return 'block';
  if (['false', 'no', '0', 'إيقاف'].indexOf(s) >= 0) return 'off';
  { const _w = require('./gates').modeWord(v); if (_w) return _w; }   // GATES-KEYED-ON-FREE-TEXT: كلمات الوضع من دالة واحدة
  return '';
}
function mode(name) {
  let v = '';
  try { v = String((D.getSettings() || {})[key(name)] || '').trim().toLowerCase(); } catch (e) { v = ''; }
  if (!MODES.includes(v)) v = String(process.env[String(name).toUpperCase() + '_GATE_MODE'] || '').trim().toLowerCase();
  if (MODES.includes(v)) return v;
  return HARD[name] || WARN_ONLY[name] || DEF_MODE;
}
// 2026-12-22 (قرار محمد): بوابات «شغالة/مطفية» (مش off/warn/block) — الغياب = شغالة = منع،
// والقيمة بتتقرا boolean مش نص. «true»/true/«on» = شغالة · «false»/false/«off» = مطفية.
function flag(raw, dflt) {
  const v = norm(raw);
  if (v === 'block' || v === 'warn') return true;
  if (v === 'off') return false;
  return dflt !== false;
}
function log(name, ref, detail) {
  try {
    D.db.exec('CREATE TABLE IF NOT EXISTS "' + tbl(name) + '" (id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT, detail TEXT, at TEXT)');
    D.db.prepare('INSERT INTO "' + tbl(name) + '"(ref,detail,at) VALUES(?,?,?)').run(String(ref == null ? '' : ref), JSON.stringify(detail || {}), new Date().toISOString());
    D.audit('النظام', 'warngate_would_block', name, String(ref == null ? '' : ref), detail || {});
  } catch (e) { 
    console.error('[swallow-fixed] warngate.js:24 — الكتابة فشلت:', e && e.message);
}
}
function count(name) { try { return D.db.prepare('SELECT COUNT(*) c FROM "' + tbl(name) + '"').get().c; } catch (e) { return 0; } }
// gate: blocked=true يعني «الحالة دي كانت هتترفض». بيرجّع ok:false بس في وضع block.
function gate(name, blocked, ref, detail) {
  const md = mode(name);
  if (!blocked || md === 'off') return { ok: true, mode: md };
  if (md === 'warn') { log(name, ref, detail); return { ok: true, mode: md, would_block: true }; }
  return { ok: false, mode: md };
}
// قرار محمد ٢٥ ديسمبر: الاستثناء **بالاسم** — قايمة في الإعدادات، مش دور ومش صلاحية عامة.
const ALLOW_KEY = 'gate_override_allow';
// محمد — حسابه في جدول users: melhadidi (melhadidi93@gmail.com) و elhadidi (diziel.eg@gmail.com).
// القايمة بتطابق username أو email. لو القايمة فاضية أو مفيش حد منها في users ⇒ تحذير صريح في اللوج.
const OWNER_NAMES = ['melhadidi', 'elhadidi', 'melhadidi93@gmail.com', 'diziel.eg@gmail.com'];
function allowList() {
  try {
    const v = (D.getSettings() || {})[ALLOW_KEY];
    let a = v;
    if (typeof v === 'string') { try { a = JSON.parse(v); } catch (e) { a = String(v).split(/[,\s]+/); } }
    if (!Array.isArray(a)) a = [];
    const out = a.map((x) => String(x == null ? '' : x).trim().toLowerCase()).filter(Boolean);
    return out.length ? out : OWNER_NAMES.slice();
  } catch (e) { return OWNER_NAMES.slice(); }
}
function overrideAllowed(u) {
  const un = String((u && u.username) || '').trim().toLowerCase();
  const em = String((u && u.email) || '').trim().toLowerCase();
  const L = allowList();
  return (!!un && L.includes(un)) || (!!em && L.includes(em));
}
// تعديل القايمة نفسها: حساب محمد بالاسم بس — مفيش دور مالك ولا admin
function canEditGateAllowlist(u) { return overrideAllowed(u); }
// حارس الإقلاع: القايمة مفيهاش أي حساب موجود ⇒ كل البوابات هتمنع حتى محمد. تحذير مش إيقاف.
function auditAllowlist() {
  try {
    const L = allowList();
    const hit = L.some((x) => { try { return !!D.db.prepare('SELECT 1 FROM users WHERE lower(username)=? OR lower(COALESCE(email,\'\'))=? LIMIT 1').get(x, x); } catch (e) { return false; } });
    if (!hit) console.error('GATE_ALLOWLIST_EMPTY — مفيش حد في gate_override_allow موجود في جدول المستخدمين: كل البوابات هتمنع حتى محمد. القايمة: ' + JSON.stringify(L));
  } catch (e) { console.error('GATE_ALLOWLIST_EMPTY — تعذّر فحص القايمة: ' + (e && e.message)); }
}
try { auditAllowlist(); } catch (e) {}
function list() { return NAMES.map((n) => ({ name: n, mode: mode(n), warns: count(n) })); }
// 313 (٢٥ ديسمبر): شاشة البوابات الموحدة — وضع كل بوابة في مكان واحد.
// قبل كده كل عائلة بوابات كان وضعها في موديول مختلف، فرقم «١٣ من ١٥» مكانش قابل للتحقق من مكان واحد.
function screen() {
  const S = (() => { try { return require('./db').getSettings() || {}; } catch (e) { return {}; } })();
  const sv = (k) => (S[k] == null || S[k] === '' ? null : String(S[k]));
  const named = list().map((g) => Object.assign({}, g, { setting: sv(key(g.name)), source: sv(key(g.name)) ? 'settings' : (HARD[g.name] ? 'code_hard' : 'code_default') }));
  const fam = {};
  try { const pg = require('./paygate'); fam.load_move = { load: pg.mode(), move: pg.moveMode(), code_default: pg.DEF_MODE, load_setting: sv('load_pay_gate_mode'), move_setting: sv('move_pay_gate_mode') }; }
  catch (e) { fam.load_move = { error: String((e && e.message) || e).slice(0, 140) }; }
  try { fam.credit = { mode: require('./credit-gate').mode() }; }
  catch (e) { fam.credit = { error: String((e && e.message) || e).slice(0, 140) }; }
  // GATES-SCREEN-17-OF-20 (٣١ ديسمبر ٢٠٢٦): الشاشة كانت بتعرض ١٧ صف في الجدول وفوقهم «٢٠ إجمالي»
  // لأن بوابات العائلات التلاتة (التحميل/التحرك/الائتمان) كانت بتتحسب في الرقم ومش صفوف في الجدول.
  // اللي بيبص بياخد رقم ناقص. دلوقتي بقت صفوف زيها زي غيرها بنفس المفاتيح، والعدّ من نفس القايمة.
  const famRows = [
    { name: 'load_pay_gate', label: 'بوابة التحميل (paygate)', mode: fam.load_move && fam.load_move.load, setting: sv('load_pay_gate_mode'), source: sv('load_pay_gate_mode') ? 'settings' : 'code_default', family: true },
    { name: 'move_pay_gate', label: 'بوابة التحرك (paygate)', mode: fam.load_move && fam.load_move.move, setting: sv('move_pay_gate_mode'), source: sv('move_pay_gate_mode') ? 'settings' : 'code_default', family: true },
    { name: 'credit_gate', label: 'بوابة الائتمان (credit-gate)', mode: fam.credit && fam.credit.mode, setting: sv('credit_gate_mode'), source: sv('credit_gate_mode') ? 'settings' : 'code_default', family: true }
  ].filter((g) => !!g.mode);
  const gates = named.concat(famRows);
  const all = gates.map((g) => g.mode).filter(Boolean);
  return {
    gates, families: fam, code_default: DEF_MODE,
    counts: { total: all.length, blocking: all.filter((m) => m === 'block').length, warning: all.filter((m) => m === 'warn').length, off: all.filter((m) => m === 'off').length },
  };
}
async function route({ res, p, method, u, send, forbid, nf }) {
  if (!p || p[0] !== 'gates') return false;
  const FIN = ['admin', 'executive', 'accountant', 'fin_mgr', 'owner'];
  if (method === 'GET' && !p[1]) {
    if (!u || !FIN.includes(u.role)) throw forbid('شاشة البوابات للمالية والإدارة بس');
    return send(res, 200, screen()), true;
  }
  throw nf();
}

module.exports = { flag, norm, HARD, MODES, DEF_MODE, WARN_ONLY, NAMES, mode, gate, log, count, list, key, tbl, screen, route, allowList, overrideAllowed, canEditGateAllowlist, auditAllowlist, ALLOW_KEY, OWNER_NAMES };
