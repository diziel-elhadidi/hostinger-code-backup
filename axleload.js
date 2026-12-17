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

// 2026-12-14 (مراجعة المصدر الرسمي): ثلاث بارامترات منفصلة، كل واحد بمصدره وتاريخ قراءته — مش أرقام مكتوبة في الكود
const SOURCE_URL = 'https://garb.gov.eg/PermissibleLoads.aspx';
const SOURCE_READ_AT = '2026-12-14';
const AXLE_UNITS = { 7: 1, 13: 1, 20: 2, 30: 3, 36: 4 };
const physicalAxles = (axles) => (axles || []).reduce((a, x) => a + (AXLE_UNITS[Number(x)] || 1), 0);
const PARAMS = {
  // القرار 907/2026: الزيادة بغرامة لحد 25% وبعدها منع (محمد كان طلب 30% يوم 15-12، واتعدلت لتطابق القرار).
  allow_pct: { value: 25, source: 'قرار وزير النقل 907 لسنة 2026 (الوقائع المصرية 280 تابع ب — 15-12-2026)', read_at: SOURCE_READ_AT, note: 'سماح فوق الحد القانوني — بغرامة' },
  grace_pct: { value: 5, source: 'قرار محمد 2026-12-15', read_at: SOURCE_READ_AT, note: 'سماح مجاني لحد 5% فوق الحد — بدون غرامة' },
  fine_egp_per_ton: { value: 35, source: 'قانون المرور — رسم تجاوز', read_at: SOURCE_READ_AT, note: 'شامل الضريبة — رقم واحد لكل الطرق والمحافظات' },
  block_pct: { value: 25, source: 'قرار وزير النقل 907 لسنة 2026 (الوقائع المصرية 280 تابع ب — 15-12-2026)', read_at: SOURCE_READ_AT, note: 'فوق السماح ده ممنوع (مش غرامة)' },
  susp_single_tons: { value: 4, source: SOURCE_URL, read_at: SOURCE_READ_AT, note: 'معلق فردة: زيادة مسموحة 4 طن' },
  susp_bogie_tons: { value: 6, source: SOURCE_URL, read_at: SOURCE_READ_AT, note: 'معلق جوز: زيادة مسموحة 6 طن' },
};

// أساس الغرامة إعداد في النظام (مش رقم مدفون): over_legal = من أول طن فوق الحد · over_grace = من أول طن فوق السماح المجاني
const FINE_BASE_KEY = 'fine_base_mode';
const FINE_BASE_MODES = ['over_legal', 'over_grace'];
// 2026-12-15 (قرار محمد): الأساس over_legal — كل طن فوق الحد. over_grace اتلغى ومش بيتقرا خلاص.
// 2026-12-15 (قرار محمد النهائي): الأساس over_legal — الغرامة على كل طن فوق الحد، وإعفاء كامل لو الزيادة ≤ ٥٪.
// الإعداد القديم fine_base_mode اتلغى ومش بيتقرا — مفيش إعدادين متعارضين في النظام.
function fineBaseMode() { return 'over_legal'; }
const FINE_BASE = 'over_legal';   // الافتراضي — القراءة الفعلية من الإعداد في كل حساب
const LADDER = [
  { band: 'ok', label: 'داخل الحد', note: 'مسموح' },
  { band: 'grace', label: 'زيادة لحد ' + PARAMS.grace_pct.value + '%', note: 'مسموح بدون غرامة' },
  { band: 'fine', label: 'زيادة من ' + PARAMS.grace_pct.value + '% لـ' + PARAMS.allow_pct.value + '%', note: 'مسموح بغرامة ' + PARAMS.fine_egp_per_ton.value + ' جنيه على كل طن' },
  { band: 'block', label: 'زيادة فوق ' + PARAMS.allow_pct.value + '%', note: 'ممنوع — مخالفة قانون المرور + منع من الكباري' },
];

