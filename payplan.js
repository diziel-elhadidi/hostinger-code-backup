'use strict';
// ============================================================================
// خطة سداد النقلة — قرار محمد ١٧ ديسمبر ٢٠٢٦ (رسالة 155914846 + 155917316)
//   النسب **من إعدادات paysched** (مصدر واحد للنظام كله — قرار محمد 2026-12-21 عبر Main).
//   الافتراضي المعتمد: عربون حجز قبل تحرك العربية (النقلة ماتتحركش من غيره) · عند وصول العربية · قبل التفريغ،
//   بعد استلام الكمية ومطابقتها (العجز بيتخصم ويتسوى قبل التفريغ).
// كل دفعة بحالة (مستحقة · مدفوعة · متأخرة) وتاريخ استحقاق.
// الإلغاء: قبل ٢٤ ساعة من التحميل → العربون يترد كامل · أقل من ٢٤ ساعة → رصيد
// للنقلة الجاية (مش كاش) · إلغاء ديزل → رد كاش في كل الحالات.
// ============================================================================
const D = require('./db');

// 2026-12-21 (تدقيق + أمر main): الوضع من الإعداد payplan_gate_mode — off (افتراضي) / warn / block.
// off: البوابة مش شغالة (زي النهاردة). warn: بيسجّل كل نقلة كانت هتترفض (رقم النقلة + العربون + العميل)
// من غير ما يمنع. block: يمنع تحريك العربية قبل تسجيل العربون.
const MODES = ['off', 'warn', 'block'];
const DEF_MODE = 'block';   // 2026-12-21 (قرار محمد): بوابة العربون block من الأول
const KEY = 'payplan_gate_mode';
function mode() {
  const N = require('./warngate').norm;   // 2026-12-22: boolean مش نص
  let v = '';
  try { v = N((D.getSettings() || {})[KEY]); } catch (e) { v = ''; }
  if (!v) v = N(process.env.PAYPLAN_GATE_MODE);
  if (MODES.includes(v)) { require('./setaudit').noteSet(KEY); return v; }
  require('./setaudit').noteFallback(KEY, DEF_MODE);
  return DEF_MODE;
}
const PS = require('./paysched');
// 2026-12-21 (قرار محمد عبر Main): مفيش نسب مدفونة هنا — كلها من paysched (نفس مصدر بوابة الدفع وجدول السداد).
const NAMES = { deposit: 'عربون حجز', on_arrival: 'عند وصول العربية', before_unload: 'قبل التفريغ' };
function pcts() { const q = PS.pcts(); return { deposit: Number(q[0]) || 0, on_arrival: Number(q[1]) || 0, before_unload: Number(q[2]) || 0 }; }
const labelOf = (k, p) => NAMES[k] + ' (' + p + '٪)';
const ST = { due: 'مستحقة', paid: 'مدفوعة', late: 'متأخرة', refunded: 'مردود', credit: 'رصيد' };
const ACTIVE_OPS = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];

