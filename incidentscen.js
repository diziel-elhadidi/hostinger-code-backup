'use strict';
/* ============================================================================
   incidentscen.js — سيناريوهات التشغيل الخمسة: وفاة · سرقة بضاعة · سرقة العربية
   أو الوقود · غش في الوزن أو المستندات · حجز العربية (مرور أو جمارك).
   ----------------------------------------------------------------------------
   البنود: UJ-DISP-11-4 · UJ-DISP-11-5 · UJ-DISP-11-6 · UJ-DISP-11-10 · UJ-DISP-11-11

   المشكلة اللي بيحلها: النوع كان ليه إجراء استجابة في disputeguide، لكن مفيش
   «مسار» يتسجل عليه الدليل اللي البند نفسه بيسميه — محضر، صور، مطالبة، قراءة
   سولار، وزن تاني، أيام حجز. النتيجة إن الواقعة تتسجل بنوعها وبس، والدليل يفضل
   في واتساب.

   اللي هنا:
   ١) كتالوج السيناريوهات الخمسة بعنوانها وترجمتها، والدليل المطلوب لكل واحد
      بأسماء عربية وإنجليزية.
   ٢) تسجيل الدليل على سجل النزاع (أعمدة إضافة فقط — الصفوف القديمة NULL،
      مفيش تعبئة تقديرية).
   ٣) قائمة تحقق محسوبة من المصادر الموجودة نفسها: المطالبة من incidents.claim،
      الصور من attachments، الوزن من النقلة (load_weight/unload_weight) عبر
      weighmatch، السولار من fuel_fills، العربية من incidents.plate أو النقلة.

   حدود متعمّدة:
   - مفيش حكم مسؤولية ولا حركة مالية: المبالغ توثيق، والتحصيل بإيد محاسب.
   - مفيش تغيير تلقائي لميعاد التسليم ولا لحالة النقلة: أي أثر على النقلة قرار
     بشري من التشغيل، والملف بيرجّع «مقترح» بس.
   - النوع بيتسجل من مسار النزاع القائم؛ الملف ده بيمسك الدليل فوقه.
   ============================================================================ */
const D = require('./db');

const READ = ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'fin_mgr', 'acc_mgr', 'sales', 'reviewer'];
const WRITE = ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'fin_mgr', 'acc_mgr'];

const T = {
  DEATH: 'وفاة',
  CARGO_THEFT: 'سرقة بضاعة',
  TRUCK_THEFT: 'سرقة العربية أو الوقود',
  WEIGHT_FRAUD: 'غش في الوزن أو المستندات',
  DETENTION: 'حجز العربية (مرور أو جمارك)',
};

/* الدليل المطلوب لكل سيناريو.
   req: الحقول اللي لازم تتسجل على السجل نفسه.
   checks: عناصر بتتحسب من مصادر موجودة (مش بتتكتب هنا). */
