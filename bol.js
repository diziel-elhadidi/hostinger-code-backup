'use strict';
// bol.js — البوليصة الإلكترونية (e-BOL) لديزل. ملف جديد بالكامل، لا يعدّل أي موديول قائم.
// يتربط بالسيرفر عبر بلوك تفويض في server.js: /api/bol/* ← هذا الملف.
// التخزين: نفس قاعدة app.db (WAL) بجداول مستقلة bols / bol_versions / bol_signatures / bol_counters.
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');

function migrate() {
  db.exec(`
  CREATE TABLE IF NOT EXISTS bols (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_no TEXT UNIQUE NOT NULL,          -- DZL-YYYY-NNNNNN
    seal_no TEXT UNIQUE NOT NULL,         -- S-NNNNNN
    verify_code TEXT UNIQUE NOT NULL,     -- XXXX-XXXX
    op_code TEXT NOT NULL,                -- كود النقلة OP-...
    wo_code TEXT,                         -- أمر الشغل WO-...
    version INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'valid', -- valid | superseded | canceled
    snapshot TEXT NOT NULL,               -- JSON: كل حقول البوليصة وقت الإصدار (٧ أقسام)
    lawyer_draft INTEGER NOT NULL DEFAULT 1, -- بانر مسودة المحامي: 1 ظاهر
    issued_by TEXT NOT NULL,
    issued_at TEXT NOT NULL,
    is_test INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS bol_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_id INTEGER NOT NULL REFERENCES bols(id),
    version INTEGER NOT NULL,
    change_note TEXT NOT NULL,            -- وصف التغيير: «تصاريح 0 ← 500»
    changed_by TEXT NOT NULL,
    changed_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS bol_signatures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bol_id INTEGER NOT NULL REFERENCES bols(id),
    version INTEGER NOT NULL,             -- التوقيع على إصدار بعينه
    role TEXT NOT NULL,                   -- shipper | driver | receiver
    signer_name TEXT NOT NULL,
    method TEXT NOT NULL,                 -- email_code | driver_app
    signed_at TEXT NOT NULL,
    UNIQUE(bol_id, version, role)
  );
  CREATE TABLE IF NOT EXISTS bol_counters (
    key TEXT PRIMARY KEY,                 -- bol:YYYY | seal
    val INTEGER NOT NULL
  );`);
}
migrate();

const now = () => new Date().toISOString();
const pad = (n, w) => String(n).padStart(w, '0');

function nextNo(kind) {
  const year = new Date().getFullYear();
  const key = kind === 'seal' ? 'seal' : 'bol:' + year;
  db.prepare('INSERT INTO bol_counters(key,val) VALUES(?,0) ON CONFLICT(key) DO NOTHING').run(key);
  db.prepare('UPDATE bol_counters SET val=val+1 WHERE key=?').run(key);
  const { val } = db.prepare('SELECT val FROM bol_counters WHERE key=?').get(key);
  return kind === 'seal' ? 'S-' + pad(val, 6) : 'DZL-' + year + '-' + pad(val, 6);
}

const newVerifyCode = () => {
  const a = crypto.randomBytes(4).toString('hex').toUpperCase().replace(/[01IO]/g, 'K');
  return a.slice(0, 4) + '-' + a.slice(4, 8);
};

// إصدار بوليصة لنقلة. snapshot يتبنى في الراوت من بيانات النقلة الحية + الحقول الجديدة.
function issue({ opCode, woCode, snapshot, isTest }, username) {
  if (!opCode || !snapshot) throw new Error('MISSING_FIELDS');
  const dup = db.prepare("SELECT id, bol_no, version FROM bols WHERE op_code=? AND status='valid'").get(opCode);
  if (dup) { const e = new Error('BOL_EXISTS'); e.bol = dup; throw e; }
  const bolNo = nextNo('bol'); const sealNo = nextNo('seal'); const vc = newVerifyCode();
  const r = db.prepare(`INSERT INTO bols(bol_no,seal_no,verify_code,op_code,wo_code,version,status,snapshot,lawyer_draft,issued_by,issued_at,is_test)
    VALUES(?,?,?,?,?,1,'valid',?,1,?,?,?)`).run(bolNo, sealNo, vc, opCode, woCode || null, JSON.stringify(snapshot), username, now(), isTest ? 1 : 0);
  const id = Number(r.lastInsertRowid);
  db.prepare('INSERT INTO bol_versions(bol_id,version,change_note,changed_by,changed_at) VALUES(?,1,?,?,?)')
    .run(id, 'إصدار v1', username, now());
  return get(id);
}

function get(id) {
  const b = db.prepare('SELECT * FROM bols WHERE id=?').get(id);
  if (!b) return null;
  b.snapshot = JSON.parse(b.snapshot);
  b.versions = db.prepare('SELECT version,change_note,changed_by,changed_at FROM bol_versions WHERE bol_id=? ORDER BY version').all(id);
  b.signatures = db.prepare('SELECT version,role,signer_name,method,signed_at FROM bol_signatures WHERE bol_id=? ORDER BY version,role').all(id);
  return b;
}

const getByNo = (bolNo) => { const r = db.prepare('SELECT id FROM bols WHERE bol_no=?').get(bolNo); return r ? get(r.id) : null; };
const listByOp = (opCode) => db.prepare('SELECT id,bol_no,version,status,issued_at FROM bols WHERE op_code=? ORDER BY id DESC').all(opCode);

// إصدار جديد بعد تعديل: القديم superseded والجديد valid بنفس رقم البوليصة؟ لا — قرار النموذج: الإصدار الجديد رقم v جديد على نفس البوليصة.
function bumpVersion(id, { snapshot, changeNote }, username) {
  const b = db.prepare('SELECT * FROM bols WHERE id=?').get(id);
  if (!b) return null;
  if (b.status === 'canceled') throw new Error('BOL_CANCELED');
  const v = b.version + 1;
  db.prepare('UPDATE bols SET version=?, snapshot=?, status=? WHERE id=?').run(v, JSON.stringify(snapshot), 'valid', id);
  db.prepare('INSERT INTO bol_versions(bol_id,version,change_note,changed_by,changed_at) VALUES(?,?,?,?,?)')
    .run(id, v, changeNote || ('تعديل — إصدار v' + v), username, now());
  return get(id);
}

function sign(id, { role, signerName, method }, username) {
  const b = db.prepare('SELECT * FROM bols WHERE id=?').get(id);
  if (!b) return null;
  if (!['shipper', 'driver', 'receiver'].includes(role)) throw new Error('BAD_ROLE');
  db.prepare(`INSERT INTO bol_signatures(bol_id,version,role,signer_name,method,signed_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(bol_id,version,role) DO UPDATE SET signer_name=excluded.signer_name, method=excluded.method, signed_at=excluded.signed_at`)
    .run(id, b.version, role, signerName, method, now());
  return get(id);
}

