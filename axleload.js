'use strict';
/* ================= حدود الحمولة القانونية — ملحق (أ) =================
 * المصدر: صورة ملحق (أ) «بيان الحمولات المسموح المرور بها على شبكة الطرق والكباري»
 * (رسالة تيليجرام 122701791 — /downloads/image-201c1a6b.jpg).
 * القاعدة: مفيش رقم حمولة مكتوب بإيد. كل شاحنة بتاخد «تكوين محاور»،
 * والحد القانوني بيتحدد من التكوين لوحده (printed_tons من الجدول).
 * سلّم العقوبات: لحد 5% بدون غرامة · لحد 25% غرامة · فوق 25% منع
 * (دراسة فنية + ضريبة قيمة مضافة على الزيادة + عقوبة تأديبية).
 * تعارض مسجل: الصفّين A08/A09 المطبوع فيهم 57 طن ومجموع المحاور المرسومة 7+20+20=47 (verified=0).
 */
const D = require('./db');

// 2026-12-14 (مراجعة المصدر الرسمي): ثلاث بارامترات منفصلة، كل واحد بمصدره وتاريخ قراءته — ليست أرقامًا مكتوبة في الكود
const SOURCE_URL = 'https://garb.gov.eg/PermissibleLoads.aspx';
const SOURCE_READ_AT = '2026-12-14';
const AXLE_UNITS = { 7: 1, 13: 1, 20: 2, 30: 3, 36: 4 };
const physicalAxles = (axles) => (axles || []).reduce((a, x) => a + (AXLE_UNITS[Number(x)] || 1), 0);
const PARAMS = {
  // قرار محمد 2026-12-15: 30% سماح بغرامة فوق الحد القانوني (لا سقف منع)، والغرامة من أول طن زيادة
  allow_pct: { value: 30, source: 'قرار محمد 2026-12-15', read_at: SOURCE_READ_AT, note: 'سماح فوق الحد القانوني — بغرامة' },
  grace_pct: { value: 5, source: 'قرار محمد 2026-12-15', read_at: SOURCE_READ_AT, note: 'سماح مجاني حتى ٥٪ فوق الحد — دون غرامة' },
  fine_egp_per_ton: { value: 35, source: 'قانون المرور — رسم تجاوز', read_at: SOURCE_READ_AT, note: 'شامل الضريبة — رقم واحد لكل الطرق والمحافظات' },
  block_pct: { value: 30, source: 'قرار محمد 2026-12-15', read_at: SOURCE_READ_AT, note: 'فوق هذا السماح ممنوع (لا غرامة)' },
  susp_single_tons: { value: 4, source: SOURCE_URL, read_at: SOURCE_READ_AT, note: 'معلَّق فردة: زيادة مسموحة ٤ أطنان' },
  susp_bogie_tons: { value: 6, source: SOURCE_URL, read_at: SOURCE_READ_AT, note: 'معلَّق جوز: زيادة مسموحة ٦ أطنان' },
};

// ============================================================================
// OVERLOAD-DECREE-907 — قرار ٩٠٧/٢٠٢٦ (بند الشيت ٢٩ ديسمبر ٢٠٢٦)
//   الهيكل جاهز، وكل أرقام القرار في المكان الواحد ده — مفيش رقم مكتوب في أي مكان تاني.
//   الحالة: مستني قرار محمد. enabled=false ⇒ السلوك الحالي بالحرف (شريحة واحدة ٣٥ ج/طن، منع فوق ٣٠٪).
//   لما محمد يوافق: enabled=true + الأرقام في brackets/bridge_ban_pct (أو نفس الشكل في settings.decree_907).
//   الشريحة الواحدة الحالية بتطلّع نفس الرقم القديم بالحرف: (نسبة الزيادة ÷ ١٠٠ × حد الأطنان) × ٣٥ = الأطنان الزايدة × ٣٥.
// ============================================================================
const DECREE_907 = {
  number: '٩٠٧/٢٠٢٦',
  // قرار محمد ٢٩ ديسمبر ٢٠٢٦ ٥:٥٣م (عبر main): «موافق ولكن استرشادي» — الأرقام معتمدة وتُطبَّق،
  // ومعلّمة استرشادية: النظام بيحسب ويوري، ومش بيحمّل مبلغ ملزم ولا بيغيّر سعر طلب لوحده.
  enabled: true,
  advisory: true,
  applied_by: 'محمد ٢٩ ديسمبر ٢٠٢٦ ٥:٥٣م — موافق ولكن استرشادي',
  // الشرائح المعتمدة: ٠–١٠٪ = ٣٥ ج/طن · ١٠–٢٥٪ = ٥٠ ج/طن · فوق ٢٥٪ = ١٠٠ ج/طن
  brackets: [ { from_pct: 0, to_pct: 10, egp_per_ton: 35 }, { from_pct: 10, to_pct: 25, egp_per_ton: 50 }, { from_pct: 25, to_pct: null, egp_per_ton: 100 } ],
  bridge_ban_pct: 25,       // منع المرور على الكوبري فوق ٢٥٪ — منفصل عن سقف التحرك (٣٠٪): بينهم غرامة بس مش منع
  ton_equivalent: true,     // نولون مكافئ للطن: استرشادي — بيظهر للمقارنة ويدخل التسعير كمرجع، مش بيحسب سعر أوتوماتيك
};
const DECREE_SETTING_KEY = 'decree_907';

