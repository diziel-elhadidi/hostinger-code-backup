'use strict';
// ============================================================================
// contractplans.js — خطط النقل المتعاقد عليها (بنود العميل)
//   2657 كيان الخطة   · 2658 الاعتماد (مسودة ← معتمدة ← شغالة)
//   2659 توليد الطلبات بالسعر المتفق · 2660 عدّاد الكمية
//   2661 مطابقة السداد · 2662 إصدار جديد · 2664 إيقاف مؤقت واستئناف
// ----------------------------------------------------------------------------
// الفرق عن transportplans.js: transportplans وصفة خط (من/إلى + بضاعة + تكرار) بتتسعّر
// من محرك التسعير وبتتحول لطلب واحد. اللي هنا **عقد كمية**: العميل متفق على كمية
// إجمالية (نقلات أو طن) بسعر متفق عليه، مع مقاول وجدول سداد وجدول زمني، والطلبات
// بتتولد منها بنفس السعر المتفق — من غير أي تسعير جديد ومن غير أي سعر في الإدخال.
//
// الموديول مستقل: كل التبعيات بتتحقن (db / now / audit / settings / insertOffer / canApprove)
// عشان الاختبارات تشتغل من غير سيرفر ومن غير قاعدة حقيقية (نفس نمط transportplans.js).
//
// الراوتات: /api/portal/contract-plans/* — بتتسجل في portal.js بسطر واحد (serve).
// ============================================================================

const STATUS = { DRAFT: 'مسودة', APPROVED: 'معتمدة', ACTIVE: 'شغالة', CLOSED: 'مقفلة', CANCELLED: 'ملغاة' };
const UNITS = ['نقلة', 'طن'];
// نفس قايمة meta.js payment_methods — القيمة الافتراضية، والإعدادات بتغلبها
const DEFAULT_METHODS = ['نقدي', 'تحويل بنكي', 'إنستاباي', 'محفظة إلكترونية', 'فودافون كاش', 'شيك', 'مقاصة'];
const TOL = 0.5;          // تسامح مقارنة المبالغ (جنيه) والكميات

const crypto = require('node:crypto');
const r2 = (x) => Math.round((Number(x || 0) + Number.EPSILON) * 100) / 100;
const txt = (v) => String(v == null ? '' : v).trim();
const isoDay = (d) => String(d || '').slice(0, 10);
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