// تحقق عام (بدون تسجيل): الكود يقول صالحة/قديمة/غير موجودة. صفحة diziel.app/verify تستهلكه.
function verify(code) {
  const b = db.prepare('SELECT id,bol_no,version,status,issued_at FROM bols WHERE verify_code=?').get(String(code || '').trim().toUpperCase());
  if (!b) return { found: false };
  return { found: true, bol_no: b.bol_no, version: b.version, latest: b.status === 'valid', status: b.status, issued_at: b.issued_at };
}


// تحقق عام بأضيق بيانات ممكنة (للنشر على المسار العام): كود التحقق + رقم النسخة + هل هي الأحدث. مفيش أي بيانات تانية.
function verifyPublic(code) {
  const b = db.prepare('SELECT verify_code,version,status FROM bols WHERE verify_code=?').get(String(code || '').trim().toUpperCase());
  if (!b) return null;
  return { verify_code: b.verify_code, version: b.version, latest: b.status === 'valid' };
}

// buildSnapshot: يبني الـJSON الكامل للبوليصة من سجل النقلة الحي + إثراء من جداول parties/drivers/trucks.
// كل الأرقام المالية مشتقة من C واحد (سعر الجهة المشغلة المقبول) — ممنوع أرقام مكتوبة.
// الحقول الناقصة من النظام حالياً بتسجل null وتتجمع في snapshot.missing عشان تظهر للمراجعة.
// p76 (2026-12-04): كتالوج شروط البوليصة — القايمة الكاملة بحالة كل بند (مش الناقص بس).
// الترتيب ثابت، والنص هو نفسه اللي بيتحط في snapshot.missing، فالمطابقة بالحرف.
const BOL_SUPER = ['admin'];   // p79: تجاوز قفل الطباعة للسوبر أدمن بس
const BOL_COND = [
  'money.C (سعر الجهة المشغلة)',
  'money.permits_cost (حقل جديد: تكلفة التصاريح)',
  'parties.shipper.name',
  'parties.operator.name',
  'route.from_place',
  'route.to_place',
  'cargo.desc',
  'parties.receiver.* (حقول جديدة على النقلة)',
  'route.times (أوقات وصل/بدأ/خلص + المصدر — جديدة)',
  'route.distance_km',
  'cargo.declared_value (جديد)',
  'cargo.requirements (جديد)',
  'truck.license_unit (رخصة العربية)',
  'truck.head_exp (رخصة العربية سارية وقت الإصدار)',
  'parties.broker.tax_no/commercial_reg (بيانات الوسيط)',
  'truck.driver.phone',
];
function buildSnapshot(trip, extra) {
  extra = extra || {};
  const missing = [];
  const look = (table, code) => {
    if (!code) return null;
    if (extra[table]) return extra[table];
    try { return db.prepare('SELECT * FROM ' + table + ' WHERE code=?').get(code) || null; }
    catch (e) { return null; }
  };
  const client = look('parties', trip.client);
  const supplier = look('parties', trip.supplier);
  const driver = look('drivers', trip.driver);
  const truck = look('trucks', trip.truck);
  const agent = truck && truck.agent ? (() => { try { return db.prepare('SELECT * FROM agents WHERE code=?').get(String(truck.agent)); } catch (e) { return null; } })() : null;
  const setv = (k) => { try { const r = db.prepare('SELECT v FROM settings WHERE k=?').get(k); if (!r || r.v == null) return null; let v = r.v; try { v = JSON.parse(r.v); } catch (e) {} return v == null ? null : (String(v).trim() || null); } catch (e) { return null; } };
  const brTax = setv('company_tax_id'), brCr = setv('company_cr');
  const req = (v, label) => { if (v == null || v === '') missing.push(label); return v == null || v === '' ? null : v; };

  const C = trip.supplier_price != null ? +trip.supplier_price : (trip.s_rate != null ? +trip.s_rate : null);
  if (C == null) missing.push('money.C (سعر الجهة المشغلة)');
  const r2m = (x) => Math.round(x * 100) / 100;
  const det = +trip.c_det || 0, ovn = +trip.c_overnight || 0, permits = +trip.permits_cost || 0;
  if (!trip.permits_cost) missing.push('money.permits_cost (حقل جديد: تكلفة التصاريح)');
  const base = C == null ? null : C + det + ovn;
  const nawlon = base == null ? null : r2m(base / 0.93);
  const admin3 = nawlon == null ? null : r2m(nawlon * 0.03);
  const clientPreVat = nawlon == null ? null : r2m(nawlon + admin3 + permits);
  const vatRate = trip.c_vat_rate != null ? +trip.c_vat_rate : 0.14;
  const vat = clientPreVat == null ? null : r2m(clientPreVat * vatRate);
  const clientTotal = clientPreVat == null ? null : r2m(clientPreVat + vat);
  const suppTotal = C == null ? null : r2m(C + permits);
  const margin = (clientPreVat == null || suppTotal == null) ? null : r2m(clientPreVat - suppTotal);

  const profOf = (raw) => { if (!raw) return null; try { return JSON.parse(raw); } catch (e) { return null; } };
  const placeProf = (pid) => { if (!pid) return null; try { const r = db.prepare('SELECT det_profile FROM places WHERE code=? OR id=?').get(String(pid), +pid || -1); return profOf(r && r.det_profile); } catch (e) { return null; } };
  const profL = placeProf(trip.from_place_id), profU = placeProf(trip.to_place_id);   // بروفايل عطلة كل مكان (places.det_profile) — العملة والبنود بتيجي منه
  const profC = profOf(client && client.det_profile_c);   // بروفايل العميل: بيحدد المبلغ بس، مش العملة
  const profTerms = [...new Set([profL, profU].filter(Boolean).map(p => p.terms).filter(t => t && String(t).trim()))];

  const snap = {
    meta: { generated_at: now(), terms: { client: 'AGR-C-v3', supplier: 'AGR-S-v2' }, lawyer_draft: true },
    parties: {
      shipper: { code: trip.client || null, name: req(trip.client_name || (client && client.name), 'parties.shipper.name'), tax_no: (client && client.tax_no) || null, phone: (client && client.phone) || null, contact: (client && client.contact) || null },
      receiver: {
        name: trip.receiver_name || null, contact: trip.receiver_contact || null,
        phone: trip.receiver_phone || null, delivery_date: trip.delivery_date || null,
      },
      broker: { name: 'شركة الشبكة العنكبوتية للنقل البري (ديزل)', tax_no: brTax, commercial_reg: brCr, emergency: '01000192313', ops_contact: trip.ops_emp_name || null },
      operator: { code: trip.supplier || null, name: req(trip.supplier_name || (supplier && supplier.name), 'parties.operator.name'), supplier_class: (supplier && supplier.supplier_class) || null, tax_no: (supplier && supplier.supplier_class === 'فرد') ? null : ((supplier && supplier.tax_no) || null), transport_license: (supplier && supplier.supplier_class === 'فرد') ? null : ((supplier && supplier.transport_license) || null) },
    },
    route: {
      from_place: req(trip.from_place, 'route.from_place'), to_place: req(trip.to_place, 'route.to_place'),
      distance_km: trip.distance_km != null ? trip.distance_km : null,
      load: { arrived_at: trip.load_arrived_at || null, started_at: trip.load_started_at || null, done_at: trip.load_done_at || null, source: trip.load_time_source || null, allowed_h: trip.det_free_load != null ? trip.det_free_load : null },
      unload: { arrived_at: trip.unload_arrived_at || null, started_at: trip.unload_started_at || null, done_at: trip.unload_done_at || null, source: trip.unload_time_source || null, allowed_h: trip.det_free_unload != null ? trip.det_free_unload : null },
    },
    cargo: {
      desc: req(trip.cargo, 'cargo.desc'), qty: trip.qty != null ? trip.qty : null, tons: trip.tons != null ? trip.tons : null,
      declared_value: trip.declared_value != null ? trip.declared_value : null,
      insurance: (trip.ins_company) ? { company: trip.ins_company, price: trip.ins_price != null ? trip.ins_price : null } : null,
      requirements: trip.cargo_requirements || null,
    },
    truck: {
      type: (truck && truck.type) || trip.truck || null, plate: (truck && truck.head_plate) || trip.plate || null,
      trailer: (truck && truck.trailer_plate) || trip.trailer || null,
      driver: { name: (driver && driver.name) || trip.driver_name || null, phone: (driver && driver.phone) || null, license_no: (driver && driver.license_no) || null },
    },
    detention: {   // العطلة بالساعات: بروفايل كل مكان + عملته (العطلة بعملة مكانها، من غير تحويل) + بنود المكان المطبوعة في نص البند
      load_profile: profL, unload_profile: profU, client_profile: profC, terms: profTerms,
      hours: { load: trip.det_load_hours != null ? +trip.det_load_hours : null, unload: trip.det_unload_hours != null ? +trip.det_unload_hours : null, nights: trip.det_hours_nights != null ? +trip.det_hours_nights : null },
      kind: trip.det_kind_eff || trip.det_kind || null,
      currency_s: trip.det_hours_s_cur || null, currency_c: trip.det_hours_c_cur || null,
      amount_s: trip.det_amount_s != null ? trip.det_amount_s : (trip.s_det != null ? +trip.s_det : null),
      amount_c: trip.det_amount_c != null ? trip.det_amount_c : (trip.c_det != null ? +trip.c_det : null),
      client_decision: trip.det_client || null,
    },
    money: {
      currency: trip.c_cur || 'جنيه', C: C, detention: det, overnight: ovn, permits: permits,
      nawlon: nawlon, admin3: admin3, client_prevat: clientPreVat,
      vat_rate: vatRate, vat: vat, client_total: clientTotal,
      supplier_total: suppTotal, margin: margin,
    },
    delivery: { status: trip.qty_status || null, received: trip.unload_weight || trip.qty || null, short: trip.c_short || null, notes: trip.qty_review_note || null, pod: trip.pod || null },
    signatures: [],
  };
  // حقول مش موجودة أصلاً في النظام (جديدة معتمدة): المستلم، أوقات التحميل/التفريغ ومصدرها، القيمة المعلنة، اشتراطات الشحنة، ترخيص نقل المشغلة، تكلفة التصاريح، بيانات الوسيط الضريبية/السجل
  if (!trip.receiver_name) missing.push('parties.receiver.* (حقول جديدة على النقلة)');
  if (!trip.load_arrived_at) missing.push('route.times (أوقات وصل/بدأ/خلص + المصدر — جديدة)');
  if (trip.distance_km == null) missing.push('route.distance_km');
  if (trip.declared_value == null) missing.push('cargo.declared_value (جديد)');
  if (!trip.cargo_requirements) missing.push('cargo.requirements (جديد)');
  // p80 (قرار محمد 60555079): الشرط الإلزامي على رخصة العربية نفسها. رخصة الوكيل اختيارية — بتتسجل في جدول agents كبيانات بس ومش بتضيف سبب قفل.
  if (!(truck && truck.license_unit)) missing.push('truck.license_unit (رخصة العربية)');
  if (!(truck && truck.head_exp) || String(truck.head_exp).slice(0, 10) < now().slice(0, 10)) missing.push('truck.head_exp (رخصة العربية سارية وقت الإصدار)');
  // p79: شرط 16 يتضاف بس لو بيانات الوسيط ناقصة فعلاً (قبل كده كانت null ثابتة فمستحيل يتقفل)
  if (!brTax || !brCr) missing.push('parties.broker.tax_no/commercial_reg (بيانات الوسيط)');
  if (!(driver && driver.phone)) missing.push('truck.driver.phone');
  // p76 (2026-12-04): الشرط ده كان بيتضاف دايمًا فمستحيل يتقفل. نفس المطلوب بيتحقق فعليًا في gateReasons
  // من الإعدادات (company_tax_id + company_cr) — فاتشال من هنا عشان ميبقاش مكرر ومستحيل.
  snap.missing = missing;
  snap.conditions = BOL_COND.map((l) => ({ key: l, label: l, ok: !missing.includes(l), owner: 'الأوبريشن' }));
  return snap;
}