// 2026-12-30: كل رسالة للمستخدم **قالب كامل في سطر واحد** بمتغيّراته — مش أجزاء متلزّقة،
// عشان البوابة تقراها رسالة واحدة كاملة وتترجمها.
const MSG = {
  BRIDGE_BLOCK: 'ممنوع كوبري: الزيادة {pct}% فوق الحد ({limit} طن) وأكتر من {ban}% — القرار ٩٠٧/٢٠٢٦ بيمنع المرور على الكباري فوق النسبة دي. نزّل الحمولة أو غيّر الطريق.',
  BRIDGE_FLAG: 'ممنوع كوبري — زيادة {pct}% فوق {ban}% (مراجعة تشغيل)',
  BLOCK_OP: 'الحمولة فوق الحد القانوني بأكثر من {block}%: الوزن {weight} طن والحد {limit} طن والمسموح {allowed} طن ({pct}%). العربية بتتوقف قبل التحرك — فوق {block}% دراسة فنية + ضريبة قيمة مضافة على الزيادة + عقوبة تأديبية.',
  BLOCK_WEIGH: 'وزن {weight} طن فوق الحد القانوني للعربية ({limit} طن) بـ{pct}% — فوق {block}% ممنوع التحميل. نزّل الوزن لحد {allowed} طن أو غيّر العربية.',
  NO_TARE: 'لا يوجد وزن فارغ للشاحنة — وبدونه لا نعرف الحمولة المسموحة. سجّل الوزن الفارغ.',
  WITHIN: 'داخل الحد القانوني ({limit} طن إجمالي، الحمولة المسموحة {payload} طن)',
  GRACE: 'زيادة {pct}% عن الحد ({limit} طن) — لحد {grace}% مسموح بدون غرامة',
  FINE: 'زيادة {pct}% عن الحد ({limit} طن) — الغرامة {fee} جنيه ({over} طن × {per_ton})',
  OVER_BLOCK: 'زيادة {pct}% عن الحد ({limit} طن) — فوق السقف المسموح ({allow}%): ممنوع التحرك، قلّل الحمولة أو غيّر العربية',
  PROVISIONAL: '(الحد مؤقت — تعارض في المصدر لحد ما يتأكد)',
  LADDER_OK: 'داخل الحد',
  LADDER_GRACE: 'زيادة لحد {grace}%',
  LADDER_FINE: 'زيادة من {grace}% لـ{allow}%',
  LADDER_FINE_NOTE: 'مسموح بغرامة {fine} جنيه على كل طن',
  LADDER_BLOCK: 'زيادة فوق {allow}%',
  LADDER_BLOCK_NOTE: 'ممنوع — مخالفة قانون المرور + منع من الكباري',
  DERIVED_TITLE: 'حد مشتق من عدد المحاور ({axles} محاور: {front} أمامي مفرد + {rear_tons} {rear})',
  CONFIG_LABEL: '{code} · {tons} طن',
  OPTION_LABEL: '{code} — {title} ({tons} طن)',
};
const fill = (tpl, v) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? String(v[k]) : m));

// نفس الشكل ممكن يتعدل من الإعدادات من غير نشر — والقراءة من المكان الواحد ده برضه
function decree() {
  let st = {}; try { st = D.getSettings() || {}; } catch (e) { st = {}; }
  let ov = st[DECREE_SETTING_KEY];
  if (typeof ov === 'string') { try { ov = JSON.parse(ov); } catch (e) { ov = null; } }
  const o = (ov && typeof ov === 'object') ? ov : {};
  const br = Array.isArray(o.brackets) && o.brackets.length ? o.brackets : DECREE_907.brackets;
  const brackets = br.map((b) => ({
    from_pct: Number(b && b.from_pct) || 0,
    to_pct: (b && b.to_pct != null && b.to_pct !== '') ? Number(b.to_pct) : null,
    egp_per_ton: Number(b && b.egp_per_ton) || 0,
  })).filter((b) => b.egp_per_ton >= 0).sort((a, b) => a.from_pct - b.from_pct);
  const enabled = (o.enabled != null ? !!o.enabled : DECREE_907.enabled) === true;
  const banRaw = (o.bridge_ban_pct != null && o.bridge_ban_pct !== '') ? Number(o.bridge_ban_pct) : DECREE_907.bridge_ban_pct;
  // مقفول ⇒ الشريحة الواحدة الحالية بالحرف ومفيش منع كوبري: مفيش رقم بيتغيّر قبل قرار محمد
  if (!enabled) return { number: String(o.number || DECREE_907.number), enabled: false, advisory: true, applied_by: null, brackets: [{ from_pct: 0, to_pct: null, egp_per_ton: Number(PARAMS.fine_egp_per_ton.value) || 35 }], bridge_ban_pct: null, ton_equivalent: true };
  return {
    number: String(o.number || DECREE_907.number),
    enabled: true,
    advisory: (o.advisory != null ? !!o.advisory : DECREE_907.advisory) !== false,
    applied_by: o.applied_by || DECREE_907.applied_by || null,
    brackets: brackets.length ? brackets : DECREE_907.brackets.slice(),
    bridge_ban_pct: (isFinite(banRaw) && banRaw > 0) ? banRaw : null,
    ton_equivalent: (o.ton_equivalent != null ? !!o.ton_equivalent : DECREE_907.ton_equivalent) !== false,
  };
}
// 2026-12-30: إجراء «منع الكوبري» إعداد مش كود مثبّت — 'flag' (افتراضي) أو 'block'. مفيش صف بيتزرع.
const BRIDGE_ACTION_KEY = 'overload_bridge_action';
const BRIDGE_ACTIONS = ['flag', 'block'];
function bridgeAction() {
  let st = {}; try { st = D.getSettings() || {}; } catch (e) { st = {}; }
  const v = String(st[BRIDGE_ACTION_KEY] == null ? '' : st[BRIDGE_ACTION_KEY]).trim().toLowerCase();
  return BRIDGE_ACTIONS.indexOf(v) >= 0 ? v : 'flag';
}

// غرامة الشرائح: الأطنان الزايدة بتتقسم على الشرائح بنسبة الزيادة، وكل شريحة بسعرها
function feeFromBrackets(overTons, limitTons, cfgOverride) {
  const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
  const ov = Math.max(0, Number(overTons) || 0), lim = Number(limitTons) || 0;
  if (!(ov > 0) || !(lim > 0)) return 0;
  const c = cfgOverride || decree();
  const pct = (ov / lim) * 100;
  let fee = 0;
  for (const b of c.brackets) {
    const lo = Math.max(0, Number(b.from_pct) || 0);
    const hi = b.to_pct == null ? Infinity : Number(b.to_pct);
    const top = Math.min(hi, pct);
    if (top > lo) fee += ((top - lo) / 100) * lim * (Number(b.egp_per_ton) || 0);
  }
  return r2(fee);
}
// نولون مكافئ للطن: نفس النولون على حمولة مختلفة — للمقارنة العادلة لما الحمولة تتغير
function tonEquivalent(freightTotal, tons) {
  const f = Number(freightTotal), t = Number(tons);
  if (!(f > 0) || !(t > 0)) return null;
  return Math.round((f / t) * 100) / 100;
}