const SCEN = {
  [T.DEATH]: {
    ar: 'وفاة (سواق أو حد في الطريق أو الحمولة)', en: 'Death (driver, third party or on the load)',
    screen_ar: 'لا شيء على الشاشة — الواقعة بتتسجل بالنوع والدرجة والطرف',
    fields: [
      { k: 'police_no', ar: 'رقم محضر الشرطة / النيابة', en: 'Police or prosecution report no.' },
      { k: 'person', ar: 'المتوفى (سواق / طرف تالت / في الحمولة)', en: 'Deceased (driver / third party / on load)' },
      { k: 'authority', ar: 'الجهة اللي استلمت البلاغ', en: 'Authority notified' },
      { k: 'family_contact', ar: 'مسؤول التواصل مع الأهل', en: 'Family contact officer' },
    ],
    req: ['police_no', 'person'],
    checks: [{ k: 'details', ar: 'وصف الواقعة مكتوب على السجل', en: 'Incident description recorded' }],
    note_ar: 'الترتيب في disputeguide: الأرواح أولًا، وبعدها الإبلاغ الرسمي، وبعدها الشغل. إيقاف النقلة قرار تشغيل مكتوب — مش بيتنفذ تلقائي.',
  },
  [T.CARGO_THEFT]: {
    ar: 'سرقة البضاعة', en: 'Cargo theft',
    screen_ar: 'سجل نزاع + صور + مطالبة',
    fields: [
      { k: 'police_no', ar: 'رقم محضر الشرطة والقسم', en: 'Police report no. and station' },
      { k: 'stolen_qty', ar: 'الكمية المسروقة', en: 'Stolen quantity' },
      { k: 'last_seen_at', ar: 'آخر موقع معروف ووقته', en: 'Last known position and time' },
    ],
    req: ['police_no'],
    checks: [
      { k: 'claim', ar: 'قيمة المطالبة مسجلة على السجل', en: 'Claim value recorded on the record' },
      { k: 'photos', ar: 'صور على السجل', en: 'Photos on the record' },
    ],
    note_ar: 'المطالبة بتتسجل في خانة «قيمة المطالبة» على النزاع، ومطالبة التأمين على نفس السجل (disputeins).',
  },
  [T.TRUCK_THEFT]: {
    ar: 'سرقة العربية أو الوقود', en: 'Truck or fuel theft',
    screen_ar: 'وحدة الوقود للوكيل والمالك',
    fields: [
      { k: 'police_no', ar: 'رقم محضر الشرطة', en: 'Police report no.' },
      { k: 'truck', ar: 'العربية', en: 'Truck' },
      { k: 'fuel_liters', ar: 'الكمية المسروقة (لتر) لو سرقة سولار', en: 'Stolen fuel (litres), if fuel theft' },
      { k: 'last_seen_at', ar: 'آخر موقع معروف ووقته', en: 'Last known position and time' },
    ],
    req: ['police_no'],
    checks: [
      { k: 'truck', ar: 'العربية محددة على السجل أو على النقلة', en: 'Truck identified on the record or the trip' },
      { k: 'fuel_unit', ar: 'وحدة الوقود فيها العربية (كارت/سجل تعبئة)', en: 'Fuel unit has the truck (card or fill record)' },
    ],
    note_ar: 'قراءة السولار قبل وبعد من سجل التعبئة — الفرق يبقى رقم مش كلام. المالك والوكيل بيشوفوا وحدة الوقود لعربياتهم.',
  },
  [T.WEIGHT_FRAUD]: {
    ar: 'غش في الوزن أو المستندات', en: 'Weight or document fraud',
    screen_ar: 'تحقق الصور + مطابقة الميزان + الكمية المتفق عليها',
    fields: [
      { k: 'agreed_qty', ar: 'الكمية المتفق عليها', en: 'Agreed quantity' },
      { k: 'scale_reading', ar: 'قراءة الميزان التاني (طن)', en: 'Second scale reading (tons)' },
      { k: 'doc_diff', ar: 'فروق المستندات', en: 'Document differences' },
    ],
    req: ['agreed_qty'],
    checks: [
      { k: 'weights', ar: 'وزن التحميل ووزن التفريغ مسجلين على النقلة', en: 'Load and unload weights recorded on the trip' },
      { k: 'photos', ar: 'صور على السجل', en: 'Photos on the record' },
    ],
    note_ar: 'مطابقة الوزن على النقلة بتمنع القفل بره نسبة السماح لحد قرار مكتوب (weighmatch). الاتهام مش من شغل التشغيل.',
  },
  [T.DETENTION]: {
    ar: 'حجز العربية (مرور أو جمارك)', en: 'Truck detained (traffic or customs)',
    screen_ar: 'لا شيء على الشاشة — الواقعة بتتسجل بأيام الحجز والجهة',
    fields: [
      { k: 'authority', ar: 'الجهة الحاجزة (مرور / جمارك)', en: 'Detaining authority (traffic / customs)' },
      { k: 'det_days', ar: 'عدد أيام الحجز', en: 'Detention days' },
      { k: 'released_at', ar: 'تاريخ فك الحجز', en: 'Release date' },
      { k: 'cost', ar: 'تكلفة الحجز (أرضية / غرامة / فك)', en: 'Detention cost (ground rent / fine / release)' },
    ],
    req: ['authority', 'det_days'],
    checks: [{ k: 'operation', ar: 'النقلة مربوطة بالسجل', en: 'Trip linked to the record' }],
    note_ar: 'أيام الحجز بتتمدد على ميعاد التسليم — الملحق بيرجّع المقترح، وتعديل الميعاد قرار تشغيل مكتوب.',
  },
};