const SEED = [
  ['A01', 1, 'محور أمامي مفرد 7 + محور خلفي مفرد 13', 'شاحنة قلاب (محورين)', [7, 13], 20, 1, ''],
  ['A02', 2, 'محور أمامي مفرد 7 + محور خلفي مزدوج ضيق 20', 'شاحنة قلاب (3 محاور)', [7, 20], 27, 1, ''],
  ['A03', 3, 'محور أمامي 7 + محور خلفي 13 + محور مقطورة 13', 'شاحنة + مقطورة (3 محاور)', [7, 13, 13], 33, 1, ''],
  ['A04', 4, 'محور أمامي 7 + 3 محاور خلفية 13', 'شاحنة/مقطورة (4 محاور)', [7, 13, 13, 13], 46, 1, ''],
  ['A05', 5, 'محور أمامي 7 + مزدوج ضيق 20 + محور مقطورة 13', 'تريلا (3 محاور)', [7, 20, 13], 40, 1, ''],
  ['A06', 6, 'محور أمامي 7 + مزدوج ضيق 20 + مزدوج ضيق 20', 'تريلا (3 محاور)', [7, 20, 20], 47, 1, ''],
  ['A07', 7, 'محور أمامي 7 + مزدوج ضيق 20 + محورين 13', 'تريلا (4 محاور)', [7, 20, 13, 13], 53, 1, ''],
  ['A08', 8, 'محور أمامي 7 + مزدوج ضيق 20 + محور ثلاثي ضيق 30', 'تريلا قلاب (3 محاور)', [7, 20, 30], 57, 1, 'مصحح 2026-12-14: الثلاثي الضيق 30 طن (garb.gov.eg) — المطبوع 57 = 7+20+30'],
  ['A09', 9, 'محور أمامي 7 + مزدوج ضيق 20 + محور ثلاثي ضيق 30', 'تريلا (3 محاور)', [7, 20, 30], 57, 1, 'مصحح 2026-12-14: الثلاثي الضيق 30 طن — المطبوع 57 = 7+20+30'],
  ['A10', 10, 'محور أمامي 7 + مزدوج ضيق 20 + رباعي 36', 'تريلا (4 محاور)', [7, 20, 36], 63, 1, ''],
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
function labels() { return all().map(r => r.code + ' · ' + r.printed_tons + ' طن'); }
// 2026-12-15: قايمة الاختيار في فورم الشاحنة بتتولد من نفس الجدول (مصدر واحد، مفيش قايمة موازية)
function optionNames() { try { ensure(); return all().map(r => r.code + ' — ' + r.title + ' (' + r.printed_tons + ' طن)'); } catch (e) { return []; } }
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
// وإعفاء كامل لو الزيادة ≤ ٥٪. الإعفاء مش شريحة بتتخصم: لو عدّى ٥٪ بيدفع على كل الزيادة.
// السقف ٢٥٪ (قرار ٩٠٧/٢٠٢٦) — فوقه منع، مش غرامة.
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
  // الأساس over_legal (قرار محمد): الغرامة على كل الزيادة من أول طن فوق الحد — الإعفاء حالة كاملة مش شريحة بتتخصم.
  const mode = 'over_legal';
  const fine_tons = band === 'fine' ? over_tons : 0;
  const fee_egp = band === 'fine' ? Math.round(fine_tons * feePerTon * 100) / 100 : 0;
  return { band, weight_kg: w, limit_kg: lim, grace_limit_kg, block_limit_kg, over_kg, over_pct, over_tons, grace_tons, fine_tons, fee_egp, fee_per_ton: feePerTon, fine_base: mode, grace_pct: gracePct, allow_pct: allowPct };
}

function check(cfg, weight, limitOverride, tareTonsOverride) {
  const cargoT = weight == null || weight === '' ? null : Number(weight);
  if (!cfg || cargoT == null || !isFinite(cargoT) || cargoT <= 0) return null;
  const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
  const limitT = Number(limitOverride != null && limitOverride > 0 ? limitOverride : (cfg.effective_tons != null ? cfg.effective_tons : cfg.printed_tons));
  if (!(limitT > 0)) return null;
  let tareT = tareTonsOverride != null && Number(tareTonsOverride) > 0 ? Number(tareTonsOverride) : null;
  if (tareT == null) { try { const p = payloadFor(cfg); tareT = p && p.tare_tons != null ? Number(p.tare_tons) : null; } catch (e) { tareT = null; } }
  const base = { config: cfg.code, verified: !!cfg.verified, provisional: !cfg.verified, limit: limitT, cargo_tons: r2(cargoT), tare_tons: tareT == null ? null : r2(tareT) };
  if (tareT == null) return Object.assign(base, { band: 'no_tare', gross_tons: null, fee_egp: 0, pct: null, msg: 'مفيش وزن فارغ للعربية — من غير الفارغ مش بنعرف الحمولة المسموحة. سجّل الوزن الفارغ.' });
  const grossT = r2(tareT + cargoT);
  const a = assess(Math.round(grossT * 1000), Math.round(limitT * 1000));
  const msg = a.band === 'ok' ? 'داخل الحد القانوني (' + limitT + ' طن إجمالي، الحمولة المسموحة ' + r2(limitT - tareT) + ' طن)'
    : a.band === 'grace' ? 'زيادة ' + a.over_pct + '% عن الحد (' + limitT + ' طن) — لحد ' + a.grace_pct + '% مسموح بدون غرامة'
      : a.band === 'fine' ? 'زيادة ' + a.over_pct + '% عن الحد (' + limitT + ' طن) — الغرامة ' + a.fee_egp + ' جنيه (' + a.over_tons + ' طن × ' + a.fee_per_ton + ')'
        : 'زيادة ' + a.over_pct + '% عن الحد (' + limitT + ' طن) — فوق السقف المسموح (' + a.allow_pct + '%): ممنوع التحرك، قلّل الحمولة أو غيّر العربية';
  return Object.assign(base, {
    band: a.band, gross_tons: grossT, pct: a.over_pct,
    grace_limit: r2(limitT * (1 + a.grace_pct / 100)), limit_after_allowance: r2(limitT * (1 + a.allow_pct / 100)), block_limit: r2(limitT * (1 + a.allow_pct / 100)),
    allow_pct: a.allow_pct, grace_pct: a.grace_pct, weight: grossT,
    excess_over_legal: r2(a.over_kg / 1000), excess_over_grace: r2((a.over_kg - (a.grace_limit_kg - a.limit_kg)) / 1000),
    fine_base: a.fine_tons, fine_base_kind: a.fine_base, fee_egp: a.fee_egp, fee_per_ton: a.fee_per_ton,
    net_payload: r2(limitT - tareT), msg: msg + (cfg.verified ? '' : ' (الحد مؤقت — تعارض في المصدر لحد ما يتأكد)')
  });
}