// 2026-12-21 (قرار محمد): الحدود القانونية تتعدل من الإعدادات — والقيمة في الكود تبقى الافتراضي بس.
// المفاتيح: axle_allow_pct · axle_grace_pct · axle_fine_egp_per_ton · axle_block_pct · axle_susp_single_tons · axle_susp_bogie_tons
const PARAM_KEYS = { allow_pct: 'axle_allow_pct', grace_pct: 'axle_grace_pct', fine_egp_per_ton: 'axle_fine_egp_per_ton', block_pct: 'axle_block_pct', susp_single_tons: 'axle_susp_single_tons', susp_bogie_tons: 'axle_susp_bogie_tons' };
function applySettings() {
  let st = {}; try { st = D.getSettings() || {}; } catch (e) { st = {}; }
  for (const k of Object.keys(PARAM_KEYS)) {
    const raw = st[PARAM_KEYS[k]];
    const n = Number(String(raw == null ? '' : raw).replace(/[,\s]/g, ''));
    if (raw != null && raw !== '' && isFinite(n) && n >= 0) { PARAMS[k].value = n; PARAMS[k].source = 'settings:' + PARAM_KEYS[k]; }
  }
}
// الحد الافتراضي لما العربية ملهاش تكوين محاور: من الإعدادات. لو مفيش إعداد = مفيش حد (زي الأول بالحرف).
function defaultLimitTons() {
  let st = {}; try { st = D.getSettings() || {}; } catch (e) { st = {}; }
  const n = Number(String(st.axle_default_limit_ton == null ? '' : st.axle_default_limit_ton).replace(/[,\s]/g, ''));
  return isFinite(n) && n > 0 ? n : null;
}
// 2026-12-21 (قرار محمد): مفيش رقم واحد في القانون — الحدود على المحور.
// الاشتقاق ده من قواعد الهيئة العامة للطرق والكباري (مصدر: https://garb.gov.eg/PermissibleLoads.aspx — قراءة 2026-12-21):
//   المحور المفرد الأمامي ٧٫٠ طن · المفرد الخلفي ١٣٫٠ · المزدوج الضيق (بوجي) ٢٠٫٠ · الثلاثي الضيق ٣٠٫٠.
//   المجموع بيتحسب بس لما عدد المحاور نفسه مسجل على العربية. عدد المحاور مش مسجل = مفيش حد (مش بنخمّن).
//   وترتيب الأفضلية: إعداد المالك (axle_default_limit_ton) يغلب الاشتقاق دايمًا، والاتنين يغلبهم تكوين المحاور المكتوب على العربية.
const DERIVED_RULES = { 2: { rear: 'مفرد خلفي', rear_tons: 13 }, 3: { rear: 'مزدوج ضيق (بوجي)', rear_tons: 20 }, 4: { rear: 'ثلاثي ضيق', rear_tons: 30 } };
const DERIVED_FRONT_TONS = 7;
function derivedLimitTons(truck) {
  const ax = Number(truck && truck.axles);
  if (!(ax >= 2)) return null;               // عدد المحاور مش مسجل — مفيش اشتقاق
  const r = DERIVED_RULES[ax]; if (!r) return null;   // تركيبة مش من قواعد الهيئة — مفيش تخمين
  return { tons: DERIVED_FRONT_TONS + r.rear_tons, axles: ax, front_tons: DERIVED_FRONT_TONS, rear: r.rear, rear_tons: r.rear_tons };
}
function defaultCfg(truck) {
  const lim = defaultLimitTons();
  if (lim) return { code: 'DEFAULT', title: 'حد افتراضي من الإعدادات', seq: '', axles: [], effective_tons: lim, printed_tons: lim, verified: false, default_source: 'settings' };
  const d = derivedLimitTons(truck);
  if (!d) return null;
  return { code: 'DERIVED-' + d.axles, title: fill(MSG.DERIVED_TITLE, { axles: d.axles, front: d.front_tons, rear_tons: d.rear_tons, rear: d.rear }), seq: '', axles: [], effective_tons: d.tons, printed_tons: d.tons, verified: false, default_source: 'derived', derived: d };
}
// أساس الغرامة إعداد في النظام (ليس رقمًا مدفونًا): over_legal = من أول طن فوق الحد · over_grace = من أول طن فوق السماح المجاني
const FINE_BASE_KEY = 'fine_base_mode';
const FINE_BASE_MODES = ['over_legal', 'over_grace'];
// 2026-12-15 (قرار محمد): الأساس over_legal — كل طن فوق الحد. over_grace أُلغي ولا يُقرأ بعد الآن.
// 2026-12-15 (قرار محمد النهائي): الأساس over_legal — الغرامة على كل طن فوق الحد، وإعفاء كامل لو الزيادة ≤ ٥٪.
// الإعداد القديم fine_base_mode أُلغي ولا يُقرأ — لا إعدادين متعارضين في النظام.
function fineBaseMode() { return 'over_legal'; }
const FINE_BASE = 'over_legal';   // الافتراضي — القراءة الفعلية من الإعداد في كل حساب
const LADDER = [
  { band: 'ok', label: MSG.LADDER_OK, note: 'مسموح' },
  { band: 'grace', label: fill(MSG.LADDER_GRACE, { grace: PARAMS.grace_pct.value }), note: 'مسموح بدون غرامة' },
  { band: 'fine', label: fill(MSG.LADDER_FINE, { grace: PARAMS.grace_pct.value, allow: PARAMS.allow_pct.value }), note: fill(MSG.LADDER_FINE_NOTE, { fine: PARAMS.fine_egp_per_ton.value }) },
  { band: 'block', label: fill(MSG.LADDER_BLOCK, { allow: PARAMS.allow_pct.value }), note: MSG.LADDER_BLOCK_NOTE },
];