let _ready = false;
function ensure() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS dz_trip_payplan (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    op_code TEXT NOT NULL, seq INTEGER NOT NULL, key TEXT NOT NULL, label TEXT NOT NULL,
    pct REAL NOT NULL, amount REAL NOT NULL DEFAULT 0, due_at TEXT, status TEXT NOT NULL DEFAULT 'مستحقة',
    paid_at TEXT, paid_amount REAL, method TEXT, note TEXT, created_at TEXT, updated_at TEXT)`);
  D.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS dz_trip_payplan_uq ON dz_trip_payplan(op_code, seq)");
  // 2026-12-25: warnCount() بيقرا dz_payplan_warn بعد ensure مباشرة — والجدول كان بيتعمل في warnLog بس،
  // فالقراءة كانت بترمي no such table على أي قاعدة لسه ماشية على مسار warn. بيتعمل هنا مع باقي الجداول.
  D.db.exec(`CREATE TABLE IF NOT EXISTS dz_payplan_warn (
    id INTEGER PRIMARY KEY AUTOINCREMENT, op_code TEXT NOT NULL, party TEXT, deposit_amount REAL,
    paid_amount REAL, trip_status TEXT, at TEXT)`);
  D.db.exec(`CREATE TABLE IF NOT EXISTS dz_party_credit (
    id INTEGER PRIMARY KEY AUTOINCREMENT, party TEXT NOT NULL, op_code TEXT, amount REAL NOT NULL,
    reason TEXT, used_op TEXT, created_at TEXT)`);
  // شرط السداد القياسي ١٠/٥٠/٤٠ — صف واحد نشط لو مفيش
  try {
    const n = D.db.prepare("SELECT COUNT(*) n FROM contract_pay_terms WHERE COALESCE(active,0)=1").get().n;
    // PAYSCHED-ONE-BASE (ترحيل contract_pay_terms): العمود party_code في سكيما الإنتاج NOT NULL (schema.sql:492)،
    //   فإدخال الصف القياسي بـNULL كان بيفشل في صمت (NOT NULL constraint failed) والشرط القياسي مايتسجلش خالص.
    //   الحل: الصف القياسي بيتكتب بـ'' (عام لكل الأطراف) — والقراءة بتعتبر NULL و'' نفس الحاجة.
    if (!n) { const P0 = pcts(); D.db.prepare("INSERT INTO contract_pay_terms(party_code,code,name,deposit_pct,after_load_pct,before_unload_pct,active,notes,created_at,updated_at) VALUES(?,?,'القياسي',?,?,?,1,?,?,?)")
      .run('', 'STD-' + P0.deposit + '-' + P0.on_arrival + '-' + P0.before_unload, P0.deposit, P0.on_arrival, P0.before_unload, 'النسب من إعدادات paysched (قرار محمد 2026-12-21)', D.now(), D.now()); }
  } catch (e) { process.stderr.write('payplan init: ' + (e && e.message) + '\n'); }   // 2026-12-21: فشل التهيئة كان بيختفي في صمت
  _ready = true;
}
const now = () => D.now();
const N = (v) => { const n = Number(String(v == null ? '' : v).replace(/[,٬\s]/g, '')); return isFinite(n) ? n : 0; };
const r2 = (v) => Math.round((N(v) + Number.EPSILON) * 100) / 100;

function tripTotal(op) {
  if (!op) return 0;
  for (const k of ['agreed_price', 'calc', 'client_price', 'price', 'total', 'amount']) if (N(op[k])) return r2(N(op[k]));
  return 0;
}
// OFFER-PAY-SCHEDULE-TOTAL-WRONG: سعر العميل على النقلة من مصدر واحد (compute → paygate.clientTotalDue)،
//   ولو النقلة مش في الحساب: الريت × الكمية + الإداري. صفر = مفيش خطة.
function tripClientTotal(op, code) {
  try {
    const K = require('./compute');
    const R = K.computeAll();
    const row = (R.operations || []).find((x) => String(x.code) === String(code));
    if (row) { const t = require('./paygate').clientTotalDue(row); if (t > 0) return r2(t); }
  } catch (e) { }
  const cp = N(op && op.c_rate) * (N(op && op.qty_plan) || 1);
  if (cp > 0) { let pct = 0; try { pct = Number(require('./adminfee').rateFor(code)) || 0; } catch (e) { pct = 0; } return r2(cp * (1 + pct)); }
  return 0;
}
function planFor(opCode) {
  ensure();
  const code = String(opCode || '');
  // PAYPLAN-FAIL-CLOSED (قرار main ٢٢ ديسمبر ٢٠٢٦): فشل قراءة الخطة مايبقاش 500 خام.
  // البوابة كانت بتقفل فعلا (بتترمي) — بس بخطأ خام بيطلع 500 وشاشة بيضا. بقى 409 برسالة.
  let rows;
  try { rows = D.db.prepare('SELECT * FROM dz_trip_payplan WHERE op_code=? ORDER BY seq').all(code); }
  catch (e) { require('./gatefail').throwGate('payplan.planFor', e, { op: code }, 409); }
  if (rows.length) return rows;
  let op;
  try { op = D.db.prepare('SELECT * FROM operations WHERE code=?').get(code); }
  catch (e) { require('./gatefail').throwGate('payplan.planFor.op', e, { op: code }, 409); }
  if (!op) return [];
  // PAYSCHED-ONE-BASE (قرار محمد ٢٥ ديسمبر): أساس واحد للنظام كله — نفس أساس paysched.schedule
  //   (pricelayer: السعر + الخدمة + الإداري)، مش agreed_price الخام. قبل كده الجدول كان بيحسب من
  //   tripTotal(op) والبوابة/الجدول بيعرضوا أساس تاني، فالعميل يشوف جدول سداد أصغر من اللي عليه.
  //   الدفعات نفسها بتتاخد من paysched (آخر دفعة بتمتص فرق التقريب) فالمجموع = الإجمالي بالقرش.
  let S = null;
  try { const ofr = op.offer ? D.db.prepare('SELECT * FROM offers WHERE code=?').get(String(op.offer)) : null; S = ofr ? PS.schedule(ofr) : null; } catch (e) { S = null; }
  // OFFER-PAY-SCHEDULE-TOTAL-WRONG (٣٠/١٢/٢٠٢٦): الأساس = سعر العميل على النقلة (cinv، فيه الإداري)،
  //   مش قيمة البضاعة × الوزن (cargo_value × tons) اللي كانت بتطلع ٥٥٣٬٦٢٥ لعرض سعره ٢١٬٥٠٠.
  //   لو مفيش سعر على النقلة نرجع لسعر العرض، ولو مفيش الاتنين = مفيش خطة (مش تخمين).
  const total = tripClientTotal(op, code) || (S && S.total > 0 ? r2(S.total) : 0) || tripTotal(op);   // OFFER-PAY-SCHEDULE-TOTAL-WRONG: آخر ملاذ = سعر النقلة الخام (توافق خلفي)
  if (!(total > 0)) return [];
  const partOf = (k) => (S && S.parts ? (S.parts.find((x) => x.key === (k === 'on_arrival' ? 'after_load' : k)) || null) : null);
  const ins = D.db.prepare('INSERT INTO dz_trip_payplan(op_code,seq,key,label,pct,amount,due_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)');
  const start = String(op.start_date || op.load_date || '').slice(0, 10);
  const dueAt = (k) => (start ? start + 'T00:00:00' : null);
  const seqs = [['deposit', 1], ['on_arrival', 2], ['before_unload', 3]];
  const P = pcts();
  D.tx(() => { for (const [k, s] of seqs) { const pt = partOf(k); const amt = pt && pt.amount != null ? r2(pt.amount) : r2(total * P[k] / 100); ins.run(code, s, k, labelOf(k, P[k]), P[k], amt, dueAt(k), ST.due, now(), now()); } });
  return D.db.prepare('SELECT * FROM dz_trip_payplan WHERE op_code=? ORDER BY seq').all(code);
}
// PAYPLAN-BUILD-IGNORES-OFFER-FIX (٣٠/١٢/٢٠٢٦): planFor بيرجّع الصفوف المخزّنة لو موجودة، فخطة اتولّدت
//   غلط (٥٥٣٬٦٢٥) كانت بتفضل غلط للأبد حتى بعد إصلاح المولّد. build بقى بيعيد البناء لو مفيش دفعات مسجلة.
function rebuild(opCode) {
  ensure();
  const code = String(opCode || '');
  let rows = [];
  try { rows = D.db.prepare('SELECT * FROM dz_trip_payplan WHERE op_code=? ORDER BY seq').all(code); } catch (e) { rows = []; }
  let op = null;
  try { op = D.db.prepare('SELECT * FROM operations WHERE code=?').get(code); } catch (e) { op = null; }
  if (!op) return { rebuilt: false, why: 'النقلة مش موجودة', plan: rows };
  const total = tripClientTotal(op, code) || tripTotal(op);
  if (!(total > 0)) return { rebuilt: false, why: 'مفيش سعر على النقلة — مش هخمّن', plan: rows };
  // PAYPLAN-REBUILD-BLOCKED-BY-PAID-ROWS (٣٠/١٢/٢٠٢٦): الدفعات المسجلة **بتفضل زي ما هي**،
  //   والمتبقي بيتوزع على البنود اللي لسه مستحقة بنسبها — بدل ما نرفض الإصلاح للأبد.
  const touched = rows.filter((r) => String(r.status || '') !== ST.due);
  const paidSum = r2(touched.reduce((a, r) => a + (Number(r.paid_amount != null ? r.paid_amount : r.amount) || 0), 0));
  const remaining = r2(total - paidSum);
  if (remaining < -0.009) return { rebuilt: false, why: 'المسجل أكبر من إجمالي النقلة — مراجعة مالية', plan: rows, paid: paidSum, total: total };
  const P = pcts();
  const keys = [['deposit', 1], ['on_arrival', 2], ['before_unload', 3]].filter(([k]) => !touched.some((r) => String(r.key) === k));
  const pctSum = keys.reduce((a, [k]) => a + (Number(P[k]) || 0), 0) || 100;
  const ins = D.db.prepare('INSERT INTO dz_trip_payplan(op_code,seq,key,label,pct,amount,due_at,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)');
  const start = String(op.start_date || op.load_date || '').slice(0, 10);
  const dueAt = (k) => (start ? start + 'T00:00:00' : null);
  let acc = 0;
  D.tx(() => {
    D.db.prepare('DELETE FROM dz_trip_payplan WHERE op_code=? AND status=?').run(code, ST.due);
    keys.forEach(([k, seq], i) => {
      const amt = i === keys.length - 1 ? r2(remaining - acc) : r2(remaining * (Number(P[k]) || 0) / pctSum);
      acc = r2(acc + amt);
      ins.run(code, seq, k, labelOf(k, P[k]), P[k], amt, dueAt(k), ST.due, now(), now());
    });
  });
  return { rebuilt: true, kept_paid: touched.length, paid: paidSum, total: total, remaining: remaining, plan: D.db.prepare('SELECT * FROM dz_trip_payplan WHERE op_code=? ORDER BY seq').all(code) };
}
function mark(id, status, opts) {
  ensure(); opts = opts || {};
  const r = D.db.prepare('SELECT * FROM dz_trip_payplan WHERE id=?').get(Number(id) || 0);
  if (!r) throw Object.assign(new Error('الدفعة غير موجودة'), { status: 404 });
  D.db.prepare('UPDATE dz_trip_payplan SET status=?, paid_at=?, paid_amount=?, method=?, note=?, updated_at=? WHERE id=?')
    .run(status, opts.paid_at || (status === ST.paid ? now() : r.paid_at), opts.paid_amount != null ? N(opts.paid_amount) : r.paid_amount, opts.method || r.method, opts.note || r.note, now(), r.id);
  try { require('./actionlog').log({ action: 'payplan_' + status, entity: 'dz_trip_payplan', entity_id: String(r.id), detail: r.op_code + ' ' + r.label, before: { status: r.status }, after: { status } }); } catch (e) { process.stderr.write('payplan log: ' + (e && e.message) + '\n'); }   // 2026-12-21: سجل التدقيق كان بيفشل في صمت
  return D.db.prepare('SELECT * FROM dz_trip_payplan WHERE id=?').get(r.id);
}
function depositPaid(opCode) {
  ensure();
  const rows = planFor(opCode);
  const d = rows.find((x) => x.key === 'deposit');
  if (d && d.status === ST.paid) return true;
  // OFFICE-GATE-READS-PLAN-ONLY (بند 3164): نفس قاعدة canStart — الدفترين متساويين في القرار،
  // وإلا الشاشة تقول «مش مدفوع» والبوابة تعدّي.
  const amt = N(d && d.amount);
  return amt > 0 && bolPaid(opCode) + 0.009 >= amt;
}
// OFFICE-GATE-READS-PLAN-ONLY (٣١ ديسمبر ٢٠٢٦ · بند 3164): خطة الدفع والدفعات في دفترين.
//   الدفعات بتتسجل من POST /api/payments في bol_payments، وصفوف الخطة (dz_trip_payplan) ما بتتحركش،
//   فبوابة المكتب كانت تمنع نقلة عربونها متحصل فعلًا. بنقرا دفتر الدفعات كمان — **مقارنة بس**:
//   صفر كتابة، صفر تغيير في الخطة، وصفر خصم. نفس منطق paygate.paidFor (PAYMENTS-TO-LEDGER ٣٠/١٢/٢٠٢٦).
function bolPaid(opCode) {
  try {
    const rows = D.db.prepare('SELECT amount, cur, status FROM bol_payments WHERE operation=?').all(String(opCode || ''));
    let sum = 0;
    for (const r of rows) if (String(r.status || '').trim() === 'مدفوعة') sum += N(r.amount);
    return r2(sum);
  } catch (e) { return 0; }   // غياب الجدول = صفر (نفس سلوك paygate عند غياب الدفعات)
}

// 2026-12-21 (قرار محمد): ترحيل لمرة واحدة — النقلات الشغالة وقت الترحيل تتعلّم grandfathered وتعدي،
// وأي نقلة جديدة بعد الترحيل لازم عربونها يبقى مسجل. الترحيل بمعرّف دفعة ووقت وسجل تدقيق، ومابيتكررش.
function grandfatherTable() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS dz_payplan_grandfather (
    op_code TEXT PRIMARY KEY, batch TEXT NOT NULL, at TEXT NOT NULL, by TEXT)`);
}
function isGrandfathered(opCode) {
  try { grandfatherTable(); return !!D.db.prepare('SELECT 1 FROM dz_payplan_grandfather WHERE op_code=?').get(String(opCode || '')); } catch (e) { return false; }
}
function migrate(opts) {
  ensure(); grandfatherTable(); opts = opts || {};
  const key = 'payplan_backfill_done';
  let done = ''; try { done = String((D.getSettings() || {})[key] || ''); } catch (e) { done = ''; }
  // DEPOSIT-GATE-NEVER-BLOCKS (٢٥ ديسمبر ٢٠٢٦، أمر main): الترحيل اللي بيعفي نقلات من العربون **مايتعادش أبدًا**.
  //   إعادة تشغيله (حتى بـforce) كانت بتعلّم كل نقلة شغالة وقتها «معفية» — يعني بوابة العربون تتسدّ من
  //   غير ما حد ياخد باله. الإعفاء حصري للحظة أول ترحيل، وأي إعادة = قرار صريح مسجّل مش مفتاح في الكود.
  if (done) {
    try { D.audit(String(opts.by || 'system'), 'payplan_backfill_refused', 'operations', done, { forced: !!opts.force, batch: done, reason: 'already_backfilled' }); } catch (e) { }
    return { skipped: true, batch: done, refused: true };
  }
  const batch = String(opts.batch || ('bf-' + new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)));
  const at = now(), by = String(opts.by || 'system:payplan-backfill');
  const rows = D.db.prepare("SELECT code FROM operations WHERE status IN ('جاري التنفيذ','تم التحميل','في الطريق')" + D.noTest('operations')).all();
  const ins = D.db.prepare('INSERT OR IGNORE INTO dz_payplan_grandfather(op_code,batch,at,by) VALUES(?,?,?,?)');
  let n = 0;
  D.tx(() => { for (const r of rows) n += ins.run(String(r.code), batch, at, by).changes; });
  try { D.setSetting(key, batch); } catch (e) { }
  try { D.audit(by, 'payplan_backfill', 'operations', batch, { grandfathered: n, batch: batch, at: at, rule: 'active trips at migration time pass without deposit' }); } catch (e) { }
  return { skipped: false, batch: batch, grandfathered: n, at: at };
}