// ==== p54h61+ : قالب طباعة البوليصة (٣ نسخ) + مولّد QR مستقل — مبني على العينات المعتمدة من المالك ٣ ديسمبر ====
// يطلّع مصفوفة 0/1 وSVG. الاستخدام: qrSvg('https://diziel.app/verify/K7Q4-M9XP')

const GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]; }
const gmul = (a, b) => (a && b) ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0;

function rsDivisor(deg) { const res = new Array(deg).fill(0); res[deg - 1] = 1; let root = 1; for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { res[j] = gmul(res[j], root); if (j + 1 < deg) res[j] ^= res[j + 1]; } root = gmul(root, 2); } return res; }
function rsEcc(data, deg) { const div = rsDivisor(deg); const res = new Array(deg).fill(0); for (const b of data) { const f = b ^ res.shift(); res.push(0); if (f) for (let i = 0; i < deg; i++) res[i] ^= gmul(div[i], f); } return res; }

// الإصدارات المدعومة (مستوى M، بلوك واحد): [إجمالي كلمات البيانات، كلمات التصحيح، سعة البايت]
const VERSIONS = { 1: { data: 16, ecc: 10, cap: 14 }, 2: { data: 26, ecc: 16, cap: 26 }, 3: { data: 44, ecc: 26, cap: 42 } };