const SEED = [
  ['A01', 1, 'محور أمامي مفرد 7 + محور خلفي مفرد 13', 'شاحنة قلاب (محورين)', [7, 13], 20, 1, ''],
  ['A02', 2, 'محور أمامي مفرد 7 + محور خلفي مزدوج ضيق 20', 'شاحنة قلاب (٣ محاور)', [7, 20], 27, 1, ''],
  ['A03', 3, 'محور أمامي 7 + محور خلفي 13 + محور مقطورة 13', 'شاحنة + مقطورة (3 محاور)', [7, 13, 13], 33, 1, ''],
  ['A04', 4, 'محور أمامي 7 + 3 محاور خلفية 13', 'شاحنة/مقطورة (٤ محاور)', [7, 13, 13, 13], 46, 1, ''],
  ['A05', 5, 'محور أمامي 7 + مزدوج ضيق 20 + محور مقطورة 13', 'مقطورة (٣ محاور)', [7, 20, 13], 40, 1, ''],
  ['A06', 6, 'محور أمامي 7 + مزدوج ضيق 20 + مزدوج ضيق 20', 'مقطورة (٣ محاور)', [7, 20, 20], 47, 1, ''],
  ['A07', 7, 'محور أمامي 7 + مزدوج ضيق 20 + محورين 13', 'مقطورة (٤ محاور)', [7, 20, 13, 13], 53, 1, ''],
  ['A08', 8, 'محور أمامي 7 + مزدوج ضيق 20 + محور ثلاثي ضيق 30', 'مقطورة قلاب (٣ محاور)', [7, 20, 30], 57, 1, 'مصحح 2026-12-14: الثلاثي الضيق 30 طن (garb.gov.eg) — المطبوع 57 = 7+20+30'],
  ['A09', 9, 'محور أمامي 7 + مزدوج ضيق 20 + محور ثلاثي ضيق 30', 'مقطورة (٣ محاور)', [7, 20, 30], 57, 1, 'مصحح 2026-12-14: الثلاثي الضيق 30 طن — المطبوع 57 = 7+20+30'],
  ['A10', 10, 'محور أمامي 7 + مزدوج ضيق 20 + رباعي 36', 'مقطورة (٤ محاور)', [7, 20, 36], 63, 1, ''],
  ['A11', 11, 'محور أمامي 7 + 3 محاور 13', 'شاحنة + مقطورة (4 محاور)', [7, 13, 13, 13], 46, 1, ''],
  ['A12', 12, 'محور أمامي 7 + مزدوج ضيق 20 + محورين 13', 'شاحنة + مقطورة (4 محاور)', [7, 20, 13, 13], 53, 1, ''],
  ['A13', 13, 'محور أمامي 7 + مزدوج ضيق 20 + محور 13 + مزدوج ضيق 20', 'شاحنة + مقطورة (4 محاور)', [7, 20, 13, 20], 60, 1, ''],
];

let _cache = null;

function ensure() {
  D.db.exec('CREATE TABLE IF NOT EXISTS axle_configs (code TEXT PRIMARY KEY, seq INTEGER NOT NULL, title TEXT NOT NULL, vehicle TEXT, axles_json TEXT NOT NULL, axle_count INTEGER NOT NULL, printed_tons REAL NOT NULL, axle_sum REAL NOT NULL, verified INTEGER NOT NULL DEFAULT 1, note TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TEXT, updated_at TEXT)');
  const n = D.db.prepare('SELECT count(*) c FROM axle_configs').get().c;
  if (!n) {
    const ins = D.db.prepare('INSERT INTO axle_configs(code,seq,title,vehicle,axles_json,axle_count,printed_tons,axle_sum,verified,note,active,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,1,?,?)');
    const t = D.now();
    for (const [code, seq, title, vehicle, axles, tons, ok, note] of SEED) {
      ins.run(code, seq, title, vehicle, JSON.stringify(axles), axles.length, tons, axles.reduce((a, b) => a + b, 0), ok, note || null, t, t);
    }
  }
  try {
    const cols = new Set(D.db.prepare('PRAGMA table_info(trucks)').all().map(r => r.name));
    if (!cols.has('axle_config')) D.db.exec('ALTER TABLE trucks ADD COLUMN axle_config TEXT');
  } catch (e) { console.error('axleload: trucks.axle_config', e.message); }
  try {
    const ls = D.getSettings().lists || {};
    if (!Array.isArray(ls.axle_cfg) || !ls.axle_cfg.length) D.setSetting('lists', Object.assign({}, ls, { axle_cfg: labels() }));
  } catch (e) { console.error('axleload: lists.axle_cfg', e.message); }
  _cache = null;
}