function err(msg) { const e = new Error(msg); e.status = 400; return e; }
function nf(msg) { const e = new Error(msg); e.status = 404; return e; }
function forbid(msg) { const e = new Error(msg); e.status = 403; return e; }
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const num = (v) => {
  if (v === '' || v == null) return null;
  const n = Number(String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,٬\s]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
};

let _ready = false;
function ensure() {
  if (_ready) return;
  const cols = ['sc_json TEXT', 'sc_police_no TEXT', 'sc_det_days REAL', 'sc_det_authority TEXT', 'sc_det_released_at TEXT', 'sc_saved_at TEXT', 'sc_saved_by TEXT', 'drv_decision TEXT', 'drv_decision_reason TEXT', 'drv_decision_by TEXT', 'drv_decision_at TEXT'];   // DEF-228: قرار «السواق يكمل / يتستبدل»
  try {
    const have = new Set(D.db.prepare('PRAGMA table_info(incidents)').all().map((c) => c.name));
    if (have.size) for (const c of cols) { const [name, type] = c.split(' '); if (!have.has(name)) D.db.exec('ALTER TABLE incidents ADD COLUMN ' + name + ' ' + type); }
  } catch (e) { console.error('incidentscen.ensure: ' + (e && e.message)); }
  // تنبيه الإدارة وقرارها: النظام ينبّه ويقترح — مفيش إيقاف تلقائي ولا تغيير ميعاد تلقائي
  try {
    D.db.exec(`CREATE TABLE IF NOT EXISTS incident_alerts(
      id INTEGER PRIMARY KEY AUTOINCREMENT, incident TEXT NOT NULL UNIQUE, operation TEXT, type TEXT,
      severity TEXT NOT NULL DEFAULT 'حرج', title TEXT, title_en TEXT, created_at TEXT NOT NULL,
      ack_by TEXT, ack_at TEXT, decision TEXT, decision_note TEXT, decision_by TEXT, decision_at TEXT)`);
  } catch (e) { console.error('incidentscen.alerts: ' + (e && e.message)); }
  _ready = true;
}

const MGMT = ['admin', 'executive', 'ops_mgr'];
const DECISIONS = ['إيقاف النقلة', 'استمرار الشغل'];

function alertOf(code) {
  try { return D.db.prepare('SELECT * FROM incident_alerts WHERE incident=?').get(String(code || '')) || null; } catch (e) { return null; }
}

/* تنبيه «وفاة على نقلة» — لأعلى درجة، ولازم حد من الإدارة يسجّل إنه شافه.
   مفيش إيقاف تلقائي: القرار يدوي وبيتسجل باسم صاحبه ووقته. */