function gateOp(full, u, bad) {
  if (!full || !full.truck) return null;
  const cfg = ofTruck(full.truck); if (!cfg) return null;
  const _tk = (() => { try { return D.getRow('trucks', String(full.truck)); } catch (e) { return null; } })();
  // الحد الإجمالي من الرخصة (كجم ← طن). payload_tons حمولة مش حد إجمالي — مينفعش تتحط مكان الحد.
  const _pl = _tk && Number(_tk.gross_kg) > 0 ? Number(_tk.gross_kg) / 1000 : null;
  const _tare = _tk && Number(_tk.empty_kg) > 0 ? Number(_tk.empty_kg) / 1000 : null;
  const w = full.tons != null && full.tons !== '' ? full.tons : full.load_weight;
  const c = check(cfg, w, _pl, _tare); if (!c) return null;
  const who = (u && u.username) || 'system';
  if (c.band === 'block') {
    try { D.audit(who, 'axle_overload_block', 'operations', full.code || '', { truck: full.truck, config: c.config, limit: c.limit, weight: c.weight, pct: c.pct }); } catch (e) { }
    throw bad('الحمولة فوق الحد القانوني بأكثر من ' + PARAMS.block_pct.value + '%: الوزن ' + c.weight + ' طن والحد ' + c.limit + ' طن والمسموح ' + c.limit_after_allowance + ' طن (' + c.pct + '%). العربية بتتوقف قبل التحرك — فوق ' + PARAMS.block_pct.value + '% دراسة فنية + ضريبة قيمة مضافة على الزيادة + عقوبة تأديبية.');
  }
  if (c.band !== 'ok') { try { D.audit(who, 'axle_overload_' + c.band, 'operations', full.code || '', { truck: full.truck, config: c.config, limit: c.limit, weight: c.weight, pct: c.pct }); } catch (e) { } }
  return c;
}

function gateWeigh(op, weight, me, bad) {
  if (!op || !op.truck) return null;
  const cfg = ofTruck(op.truck); if (!cfg) return null;
  const _tk = (() => { try { return D.getRow('trucks', String(op.truck)); } catch (e) { return null; } })();
  const _pl = _tk && Number(_tk.gross_kg) > 0 ? Number(_tk.gross_kg) / 1000 : null;
  const _tare = _tk && Number(_tk.empty_kg) > 0 ? Number(_tk.empty_kg) / 1000 : null;
  const c = check(cfg, weight, _pl, _tare); if (!c) return null;
  if (c.band === 'block') {
    try { D.audit(me, 'axle_overload_block', 'operations', op.code || '', { side: 'weigh', truck: op.truck, config: c.config, limit: c.limit, weight: c.weight, pct: c.pct }); } catch (e) { }
    throw bad('وزن ' + c.weight + ' طن فوق الحد القانوني للعربية (' + c.limit + ' طن) بـ' + c.pct + '% — فوق ' + PARAMS.block_pct.value + '% ممنوع التحميل. نزّل الوزن لحد ' + c.limit_after_allowance + ' طن أو غيّر العربية.');
  }
  if (c.band !== 'ok') { try { D.audit(me, 'axle_overload_' + c.band, 'operations', op.code || '', { side: 'weigh', truck: op.truck, config: c.config, limit: c.limit, weight: c.weight, pct: c.pct }); } catch (e) { } }
  return c;
}

