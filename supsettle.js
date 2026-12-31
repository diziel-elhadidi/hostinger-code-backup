'use strict';
// supsettle.js — تسوية المورد على النقلة (٣١ ديسمبر ٢٠٢٦، قرار main).
//   العيب: تسوية المورد مالهاش سجل خالص (settle_status محسوب في compute.js:31، و operations.settled علم واحد)
//   والدفتر مفيهوش أي قيد «فاتورة مورد» من مسار شغل ⇒ جانب المورد مش مسجّل.
//   القرار: صف تسوية لكل نقلة (مبلغ = s_rate بس، من غير إداري ولا عمولة وكيل) + ترحيل قيد «فاتورة مورد»
//   بمفتاح منع تكرار على النقلة، fail-closed. تعديل التسوية بعد كده = قيد عكسي + قيد جديد (مش تعديل قائم).
const D = require('./db');
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

function ensure() {
  const cols = new Set(D.db.prepare('PRAGMA table_info("settlements")').all().map((r) => r.name));
  for (const [c, t] of [['type', "TEXT DEFAULT 'مخالصة'"], ['op_code', 'TEXT'], ['supplier_party', 'TEXT'], ['approved_by', 'TEXT'], ['approved_at', 'TEXT'], ['is_test', 'INTEGER DEFAULT 0']]) {
    if (!cols.has(c)) { try { D.db.exec(`ALTER TABLE settlements ADD COLUMN ${c} ${t}`); } catch (e) { } }
  }
}

function bad(code, msg) { const e = new Error(msg); e.code = code; e.status = 400; return e; }

function rowFor(opCode) { ensure(); return D.db.prepare("SELECT * FROM settlements WHERE type='تسوية مورد' AND op_code=?").get(String(opCode || '')) || null; }

function approve({ op, user, amount }) {
  ensure();
  const code = String(op || '');
  const o = D.getRow('operations', code);
  if (!o) throw bad('SETTLE_OP_NOT_FOUND', 'النقلة ' + code + ' مش موجودة');
  // supplier/s_rate أعمدة محسوبة في compute — الحقيقة المخزّنة في الصف الخام أو في العربية
  let raw = null; try { raw = D.db.prepare('SELECT * FROM operations WHERE code=?').get(code); } catch (e) { raw = null; }
  let supplier = String((raw && (raw.supplier_snap || raw.supplier)) || o.supplier_snap || o.supplier || '').trim();
  if (!supplier && (raw && raw.truck)) {
    const t = D.db.prepare('SELECT * FROM trucks WHERE code=?').get(String(raw.truck));
    supplier = String((t && (t.supplier || t.owner1)) || '').trim();
  }
  if (!supplier) throw bad('SETTLE_NO_SUPPLIER', 'النقلة ' + code + ' من غير مورد — مفيش تسوية مورد');
  const sRate = r2(amount != null ? amount : ((raw && (raw.s_rate != null ? raw.s_rate : raw.supplier_price)) != null ? (raw.s_rate != null ? raw.s_rate : raw.supplier_price) : o.s_rate));
  if (!(sRate > 0)) throw bad('SETTLE_NO_SUPPLIER_PRICE', 'النقلة ' + code + ' من غير سعر مورد (s_rate) — مفيش مبلغ يتسوّى');

  return D.tx(() => {
    const prev = rowFor(code);
    if (prev) {
      // تعديل بعد الاعتماد ⇒ قيد عكسي + قيد جديد (مش تعديل على القيد القائم)
      if (r2(prev.amount) === sRate && String(prev.status) === 'معتمد') return { ok: true, code: prev.code, amount: sRate, duplicate: true };
      reverseLedger(prev, user);
      D.db.prepare("UPDATE settlements SET amount=?, status='معتمد', approved_by=?, approved_at=?, supplier_party=? WHERE id=?").run(sRate, String(user || ''), D.now(), supplier, prev.id);
      // قيد جديد برقم مستند مختلف — القيد الأصلي بيتعكس بقيد REV ومش بيتعدل
      postLedger(prev.code + '-R' + String(Date.now()).slice(-5), o, supplier, sRate, user);
      return { ok: true, code: prev.code, amount: sRate, replaced: true };
    }
    const scode = 'SS-' + code.replace(/[^A-Za-z0-9-]/g, '') + '-' + String(Date.now()).slice(-6);
    const isTest = (o.is_test === 1 || String(o.is_test) === '1') ? 1 : 0;
    D.db.prepare("INSERT INTO settlements(code,type,op_code,supplier_party,amount,currency,status,approved_by,approved_at,created_at,created_by,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(scode, 'تسوية مورد', code, supplier, sRate, 'EGP', 'معتمد', String(user || ''), D.now(), D.now(), String(user || ''), isTest);
    postLedger(scode, o, supplier, sRate, user);
    try { D.audit(user || 'system', 'supplier_settle_approved', 'operations', code, { settlement: scode, amount: sRate, supplier }); } catch (e) { }
    return { ok: true, code: scode, amount: sRate };
  });
}

function postLedger(settlementCode, o, supplier, amount, user) {
  const dup = D.db.prepare("SELECT code FROM ledger WHERE type='فاتورة مورد' AND doc_no=?").get(settlementCode);
  if (dup) return dup.code;
  try {
    return D.insert('ledger', {
      date: D.now().slice(0, 10), type: 'فاتورة مورد', party: supplier, operation: o.code || null,
      doc_no: settlementCode, net: amount, currency: 'EGP', review: 'معتمد',
      is_test: (o.is_test === 1 || String(o.is_test) === '1') ? 1 : 0,
      notes: ('تسوية مورد على النقلة ' + (o.code || '') + ' — سعر المورد ' + amount).slice(0, 400),
    }, user);
  } catch (e) {
    const er = new Error('تعذّر ترحيل تسوية المورد — التسوية لم تُعتمد: ' + String((e && e.message) || e));
    er.status = 400; er.code = 'SUPPLIER_LEDGER_POST_FAILED'; throw er;
  }
}

function reverseLedger(prev, user) {
  const q = D.db.prepare("SELECT * FROM ledger WHERE type='فاتورة مورد' AND doc_no=?").get(prev.code);
  if (!q) return;
  D.insert('ledger', {
    date: D.now().slice(0, 10), type: 'فاتورة مورد', party: q.party, operation: q.operation,
    doc_no: 'REV-' + prev.code, net: -Math.abs(+q.net || 0), currency: q.currency || 'EGP', review: 'معتمد',
    is_test: q.is_test || 0, notes: ('عكس قيد تسوية مورد ' + prev.code).slice(0, 400),
  }, user);
}

module.exports = { ensure, approve, rowFor };
