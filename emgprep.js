'use strict';
// WP-41 — الطوارئ قبل الحادث (UJ-DISP-14-1، UJ-DISP-14-2، UJ-DISP-14-4، UJ-DISP-14-6، UJ-CAP-7، UJ-DISP-14، UJ-DISP-14-5، UJ-DISP-10-1)
// الفكرة: قبل ما يحصل الحادث، النظام عنده ورق جاهز (عقد ورشة/ونش + مندوب معاينة تأمين)، بدائل جاهزة
// (سواقين وشاحنات)، شنطة سلامة وأرقام طوارئ، حجز العربية قبل النقلة، ومحضر/بلاغ للطباعة.
// كل ده بيظهر في شاشة واحدة (/emg.html) وبيتقرأ كمان في زرار الاستغاثة (drvsos.js) عشان اللي بيدير الطارئ
// يلاقي البديل والرقم في نفس اللحظة. النزاع المفتوح على نقلة مش بيمنع قفلها المالي (compute.js بيحجز مبلغ
// النزاع من مستحق المورد بدل ما يوقف الإقفال).
const D = require('./db');

const KINDS = ['ورشة', 'ونش', 'مندوب معاينة تأمين'];
const PREFIX = { 'ورشة': 'EMP-W', 'ونش': 'EMP-T', 'مندوب معاينة تأمين': 'EMP-S' };
const PSTATUS = ['نشط', 'موقوف'];
const RV_STATUS = { held: 'محجوز', released: 'ملغى', done: 'منتهي' };
const VIEW_ROLES = ['admin', 'executive', 'ops_mgr', 'operations', 'accountant', 'fleet_mgr', 'data', 'reviewer'];
const EDIT_ROLES = ['admin', 'executive', 'ops_mgr', 'operations'];
const CONTRACT_ROLES = ['admin', 'executive', 'ops_mgr'];

