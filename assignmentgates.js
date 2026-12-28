'use strict';
// assignmentgates.js — ترتيب بوابات الإسناد في مكان واحد: عميل ← مالك ← تسوية.
//
// البند: إثبات رقم ٣ (٢٨ ديسمبر ٢٠٢٦). قبل الملف ده الترتيب كان ترتيب عرض في movegate.js:20-24
// والفرض الوحيد كان شرط زمني على العميل (portal.js:2417) وشرط وضع على المالك (opsaccept.js:118).
// يعني كان ممكن المالك يوافق قبل العميل، والقفل يتحسب قبل الاتنين.
//
// القاعدة: كل بوابة بتتسجل على العملية في gates_passed (JSON بالوقت والفاعل)،
// وأي بوابة بتتطلب اللي قبلها مسجل، وإلا 409 باسم البوابة الناقصة.
// الترتيب مقروء من SEQ — مصدر واحد، مفيش نسخة تانية منه في أي ملف.
const D = require('./db');

const SEQ = ['client', 'owner', 'settle'];
const LABEL = {
  client: 'موافقة العميل على العربية',
  owner: 'موافقة مالك العربية',
  settle: 'قفل حق صاحب العربية (التسوية)',
};

function ensure() {
  let have = new Set();
  try { have = new Set(D.db.prepare('PRAGMA table_info("operations")').all().map((r) => r.name)); } catch (e) { return; }
  if (!have.size) return;
  for (const [name, type] of [['gates_passed', 'TEXT'], ['gates_seq', 'TEXT']]) {
    if (have.has(name)) continue;
    try { D.db.exec('ALTER TABLE "operations" ADD COLUMN "' + name + '" ' + type); } catch (e) { /* موجود بالفعل */ }
  }
}

// البوابات اللي اتسجلت قبل الملف ده: بنقراها من الحقول القديمة بدل ما نرفض عمليات شغالة.
// قاعدة الانتقال (٢٨ ديسمبر): عملية اتوافق عليها العميل قبل النشرة، gates_passed بتاعها فاضي —
// من غير السطر ده كل موافقة مالك على عملية قديمة هترد ٤٠٩.
function seed(o, rec) {
  try {
    const SK = require('./statuskeys');
    if (!rec.client && o && SK.isApproved(o.client_ok)) rec.client = { at: o.client_ok_at || null, by: o.client_ok_by || 'legacy' };
    if (!rec.owner && o && SK.isApproved(o.owner_ok)) rec.owner = { at: o.owner_ok_at || null, by: o.owner_ok_by || 'legacy' };
  } catch (e) { /* مفيش statuskeys = من غير ترحيل */ }
  return rec;
}

function read(o) {
  let rec = {};
  try { rec = JSON.parse(String((o && o.gates_passed) || '{}')) || {}; } catch (e) { rec = {}; }
  return seed(o, rec);
}

function gateErr(missing) {
  const e = new Error('ترتيب البوابات: البوابة الناقصة هي «' + LABEL[missing] + '» — لازم تتسجل قبل اللي بعدها.');
  e.status = 409; e.code = 'GATE_ORDER'; e.missing = missing;
  return e;
}

function before(gate) {
  const i = SEQ.indexOf(String(gate || ''));
  if (i < 0) throw Object.assign(new Error('بوابة غير معروفة: ' + String(gate)), { status: 400, code: 'GATE_UNKNOWN' });
  return SEQ.slice(0, i);
}

// بيرمي 409 لو فيه بوابة قبلها ناقصة. قراءة بس.
function need(o, gate) {
  ensure();
  if (!o) throw Object.assign(new Error('العملية غير موجودة'), { status: 404 });
  const rec = read(o);
  const missing = before(gate).filter((g) => !rec[g]);
  if (missing.length) throw gateErr(missing[0]);
  return true;
}

// يسجل البوابة بعد التحقق من الترتيب، ويكتب العمودين على العملية.
function pass(o, gate, by) {
  ensure();
  need(o, gate);
  const rec = read(o);
  if (!rec[gate]) rec[gate] = { at: D.now(), by: String(by || '') };
  const seq = SEQ.filter((g) => !!rec[g]);
  D.update('operations', o.code, { gates_passed: JSON.stringify(rec), gates_seq: seq.join('>') }, by);
  return rec;
}

// للعرض: كل بوابة وحالتها واللي مانعها
function view(o) {
  const rec = read(o);
  return SEQ.map((g, i) => ({
    gate: g, label: LABEL[g], passed: !!rec[g],
    at: rec[g] ? rec[g].at : null, by: rec[g] ? rec[g].by : null,
    blocked_by: rec[g] ? null : (SEQ.slice(0, i).filter((x) => !rec[x])[0] || null),
  }));
}

module.exports = { SEQ, LABEL, ensure, need, pass, view, before };