function all() {
  if (_cache) return _cache;
  try { _cache = D.db.prepare('SELECT * FROM axle_configs WHERE active=1 ORDER BY seq').all().map(r => { const o = Object.assign({}, r, { axles: JSON.parse(r.axles_json || '[]') }); o.effective_tons = o.verified ? o.printed_tons : Math.min(o.printed_tons, o.axle_sum); o.provisional = !o.verified; return o; }); }
  catch (e) { _cache = []; }
  return _cache;
}
function labels() { return all().map(r => fill(MSG.CONFIG_LABEL, { code: r.code, tons: r.printed_tons })); }
// 2026-12-15: قائمة الاختيار في فورم الشاحنة تُولَّد من نفس الجدول (مصدر واحد، لا قائمة موازية)
function optionNames() { try { ensure(); return all().map(r => fill(MSG.OPTION_LABEL, { code: r.code, title: r.title, tons: r.printed_tons })); } catch (e) { return []; } }
function resolve(v) {
  if (v == null || v === '') return null;
  const m = String(v).trim().match(/^A\d{2}/i); const code = m ? m[0].toUpperCase() : null;
  const rows = all();
  return (code && rows.find(r => r.code === code)) || rows.find(r => String(v).trim() === r.title) || null;
}
function ofTruck(truckCode) {
  try { const t = D.getRow('trucks', String(truckCode || '')); return t ? resolve(t.axle_config) : null; } catch (e) { return null; }
}
function seqText(cfg) { return cfg && cfg.axles ? cfg.axles.join(' + ') : ''; }
// محرّك واحد للسلّم والغرامة (2026-12-15، قرار محمد): الأساس over_legal — الغرامة على كل طن فوق الحد،
// وإعفاء كامل لو الزيادة ≤ ٥٪. الإعفاء ليس شريحة تُخصم: لو تجاوز ٥٪ يدفع على كل الزيادة.
// السقف ٣٠٪ (قرار ٤٤٠/٢٠١٩ المنشور) — وفوقه منع، لا غرامة.
function assess(weightKg, limitKg) {
  const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
  const w = Number(weightKg), lim = Number(limitKg);
  if (!(w > 0) || !(lim > 0)) return null;
  const allowPct = Number(PARAMS.allow_pct.value), gracePct = Number(PARAMS.grace_pct.value), feePerTon = Number(PARAMS.fine_egp_per_ton.value);
  const grace_limit_kg = r2(lim * (1 + gracePct / 100));
  const block_limit_kg = r2(lim * (1 + allowPct / 100));
  const over_kg = r2(w - lim);
  const over_pct = Math.round((over_kg / lim) * 10000) / 100;
  let band = 'ok';
  if (over_pct > allowPct) band = 'block'; else if (over_pct > gracePct) band = 'fine'; else if (over_kg > 0) band = 'grace';
  const over_tons = r2(Math.max(0, over_kg) / 1000);
  const grace_tons = r2((grace_limit_kg - lim) / 1000);
  // الأساس over_legal (قرار محمد): الغرامة على كل الزيادة من أول طن فوق الحد — والإعفاء حالة كاملة لا شريحة تُخصم.
  const mode = 'over_legal';
  const fine_tons = band === 'fine' ? over_tons : 0;
  // OVERLOAD-DECREE-907: الغرامة من جدول الشرائح (المكان الواحد) — بشرائح القرار لما يتفعّل، وبالشريحة الواحدة الحالية قبل كده
  const _d907 = decree();
  const fee_egp = band === 'fine' ? feeFromBrackets(fine_tons, lim / 1000, _d907) : 0;
  // منع الكوبري: نسبة منفصلة عن سقف التحرك — مفيش رقم قبل قرار محمد (null = مش مطبّق)
  const bridge_banned = (_d907.bridge_ban_pct != null) && over_pct > _d907.bridge_ban_pct;
  const _bAct = bridgeAction();
  const bridge_state = !bridge_banned ? 'NONE' : (_bAct === 'block' ? 'BLOCK' : 'FLAG');
  return { band, weight_kg: w, limit_kg: lim, grace_limit_kg, block_limit_kg, over_kg, over_pct, over_tons, grace_tons, fine_tons, fee_egp, fee_per_ton: feePerTon, fine_base: mode, grace_pct: gracePct, allow_pct: allowPct, bridge_banned, bridge_ban_pct: _d907.bridge_ban_pct, bridge_action: _bAct, bridge_state, decree: _d907.number, decree_advisory: _d907.advisory === true, brackets_applied: _d907.brackets.length > 1 || (_d907.brackets[0] && _d907.brackets[0].to_pct != null) };
}

function optsFreight(o) { const v = o && o.freight != null ? Number(o.freight) : null; return v != null && isFinite(v) && v > 0 ? v : null; }
function check(cfg, weight, limitOverride, tareTonsOverride, opts) {
  const cargoT = weight == null || weight === '' ? null : Number(weight);
  if (!cfg || cargoT == null || !isFinite(cargoT) || cargoT <= 0) return null;
  const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
  const limitT = Number(limitOverride != null && limitOverride > 0 ? limitOverride : (cfg.effective_tons != null ? cfg.effective_tons : cfg.printed_tons));
  if (!(limitT > 0)) return null;
  let tareT = tareTonsOverride != null && Number(tareTonsOverride) > 0 ? Number(tareTonsOverride) : null;
  if (tareT == null) { try { const p = payloadFor(cfg); tareT = p && p.tare_tons != null ? Number(p.tare_tons) : null; } catch (e) { tareT = null; } }
  const base = { config: cfg.code, verified: !!cfg.verified, provisional: !cfg.verified, limit: limitT, cargo_tons: r2(cargoT), tare_tons: tareT == null ? null : r2(tareT) };
  if (tareT == null) return Object.assign(base, { band: 'no_tare', gross_tons: null, fee_egp: 0, pct: null, msg: MSG.NO_TARE });
  const grossT = r2(tareT + cargoT);
  const a = assess(Math.round(grossT * 1000), Math.round(limitT * 1000));
  const msg = a.band === 'ok' ? fill(MSG.WITHIN, { limit: limitT, payload: r2(limitT - tareT) })
    : a.band === 'grace' ? fill(MSG.GRACE, { pct: a.over_pct, limit: limitT, grace: a.grace_pct })
      : a.band === 'fine' ? fill(MSG.FINE, { pct: a.over_pct, limit: limitT, fee: a.fee_egp, over: a.over_tons, per_ton: a.fee_per_ton })
        : fill(MSG.OVER_BLOCK, { pct: a.over_pct, limit: limitT, allow: a.allow_pct });
  return Object.assign(base, {
    band: a.band, gross_tons: grossT, pct: a.over_pct,
    grace_limit: r2(limitT * (1 + a.grace_pct / 100)), limit_after_allowance: r2(limitT * (1 + a.allow_pct / 100)), block_limit: r2(limitT * (1 + a.allow_pct / 100)),
    allow_pct: a.allow_pct, grace_pct: a.grace_pct, weight: grossT,
    excess_over_legal: r2(a.over_kg / 1000), excess_over_grace: r2((a.over_kg - (a.grace_limit_kg - a.limit_kg)) / 1000),
    fine_base: a.fine_tons, fine_base_kind: a.fine_base, fee_egp: a.fee_egp, fee_per_ton: a.fee_per_ton,
    bridge_banned: a.bridge_banned, bridge_ban_pct: a.bridge_ban_pct, bridge_action: a.bridge_action, bridge_state: a.bridge_state,
    ton_equivalent_ref: (optsFreight(opts) != null ? tonEquivalent(optsFreight(opts), grossT) : null), ton_equivalent_advisory: true,
    net_payload: r2(limitT - tareT), msg: cfg.verified ? msg : fill('{msg} {note}', { msg: msg, note: MSG.PROVISIONAL })
  });
}