function matrix(text) {
  const bytes = Buffer.from(text, 'utf8');
  let v = null;
  for (const k of [1, 2, 3]) if (bytes.length <= VERSIONS[k].cap) { v = k; break; }
  if (!v) throw new Error('qrgen: النص أطول من 42 بايت');
  const V = VERSIONS[v], size = 17 + 4 * v;

  const bits = [];
  const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(0b0100, 4); push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  const capBits = V.data * 8;
  push(0, Math.min(4, capBits - bits.length));
  while (bits.length % 8) bits.push(0);
  const dataCw = [];
  for (let i = 0; i < bits.length; i += 8) dataCw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const pads = [0xec, 0x11]; let pi = 0;
  while (dataCw.length < V.data) dataCw.push(pads[pi++ % 2]);
  const ecc = rsEcc(dataCw, V.ecc);
  const all = dataCw.concat(ecc);

  const m = Array.from({ length: size }, () => new Array(size).fill(null));   // null=فاضي، 'F'=نمط ثابت، 'D'=بيانات
  const setF = (r, c, val) => { m[r][c] = { t: 'F', v: val }; };
  const finder = (r, c) => { for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) { const rr = r + i, cc = c + j; if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue; const ii = Math.max(0, Math.min(6, i)), jj = Math.max(0, Math.min(6, j)); setF(rr, cc, (i < 0 || j < 0 || i > 6 || j > 6) ? 0 : (ii % 6 === 0 || jj % 6 === 0 || (ii >= 2 && ii <= 4 && jj >= 2 && jj <= 4)) ? 1 : 0); } };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) { setF(6, i, i % 2 === 0 ? 1 : 0); setF(i, 6, i % 2 === 0 ? 1 : 0); }
  if (v >= 2) { const c = size - 7; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) setF(c + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1 ? 1 : 0); }
  setF(size - 8, 8, 1);   // dark module
  // حجز مناطق الـformat info
  const setR = (r, c) => { m[r][c] = { t: 'R', v: 0 }; };
  for (let i = 0; i <= 8; i++) { if (i !== 6) { setR(8, i); setR(i, 8); } }
  for (let i = 0; i < 8; i++) { setR(8, size - 1 - i); setR(size - 1 - i, 8); }

  let bitIdx = 0; const totalBits = all.length * 8;
  const bitAt = (k) => (all[k >> 3] >> (7 - (k & 7))) & 1;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let i = 0; i < size; i++) {
      const r = upward ? size - 1 - i : i;
      for (const cc of [col, col - 1]) {
        if (m[r][cc] !== null) continue;
        let b = bitIdx < totalBits ? bitAt(bitIdx) : 0; bitIdx++;
        if ((r + cc) % 2 === 0) b ^= 1;   // قناع 0
        m[r][cc] = { t: 'D', v: b };
      }
    }
    upward = !upward;
  }

  // format info: مستوى M (00) + قناع 0 → 5 بت = 00000 → BCH
  const fmt = formatBits(0b00000);
  const posA = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const posB = [[size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8], [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]];
  for (let i = 0; i < 15; i++) { m[posA[i][0]][posA[i][1]] = { t: 'F', v: (fmt >> (14 - i)) & 1 }; m[posB[i][0]][posB[i][1]] = { t: 'F', v: (fmt >> (14 - i)) & 1 }; }

  return m.map(row => row.map(cell => (cell && cell.v) ? 1 : 0));
}

function formatBits(data5) {
  let d = data5 << 10;
  const g = 0b10100110111;   // BCH(15,5) generator
  for (let i = 14; i >= 10; i--) if ((d >> i) & 1) d ^= g << (i - 10);
  return ((data5 << 10) | d) ^ 0b101010000010010;   // قناع الـformat الثابت
}

function qrSvg(text, { scale = 4, border = 4 } = {}) {
  const m = matrix(text), n = m.length, w = (n + border * 2) * scale;
  let rects = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) rects += `<rect x="${(c + border) * scale}" y="${(r + border) * scale}" width="${scale}" height="${scale}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}" viewBox="0 0 ${w} ${w}"><rect width="${w}" height="${w}" fill="#fff"/><g fill="#000">${rects}</g></svg>`;
}

const COPIES = {
  client:    { n: 1, color: '#1f2a44', onColor: '#ffffff', label: 'الأصل · أبيض · نسخة العميل (الشاحن)', chip: 'نسخة العميل (الشاحن)', note: '', agr: 'AGR-C-v3' },
  carrier:   { n: 2, color: '#F5B301', onColor: '#1f2a44', label: 'أصفر · نسخة الجهة المشغّلة والسائق', chip: 'نسخة الجهة المشغّلة والسائق', note: 'بترجع موقعة بإثبات التسليم', agr: 'AGR-S-v2' },
  consignee: { n: 3, color: '#F2A4C0', onColor: '#1f2a44', label: 'وردي · نسخة المستلم', chip: 'نسخة المستلم', note: 'بتتفضل مع المستلم وقت الاستلام', agr: 'AGR-C-v3' },
};

// بنود الاتفاق (نص مبدئي مبني على قرارات المالك ٣ ديسمبر — بانتظار مراجعة المحامي)
const TERMS = {
  'AGR-C-v3': [
    ['الأدوار', 'شركة الشبكة العنكبوتية للنقل البري («ديزل») وسيط شحن بين العميل والجهة المشغّلة، ومش ناقل. الجهة المشغّلة هي اللي بتنفّذ النقل.'],
    ['المسؤولية والتأمين', 'الجهة المشغّلة مسؤولة عن البضاعة من الاستلام للتسليم حسب الاتفاق، وبحد أقصى القيمة المعلنة في البوليصة. التأمين اختيار العميل، ولو موجود بيتكتب رقم الوثيقة.'],
    ['التحميل والتفريغ والانتظار', 'الوقت المسموح وسعر الانتظار بيتاخدوا من عرض السعر بتاع النقلة. الأوقات بتتسجل من تطبيق السائق بالوقت والموقع. الزيادة فوق ١٠٪ من الوقت المسموح بترجع لمراجعة الأوبريشن قبل الفاتورة.'],
    ['التأخير', 'جزاء التأخير عن ميعاد التسليم ٠.٥٪ من النولون عن كل يوم، وبحد أقصى ١٠٪ من النولون.'],
    ['العجز والتلف', 'أي عجز أو تلف بيتثبت في البوليصة وقت الاستلام بالكمية والسبب والصور، وبتراجع قيمتها على حساب الجهة المشغّلة.'],
    ['السداد', 'العميل بيدفع لديزل بالتحويل البنكي على بنك مصر حساب ٢٢٠٠٣٣٤٤ خلال ٧ أيام من تسليم الفاتورة من ديزل بالبريدية.'],
    ['مدة الاتفاق', 'سنة من تاريخ الموافقة، وتتجدد تلقائي، وأي طرف يقدر ينهيه بإخطار قبلها بـ ٣٠ يوم.'],
    ['التعديل والتحقق', 'أي تعديل بعد التوقيع بيطلع إصدار جديد من البوليصة، والإصدار القديم بيفضل في السجل. للتأكد إن البوليصة أصلية: امسح الـ QR أو افتح diziel.app/verify واكتب الرقم. لو اتعدلت بعد الطباعة، الصفحة هتقول إن النسخة قديمة.'],
  ],
  'AGR-S-v2': [
    ['الأدوار', 'شركة الشبكة العنكبوتية للنقل البري («ديزل») وسيط شحن بين العميل والجهة المشغّلة، ومش ناقل. الجهة المشغّلة هي اللي بتنفّذ النقل.'],
    ['المسؤولية والتأمين', 'الجهة المشغّلة مسؤولة عن البضاعة من الاستلام للتسليم حسب الاتفاق، وبحد أقصى القيمة المعلنة في البوليصة. التأمين اختيار العميل، ولو موجود بيتكتب رقم الوثيقة.'],
    ['التحميل والتفريغ والانتظار', 'الوقت المسموح وسعر الانتظار بيتاخدوا من عرض السعر بتاع النقلة. الأوقات بتتسجل من تطبيق السائق بالوقت والموقع. الزيادة فوق ١٠٪ من الوقت المسموح بترجع لمراجعة الأوبريشن قبل الفاتورة.'],
    ['التأخير', 'جزاء التأخير عن ميعاد التسليم ٠.٥٪ من النولون عن كل يوم، وبحد أقصى ١٠٪ من النولون.'],
    ['العجز والتلف', 'أي عجز أو تلف بيتثبت في البوليصة وقت الاستلام بالكمية والسبب والصور، وبتراجع قيمتها على حساب الجهة المشغّلة.'],
    ['السداد', 'ديزل بتصرف مستحق الجهة المشغّلة بعد استلام إثبات التسليم والتوقيع. العهدة والحجز وخصم المكتب بيتخصموا في كشف الحساب.'],
    ['مدة الاتفاق', 'سنة من تاريخ الموافقة، وتتجدد تلقائي، وأي طرف يقدر ينهيه بإخطار قبلها بـ ٣٠ يوم.'],
    ['التعديل والتحقق', 'أي تعديل بعد التوقيع بيطلع إصدار جديد من البوليصة، والإصدار القديم بيفضل في السجل. للتأكد إن البوليصة أصلية: امسح الـ QR أو افتح diziel.app/verify واكتب الرقم. لو اتعدلت بعد الطباعة، الصفحة هتقول إن النسخة قديمة.'],
  ],
};

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v) => (v == null || v === '') ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dtm = (s) => esc(s || '—');
const fmtDt = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : String(s || '—'); };

