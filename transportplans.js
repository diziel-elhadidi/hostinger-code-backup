'use strict';
// transportplans.js — موديول «خطة النقل» (UJ-PLAN-1 .. UJ-PLAN-18.3)
// ---------------------------------------------------------------------------
// خطة نقل = وصفة نقلة محفوظة في حساب العميل: من/إلى + بضاعة + نوع عربية + حمولة + تكرار.
//   بتتسعّر فورًا (من محرك التسعير الموجود pricing.js)، بتتحول لطلب بضغطة، وبتتقفل أول ما تُستخدم.
//   وملهاش نسخة موازية من أي حاجة موجودة: التسعير من pricing.js، حدود الحمولة من truckcap/axleload،
//   أسعار السوق من price_log (pricelog.js)، العقود من client_contracts، والطلبات من offers.
//
// الموديول مستقل: كل التبعيات بتتحقن (db / now / audit / pricing / truckcap / axleload / settings / insertOffer)
// عشان الاختبارات تشتغل من غير سيرفر ومن غير قاعدة حقيقية (زي planproof.js).
//
// الراوتات: /api/portal/plans/* — بتتسجل في portal.js بسطر واحد، ونفس نمط reqquote.js.

const crypto = require('node:crypto');
const RT = require('./reftariff');   // UJ-REF-TARIFF: تعريفة مرادكو المعتمدة (١١ وجهة · فرش ٣٠ طن من الصالحية الجديدة)

const FREQ = ['مرة واحدة', 'كل أسبوع', 'كل أسبوعين', 'كل شهر'];
const STATUS = { DRAFT: 'مسودة', PRICED: 'متسعّرة', APPROVED: 'معتمدة', ACTIVE: 'شغالة', USED: 'مستخدمة', LOCKED: 'مقفلة', SUPERSEDED: 'مستبدلة', CANCELLED: 'ملغاة' };
const ALERT_KINDS = ['سعر', 'موعد', 'تصريح', 'حمولة', 'مادة'];
const PERMIT_REQS = ['مطلوب تصريح نقل', 'مطلوب تصريح ميناء', 'مطلوب تصريح مصنع'];
const REMIND_DAYS = 3;        // تنبيه قبل موعد الخطة المتكررة بكام يوم
const PRICE_ALERT_PCT = 10;   // نسبة تغيّر سعر الخط اللي تستاهل تنبيه
const DEFAULT_BANNED = [
  'مواد قابلة للاشتعال (بنزين / سولار / مذيبات)',
  'أسطوانات غاز',
  'مواد كيميائية وأحماض',
  'مواد مشعة',
  'أسلحة وذخيرة',
  'أدوية ومخدرات بدون تصريح وزارة الصحة',
  'حيوانات حية بدون تصريح بيطري',
];
const MAX_PLANS = 60;         // سقف الخطط في الحساب الواحد
const TOL = 0.5;              // تسامح المقارنة بالطن