function gateOp(full, u, bad, opts) {
  if (!full || !full.truck) return null;
  applySettings();
  let cfg = ofTruck(full.truck), cfgSrc = 'truck';
  const _tk = (() => { try { return D.getRow('trucks', String(full.truck)); } catch (e) { return null; } })();
  if (!cfg) { const _dc = defaultCfg(_tk); if (_dc) { cfg = _dc; cfgSrc = _dc.default_source || 'settings'; } }   // 2026-12-21: مفيش تكوين = إعداد المالك، وإلا اشتقاق من عدد المحاور — تحذير مش رفض
  // الحد الإجمالي من الرخصة (كجم ← طن). payload_tons حمولة لا حد إجمالي — لا يمكن وضعها مكان الحد.
  const _pl = _tk && Number(_tk.gross_kg) > 0 ? Number(_tk.gross_kg) / 1000 : null;
  const _tare = _tk && Number(_tk.empty_kg) > 0 ? Number(_tk.empty_kg) / 1000 : null;
  const w = full.tons != null && full.tons !== '' ? full.tons : full.load_weight;
  const c = check(cfg, w, _pl, _tare); if (!c) return null;
  const who = (u && u.username) || 'system';
  if ((cfgSrc === 'settings' || cfgSrc === 'derived') && c.band !== 'ok') { try { D.audit(who, 'axle_default_limit_warn', 'operations', full.code || '', { side: 'op', truck: full.truck, limit: c.limit, weight: c.weight, pct: c.pct, band: c.band, source: cfgSrc, note: cfgSrc === 'derived' ? 'الحد مشتق من عدد المحاور — العربية ملهاش حد مكتوب، تحذير بس' : 'الحد من الإعدادات — العربية ملهاش حد مكتوب، تحذير بس' }); } catch (e) { } }   // 2026-12-21: حد افتراضي = تحذير مسجّل
  // 2026-12-30 (٢٧٩٠): منع الكوبري فوق ٢٥٪ — 'block' يرفض، 'flag' يعدّي ويسجّل مراجعة تشغيل
  if (c.bridge_state === 'BLOCK') {
    try { D.audit(who, 'axle_bridge_block', 'operations', full.code || '', { side: 'op', truck: full.truck, limit: c.limit, weight: c.weight, pct: c.pct, bridge_ban_pct: c.bridge_ban_pct }); } catch (e) { }
    throw bad(fill(MSG.BRIDGE_BLOCK, { pct: c.pct, limit: c.limit, ban: c.bridge_ban_pct }));
  }
  if (c.bridge_state === 'FLAG') {
    try { D.audit(who, 'axle_bridge_flag', 'operations', full.code || '', { side: 'op', truck: full.truck, limit: c.limit, weight: c.weight, pct: c.pct, bridge_ban_pct: c.bridge_ban_pct, note: fill(MSG.BRIDGE_FLAG, { pct: c.pct, ban: c.bridge_ban_pct }) }); } catch (e) { }
  }
  if (c.band === 'block') {
    // 2026-12-21: warngate — off = نفس السلوك القديم (يرمي)، warn بيسجل وبيعدي.
    const _g = require('./warngate').gate('axleload', true, full.code || '', { side: 'op', truck: full.truck, limit: c.limit, weight: c.weight, pct: c.pct, limit_source: cfgSrc });
    try { D.audit(who, 'axle_overload_block', 'operations', full.code || '', { truck: full.truck, config: c.config, limit: c.limit, weight: c.weight, pct: c.pct }); } catch (e) { }
    if (cfgSrc === 'settings' || cfgSrc === 'derived') return Object.assign({}, c, { band: 'fine', limit_source: cfgSrc });   // 2026-12-21: حد افتراضي = تحذير مش رفض
    if (opts && opts.warn) { return Object.assign({}, c, { band: 'fine', limit_source: cfgSrc, would_block: true }); }   // 2026-12-25: الصف بيتسجل في warngate.gate فوق — التسجيل التاني هنا كان بيكتب صفين للحدث الواحد
    throw bad(fill(MSG.BLOCK_OP, { block: PARAMS.block_pct.value, weight: c.weight, limit: c.limit, allowed: c.limit_after_allowance, pct: c.pct }));
  }
  if (c.band !== 'ok') { try { D.audit(who, 'axle_overload_' + c.band, 'operations', full.code || '', { truck: full.truck, config: c.config, limit: c.limit, weight: c.weight, pct: c.pct }); } catch (e) { } }
  return cfgSrc === 'truck' ? c : Object.assign({}, c, { limit_source: cfgSrc });   // 2026-12-21: مصدر الحد ظاهر في الرد
}