function row2(l1, v1, l2, v2) {
  return `<tr><th>${esc(l1)}</th><td>${v1}</td><th>${esc(l2)}</th><td>${v2}</td></tr>`;
}

function section(n, title, body) {
  return `<div class="sec"><div class="sec-h"><span class="sec-n">${n}</span>${esc(title)}</div>${body}</div>`;
}

// أسباب قفل الطباعة (print-gate): كل سبب + مين مسؤول عنه
function gateReasons(snap, opts) {
  const r = [];
  if (opts && opts.lawyer_draft !== false) r.push('مراجعة المحامي للبنود (المالك)');
  if (!opts || !opts.broker_reg_ready) r.push('تسجيل السجل التجاري والرقم الضريبي في الإعدادات (مدير النظام)');
  if (!opts || !opts.vat_base_ready) r.push('وعاء الضريبة على العمولة (قرار المالك بعد رأي المحاسب)');
  for (const m of (snap.missing || [])) r.push(m + ' (الأوبريشن)');
  return r;
}

// p76: القايمة الكاملة (3 شروط ثابتة + شروط البوليصة) بحالة كل بند — للعرض في شاشة العمليات.
function gateConditions(snap, opts) {
  const out = [];
  out.push({ key: 'lawyer_review', label: 'مراجعة المحامي للبنود (المالك)', ok: !(opts && opts.lawyer_draft !== false), owner: 'المالك' });
  out.push({ key: 'broker_reg', label: 'تسجيل السجل التجاري والرقم الضريبي في الإعدادات (مدير النظام)', ok: !!(opts && opts.broker_reg_ready), owner: 'مدير النظام' });
  out.push({ key: 'vat_base', label: 'وعاء الضريبة على العمولة (قرار المالك بعد رأي المحاسب)', ok: !!(opts && opts.vat_base_ready), owner: 'المالك' });
  for (const c of (snap && snap.conditions) || []) out.push(c);
  return out;
}