function create(opts) {
  const o = opts || {};
  const db = o.db;
  if (!db) throw new Error('contractplans: db مطلوب');
  const now = typeof o.now === 'function' ? o.now : () => new Date().toISOString();
  const audit = typeof o.audit === 'function' ? o.audit : () => {};
  const settingsOf = typeof o.settings === 'function' ? o.settings : () => ({});
  const insertOffer = typeof o.insertOffer === 'function' ? o.insertOffer : null;
  const canApprove = typeof o.canApprove === 'function' ? o.canApprove : null;
  const guard = typeof o.guard === 'function' ? o.guard : null;

  const fail = (status, message, code) => { const e = new Error(message); e.status = status; if (code) e.code = code; return e; };

  // ---------- الجداول ----------
  function ensure() {
    db.exec(`CREATE TABLE IF NOT EXISTS contract_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      party_code TEXT NOT NULL,
      name TEXT,
      contractor TEXT,
      from_place TEXT NOT NULL, to_place TEXT NOT NULL,
      cargo TEXT, truck_type TEXT NOT NULL,
      total_qty REAL NOT NULL, qty_unit TEXT NOT NULL DEFAULT 'نقلة',
      agreed_price REAL NOT NULL, price_unit TEXT, cur TEXT NOT NULL DEFAULT 'EGP',
      start_date TEXT, end_date TEXT,
      status TEXT NOT NULL DEFAULT 'مسودة',
      version INTEGER NOT NULL DEFAULT 1,
      paused INTEGER NOT NULL DEFAULT 0, pause_reason TEXT, paused_at TEXT,
      approved_by TEXT, approved_at TEXT, started_at TEXT,
      notes TEXT,
      created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS ix_cp_party ON contract_plans(party_code, status)');
    db.exec('CREATE INDEX IF NOT EXISTS ix_cp_status ON contract_plans(status, paused)');

    db.exec(`CREATE TABLE IF NOT EXISTS contract_plan_schedule (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      seq INTEGER NOT NULL,
      due_date TEXT NOT NULL,
      amount REAL NOT NULL,
      method TEXT,
      note TEXT,
      paid REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS ix_cps_plan ON contract_plan_schedule(plan_id, seq)');

    // الطلبات المتولدة من الخطة (2659) — كل طلب بيحمل إصدار الخطة اللي ولّده
    db.exec(`CREATE TABLE IF NOT EXISTS contract_plan_orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      offer TEXT NOT NULL,
      qty REAL NOT NULL, qty_unit TEXT NOT NULL,
      price REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP',
      state TEXT NOT NULL DEFAULT 'متولد',
      at TEXT NOT NULL, by TEXT, delivered_at TEXT
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS ix_cpo_plan ON contract_plan_orders(plan_id, state)');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_cpo_offer ON contract_plan_orders(offer)');

    // السداد الفعلي (2661) — كل قسط بيتطابق مع سطر جدول السداد اللي اتخصم منه
    db.exec(`CREATE TABLE IF NOT EXISTS contract_plan_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      schedule_id INTEGER,
      at TEXT NOT NULL, paid_on TEXT NOT NULL,
      amount REAL NOT NULL, method TEXT, ref TEXT, note TEXT,
      method_mismatch INTEGER NOT NULL DEFAULT 0,
      late INTEGER NOT NULL DEFAULT 0,
      unmatched INTEGER NOT NULL DEFAULT 0,
      by TEXT
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS ix_cpp_plan ON contract_plan_payments(plan_id)');

    // إصدارات الخطة (2662) — لقطة كاملة لكل إصدار قبل أي تعديل، مالهاش تعديل ولا حذف
    db.exec(`CREATE TABLE IF NOT EXISTS contract_plan_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      version INTEGER NOT NULL,
      snapshot TEXT NOT NULL,
      reason TEXT NOT NULL,
      at TEXT NOT NULL, by TEXT
    )`);
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_cpv_plan ON contract_plan_versions(plan_id, version)');

    // تقديمات الوكلاء والموردين على الخطة (تعريف محمد الموسّع ٢٠٢٦-١٢-٢٨)
    //   جولة (round) لكل تقديم: التعديل بيبقى جولة جديدة، والقديم بيفضل في التاريخ.
    db.exec(`CREATE TABLE IF NOT EXISTS contract_plan_bids (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      party_code TEXT NOT NULL,
      kind TEXT NOT NULL,
      price REAL NOT NULL, price_unit TEXT, cur TEXT NOT NULL DEFAULT 'EGP',
      trucks INTEGER, available_from TEXT, note TEXT,
      status TEXT NOT NULL DEFAULT 'مقدّم',
      round INTEGER NOT NULL DEFAULT 1,
      at TEXT NOT NULL, by TEXT,
      decided_at TEXT, decided_by TEXT, decision_note TEXT
    )`);
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_cpb ON contract_plan_bids(plan_id, party_code, round)');
    db.exec('CREATE INDEX IF NOT EXISTS ix_cpb_plan ON contract_plan_bids(plan_id, status)');

    // تعاقدات بتتفتح على الخطة — لقطة + بصمة زي contractsign.js
    db.exec(`CREATE TABLE IF NOT EXISTS contract_plan_contracts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      plan_id INTEGER NOT NULL,
      party_code TEXT NOT NULL,
      kind TEXT,
      scope_qty REAL, scope_unit TEXT,
      price REAL, price_unit TEXT, cur TEXT NOT NULL DEFAULT 'EGP',
      status TEXT NOT NULL DEFAULT 'مسودة',
      snapshot TEXT, hash TEXT,
      sent_at TEXT, signed_at TEXT, signed_by TEXT, sign_ip TEXT,
      at TEXT NOT NULL, by TEXT
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS ix_cpc_plan ON contract_plan_contracts(plan_id, status)');

    // تاريخ النقلة على الطلب المتولد — الطاقة بتتحسب عليه، مش على وقت التوليد
    try {
      const oc = new Set(db.prepare("SELECT name FROM pragma_table_info('contract_plan_orders')").all().map((r) => r.name));
      if (!oc.has('trip_date')) db.exec('ALTER TABLE contract_plan_orders ADD COLUMN trip_date TEXT');
    } catch (e) { /* الجدول لسه ما اتعملش */ }

    // الأعمدة اللي اتضافت بعد أول نسخة من الجدول: CREATE TABLE IF NOT EXISTS مبيكملش
    // جدول موجود، فأي عمود جديد على نسخة قديمة بيتضاف بـALTER (نفس درس UJ-PLAN-20).
    const want = [
      ['name', 'TEXT'], ['contractor', 'TEXT'], ['cargo', 'TEXT'],
      ['price_unit', 'TEXT'], ['cur', "TEXT NOT NULL DEFAULT 'EGP'"],
      ['start_date', 'TEXT'], ['end_date', 'TEXT'],
      ['version', 'INTEGER NOT NULL DEFAULT 1'],
      ['paused', 'INTEGER NOT NULL DEFAULT 0'], ['pause_reason', 'TEXT'], ['paused_at', 'TEXT'],
      ['approved_by', 'TEXT'], ['approved_at', 'TEXT'], ['started_at', 'TEXT'], ['notes', 'TEXT'],
      ['pending_approval', 'TEXT'],
      ['entity_kind', 'TEXT'], ['entity_name', 'TEXT'], ['entity_ref', 'TEXT'], ['entity_profile', 'TEXT'],
      ['capacity_qty', 'REAL'], ['capacity_unit', 'TEXT'], ['capacity_per', 'TEXT'], ['capacity_action', 'TEXT'],
    ];
    try {
      const have = new Set(db.prepare("SELECT name FROM pragma_table_info('contract_plans')").all().map((r) => r.name));
      const added = [];
      for (const pair of want) if (!have.has(pair[0])) { db.exec('ALTER TABLE contract_plans ADD COLUMN ' + pair[0] + ' ' + pair[1]); added.push(pair[0]); }
      if (added.length) { try { audit('system', 'contract_plans_alter', 'contract_plans', null, { added }); } catch (e) { /* التدقيق اختياري */ } }
    } catch (e) { /* الجدول اتولد كامل دلوقتي */ }
  }

  // ---------- قوايم ----------
  // مفتاح بوابة النافذة الزمنية (plan_window_enforce). شغال افتراضيًا:
  // النقلة اللي تاريخها بره مدى الخطة بتترفض. لو محمد قال «تحذير بس» ده تغيير إعداد مش كود.
  function windowEnforce() {
    const S = settingsOf() || {};
    const v = S.plan_window_enforce;
    if (v === undefined || v === null || v === '') return true;
    if (v === false || v === 0) return false;
    const s = String(v).trim().toLowerCase();
    return !(s === '0' || s === 'off' || s === 'false' || s === 'لا' || s === 'مقفول');
  }

  function methods() {
    const S = settingsOf() || {};
    const v = S.payment_methods;
    return Array.isArray(v) && v.length ? v.map(String) : DEFAULT_METHODS.slice();
  }

  // قايمة المقاولين: الأطراف اللي نوعها/تصنيفها الضريبي «مقاول» (زي compute.js: عميل باطن = مقاول).
  // بترجع الكود والاسم بس — مفيش تليفون ولا فلوس ولا أي بيانات تجارية تانية.
  function contractors() {
    try {
      const rows = db.prepare("SELECT code, name_ar, name_en, type, tax_class FROM parties WHERE active=1 AND (tax_class='مقاول' OR type='عميل باطن') ORDER BY name_ar LIMIT 200").all();
      return rows.map((r) => ({ code: r.code, name: r.name_ar || r.name_en || r.code }));
    } catch (e) { return []; }
  }

  function lists() {
    return { units: UNITS.slice(), methods: methods(), contractors: contractors(), status: [STATUS.DRAFT, STATUS.APPROVED, STATUS.ACTIVE, STATUS.CLOSED, STATUS.CANCELLED] };
  }

  // ---------- التحقق ----------
  function contractorOf(code) {
    const c = txt(code);
    if (!c) return null;
    let row = null;
    try { row = db.prepare('SELECT code, type FROM parties WHERE code=?').get(c); } catch (e) { row = null; }
    if (!row) throw fail(400, 'المقاول «' + c + '» مش موجود في الأطراف');
    if (!txt(row.type)) throw fail(400, 'المقاول «' + c + '» نوعه فاضي — حدّد نوع الطرف الأول');
    return c;
  }

  // تحقق مجرد من جدول السداد — بيرجع الصفوف المرتبة ومبيلامسش القاعدة،
  // عشان أي رفض يبقى قبل أي كتابة (كانت المشكلة: تعديل مرفوض بيسيب لقطة إصدار).
  function validateSchedule(list, totalValue) {
    const arr = Array.isArray(list) ? list : [];
    if (!arr.length) return [];
    const ms = methods();
    const rows = arr.map((x, i) => {
      const due = isoDay(x && x.due_date);
      if (!isDay(due)) throw fail(400, 'موعد السداد رقم ' + (i + 1) + ' تاريخه مش سليم (YYYY-MM-DD)');
      const amount = Number(x && x.amount);
      if (!(amount > 0)) throw fail(400, 'مبلغ السداد رقم ' + (i + 1) + ' يجب أن يكون أكبر من صفر');
      const method = txt(x && x.method);
      if (!method) throw fail(400, 'طريقة السداد رقم ' + (i + 1) + ' مطلوبة');
      if (!ms.includes(method)) throw fail(400, 'طريقة السداد «' + method + '» مش من القايمة (' + ms.join(' · ') + ')');
      return { due_date: due, amount: r2(amount), method, note: txt(x && x.note) || null };
    }).sort((a, b) => (a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : 0));
    const sum = r2(rows.reduce((s, r) => s + r.amount, 0));
    if (Math.abs(sum - totalValue) > TOL) {
      throw fail(400, 'مجموع جدول السداد ' + sum + ' مش مطابق لقيمة الخطة ' + totalValue + ' — لازم يتساووا');
    }
    return rows;
  }

  function insertSchedule(planId, rows, at) {
    rows.forEach((r, i) => {
      db.prepare('INSERT INTO contract_plan_schedule (plan_id,seq,due_date,amount,method,note,paid,created_at) VALUES (?,?,?,?,?,?,0,?)')
        .run(planId, i + 1, r.due_date, r.amount, r.method, r.note, at);
    });
    return rows.length;
  }

  function normSchedule(planId, list, totalValue, at) {
    return insertSchedule(planId, validateSchedule(list, totalValue), at);
  }

  function scheduleOf(planId) {
    const today = isoDay(now());
    return db.prepare('SELECT * FROM contract_plan_schedule WHERE plan_id=? ORDER BY seq').all(planId)
      .map((r) => {
        const paid = r2(r.paid);
        const state = paid >= r2(r.amount) - 0.001 ? 'مدفوع' : paid > 0 ? 'جزئي' : (r.due_date < today ? 'متأخر' : 'مستحق');
        return { id: r.id, seq: r.seq, due_date: r.due_date, amount: r2(r.amount), method: r.method, note: r.note, paid, state };
      });
  }

  function rowOf(party, id) {
    const r = db.prepare('SELECT * FROM contract_plans WHERE id=? AND party_code=?').get(Number(id) || 0, String(party));
    return r || null;
  }

  function view(r) {
    if (!r) return null;
    const v = Object.assign({}, r);
    v.total_qty = r2(r.total_qty);
    v.agreed_price = r2(r.agreed_price);
    v.qty_unit = r.qty_unit || UNITS[0];
    v.price_unit = r.price_unit || v.qty_unit;
    v.total_value = r2(Number(r.total_qty) * Number(r.agreed_price));
    v.paused = !!r.paused;
    v.pending_approval = pendingOf(r);
    v.entity = { kind: r.entity_kind || null, name: r.entity_name || null, ref: r.entity_ref || null, profile: parseJSON(r.entity_profile) };
    v.capacity = { qty: r.capacity_qty == null ? null : r2(r.capacity_qty), unit: r.capacity_unit || null, per: r.capacity_per || null, action: r.capacity_action || null };
    v.version = Number(r.version) || 1;
    v.schedule = scheduleOf(r.id);
    v.paid_total = r2(v.schedule.reduce((s, x) => s + x.paid, 0));
    return v;
  }

  function list(party, filter) {
    const f = filter || {};
    let sql = 'SELECT * FROM contract_plans WHERE party_code=?';
    const args = [String(party)];
    if (f.status) { sql += ' AND status=?'; args.push(String(f.status)); }
    sql += ' ORDER BY id DESC LIMIT 200';
    return db.prepare(sql).all(...args).map((r) => {
      const v = view(r);
      return { id: v.id, name: v.name, from_place: v.from_place, to_place: v.to_place, truck_type: v.truck_type, contractor: v.contractor,
        total_qty: v.total_qty, qty_unit: v.qty_unit, agreed_price: v.agreed_price, cur: v.cur, total_value: v.total_value,
        start_date: v.start_date, end_date: v.end_date, status: v.status, version: v.version, paused: v.paused, paid_total: v.paid_total,
        moved: movedOf(v.id), committed: committedOf(v.id) };
    });
  }

  // ---------- 2657: كيان الخطة ----------
  function createPlan(party, input, by) {
    const b = input || {};
    const pcode = txt(party);
    if (!pcode) throw fail(400, 'الخطة لازم تكون على طرف');
    const from = txt(b.from_place), to = txt(b.to_place);
    if (!from || !to) throw fail(400, 'مكان التحميل ومكان التفريغ مطلوبين');
    if (from === to) throw fail(400, 'مكان التحميل ومكان التفريغ ماينفعش يكونوا نفس المكان');
    const truck = txt(b.truck_type);
    if (!truck) throw fail(400, 'نوع العربية مطلوب في الخطة');
    const qty = Number(b.total_qty);
    if (!(qty > 0)) throw fail(400, 'الكمية الإجمالية لازم تكون أكبر من صفر');
    const unit = txt(b.qty_unit) || UNITS[0];
    if (!UNITS.includes(unit)) throw fail(400, 'وحدة الكمية «' + unit + '» مش معروفة (نقلة / طن)');
    const price = Number(b.agreed_price);
    if (!(price > 0)) throw fail(400, 'السعر المتفق عليه لازم يكون أكبر من صفر');
    const priceUnit = txt(b.price_unit) || unit;
    if (!UNITS.includes(priceUnit)) throw fail(400, 'وحدة السعر «' + priceUnit + '» مش معروفة (نقلة / طن)');
    const cur = txt(b.cur) || 'EGP';
    const start = isoDay(b.start_date), end = isoDay(b.end_date);
    if (start && !isDay(start)) throw fail(400, 'تاريخ بداية الخطة مش سليم');
    if (end && !isDay(end)) throw fail(400, 'تاريخ نهاية الخطة مش سليم');
    if (start && end && end < start) throw fail(400, 'نهاية الخطة قبل بدايتها');
    const contractor = contractorOf(b.contractor);
    if (contractor && contractor === pcode) throw fail(400, 'العميل نفسه ماينفعش يكون المقاول');

    // قرار محمد ٢٨ ديسمبر: حصر الكيان إجباري للخطط الجديدة بس — الخطة القديمة
    // اللي من غير كيان مااتقفلتش ومااتوقفتش عن الاعتماد (الفحص هنا في الإنشاء بس).
    const cap = normCapacity(b, null);
    const entityIn = b.entity || { kind: b.entity_kind, name: b.entity_name, ref: b.entity_ref, profile: b.entity_profile };
    let entity = null;
    if (flagDefaultOn('plan_entity_required') || (entityIn && (entityIn.kind || entityIn.name))) entity = normEntity(entityIn, null);

    const at = now();
    const info = db.prepare(`INSERT INTO contract_plans
      (party_code,name,contractor,from_place,to_place,cargo,truck_type,total_qty,qty_unit,agreed_price,price_unit,cur,
       start_date,end_date,status,version,paused,notes,created_by,created_at,updated_at,
       entity_kind,entity_name,entity_ref,entity_profile,
       capacity_qty,capacity_unit,capacity_per,capacity_action)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(pcode, txt(b.name) || null, contractor, from, to, txt(b.cargo) || null, truck,
        r2(qty), unit, r2(price), priceUnit, cur, start || null, end || null,
        STATUS.DRAFT, 1, txt(b.notes) || null, by || null, at, at,
        entity ? entity.kind : null, entity ? entity.name : null, entity ? entity.ref : null, entity ? entity.profileRaw : null,
        cap.qty, cap.unit, cap.per, cap.action);
    const id = Number(info.lastInsertRowid);
    const totalValue = r2(r2(qty) * r2(price));
    normSchedule(id, b.schedule, totalValue, at);
    audit(by || null, 'contract_plan_create', 'contract_plans', String(id), { total_qty: r2(qty), unit, price: r2(price), contractor });
    return view(rowOf(pcode, id));
  }

  // ---------- 2658: الاعتماد (مسودة ← معتمدة ← شغالة) ----------
  // الحقول المعدلة المستنية اعتماد ديزل (فاضي = مفيش حاجة مستنية)
  function pendingOf(r) {
    try { const v = r && r.pending_approval ? JSON.parse(r.pending_approval) : []; return Array.isArray(v) ? v.map(String) : []; } catch (e) { return []; }
  }

  // اعتماد الحقول اللي اتغيرت بس — مش اعتماد الخطة من أول وجديد
  function approveFields(party, id, fields, actor, by) {
    const r = rowOrThrow(party, id);
    if (!staffOnly(actor, r)) throw fail(403, 'اعتماد التعديل قرار ديزل — مش من حساب العميل');
    const pend = pendingOf(r);
    if (!pend.length) throw fail(409, 'مفيش حقول مستنية اعتماد على الخطة دي');
    const want = Array.isArray(fields) && fields.length ? fields.map(String) : pend.slice();
    for (const f of want) if (!pend.includes(f)) throw fail(400, 'الحقل «' + f + '» مش من الحقول المستنية (' + pend.join(' · ') + ')');
    const left = pend.filter((f) => !want.includes(f));
    const at = now();
    db.prepare('UPDATE contract_plans SET pending_approval=?, approved_by=?, approved_at=?, updated_at=? WHERE id=? AND party_code=?')
      .run(left.length ? JSON.stringify(left) : null, r.approved_by || by || null, r.approved_at || at, at, r.id, String(party));
    audit(by || null, 'contract_plan_approve_fields', 'contract_plans', String(r.id), { approved: want, remaining: left });
    return view(rowOf(party, r.id));
  }

  function rowOrThrow(party, id) {
    const r = rowOf(party, id);
    if (!r) throw fail(404, 'الخطة غير موجودة');
    return r;
  }

  // مين يقدر يعتمد: الاعتماد قرار ديزل، مش العميل. الافتراضي: فاعل من الستاف بس،
  // واللي عايز قاعدة تانية بيحقنها بـopts.canApprove.
  function staffOnly(actor, r) {
    if (typeof canApprove === 'function') return !!canApprove(actor, r);
    return String(actor || '') === 'staff';
  }

  function approve(party, id, actor, by) {
    const r = rowOrThrow(party, id);
    if (!staffOnly(actor, r)) throw fail(403, 'اعتماد خطة النقل قرار ديزل — مش من حساب العميل');
    if (r.status !== STATUS.DRAFT) throw fail(409, 'الخطة «' + r.status + '» — الاعتماد بيتم على المسودة بس');
    if (!txt(r.contractor)) throw fail(400, 'مفيش مقاول على الخطة — الاعتماد محتاج مقاول');
    const sch = scheduleOf(r.id);
    if (!sch.length) throw fail(400, 'جدول السداد فاضي — الخطة ما تتعتمدش من غير مواعيد وطرق سداد');
    const total = r2(Number(r.total_qty) * Number(r.agreed_price));
    const sum = r2(sch.reduce((s, x) => s + x.amount, 0));
    if (Math.abs(sum - total) > TOL) throw fail(400, 'مجموع جدول السداد ' + sum + ' مش مطابق لقيمة الخطة ' + total);
    if (!txt(r.start_date) || !txt(r.end_date)) throw fail(400, 'الجدول الزمني ناقص — بداية ونهاية الخطة مطلوبين للاعتماد');
    const at = now();
    db.prepare('UPDATE contract_plans SET status=?, approved_by=?, approved_at=?, updated_at=? WHERE id=? AND party_code=? AND status=?')
      .run(STATUS.APPROVED, by || null, at, at, r.id, String(party), STATUS.DRAFT);
    audit(by || null, 'contract_plan_approve', 'contract_plans', String(r.id), { from: STATUS.DRAFT, to: STATUS.APPROVED });
    return view(rowOf(party, r.id));
  }

  function start(party, id, by) {
    const r = rowOrThrow(party, id);
    if (r.status !== STATUS.APPROVED) throw fail(409, 'الخطة «' + r.status + '» — التشغيل بيتم على المعتمدة بس');
    const today = isoDay(now());
    if (txt(r.end_date) && r.end_date < today) throw fail(400, 'نهاية الخطة عدّت (' + r.end_date + ') — ماينفعش تبدأ');
    const at = now();
    db.prepare('UPDATE contract_plans SET status=?, started_at=?, updated_at=? WHERE id=? AND party_code=? AND status=?')
      .run(STATUS.ACTIVE, at, at, r.id, String(party), STATUS.APPROVED);
    audit(by || null, 'contract_plan_start', 'contract_plans', String(r.id), { from: STATUS.APPROVED, to: STATUS.ACTIVE });
    return view(rowOf(party, r.id));
  }

  // ---------- 2659: توليد الطلبات بالسعر المتفق عليه ----------
  // الطلب بيتولد من الخطة: نفس الطرف والمسار والبضاعة ونوع العربية، والسعر **من الخطة**.
  // أي سعر أو خصم جاي مع طلب التوليد مرفوض — السعر المتفق هو اللي بيمشي.
  const ORDER_STATES = { NEW: 'متولد', DONE: 'منفذ' };

  function ordersOf(planId) {
    return db.prepare('SELECT * FROM contract_plan_orders WHERE plan_id=? ORDER BY id').all(Number(planId) || 0)
      .map((r) => ({ id: r.id, version: r.version, offer: r.offer, qty: r2(r.qty), qty_unit: r.qty_unit, price: r2(r.price), cur: r.cur, state: r.state, at: r.at, delivered_at: r.delivered_at }));
  }

  // الملتزم بيه = كل طلب اتولد ولسه مااتنفذش + المنفذ
  function committedOf(planId) {
    const rows = db.prepare("SELECT qty FROM contract_plan_orders WHERE plan_id=? AND state IN ('متولد','منفذ')").all(Number(planId) || 0);
    return r2(rows.reduce((s, r) => s + Number(r.qty || 0), 0));
  }

  function generate(party, id, input, by) {
    const r = rowOrThrow(party, id);
    if (r.status !== STATUS.ACTIVE) throw fail(409, 'الخطة «' + r.status + '» — التوليد على الخطة الشغالة بس');
    if (Number(r.paused)) throw fail(409, 'الخطة موقوفة مؤقتًا' + (txt(r.pause_reason) ? ' (' + r.pause_reason + ')' : '') + ' — مفيش توليد لحد الاستئناف');
    const pend = pendingOf(r);
    if (pend.length) throw fail(409, 'الحقول المعدلة مستنية اعتماد ديزل: ' + pend.join(' · ') + ' — مفيش توليد قبل الاعتماد');
    const b = input || {};
    if (b.price != null || b.unit_price != null) throw fail(400, 'السعر من الخطة المتفق عليها — الطلب مايجيبش سعر');
    const unit = r.qty_unit || UNITS[0];
    const each = r2(Number(b.qty) > 0 ? Number(b.qty) : 1);
    const count = Math.max(1, Math.trunc(Number(b.count) || 1));
    const total = r2(each * count);
    const committed = committedOf(r.id);
    const remaining = r2(Number(r.total_qty) - committed);
    if (remaining <= 0) throw fail(409, 'الكمية المتفق عليها خلصت — مفيش طلبات جديدة على الخطة دي');
    if (total > remaining + 0.001) throw fail(409, 'الكمية المطلوبة ' + total + ' أكبر من المتبقي ' + remaining + ' — عدّل الطلب أو اعمل إصدار بكمية أكبر');
    const price = r2(Number(r.agreed_price));
    const at = now();

    // النقلة لازم تكون جوه الإطار الزمني المتفق عليه في الخطة — النقل بيتزامن مع الخطة.
    // التمديد قرار موثّق: إصدار جديد بمدى أوسع (2662)، مش تجاوز صامت.
    const tripDay = isoDay(b.date || at);
    if (!isDay(tripDay)) throw fail(400, 'تاريخ النقلة مش سليم');
    const startDay = isoDay(r.start_date), endDay = isoDay(r.end_date);
    const outside = (startDay && tripDay < startDay) || (endDay && tripDay > endDay);
    const warnings = [];
    if (outside) {
      const msg = 'تاريخ النقلة ' + tripDay + ' بره مدى الخطة (' + (startDay || 'مفتوح') + ' ← ' + (endDay || 'مفتوح') + ')';
      if (windowEnforce()) throw fail(409, msg + ' — مدّد الخطة بإصدار جديد بمدى أوسع الأول');
      warnings.push(msg);
      audit(by || null, 'contract_plan_window_warn', 'contract_plans', String(r.id), { date: tripDay, start_date: startDay || null, end_date: endDay || null });
    }

    // بوابة طاقة التشغيل — مقفولة افتراضيًا (plan_capacity_gate) لحد ما الدفعات تخلص.
    // لما تتفتح: التعدي رفض ٤٠٩، إلا لو capacity_action=تحذير بيمر ويسجل.
    const capacityWarnings = [];
    if (flagDefaultOn('plan_capacity_gate')) {   // قرار محمد: الطاقة شغالة (نقلة/يوم · رفض)
      const cap = capacityOf(r, tripDay);
      if (cap.limit != null) {
        const need = unit === 'طن' ? r2(each * count) : count;
        const after = unit === 'طن' ? r2(cap.used + need) : cap.used + need;
        if (after > cap.limit + 0.001) {
          const msg = 'طاقة التشغيل خلصت: السقف ' + cap.limit + ' ' + cap.unit + '/' + cap.per + ' · مستخدم ' + cap.used + ' · مطلوب ' + need;
          if (cap.action === 'رفض') throw fail(409, msg);
          capacityWarnings.push(msg);
          audit(by || null, 'contract_plan_capacity_warn', 'contract_plans', String(r.id), { limit: cap.limit, used: cap.used, need, unit: cap.unit, per: cap.per, day: tripDay });
        }
      }
    }

    const orders = [];
    for (let i = 0; i < count; i++) {
      const row = {
        date: tripDay,
        client: String(party),
        from_place: r.from_place, to_place: r.to_place,
        cargo: r.cargo || null, truck_type: r.truck_type,
        tons: unit === 'طن' ? each : null,
        trucks_needed: 1,
        status: 'جديد', source: 'تطبيق',
        notes: 'من خطة نقل متعاقد عليها #' + r.id + ' إصدار ' + (Number(r.version) || 1),
      };
      if (unit === 'طن') { row.unit = 'طن'; row.qty_plan = each; row.unit_price = price; row.price = r2(each * price); }
      else { row.unit = 'نقلة'; row.qty_plan = 1; row.unit_price = price; row.price = price; }
      // بوابة الائتمان زي أي مسار إنشاء طلب — بتتحقن في الاختبار، ومفيش تخطي
      if (typeof guard === 'function') guard(String(party), { username: by || null }, row, { value: r2(row.price || 0), where: 'contractplans.generate' });
      else if (!insertOffer) require('./createguard').guard(String(party), { username: by || null }, row, { value: r2(row.price || 0), where: 'contractplans.generate' });
      let code;
      if (insertOffer) code = insertOffer(row, by);
      else { const D = require('./db'); code = D.insert('offers', row, by); }
      try { require('./orgteam').stampRole(code, 'ops'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'contractplans.js:stampRole' }); } catch (e2) {} }
      db.prepare('INSERT INTO contract_plan_orders (plan_id,version,offer,qty,qty_unit,price,cur,state,at,by,trip_date) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
        .run(r.id, Number(r.version) || 1, String(code), each, unit, price, r.cur || 'EGP', ORDER_STATES.NEW, at, by || null, tripDay);
      orders.push({ offer: String(code), qty: each, qty_unit: unit, price });
    }
    audit(by || null, 'contract_plan_generate', 'contract_plans', String(r.id), { orders: orders.length, qty: total, unit, price });
    return { ok: true, plan: r.id, version: Number(r.version) || 1, orders, committed: committedOf(r.id), remaining: r2(Number(r.total_qty) - committedOf(r.id)), date: tripDay, window_warnings: warnings, capacity_warnings: capacityWarnings };
  }

  // الخطط اللي يحق للـcron يولّد منها النهاردة (شغالة · مش موقوفة · جوه الجدول الزمني · لسه فيها متبقي)
  function due(today) {
    const d = isoDay(today || now());
    return db.prepare("SELECT id, party_code, total_qty FROM contract_plans WHERE status=? AND paused=0 AND (start_date IS NULL OR start_date<=?) AND (end_date IS NULL OR end_date>=?)")
      .all(STATUS.ACTIVE, d, d)
      .filter((r) => committedOf(r.id) + 0.001 < Number(r.total_qty))
      .map((r) => ({ id: r.id, party_code: r.party_code, total_qty: r2(r.total_qty), committed: committedOf(r.id), remaining: r2(Number(r.total_qty) - committedOf(r.id)) }));
  }

  // CLIENT-TRANSPORT-PLAN-AUTO-ORDERS: due() كانت موجودة ومحدش بيناديها — الخطة كانت بتفضل ورق.
  // التيك بيولّد طلب واحد لكل خطة في يوم النقلة، **مرة واحدة في اليوم على الأكثر**، وidempotent
  // على (الخطة + يوم النقلة): لو اشتغل مرتين مش بيولّد طلبين لنفس اليوم.
  function tick(today) {
    const d = isoDay(today || now());
    const out = { day: d, plans: 0, created: 0, skipped: 0, errors: [] };
    // AUTO-ORDERS-PER-PLAN-MARKER: العلامة بقت **لكل خطة** مش علامة عامة — العلامة العامة كانت
    //   بتخلي خطة واحدة ترمي في التيك تمنع إعادة المحاولة لباقي الخطط في نفس اليوم (نقص التزام).
    const dayMark = (planId) => { try { const r = db.prepare('SELECT v FROM settings WHERE k=?').get('plan_auto_orders_day:' + planId); return r && r.v; } catch (e) { return null; } };
    const setDayMark = (planId, v) => { try { db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)').run('plan_auto_orders_day:' + planId, v); } catch (e) { } };
    let list = [];
    try { list = due(d); } catch (e) { out.errors.push(String((e && e.message) || e)); return out; }
    for (const p of list) {
      out.plans++;
      try {
        if (dayMark(p.id) === d) { out.skipped++; continue; }
        const seen = db.prepare('SELECT 1 AS x FROM contract_plan_orders WHERE plan_id=? AND trip_date=? LIMIT 1').get(p.id, d);
        if (seen) { setDayMark(p.id, d); out.skipped++; continue; }
        // AUTO-ORDERS-QTY-FROM-CAPACITY: الكمية اليومية من طاقة الخطة (capacity_qty) مش ١ ثابت.
        //   خطة كميةها اليومية أكبر من عربية واحدة كانت بتتطلب عربية/يوم بس (نقص التزام).
        const cap = (() => { try { const r = db.prepare('SELECT capacity_qty FROM contract_plans WHERE id=?').get(p.id); return Number(r && r.capacity_qty) || 0; } catch (e) { return 0; } })();
        const rem = Number(p.remaining) || 0;
        const qty = Math.max(1, Math.min(cap > 0 ? cap : 1, rem > 0 ? rem : 1));
        const r = generate(p.party_code, p.id, { qty, count: 1, date: d }, 'plan-auto-orders');
        out.created += (r && r.orders ? r.orders.length : 0);
        setDayMark(p.id, d);
      } catch (e) {
        // الخطة اللي بتفشل مابتاخدش علامة اليوم — محاولة تانية ليها في نفس اليوم مسموحة.
        out.errors.push({ plan: p.id, error: String((e && e.message) || e) });
      }
    }
    try { audit('plan-auto-orders', 'contract_plan_auto_orders', 'contract_plans', null, { day: d, plans: out.plans, created: out.created, errors: out.errors.length }); } catch (e) { }
    return out;
  }

  // ---------- 2660: عدّاد الكمية (اتنقل كام من الإجمالي) ----------
  // تلات أرقام مختلفة عشان محدش يخلطهم:
  //   total = الكمية الإجمالية في العقد · committed = اللي اتولّد له طلب (متولد + منفذ)
  //   moved = اللي اتنفذ فعلًا (العدّاد الظاهر للعميل) · remaining = الإجمالي − الملتزم بيه
  function movedOf(planId) {
    const rows = db.prepare("SELECT qty FROM contract_plan_orders WHERE plan_id=? AND state='منفذ'").all(Number(planId) || 0);
    return r2(rows.reduce((s, r) => s + Number(r.qty || 0), 0));
  }

  function meter(party, id) {
    const r = rowOrThrow(party, id);
    const total = r2(Number(r.total_qty));
    const committed = committedOf(r.id);
    const moved = movedOf(r.id);
    const remaining = r2(total - committed);
    const orders = ordersOf(r.id);
    return {
      plan: r.id, qty_unit: r.qty_unit || UNITS[0], version: Number(r.version) || 1,
      total_qty: total, committed, moved, remaining,
      pct: total > 0 ? Math.round((moved / total) * 1000) / 10 : 0,
      over: moved > total + 0.001,
      orders: orders.length, open_orders: orders.filter((o) => o.state === ORDER_STATES.NEW).length,
      paused: !!r.paused, status: r.status,
    };
  }

  // تنفيذ طلب متولد: بينقل الكمية من «ملتزم» لـ«اتنقل» — والكمية ما تعدّيش كمية الطلب نفسه
  function markDelivered(party, id, offer, input, by) {
    const r = rowOrThrow(party, id);
    const code = txt(offer);
    if (!code) throw fail(400, 'رقم الطلب مطلوب');
    const ord = db.prepare('SELECT * FROM contract_plan_orders WHERE plan_id=? AND offer=?').get(r.id, code);
    if (!ord) throw fail(404, 'الطلب «' + code + '» مش متولد من الخطة دي');
    if (ord.state === ORDER_STATES.DONE) throw fail(409, 'الطلب «' + code + '» متنفذ بالفعل');
    const b = input || {};
    const qty = b.qty != null ? r2(Number(b.qty)) : r2(ord.qty);
    if (!(qty > 0)) throw fail(400, 'الكمية المنفذة لازم تكون أكبر من صفر');
    if (qty > r2(ord.qty) + 0.001) throw fail(400, 'الكمية المنفذة ' + qty + ' أكبر من كمية الطلب ' + r2(ord.qty));
    const at = now();
    db.prepare("UPDATE contract_plan_orders SET state='منفذ', qty=?, delivered_at=? WHERE id=?")
      .run(qty, at, ord.id);
    audit(by || null, 'contract_plan_delivered', 'contract_plans', String(r.id), { offer: code, qty });
    return { ok: true, meter: meter(party, r.id) };
  }

  // ---------- 2661: مطابقة السداد الفعلي بجدول السداد ----------
  // السداد بيتوزّع على جدول السداد بالترتيب (الأقدم الأول). كل تخصيص بيتسجل بسطر
  // مربوط بسطر الجدول، ومعه علمين: تأخير (السداد بعد الموعد) واختلاف طريقة (طريقة
  // السداد غير المتفق عليها). الزيادة عن إجمالي الجدول بتتسجل غير مطابقة (unmatched).
  function paymentsOf(planId) {
    return db.prepare('SELECT * FROM contract_plan_payments WHERE plan_id=? ORDER BY id').all(Number(planId) || 0)
      .map((r) => ({ id: r.id, schedule_id: r.schedule_id, paid_on: r.paid_on, amount: r2(r.amount), method: r.method, ref: r.ref, note: r.note, method_mismatch: !!r.method_mismatch, late: !!r.late, unmatched: !!r.unmatched }));
  }

  function pay(party, id, input, by) {
    const r = rowOrThrow(party, id);
    if (r.status === STATUS.CANCELLED) throw fail(409, 'الخطة ملغاة — مفيش سداد عليها');
    const b = input || {};
    const amount = r2(Number(b.amount));
    if (!(amount > 0)) throw fail(400, 'مبلغ السداد لازم يكون أكبر من صفر');
    const method = txt(b.method);
    if (!method) throw fail(400, 'طريقة السداد مطلوبة');
    if (!methods().includes(method)) throw fail(400, 'طريقة السداد «' + method + '» مش من القايمة (' + methods().join(' · ') + ')');
    const paidOn = isoDay(b.paid_on || b.date || now());
    if (!isDay(paidOn)) throw fail(400, 'تاريخ السداد مش سليم (YYYY-MM-DD)');
    const at = now();
    let left = amount;
    const allocations = [];
    for (const s of scheduleOf(r.id)) {
      if (left <= 0) break;
      const out = r2(s.amount - s.paid);
      if (out <= 0) continue;
      const take = r2(Math.min(out, left));
      db.prepare('UPDATE contract_plan_schedule SET paid=? WHERE id=?').run(r2(s.paid + take), s.id);
      const late = s.due_date < paidOn ? 1 : 0;
      const mismatch = s.method && s.method !== method ? 1 : 0;
      db.prepare('INSERT INTO contract_plan_payments (plan_id,schedule_id,at,paid_on,amount,method,ref,note,method_mismatch,late,unmatched,by) VALUES (?,?,?,?,?,?,?,?,?,?,0,?)')
        .run(r.id, s.id, at, paidOn, take, method, txt(b.ref) || null, txt(b.note) || null, mismatch, late, by || null);
      allocations.push({ seq: s.seq, due_date: s.due_date, amount: take, expected_method: s.method || null, late: !!late, method_mismatch: !!mismatch });
      left = r2(left - take);
    }
    if (left > 0) {
      db.prepare('INSERT INTO contract_plan_payments (plan_id,schedule_id,at,paid_on,amount,method,ref,note,method_mismatch,late,unmatched,by) VALUES (?,NULL,?,?,?,?,?,?,0,0,1,?)')
        .run(r.id, at, paidOn, left, method, txt(b.ref) || null, txt(b.note) || null, by || null);
    }
    const sch = scheduleOf(r.id);
    const paidTotal = r2(sch.reduce((s, x) => s + x.paid, 0));
    const total = r2(Number(r.total_qty) * Number(r.agreed_price));
    audit(by || null, 'contract_plan_pay', 'contract_plans', String(r.id), { amount, method, paid_on: paidOn, unmatched: left > 0 ? r2(left) : 0 });
    return {
      ok: true, plan: r.id, paid: r2(amount - left), unmatched: left > 0 ? r2(left) : 0, over: left > 0,
      allocations, schedule: sch, paid_total: paidTotal, outstanding: r2(total - paidTotal), total_value: total,
      late: allocations.some((a) => a.late), method_mismatch: allocations.some((a) => a.method_mismatch),
    };
  }

  // مطابقة مجردة: إيه اللي متسدد وإيه اللي لسه وإيه اللي اتأخر
  function reconcile(party, id) {
    const r = rowOrThrow(party, id);
    const sch = scheduleOf(r.id);
    const total = r2(Number(r.total_qty) * Number(r.agreed_price));
    const paidTotal = r2(sch.reduce((s, x) => s + x.paid, 0));
    const unmatched = r2(paymentsOf(r.id).filter((p) => p.unmatched).reduce((s, p) => s + p.amount, 0));
    return {
      plan: r.id, total_value: total, paid_total: paidTotal, outstanding: r2(total - paidTotal),
      unmatched, over: unmatched > 0,
      late: sch.filter((s) => s.state === 'متأخر').map((s) => s.seq),
      paid: sch.filter((s) => s.state === 'مدفوع').map((s) => s.seq),
      partial: sch.filter((s) => s.state === 'جزئي').map((s) => s.seq),
      schedule: sch,
    };
  }

  // ---------- 2662: تعديل الخطة بإصدار جديد مع حفظ القديم ----------
  // أي تعديل على خطة معتمدة/شغالة بيعمل إصدار جديد: الإصدار الحالي بيتحفظ بلقطة كاملة
  // (كل حقول الخطة + جدول السداد) قبل التغيير، والخطة ترجع مسودة تستنى اعتماد تاني.
  // الطلبات المتولدة قبل التعديل بتفضل مربوطة بإصدارها القديم — عمرها ما بتتبدل بأثر رجعي.
  const EDITABLE = ['name', 'cargo', 'truck_type', 'contractor', 'from_place', 'to_place', 'total_qty', 'qty_unit', 'agreed_price', 'price_unit', 'cur', 'start_date', 'end_date', 'notes'];

  function snapshotOf(r) {
    return JSON.stringify({
      plan: {
        id: r.id, party_code: r.party_code, name: r.name, contractor: r.contractor,
        from_place: r.from_place, to_place: r.to_place, cargo: r.cargo, truck_type: r.truck_type,
        total_qty: r2(r.total_qty), qty_unit: r.qty_unit, agreed_price: r2(r.agreed_price), price_unit: r.price_unit, cur: r.cur,
        start_date: r.start_date, end_date: r.end_date, status: r.status, version: Number(r.version) || 1, notes: r.notes,
        entity_kind: r.entity_kind || null, entity_name: r.entity_name || null, entity_ref: r.entity_ref || null, entity_profile: parseJSON(r.entity_profile),
        capacity_qty: r.capacity_qty == null ? null : r2(r.capacity_qty), capacity_unit: r.capacity_unit || null, capacity_per: r.capacity_per || null, capacity_action: r.capacity_action || null,
      },
      schedule: scheduleOf(r.id),
      orders: ordersOf(r.id),
    });
  }

  function versionsOf(party, id) {
    const r = rowOrThrow(party, id);
    return db.prepare('SELECT * FROM contract_plan_versions WHERE plan_id=? ORDER BY version').all(r.id)
      .map((v) => ({ version: v.version, reason: v.reason, at: v.at, by: v.by, snapshot: JSON.parse(v.snapshot) }));
  }

  function revise(party, id, changes, reason, by) {
    const r = rowOrThrow(party, id);
    if (r.status === STATUS.CANCELLED || r.status === STATUS.CLOSED) throw fail(409, 'الخطة «' + r.status + '» — ماينفعش تتعدل');
    const why = txt(reason);
    if (why.length < 5) throw fail(400, 'سبب التعديل مطلوب (٥ حروف على الأقل) — الإصدار القديم بيتحفظ بسبب التغيير');
    const b = changes || {};
    const next = {};
    for (const k of EDITABLE) if (Object.prototype.hasOwnProperty.call(b, k)) next[k] = b[k];
    if (!Object.keys(next).length && !Array.isArray(b.schedule)) throw fail(400, 'مفيش أي تغيير في التعديل');

    // الحقول الرقمية والتحقق منها على القيمة النهائية
    if (next.total_qty != null) { const q = Number(next.total_qty); if (!(q > 0)) throw fail(400, 'الكمية الجديدة لازم تكون أكبر من صفر'); next.total_qty = r2(q); }
    if (next.agreed_price != null) { const pr = Number(next.agreed_price); if (!(pr > 0)) throw fail(400, 'السعر الجديد لازم يكون أكبر من صفر'); next.agreed_price = r2(pr); }
    const finalQty = next.total_qty != null ? next.total_qty : r2(r.total_qty);
    const finalPrice = next.agreed_price != null ? next.agreed_price : r2(r.agreed_price);
    const committed = committedOf(r.id);
    if (finalQty + 0.001 < committed) throw fail(400, 'الكمية الجديدة ' + finalQty + ' أقل من اللي اتولّد له طلبات (' + committed + ') — قلّل الطلبات الأول');
    if (next.qty_unit != null && !UNITS.includes(String(next.qty_unit))) throw fail(400, 'وحدة الكمية الجديدة مش معروفة');
    if (next.price_unit != null && !UNITS.includes(String(next.price_unit))) throw fail(400, 'وحدة السعر الجديدة مش معروفة');
    if (next.contractor !== undefined) { const c = contractorOf(next.contractor); if (c && c === String(party)) throw fail(400, 'العميل نفسه ماينفعش يكون المقاول'); next.contractor = c; }
    const fStart = next.start_date !== undefined ? isoDay(next.start_date) : r.start_date;
    const fEnd = next.end_date !== undefined ? isoDay(next.end_date) : r.end_date;
    if (next.start_date !== undefined && fStart && !isDay(fStart)) throw fail(400, 'تاريخ البداية الجديد مش سليم');
    if (next.end_date !== undefined && fEnd && !isDay(fEnd)) throw fail(400, 'تاريخ النهاية الجديد مش سليم');
    if (fStart && fEnd && fEnd < fStart) throw fail(400, 'نهاية الخطة قبل بدايتها');
    if (next.from_place !== undefined && !txt(next.from_place)) throw fail(400, 'مكان التحميل مطلوب');
    if (next.to_place !== undefined && !txt(next.to_place)) throw fail(400, 'مكان التفريغ مطلوب');

    const at = now();
    const curVersion = Number(r.version) || 1;
    const newValue = r2(finalQty * finalPrice);

    // الجدول الجديد بيتحقق **قبل** أي كتابة: تعديل مرفوض مايسيبش لقطة ولا إصدار
    const newSchedule = Array.isArray(b.schedule) ? validateSchedule(b.schedule, newValue) : null;
    if (!newSchedule) {
      const sum = r2(scheduleOf(r.id).reduce((s, x) => s + x.amount, 0));
      if (Math.abs(sum - newValue) > TOL) {
        throw fail(400, 'قيمة الخطة بعد التعديل ' + newValue + ' وجدول السداد الحالي ' + sum + ' — لازم تبعت جدول سداد جديد مطابق');
      }
    }

    // لقطة الإصدار الحالي قبل أي تغيير
    db.prepare('INSERT INTO contract_plan_versions (plan_id,version,snapshot,reason,at,by) VALUES (?,?,?,?,?,?)')
      .run(r.id, curVersion, snapshotOf(r), why, at, by || null);

    const sets = [], args = [];
    for (const k of Object.keys(next)) { sets.push(k + '=?'); args.push(next[k] === '' ? null : next[k]); }
    if (next.start_date !== undefined) { const i = sets.indexOf('start_date=?'); args[i] = fStart || null; }
    if (next.end_date !== undefined) { const i = sets.indexOf('end_date=?'); args[i] = fEnd || null; }
    // قرار محمد ٢٠٢٦-١٢-٢٨ (عبر main): الاعتماد مرة واحدة، والموافقة على الفرق بس.
    //   التعديل اللي مبيلمسش كمية/سعر/مدى → الإصدار بيفضل معتمد وبيتولّد منه على طول.
    //   التعديل اللي بيلمس واحد منهم → الخطة تفضل معتمدة، والجينيريت بيتقفل لحد اعتماد
    //   الحقول اللي اتغيرت بس (approveFields) — مش اعتماد من أول وجديد.
    const MATERIAL = ['total_qty', 'agreed_price', 'start_date', 'end_date'];
    const changed = MATERIAL.filter((k) => {
      if (next[k] === undefined) return false;
      const before = k === 'start_date' ? (isoDay(r.start_date) || '') : k === 'end_date' ? (isoDay(r.end_date) || '') : r2(r[k]);
      const after = k === 'start_date' ? (fStart || '') : k === 'end_date' ? (fEnd || '') : r2(next[k]);
      return String(before) !== String(after);
    });
    sets.push('version=?', 'updated_at=?');
    args.push(curVersion + 1, at);
    if (changed.length) { sets.push('pending_approval=?'); args.push(JSON.stringify(changed)); }
    args.push(r.id, String(party));
    db.prepare('UPDATE contract_plans SET ' + sets.join(', ') + ' WHERE id=? AND party_code=?').run(...args);

    if (newSchedule) {
      db.prepare('DELETE FROM contract_plan_schedule WHERE plan_id=?').run(r.id);
      insertSchedule(r.id, newSchedule, at);
    }
    audit(by || null, 'contract_plan_revise', 'contract_plans', String(r.id), { from_version: curVersion, to_version: curVersion + 1, reason: why, changes: Object.keys(next), pending_approval: changed });
    return view(rowOf(party, r.id));
  }

  // ---------- 2664: إيقاف مؤقت واستئناف ----------
  // الإيقاف بيمنع التوليد الجديد بس. الكمية الإجمالية والجدول الزمني **مايتلمسوش**،
  // والطلبات المتولدة قبل الإيقاف بتفضل زي ما هي (ولا واحدة بتتلغي).
  function pause(party, id, reason, by) {
    const r = rowOrThrow(party, id);
    if (r.status !== STATUS.ACTIVE) throw fail(409, 'الخطة «' + r.status + '» — الإيقاف على الخطة الشغالة بس');
    if (Number(r.paused)) throw fail(409, 'الخطة موقوفة بالفعل');
    const why = txt(reason);
    if (why.length < 3) throw fail(400, 'سبب الإيقاف مطلوب (٣ حروف على الأقل)');
    const at = now();
    db.prepare('UPDATE contract_plans SET paused=1, pause_reason=?, paused_at=?, updated_at=? WHERE id=? AND party_code=? AND status=? AND paused=0')
      .run(why, at, at, r.id, String(party), STATUS.ACTIVE);
    audit(by || null, 'contract_plan_pause', 'contract_plans', String(r.id), { reason: why });
    return view(rowOf(party, r.id));
  }

  function resume(party, id, by) {
    const r = rowOrThrow(party, id);
    if (r.status !== STATUS.ACTIVE) throw fail(409, 'الخطة «' + r.status + '» — الاستئناف على الخطة الشغالة بس');
    if (!Number(r.paused)) throw fail(409, 'الخطة مش موقوفة');
    const at = now();
    db.prepare('UPDATE contract_plans SET paused=0, pause_reason=NULL, paused_at=NULL, updated_at=? WHERE id=? AND party_code=? AND paused=1')
      .run(at, r.id, String(party));
    audit(by || null, 'contract_plan_resume', 'contract_plans', String(r.id), { was_paused_at: r.paused_at || null, reason: r.pause_reason || null });
    return view(rowOf(party, r.id));
  }

  // ==========================================================================
  // تعريف محمد الموسّع للخطة (٢٠٢٦-١٢-٢٨): حصر الكيان · طاقة التشغيل ·
  // تقديمات الوكلاء والموردين · تعاقدات على الخطة.
  // قرارات محمد: الطاقة نقلة/يوم والتعدي رفض · قبول التقديم للستاف ·
  // العقد بيتفتح تلقائي عند القبول · الكيان إجباري للخطط الجديدة بس.
  // ==========================================================================
  const ENTITY_KINDS = ['مصنع', 'مزرعة', 'غير ذلك'];
  const BID_KINDS = ['وكيل', 'مورد'];
  const BID = { NEW: 'مقدّم', ACCEPTED: 'مقبول', REJECTED: 'مرفوض', WITHDRAWN: 'مسحوب' };
  const CON = { DRAFT: 'مسودة', SENT: 'مرسل', SIGNED: 'موقّع', CANCELLED: 'ملغي' };

  const parseJSON = (v) => { try { return v ? JSON.parse(v) : null; } catch (e) { return null; } };
  // مفتاح سلوك: مقفول افتراضيًا إلا لو الإعداد قال غير كده
  function flagOn(key) {
    const S = settingsOf() || {};
    const v = S[key];
    if (v === undefined || v === null || v === '') return false;
    if (v === false || v === 0) return false;
    const t = String(v).trim().toLowerCase();
    return !(t === '0' || t === 'off' || t === 'false' || t === 'لا' || t === 'مقفول');
  }
  // مفتاح شغال افتراضيًا (بيتقفل بإعداد صريح)
  function flagDefaultOn(key) {
    const S = settingsOf() || {};
    const v = S[key];
    if (v === undefined || v === null || v === '') return true;
    if (v === false || v === 0) return false;
    const t = String(v).trim().toLowerCase();
    return !(t === '0' || t === 'off' || t === 'false' || t === 'لا' || t === 'مقفول');
  }
  function planById(id) {
    const r = db.prepare('SELECT * FROM contract_plans WHERE id=?').get(Number(id) || 0);
    if (!r) throw fail(404, 'الخطة غير موجودة');
    return r;
  }
  function partyOf(code) {
    const c = txt(code);
    if (!c) throw fail(400, 'كود الطرف مطلوب');
    const r = db.prepare('SELECT code, type, name_ar, status FROM parties WHERE code=?').get(c)   // COLUMN-NAMES-EXIST: parties مالهاش عمود active — الحالة في status;
    if (!r) throw fail(404, 'الطرف «' + c + '» مش موجود');
    return r;
  }

  // ---------- ٤) حصر الكيان ----------
  function normEntity(input, base) {
    const b = input || {};
    const kind = txt(b.kind) || txt(base && base.kind);
    if (!kind) throw fail(400, 'نوع الكيان مطلوب (مصنع · مزرعة · غير ذلك)');
    if (!ENTITY_KINDS.includes(kind)) throw fail(400, 'نوع الكيان «' + kind + '» مش معروف (' + ENTITY_KINDS.join(' · ') + ')');
    let profile = base ? base.profileRaw : null;
    if (b.profile !== undefined) {
      if (b.profile === null) profile = null;
      else {
        if (typeof b.profile !== 'object' || Array.isArray(b.profile)) throw fail(400, 'وصف الكيان لازم يكون كائن (مفتاح/قيمة)');
        profile = JSON.stringify(b.profile);
      }
    }
    return {
      kind,
      name: b.name !== undefined ? (txt(b.name) || null) : (base ? base.name : null),
      ref: b.ref !== undefined ? (txt(b.ref) || null) : (base ? base.ref : null),
      profileRaw: profile,
    };
  }

  function normCapacity(input, base) {
    const b = input || {};
    const has = (k) => Object.prototype.hasOwnProperty.call(b, k);
    let qty = base && base.qty != null ? base.qty : null;
    if (has('capacity_qty')) {
      if (b.capacity_qty === null || b.capacity_qty === '') qty = null;
      else {
        const n = Number(b.capacity_qty);
        if (!(n > 0)) throw fail(400, 'طاقة التشغيل لازم تكون أكبر من صفر');
        qty = r2(n);
      }
    }
    const unit = has('capacity_unit') ? (txt(b.capacity_unit) || 'نقلة') : ((base && base.unit) || 'نقلة');
    if (!['نقلة', 'طن', 'عربية'].includes(unit)) throw fail(400, 'وحدة الطاقة «' + unit + '» مش معروفة');
    const per = has('capacity_per') ? (txt(b.capacity_per) || 'يوم') : ((base && base.per) || 'يوم');
    if (!['يوم', 'أسبوع'].includes(per)) throw fail(400, 'مدة الطاقة «' + per + '» مش معروفة');
    const action = has('capacity_action') ? (txt(b.capacity_action) || 'رفض') : ((base && base.action) || 'رفض');
    if (!['رفض', 'تحذير'].includes(action)) throw fail(400, 'سلوك التعدي «' + action + '» مش معروف');
    return { qty, unit, per, action };
  }

  function setCapacity(party, id, input, by) {
    const r = rowOrThrow(party, id);
    const cap = normCapacity(input, { qty: r.capacity_qty == null ? null : r2(r.capacity_qty), unit: r.capacity_unit, per: r.capacity_per, action: r.capacity_action });
    const at = now();
    const before = { qty: r.capacity_qty == null ? null : r2(r.capacity_qty), unit: r.capacity_unit || null, per: r.capacity_per || null, action: r.capacity_action || null };
    db.prepare('UPDATE contract_plans SET capacity_qty=?, capacity_unit=?, capacity_per=?, capacity_action=?, updated_at=? WHERE id=? AND party_code=?')
      .run(cap.qty, cap.unit, cap.per, cap.action, at, r.id, String(party));
    audit(by || null, 'contract_plan_capacity', 'contract_plans', String(r.id), { before, after: cap });
    return view(rowOf(party, r.id));
  }

  function setEntity(party, id, input, by) {
    const r = rowOrThrow(party, id);
    const e = normEntity(input, { kind: r.entity_kind || null, name: r.entity_name || null, ref: r.entity_ref || null, profileRaw: r.entity_profile });
    const at = now();
    const before = { kind: r.entity_kind || null, name: r.entity_name || null, ref: r.entity_ref || null, profile: parseJSON(r.entity_profile) };
    const changed = String(before.kind) !== String(e.kind) || String(before.name) !== String(e.name) || String(before.ref) !== String(e.ref) || String(r.entity_profile || '') !== String(e.profileRaw || '');
    if (!changed) throw fail(400, 'مفيش أي تغيير في بيانات الكيان');
    // تعديل بعد الاعتماد = إصدار جديد بلقطة (الكيان مش من حقول الاعتماد الجوهري)
    const curVersion = Number(r.version) || 1;
    if (r.approved_at) {
      db.prepare('INSERT INTO contract_plan_versions (plan_id,version,snapshot,reason,at,by) VALUES (?,?,?,?,?,?)')
        .run(r.id, curVersion, snapshotOf(r), 'تعديل بيانات الكيان بعد الاعتماد', at, by || null);
    }
    const nextVersion = r.approved_at ? curVersion + 1 : curVersion;
    db.prepare('UPDATE contract_plans SET entity_kind=?, entity_name=?, entity_ref=?, entity_profile=?, version=?, updated_at=? WHERE id=? AND party_code=?')
      .run(e.kind, e.name, e.ref, e.profileRaw, nextVersion, at, r.id, String(party));
    audit(by || null, 'contract_plan_entity', 'contract_plans', String(r.id), { before, after: { kind: e.kind, name: e.name, ref: e.ref, profile: parseJSON(e.profileRaw) }, version: nextVersion });
    return view(rowOf(party, r.id));
  }

  // ---------- ١) طاقة التشغيل: نقلة/يوم، والتعدي رفض ----------
  function capacityAction(r) {
    const a = txt(r && r.capacity_action);
    return a === 'تحذير' ? 'تحذير' : 'رفض';
  }
  function capacityOf(plan, day) {
    const r = typeof plan === 'object' && plan ? plan : planById(plan);
    const limit = r.capacity_qty == null ? null : r2(r.capacity_qty);
    const unit = txt(r.capacity_unit) || 'نقلة';
    const per = txt(r.capacity_per) || 'يوم';
    const d = isoDay(day || now());
    if (!isDay(d)) throw fail(400, 'اليوم مش سليم');
    let from = d, to = d;
    if (per === 'أسبوع') {
      const dt = new Date(d + 'T00:00:00Z');
      const wd = (dt.getUTCDay() + 6) % 7;              // الاثنين = ٠
      const st = new Date(dt.getTime() - wd * 86400000);
      const en = new Date(st.getTime() + 6 * 86400000);
      from = st.toISOString().slice(0, 10);
      to = en.toISOString().slice(0, 10);
    }
    const rows = db.prepare("SELECT qty, trip_date, at FROM contract_plan_orders WHERE plan_id=? AND state IN ('متولد','منفذ')").all(r.id)
      .map((x) => ({ qty: Number(x.qty || 0), day: isoDay(x.trip_date) || isoDay(x.at) }))
      .filter((x) => x.day >= from && x.day <= to);
    const used = unit === 'طن' ? r2(rows.reduce((a, x) => a + x.qty, 0)) : rows.length;
    const remaining = limit == null ? null : r2(limit - used);
    return { plan: r.id, unit, per, from, to, limit, used, remaining, over: limit != null && used > limit + 0.001, orders: rows.length, action: capacityAction(r) };
  }

  // ---------- ٢) تقديمات الوكلاء والموردين ----------
  function bidsOpen(r) {
    if (!flagDefaultOn('plan_bids_gate')) return true;   // مقفول = التقديم مفتوح
    return r.status === STATUS.ACTIVE && !Number(r.paused);
  }
  function bidsOf(planId) {
    return db.prepare('SELECT * FROM contract_plan_bids WHERE plan_id=? ORDER BY id').all(Number(planId) || 0)
      .map((x) => ({ id: x.id, plan_id: x.plan_id, party_code: x.party_code, kind: x.kind, price: r2(x.price), price_unit: x.price_unit, cur: x.cur,
        trucks: x.trucks == null ? null : Number(x.trucks), available_from: x.available_from, note: x.note, status: x.status, round: Number(x.round) || 1,
        at: x.at, by: x.by, decided_at: x.decided_at, decided_by: x.decided_by, decision_note: x.decision_note }));
  }
  function addBid(party, planId, input, by) {
    const r = planById(planId);
    const p = partyOf(party);
    if (Number(p.active) === 0) throw fail(409, 'الطرف «' + p.code + '» موقوف — مش بيقدّم');
    const b = input || {};
    const kind = txt(b.kind);
    if (!BID_KINDS.includes(kind)) throw fail(400, 'نوع المقدّم لازم يكون وكيل أو مورد');
    const price = Number(b.price);
    if (!(price > 0)) throw fail(400, 'سعر التقديم لازم يكون أكبر من صفر');
    const trucks = b.trucks == null || b.trucks === '' ? null : Math.trunc(Number(b.trucks));
    if (trucks != null && !(trucks > 0)) throw fail(400, 'عدد العربيات لازم يكون أكبر من صفر');
    const from = b.available_from ? isoDay(b.available_from) : null;
    if (from && !isDay(from)) throw fail(400, 'تاريخ الإتاحة مش سليم');
    if (!bidsOpen(r)) throw fail(409, 'الخطة «' + r.status + '»' + (Number(r.paused) ? ' وموقوفة' : '') + ' — التقديم على الخطة وهي شغالة بس');
    const open = db.prepare("SELECT * FROM contract_plan_bids WHERE plan_id=? AND party_code=? AND status='مقدّم'").get(r.id, p.code);
    if (open) throw fail(409, 'عندك تقديم مفتوح على الخطة دي (جولة ' + open.round + ') — اسحبه الأول قبل ما تقدّم تاني');
    const round = (db.prepare('SELECT MAX(round) AS m FROM contract_plan_bids WHERE plan_id=? AND party_code=?').get(r.id, p.code).m || 0) + 1;
    const at = now();
    const info = db.prepare(`INSERT INTO contract_plan_bids (plan_id,party_code,kind,price,price_unit,cur,trucks,available_from,note,status,round,at,by)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(r.id, p.code, kind, r2(price), txt(b.price_unit) || null, txt(b.cur) || 'EGP', trucks, from, txt(b.note) || null, BID.NEW, round, at, by || p.code);
    audit(by || null, 'contract_plan_bid', 'contract_plans', String(r.id), { party: p.code, kind, price: r2(price), round });
    return bidsOf(r.id).find((x) => x.id === Number(info.lastInsertRowid));
  }
  function withdrawBid(party, planId, bidId, by) {
    const r = planById(planId);
    const bid = db.prepare('SELECT * FROM contract_plan_bids WHERE id=? AND plan_id=?').get(Number(bidId) || 0, r.id);
    if (!bid) throw fail(404, 'التقديم غير موجود');
    if (String(bid.party_code) !== txt(party)) throw fail(403, 'ده تقديم طرف تاني');
    if (bid.status !== BID.NEW) throw fail(409, 'التقديم «' + bid.status + '» — السحب على المقدّم بس');
    db.prepare('UPDATE contract_plan_bids SET status=?, decided_at=?, decided_by=? WHERE id=? AND status=?').run(BID.WITHDRAWN, now(), by || null, bid.id, BID.NEW);
    audit(by || null, 'contract_plan_bid_withdraw', 'contract_plans', String(r.id), { bid: bid.id, party: bid.party_code, round: bid.round });
    return bidsOf(r.id).find((x) => x.id === bid.id);
  }
  // القرار للستاف (ديزل). القبول بيفتح عقد مسودة جاهز للإرسال على نفس الطرف.
  function decideBid(planId, bidId, action, note, by) {
    const r = planById(planId);
    const bid = db.prepare('SELECT * FROM contract_plan_bids WHERE id=? AND plan_id=?').get(Number(bidId) || 0, r.id);
    if (!bid) throw fail(404, 'التقديم غير موجود');
    const st = txt(action) === 'accept' ? BID.ACCEPTED : txt(action) === 'reject' ? BID.REJECTED : null;
    if (!st) throw fail(400, 'القرار لازم يكون accept أو reject');
    if (bid.status !== BID.NEW) throw fail(409, 'التقديم «' + bid.status + '» — القرار على المقدّم بس');
    db.prepare('UPDATE contract_plan_bids SET status=?, decided_at=?, decided_by=?, decision_note=? WHERE id=? AND status=?')
      .run(st, now(), by || null, txt(note) || null, bid.id, BID.NEW);
    audit(by || null, 'contract_plan_bid_' + txt(action), 'contract_plans', String(r.id), { bid: bid.id, party: bid.party_code, round: bid.round });
    let contract = null;
    if (st === BID.ACCEPTED && flagDefaultOn('plan_contract_on_accept')) {
      contract = openContract(r.id, { party_code: bid.party_code, kind: bid.kind, scope_qty: bid.trucks, scope_unit: 'عربية', price: bid.price, price_unit: bid.price_unit, cur: bid.cur }, by);
    }
    return { bid: bidsOf(r.id).find((x) => x.id === bid.id), contract };
  }

  // ---------- ٣) تعاقدات بتتفتح على الخطة ----------
  function contractSnapshot(r, b) {
    return JSON.stringify({
      plan: { id: r.id, version: Number(r.version) || 1, party_code: r.party_code, from_place: r.from_place, to_place: r.to_place, cargo: r.cargo,
        truck_type: r.truck_type, total_qty: r2(r.total_qty), qty_unit: r.qty_unit, agreed_price: r2(r.agreed_price), cur: r.cur,
        start_date: r.start_date, end_date: r.end_date },
      contract: { party_code: txt(b.party_code), kind: txt(b.kind), scope_qty: b.scope_qty == null ? null : r2(Number(b.scope_qty)),
        scope_unit: txt(b.scope_unit) || r.qty_unit, price: b.price == null ? null : r2(Number(b.price)), price_unit: txt(b.price_unit) || null, cur: txt(b.cur) || r.cur || 'EGP' },
    });
  }
  const hashOf = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
  function contractsOf(planId) {
    return db.prepare('SELECT * FROM contract_plan_contracts WHERE plan_id=? ORDER BY id').all(Number(planId) || 0)
      .map((x) => ({ id: x.id, plan_id: x.plan_id, party_code: x.party_code, kind: x.kind, scope_qty: x.scope_qty == null ? null : r2(x.scope_qty), scope_unit: x.scope_unit,
        price: x.price == null ? null : r2(x.price), price_unit: x.price_unit, cur: x.cur, status: x.status, hash: x.hash,
        at: x.at, by: x.by, sent_at: x.sent_at, signed_at: x.signed_at, signed_by: x.signed_by }));
  }
  function openContract(planId, input, by) {
    const r = planById(planId);
    const b = input || {};
    const p = partyOf(b.party_code);
    if (flagDefaultOn('plan_contracts_gate') && r.status !== STATUS.ACTIVE) throw fail(409, 'الخطة «' + r.status + '» — التعاقد على الخطة الشغالة بس');
    const snap = contractSnapshot(r, { party_code: p.code, kind: b.kind, scope_qty: b.scope_qty, scope_unit: b.scope_unit, price: b.price, price_unit: b.price_unit, cur: b.cur });
    const at = now();
    const info = db.prepare(`INSERT INTO contract_plan_contracts (plan_id,party_code,kind,scope_qty,scope_unit,price,price_unit,cur,status,snapshot,hash,at,by)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(r.id, p.code, txt(b.kind) || null, b.scope_qty == null ? null : r2(Number(b.scope_qty)), txt(b.scope_unit) || r.qty_unit || null,
        b.price == null ? null : r2(Number(b.price)), txt(b.price_unit) || null, txt(b.cur) || r.cur || 'EGP', CON.DRAFT, snap, hashOf(snap), at, by || null);
    audit(by || null, 'contract_plan_contract_open', 'contract_plans', String(r.id), { contract: Number(info.lastInsertRowid), party: p.code });
    return contractsOf(r.id).find((x) => x.id === Number(info.lastInsertRowid));
  }
  function sendContract(planId, contractId, by) {
    const r = planById(planId);
    const c = db.prepare('SELECT * FROM contract_plan_contracts WHERE id=? AND plan_id=?').get(Number(contractId) || 0, r.id);
    if (!c) throw fail(404, 'العقد غير موجود');
    if (c.status !== CON.DRAFT) throw fail(409, 'العقد «' + c.status + '» — الإرسال على المسودة بس');
    db.prepare('UPDATE contract_plan_contracts SET status=?, sent_at=? WHERE id=? AND status=?').run(CON.SENT, now(), c.id, CON.DRAFT);
    audit(by || null, 'contract_plan_contract_send', 'contract_plans', String(r.id), { contract: c.id, party: c.party_code });
    return contractsOf(r.id).find((x) => x.id === c.id);
  }
  function signContract(party, planId, contractId, input, by) {
    const r = planById(planId);
    const c = db.prepare('SELECT * FROM contract_plan_contracts WHERE id=? AND plan_id=?').get(Number(contractId) || 0, r.id);
    if (!c) throw fail(404, 'العقد غير موجود');
    if (String(c.party_code) !== txt(party)) throw fail(403, 'العقد ده على طرف تاني');
    if (c.status !== CON.SENT) throw fail(409, 'العقد «' + c.status + '» — التوقيع على العقد المرسل بس');
    // النسخة الثابتة هي المرجع: البصمة الحالية لازم تساوي اللي اتحفظت وقت الإرسال
    if (hashOf(c.snapshot) !== String(c.hash || '')) throw fail(409, 'العقد اتغيّر — اطلب نسخة جديدة قبل التوقيع');
    const b = input || {};
    db.prepare('UPDATE contract_plan_contracts SET status=?, signed_at=?, signed_by=?, sign_ip=? WHERE id=? AND status=?')
      .run(CON.SIGNED, now(), txt(b.name) || txt(party), txt(b.ip) || null, c.id, CON.SENT);
    audit(by || null, 'contract_plan_contract_sign', 'contract_plans', String(r.id), { contract: c.id, party: c.party_code, name: txt(b.name) || null });
    return contractsOf(r.id).find((x) => x.id === c.id);
  }

  // ---------- الراوتات ----------
  // العميل: خططه هو بس. الاعتماد/التوليد/الإيقاف قرارات ديزل — بتيجي من serveStaff.
  function serve(p, method, c) {
    if (!p || p[1] !== 'contract-plans') return false;
    const { u, b, send, bad, nf, forbid, context } = c;
    if (!u) { const e = new Error('سجّل الدخول'); e.status = 401; throw e; }
    const x = context(u);
    if (!x) throw nf('الطرف المرتبط بالحساب غير موجود');
    if (x.kind !== 'client') throw forbid('خطط النقل المتعاقد عليها لحسابات العملاء');
    const code = x.p.code;
    const seg = p[2] || '';
    const id = seg && /^\d+$/.test(seg) ? +seg : null;
    const act = p[3] || '';

    if (method === 'GET' && !seg) return send(c.res, 200, { plans: list(code), lists: lists() }), true;
    if (method === 'GET' && seg === 'lists') return send(c.res, 200, lists()), true;
    if (method === 'POST' && !seg) return send(c.res, 200, createPlan(code, b || {}, u.username)), true;
    if (id && method === 'GET' && !act) return send(c.res, 200, view(rowOrThrow(code, id))), true;
    if (id && method === 'GET' && act === 'meter') return send(c.res, 200, meter(code, id)), true;
    if (id && method === 'GET' && act === 'payments') return send(c.res, 200, reconcile(code, id)), true;
    if (id && method === 'GET' && act === 'versions') return send(c.res, 200, { versions: versionsOf(code, id) }), true;
    if (id && method === 'POST' && act === 'pay') return send(c.res, 200, pay(code, id, b || {}, u.username)), true;
    // قرار محمد ٢٠٢٦-١٢-٢٨: العميل يوقف خطته ويشغّلها تاني من عنده.
    //   pause/resume مقيدين بالطرف بتاع الحساب (code) — خطة حد تاني بتخرج 404 من rowOrThrow.
    if (id && method === 'POST' && act === 'pause') return send(c.res, 200, pause(code, id, (b && b.reason) || '', u.username)), true;
    if (id && method === 'POST' && act === 'resume') return send(c.res, 200, resume(code, id, u.username)), true;
    // العميل يشوف التقديمات والتعاقدات على خطته هو بس (rowOrThrow بيقيدها بطرفه)
    if (id && method === 'GET' && act === 'bids') { rowOrThrow(code, id); return send(c.res, 200, { bids: bidsOf(id) }), true; }
    if (id && method === 'GET' && act === 'contracts') { rowOrThrow(code, id); return send(c.res, 200, { contracts: contractsOf(id) }), true; }
    if (id && method === 'GET' && act === 'capacity') { rowOrThrow(code, id); return send(c.res, 200, capacityOf(id, (b && b.day) || null)), true; }
    return false;
  }

  // ديزل: كل الخطط، والاعتماد والتشغيل والتوليد والإصدارات والإيقاف
  function serveStaff(p, method, c) {
    if (!p || p[0] !== 'contract-plans') return false;
    const { b, send, bad, nf } = c;
    const by = (c.u && c.u.username) || 'staff';
    const seg = p[1] || '';
    const id = seg && /^\d+$/.test(seg) ? +seg : null;
    const act = p[2] || '';

    if (method === 'GET' && !seg) {
      const rows = db.prepare('SELECT * FROM contract_plans ORDER BY id DESC LIMIT 200').all();
      return send(c.res, 200, { plans: rows.map((r) => { const v = view(r); return { id: v.id, party_code: v.party_code, name: v.name, status: v.status, version: v.version, paused: v.paused, total_qty: v.total_qty, qty_unit: v.qty_unit, agreed_price: v.agreed_price, total_value: v.total_value, start_date: v.start_date, end_date: v.end_date }; }) }), true;
    }
    if (id && !act && method === 'GET') { const r = db.prepare('SELECT * FROM contract_plans WHERE id=?').get(id); if (!r) throw nf('الخطة غير موجودة'); return send(c.res, 200, view(r)), true; }
    if (id && method === 'POST' && act === 'approve') { const r = db.prepare('SELECT party_code FROM contract_plans WHERE id=?').get(id); if (!r) throw nf('الخطة غير موجودة'); return send(c.res, 200, approve(r.party_code, id, 'staff', by)), true; }
    if (id && method === 'POST' && act === 'start') { const r = db.prepare('SELECT party_code FROM contract_plans WHERE id=?').get(id); if (!r) throw nf('الخطة غير موجودة'); return send(c.res, 200, start(r.party_code, id, by)), true; }
    if (id && method === 'POST' && act === 'generate') { const r = db.prepare('SELECT party_code FROM contract_plans WHERE id=?').get(id); if (!r) throw nf('الخطة غير موجودة'); return send(c.res, 200, generate(r.party_code, id, b || {}, by)), true; }
    if (id && method === 'POST' && act === 'revise') { const r = db.prepare('SELECT party_code FROM contract_plans WHERE id=?').get(id); if (!r) throw nf('الخطة غير موجودة'); return send(c.res, 200, revise(r.party_code, id, b || {}, (b && b.reason) || '', by)), true; }
    if (id && method === 'POST' && act === 'approve-fields') { const r = db.prepare('SELECT party_code FROM contract_plans WHERE id=?').get(id); if (!r) throw nf('الخطة غير موجودة'); return send(c.res, 200, approveFields(r.party_code, id, (b && b.fields) || [], 'staff', by)), true; }
    if (id && method === 'POST' && act === 'pause') { const r = db.prepare('SELECT party_code FROM contract_plans WHERE id=?').get(id); if (!r) throw nf('الخطة غير موجودة'); return send(c.res, 200, pause(r.party_code, id, (b && b.reason) || '', by)), true; }
    if (id && method === 'GET' && act === 'payments') { const r = db.prepare('SELECT party_code FROM contract_plans WHERE id=?').get(id); if (!r) throw nf('الخطة غير موجودة'); return send(c.res, 200, reconcile(r.party_code, id)), true; }
    if (id && method === 'POST' && (act === 'pay' || act === 'payments')) { const r = db.prepare('SELECT party_code FROM contract_plans WHERE id=?').get(id); if (!r) throw nf('الخطة غير موجودة'); return send(c.res, 200, pay(r.party_code, id, b || {}, by)), true; }
    if (id && method === 'POST' && act === 'resume') { const r = db.prepare('SELECT party_code FROM contract_plans WHERE id=?').get(id); if (!r) throw nf('الخطة غير موجودة'); return send(c.res, 200, resume(r.party_code, id, by)), true; }
    // تعريف محمد الموسّع: تقديمات الوكلاء والموردين + تعاقدات على الخطة
    if (id && method === 'GET' && act === 'bids') return send(c.res, 200, { bids: bidsOf(id) }), true;
    if (id && method === 'POST' && act === 'bids' && p[3] && (p[4] === 'accept' || p[4] === 'reject')) {
      return send(c.res, 200, decideBid(id, +p[3], p[4], (b && b.note) || '', by)), true;
    }
    if (id && method === 'GET' && act === 'contracts') return send(c.res, 200, { contracts: contractsOf(id) }), true;
    if (id && method === 'POST' && act === 'contracts' && !p[3]) return send(c.res, 200, openContract(id, b || {}, by)), true;
    if (id && method === 'POST' && act === 'contracts' && p[3] && p[4] === 'send') return send(c.res, 200, sendContract(id, +p[3], by)), true;
    if (id && method === 'POST' && act === 'capacity') { const pr = db.prepare('SELECT party_code FROM contract_plans WHERE id=?').get(id); if (!pr) throw nf('الخطة غير موجودة'); return send(c.res, 200, setCapacity(pr.party_code, id, b || {}, by)), true; }
    if (id && method === 'GET' && act === 'capacity') return send(c.res, 200, capacityOf(id, (b && b.day) || null)), true;
    return false;
  }

  return {
    ensure, lists, methods,
    create: createPlan, view, list, rowOf, scheduleOf,
    approve, approveFields, start, staffOnly, rowOrThrow, pendingOf,
    setEntity, setCapacity, capacityOf, capacityAction, bidsOf, addBid, withdrawBid, decideBid, bidsOpen,
    contractsOf, openContract, sendContract, signContract,
    ENTITY_KINDS, BID_KINDS, BID, CON,
    generate, ordersOf, committedOf, due, tick,
    meter, movedOf, markDelivered,
    pay, paymentsOf, reconcile,
    revise, versionsOf, snapshotOf,
    pause, resume, serve, serveStaff,
    STATUS, UNITS, DEFAULT_METHODS,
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
    audit: (by, action, entity, id, detail) => { try { D.audit(by, action, entity, id, detail); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'contractplans.js:audit' }); } catch (x) {} } },
    settings: () => D.getSettings(),
    insertOffer: (row, by) => D.insert('offers', row, by),
  });
  return _real;
}

module.exports = {
  create,
  get: () => real(),
  ensure: () => real().ensure(),
  serve: (p, method, c) => real().serve(p, method, c),
  serveStaff: (p, method, c) => real().serveStaff(p, method, c),
  tick: (today) => real().tick(today),
  STATUS, UNITS, DEFAULT_METHODS,
};