function gateWeigh(op, weight, me, bad, opts) {
  if (!op || !op.truck) return null;
  applySettings();
  let cfg = ofTruck(op.truck), cfgSrc = 'truck';
  const _tk = (() => { try { return D.getRow('trucks', String(op.truck)); } catch (e) { return null; } })();
  if (!cfg) { const _dc = defaultCfg(_tk); if (_dc) { cfg = _dc; cfgSrc = _dc.default_source || 'settings'; } }   // 2026-12-21: نفس الترتيب — إعداد المالك ثم الاشتقاق
  const _pl = _tk && Number(_tk.gross_kg) > 0 ? Number(_tk.gross_kg) / 1000 : null;
  const _tare = _tk && Number(_tk.empty_kg) > 0 ? Number(_tk.empty_kg) / 1000 : null;
  const c = check(cfg, weight, _pl, _tare); if (!c) return null;
  // 2026-12-30 (٢٧٩٠): نفس إجراء الكوبري على بوابة الوزن
  if (c.bridge_state === 'BLOCK') {
    try { D.audit(me, 'axle_bridge_block', 'operations', op.code || '', { side: 'weigh', truck: op.truck, limit: c.limit, weight: c.weight, pct: c.pct, bridge_ban_pct: c.bridge_ban_pct }); } catch (e) { }
    throw bad(fill(MSG.BRIDGE_BLOCK, { pct: c.pct, limit: c.limit, ban: c.bridge_ban_pct }));
  }
  if (c.bridge_state === 'FLAG') {
    try { D.audit(me, 'axle_bridge_flag', 'operations', op.code || '', { side: 'weigh', truck: op.truck, limit: c.limit, weight: c.weight, pct: c.pct, bridge_ban_pct: c.bridge_ban_pct, note: fill(MSG.BRIDGE_FLAG, { pct: c.pct, ban: c.bridge_ban_pct }) }); } catch (e) { }
  }
  if ((cfgSrc === 'settings' || cfgSrc === 'derived') && c.band !== 'ok') { try { D.audit(me, 'axle_default_limit_warn', 'operations', op.code || '', { side: 'weigh', truck: op.truck, limit: c.limit, weight: c.weight, pct: c.pct, band: c.band, source: cfgSrc, note: cfgSrc === 'derived' ? 'الحد مشتق من عدد المحاور — تحذير بس' : 'الحد من الإعدادات — تحذير بس' }); } catch (e) { } }   // 2026-12-21: نفس القاعدة على الوزن
  if (c.band === 'block') {
    // 2026-12-21: warngate — off = نفس السلوك القديم (يرمي)، warn بيسجل وبيعدي.
    // قرار محمد ٢٥ ديسمبر ٢٠٢٦: كل بوابة ليها جدولها dz_<name>_warn — البوابة دي axleweigh (وزن الميزان)،
    // وكانت بتسجّل في جدول axleload فتحذيرات الوزن الفعلي تختلط بتحذيرات الحمولة المخططة وتضيّع الفرق.
    const _g2 = require('./warngate').gate('axleweigh', true, op.code || '', { side: 'weigh', truck: op.truck, limit: c.limit, weight: c.weight, pct: c.pct, limit_source: cfgSrc });
    try { D.audit(me, 'axle_overload_block', 'operations', op.code || '', { side: 'weigh', truck: op.truck, config: c.config, limit: c.limit, weight: c.weight, pct: c.pct }); } catch (e) { }
    if (cfgSrc === 'settings' || cfgSrc === 'derived') return Object.assign({}, c, { band: 'fine', limit_source: cfgSrc });   // 2026-12-21: حد افتراضي = تحذير مش رفض
    if (opts && opts.warn) { return Object.assign({}, c, { band: 'fine', limit_source: cfgSrc, would_block: true }); }   // 2026-12-25: التسجيل في warngate.gate — صف واحد لكل حدث
    throw bad(fill(MSG.BLOCK_WEIGH, { weight: c.weight, limit: c.limit, pct: c.pct, block: PARAMS.block_pct.value, allowed: c.limit_after_allowance }));
  }
  if (c.band !== 'ok') { try { D.audit(me, 'axle_overload_' + c.band, 'operations', op.code || '', { side: 'weigh', truck: op.truck, config: c.config, limit: c.limit, weight: c.weight, pct: c.pct }); } catch (e) { } }
  return cfgSrc === 'truck' ? c : Object.assign({}, c, { limit_source: cfgSrc });
}

const RULES = [
  'المحور المفرد الأمامي ٧ أطنان، والخلفي ١٣ طنًا، بشرط ٤ إطارات على كل منهما.',
  'المزدوج الضيق ٢٠ طنًا، بشرط ٤ إطارات على كل محور، والمسافة بين المحورين أقل من ٢ متر.',
  'محور المقطورة الأمامي المفرد ١٣ طنًا، بشرط ٤ إطارات.',
  'المحور الواسع ١٣ طنًا للمحور الواحد، بشرط ٤ إطارات على كل محور.',
  'المحور الثلاثي الضيق ٣٠ طنًا، بشرط ٤ إطارات على كل محور.',
];

// 2026-12-14: الوزن الفارغ تقدير من محمد (فرش 20 طن · قلاب 30 طن) لحد ما التوزيع الحقيقي يوصل
const TARE_EST = { flatbed: { tons: 20, source: 'تقدير محمد 2026-12-14', estimate: true }, tipper: { tons: 30, source: 'تقدير محمد 2026-12-14', estimate: true } };
function tareFor(row) {
  const txt = String(row.vehicle || '') + ' ' + String(row.title || '');
  const limit = Number(row.effective_tons != null ? row.effective_tons : row.printed_tons);
  if (!(limit >= 40)) return { tons: null, source: 'محتاج وزن فارغ من رخصة/فحص العربية', estimate: false };
  return /قلاب/.test(txt) ? TARE_EST.tipper : TARE_EST.flatbed;
}
function payloadFor(row) {
  const t = tareFor(row), axles = row.axles || [], limit = Number(row.effective_tons != null ? row.effective_tons : row.printed_tons);
  if (t.tons == null) return { payload_allowed: null, tare_tons: null, tare_source: t.source, tare_estimate: false, axle_payload: null, impossible: false };
  const sumAx = axles.reduce((a, b) => a + Number(b || 0), 0) || 1;
  const per = axles.map(a => Math.round((Number(a || 0) - t.tons * Number(a || 0) / sumAx) * 100) / 100);
  const allowed = Math.round(per.reduce((a, b) => a + Math.max(0, b), 0) * 100) / 100;
  return { payload_allowed: Math.max(0, allowed), tare_tons: t.tons, tare_source: t.source, tare_estimate: t.estimate, axle_payload: per, impossible: limit <= t.tons };
}