const r2 = (x) => Math.round((Number(x || 0) + Number.EPSILON) * 100) / 100;
const norm = (s) => String(s == null ? '' : s).trim().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ');
const isoDay = (d) => String(d || '').slice(0, 10);
const addDays = (day, n) => { const d = new Date(isoDay(day) + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + (n || 0)); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((Date.parse(isoDay(b) + 'T00:00:00Z') - Date.parse(isoDay(a) + 'T00:00:00Z')) / 86400000);
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

const SEED_TEMPLATES = [
  { cargo_type: 'جاف', name: 'بضاعة جافة — تريلا ستارة', fields: { truck_type: 'تريلا ستارة', tons: 30, notes: 'تحميل وتفريغ على مسؤولية العميل' } },
  { cargo_type: 'مبردة', name: 'بضاعة مبردة — تريلا مبردة', fields: { truck_type: 'تريلا مبردة', tons: 20, notes: 'لازم درجة الحرارة المطلوبة قبل التحميل' } },
  { cargo_type: 'مجمد', name: 'بضاعة مجمدة — تريلا مبردة', fields: { truck_type: 'تريلا مبردة', tons: 18, notes: 'تسجيل درجة الحرارة طول الطريق' } },
  { cargo_type: 'حاويات', name: 'حاوية 40 قدم — تريلا حاويات', fields: { truck_type: 'تريلا حاويات', tons: 28, notes: 'رقم الحاوية والختم قبل التحرك' } },
  { cargo_type: 'عامة', name: 'نقلة عامة — جامبو', fields: { truck_type: 'جامبو', tons: 4 } },
];

function create(opts) {
  const o = opts || {};
  const db = o.db;
  if (!db) throw new Error('transportplans: db مطلوب');
  const now = typeof o.now === 'function' ? o.now : () => new Date().toISOString();
  const audit = typeof o.audit === 'function' ? o.audit : () => {};
  const settingsOf = typeof o.settings === 'function' ? o.settings : () => ({});
  const insertOffer = typeof o.insertOffer === 'function' ? o.insertOffer : null;
  const guardFn = typeof o.guard === 'function' ? o.guard : null;   // بوابة محقونة (حَمالات اختبار على قاعدة تانية)

  // تبعيات النظام الحقيقي — بتتحمّل كسولًا عشان الاختبارات متحتاجش السيرفر
  const dep = (name) => {
    if (o[name]) return o[name];
    try { return require('./' + name); } catch (e) { return null; }
  };
  const pricing = () => dep('pricing');
  const truckcap = () => dep('truckcap');

  // ---------- الجداول ----------
  function ensure() {
    db.exec(`CREATE TABLE IF NOT EXISTS transport_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      party_code TEXT NOT NULL,
      name TEXT,
      from_place TEXT NOT NULL, to_place TEXT NOT NULL,
      cargo_type TEXT, cargo TEXT,
      truck_type TEXT, tons REAL, pallets INTEGER, trucks_count INTEGER DEFAULT 1,
      frequency TEXT NOT NULL DEFAULT 'مرة واحدة',
      next_date TEXT, end_date TEXT,
      permit_req TEXT, permit_exp TEXT,
      notes TEXT,
      status TEXT NOT NULL,
      est_price REAL, est_per_ton REAL, est_km REAL, est_cur TEXT, est_at TEXT, est_note TEXT,
      indicative_min INTEGER, indicative_max INTEGER,
      share_token TEXT UNIQUE,
      locked INTEGER NOT NULL DEFAULT 0,
      qty_total REAL, qty_trips INTEGER,
      contractor_party TEXT, contractor_locked INTEGER NOT NULL DEFAULT 0,
      approved_at TEXT, approved_by TEXT, approved_price REAL, activated_at TEXT,
      paused INTEGER NOT NULL DEFAULT 0, paused_at TEXT, paused_by TEXT, pause_reason TEXT, resumed_at TEXT,
      version INTEGER NOT NULL DEFAULT 1, root_id INTEGER, superseded_by INTEGER,
      parent_id INTEGER,
      template_id INTEGER,
      created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS ix_tp_party ON transport_plans(party_code)');
    // UJ-PLAN-20: CREATE TABLE IF NOT EXISTS ما بيضيفش أعمدة لجدول موجود — الجدول اللي اتولد على
    // نسخة أقدم من الموديول كان يفضل ناقص (est_* · permit_* · share_token · parent_id …) وأي قراءة
    // تفشل بـ«no such column». هنا بنقارن الأعمدة الفعلية بالمطلوبة ونضيف الناقص بـALTER.
    try {
      const want = [
        ['name', 'TEXT'], ['cargo_type', 'TEXT'], ['cargo', 'TEXT'], ['truck_type', 'TEXT'], ['tons', 'REAL'],
        ['pallets', 'INTEGER'], ['trucks_count', 'INTEGER DEFAULT 1'], ['frequency', "TEXT NOT NULL DEFAULT 'مرة واحدة'"],
        ['next_date', 'TEXT'], ['end_date', 'TEXT'], ['permit_req', 'TEXT'], ['permit_exp', 'TEXT'], ['notes', 'TEXT'],
        ['est_price', 'REAL'], ['est_per_ton', 'REAL'], ['est_km', 'REAL'], ['est_cur', 'TEXT'], ['est_at', 'TEXT'], ['est_note', 'TEXT'],
        ['indicative_min', 'INTEGER'], ['indicative_max', 'INTEGER'],
        ['share_token', 'TEXT'], ['locked', 'INTEGER NOT NULL DEFAULT 0'], ['parent_id', 'INTEGER'], ['template_id', 'INTEGER'], ['created_by', 'TEXT'],
        // CLIENT-TRANSPORT-PLAN-ENTITY: الكمية الإجمالية والنقلات والمقاول (تحديد ديزل)
        ['qty_total', 'REAL'], ['qty_trips', 'INTEGER'], ['contractor_party', 'TEXT'], ['contractor_locked', 'INTEGER NOT NULL DEFAULT 0'],
        // CLIENT-TRANSPORT-PLAN-APPROVAL: اعتماد السعر ووقت التشغيل
        ['approved_at', 'TEXT'], ['approved_by', 'TEXT'], ['approved_price', 'REAL'], ['activated_at', 'TEXT'],
        // CLIENT-TRANSPORT-PLAN-PAUSE-RESUME: إيقاف مؤقت واستئناف
        ['paused', 'INTEGER NOT NULL DEFAULT 0'], ['paused_at', 'TEXT'], ['paused_by', 'TEXT'], ['pause_reason', 'TEXT'], ['resumed_at', 'TEXT'],
        // CLIENT-TRANSPORT-PLAN-VERSIONING: سلسلة الإصدارات
        ['version', 'INTEGER NOT NULL DEFAULT 1'], ['root_id', 'INTEGER'], ['superseded_by', 'INTEGER'],
      ];
      const have = new Set(db.prepare("SELECT name FROM pragma_table_info('transport_plans')").all().map((r) => r.name));
      const added = [];
      for (const pair of want) { if (!have.has(pair[0])) { db.exec('ALTER TABLE transport_plans ADD COLUMN ' + pair[0] + ' ' + pair[1]); added.push(pair[0]); } }
      if (added.length) { try { audit('system', 'transport_plans_alter', 'transport_plans', null, { added }); } catch (e) { /* التدقيق اختياري */ } }
      // UNIQUE ما ينفعش يتضاف بـALTER — فالفريد على share_token بيتعمل كـindex
      db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_tp_share ON transport_plans(share_token)');
    } catch (e) { /* الجدول اتولد كامل دلوقتي — مفيش ناقص */ }
    db.exec('CREATE INDEX IF NOT EXISTS ix_tp_next ON transport_plans(next_date)');
    db.exec(`CREATE TABLE IF NOT EXISTS transport_plan_uses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL, offer TEXT, contract INTEGER,
      price REAL, cur TEXT, at TEXT NOT NULL, by TEXT
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS ix_tpu_plan ON transport_plan_uses(plan_id)');
    db.exec(`CREATE TABLE IF NOT EXISTS transport_plan_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL, kind TEXT NOT NULL, level TEXT NOT NULL DEFAULT 'تحذير',
      text TEXT NOT NULL, at TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0, ref TEXT
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS ix_tpa_plan ON transport_plan_alerts(plan_id)');
    db.exec(`CREATE TABLE IF NOT EXISTS transport_plan_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cargo_type TEXT NOT NULL, name TEXT NOT NULL, fields TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, UNIQUE(cargo_type, name)
    )`);
    // CLIENT-TRANSPORT-PLAN-ENTITY: الجدول الزمني (بيكتبه العميل) وجدول السداد (بتكتبه ديزل)
    db.exec(`CREATE TABLE IF NOT EXISTS transport_plan_timeline (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL, seq INTEGER NOT NULL,
      from_date TEXT NOT NULL, to_date TEXT NOT NULL,
      trucks INTEGER NOT NULL DEFAULT 1, note TEXT,
      created_by TEXT, created_at TEXT NOT NULL
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS ix_tptl_plan ON transport_plan_timeline(plan_id)');
    db.exec(`CREATE TABLE IF NOT EXISTS transport_plan_schedule (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL, seq INTEGER NOT NULL,
      due_date TEXT NOT NULL, amount REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP',
      method TEXT, status TEXT NOT NULL DEFAULT 'مجدول', note TEXT,
      paid_at TEXT, created_by TEXT, created_at TEXT NOT NULL
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS ix_tpsc_plan ON transport_plan_schedule(plan_id)');
    // كل طلب مسجل تحت خطته (UJ-PLAN-14): عمود على offers نفسه — مفيش جدول ربط موازي
    try {
      const cols = db.prepare("SELECT name FROM pragma_table_info('offers')").all().map((r) => r.name);
      if (cols.length && !cols.includes('plan_id')) db.exec('ALTER TABLE offers ADD COLUMN plan_id INTEGER');
    } catch (e) { /* offers لسه مش موجود في اختبار مستقل */ }
    try { seedTemplates(); } catch (e) { /* القوالب تتزرع بعدين */ }
  }

  // ---------- قوائم المنسدلات (UJ-PLAN-3) ----------
  function lists() {
    const S = settingsOf() || {};
    const L = (S.lists && typeof S.lists === 'object' ? S.lists : {}) || {};
    let cargoTypes = [];
    try { cargoTypes = db.prepare('SELECT code, name_ar AS name FROM cargo_types WHERE active=1 ORDER BY sort, code').all().map((r) => r.name); } catch (e) { cargoTypes = []; }
    return {
      cargo_types: cargoTypes.length ? cargoTypes : ['جاف', 'مبردة', 'مجمد', 'حاويات', 'عامة'],
      truck_types: Array.isArray(L.truck_types) ? L.truck_types : ['تريلا ستارة', 'تريلا فرش (سطحة)', 'تريلا مبردة', 'تريلا حاويات', 'جامبو', 'فرداني', 'دينا'],
      frequency: FREQ.slice(),
      permit_options: Array.isArray(L.permit_options) ? L.permit_options : ['لا تصاريح'].concat(PERMIT_REQS),
      banned_materials: bannedList(),
    };
  }

  // زرع القايمة في الإعدادات — **مقفول بمفتاح** لحد ما محمد يوافق على القايمة (قرار main 2026-12-20).
  // مفيش أي نداء ليها في التشغيل التلقائي: اللي بيشغّلها لازم يفتح plan_banned_seed بنفسه.
  function seedBanned(by) {
    const S = settingsOf() || {};
    if (S.plan_banned_seed !== true) return { ok: false, reason: 'المفتاح plan_banned_seed مقفول — مفيش زرع قبل موافقة محمد على القايمة' };
    if (Array.isArray(S.banned_materials) && S.banned_materials.length) return { ok: true, already: true, list: S.banned_materials.slice() };
    const save = typeof o.saveSetting === 'function' ? o.saveSetting : null;
    if (!save) return { ok: false, reason: 'مفيش دالة حفظ إعدادات' };
    save('banned_materials', DEFAULT_BANNED.slice(), by || 'النظام');
    save('plan_banned_seed', false, by || 'النظام');   // يتقفل بعد الزرع مرة واحدة — تعديل القايمة بعد كده يدوي
    audit(by || null, 'plan_banned_seed', 'settings', 'banned_materials', { count: DEFAULT_BANNED.length });
    return { ok: true, seeded: DEFAULT_BANNED.slice() };
  }

  function bannedList() {
    const S = settingsOf() || {};
    const v = S.banned_materials;
    return Array.isArray(v) && v.length ? v.map(String) : DEFAULT_BANNED.slice();
  }

  // ---------- التسعير التقديري (UJ-PLAN-4) ----------
  function estimate(input) {
    const p = pricing();
    if (!p) return { price: null, note: 'محرك التسعير غير متاح' };
    let cfg;
    try { cfg = p.get(); } catch (e) { return { price: null, note: 'إعدادات التسعير غير متاحة' }; }
    if (!cfg || cfg.enabled === false) return { price: null, note: 'التسعير مقفول حاليًا' };
    // UJ-REF-TARIFF: الـ١١ وجهة بتاعة تعريفة مرادكو (فرش ٣٠ طن من الصالحية الجديدة) ليها سعر معتمد ثابت —
    // سعر العرض زي ما هو، ومعه استرشادي −١٥٪/+١٥٪ (قرار محمد 2026-12-22). أي حالة تانية تحت بتفضل على المحرك.
    const _rt = RT.forEstimate(input);
    if (_rt) return { price: r2(_rt.price), per_ton: r2(_rt.price / _rt.tons), km: _rt.km, cur: 'EGP', on_request: false,
      note: _rt.note, indicative_min: _rt.indicative_min, indicative_max: _rt.indicative_max, tariff: true, tariff_to: _rt.to };
    let q;
    try { q = p.quote(cfg, { from: input.from_place, to: input.to_place, tons: input.tons, truck_type: input.truck_type || undefined }, (m) => { throw new Error(m); }); } catch (e) { return { price: null, note: String((e && e.message) || e) }; }
    if (q && q.on_request) return { price: null, note: 'السعر بعد معاينة الحمولة والطريق — اطلب عرض سعر' };   // نوع عربيته بيتسعّر بالمعاينة (pricing: mode=ask)
    if (!q || !(q.price > 0)) return { price: null, note: 'مش قادر أسعّر الخط ده — اطلب عرض سعر' };
    return { price: r2(q.price), per_ton: q.per_ton != null ? r2(q.per_ton) : null, km: q.km != null ? r2(q.km) : null, cur: 'EGP', on_request: !!q.on_request, note: q.note || null };
  }

  // ---------- الحفظ والقراءة ----------
  const COLS = 'id,party_code,name,from_place,to_place,cargo_type,cargo,truck_type,tons,pallets,trucks_count,frequency,next_date,end_date,permit_req,permit_exp,notes,status,est_price,est_per_ton,est_km,est_cur,est_at,est_note,indicative_min,indicative_max,share_token,locked,qty_total,qty_trips,contractor_party,contractor_locked,approved_at,approved_by,approved_price,activated_at,paused,paused_at,paused_by,pause_reason,resumed_at,version,root_id,superseded_by,parent_id,template_id,created_by,created_at,updated_at';

  function rowOf(party, id) {
    return db.prepare(`SELECT ${COLS} FROM transport_plans WHERE id=? AND party_code=?`).get(Math.trunc(+id), String(party)) || null;
  }

  function usesOf(planId) {
    try { return db.prepare('SELECT * FROM transport_plan_uses WHERE plan_id=? ORDER BY id').all(planId); } catch (e) { return []; }
  }

  function alertsOf(planId, onlyOpen) {
    try { return db.prepare('SELECT * FROM transport_plan_alerts WHERE plan_id=?' + (onlyOpen ? ' AND seen=0' : '') + ' ORDER BY id DESC LIMIT 40').all(planId); } catch (e) { return []; }
  }

  // ---------- CLIENT-TRANSPORT-PLAN-ENTITY: الجدول الزمني وجدول السداد والعدّاد ----------
  function timelineOf(planId) {
    try { return db.prepare('SELECT id,seq,from_date,to_date,trucks,note FROM transport_plan_timeline WHERE plan_id=? ORDER BY seq,id').all(planId); } catch (e) { return []; }
  }

  function scheduleOf(planId) {
    try { return db.prepare('SELECT id,seq,due_date,amount,cur,method,status,note,paid_at FROM transport_plan_schedule WHERE plan_id=? ORDER BY seq,id').all(planId); } catch (e) { return []; }
  }

  // عدّاد الكمية: المنقول من طلبات الخطة نفسها (offers.plan_id) — مفيش جدول عدّاد موازي
  const OFFER_DONE = ['منفذ', 'تم التسليم', 'مسلم', 'مكتمل'];
  const OFFER_DEAD = ['ملغي', 'ملغاة', 'ملغى', 'مرفوض'];
  function meterOf(r) {
    let rows = [];
    try { rows = db.prepare('SELECT code,tons,status FROM offers WHERE plan_id=?').all(r.id); } catch (e) { rows = []; }
    let done = 0, open = 0, trips = 0;
    for (const o of rows) {
      const st = String(o.status || '').trim();
      if (OFFER_DEAD.includes(st)) continue;
      const t = Number(o.tons) || 0;
      trips += 1;
      if (OFFER_DONE.includes(st)) done += t; else open += t;
    }
    const total = r.qty_total == null ? null : +r.qty_total;
    const used = r2(done + open);
    return {
      qty_total: total, qty_done: r2(done), qty_open: r2(open), qty_used: used,
      qty_remaining: total == null ? null : r2(Math.max(0, total - used)),
      pct: total ? Math.min(100, Math.round((used / total) * 100)) : null,
      trips_done: trips, trips_total: r.qty_trips == null ? null : +r.qty_trips,
    };
  }

  function addTimeline(party, id, input, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    if (r.status === STATUS.CANCELLED) { const e = new Error('الخطة ملغاة'); e.status = 409; throw e; }
    const b = input || {};
    const from = isoDay(b.from_date), to = isoDay(b.to_date || b.from_date);
    if (!isDay(from) || !isDay(to)) { const e = new Error('الجدول الزمني محتاج تواريخ بصيغة YYYY-MM-DD'); e.status = 400; throw e; }
    if (to < from) { const e = new Error('نهاية الشريحة الزمنية قبل بدايتها'); e.status = 400; throw e; }
    const trucks = Math.trunc(Number(b.trucks) || 0);
    if (trucks < 1) { const e = new Error('عدد عربيات الشريحة لازم ١ على الأقل'); e.status = 400; throw e; }
    const seq = (db.prepare('SELECT COALESCE(MAX(seq),0) s FROM transport_plan_timeline WHERE plan_id=?').get(r.id).s || 0) + 1;
    db.prepare('INSERT INTO transport_plan_timeline (plan_id,seq,from_date,to_date,trucks,note,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(r.id, seq, from, to, trucks, String(b.note || '').trim().slice(0, 200) || null, by || null, now());
    audit(by || null, 'plan_timeline_add', 'transport_plans', String(r.id), { seq, from, to, trucks });
    return { ok: true, plan: view(rowOf(party, r.id), true) };
  }

  // جدول السداد بتكتبه ديزل (admin) — العميل بيقراه بس
  function setSchedule(party, id, rows, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    const list = Array.isArray(rows) ? rows : [];
    const at = now();
    const clean2 = [];
    list.forEach((x, i) => {
      const due = isoDay(x && x.due_date);
      const amount = Number(x && x.amount);
      if (!isDay(due)) { const e = new Error('صف السداد ' + (i + 1) + ': تاريخ الاستحقاق مطلوب YYYY-MM-DD'); e.status = 400; throw e; }
      if (!isFinite(amount) || amount <= 0) { const e = new Error('صف السداد ' + (i + 1) + ': المبلغ لازم أكبر من صفر'); e.status = 400; throw e; }
      clean2.push({ due, amount: r2(amount), cur: String((x && x.cur) || r.est_cur || 'EGP').slice(0, 8), method: String((x && x.method) || '').trim().slice(0, 40) || null, note: String((x && x.note) || '').trim().slice(0, 200) || null });
    });
    db.prepare('DELETE FROM transport_plan_schedule WHERE plan_id=?').run(r.id);
    clean2.forEach((x, i) => db.prepare('INSERT INTO transport_plan_schedule (plan_id,seq,due_date,amount,cur,method,status,note,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(r.id, i + 1, x.due, x.amount, x.cur, x.method, 'مجدول', x.note, by || null, at));
    audit(by || null, 'plan_schedule_set', 'transport_plans', String(r.id), { rows: clean2.length });
    return { ok: true, schedule: scheduleOf(r.id) };
  }

  // المقاول: بتحدده ديزل، ويتقفل بعد أول تحديد — تغييره بيحتاج إصدار جديد
  function setContractor(party, id, contractor, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    if (r.contractor_locked) return { ok: false, status: 409, error: 'المقاول اتقفل بعد أول تحديد — التغيير بيحتاج إصدار جديد للخطة' };
    const c = String(contractor || '').trim().slice(0, 60);
    if (!c) { const e = new Error('كود المقاول مطلوب'); e.status = 400; throw e; }
    db.prepare('UPDATE transport_plans SET contractor_party=?, contractor_locked=1, updated_at=? WHERE id=? AND party_code=?').run(c, now(), r.id, String(party));
    audit(by || null, 'plan_contractor', 'transport_plans', String(r.id), { contractor: c });
    return { ok: true, plan: view(rowOf(party, r.id), true) };
  }

  // CLIENT-TRANSPORT-PLAN-APPROVAL: الخطة الكمية (اللي فيها كمية إجمالية) هي اللي بتحتاج اعتماد
  function isStanding(r) { return !!r && r.qty_total != null && Number(r.qty_total) > 0; }
  const CAN_ORDER_STATUS = [STATUS.DRAFT, STATUS.PRICED, STATUS.APPROVED, STATUS.ACTIVE];

  function view(r, withAlerts) {
    if (!r) return null;
    const uses = usesOf(r.id);
    const out = {
      id: r.id, name: r.name || '', from_place: r.from_place, to_place: r.to_place,
      cargo_type: r.cargo_type || '', cargo: r.cargo || '', truck_type: r.truck_type || '',
      tons: r.tons == null ? null : +r.tons, pallets: r.pallets == null ? null : +r.pallets,
      trucks_count: r.trucks_count == null ? 1 : +r.trucks_count,
      frequency: r.frequency || 'مرة واحدة', next_date: r.next_date || null, end_date: r.end_date || null,
      permit_req: r.permit_req || 'لا تصاريح', permit_exp: r.permit_exp || null,
      notes: r.notes || '', status: r.status, locked: !!r.locked,
      est_price: r.est_price == null ? null : +r.est_price, est_per_ton: r.est_per_ton == null ? null : +r.est_per_ton,
      est_km: r.est_km == null ? null : +r.est_km, est_cur: r.est_cur || 'EGP', est_at: r.est_at || null, est_note: r.est_note || null,
      indicative_min: r.indicative_min == null ? null : +r.indicative_min, indicative_max: r.indicative_max == null ? null : +r.indicative_max,
      share_token: r.share_token || null, parent_id: r.parent_id || null, template_id: r.template_id || null,
      qty_total: r.qty_total == null ? null : +r.qty_total, qty_trips: r.qty_trips == null ? null : +r.qty_trips,
      contractor_party: r.contractor_party || null, contractor_locked: !!r.contractor_locked,
      approved_at: r.approved_at || null, approved_by: r.approved_by || null,
      approved_price: r.approved_price == null ? null : +r.approved_price, activated_at: r.activated_at || null,
      paused: !!r.paused, paused_at: r.paused_at || null, paused_by: r.paused_by || null,
      pause_reason: r.pause_reason || null, resumed_at: r.resumed_at || null,
      version: r.version == null ? 1 : +r.version, root_id: r.root_id || null, superseded_by: r.superseded_by || null,
      can_approve: isStanding(r) && [STATUS.PRICED, STATUS.DRAFT].includes(r.status) && Number(r.est_price) > 0,
      meter: meterOf(r), timeline: timelineOf(r.id), schedule: scheduleOf(r.id),
      created_by: r.created_by || null, created_at: r.created_at, updated_at: r.updated_at,
      uses: uses.length, last_offer: uses.length ? uses[uses.length - 1].offer : null,
      can_order: !r.locked && !r.paused && r.status !== STATUS.CANCELLED && (!isStanding(r) || [STATUS.APPROVED, STATUS.ACTIVE].includes(r.status)),
      can_edit: !r.locked && r.status !== STATUS.CANCELLED,
      can_delete: !r.locked && !uses.length,
    };
    if (withAlerts) out.alerts = alertsOf(r.id, true);
    return out;
  }

  function list(party, opts) {
    const w = opts || {};
    let rows = db.prepare(`SELECT ${COLS} FROM transport_plans WHERE party_code=? ORDER BY id DESC LIMIT ?`).all(String(party), Math.min(200, Math.max(1, +w.limit || MAX_PLANS)));
    if (w.status) rows = rows.filter((r) => r.status === w.status);
    if (w.frequency) rows = rows.filter((r) => r.frequency === w.frequency);
    if (w.q) { const q = norm(w.q); rows = rows.filter((r) => [r.name, r.from_place, r.to_place, r.cargo, r.cargo_type, r.truck_type].some((v) => norm(v).includes(q))); }
    return rows.map((r) => Object.assign(view(r), { alerts: alertsOf(r.id, true).slice(0, 5) }));   // UJ-PLAN-18: التنبيهات مع الكارت
  }

  // ---------- التحقق ----------
  function clean(input, base) {
    const b = base || {};
    const s = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
    const out = {};
    out.from_place = input.from_place !== undefined ? s(input.from_place, 120) : b.from_place;
    out.to_place = input.to_place !== undefined ? s(input.to_place, 120) : b.to_place;
    if (!out.from_place || !out.to_place) { const e = new Error('اكتب المسار: مكان التحميل ومكان التسليم'); e.status = 400; throw e; }
    if (norm(out.from_place) === norm(out.to_place)) { const e = new Error('مكان التحميل ومكان التسليم لازم يكونوا مختلفين'); e.status = 400; throw e; }
    out.name = input.name !== undefined ? s(input.name, 80) : (b.name || (out.from_place + ' ← ' + out.to_place).slice(0, 80));
    out.cargo_type = input.cargo_type !== undefined ? s(input.cargo_type, 80) : (b.cargo_type || '');
    out.cargo = input.cargo !== undefined ? s(input.cargo, 120) : (b.cargo || '');
    out.truck_type = input.truck_type !== undefined ? s(input.truck_type, 60) : (b.truck_type || '');
    const tn = input.tons !== undefined ? input.tons : b.tons;
    out.tons = tn === '' || tn == null ? null : Number(tn);
    if (out.tons != null && (!isFinite(out.tons) || out.tons <= 0)) { const e = new Error('الحمولة بالطن لازم رقم أكبر من صفر'); e.status = 400; throw e; }
    if (out.tons != null && out.tons > 1000) { const e = new Error('الحمولة أكبر من أي عربية — راجع الرقم'); e.status = 400; throw e; }
    const pl = input.pallets !== undefined ? input.pallets : b.pallets;
    out.pallets = pl === '' || pl == null ? null : Math.trunc(Number(pl));
    if (out.pallets != null && (!isFinite(out.pallets) || out.pallets < 0)) { const e = new Error('عدد البالتات غلط'); e.status = 400; throw e; }
    const tc = input.trucks_count !== undefined ? input.trucks_count : b.trucks_count;
    out.trucks_count = Math.max(1, Math.trunc(Number(tc) || 1));
    // CLIENT-TRANSPORT-PLAN-ENTITY: الكمية الإجمالية وعدد النقلات (الوحدة طن — نفس وحدة الموديول)
    const qt = input.qty_total !== undefined ? input.qty_total : b.qty_total;
    out.qty_total = qt === '' || qt == null ? null : Number(qt);
    if (out.qty_total != null && (!isFinite(out.qty_total) || out.qty_total <= 0)) { const e = new Error('الكمية الإجمالية لازم رقم أكبر من صفر'); e.status = 400; throw e; }
    if (out.qty_total != null && out.qty_total > 100000) { const e = new Error('الكمية الإجمالية أكبر من أي خطة — راجع الرقم'); e.status = 400; throw e; }
    const qtr = input.qty_trips !== undefined ? input.qty_trips : b.qty_trips;
    out.qty_trips = qtr === '' || qtr == null ? null : Math.trunc(Number(qtr));
    if (out.qty_trips != null && (!isFinite(out.qty_trips) || out.qty_trips <= 0)) { const e = new Error('عدد النقلات لازم رقم صحيح أكبر من صفر'); e.status = 400; throw e; }
    // contractor_party مش من إدخال العميل: بتحدده ديزل بـsetContractor — أي قيمة جاية من الطلب بتتجاهل
    out.frequency = input.frequency !== undefined ? s(input.frequency, 20) : (b.frequency || FREQ[0]);
    if (!FREQ.includes(out.frequency)) { const e = new Error('التكرار لازم واحد من: ' + FREQ.join(' / ')); e.status = 400; throw e; }
    const nd = input.next_date !== undefined ? input.next_date : b.next_date;
    out.next_date = nd ? isoDay(nd) : null;
    if (out.next_date && !isDay(out.next_date)) { const e = new Error('تاريخ الخطة لازم يوم بصيغة YYYY-MM-DD'); e.status = 400; throw e; }
    if (out.frequency !== FREQ[0] && !out.next_date) { const e = new Error('الخطة المتكررة محتاجة تاريخ أول موعد'); e.status = 400; throw e; }
    const ed = input.end_date !== undefined ? input.end_date : b.end_date;
    out.end_date = ed ? isoDay(ed) : null;
    if (out.end_date && out.next_date && out.end_date < out.next_date) { const e = new Error('تاريخ نهاية التكرار قبل أول موعد'); e.status = 400; throw e; }
    out.permit_req = input.permit_req !== undefined ? s(input.permit_req, 40) : (b.permit_req || 'لا تصاريح');
    const pe = input.permit_exp !== undefined ? input.permit_exp : b.permit_exp;
    out.permit_exp = pe ? isoDay(pe) : null;
    out.notes = input.notes !== undefined ? s(input.notes, 400) : (b.notes || '');
    return out;
  }

  // مادة ممنوعة (UJ-PLAN-18.3) — فحص على نوع البضاعة واسمها
  // كل سطر في القايمة بيتفكك لكلمات مفتاحية: النص نفسه + اللي بين الأقواس مفصول بـ«/»
  //   «مواد قابلة للاشتعال (بنزين / سولار / مذيبات)» → مواد قابلة للاشتعال · بنزين · سولار · مذيبات
  function bannedKeys(b) {
    const raw = String(b || '');
    const keys = [];
    const paren = raw.match(/\(([^)]*)\)/);
    if (paren) String(paren[1]).split('/').forEach((s) => keys.push(s));
    keys.push(raw.replace(/\([^)]*\)/g, ''));
    return keys.map(norm).filter((k) => k.length >= 3);
  }

  function bannedHit(input) {
    const hay = norm((input.cargo_type || '') + ' ' + (input.cargo || ''));
    if (!hay.trim()) return null;
    for (const b of bannedList()) for (const k of bannedKeys(b)) if (hay.includes(k)) return b;
    return null;
  }

  function assertNotBanned(input) {
    const hit = bannedHit(input);
    if (hit) { const e = new Error('البضاعة دي ممنوعة على نقل ديزل: ' + hit + '. غيّر نوع البضاعة أو كلّم العمليات.'); e.status = 400; throw e; }
  }

  // ---------- الإنشاء (UJ-PLAN-1) ----------
  function createPlan(party, input, by) {
    const code = String(party || '').trim();
    if (!code) { const e = new Error('الطرف مطلوب'); e.status = 400; throw e; }
    const c = clean(input || {});
    assertNotBanned(c);
    const cnt = db.prepare('SELECT COUNT(*) c FROM transport_plans WHERE party_code=?').get(code).c;
    if (cnt >= MAX_PLANS) { const e = new Error('وصلت لحد ' + MAX_PLANS + ' خطة — اقفل أو امسح خطة قديمة'); e.status = 400; throw e; }
    const at = now();
    const est = c.tons ? estimate(c) : { price: null, note: 'محتاج حمولة بالطن عشان يتسعّر' };
    const status = est.price > 0 ? STATUS.PRICED : STATUS.DRAFT;
    const info = db.prepare(`INSERT INTO transport_plans
      (party_code,name,from_place,to_place,cargo_type,cargo,truck_type,tons,pallets,trucks_count,frequency,next_date,end_date,permit_req,permit_exp,notes,status,est_price,est_per_ton,est_km,est_cur,est_at,est_note,indicative_min,indicative_max,locked,qty_total,qty_trips,contractor_party,contractor_locked,parent_id,template_id,created_by,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,NULL,0,?,?,?,?,?)`)
      .run(code, c.name, c.from_place, c.to_place, c.cargo_type || null, c.cargo || null, c.truck_type || null, c.tons, c.pallets, c.trucks_count,
        c.frequency, c.next_date, c.end_date, c.permit_req, c.permit_exp, c.notes || null, status,
        est.price == null ? null : est.price, est.per_ton == null ? null : est.per_ton, est.km == null ? null : est.km, est.cur || 'EGP', est.price ? at : null, est.note || null,
        est.indicative_min == null ? null : Math.round(est.indicative_min), est.indicative_max == null ? null : Math.round(est.indicative_max),
        c.qty_total == null ? null : c.qty_total, c.qty_trips == null ? null : c.qty_trips,
        (input && input.parent_id) || null, (input && input.template_id) || null, by || null, at, at);
    const id = Number(info.lastInsertRowid);
    audit(by || null, 'plan_create', 'transport_plans', String(id), { party: code, from: c.from_place, to: c.to_place, price: est.price });
    // مخاطر الخطة من أول لحظة (UJ-PLAN-18): حمولة فوق الحد + تصريح ناقص
    try { checkRisks(code, id, by); } catch (e) { /* التنبيه مش بيمنع الحفظ */ }
    return view(rowOf(code, id), true);
  }

  // ---------- التعديل (UJ-PLAN-11) ----------
  // ---------- CLIENT-TRANSPORT-PLAN-APPROVAL: اعتماد السعر ----------
  function approvePlan(party, id, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    if (r.status === STATUS.CANCELLED) { const e = new Error('الخطة ملغاة'); e.status = 409; throw e; }
    if (!isStanding(r)) { const e = new Error('الخطة دي مش خطة كمية — الاعتماد للخطط اللي فيها كمية إجمالية'); e.status = 400; throw e; }
    if ([STATUS.APPROVED, STATUS.ACTIVE].includes(r.status)) return view(rowOf(party, r.id), true);   // اعتماد متكرر = مفيش تغيير
    if (!(Number(r.est_price) > 0)) { const e = new Error('الخطة لسه ماتسعرتش — لازم سعر قبل الاعتماد'); e.status = 409; throw e; }
    const at = now();
    db.prepare('UPDATE transport_plans SET status=?, approved_at=?, approved_by=?, approved_price=?, updated_at=? WHERE id=? AND party_code=?')
      .run(STATUS.APPROVED, at, by || null, Number(r.est_price), at, r.id, String(party));
    audit(by || null, 'plan_approve', 'transport_plans', String(r.id), { price: Number(r.est_price) });
    return view(rowOf(party, r.id), true);
  }

  // ---------- CLIENT-TRANSPORT-PLAN-PAUSE-RESUME: إيقاف مؤقت واستئناف ----------
  function pausePlan(party, id, input, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    if (r.status === STATUS.CANCELLED) { const e = new Error('الخطة ملغاة'); e.status = 409; throw e; }
    if (!isStanding(r)) { const e = new Error('الإيقاف المؤقت للخطط الكمية بس'); e.status = 400; throw e; }
    const reason = String((input && input.reason) || '').trim().slice(0, 200);
    if (!reason) { const e = new Error('اكتب سبب الإيقاف'); e.status = 400; throw e; }
    if (r.paused) return view(rowOf(party, r.id), true);
    const at = now();
    db.prepare('UPDATE transport_plans SET paused=1, paused_at=?, paused_by=?, pause_reason=?, updated_at=? WHERE id=? AND party_code=?')
      .run(at, by || null, reason, at, r.id, String(party));
    audit(by || null, 'plan_pause', 'transport_plans', String(r.id), { reason });
    return view(rowOf(party, r.id), true);
  }

  function resumePlan(party, id, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    if (r.status === STATUS.CANCELLED) { const e = new Error('الخطة ملغاة'); e.status = 409; throw e; }
    if (!r.paused) return view(rowOf(party, r.id), true);
    const at = now();
    db.prepare('UPDATE transport_plans SET paused=0, resumed_at=?, updated_at=? WHERE id=? AND party_code=?')
      .run(at, at, r.id, String(party));
    audit(by || null, 'plan_resume', 'transport_plans', String(r.id), {});
    return view(rowOf(party, r.id), true);
  }

  // ---------- CLIENT-TRANSPORT-PLAN-VERSIONING: إصدار جديد مع حفظ القديم ----------
  function versionsOf(party, id) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    const root = r.root_id || r.id;
    try { return db.prepare(`SELECT ${COLS} FROM transport_plans WHERE party_code=? AND (id=? OR root_id=?) ORDER BY version,id`).all(String(party), root, root).map((x) => view(x)); } catch (e) { return [view(r)]; }
  }

  function newVersion(party, r, input, by) {
    const merged = Object.assign({}, r, input || {});
    delete merged.contractor_party;   // المقاول بيتنسخ بعد الإنشاء من الإصدار الأب
    const child = createPlan(party, merged, by);
    const at = now();
    db.prepare('UPDATE transport_plans SET version=?, root_id=?, contractor_party=?, contractor_locked=? WHERE id=?')
      .run((r.version || 1) + 1, r.root_id || r.id, r.contractor_party || null, r.contractor_locked ? 1 : 0, child.id);
    db.prepare('UPDATE transport_plans SET locked=1, status=?, superseded_by=?, updated_at=? WHERE id=? AND party_code=?')
      .run(STATUS.SUPERSEDED, child.id, at, r.id, String(party));
    audit(by || null, 'plan_new_version', 'transport_plans', String(r.id), { new: child.id, version: (r.version || 1) + 1 });
    const v = view(rowOf(party, child.id), true);
    v.superseded_id = r.id;
    return v;
  }

  function updatePlan(party, id, input, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    if (r.locked) { const e = new Error('الخطة اتقفلت بعد الاستخدام — اتعملها نسخة وعدّل فيها'); e.status = 409; throw e; }
    if (r.status === STATUS.CANCELLED) { const e = new Error('الخطة ملغاة'); e.status = 409; throw e; }
    // CLIENT-TRANSPORT-PLAN-VERSIONING: تعديل خطة معتمدة/شغالة = إصدار جديد، والقديم يتقفل «مستبدلة»
    if (isStanding(r) && [STATUS.APPROVED, STATUS.ACTIVE].includes(r.status)) return newVersion(party, r, input, by);
    const c = clean(input || {}, r);
    assertNotBanned(c);
    const at = now();
    const est = c.tons ? estimate(c) : { price: null, note: 'محتاج حمولة بالطن عشان يتسعّر' };
    db.prepare(`UPDATE transport_plans SET name=?,from_place=?,to_place=?,cargo_type=?,cargo=?,truck_type=?,tons=?,pallets=?,trucks_count=?,qty_total=?,qty_trips=?,frequency=?,next_date=?,end_date=?,permit_req=?,permit_exp=?,notes=?,status=?,est_price=?,est_per_ton=?,est_km=?,est_cur=?,est_at=?,est_note=?,indicative_min=?,indicative_max=?,updated_at=? WHERE id=? AND party_code=?`)
      .run(c.name, c.from_place, c.to_place, c.cargo_type || null, c.cargo || null, c.truck_type || null, c.tons, c.pallets, c.trucks_count,
        c.qty_total == null ? null : c.qty_total, c.qty_trips == null ? null : c.qty_trips,
        c.frequency, c.next_date, c.end_date, c.permit_req, c.permit_exp, c.notes || null,
        est.price > 0 ? STATUS.PRICED : STATUS.DRAFT, est.price == null ? null : est.price, est.per_ton == null ? null : est.per_ton,
        est.km == null ? null : est.km, est.cur || 'EGP', est.price ? at : null, est.note || null,
        est.indicative_min == null ? null : Math.round(est.indicative_min), est.indicative_max == null ? null : Math.round(est.indicative_max), at, r.id, String(party));
    audit(by || null, 'plan_update', 'transport_plans', String(r.id), { price: est.price });
    try { checkRisks(party, r.id, by); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'transportplans.js:314' }); } catch (x) {} }
    return view(rowOf(party, r.id), true);
  }

  // ---------- النسخ (UJ-PLAN-11) ----------
  function copyPlan(party, id, by, over) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); throw Object.assign(e, { status: 404 }); }
    const patch = Object.assign({}, r, over || {});
    patch.name = String((over && over.name) || (r.name || '') + ' (نسخة)').slice(0, 80);
    patch.parent_id = null;
    return createPlan(party, patch, by);
  }

  // ---------- الحذف (UJ-PLAN-13) ----------
  function removePlan(party, id, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    if (r.locked || usesOf(r.id).length) { const e = new Error('الخطة مستخدمة في طلب — مينفعش تتمسح. تقدر تلغيها بدل ما تمسحها.'); e.status = 409; throw e; }
    db.prepare('DELETE FROM transport_plans WHERE id=? AND party_code=?').run(r.id, String(party));
    try { db.prepare('DELETE FROM transport_plan_alerts WHERE plan_id=?').run(r.id); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'transportplans.js:334' }); } catch (x) {} }
    audit(by || null, 'plan_delete', 'transport_plans', String(r.id), { party: String(party) });
    return { ok: true, id: r.id };
  }

  // ---------- التحويل لطلب بضغطة (UJ-PLAN-5 + 14) ----------
  function orderPlan(party, id, input, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    if (r.locked) { const e = new Error('الخطة مقفلة — اعمل نسخة منها واطلب بيها'); e.status = 409; throw e; }
    if (r.status === STATUS.CANCELLED) { const e = new Error('الخطة ملغاة'); e.status = 409; throw e; }
    // CLIENT-TRANSPORT-PLAN-APPROVAL: الخطة الكمية مابتتحولش لطلب قبل اعتماد العميل للسعر
    const standing = isStanding(r);
    if (standing && ![STATUS.APPROVED, STATUS.ACTIVE].includes(r.status)) { const e = new Error('الخطة محتاجة اعتماد قبل ما تتحول لطلب — اعتمد السعر الأول'); e.status = 409; throw e; }
    if (standing && r.paused) { const e = new Error('الخطة موقوفة مؤقتًا — استأنفها الأول قبل ما تطلب'); e.status = 409; throw e; }
    // UJ-REF-TARIFF: خطة اتسعّرت قبل ما التعريفة تتسجل — نكمّل النطاق وقت الطلب لو ناقص (مفيش أي تعديل على السعر)
    if (r.indicative_min == null && r.indicative_max == null) {
      try {
        const _e = estimate({ from_place: r.from_place, to_place: r.to_place, tons: r.tons, truck_type: r.truck_type });
        if (_e && _e.indicative_min != null && _e.indicative_max != null) {
          db.prepare('UPDATE transport_plans SET indicative_min=?, indicative_max=? WHERE id=?').run(Math.round(_e.indicative_min), Math.round(_e.indicative_max), r.id);
          r.indicative_min = Math.round(_e.indicative_min); r.indicative_max = Math.round(_e.indicative_max);
        }
      } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'transportplans.js:orderPlan-tariff' }); } catch (x) {} }
    }
    const b = input || {};
    const tons = Number(b.tons) > 0 ? Number(b.tons) : (r.tons != null ? +r.tons : null);
    const trucks = Math.max(1, Math.trunc(Number(b.trucks_needed) || Number(r.trucks_count) || 1));
    // CLIENT-TRANSPORT-PLAN-QUANTITY-METER: ممنوع طلب يعدي الكمية الإجمالية للخطة
    if (standing) {
      const m = meterOf(r);
      const want = Number(tons) || 0;
      if (m.qty_remaining != null && want > m.qty_remaining + TOL) { const e = new Error('الكمية المطلوبة أكبر من باقي الخطة — الباقي ' + m.qty_remaining + ' طن'); e.status = 409; throw e; }
    }
    if (tons != null && r.tons != null && Math.abs(tons - r.tons) > TOL) { const e = new Error('الحمولة مختلفة عن الخطة — عدّل الخطة الأول عشان الطلب يفضل مربوط بخطته'); e.status = 400; throw e; }
    const note = 'من خطة نقل #' + r.id + (r.est_price ? ' — سعر تقديري ' + r.est_price + ' ' + (r.est_cur || 'EGP') : '');
    const row = {
      date: isoDay(b.date || now()), client: String(party), from_place: r.from_place, to_place: r.to_place,
      cargo: r.cargo || r.cargo_type || null, truck_type: r.truck_type || null, tons: tons, trucks_needed: trucks,
      status: 'جديد', source: 'تطبيق', notes: note, plan_id: r.id,
    };
    // 2026-12-25 (SERVICE-STOP-NOT-ON-ALL-CREATION-PATHS): حارس واحد قبل الحفظ.
    // 2026-12-25 (PAYGATE-GUARD-FAILS-OPEN): مفيش تخطي. البوابة بتقرا قاعدة التطبيق، فنسخة مربوطة
    // بقاعدة مش متوقعة = حالة مش قادرة تحكم ⇒ **منع** (زي فشل القراءة)، مش تعدّي وتسجّل سطر.
    // اللي عايز بوابة تانية (حَمالة اختبار على قاعدة في الميموري) بيحقنها بـopts.guard صريحًا.
    if (typeof guardFn === 'function') guardFn(String(party), by || {}, r || {}, { value: Number(r.est_price) || 0, where: 'transportplans.order' });
    else {
      let appDb = null; try { appDb = require('./db').db; } catch (e) { appDb = null; }
      if (!appDb || db !== appDb) {
        try { audit((by && (by.username || by.name)) || 'system', 'credit_gate_foreign_db', 'transport_plans', String(r.id), { where: 'transportplans.order' }); } catch (e2) { }
        const _e = new Error('تعذر فحص الطلب: القاعدة اللي البوابة بتقرا منها مش قاعدة الخطة — الطلب متوقف.');
        _e.status = 409; _e.code = 'CREDIT_GATE_FOREIGN_DB'; throw _e;
      }
      require('./createguard').guard(String(party), by || {}, r || {}, { value: Number(r.est_price) || 0, where: 'transportplans.order' });
    }
    let code;
    if (insertOffer) code = insertOffer(row, by);
    else {
      const D = require('./db');
      code = D.insert('offers', row, by);
    }
    const at = now();
    db.prepare('INSERT INTO transport_plan_uses (plan_id,offer,price,cur,at,by) VALUES (?,?,?,?,?,?)').run(r.id, String(code), standing ? (r.approved_price == null ? r.est_price : r.approved_price) : r.est_price, r.est_cur || 'EGP', at, by || null);
    if (standing) db.prepare('UPDATE transport_plans SET status=?, activated_at=COALESCE(activated_at,?), updated_at=? WHERE id=?').run(STATUS.ACTIVE, at, at, r.id);
    else db.prepare('UPDATE transport_plans SET status=?, locked=1, updated_at=? WHERE id=?').run(STATUS.USED, at, r.id);
    try { db.prepare('UPDATE offers SET plan_id=? WHERE code=?').run(r.id, String(code)); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'transportplans.js:364' }); } catch (x) {} }
    audit(by || null, 'plan_order', 'transport_plans', String(r.id), { offer: String(code), tons, trucks });
    return { ok: true, plan: view(rowOf(party, r.id)), offer: String(code) };
  }

  // ---------- المشاركة (UJ-PLAN-6) ----------
  function sharePlan(party, id, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    let token = r.share_token;
    if (!token) {
      token = crypto.randomBytes(16).toString('hex');
      db.prepare('UPDATE transport_plans SET share_token=?, updated_at=? WHERE id=?').run(token, now(), r.id);
      audit(by || null, 'plan_share', 'transport_plans', String(r.id), {});
    }
    return { ok: true, token, url: '/plan.html?t=' + token };
  }

  function unsharePlan(party, id, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    db.prepare('UPDATE transport_plans SET share_token=NULL, updated_at=? WHERE id=?').run(now(), r.id);
    audit(by || null, 'plan_unshare', 'transport_plans', String(r.id), {});
    return { ok: true };
  }

  function byToken(token) {
    const t = String(token || '').trim();
    if (!/^[a-f0-9]{32}$/.test(t)) return null;
    const r = db.prepare(`SELECT ${COLS} FROM transport_plans WHERE share_token=?`).get(t);
    if (!r) return null;
    const v = view(r);
    return { name: v.name, from_place: v.from_place, to_place: v.to_place, cargo_type: v.cargo_type, cargo: v.cargo, truck_type: v.truck_type, tons: v.tons, frequency: v.frequency, next_date: v.next_date, est_price: v.est_price, est_cur: v.est_cur, est_km: v.est_km, status: v.status, notes: v.notes };
  }

  // ---------- تحويل الخطة لعقد سعر ثابت (UJ-PLAN-15) ----------
  // نفس جدول client_contracts (reqquote كمان بيستخدمه) — kind='fixed' عشان يبان عقد سعر ثابت مش عقد مفتوح.
  function toContract(party, id, input, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    const b = input || {};
    const price = Number(b.price) > 0 ? Number(b.price) : (r.est_price > 0 ? +r.est_price : null);
    if (!(price > 0)) { const e = new Error('محتاج سعر ثابت للعقد — الخطة لسه متسعّرتش'); e.status = 400; throw e; }
    const duration = String(b.duration || '').trim().slice(0, 60) || (r.frequency === FREQ[0] ? 'نقلة واحدة' : r.frequency);
    const at = now();
    const info = db.prepare(`INSERT INTO client_contracts (party_code,kind,trucks_count,truck_type,duration,from_place,to_place,cargo,quantities,company,notes,status,price,price_cur,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(String(party), 'fixed', r.trucks_count || 1, r.truck_type || null, duration, r.from_place, r.to_place,
        r.cargo || r.cargo_type || null, r.tons ? r.tons + ' طن' : null, null,
        ('من خطة نقل #' + r.id + (r.notes ? ' — ' + r.notes : '')).slice(0, 400), 'بانتظار تسعير', price, r.est_cur || 'EGP', at);
    const cid = Number(info.lastInsertRowid);   // UJ-PLAN-16: كان تحت السطر اللي بيستخدمه (TDZ) — الخطأ كان بيتشال بصمت فالسطر ماكانش بيتكتب
    try { db.prepare('UPDATE client_contracts SET price_note=? WHERE id=?').run('سعر تقديري من خطة النقل — بانتظار تأكيد العمليات', cid); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'transportplans.js:toContract' }); } catch (x) {} }
    db.prepare('INSERT INTO transport_plan_uses (plan_id,contract,price,cur,at,by) VALUES (?,?,?,?,?,?)').run(r.id, cid, price, r.est_cur || 'EGP', at, by || null);
    audit(by || null, 'plan_contract', 'transport_plans', String(r.id), { contract: cid, price });
    return { ok: true, contract: cid, plan: view(rowOf(party, r.id)) };
  }

  // ---------- تنبيه تغيّر سعر الخط (UJ-PLAN-7) ----------
  function marketFor(from, to) {
    try {
      const rows = db.prepare("SELECT per_truck,currency FROM price_log WHERE side='عميل' AND per_truck>0 ORDER BY id DESC LIMIT 500").all();
      const f = norm(from), t = norm(to);
      const hit = db.prepare("SELECT from_place,to_place,per_truck,currency FROM price_log WHERE side='عميل' AND per_truck>0 ORDER BY id DESC LIMIT 500").all()
        .filter((r) => norm(r.from_place) === f && norm(r.to_place) === t);
      if (!hit.length) return null;
      const a = hit.map((r) => +r.per_truck);
      return { n: a.length, avg: r2(a.reduce((x, y) => x + y, 0) / a.length), min: Math.min(...a), max: Math.max(...a) };
    } catch (e) { return null; }
  }

  function priceCheck(party, id, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    if (!(r.est_price > 0)) return { ok: true, alert: null, reason: 'الخطة مش متسعّرة' };
    const m = marketFor(r.from_place, r.to_place);
    if (!m) return { ok: true, alert: null, reason: 'مفيش أسعار سوق على الخط ده' };
    const delta = r2(((m.avg - r.est_price) / r.est_price) * 100);
    if (Math.abs(delta) < PRICE_ALERT_PCT) return { ok: true, alert: null, market: m, delta };
    const text = 'سعر الخط اتغير ' + Math.abs(delta) + '% — كان ' + r.est_price + ' والوسط الحالي ' + m.avg + ' ' + (r.est_cur || 'EGP');
    const a = raise(r.id, 'سعر', delta > 0 ? 'تحذير' : 'معلومة', text, { market: m, delta });
    audit(by || null, 'plan_price_alert', 'transport_plans', String(r.id), { delta, market: m.avg });
    return { ok: true, alert: a, market: m, delta };
  }

  function raise(planId, kind, level, text, ref) {
    if (!ALERT_KINDS.includes(kind)) throw new Error('raise: نوع تنبيه غير معروف');
    const dup = db.prepare('SELECT * FROM transport_plan_alerts WHERE plan_id=? AND kind=? AND text=? AND seen=0').get(planId, kind, String(text));
    if (dup) return dup;
    const at = now();
    const info = db.prepare('INSERT INTO transport_plan_alerts (plan_id,kind,level,text,at,seen,ref) VALUES (?,?,?,?,?,0,?)')
      .run(planId, kind, level || 'تحذير', String(text).slice(0, 400), at, ref ? JSON.stringify(ref) : null);
    return db.prepare('SELECT * FROM transport_plan_alerts WHERE id=?').get(Number(info.lastInsertRowid));
  }

  function scanPrices(party, by) {
    const out = [];
    for (const r of db.prepare(`SELECT ${COLS} FROM transport_plans WHERE party_code=? AND locked=0 AND status!=?`).all(String(party), STATUS.CANCELLED)) {
      const res = priceCheck(party, r.id, by);
      if (res && res.alert) out.push({ plan: r.id, delta: res.delta, text: res.alert.text });
    }
    return out;
  }

  // ---------- تصاريح العربية والسواق بعد الإسناد (UJ-PLAN-18.1.1) ----------
  // الخطة نفسها مش مربوطة بعربية؛ بعد ما تتحول لطلب وتتسند، بنقرا وثائق العربية والسواق الفعليين
  // من جداول trucks/drivers الموجودة — مفيش نسخة تانية من بيانات التراخيص.
  function permitsOf(party, id) {
    const r = rowOf(party, id);
    if (!r) return [];
    const uses = usesOf(r.id).filter((u) => u.offer);
    if (!uses.length) return [];
    const offer = uses[uses.length - 1].offer;
    const out = []; const seen = new Set();
    try {
      const ops = db.prepare("SELECT code, truck, driver FROM operations WHERE offer=? AND COALESCE(status,'')<>'ملغاة'").all(String(offer));
      for (const op of ops) {
        if (op.truck && !seen.has('t' + op.truck)) {
          seen.add('t' + op.truck);
          // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
          const t = db.prepare('SELECT code, license_exp, insurance_exp FROM trucks WHERE code=?').get(String(op.truck));
          if (t) {
            out.push({ label: 'رخصة عربية ' + t.code, exp: t.license_exp || null, kind: 'truck_license', ref: t.code });
            if (t.insurance_exp) out.push({ label: 'تأمين عربية ' + t.code, exp: t.insurance_exp || null, kind: 'truck_insurance', ref: t.code });
          }
        }
        if (op.driver && !seen.has('d' + op.driver)) {
          seen.add('d' + op.driver);
          // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
          const d = db.prepare('SELECT code, license_exp FROM drivers WHERE code=?').get(String(op.driver));
          if (d) out.push({ label: 'رخصة سواق ' + d.code, exp: d.license_exp || null, kind: 'driver_license', ref: d.code });
        }
      }
    } catch (e) { return out; }
    return out;
  }

  // ---------- مخاطر الخطة (UJ-PLAN-18 / 18.1 / 18.2 / 18.3) ----------
  function maxLoadOf(truckType) {
    const tc = truckcap();
    if (!tc || !truckType) return null;
    try { const v = tc.capacityTon(truckType); return v > 0 ? v : null; } catch (e) { return null; }
  }

  function checkRisks(party, id, by) {
    const r = rowOf(party, id);
    if (!r) { const e = new Error('الخطة غير موجودة'); e.status = 404; throw e; }
    const found = [];
    // 18.1 تصريح ناقص أو منتهي
    if (PERMIT_REQS.includes(String(r.permit_req || ''))) {
      const today = isoDay(now());
      if (!r.permit_exp) found.push(raise(r.id, 'تصريح', 'تحذير', 'الخطة محتاجة ' + r.permit_req + ' ومفيش تاريخ صلاحية مسجل', null));
      else if (isoDay(r.permit_exp) < today) found.push(raise(r.id, 'تصريح', 'خطر', 'التصريح (' + r.permit_req + ') منتهي من ' + isoDay(r.permit_exp), null));
      else if (daysBetween(today, isoDay(r.permit_exp)) <= 7) found.push(raise(r.id, 'تصريح', 'تحذير', 'التصريح هينتهي يوم ' + isoDay(r.permit_exp), null));
    }
    // 18.2 حمولة فوق الحد
    const cap = maxLoadOf(r.truck_type);
    if (cap && r.tons != null && +r.tons > cap + TOL) {
      found.push(raise(r.id, 'حمولة', 'خطر', 'الحمولة ' + r.tons + ' طن أكبر من حمولة ' + r.truck_type + ' (' + cap + ' طن) — محتاج أكتر من عربية أو نوع أكبر', { cap, tons: +r.tons }));
    }
    // 18.1.1 وثائق العربية والسواق بعد الإسناد
    const perms = permitsOf(party, r.id);
    if (perms.length) {
      const today = isoDay(now());
      const badP = perms.filter((x) => !x.exp || isoDay(x.exp) < today);
      if (badP.length) found.push(raise(r.id, 'تصريح', 'خطر', 'وثائق ناقصة أو منتهية على العربية/السواق: ' + badP.map((x) => x.label + (x.exp ? ' (تنتهي ' + isoDay(x.exp) + ')' : ' (مفيش تاريخ)')).join(' · '), null));
    }
    // 18.3 مادة ممنوعة
    const hit = bannedHit({ cargo_type: r.cargo_type, cargo: r.cargo });
    if (hit) found.push(raise(r.id, 'مادة', 'خطر', 'البضاعة ممنوعة على النقل: ' + hit, null));
    if (by) audit(by, 'plan_risk_check', 'transport_plans', String(r.id), { alerts: found.length });
    return { ok: true, alerts: alertsOf(r.id, true) };
  }

  // ---------- الخطة المتكررة: تنبيه + توليد (UJ-PLAN-8 / 9) ----------
  function reminders(today) {
    const d = isoDay(today || now());
    const rows = db.prepare(`SELECT ${COLS} FROM transport_plans WHERE frequency!=? AND status!=? AND next_date IS NOT NULL AND paused=0`).all(FREQ[0], STATUS.CANCELLED);
    const due = [];
    for (const r of rows) {
      const left = daysBetween(d, isoDay(r.next_date));
      if (left >= 0 && left <= REMIND_DAYS) due.push({ plan: r.id, party: r.party_code, next_date: isoDay(r.next_date), days_left: left, alert: raise(r.id, 'موعد', left === 0 ? 'تحذير' : 'معلومة', 'موعد الخطة ' + (left === 0 ? 'النهاردة' : 'بعد ' + left + ' يوم') + ' (' + isoDay(r.next_date) + ')', null) });
    }
    return due;
  }

  function nextDateOf(day, freq) {
    if (freq === 'كل أسبوع') return addDays(day, 7);
    if (freq === 'كل أسبوعين') return addDays(day, 14);
    if (freq === 'كل شهر') { const d = new Date(isoDay(day) + 'T00:00:00Z'); const day0 = d.getUTCDate(); d.setUTCMonth(d.getUTCMonth() + 1); if (d.getUTCDate() < day0) d.setUTCDate(0); return d.toISOString().slice(0, 10); }
    return null;
  }

  // بتتنداء من الـcron اليومي: بتولّد نسخة الخطة لموعدها اللي فات
  // party اختياري: من راوت العميل بيتحدد بطرفه، عشان عميل ميعملش توليد لباقي العملاء
  function generateDue(today, by, party) {
    const d = isoDay(today || now());
    const rows = party
      ? db.prepare(`SELECT ${COLS} FROM transport_plans WHERE party_code=? AND frequency!=? AND status!=? AND next_date IS NOT NULL AND next_date<=? AND paused=0`).all(String(party), FREQ[0], STATUS.CANCELLED, d)
      : db.prepare(`SELECT ${COLS} FROM transport_plans WHERE frequency!=? AND status!=? AND next_date IS NOT NULL AND next_date<=? AND paused=0`).all(FREQ[0], STATUS.CANCELLED, d);
    const made = [];
    for (const r of rows) {
      if (r.end_date && d > isoDay(r.end_date)) continue;
      const gen = db.prepare("SELECT id FROM transport_plans WHERE parent_id=? AND next_date=?").get(r.id, isoDay(r.next_date));
      if (!gen) {
        const child = createPlan(r.party_code, Object.assign({}, r, { name: (r.name || 'خطة') + ' — ' + isoDay(r.next_date), parent_id: r.id, next_date: null, frequency: FREQ[0] }), by || 'النظام');
        made.push({ plan: child.id, from: r.id, for_date: isoDay(r.next_date) });
      }
      const nd = nextDateOf(r.next_date, r.frequency);
      db.prepare('UPDATE transport_plans SET next_date=?, updated_at=? WHERE id=?').run(nd, now(), r.id);
    }
    if (made.length && by) audit(by, 'plan_generate', 'transport_plans', null, { made: made.length });
    return { generated: made, checked: rows.length };
  }

  // ---------- قوالب لكل نوع بضاعة (UJ-PLAN-10) ----------
  function seedTemplates() {
    const at = now();
    for (const t of SEED_TEMPLATES) {
      const ex = db.prepare('SELECT id FROM transport_plan_templates WHERE cargo_type=? AND name=?').get(t.cargo_type, t.name);
      if (!ex) db.prepare('INSERT INTO transport_plan_templates (cargo_type,name,fields,active,created_at) VALUES (?,?,?,1,?)').run(t.cargo_type, t.name, JSON.stringify(t.fields), at);
    }
  }

  function templates(cargoType) {
    const rows = cargoType
      ? db.prepare('SELECT * FROM transport_plan_templates WHERE active=1 AND cargo_type=? ORDER BY id').all(String(cargoType))
      : db.prepare('SELECT * FROM transport_plan_templates WHERE active=1 ORDER BY id').all();
    return rows.map((r) => ({ id: r.id, cargo_type: r.cargo_type, name: r.name, fields: JSON.parse(r.fields || '{}') }));
  }

  function applyTemplate(cargoType) {
    const t = templates(cargoType)[0] || null;
    return t ? { template_id: t.id, cargo_type: t.cargo_type, fields: t.fields } : null;
  }

  // ---------- اقتراح نوع العربية والحمولة والمسار (UJ-PLAN-17) ----------
  function suggest(input) {
    const b = input || {};
    const tons = Number(b.tons) > 0 ? Number(b.tons) : null;
    const types = lists().truck_types || [];
    const tc = truckcap();
    const caps = types.map((t) => ({ type: t, cap: (tc && tc.capacityTon(t)) || 0 })).filter((x) => x.cap > 0);
    let pick = null, trucks = 1, note = null;
    if (tons && caps.length) {
      const ok = caps.filter((x) => x.cap + TOL >= tons).sort((a, b2) => a.cap - b2.cap)[0];
      if (ok) pick = ok;
      else { const big = caps.slice().sort((a, b2) => b2.cap - a.cap)[0]; pick = big; trucks = Math.ceil(tons / big.cap); note = 'الحمولة أكبر من أكبر عربية — محتاج ' + trucks + ' عربية'; }
    }
    let route = null;
    const p = pricing();
    if (p && b.from_place && b.to_place) { try { const d = p.distance(p.get(), b.from_place, b.to_place); if (d && d.km > 0) route = { km: r2(d.km), exact: !!d.exact }; } catch (e) { route = null; } }
    return { truck_type: pick ? pick.type : null, max_load_ton: pick ? pick.cap : null, trucks: trucks, route, note, alternatives: caps.sort((a, b2) => b2.cap - a.cap).slice(0, 5) };
  }

  // ---------- تحليل الخطوط المتكررة والوفر (UJ-PLAN-16) ----------
  function analyze(party) {
    const rows = db.prepare(`SELECT ${COLS} FROM transport_plans WHERE party_code=?`).all(String(party));
    const g = new Map();
    for (const r of rows) {
      const k = norm(r.from_place) + '>' + norm(r.to_place);
      const o = g.get(k) || g.set(k, { from_place: r.from_place, to_place: r.to_place, plans: 0, used: 0, prices: [], ests: [], freqs: {} }).get(k);
      o.plans++;
      const u = usesOf(r.id);
      o.used += u.length;
      // متوسط الخط على الأسعار الفعلية (الطلبات) — والتقديرات بديل بس لما مفيش طلب واحد
      for (const x of u) if (x.price > 0) o.prices.push(+x.price);
      if (r.est_price > 0) o.ests.push(+r.est_price);
      o.freqs[r.frequency] = (o.freqs[r.frequency] || 0) + 1;
    }
    const out = [];
    for (const o of g.values()) {
      const a = o.prices.length ? o.prices : o.ests;
      const avg = a.length ? r2(a.reduce((x, y) => x + y, 0) / a.length) : null;
      const m = marketFor(o.from_place, o.to_place);
      const saving = (m && avg) ? r2((m.avg - avg) * (o.used || 1)) : null;
      out.push({ from_place: o.from_place, to_place: o.to_place, plans: o.plans, used: o.used, avg_price: avg, min: a.length ? Math.min(...a) : null, max: a.length ? Math.max(...a) : null, market_avg: m ? m.avg : null, market_n: m ? m.n : 0, saving_vs_market: saving, frequency: Object.keys(o.freqs).sort((x, y) => o.freqs[y] - o.freqs[x])[0] || FREQ[0] });
    }
    return out.sort((x, y) => y.used - x.used || y.plans - x.plans);
  }

  // ---------- راوتات البوابة ----------
  function serve(p, method, c) {
    if (!p || p[1] !== 'plans') return false;
    const { u, b, send, bad, nf, forbid, context } = c;
    // UJ-PLAN-1 (2026-12-22): الراوت بقى موصول، فطلب مجهول كان بيوصل لـcontext(u) ويرمي 500.
    // لازم يرد «سجّل الدخول» زي باقي مسارات البوابة.
    if (!u) { const e = new Error('سجّل الدخول'); e.status = 401; throw e; }
    const x = context(u); if (!x) throw nf('الطرف المرتبط بالحساب غير موجود');
    if (x.kind !== 'client') throw forbid('خطط النقل لحسابات العملاء');
    const code = x.p.code;
    const seg = p[2] || '';
    const id = seg && /^\d+$/.test(seg) ? +seg : null;
    const act = p[3] || '';

    if (method === 'GET' && !seg) return send(c.res, 200, { plans: list(code), lists: lists(), templates: templates(), analysis: analyze(code) }), true;
    if (method === 'GET' && seg === 'lists') return send(c.res, 200, lists()), true;
    if (method === 'POST' && seg === 'suggest') return send(c.res, 200, suggest(b || {})), true;
    if (method === 'GET' && seg === 'alerts') return send(c.res, 200, { alerts: db.prepare('SELECT a.* FROM transport_plan_alerts a JOIN transport_plans t ON t.id=a.plan_id WHERE t.party_code=? AND a.seen=0 ORDER BY a.id DESC LIMIT 100').all(code) }), true;
    if (method === 'POST' && seg === 'alerts-seen') { db.prepare('UPDATE transport_plan_alerts SET seen=1 WHERE plan_id IN (SELECT id FROM transport_plans WHERE party_code=?)').run(code); return send(c.res, 200, { ok: true }), true; }
    if (method === 'POST' && !seg) return send(c.res, 200, createPlan(code, b || {}, u.username)), true;
    if (id && method === 'GET' && !act) { const r = view(rowOf(code, id), true); if (!r) throw nf('الخطة غير موجودة'); return send(c.res, 200, r), true; }
    if (id && method === 'PUT' && !act) return send(c.res, 200, updatePlan(code, id, b || {}, u.username)), true;
    if (id && method === 'DELETE' && !act) return send(c.res, 200, removePlan(code, id, u.username)), true;
    if (id && method === 'POST' && act === 'copy') return send(c.res, 200, copyPlan(code, id, u.username, b || {})), true;
    if (id && method === 'POST' && act === 'order') return send(c.res, 200, orderPlan(code, id, b || {}, u.username)), true;
    if (id && method === 'POST' && act === 'approve') return send(c.res, 200, approvePlan(code, id, u.username)), true;
    if (id && method === 'GET' && act === 'versions') return send(c.res, 200, { versions: versionsOf(code, id) }), true;
    if (id && method === 'POST' && act === 'pause') return send(c.res, 200, pausePlan(code, id, b || {}, u.username)), true;
    if (id && method === 'POST' && act === 'resume') return send(c.res, 200, resumePlan(code, id, u.username)), true;
    if (id && method === 'POST' && act === 'timeline') return send(c.res, 200, addTimeline(code, id, b || {}, u.username)), true;
    if (id && method === 'POST' && act === 'schedule') { const e = new Error('مبالغ السداد بتتحدد من ديزل — العميل بيشوفها بس'); e.status = 403; throw e; }
    if (id && method === 'POST' && act === 'share') return send(c.res, 200, sharePlan(code, id, u.username)), true;
    if (id && method === 'POST' && act === 'unshare') return send(c.res, 200, unsharePlan(code, id, u.username)), true;
    if (id && method === 'POST' && act === 'contract') return send(c.res, 200, toContract(code, id, b || {}, u.username)), true;
    if (id && method === 'POST' && act === 'risks') return send(c.res, 200, checkRisks(code, id, u.username)), true;
    if (id && method === 'POST' && act === 'price-check') return send(c.res, 200, priceCheck(code, id, u.username)), true;
    if (method === 'POST' && seg === 'price-scan') return send(c.res, 200, { alerts: scanPrices(code, u.username) }), true;
    if (method === 'POST' && seg === 'generate') return send(c.res, 200, generateDue(b && b.today, u.username, code)), true;
    return false;
  }

  return {
    ensure, lists, bannedList, seedBanned, create: createPlan, update: updatePlan, copy: copyPlan, remove: removePlan,
    list, get: (party, id) => view(rowOf(party, id), true), view, rowOf,
    order: orderPlan, share: sharePlan, unshare: unsharePlan, byToken, toContract,
    estimate, priceCheck, scanPrices, reminders, generateDue, nextDateOf,
    templates, seedTemplates, applyTemplate, suggest, analyze, checkRisks, marketFor,
    alertsOf, usesOf, raise, permitsOf, serve,
    timelineOf, scheduleOf, addTimeline, setSchedule, setContractor, meterOf, approvePlan, isStanding, pausePlan, resumePlan, versionsOf, newVersion,
    FREQ, STATUS, DEFAULT_BANNED, PERMIT_REQS, REMIND_DAYS, PRICE_ALERT_PCT, MAX_PLANS,
  };
}

// نسخة النظام الحقيقي — بتتبني أول استخدام (portal.js بيناديها)
let _real = null;
function real() {
  if (_real) return _real;
  const D = require('./db');
  _real = create({
    db: D.db,
    now: () => D.now(),
    audit: (by, action, entity, id, detail) => { try { D.audit(by, action, entity, id, detail); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'transportplans.js:655' }); } catch (x) {} } },
    settings: () => D.getSettings(),
    saveSetting: (k, v, by) => D.setSetting(k, v, by),
    insertOffer: (row, by) => D.insert('offers', row, by),
  });
  return _real;
}

module.exports = {
  create,
  get: () => real(),
  ensure: () => real().ensure(),
  serve: (p, method, c) => real().serve(p, method, c),
  FREQ, STATUS, DEFAULT_BANNED, PERMIT_REQS, REMIND_DAYS, PRICE_ALERT_PCT, MAX_PLANS, SEED_TEMPLATES,
};