const RULES = [
  'المحور المفرد الأمامي 7 طن، والخلفي 13 طن، بشرط 4 إطارات على كل منهما.',
  'المزدوج الضيق 20 طن، بشرط 4 إطارات على كل محور، والمسافة بين المحورين أقل من 2 متر.',
  'محور المقطورة الأمامي المفرد 13 طن، بشرط 4 إطارات.',
  'المحور الواسع 13 طن للمحور الواحد، بشرط 4 إطارات على كل محور.',
  'المحور الثلاثي الضيق 30 طن، بشرط 4 إطارات على كل محور.',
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
// بيتحسب من القاعدة في كل نداء — بيتحدّث لوحده مع أي تعديل على كارت العربية.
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
  const params = Object.fromEntries(Object.entries(PARAMS).map(([k, v]) => [k, { value: v.value, source: v.source, read_at: v.read_at, note: v.note }]));
  return { fine_base_mode: fineBaseMode(), coverage: coverage(), configs: all().map(r => ({ code: r.code, seq: r.seq, title: r.title, vehicle: r.vehicle, axles: r.axles, count: r.axle_count, tons: r.printed_tons, effective: r.effective_tons, provisional: !!r.provisional, physical_axles: physicalAxles(r.axles), payload_allowed: payloadFor(r).payload_allowed, limit_after_allowance: Math.round((r.effective_tons != null ? r.effective_tons : r.printed_tons) * (1 + PARAMS.allow_pct.value / 100) * 100) / 100, tare_tons: payloadFor(r).tare_tons, tare_source: payloadFor(r).tare_source, tare_estimate: payloadFor(r).tare_estimate, axle_payload: payloadFor(r).axle_payload, impossible: payloadFor(r).impossible, sum: r.axle_sum, verified: !!r.verified, note: r.note })), ladder: LADDER, rules: RULES, source: 'ملحق (أ) — بيان الحمولات المسموح المرور بها على شبكة الطرق والكباري', source_url: SOURCE_URL, source_read_at: SOURCE_READ_AT, params };
}

async function route(ctx) {
  const { p, method, u, send, forbid, res, bad, readBody, req } = ctx;
  if (!p || p[0] !== 'axle-configs' || !u) return false;
  const READ = ['admin', 'executive', 'data', 'operations', 'sales', 'accountant', 'reviewer'];
  // بند 38 (قرار محمد 2026-12-17): مفيش محور حده صفر. الحفظ بيترفض لو أي محور صفر أو فاضي،
  // أو الحد المطبوع مش رقم أكبر من صفر — فالطلب بيبقى مستحيل يدخل النظام بحد صفر من الأصل.
  if (method === 'POST' && p[1]) {
    if (!['admin', 'executive'].includes(String(u.role || ''))) { throw forbid('تعديل جدول الحمولات القانونية للإدارة بس'); return true; }
    const code = String(p[1]).trim().toUpperCase();
    const row = D.db.prepare('SELECT * FROM axle_configs WHERE code=?').get(code);
    if (!row) { throw bad('تكوين المحاور ' + code + ' مش موجود'); return true; }
    const b = await readBody(req);
    const axles = Array.isArray(b && b.axles) ? b.axles.map((x) => Number(x)) : null;
    if (!axles || !axles.length) { throw bad('لازم محور واحد على الأقل'); return true; }
    const zero = axles.findIndex((x) => !isFinite(x) || x <= 0);
    if (zero >= 0) { throw bad('المحور رقم ' + (zero + 1) + ' قيمته صفر أو فاضية — كل محور لازم حد قانوني أكبر من صفر. الحفظ اترفض.'); return true; }
    const tons = Number(b && b.printed_tons);
    if (!isFinite(tons) || tons <= 0) { throw bad('الحد المطبوع للتكوين لازم رقم أكبر من صفر — الحفظ اترفض.'); return true; }
    const sum = axles.reduce((a, x) => a + x, 0);
    const title = String((b && b.title) || row.title || '').slice(0, 200);
    const vehicle = String((b && b.vehicle) || row.vehicle || '').slice(0, 120);
    D.tx(() => {
      D.db.prepare('UPDATE axle_configs SET axles_json=?, axle_count=?, printed_tons=?, axle_sum=?, title=?, vehicle=?, verified=1, updated_at=? WHERE code=?')
        .run(JSON.stringify(axles), axles.length, tons, sum, title, vehicle, D.now(), code);
      D.audit(u.username, 'axle_config_save', 'axle_configs', code, { axles: axles, printed_tons: tons, axle_sum: sum });
    });
    _cache = null;
    send(res, 200, { ok: true, code: code, axles: axles, printed_tons: tons, axle_sum: sum });
    return true;
  }
  if (method !== 'GET') return false;
  if (!READ.includes(u.role)) { forbid('الشاشة دي مش من صلاحيتك'); return true; }
  send(res, 200, meta());
  return true;
}

module.exports = { PARAMS, FINE_BASE, FINE_BASE_KEY, FINE_BASE_MODES, fineBaseMode, assess, check, coverage, optionNames,  ensure, all, labels, resolve, ofTruck, check, gateOp, gateWeigh, meta, route, LADDER, RULES, seqText, SEED };