// عدّاد تغطية بيانات الأسطول (2026-12-15، طلب محمد): كام عربية من كام بياناتها كاملة للتحقق من الحد.
// يُحسب من القاعدة في كل نداء — يتحدّث وحده مع أي تعديل على كارت المركبة.
function coverage() {
  try {
    const q = (s) => D.db.prepare(s).get().c;
    const total = q("SELECT COUNT(*) c FROM trucks WHERE COALESCE(is_archived,0)=0");
    const cfg = q("SELECT COUNT(*) c FROM trucks WHERE COALESCE(is_archived,0)=0 AND axle_config IS NOT NULL AND axle_config <> ''");
    const gross = q("SELECT COUNT(*) c FROM trucks WHERE COALESCE(is_archived,0)=0 AND gross_kg > 0");
    const empty = q("SELECT COUNT(*) c FROM trucks WHERE COALESCE(is_archived,0)=0 AND empty_kg > 0");
    const ready = q("SELECT COUNT(*) c FROM trucks WHERE COALESCE(is_archived,0)=0 AND empty_kg > 0 AND ((axle_config IS NOT NULL AND axle_config <> '') OR gross_kg > 0)");
    const missing = Math.max(0, total - ready);
    return { total, with_axle_config: cfg, with_gross_kg: gross, with_empty_kg: empty, ready, missing, pct: total ? Math.round((ready / total) * 1000) / 10 : 0, at: D.now() };
  } catch (e) { return { total: 0, ready: 0, missing: 0, pct: 0, error: String(e && e.message || e).slice(0, 80) }; }
}

function meta() {
  applySettings();
  const _dl = defaultLimitTons();
  let _defTrucks = [];
  try { _defTrucks = D.db.prepare("SELECT code, head_plate, axles FROM trucks WHERE COALESCE(is_archived,0)=0 AND (axle_config IS NULL OR axle_config='')" + D.noTest('trucks') + " ORDER BY code LIMIT 500").all(); }
  catch (e) { try { _defTrucks = D.db.prepare("SELECT code, head_plate, axles FROM trucks WHERE (axle_config IS NULL OR axle_config='')" + D.noTest('trucks') + " ORDER BY code LIMIT 500").all(); } catch (e2) { _defTrucks = []; } }
  const _defList = _defTrucks.map(function (t) {
    const _c = defaultCfg(t);
    return { code: t.code, head_plate: t.head_plate || '', axles: t.axles == null || t.axles === '' ? null : Number(t.axles), limit_ton: _c ? _c.effective_tons : null, limit_source: _c ? _c.default_source : 'none', title: _c ? _c.title : 'عدد المحاور مش مسجل — مفيش حد' };
  });
  const params = Object.fromEntries(Object.entries(PARAMS).map(([k, v]) => [k, { value: v.value, source: v.source, read_at: v.read_at, note: v.note }]));
  return { overload_bridge_action: bridgeAction(), fine_base_mode: fineBaseMode(), default_limit_ton: _dl, trucks_using_default: _defList, trucks_using_default_count: _defList.length, trucks_using_default_no_limit: _defList.filter((x) => x.limit_source === 'none').length, default_limit_source: _dl ? 'settings' : 'derived', coverage: coverage(), configs: all().map(r => ({ code: r.code, seq: r.seq, title: r.title, vehicle: r.vehicle, axles: r.axles, count: r.axle_count, tons: r.printed_tons, effective: r.effective_tons, provisional: !!r.provisional, physical_axles: physicalAxles(r.axles), payload_allowed: payloadFor(r).payload_allowed, limit_after_allowance: Math.round((r.effective_tons != null ? r.effective_tons : r.printed_tons) * (1 + PARAMS.allow_pct.value / 100) * 100) / 100, tare_tons: payloadFor(r).tare_tons, tare_source: payloadFor(r).tare_source, tare_estimate: payloadFor(r).tare_estimate, axle_payload: payloadFor(r).axle_payload, impossible: payloadFor(r).impossible, sum: r.axle_sum, verified: !!r.verified, note: r.note })), ladder: LADDER, rules: RULES, source: 'ملحق (أ) — بيان الحمولات المسموح المرور بها على شبكة الطرق والكباري', source_url: SOURCE_URL, source_read_at: SOURCE_READ_AT, params };
}

async function route(ctx) {
  const { p, method, u, send, forbid, res, bad } = ctx;
  // 2026-12-30 (٢٧٩٠): النولون المكافئ للطن — رقم مرجعي استرشادي، مش بيغيّر أي سعر
  if (p && p[0] === 'axleload' && p[1] === 'ton-equivalent' && method === 'GET') {
    if (!u) { forbid('سجّل الدخول'); return true; }
    const url = new URL('http://x' + String((ctx.req && ctx.req.url) || ''));
    const freight = Number(url.searchParams.get('freight')), tons = Number(url.searchParams.get('tons'));
    if (!(freight > 0) || !(tons > 0)) { bad('محتاج النولون والحمولة بالأرقام'); return true; }
    send(res, 200, { freight, tons, per_ton: tonEquivalent(freight, tons), advisory: true, note: 'نولون مكافئ للطن — استرشادي للمقارنة، مش بيغيّر أي سعر' });
    return true;
  }
  if (!p || p[0] !== 'axle-configs' || method !== 'GET' || !u) return false;
  const READ = ['admin', 'executive', 'data', 'operations', 'sales', 'accountant', 'reviewer'];
  if (!READ.includes(u.role)) { forbid('هذه الشاشة ليست من صلاحيتك'); return true; }
  send(res, 200, meta());
  return true;
}

module.exports = { MSG, fill, BRIDGE_ACTION_KEY, BRIDGE_ACTIONS, bridgeAction, PARAMS, FINE_BASE, FINE_BASE_KEY, FINE_BASE_MODES, fineBaseMode, DECREE_907, DECREE_SETTING_KEY, decree, feeFromBrackets, tonEquivalent, assess, check, coverage, optionNames,  ensure, all, labels, resolve, ofTruck, check, gateOp, applySettings, defaultCfg, defaultLimitTons, derivedLimitTons, DERIVED_RULES, PARAM_KEYS, gateWeigh, meta, route, LADDER, RULES, seqText, SEED };