function printHtml(bol, copyKey, opts) {
  opts = opts || {};
  const C = COPIES[copyKey]; if (!C) throw new Error('copyKey؟');
  const s = typeof bol.snapshot === 'string' ? JSON.parse(bol.snapshot) : bol.snapshot;
  const P = s.parties || {}, R = s.route || {}, CG = s.cargo || {}, T = s.truck || {}, M = s.money || {}, DL = s.delivery || {};
  const sigs = bol.signatures || [];
  const sigOf = (role) => sigs.find(x => x.role === role) || null;
  const verifyUrl = 'https://diziel.app/verify/' + encodeURIComponent(bol.verify_code || '');
  const qrInline = qrSvg(verifyUrl, { scale: 4, border: 2 });
  const terms = TERMS[C.agr];
  const valid = bol.status === 'valid';
  const reasons = opts.gate ? gateReasons(s, opts) : [];

  // ترقيم الأقسام ديناميكي: المستلم بلا قسم أجرة فالترقيم يفضل متسلسل
  let sn = 0; const N = () => ++sn;
  const secs = [];
  const opCls = (P.operator && P.operator.supplier_class) || null;   // تصنيف المورد: عام / فرد / null

  secs.push(section(N(), 'الأطراف', `<table class="t">
    ${row2('الشاحن (العميل)', `<b>${esc(P.shipper && P.shipper.name)}</b><br>الرقم الضريبي: ${esc(P.shipper && P.shipper.tax || '—')}<br>المسؤول: ${esc(P.shipper && P.shipper.contact || '—')} · الهاتف: ${esc(P.shipper && P.shipper.phone || '—')}`,
      'المستلم', `<b>${esc(P.receiver && P.receiver.name)}</b><br>ميعاد التسليم: ${esc(P.receiver && P.receiver.due || '—')}<br>المسؤول: ${esc(P.receiver && P.receiver.contact || '—')} · الهاتف: ${esc(P.receiver && P.receiver.phone || '—')}`)}
    ${row2('الوسيط', `<b>${esc(P.broker && P.broker.name)}</b><br>سجل تجاري: ${esc(P.broker && P.broker.reg || '—')} · ترخيص: ${esc(P.broker && P.broker.license || '—')}<br>المسؤول: ${esc(P.broker && P.broker.contact || '—')} · الهاتف: ${esc(P.broker && P.broker.phone || '—')}`,
      'الجهة المشغّلة (المسؤولة عن النقل)', `<b>${esc(P.operator && P.operator.name)}</b>${opCls === 'فرد' ? '' : ((P.operator && P.operator.tax_no) ? `<br>الرقم الضريبي: ${esc(P.operator.tax_no)}` : '') + ((P.operator && P.operator.transport_license) ? `<br>رخصة النقل البري: ${esc(P.operator.transport_license)}` : '')}`)}
  </table>`));

  const tm = (t) => t || {};
  const LT = tm(R.load_times), UT = tm(R.unload_times);
  secs.push(section(N(), 'المسار والأوقات', `
    <div class="route">من: <b>${esc(R.from)}</b> &nbsp;←&nbsp; إلى: <b>${esc(R.to)}</b> &nbsp;·&nbsp; ${esc(R.distance_km != null ? R.distance_km + ' km' : '—')}</div>
    <div class="muted small">من تطبيق السائق بالوقت والموقع</div>
    <table class="t times"><tr><th></th><th>وصل</th><th>بدأ</th><th>خلص</th><th>النتيجة</th></tr>
    <tr><th>التحميل</th><td>${dtm(LT.arrived)}</td><td>${dtm(LT.started)}${LT.source === 'يدوي' ? ' <span class="tag">يدوي</span>' : ''}</td><td>${dtm(LT.finished)}</td><td>${esc(LT.result || '—')}</td></tr>
    <tr><th>التفريغ</th><td>${dtm(UT.arrived)}</td><td>${dtm(UT.started)}${UT.source === 'يدوي' ? ' <span class="tag">يدوي</span>' : ''}</td><td>${dtm(UT.finished)}</td><td>${esc(UT.result || '—')}</td></tr></table>`));

  secs.push(section(N(), 'الشحنة', `<table class="t">
    ${row2('النوع', esc(CG.type || '—'), 'العدد', esc(CG.count || '—'))}
    ${row2('الوزن', esc(CG.weight || '—'), 'القيمة المعلنة', CG.declared_value != null ? num(CG.declared_value) + ' ج.م' : '—')}
    ${row2('التأمين', esc(CG.insurance || 'مفيش'), 'اشتراطات', esc(CG.requirements || '—'))}
  </table>`));

  secs.push(section(N(), 'العربية والسائق', `<table class="t">
    ${row2('النوع', esc(T.type || '—'), 'اللوحة', `${esc(T.plate || '—')} · المقطورة: ${esc(T.trailer || '—')}`)}
    ${row2('السائق', esc((T.driver && T.driver.name) || '—'), 'الرخصة', `${esc((T.driver && T.driver.license_no) || '—')} · الهاتف: ${esc((T.driver && T.driver.phone) || '—')}`)}
  </table>`));

  secs.push(section(N(), 'تسليم البضاعة', `<table class="t">
    ${row2('الحالة', DL.received_full ? '✓ اتسلمت كاملة' : esc(DL.status || '—'), 'المستلم', `${esc(DL.count || '—')} · ${esc(DL.weight || '—')}`)}
    ${row2('العجز', esc(DL.shortage || 'مفيش'), 'صور التسليم', esc((DL.photos || []).join('، ') || '—'))}
    ${row2('ملاحظات', esc(DL.notes || '—'), '', '')}
  </table>`));

  if (copyKey === 'client') {
    secs.push(section(N(), 'الأجرة', `<table class="t money">
      <tr><th>النولون</th><td class="num">${num(M.nawlon)} ج.م</td></tr>
      <tr><th>إدارية <span dir="ltr">3%</span></th><td class="num">${num(M.admin3)} ج.م</td></tr>
      <tr><th>تصاريح</th><td class="num">${num(M.permits)} ج.م</td></tr>
      <tr><th>ضريبة <span dir="ltr">14%</span></th><td class="num">${num(M.vat)} ج.م</td></tr>
      <tr class="total"><th>المطلوب من العميل</th><td class="num"><b>${num(M.client_total)} ج.م</b></td></tr>
    </table>`));
  } else if (copyKey === 'carrier') {
    secs.push(section(N(), 'الأجرة', `<table class="t money">
      <tr><th>سعر العربية (٩٣٪ من النولون)</th><td class="num">${num(M.C)} ج.م</td></tr>
      <tr><th>تصاريح</th><td class="num">${num(M.permits)} ج.م</td></tr>
      <tr class="total"><th>مستحق الجهة المشغّلة</th><td class="num"><b>${num(M.supplier_total)} ج.م</b></td></tr>
    </table>`));
  }

  const sigBox = (role, title) => {
    const g = sigOf(role);
    return `<div class="sig"><div class="sig-t">${esc(title)}</div>${g ? `<div class="sig-ok">✓ ${role === 'driver' ? 'اتأكدت' : 'اتوقعت'}</div><div class="sig-n">${esc(g.name)}</div><div class="sig-d"><span dir="ltr">${esc(fmtDt(g.at))}</span> · ${esc(g.method)}</div>` : '<div class="sig-pend">لم يتم بعد</div>'}</div>`;
  };
  secs.push(section(N(), 'التوقيعات الإلكترونية', `
    <div class="sigs">${sigBox('shipper', 'الشاحن')}${sigBox('driver', 'السائق')}${sigBox('receiver', 'المستلم')}</div>
    <div class="muted small">تسجيل موافقة، مش صورة خط إيد</div>`));

  const footer = (page) => `<div class="foot"><span>شركة الشبكة العنكبوتية للنقل البري · ديزل</span><span>للتحقق: <b dir="ltr">${esc(bol.verify_code)}</b> diziel.app/verify</span><span>نسخة ${C.n} من 3 · صفحة ${page} من 2</span></div>`;

  const gateHtml = opts.gate && reasons.length ? `<div class="gate screen-only"><b>الطباعة مقفولة دلوقتي.</b> البوليصة ما تتطبعش لعميل قبل: ${reasons.map(esc).join('، ')}. البنود معروضة هنا للمراجعة بس</div>` : '';
  // قفل الطباعة الحقيقي: لو فيه بنود مفتوحة، النسخة المطبوعة (Ctrl+P / PDF) بتطلع صفحة أسباب القفل بس — جسم البوليصة نفسه ما يتطبعش
  const gatePrint = opts.gate && reasons.length ? `<div class="gate-print"><div class="gp-t">الطباعة مقفولة</div><p>البوليصة <b dir="ltr">${esc(bol.bol_no)}</b> ما تتطبعش لعميل قبل قفل البنود دي:</p><ul>${reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="gp-m">أي نسخة مطبوعة من البوليصة قبل قفل البنود دي مش صالحة للاستخدام. للتحقق: <b dir="ltr">${esc(bol.verify_code)}</b> · diziel.app/verify</p></div>` : '';
  const gatePrintCss = gatePrint ? '    .page{display:none !important}\n    .gate-print{display:block !important;max-width:170mm;margin:20mm auto;padding:8mm;border:2px solid #B00020;border-radius:3mm;background:#fff}\n    .gate-print .gp-t{font-size:18px;font-weight:700;color:#B00020;margin-bottom:4mm}\n    .gate-print ul{margin:3mm 6mm 3mm 0}\n    .gate-print li{margin-bottom:1.5mm}\n    .gate-print .gp-m{color:#5a6478;font-size:10px;margin-top:4mm}' : '';

  const page1 = `<div class="page" style="border-color:${C.color}">
    <div class="strip" style="background:${C.color};color:${C.onColor}"><span>${esc(C.label)}</span>${C.note ? `<span class="strip-note">${esc(C.note)}</span>` : ''}</div>
    <div class="head">
      <div class="brand"><div class="brand-t">شركة الشبكة العنكبوتية للنقل البري · معاً نحو نقل أذكى</div><div class="brand-b">بوليصة شحن إلكترونية</div><span class="chip" style="border-color:${C.color};color:${C.color === '#1f2a44' ? '#1f2a44' : '#8a5a00'}">${esc(C.chip)}</span></div>
      <div class="qrbox">${qrInline}<div class="qrc" dir="ltr">${esc(bol.verify_code)}</div><div class="qrs">${valid ? '✓ صالحة، آخر إصدار' : '✕ ملغاة'}</div></div>
    </div>
    <table class="t ids"><tr><th>رقم البوليصة</th><td><b dir="ltr">${esc(bol.bol_no)}</b></td><th>كود النقلة</th><td><span dir="ltr">${esc(bol.op_code)}</span></td><th>أمر الشغل</th><td><span dir="ltr">${esc(bol.wo_code)}</span></td><th>الإصدار</th><td><span dir="ltr">v${esc(bol.version)} · ${esc(fmtDt(bol.issued_at))}</span></td><th>رقم الختم</th><td><span dir="ltr">${esc(bol.seal_no)}</span></td></tr></table>
    ${secs.join('')}
    ${footer(1)}
  </div>`;

  const page2 = `<div class="page" style="border-color:${C.color}">
    <div class="strip" style="background:${C.color};color:${C.onColor}"><span>${esc(C.label)}</span>${C.note ? `<span class="strip-note">${esc(C.note)}</span>` : ''}</div>
    <div class="p2head"><span dir="ltr">${esc(bol.bol_no)}</span> · بوليصة ${esc(C.chip)} — اتفاق <b dir="ltr">${esc(C.agr)}</b></div>
    <div class="sec"><div class="sec-h">الشروط وبنود الاتفاق</div>
      <div class="agree">الاتفاق: <b dir="ltr">${esc(C.agr)}</b> (${copyKey === 'carrier' ? 'الجهة المشغّلة' : 'العميل'}) · وافق عليه: ${esc(opts.agr_by || '—')} · الوقت: ${dtm(opts.agr_at)} · الطريقة: ${esc(opts.agr_method || 'كود على الإيميل')}</div>
      <div class="terms">${terms.map((t, i) => `<div class="term"><b>${i + 1}. ${esc(t[0])}</b><p>${esc(t[1])}</p></div>`).join('')}</div>
    </div>
    <div class="sec"><div class="sec-h">بيانات الوسيط</div><table class="t">${row2('الاسم', 'شركة الشبكة العنكبوتية للنقل البري', 'العلامة التجارية', 'ديزل Diziel')}</table></div>
    <div class="lawyer">نص مبدئي مبني على قرارات المالك (3 ديسمبر)، لازم المحامي يراجعه قبل الاستخدام، والبوليصة ما تتطبعش لعميل قبل مراجعته</div>
    ${footer(2)}
  </div>`;

  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(bol.bol_no)} — ${esc(C.chip)}</title><style>
  @font-face{font-family:Cairo;src:url('${opts.fontPath || '/fonts'}/Cairo-400-arabic.woff2') format('woff2');font-weight:400}
  @font-face{font-family:Cairo;src:url('${opts.fontPath || '/fonts'}/Cairo-700-arabic.woff2') format('woff2');font-weight:700}
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:Cairo,sans-serif;color:#1f2a44;font-size:12px;background:#e8eaf0}
  .page{width:210mm;min-height:290mm;background:#fff;border:2.5px solid;border-radius:3mm;margin:6mm auto;padding:0 0 14mm;position:relative;overflow:hidden}
  .strip{padding:3mm 6mm;font-weight:700;font-size:14px;display:flex;justify-content:space-between;align-items:center}
  .strip-note{font-size:10px;font-weight:400}
  .head{display:flex;gap:6mm;padding:4mm 6mm;align-items:flex-start}
  .qrbox{border:1px solid #d7dae2;border-radius:2mm;padding:2mm;text-align:center;background:#fff}
  .qrc{font-weight:700;font-size:11px;margin-top:1mm}.qrs{font-size:10px;color:#1a7f37}
  .brand{flex:1;text-align:center;padding-top:2mm}
  .brand-t{font-size:10px;color:#5a6478}.brand-b{font-size:22px;font-weight:700;margin:1mm 0}
  .chip{display:inline-block;border:1.5px solid;border-radius:5mm;padding:1mm 5mm;font-weight:700;font-size:12px}
  table.t{width:calc(100% - 12mm);margin:2mm 6mm;border-collapse:collapse}
  table.t th{background:#f4f6fa;text-align:right;padding:1.5mm 2mm;border:1px solid #e3e6ee;font-size:11px;width:14%;vertical-align:top}
  table.t td{padding:1.5mm 2mm;border:1px solid #e3e6ee;width:36%;vertical-align:top}
  table.ids th,table.ids td{width:auto;font-size:11px;text-align:center}
  table.t th:empty,table.t td:empty{border:none;background:none}
  .sec{margin:2.5mm 6mm}
  .sec-h{font-weight:700;font-size:13px;border-right:3px solid ${C.color};padding-right:2mm;margin-bottom:1.5mm}
  .sec-n{display:inline-block;background:${C.color};color:${C.onColor};border-radius:50%;width:6mm;height:6mm;line-height:6mm;text-align:center;font-size:11px;margin-left:1.5mm}
  .sec table.t{width:100%;margin:0}
  .route{padding:1mm 0;font-size:12px}
  .muted{color:#5a6478}.small{font-size:10px}
  .tag{background:#fff3cd;border-radius:1mm;padding:0 1.5mm;font-size:10px}
  .money th{width:40%}.money td{width:60%}
  .money .num{text-align:left;font-weight:600}
  .money .total th,.money .total td{background:#fdf3f3;font-size:13px}
  .sigs{display:flex;gap:3mm}
  .sig{flex:1;border:1px solid #e3e6ee;border-radius:2mm;padding:2mm;text-align:center}
  .sig-t{font-weight:700;border-bottom:1px solid #eee;padding-bottom:1mm;margin-bottom:1mm}
  .sig-ok{color:#1a7f37;font-weight:700}.sig-n{font-size:11px}.sig-d{font-size:10px;color:#5a6478}
  .sig-pend{color:#B00020}
  .foot{position:absolute;bottom:3mm;left:6mm;right:6mm;display:flex;justify-content:space-between;font-size:9.5px;color:#5a6478;border-top:1px solid #e3e6ee;padding-top:1.5mm}
  .p2head{padding:2mm 6mm;font-size:11px;color:#5a6478}
  .agree{font-size:11px;background:#f4f6fa;border-radius:2mm;padding:2mm;margin-bottom:2mm}
  .terms{column-count:2;column-gap:5mm}
  .term{break-inside:avoid;margin-bottom:2.5mm;font-size:10.5px}
  .term b{display:block;margin-bottom:.5mm}
  .term p{color:#333d52;line-height:1.7}
  .lawyer{margin:3mm 6mm;background:#FFF3E0;border:1px solid #FFB74D;border-radius:2mm;padding:2.5mm;font-size:11px;font-weight:600}
  .gate{max-width:210mm;margin:4mm auto 0;background:#FFF3E0;border:2px solid #F57C00;border-radius:2mm;padding:3mm 4mm;font-size:12px}
  .gate-print{display:none}
  @media print{
    body{background:#fff}
    .page{margin:0;border-radius:0;page-break-after:always}
    .screen-only{display:none !important}
${gatePrintCss}
  }
  @page{size:A4;margin:0}
  </style></head><body>${gateHtml}${gatePrint}${page1}${page2}</body></html>`;
}

// مسارات /api/bol/* — بتتنده من بلوك التفويض في server.js (post-auth، u = الموظف)
async function route({ res, p, method, u, send, bad, nf, req, readBody, forbid, HttpErr }) {
  if (p[0] !== 'bol') return false;
  if (method === 'GET' && p[1] === 'list') {   // قايمة البوالص (لشاشة العمليات) — بترجّع الصفوف الأساسية بس
    send(res, 200, db.prepare('SELECT bol_no,op_code,version,status,is_test,issued_by,issued_at FROM bols ORDER BY id DESC').all());
    return true;
  }
  if (method === 'POST' && p[1] === 'issue') {   // الإصدار من الشاشة — مدير النظام أو المدير التنفيذي بس، وبوابة الطباعة مفعّلة على النقلات الحقيقية
    if (!u || !['admin', 'executive'].includes(u.role)) throw forbid('الإصدار لمدير النظام أو المدير التنفيذي بس');
    const b = await readBody(req);
    const opCode = String((b && b.op_code) || '').trim();
    if (!opCode) throw new HttpErr(400, 'op_code مطلوب');
    const trip = db.prepare('SELECT * FROM operations WHERE code=?').get(opCode);
    if (!trip) throw nf('النقلة غير موجودة');
    const prev = listByOp(opCode);
    if (prev.length) return send(res, 409, { error: 'BOL_EXISTS', bol_no: prev[0].bol_no }), true;
    const st = {};
    try { for (const r of db.prepare("SELECT k,v FROM settings WHERE k IN ('company_tax_id','company_cr','bol_vat_base_ready')").all()) { try { st[r.k] = JSON.parse(r.v); } catch { st[r.k] = r.v; } } } catch {}
    const snap = buildSnapshot(trip, {});
    const reasons = gateReasons(snap, { lawyer_draft: true, broker_reg_ready: !!(st.company_tax_id && st.company_cr), vat_base_ready: st.bol_vat_base_ready === true });
    const isTest = !!trip.is_test;
    // p79 (قرار محمد 2026-12-04): القفل يمنع ويعرض الشروط الناقصة، والسوبر أدمن بس يقدر يتجاوز بسبب مكتوب
    const why = String((b && b.bol_override) || '').trim();
    const superOk = BOL_SUPER.includes(u.role);
    if (reasons.length && !(superOk && why.length >= 5)) return send(res, 400, { error: 'PRINT_GATE', reasons, can_override: superOk, hint: superOk ? 'السوبر أدمن يقدر يتجاوز بكتابة سبب (5 أحرف على الأقل) في bol_override' : 'تجاوز الشروط للسوبر أدمن بس' }), true;
    let row;
    try { row = issue({ opCode, woCode: trip.wo_code, snapshot: snap, isTest }, u.username); }
    catch (e) { if (e.message === 'BOL_EXISTS') return send(res, 409, { error: 'BOL_EXISTS', bol_no: e.bol && e.bol.bol_no }), true; throw e; }
    try { require('./public-api').emit('bol.issued', { client: trip.client, supplier: trip.supplier }, { bol_no: row.bol_no, seal_no: row.seal_no, op_code: opCode, version: row.version, issued_at: row.issued_at }); } catch {}   // API v1: إشعار بوليصة جديدة للـwebhooks
    try { db.prepare('INSERT INTO audit(at,"user",action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)').run(now(), u.username, reasons.length ? 'bol_issue_override' : 'bol_issue', 'bols', row.bol_no, JSON.stringify({ op_code: opCode, is_test: isTest, waived: reasons.length ? reasons : null, override_by: reasons.length ? u.username : null, override_reason: reasons.length ? why.slice(0, 300) : null, override_at: reasons.length ? now() : null }), 'ui'); } catch {}
    return send(res, 200, { bol_no: row.bol_no, version: row.version, is_test: isTest, waived: reasons }), true;
  }
  if (method === 'GET' && p[1] && p[2] === 'print') {
    const copy = p[3] || 'client';
    const row = getByNo(decodeURIComponent(p[1]));
    if (!row) throw nf('بوليصة غير موجودة');
    const st = {};
    try { for (const r of db.prepare("SELECT k,v FROM settings WHERE k IN ('company_tax_id','company_cr','bol_vat_base_ready')").all()) { try { st[r.k] = JSON.parse(r.v); } catch { st[r.k] = r.v; } } } catch {}
    const sigs = (row.signatures || []).filter(x => x.version === row.version).map(x => ({ role: x.role, name: x.signer_name, at: x.signed_at, method: x.method === 'driver_app' ? 'من التطبيق' : 'كود على الإيميل' }));
    const html = printHtml(Object.assign({}, row, { signatures: sigs }), copy, { gate: true, lawyer_draft: !!row.lawyer_draft, broker_reg_ready: !!(st.company_tax_id && st.company_cr), vat_base_ready: st.bol_vat_base_ready === true, fontPath: '/fonts' });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
    return true;
  }
  if (method === 'GET' && p[1] && p[2] === 'gate') {
    const row = getByNo(decodeURIComponent(p[1]));
    if (!row) throw nf('بوليصة غير موجودة');
    const st = {};
    try { for (const r of db.prepare("SELECT k,v FROM settings WHERE k IN ('company_tax_id','company_cr','bol_vat_base_ready')").all()) { try { st[r.k] = JSON.parse(r.v); } catch { st[r.k] = r.v; } } } catch {}
    const gopts = { lawyer_draft: !!row.lawyer_draft, broker_reg_ready: !!(st.company_tax_id && st.company_cr), vat_base_ready: st.bol_vat_base_ready === true };
    let decs = []; try { decs = db.prepare('SELECT decision,reason,username,at,version FROM bol_decisions WHERE bol_no=? ORDER BY id DESC').all(row.bol_no); } catch (e) { decs = []; }
    send(res, 200, { bol_no: row.bol_no, version: row.version, status: row.status, reasons: gateReasons(row.snapshot, gopts), conditions: gateConditions(row.snapshot, gopts), decisions: decs });
    return true;
  }
  if (method === 'GET' && p[1]) {
    const row = getByNo(decodeURIComponent(p[1]));
    if (!row) throw nf('بوليصة غير موجودة');
    try { row.decisions = db.prepare('SELECT decision,reason,username,at,version FROM bol_decisions WHERE bol_no=? ORDER BY id DESC').all(row.bol_no); } catch (e) { row.decisions = []; }   // 2026-12-06: قرار العميل (موافقة/اعتراض) يظهر للشركة
    send(res, 200, row);
    return true;
  }
  return false;
}

module.exports = { issue, get, getByNo, listByOp, bumpVersion, sign, verify, verifyPublic, buildSnapshot, printHtml, gateReasons, route, BOL_COPIES: COPIES, BOL_TERMS: TERMS };