// سجل الرفض المحتمل (وضع warn) — رقم النقلة + العربون + العميل، عشان نقيس قبل ما نمنع
function warnLog(op, dep, why) {
  try {
    D.db.exec(`CREATE TABLE IF NOT EXISTS dz_payplan_warn (
      id INTEGER PRIMARY KEY AUTOINCREMENT, op_code TEXT NOT NULL, party TEXT, deposit_amount REAL,
      paid_amount REAL, trip_status TEXT, at TEXT)`);
    // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
    const party = (() => { try { const f = op && op.offer ? D.db.prepare('SELECT client FROM offers WHERE code=?').get(op.offer) : null; return (f && f.client) || ''; } catch (e) { return ''; } })();
    D.db.prepare('INSERT INTO dz_payplan_warn(op_code,party,deposit_amount,paid_amount,trip_status,at) VALUES(?,?,?,?,?,?)')
      .run(String((op && op.code) || ''), String(party || ''), N(dep && dep.amount), N(dep && dep.paid_amount), String((op && op.status) || ''), now());
    D.audit('النظام', 'payplan_warn_would_block', 'operations', String((op && op.code) || ''), { party, deposit: N(dep && dep.amount), why: why || null });
  } catch (e) { process.stderr.write('payplan init: ' + (e && e.message) + '\n'); }   // 2026-12-21: فشل إنشاء جدول التحذيرات كان بيختفي في صمت
}
function warnCount() {
  ensure();   // الجدول بيتعمل لو مش موجود — فاللي بعده فشل حقيقي مش «مفيش تحذيرات»
  try { return D.db.prepare('SELECT COUNT(*) c FROM dz_payplan_warn').get().c; } catch (e) { require('./moneyfail').throwMoney('payplan.js:132', e); }   // كان catch → 0: تحذيرات العربون كانت تبان صفر
}
// البوابة: النقلة ماتتحركش من غير العربون — الوضع من payplan_gate_mode
// BR-02 (قرار محمد ٣٠/١٢/٢٠٢٦): العربون ١٠/٥٠/٤٠ للأفراد فقط — الشركات الموثوقة بتعدي بدون عربون.
// fail-closed: أي خطأ أو بيانات ناقصة = العميل بيتعامل كفرد ويفضل عليه العربون.
function isTrustedCompany(opCode) {
  try {
    const op = D.db.prepare('SELECT offer FROM operations WHERE code=?').get(String(opCode));
    if (!op || !op.offer) return false;
    const of = D.db.prepare('SELECT client FROM offers WHERE code=?').get(String(op.offer));
    if (!of || !of.client) return false;
    const pt = D.db.prepare('SELECT type, trusted, client_class FROM parties WHERE code=?').get(String(of.client));
    if (!pt) return false;
    const isCompany = /شركة|مؤسسة/.test(String(pt.type || '')) || String(pt.client_class || '') === 'شركة';
    const trusted = pt.trusted === 1 || pt.trusted === true || String(pt.trusted || '') === 'موثوق';
    return isCompany && trusted;
  } catch (e) { return false; }
}
function canStart(opCode, opts) {
  ensure(); opts = opts || {};
  // أمان النشر: لو الترحيل ماجراش لسه، بيتعمل هنا أول مرة قبل أي حكم — عشان مفيش نقلة شغالة تتقفل قبل الترحيل.
  try { if (!String((D.getSettings() || {}).payplan_backfill_done || '')) migrate({ by: 'system:payplan-auto-backfill' }); } catch (e) { process.stderr.write('payplan auto-backfill: ' + (e && e.message) + '\n'); }   // 2026-12-21: كان بلع فاضي — فشل الترحيل التلقائي كان بيختفي
  const md = mode();
  const code = String(opCode || '');
  if (md === 'off') return { ok: true, mode: 'off' };
  if (isGrandfathered(code)) return { ok: true, mode: md, grandfathered: true };
  if (isTrustedCompany(code)) return { ok: true, mode: md, why: 'عميل شركة موثوقة — بدون عربون (BR-02)' };
  const rows = planFor(code);
  if (!rows.length) return { ok: true, mode: md, why: 'مفيش خطة — مش بنمنع' };
  const dep = rows.find((x) => x.key === 'deposit');
  if (dep && dep.status === ST.paid) return { ok: true, mode: md };
  // OFFICE-GATE-READS-PLAN-ONLY (بند 3164): الدفعة قد تكون مسجلة في دفتر البوليصة ومش في الخطة.
  //   المقارنة على مبلغ العربون نفسه؛ مفيش كتابة ولا تحويل بين الدفترين هنا.
  const depAmt = N(dep && dep.amount);
  if (depAmt > 0) {
    const bol = bolPaid(code);
    if (bol + 0.009 >= depAmt) return { ok: true, mode: md, why: 'العربون متحصل — مسجل في دفتر الدفعات (bol_payments)', collected: r2(bol), deposit: depAmt, source: 'bol_payments' };
  }
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  const op = (() => { try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(code); } catch (e) { return null; } })();
  // استثناء مسؤول مالي بسبب مكتوب ≥٥ حروف — بيتسجل في التدقيق باسمه. مفيش استثناء صامت.
  const reason = String(opts.reason || '').trim();
  const who = opts.actor || null;
  if (reason.length >= 5 && who && (() => { try { return require('./scope').moneyBoss(who); } catch (e) { return false; } })()) {
    try { D.audit((who && who.username) || 'system', 'payplan_override', 'operations', code, { reason: reason, deposit: N(dep && dep.amount), by: (who && who.username) || '' }); } catch (e) { }
    return { ok: true, mode: md, overridden: true, reason: reason };
  }
  if (md === 'warn') { warnLog(op, dep, 'العربون ' + pcts().deposit + '٪ مش مسجل مدفوع'); return { ok: true, mode: 'warn', would_block: true, why: 'كانت هتترفض: العربون ' + pcts().deposit + '٪ مش مسجل مدفوع.', deposit: dep }; }
  return { ok: false, mode: 'block', why: 'العربون ' + pcts().deposit + '٪ لسه مش مدفوع — سجّل التحصيل الأول.', deposit: dep };
}
// الإلغاء: بيرجّع الحالة والقرار والسبب
function cancel(opCode, opts) {
  ensure(); opts = opts || {};
  const rows = planFor(opCode);
  const dep = rows.find((x) => x.key === 'deposit');
  if (!dep) return { ok: false, why: 'مفيش عربون مسجل' };
  if (dep.status !== ST.paid) return { ok: false, why: 'العربون مش مدفوع — مفيش حاجة تترد' };
  const by = String(opts.by || 'client');            // client | diziel
  const hoursToLoad = Number(opts.hours_to_load);
  let state, why;
  if (by === 'diziel') { state = ST.refunded; why = 'إلغاء من ديزل (' + (opts.reason || 'عطل/مفيش عربية/تأخير من عندنا') + ') — رد كاش'; }
  else if (!isFinite(hoursToLoad) || hoursToLoad >= 24) { state = ST.refunded; why = 'إلغاء العميل قبل ٢٤ ساعة من التحميل — رد كاش كامل'; }
  else { state = ST.credit; why = 'إلغاء العميل أقل من ٢٤ ساعة — رصيد للنقلة الجاية، مش كاش'; }
  mark(dep.id, state, { note: why });
  if (state === ST.credit) {
    const op = D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(opCode));
    let party = op ? String(op.supplier_snap || '') : '';
    try { const of = op && op.offer ? D.db.prepare('SELECT client FROM offers WHERE code=?').get(op.offer) : null; if (of && of.client) party = String(of.client); } catch (e) { try { require('./auditfail').write({ action: 'payplan_offer_client_lookup_failed', entity: 'operations', entity_id: String(opCode || '') }, e); } catch (_) {} }
    D.db.prepare('INSERT INTO dz_party_credit(party,op_code,amount,reason,created_at) VALUES(?,?,?,?,?)').run(party, String(opCode), N(dep.paid_amount || dep.amount), why, now());
  }
  try { require('./actionlog').log({ action: 'payplan_cancel', entity: 'dz_trip_payplan', entity_id: String(dep.id), detail: why, before: { status: dep.status }, after: { status: state } }); } catch (e) { process.stderr.write('payplan log: ' + (e && e.message) + '\n'); }   // 2026-12-21: سجل التدقيق كان بيفشل في صمت
  return { ok: true, state, why, deposit: dep.id };
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid }) {
  if (p[0] !== 'payplan') return false;
  ensure();
  if (!u) throw Object.assign(new Error('سجّل الدخول الأول.'), { status: 401 });
  const READ = ['admin', 'reviewer', 'executive', 'accountant', 'fin_mgr', 'operations', 'ops_mgr', 'sales_mgr'];
  const WRITE = ['admin', 'accountant', 'fin_mgr'];
  const role = String(u.role || '');
  if (method === 'GET' && p[1]) { if (!READ.includes(role)) throw forbid('ليس من صلاحيتك.'); return send(res, 200, { ok: true, plan: planFor(p[1]), can_start: canStart(p[1]), gate_mode: mode(), warn_count: warnCount() }), true; }
  if (method === 'POST' && p[1] === 'build') { const b = await readBody(req, 4096); if (!WRITE.includes(role) && !READ.includes(role)) throw forbid('ليس من صلاحيتك.'); const _r = rebuild(String(b.op_code || '')); return send(res, 200, { ok: true, rebuilt: _r.rebuilt, why: _r.why || null, plan: _r.plan }), true; }
  if (method === 'POST' && p[1] === 'mark') { const b = await readBody(req, 4096); if (!WRITE.includes(role)) throw forbid('تحصيل الدفعات للمحاسبة والمالية بس.'); return send(res, 200, { ok: true, line: mark(b.id, String(b.status || ST.paid), b) }), true; }
  if (method === 'POST' && p[1] === 'cancel') { const b = await readBody(req, 4096); if (!WRITE.includes(role)) throw forbid('قرار الإلغاء للمحاسبة والمالية بس.'); return send(res, 200, Object.assign({ ok: true }, cancel(String(b.op_code || ''), b))), true; }
  throw bad('مسار غير معروف.');
}

module.exports = { bolPaid, tripClientTotal, rebuild, route, ensure, planFor, mark, canStart, isTrustedCompany, depositPaid, cancel, tripTotal, pcts, ST, mode, warnCount, warnLog, migrate, isGrandfathered, MODES, KEY, DEF_MODE };