const now = () => D.now();
const clean = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n || 300);
const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : null; };
const today = () => new Date().toISOString().slice(0, 10);
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS emg_partners(
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, kind TEXT NOT NULL, name TEXT NOT NULL,
    phone TEXT, phone2 TEXT, area TEXT, coverage TEXT, contact_name TEXT,
    contract_no TEXT, contract_date TEXT, contract_terms TEXT, rate_call TEXT, rate_km TEXT, rate_hour TEXT, payment_terms TEXT,
    status TEXT NOT NULL DEFAULT 'نشط', notes TEXT, created_at TEXT, updated_at TEXT, created_by TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS emg_numbers(
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, label TEXT NOT NULL, number TEXT NOT NULL,
    kind TEXT, sort INTEGER NOT NULL DEFAULT 100, note TEXT, updated_at TEXT, updated_by TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS emg_kit_items(
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT NOT NULL, qty INTEGER NOT NULL DEFAULT 1,
    category TEXT, note TEXT, active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 100)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS emg_kit_checks(
    id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, item TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0,
    note TEXT, sos TEXT, checked_by TEXT, checked_at TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS truck_reservations(
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, truck TEXT NOT NULL, operation TEXT,
    from_at TEXT, to_at TEXT, status TEXT NOT NULL DEFAULT 'held', note TEXT,
    created_by TEXT, created_at TEXT, released_by TEXT, released_at TEXT, release_note TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS emg_kit_checks_truck ON emg_kit_checks(truck, checked_at)');
  D.db.exec('CREATE INDEX IF NOT EXISTS truck_reservations_truck ON truck_reservations(truck, status)');
  seed();
}

// الأرقام الأساسية: ١٢٢/١٢٣/١٨٠ معروفة ومطبوعة في كل مكان. الباقي (غرفة العمليات، التأمين، الورش) بيتكتب
// من الشاشة — مفيش رقم بيتخترع في الكود.
const SEED_NUMBERS = [
  { code: 'EMN-POLICE', label: 'الشرطة', number: '122', kind: 'رسمي', sort: 10 },
  { code: 'EMN-AMB', label: 'الإسعاف', number: '123', kind: 'رسمي', sort: 20 },
  { code: 'EMN-FIRE', label: 'المطافي', number: '180', kind: 'رسمي', sort: 30 },
  { code: 'EMN-OPS', label: 'غرفة العمليات', number: '', kind: 'داخلي', sort: 40, note: 'اكتب رقم غرفة العمليات — بيظهر للسواق في زرار الاستغاثة' },
  { code: 'EMN-INS', label: 'التأمين (طوارئ)', number: '', kind: 'تأمين', sort: 50, note: 'رقم خط طوارئ شركة التأمين أو مندوب المعاينة' },
];
// شنطة السلامة: البنود اللي بتتفحص على العربية قبل النقلة (نفس متطلبات إدارة المرور المصرية تقريبًا)
const SEED_KIT = [
  { code: 'KIT-FIRE', name: 'طفاية حريق', qty: 1, category: 'إطفاء', sort: 10 },
  { code: 'KIT-TRI', name: 'مثلث عاكس', qty: 2, category: 'تحذير', sort: 20 },
  { code: 'KIT-STRAP', name: 'أحزمة/سلبة تثبيت', qty: 4, category: 'تحميل', sort: 30 },
  { code: 'KIT-CHAIN', name: 'جنازير', qty: 2, category: 'تحميل', sort: 40 },
  { code: 'KIT-TARP', name: 'مشمّع', qty: 1, category: 'تحميل', sort: 50 },
  { code: 'KIT-SPARE', name: 'إطار احتياطي', qty: 1, category: 'عجل', sort: 60 },
  { code: 'KIT-JACK', name: 'كوريك ومفتاح عجل', qty: 1, category: 'عجل', sort: 70 },
  { code: 'KIT-CABLE', name: 'كابل كهرباء/بطارية', qty: 1, category: 'كهرباء', sort: 80 },
  { code: 'KIT-ROPE', name: 'حبل قطر', qty: 1, category: 'سحب', sort: 90 },
  { code: 'KIT-LAMP', name: 'كشاف/مصباح يدوي', qty: 1, category: 'إضاءة', sort: 100 },
  { code: 'KIT-FIRSTAID', name: 'حقيبة إسعافات أولية', qty: 1, category: 'إسعاف', sort: 110 },
  { code: 'KIT-VEST', name: 'سترة عاكسة', qty: 2, category: 'تحذير', sort: 120 },
];
function seed() {
  try {
    const n = D.db.prepare('SELECT COUNT(*) c FROM emg_numbers').get().c;
    if (!n) for (const r of SEED_NUMBERS) D.db.prepare('INSERT OR IGNORE INTO emg_numbers(code,label,number,kind,sort,note,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?)').run(r.code, r.label, r.number || '', r.kind || null, r.sort || 100, r.note || null, now(), 'seed');
    const k = D.db.prepare('SELECT COUNT(*) c FROM emg_kit_items').get().c;
    if (!k) for (const r of SEED_KIT) D.db.prepare('INSERT OR IGNORE INTO emg_kit_items(code,name,qty,category,sort) VALUES(?,?,?,?,?)').run(r.code, r.name, r.qty || 1, r.category || null, r.sort || 100);
  } catch (e) { console.error('emgprep seed:', e && e.message); }
}
try { ensure(); } catch (e) { console.error('emgprep ensure:', e && e.message); }

// ---------- الشركاء: ورشة / ونش / مندوب معاينة تأمين ----------
function nextCode(kind) {
  const p = PREFIX[kind] || 'EMP-X'; let i = 1;
  for (;;) { const c = p + '-' + String(i).padStart(3, '0'); if (!D.db.prepare('SELECT 1 FROM emg_partners WHERE code=?').get(c)) return c; i++; }
}
function partnerRow(r) {
  return { code: r.code, kind: r.kind, name: r.name, phone: r.phone || '', phone2: r.phone2 || '', area: r.area || '', coverage: r.coverage || '',
    contact_name: r.contact_name || '', contract_no: r.contract_no || '', contract_date: r.contract_date || '', contract_terms: r.contract_terms || '',
    rate_call: r.rate_call == null ? null : +r.rate_call, rate_km: r.rate_km == null ? null : +r.rate_km, rate_hour: r.rate_hour == null ? null : +r.rate_hour,
    payment_terms: r.payment_terms || '', status: r.status || 'نشط', notes: r.notes || '', updated_at: r.updated_at || r.created_at || '', updated_by: r.created_by || '' };
}
function listPartners(q) {
  ensure();
  const where = []; const args = [];
  if (q && q.kind) { where.push('kind=?'); args.push(String(q.kind)); }
  if (q && q.status) { where.push('status=?'); args.push(String(q.status)); }
  if (q && q.area) { where.push('(area LIKE ? OR coverage LIKE ?)'); args.push('%' + q.area + '%', '%' + q.area + '%'); }
  const rows = D.db.prepare('SELECT * FROM emg_partners' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY kind, name').all(...args);
  return rows.map(partnerRow);
}
function savePartner(b, u) {
  ensure();
  const kind = clean(b.kind, 40);
  if (KINDS.indexOf(kind) < 0) { const e = new Error('نوع الشريك لازم يكون: ' + KINDS.join(' / ')); e.status = 400; throw e; }
  const name = clean(b.name, 160); if (!name) { const e = new Error('اسم الورشة/الونش/المندوب مطلوب'); e.status = 400; throw e; }
  const phone = clean(b.phone, 40); if (!phone) { const e = new Error('رقم التليفون مطلوب — من غيره مفيش طوارئ'); e.status = 400; throw e; }
  const status = PSTATUS.indexOf(clean(b.status, 20)) >= 0 ? clean(b.status, 20) : 'نشط';
  const vals = { kind, name, phone, phone2: clean(b.phone2, 40) || null, area: clean(b.area, 120) || null, coverage: clean(b.coverage, 200) || null,
    contact_name: clean(b.contact_name, 120) || null, contract_no: clean(b.contract_no, 60) || null, contract_date: clean(b.contract_date, 20) || null,
    contract_terms: clean(b.contract_terms, 2000) || null, rate_call: num(b.rate_call), rate_km: num(b.rate_km), rate_hour: num(b.rate_hour),
    payment_terms: clean(b.payment_terms, 200) || null, status, notes: clean(b.notes, 500) || null, updated_at: now() };
  const code = clean(b.code, 40);
  if (code) {
    const ex = D.db.prepare('SELECT * FROM emg_partners WHERE code=?').get(code);
    if (!ex) { const e = new Error('الشريك غير موجود'); e.status = 404; throw e; }
    const cols = Object.keys(vals); D.db.prepare('UPDATE emg_partners SET ' + cols.map(c => c + '=?').join(',') + ' WHERE id=?').run(...cols.map(c => vals[c]), ex.id);
    try { D.audit(u && u.username, 'emg_partner_update', 'emg_partners', code, { kind, name, status }); } catch (e) { }
    return partnerRow(D.db.prepare('SELECT * FROM emg_partners WHERE id=?').get(ex.id));
  }
  const c = nextCode(kind);
  D.db.prepare('INSERT INTO emg_partners(code,' + Object.keys(vals).join(',') + ',created_at,created_by) VALUES(?' + ',?'.repeat(Object.keys(vals).length) + ',?,?)').run(c, ...Object.keys(vals).map(k => vals[k]), now(), (u && u.username) || 'system');
  try { D.audit(u && u.username, 'emg_partner_create', 'emg_partners', c, { kind, name }); } catch (e) { }
  return partnerRow(D.db.prepare('SELECT * FROM emg_partners WHERE code=?').get(c));
}
function setPartnerStatus(code, status, u) {
  ensure();
  const ex = D.db.prepare('SELECT * FROM emg_partners WHERE code=?').get(String(code || ''));
  if (!ex) { const e = new Error('الشريك غير موجود'); e.status = 404; throw e; }
  const st = PSTATUS.indexOf(status) >= 0 ? status : 'موقوف';
  D.db.prepare('UPDATE emg_partners SET status=?,updated_at=? WHERE id=?').run(st, now(), ex.id);
  try { D.audit(u && u.username, 'emg_partner_status', 'emg_partners', ex.code, { from: ex.status, to: st }); } catch (e) { }
  return { ok: true, code: ex.code, status: st };
}
// عقد الورشة/الونش: نص جاهز بالأرقام والشروط، بيتطبع من الشاشة ويتوقّع
function contract(partnerCode) {
  ensure();
  const r = D.db.prepare('SELECT * FROM emg_partners WHERE code=?').get(String(partnerCode || ''));
  if (!r) { const e = new Error('الشريك غير موجود'); e.status = 404; throw e; }
  if (r.kind === 'مندوب معاينة تأمين') { const e = new Error('المندوب مش عقد ورشة/ونش — ده سجل بيانات واتصال'); e.status = 400; throw e; }
  let S = {}; try { S = D.getSettings() || {}; } catch (e) { }
  const co = clean(S.company_name || S.brand || 'ديزل', 120);
  const title = r.kind === 'ونش' ? 'عقد تشغيل ونش إنقاذ' : 'عقد صيانة وإصلاح في ورشة';
  const rates = [
    r.rate_call != null ? 'قيمة الاستدعاء: ' + r.rate_call + ' جنيه' : 'قيمة الاستدعاء: (تُكتب) جنيه',
    r.rate_km != null ? 'سعر الكيلومتر: ' + r.rate_km + ' جنيه/كم' : 'سعر الكيلومتر: (يُكتب) جنيه/كم',
    r.rate_hour != null ? 'سعر ساعة العمل: ' + r.rate_hour + ' جنيه/ساعة' : 'سعر ساعة العمل: (يُكتب) جنيه/ساعة',
  ].join(' — ');
  const lines = [
    '١. الطرف الأول: ' + co + ' (ديزل) — نقل وتوريد.',
    '٢. الطرف الثاني: ' + r.name + (r.contact_name ? ' — المسؤول: ' + r.contact_name : '') + ' — تليفون: ' + r.phone + (r.phone2 ? ' / ' + r.phone2 : '') + '.',
    '٣. النطاق: ' + (r.coverage || r.area || 'كل المحافظات') + '.',
    '٤. الأسعار: ' + rates + '.',
    '٥. السداد: ' + (r.payment_terms || '٣٠ يوم من تاريخ الفاتورة المعتمدة') + '.',
    '٦. الاستجابة: الورشة/الونش يرد على طلب الطوارئ خلال ١٥ دقيقة، ويوصل لمكان العربية في أسرع وقت، ويبلغ غرفة العمليات بوقت الوصول.',
    '٧. التسعير: أي شغل خارج الأسعار المتفق عليها يتعتمد من غرفة العمليات قبل التنفيذ بموافقة مكتوبة (واتساب/رسالة على النظام).',
    '٨. المحضر: كل واقعة ليها محضر بصور وقطع غيار مستبدلة وفاتورة مفصلة، وبيترفع على النظام قبل السداد.',
    '٩. المسؤولية: الطرف الثاني مسؤول عن سلامة العربية أثناء وجودها في الورشة، وعن أي تلف نتيجة الإهمال.',
    '١٠. المدة والإلغاء: العقد ساري من تاريخ التوقيع، وأي طرف يلغيه بإخطار مكتوب ١٥ يوم.',
    (r.contract_terms ? '١١. شروط إضافية: ' + r.contract_terms : '١١. شروط إضافية: (تُكتب عند التوقيع)'),
  ];
  return { code: r.code, kind: r.kind, title, company: co, partner: partnerRow(r), lines, contract_no: r.contract_no || '', contract_date: r.contract_date || today() };
}

// ---------- الأرقام والشنطة ----------
function numbers() {
  ensure();
  let S = {}; try { S = D.getSettings() || {}; } catch (e) { }
  const rows = D.db.prepare('SELECT * FROM emg_numbers ORDER BY sort, id').all().map(r => ({ code: r.code, label: r.label, number: r.number || '', kind: r.kind || '', sort: r.sort, note: r.note || '' }));
  const out = rows.filter(r => String(r.number || '').trim());
  const wa = String(S.emergency_whatsapp || '').replace(/\D/g, '');
  if (wa && !out.some(r => r.number.replace(/\D/g, '') === wa)) out.push({ code: 'EMN-WA', label: 'واتساب الطوارئ', number: wa, kind: 'داخلي', sort: 45, note: '' });
  return { numbers: out, missing: rows.filter(r => !String(r.number || '').trim()).map(r => ({ code: r.code, label: r.label, note: r.note || '' })) };
}
function saveNumber(b, u) {
  ensure();
  const label = clean(b.label, 80), number = clean(b.number, 40);
  if (!label) { const e = new Error('اسم الرقم مطلوب'); e.status = 400; throw e; }
  if (!number) { const e = new Error('الرقم مطلوب'); e.status = 400; throw e; }
  const code = clean(b.code, 40);
  if (code && D.db.prepare('SELECT 1 FROM emg_numbers WHERE code=?').get(code)) {
    D.db.prepare('UPDATE emg_numbers SET label=?,number=?,kind=?,note=?,updated_at=?,updated_by=? WHERE code=?').run(label, number, clean(b.kind, 40) || null, clean(b.note, 200) || null, now(), (u && u.username) || 'system', code);
  } else {
    const c = code || 'EMN-' + Math.random().toString(36).slice(2, 8).toUpperCase();
    D.db.prepare('INSERT INTO emg_numbers(code,label,number,kind,sort,note,updated_at,updated_by) VALUES(?,?,?,?,?,?,?,?)').run(c, label, number, clean(b.kind, 40) || null, 100, clean(b.note, 200) || null, now(), (u && u.username) || 'system');
  }
  try { D.audit(u && u.username, 'emg_number_save', 'emg_numbers', code || label, { label, number }); } catch (e) { }
  return numbers();
}
function kitItems() { ensure(); return D.db.prepare('SELECT code,name,qty,category,note,sort FROM emg_kit_items WHERE active=1 ORDER BY sort, id').all(); }
function kitState(truck) {
  ensure();
  const items = kitItems();
  const last = {};
  if (truck) {
    for (const r of D.db.prepare('SELECT * FROM emg_kit_checks WHERE truck=? ORDER BY id DESC LIMIT 200').all(String(truck))) if (!last[r.item]) last[r.item] = r;
  }
  const rows = items.map(it => { const c = last[it.code] || null; return { code: it.code, name: it.name, qty: it.qty, category: it.category || '', ok: c ? !!c.ok : null, checked_at: c ? c.checked_at : null, checked_by: c ? c.checked_by : null, note: c ? (c.note || '') : '' }; });
  const checked = rows.filter(r => r.ok !== null);
  const missing = rows.filter(r => r.ok === false).map(r => r.name);
  const unchecked = rows.filter(r => r.ok === null).map(r => r.name);
  return { truck: truck || null, items: rows, missing, unchecked, last_check_at: checked.length ? checked.map(r => r.checked_at).sort().pop() : null, ok: checked.length > 0 && missing.length === 0 && unchecked.length === 0 };
}
function checkKit(b, u) {
  ensure();
  const truck = clean(b.truck, 40); if (!truck) { const e = new Error('اختار العربية الأول'); e.status = 400; throw e; }
  const list = Array.isArray(b.items) ? b.items : [];
  if (!list.length) { const e = new Error('مفيش بنود في الفحص'); e.status = 400; throw e; }
  const at = now(); const by = (u && u.username) || 'system';
  for (const it of list) {
    const code = clean(it.code, 40); if (!code) continue;
    D.db.prepare('INSERT INTO emg_kit_checks(truck,item,ok,note,sos,checked_by,checked_at) VALUES(?,?,?,?,?,?,?)').run(truck, code, it.ok ? 1 : 0, clean(it.note, 200) || null, clean(b.sos, 40) || null, by, at);
  }
  try { D.audit(by, 'emg_kit_check', 'trucks', truck, { sos: clean(b.sos, 40) || null, missing: list.filter(x => !x.ok).map(x => x.code) }); } catch (e) { }
  return kitState(truck);
}

// ---------- البدائل ----------
function truckUsable(t) {
  if (!t) return false;
  if (String(t.status || '') !== 'متاحة') return false;
  const exp = String(t.head_exp || '');
  if (exp && exp < today()) return false;
  const ins = String(t.insurance_exp || '');
  if (ins && ins < today()) return false;
  return true;
}
function alternatives(o) {
  ensure();
  const q = o || {};
  const truckCode = clean(q.truck, 40), opCode = clean(q.op, 40);
  let base = null;
  try { base = truckCode ? D.db.prepare('SELECT * FROM trucks WHERE code=?').get(truckCode) : null; } catch (e) { base = null; }
  let area = clean(q.area, 120);
  if (!area && opCode) { try { const op = D.db.prepare('SELECT from_place FROM operations WHERE code=?').get(opCode); area = clean(op && op.from_place, 120); } catch (e) { } }
  const busy = new Set();
  try { for (const r of D.db.prepare("SELECT truck FROM operations WHERE status IN ('جاري التنفيذ','تم التحميل','في الطريق')").all()) busy.add(String(r.truck || '')); } catch (e) { }
  try { for (const r of D.db.prepare("SELECT truck FROM truck_reservations WHERE status='held'").all()) busy.add(String(r.truck || '')); } catch (e) { }
  const trucks = [];
  for (const t of D.db.prepare('SELECT * FROM trucks').all()) {
    if (t.is_archived) continue;
    if (truckCode && t.code === truckCode) continue;
    if (!truckUsable(t)) continue;
    if (busy.has(String(t.code))) continue;
    if (base && base.body_type && t.body_type && String(t.body_type) !== String(base.body_type)) continue;
    if (base && base.type && t.type && String(t.type) !== String(base.type)) continue;
    const sameArea = area && (String(t.base_place || '') === area || String(t.work_areas || '').indexOf(area) >= 0);
    trucks.push({ code: t.code, plate: t.head_plate || '', type: t.type || '', body_type: t.body_type || '', tons: t.tons == null ? null : +t.tons, area: t.base_place || t.work_areas || '', supplier: t.supplier || '', same_area: !!sameArea });
  }
  trucks.sort((a, b) => (b.same_area - a.same_area) || ((b.tons || 0) - (a.tons || 0)));
  // سواقين بدلاء: نشط، رخصته سارية، ومش على نقلة جارية
  const onTrip = new Set();
  try { for (const r of D.db.prepare("SELECT driver FROM operations WHERE status IN ('جاري التنفيذ','تم التحميل','في الطريق')").all()) onTrip.add(String(r.driver || '')); } catch (e) { }
  const drivers = [];
  for (const d of D.db.prepare('SELECT * FROM drivers').all()) {
    if (d.is_archived) continue;
    if (String(d.status || 'نشط') !== 'نشط') continue;
    if (onTrip.has(String(d.code))) continue;
    const le = String(d.license_exp || ''); if (le && le < today()) continue;
    if (q.driver && String(d.code) === String(q.driver)) continue;
    const sameArea = area && String(d.address || '').indexOf(area) >= 0;
    drivers.push({ code: d.code, name: d.name || d.name_ar || '', phone: d.phone || '', license_exp: d.license_exp || '', same_area: !!sameArea });
  }
  drivers.sort((a, b) => (b.same_area - a.same_area));
  const partners = listPartners({ status: 'نشط' });
  const pick = (kind) => partners.filter(p => p.kind === kind && (!area || !p.area || String(p.area).indexOf(area) >= 0 || String(p.coverage || '').indexOf(area) >= 0));
  return {
    for: { truck: truckCode || null, op: opCode || null, area: area || null },
    trucks: trucks.slice(0, 12), drivers: drivers.slice(0, 12),
    workshops: pick('ورشة'), tows: pick('ونش'), surveyors: pick('مندوب معاينة تأمين'),
  };
}

// ---------- حجز العربية قبل النقلة (trucks.status) ----------
function reservationRow(r) {
  return { code: r.code, truck: r.truck, operation: r.operation || '', from_at: r.from_at || '', to_at: r.to_at || '', status: r.status, status_ar: RV_STATUS[r.status] || r.status, note: r.note || '', created_by: r.created_by || '', created_at: r.created_at || '', released_at: r.released_at || '' };
}
function nextRvCode() {
  const y = new Date().getUTCFullYear(); let i = 1;
  for (;;) { const c = 'RSV-' + y + '-' + String(i).padStart(4, '0'); if (!D.db.prepare('SELECT 1 FROM truck_reservations WHERE code=?').get(c)) return c; i++; }
}
function activeReservation(truck) {
  ensure();
  const r = D.db.prepare("SELECT * FROM truck_reservations WHERE truck=? AND status='held' ORDER BY id DESC LIMIT 1").get(String(truck || ''));
  return r ? reservationRow(r) : null;
}
function reservations(q) {
  ensure();
  const where = []; const args = [];
  if (q && q.truck) { where.push('truck=?'); args.push(String(q.truck)); }
  if (q && q.status) { where.push('status=?'); args.push(String(q.status)); }
  const rows = D.db.prepare('SELECT * FROM truck_reservations' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id DESC LIMIT 200').all(...args);
  return rows.map(reservationRow);
}
function reserve(b, u) {
  ensure();
  const truck = clean(b.truck, 40); if (!truck) { const e = new Error('اختار العربية'); e.status = 400; throw e; }
  const t = D.db.prepare('SELECT * FROM trucks WHERE code=?').get(truck);
  if (!t) { const e = new Error('العربية غير موجودة'); e.status = 404; throw e; }
  if (['في صيانة', 'خارج الخدمة'].includes(String(t.status || ''))) { const e = new Error('العربية حالتها «' + t.status + '» ومينفعش تتحجز'); e.status = 400; throw e; }
  const cur = activeReservation(truck);
  const op = clean(b.operation, 40);
  if (cur && cur.operation !== op) { const e = new Error('العربية محجوزة بالفعل' + (cur.operation ? ' على النقلة ' + cur.operation : '') + ' — فكّ الحجز الأول أو اختار عربية تانية'); e.status = 409; throw e; }
  if (cur && cur.operation === op) return { ok: true, already: true, reservation: cur };
  const code = nextRvCode(); const at = now(); const by = (u && u.username) || 'system';
  D.db.prepare('INSERT INTO truck_reservations(code,truck,operation,from_at,to_at,status,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(code, truck, op || null, clean(b.from_at, 30) || at, clean(b.to_at, 30) || null, 'held', clean(b.note, 300) || null, by, at);
  D.db.prepare('UPDATE trucks SET status=? WHERE code=?').run('محجوز', truck);
  try { D.audit(by, 'truck_reserve', 'trucks', truck, { reservation: code, operation: op || null }); } catch (e) { }
  return { ok: true, code, reservation: activeReservation(truck) };
}
function release(code, u, note) {
  ensure();
  const r = D.db.prepare('SELECT * FROM truck_reservations WHERE code=?').get(String(code || ''));
  if (!r) { const e = new Error('الحجز غير موجود'); e.status = 404; throw e; }
  if (r.status !== 'held') return { ok: true, already: true, reservation: reservationRow(r) };
  const at = now(); const by = (u && u.username) || 'system';
  D.db.prepare("UPDATE truck_reservations SET status='released',released_by=?,released_at=?,release_note=? WHERE id=?").run(by, at, clean(note, 300) || null, r.id);
  const t = D.db.prepare('SELECT status FROM trucks WHERE code=?').get(String(r.truck));
  if (t && String(t.status || '') === 'محجوز') D.db.prepare('UPDATE trucks SET status=? WHERE code=?').run('متاحة', r.truck);
  try { D.audit(by, 'truck_unreserve', 'trucks', r.truck, { reservation: r.code, note: clean(note, 200) || null }); } catch (e) { }
  return { ok: true, reservation: reservationRow(D.db.prepare('SELECT * FROM truck_reservations WHERE id=?').get(r.id)) };
}

// ---------- النزاع المفتوح (UJ-DISP-10-1): بيحجز المبلغ من مستحق المورد، ومش بيمنع القفل ----------
function disputeOf(opCode) {
  const code = String(opCode || '');
  if (!code) return { open: 0, claim: 0, incidents: [] };
  let rows = [];
  try { rows = D.db.prepare("SELECT code,type,severity,status,title,claim,date FROM incidents WHERE operation=? AND status NOT IN ('تم الحل','مغلق بدون حل')").all(code); } catch (e) { rows = []; }
  let claim = 0; for (const r of rows) claim += num(r.claim) || 0;
  return { open: rows.length, claim: Math.round(claim * 100) / 100, incidents: rows.map(r => ({ code: r.code, type: r.type || '', severity: r.severity || '', title: r.title || '', claim: num(r.claim) || 0, date: r.date || '' })) };
}

// ---------- الجاهزية: اللي بيتقرأ في شاشة الطوارئ وفي زرار الاستغاثة ----------
function readiness(q) {
  ensure();
  const truck = clean(q && q.truck, 40), op = clean(q && q.op, 40);
  let opRow = null; try { opRow = op ? D.db.prepare('SELECT code,truck,driver,from_place,to_place,status FROM operations WHERE code=?').get(op) : null; } catch (e) { }
  const tk = truck || (opRow ? String(opRow.truck || '') : '');
  const alt = alternatives({ truck: tk, op: op });
  const N = numbers();
  return {
    truck: tk || null, op: op || null, op_row: opRow || null,
    numbers: N.numbers, missing_numbers: N.missing,
    kit: tk ? kitState(tk) : { truck: null, items: kitItems(), missing: [], unchecked: [], ok: false, last_check_at: null },
    alternatives: alt, reservation: tk ? activeReservation(tk) : null,
    dispute: op ? disputeOf(op) : null,
  };
}

// ---------- محضر الحادث / البلاغ (طباعة) ----------
function sheetData(incidentCode) {
  ensure();
  const inc = D.db.prepare('SELECT * FROM incidents WHERE code=?').get(String(incidentCode || ''));
  if (!inc) { const e = new Error('السجل غير موجود'); e.status = 404; throw e; }
  let op = null, truck = null, driver = null;
  try { op = inc.operation ? D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(inc.operation)) : null; } catch (e) { }
  if (op) {
    try { truck = op.truck ? D.db.prepare('SELECT * FROM trucks WHERE code=?').get(String(op.truck)) : null; } catch (e) { }
    try { driver = op.driver ? D.db.prepare('SELECT * FROM drivers WHERE code=?').get(String(op.driver)) : null; } catch (e) { }
  }
  let party = null; try { party = inc.party ? D.db.prepare('SELECT code,name,phone,type FROM parties WHERE code=?').get(String(inc.party)) : null; } catch (e) { }
  let sos = null; try { sos = D.db.prepare('SELECT code,lat,lng,device_at,arrived_at FROM driver_sos WHERE incident=? ORDER BY id DESC LIMIT 1').get(String(inc.code)); } catch (e) { }
  let S = {}; try { S = D.getSettings() || {}; } catch (e) { }
  return { incident: inc, op, truck, driver, party, sos, company: clean(S.company_name || S.brand || 'ديزل', 120), printed_at: now() };
}
function sheetHTML(code) {
  const d = sheetData(code); const i = d.incident;
  const row = (k, v) => '<tr><th>' + esc(k) + '</th><td>' + esc(v == null || v === '' ? '—' : v) + '</td></tr>';
  const sig = '<div class="sigs"><div><span>توقيع السائق</span><i></i></div><div><span>توقيع مندوب المعاينة / الورشة</span><i></i></div><div><span>توقيع غرفة العمليات</span><i></i></div></div>';
  return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>محضر ' + esc(i.code) + '</title>' + SHEET_CSS + '</head><body>'
    + '<header><div class="co">' + esc(d.company) + '</div><div class="ttl">محضر حادث / بلاغ طوارئ</div><div class="no">رقم المحضر: ' + esc(i.code) + ' — تاريخ الطباعة: ' + esc(String(d.printed_at).slice(0, 16).replace('T', ' ')) + '</div></header>'
    + '<table>' + row('نوع الواقعة', i.type) + row('الدرجة', i.severity) + row('الحالة', i.status) + row('تاريخ الواقعة', i.date)
    + row('النقلة', i.operation || '—') + row('خط السير', (d.op && (d.op.from_place || '') + ' → ' + (d.op.to_place || '')) || '—')
    + row('العربية', d.truck ? (d.truck.code + ' — ' + (d.truck.head_plate || '') + ' — ' + (d.truck.type || '')) : (i.plate || '—'))
    + row('السائق', d.driver ? (d.driver.name || d.driver.name_ar || '') + ' — ' + (d.driver.phone || '') : (i.driver_name || '—'))
    + row('الطرف المعني', d.party ? d.party.name + ' (' + d.party.type + ') — ' + (d.party.phone || '') : (i.party || '—'))
    + row('الموقع', (i.lat && i.lng) ? ('https://maps.google.com/?q=' + i.lat + ',' + i.lng) : '—')
    + row('قيمة المطالبة / الخسارة', i.claim != null && i.claim !== '' ? i.claim : '—')
    + row('مسؤول المتابعة', i.owner_name || i.owner || '—') + row('سجّله', i.reported_by || '—') + '</table>'
    + '<h3>وصف الواقعة</h3><div class="txt">' + esc(i.details || '—').replace(/\n/g, '<br>') + '</div>'
    + (d.sos ? '<h3>بيانات الاستغاثة</h3><table>' + row('رقم الاستغاثة', d.sos.code) + row('موقع الاستغاثة', d.sos.lat ? ('https://maps.google.com/?q=' + d.sos.lat + ',' + d.sos.lng) : '—') + row('وقت الجهاز', d.sos.device_at) + row('وقت الوصول للسيرفر', d.sos.arrived_at) + '</table>' : '')
    + '<h3>إجراءات اتُّخذت</h3><div class="txt lines">' + '<br>'.repeat(4) + '</div>'
    + '<h3>الحل / القرار</h3><div class="txt">' + esc(i.resolution || '') + '</div>'
    + sig
    + '<footer>طبعة من نظام ' + esc(d.company) + ' — ' + esc(String(d.printed_at).slice(0, 10)) + '</footer></body></html>';
}
function blankSheetHTML() {
  let S = {}; try { S = D.getSettings() || {}; } catch (e) { }
  const co = clean(S.company_name || S.brand || 'ديزل', 120);
  const row = (k) => '<tr><th>' + esc(k) + '</th><td></td></tr>';
  return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>بلاغ طوارئ — نموذج فاضي</title>' + SHEET_CSS + '</head><body>'
    + '<header><div class="co">' + esc(co) + '</div><div class="ttl">بلاغ حادث / طوارئ (نموذج للطباعة)</div><div class="no">يتكتب بالإيد لو التنبيه جالك بتليفون — وبعدها يتسجل على النظام</div></header>'
    + '<table>' + row('التاريخ والوقت') + row('نوع الواقعة (حادث / تلف بضاعة / سرقة / حجز / غش / وفاة / أخرى)') + row('رقم النقلة') + row('العربية / اللوحة') + row('السائق والتليفون')
    + row('المكان (وصف + إحداثيات لو متاحة)') + row('الطرف المعني') + row('قيمة المطالبة التقديرية') + row('مين حضر من الجهات (شرطة / إسعاف / ورشة / ونش)') + '</table>'
    + '<h3>وصف الواقعة</h3><div class="txt lines">' + '<br>'.repeat(5) + '</div>'
    + '<h3>الإجراءات الفورية</h3><div class="txt lines">' + '<br>'.repeat(3) + '</div>'
    + '<div class="sigs"><div><span>توقيع السائق</span><i></i></div><div><span>توقيع الشاهد / مندوب المعاينة</span><i></i></div><div><span>توقيع غرفة العمليات</span><i></i></div></div>'
    + '</body></html>';
}
const SHEET_CSS = '<style>body{font-family:"Segoe UI",Tahoma,Arial,sans-serif;color:#111;margin:24px;font-size:13px}header{border-bottom:3px solid #111;margin-bottom:14px;padding-bottom:8px}'
  + '.co{font-size:18px;font-weight:700}.ttl{font-size:16px;margin-top:4px}.no{font-size:11px;color:#444;margin-top:4px}'
  + 'table{width:100%;border-collapse:collapse;margin-bottom:12px}th,td{border:1px solid #999;padding:6px 8px;text-align:right;vertical-align:top}th{width:26%;background:#f2f2f2;font-weight:600}'
  + 'h3{margin:14px 0 6px;font-size:13px;border-bottom:1px solid #ccc;padding-bottom:3px}.txt{min-height:34px;border:1px dashed #bbb;padding:8px;margin-bottom:8px}.lines{min-height:70px}'
  + '.sigs{display:flex;gap:18px;margin-top:26px}.sigs>div{flex:1;text-align:center}.sigs span{display:block;font-size:11px;margin-bottom:26px}.sigs i{display:block;border-top:1px solid #333}'
  + 'footer{margin-top:22px;font-size:10px;color:#666;border-top:1px solid #ddd;padding-top:6px}'
  + '@media print{body{margin:10mm}.noprint{display:none}}</style>';

// ---------- المسارات ----------
function isStaff(u) { return !!u && VIEW_ROLES.indexOf(String(u.role)) >= 0; }
function canEdit(u) { return !!u && EDIT_ROLES.indexOf(String(u.role)) >= 0; }
async function route(o) {
  const { res, p, method, u, send, readBody, bad, forbid, nf, url } = o;
  if (p[0] !== 'emg') return false;
  if (!isStaff(u)) throw forbid('شاشة الطوارئ لحسابات الستاف بس');
  const qs = (k) => (url && url.searchParams.get(k)) || '';
  if (method === 'GET' && !p[1]) return send(res, 200, readiness({ truck: qs('truck'), op: qs('op') })), true;
  if (method === 'GET' && p[1] === 'partners') return send(res, 200, { partners: listPartners({ kind: qs('kind'), status: qs('status') }) }), true;
  if (method === 'POST' && p[1] === 'partners' && !p[2]) {
    if (!canEdit(u)) throw forbid('تعديل شركاء الطوارئ للتشغيل والإدارة');
    const b = (await readBody(o.req)) || {};
    if (b.code && CONTRACT_ROLES.indexOf(String(u.role)) < 0 && (b.contract_no || b.contract_terms || b.rate_call != null)) throw forbid('شروط وأسعار العقد للإدارة ومدير التشغيل فقط');
    return send(res, 200, { ok: true, partner: savePartner(b, u) }), true;
  }
  if (method === 'POST' && p[1] === 'partners' && p[3] === 'status') {
    if (!canEdit(u)) throw forbid('تعديل شركاء الطوارئ للتشغيل والإدارة');
    const b = (await readBody(o.req)) || {};
    return send(res, 200, setPartnerStatus(decodeURIComponent(p[2]), b.status, u)), true;
  }
  if (method === 'GET' && p[1] === 'contract' && p[2] && p[3] === 'print.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(contractHTML(decodeURIComponent(p[2]))), true; }
  if (method === 'GET' && p[1] === 'numbers') return send(res, 200, numbers()), true;
  if (method === 'POST' && p[1] === 'numbers') {
    if (!canEdit(u)) throw forbid('أرقام الطوارئ للتشغيل والإدارة');
    return send(res, 200, saveNumber((await readBody(o.req)) || {}, u)), true;
  }
  if (method === 'GET' && p[1] === 'kit') return send(res, 200, kitState(qs('truck'))), true;
  if (method === 'POST' && p[1] === 'kit' && p[2] === 'check') {
    if (!canEdit(u)) throw forbid('فحص شنطة السلامة للتشغيل والإدارة');
    return send(res, 200, checkKit((await readBody(o.req)) || {}, u)), true;
  }
  if (method === 'GET' && p[1] === 'alternatives') return send(res, 200, alternatives({ truck: qs('truck'), op: qs('op'), area: qs('area') })), true;
  if (method === 'GET' && p[1] === 'reservations') return send(res, 200, { reservations: reservations({ truck: qs('truck'), status: qs('status') }) }), true;
  if (method === 'POST' && p[1] === 'reserve') {
    if (!canEdit(u)) throw forbid('حجز العربية للتشغيل والإدارة');
    return send(res, 200, reserve((await readBody(o.req)) || {}, u)), true;
  }
  if (method === 'POST' && p[1] === 'reservations' && p[2] && p[3] === 'release') {
    if (!canEdit(u)) throw forbid('فك الحجز للتشغيل والإدارة');
    const b = (await readBody(o.req)) || {};
    return send(res, 200, release(decodeURIComponent(p[2]), u, b.note)), true;
  }
  if (method === 'GET' && p[1] === 'dispute' && p[2]) return send(res, 200, disputeOf(decodeURIComponent(p[2]))), true;
  if (method === 'GET' && p[1] === 'incidents') {
    const rows = D.db.prepare("SELECT code,type,severity,status,title,operation,claim,date FROM incidents WHERE status NOT IN ('تم الحل','مغلق بدون حل') ORDER BY id DESC LIMIT 30").all();
    return send(res, 200, { incidents: rows.map(r => ({ code: r.code, type: r.type || '', severity: r.severity || '', title: r.title || '', operation: r.operation || '', claim: num(r.claim) || 0, date: r.date || '' })) }), true;
  }
  if (method === 'GET' && p[1] === 'sheet' && p[2] === 'blank.html') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(blankSheetHTML()), true; }
  if (method === 'GET' && p[1] === 'sheet' && p[2]) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(sheetHTML(decodeURIComponent(p[2]))), true; }
  return false;
}
function contractHTML(code) {
  const c = contract(code);
  return '<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>' + esc(c.title) + '</title>' + SHEET_CSS + '</head><body>'
    + '<header><div class="co">' + esc(c.company) + '</div><div class="ttl">' + esc(c.title) + '</div><div class="no">رقم العقد: ' + esc(c.contract_no || '—') + ' — التاريخ: ' + esc(c.contract_date) + '</div></header>'
    + '<div class="txt">' + c.lines.map(l => esc(l)).join('<br>') + '</div>'
    + '<div class="sigs"><div><span>الطرف الأول — ' + esc(c.company) + '</span><i></i></div><div><span>الطرف الثاني — ' + esc(c.partner.name) + '</span><i></i></div></div>'
    + '</body></html>';
}

module.exports = { ensure, KINDS, PSTATUS, listPartners, savePartner, setPartnerStatus, contract, numbers, saveNumber, kitItems, kitState, checkKit, alternatives, reserve, release, reservations, activeReservation, disputeOf, readiness, sheetData, sheetHTML, blankSheetHTML, contractHTML, route };