function raiseAlert(inc, u) {
  ensure();
  const type = String((inc && inc.type) || '');
  if (type !== T.DEATH) return null;
  const prev = alertOf(inc.code);
  if (prev) return prev;
  const op = (inc && inc.operation) || null;
  const title = 'وفاة مسجلة على نقلة ' + (op || '—') + ' — محتاج قرار';
  const titleEn = 'Death recorded on trip ' + (op || '—') + ' — decision required';
  D.db.prepare('INSERT INTO incident_alerts(incident,operation,type,severity,title,title_en,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(inc.code, op, type, 'حرج', title, titleEn, D.now());
  try {
    const NT = require('./notify');
    NT.safe(() => NT.notify(NT.staffExact(['admin', 'executive', 'ops_mgr', 'operations']), {
      title, title_en: titleEn,
      body: 'الواقعة مسجلة على النقلة ' + (op || '—') + '. مفيش إيقاف تلقائي — القرار (إيقاف أو استمرار) بإيد الإدارة، وحد يسجّل إنه شاف التنبيه.',
      body_en: 'Recorded on trip ' + (op || '—') + '. No automatic hold — management decides, and one of them records that the alert was seen.',
      url: '/staff/#/incidents/' + inc.code, tag: 'death-' + inc.code,
    }));
  } catch (e) { /* التنبيه مش شرط لتسجيل الواقعة */ }
  try { D.audit((u && u.username) || 'system', 'incident_alert', 'incidents', inc.code, { type, severity: 'حرج', operation: op }); } catch (e) { /* السجل مش شرط */ }
  return alertOf(inc.code);
}

function ackAlert(code, u) {
  ensure();
  const inc = incidentOf(code);
  if (!inc) throw nf('سجل النزاع ' + code + ' غير موجود');
  const a = alertOf(inc.code) || raiseAlert(inc, u);
  if (!a) throw err('السجل ده مالوش تنبيه إدارة (التنبيه بيتفتح على الوفاة).');
  if (a.ack_at) return alertOf(inc.code);
  D.db.prepare('UPDATE incident_alerts SET ack_by=?, ack_at=? WHERE incident=?').run((u && u.username) || 'system', D.now(), inc.code);
  try { D.audit((u && u.username) || 'system', 'incident_alert_ack', 'incidents', inc.code, {}); } catch (e) { /* السجل مش شرط */ }
  return alertOf(inc.code);
}

function decideHold(code, b, u) {
  ensure();
  const inc = incidentOf(code);
  if (!inc) throw nf('سجل النزاع ' + code + ' غير موجود');
  const a = alertOf(inc.code) || raiseAlert(inc, u);
  if (!a) throw err('السجل ده مالوش تنبيه إدارة (القرار بيتسجل على الوفاة).');
  const decision = clip((b && b.decision) || '', 40);
  if (!DECISIONS.includes(decision)) throw err('القرار لازم يكون: ' + DECISIONS.join(' · '));
  const note = clip((b && b.note) || '', 300);
  if (note.length < 3) throw err('اكتب سبب القرار (سطر واحد على الأقل).');
  D.db.prepare('UPDATE incident_alerts SET decision=?, decision_note=?, decision_by=?, decision_at=? WHERE incident=?')
    .run(decision, note, (u && u.username) || 'system', D.now(), inc.code);
  try { D.audit((u && u.username) || 'system', 'incident_hold_decision', 'incidents', inc.code, { decision, note }); } catch (e) { /* السجل مش شرط */ }
  return alertOf(inc.code);
}

function incidentOf(code) {
  try { return D.getRow('incidents', String(code || '')) || null; } catch (e) { return null; }
}

function catalog() {
  return Object.keys(SCEN).map((type) => ({ type, ar: SCEN[type].ar, en: SCEN[type].en, screen_ar: SCEN[type].screen_ar, required: SCEN[type].req, fields: SCEN[type].fields }));
}

// العربية: من السجل، وإلا من النقلة
function truckOf(inc) {
  const own = clip(inc && inc.plate, 60);
  if (own) return own;
  try {
    // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
    const o = D.db.prepare('SELECT truck FROM operations WHERE code=?').get(String((inc && inc.operation) || ''));
    return (o && o.truck) || null;
  } catch (e) { return null; }
}

function photoCount(code) {
  try { return +D.db.prepare('SELECT COUNT(*) n FROM attachments WHERE entity=? AND ref_code=?').get('incidents', String(code || '')).n || 0; } catch (e) { return 0; }
}

function fuelUnitHas(truck) {
  if (!truck) return { card: false, fills: 0 };
  let card = false, fills = 0;
  try { card = !!D.db.prepare('SELECT 1 FROM fuel_cards WHERE truck=?').get(String(truck)); } catch (e) { card = false; }
  try { fills = +D.db.prepare('SELECT COUNT(*) n FROM fuel_fills WHERE truck=?').get(String(truck)).n || 0; } catch (e) { fills = 0; }
  return { card, fills };
}

function weightsOf(opCode) {
  if (!opCode) return { load: null, unload: null, diff: null, tol: null };
  let row = null;
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  try { row = D.db.prepare('SELECT code, offer, load_weight, unload_weight, weigh_tol FROM operations WHERE code=?').get(String(opCode)); } catch (e) { row = null; }
  if (!row) return { load: null, unload: null, diff: null, tol: null };
  let diff = null, tol = null;
  try { const WM = require('./weighmatch'); const d = WM.diffOf(row); diff = (d && typeof d === 'object') ? d.diff : d; tol = WM.tolOf(row); } catch (e) { diff = null; tol = null; }
  return { load: row.load_weight != null ? Number(row.load_weight) : null, unload: row.unload_weight != null ? Number(row.unload_weight) : null, diff, tol };
}

function agreedQty(inc) {
  const direct = num((inc && inc.sc_json ? (safeJson(inc.sc_json) || {}).agreed_qty : null));
  if (direct != null) return direct;
  try {
    // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
    const o = D.db.prepare('SELECT o.qty_plan, o.tons, op.offer FROM operations op LEFT JOIN offers o ON o.code=op.offer WHERE op.code=?').get(String((inc && inc.operation) || ''));
    if (o && o.qty_plan != null) return Number(o.qty_plan);
    if (o && o.tons != null) return Number(o.tons);
  } catch (e) { /* مفيش نقلة مربوطة */ }
  return null;
}

function safeJson(v) { try { const x = typeof v === 'string' ? JSON.parse(v) : v; return x && typeof x === 'object' ? x : null; } catch (e) { return null; } }

function checkList(inc) {
  const scen = SCEN[String(inc.type || '')];
  if (!scen) return null;
  const data = safeJson(inc.sc_json) || {};
  const out = [];
  const add = (k, ar, en, ok, source) => out.push({ key: k, ar, en, ok: !!ok, source: source || null });
  for (const k of scen.req) {
    const f = scen.fields.find((x) => x.k === k) || { k, ar: k, en: k };
    const v = k === 'police_no' ? (inc.sc_police_no || data.police_no) : (k === 'det_days' ? inc.sc_det_days : (k === 'authority' && inc.sc_det_authority ? inc.sc_det_authority : data[k]));
    add(k, f.ar, f.en, v != null && String(v).trim() !== '', 'سجل النزاع');
  }
  for (const c of scen.checks) {
    if (c.k === 'claim') add('claim', c.ar, c.en, Number(inc.claim || 0) > 0, 'خانة قيمة المطالبة');
    else if (c.k === 'photos') add('photos', c.ar, c.en, photoCount(inc.code) > 0, 'مرفقات السجل');
    else if (c.k === 'truck') add('truck', c.ar, c.en, !!truckOf(inc), 'السجل أو النقلة');
    else if (c.k === 'fuel_unit') { const fu = fuelUnitHas(truckOf(inc)); add('fuel_unit', c.ar, c.en, fu.card || fu.fills > 0, 'وحدة الوقود'); }
    else if (c.k === 'weights') { const w = weightsOf(inc.operation); add('weights', c.ar, c.en, w.load != null && w.unload != null, 'النقلة (وزن التحميل والتفريغ)'); }
    else if (c.k === 'operation') add('operation', c.ar, c.en, !!inc.operation, 'ربط النقلة');
    else if (c.k === 'details') add('details', c.ar, c.en, !!(inc.details && String(inc.details).trim()), 'وصف السجل');
  }
  return out;
}

function view(code) {
  ensure();
  const inc = incidentOf(code);
  if (!inc) throw nf('سجل النزاع ' + code + ' غير موجود');
  const scen = SCEN[String(inc.type || '')] || null;
  const data = safeJson(inc.sc_json) || {};
  const checks = checkList(inc) || [];
  const missing = checks.filter((c) => !c.ok);
  return {
    code: inc.code, type: inc.type, title: inc.title, status: inc.status, date: inc.date, operation: inc.operation || null,
    scenario: scen ? { ar: scen.ar, en: scen.en, screen_ar: scen.screen_ar, note_ar: scen.note_ar, fields: scen.fields } : null,
    supported: !!scen,
    data: Object.assign({}, data, {
      police_no: inc.sc_police_no || data.police_no || null,
      det_days: inc.sc_det_days != null ? Number(inc.sc_det_days) : (data.det_days != null ? Number(data.det_days) : null),
      authority: inc.sc_det_authority || data.authority || null,
      released_at: inc.sc_det_released_at || data.released_at || null,
    }),
    checklist: checks,
    missing: missing.map((m) => m.ar),
    complete: checks.length ? missing.length === 0 : null,
    claim: inc.claim != null ? Number(inc.claim) : null,
    photos: photoCount(inc.code),
    truck: truckOf(inc),
    weights: weightsOf(inc.operation),
    agreed_qty: agreedQty(inc),
    saved_at: inc.sc_saved_at || null, saved_by: inc.sc_saved_by || null,
    alert: (() => { const a = alertOf(inc.code); return a ? { severity: a.severity, title: a.title, title_en: a.title_en, created_at: a.created_at, ack_by: a.ack_by || null, ack_at: a.ack_at || null, seen: !!a.ack_at, decision: a.decision || null, decision_note: a.decision_note || null, decision_by: a.decision_by || null, decision_at: a.decision_at || null, needs_decision: !a.decision } : null; })(),
    auto_hold: false,
    // أثر على النقلة مقترح فقط — التنفيذ قرار تشغيل مكتوب
    proposal: String(inc.type || '') === T.DETENTION && inc.sc_det_days ? { ar: 'تمديد ميعاد التسليم بعدد أيام الحجز (' + inc.sc_det_days + ' يوم) وإعفاء من غرامة التأخير — قرار تشغيل مكتوب', en: 'Extend delivery date by the detention days and waive the late penalty — an operations decision' } : null,
  };
}

function save(code, b, u) {
  ensure();
  const inc = incidentOf(code);
  if (!inc) throw nf('سجل النزاع ' + code + ' غير موجود');
  const scen = SCEN[String(inc.type || '')];
  if (!scen) throw err('النوع «' + (inc.type || '-') + '» مش من السيناريوهات الخمسة. الأنواع: ' + Object.keys(SCEN).join(' · '));
  const o = b || {};
  const data = Object.assign({}, safeJson(inc.sc_json) || {});
  for (const f of scen.fields) {
    if (!(f.k in o)) continue;
    if (f.k === 'det_days') {
      const v = num(o[f.k]);
      if (v != null && (!Number.isFinite(v) || v < 0)) throw err('عدد أيام الحجز لازم يكون رقم صفر أو أكبر');
      if (v != null) data[f.k] = v;
      continue;
    }
    const v = clip(o[f.k], f.k === 'doc_diff' ? 500 : 200);
    if (v) data[f.k] = v; else delete data[f.k];
  }
  for (const k of scen.req) {
    const v = data[k];
    if (v == null || String(v).trim() === '') {
      const f = scen.fields.find((x) => x.k === k) || { ar: k, en: k };
      throw err('السيناريو «' + scen.ar + '» مش بيكتمل من غير: ' + f.ar);
    }
  }
  const policeNo = clip(data.police_no, 80) || null;
  const detDays = data.det_days != null ? num(data.det_days) : null;
  const detAuth = clip(data.authority, 120) || null;
  const detRel = clip(data.released_at, 10) || null;
  D.db.prepare('UPDATE incidents SET sc_json=?, sc_police_no=?, sc_det_days=?, sc_det_authority=?, sc_det_released_at=?, sc_saved_at=?, sc_saved_by=? WHERE code=?')
    .run(JSON.stringify(data), policeNo, detDays, detAuth, detRel, D.now(), (u && u.username) || null, inc.code);
  try { D.audit((u && u.username) || 'system', 'incident_scenario', 'incidents', inc.code, { type: inc.type, keys: Object.keys(data), det_days: detDays }); } catch (e) { /* السجل مش شرط للحفظ */ }
  try { D.bump(); } catch (e) { /* الكاش بيتحدث في الطلب اللي بعده */ }
  // وفاة: تنبيه إدارة بدرجة حرج — القرار (إيقاف أو استمرار) يدوي ومتسجل، مفيش إيقاف تلقائي
  if (String(inc.type || '') === T.DEATH) { try { raiseAlert(inc, u); } catch (e) { /* التنبيه مش شرط للحفظ */ } }
  return view(inc.code);
}

// DEF-228 (٣١ ديسمبر ٢٠٢٦): قرار «السواق يكمل / يتستبدل» على البلاغ — بسبب مكتوب، ومربوط بالسجل.
// ده اللي بيحوّل الشكوى من ورقة في الدرج لقرار. القرار بيتسجل في التدقيق وسجل النشاط كمان.
const DRV_DECISIONS = ['يكمل', 'يتستبدل'];
function driverDecision(code, b, u) {
  ensure();
  const inc = incidentOf(code);
  if (!inc) throw nf('السجل ' + code + ' غير موجود');
  if (!MGMT.includes(u.role)) throw forbid('قرار السواق للإدارة');
  const dec = String((b && b.decision) || '').trim();
  if (!DRV_DECISIONS.includes(dec)) throw err('القرار لازم يكون: ' + DRV_DECISIONS.join(' أو '));
  const why = String((b && b.reason) || '').trim();
  if (why.length < 5) throw err('القرار يحتاج سببًا مكتوبًا (٥ حروف على الأقل).');
  const at = new Date().toISOString();
  D.db.prepare('UPDATE incidents SET drv_decision=?, drv_decision_reason=?, drv_decision_by=?, drv_decision_at=? WHERE code=?')
    .run(dec, why.slice(0, 500), u.username, at, String(code));
  D.audit(u.username, 'incident_driver_decision', 'incidents', String(code), { decision: dec, reason: why.slice(0, 300) });
  try { require('./actionlog').log({ surface: 'api', role: u.role, action: 'incident_driver_decision', entity: 'incidents', entity_id: String(code), after: { decision: dec }, detail: why.slice(0, 200) }); } catch (e) { }
  D.bump();
  return { ok: true, code: String(code), decision: dec, reason: why, by: u.username, at };
}

async function route(ctx) {
  const { p, method, u, send, readBody } = ctx;
  if (!p || p[0] !== 'disputes') return false;
  if (method === 'GET' && p[1] === 'scenarios' && p[2] === undefined) {
    if (!u) throw forbid('محتاج تسجيل دخول');
    send(ctx.res, 200, { count: Object.keys(SCEN).length, scenarios: catalog() });
    return true;
  }
  if (p[1] === 'scenario' && p[2]) {
    if (!u) throw forbid('محتاج تسجيل دخول');
    if (!READ.includes(u.role)) throw forbid('ملف سيناريوهات التشغيل للموظفين');
    const code = decodeURIComponent(p[2]);
    if (method === 'GET') { send(ctx.res, 200, view(code)); return true; }
    if (method === 'POST') {
      if (!WRITE.includes(u.role)) throw forbid('تسجيل دليل السيناريو للتشغيل والحسابات');
      send(ctx.res, 200, save(code, await readBody(ctx.req), u));
      return true;
    }
  }
  // تنبيه الوفاة: الإدارة تسجل إنها شافت التنبيه، والقرار (إيقاف/استمرار) يدوي
  if (p[1] === 'alert-ack' && p[2] && method === 'POST') {
    if (!u) throw forbid('محتاج تسجيل دخول');
    if (!MGMT.includes(u.role)) throw forbid('تسجيل مشاهدة التنبيه للإدارة');
    const code = decodeURIComponent(p[2]);
    send(ctx.res, 200, { ok: true, alert: ackAlert(code, u) });
    return true;
  }
  // DEF-228 (٣١ ديسمبر ٢٠٢٦): قرار السواق (يكمل / يتستبدل) على البلاغ
  if (p[1] === 'driver-decision' && p[2] && method === 'POST') {
    if (!u) throw forbid('محتاج تسجيل دخول');
    send(ctx.res, 200, driverDecision(decodeURIComponent(p[2]), await readBody(ctx.req), u));
    return true;
  }
  if (p[1] === 'hold-decision' && p[2] && method === 'POST') {
    if (!u) throw forbid('محتاج تسجيل دخول');
    if (!MGMT.includes(u.role)) throw forbid('قرار الإيقاف أو الاستمرار للإدارة');
    const code = decodeURIComponent(p[2]);
    send(ctx.res, 200, { ok: true, alert: decideHold(code, await readBody(ctx.req), u) });
    return true;
  }
  return false;
}

module.exports = { driverDecision, DRV_DECISIONS, T, SCEN, MGMT, DECISIONS, ensure, catalog, view, save, checkList, truckOf, weightsOf, agreedQty, alertOf, raiseAlert, ackAlert, decideHold, route };
try { ensure(); } catch (e) { console.error('incidentscen ensure: ' + (e && e.message)); }
