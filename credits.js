'use strict';
// 2026-12-07: رصيد دائن للعميل (دفع زيادة عن المتبقي). يُسجل ويُعرض فقط، ولا يُخصم تلقائيًا من بوليصات جديدة (قرار محمد لم يصدر بعد).
module.exports = function (D) {
  function ensure() {
    // 2026-12-20: مفيش تعريف تاني للجدول هنا — التعريف الوحيد في invoices.js (ensureClientCredits).
    // الجدول على برود كان متعرّف من هنا بمخطط قديم، فالكود التاني كان بيفشل على أعمدة مش موجودة.
    require('./invoices').ensureClientCredits();
    const have = D.db.prepare('PRAGMA table_info(client_credits)').all().map((c) => c.name);
    const ADD = [
      ['currency', "currency TEXT NOT NULL DEFAULT 'جنيه'"],
      ['remaining', 'remaining REAL NOT NULL DEFAULT 0'],
      ['refund_state', "refund_state TEXT DEFAULT 'رصيد'"],
      ['source_ref', 'source_ref TEXT'],
      ['at', 'at TEXT'],
      ['created_by', 'created_by TEXT'],
      ['note', 'note TEXT'],
    ];
    for (const [name, ddl] of ADD) if (!have.includes(name)) D.db.exec('ALTER TABLE client_credits ADD COLUMN ' + ddl);
    D.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS client_credits_ref ON client_credits(ref) WHERE ref IS NOT NULL");
    D.db.exec("CREATE INDEX IF NOT EXISTS client_credits_party ON client_credits(party_code)");
  }
  function partyOfBol(bolId) {
    const r = D.db.prepare('SELECT UPPER(COALESCE(f.client,\'\')) c FROM bols b JOIN operations o ON o.code=b.op_code JOIN offers f ON f.code=o.offer WHERE 1=1' + D.noTest('bols','b') + ' AND b.id=?').get(bolId);
    return r && r.c ? r.c : null;
  }
  function add({ party, amount, bolId, bolNo, ref }) {   // idempotent بالـref
    ensure(); amount = Math.round(Number(amount) * 100) / 100; if (!party || !(amount > 0)) return null;
    if (ref && D.db.prepare('SELECT 1 FROM client_credits WHERE ref=?').get(ref)) return null;
    const source = 'دفعة زيادة على بوليصة رقم ' + (bolNo || bolId);
    // 2026-12-20: بيكتب الأعمدة الجديدة كمان (currency/remaining/refund_state/at) — قبل كده كان
    // بيدخل بـremaining=0 فالرصيد ميبانش في creditOf، يعني فلوس العميل مسجّلة ومش ظاهرة.
    // ونفس قاعدة الـ٥٠٠٠ بتاعة invoices.addCredit (بند ١٨٩): تحت الحد رصيد يتخصم آليًا،
    // وفوقه «رد مطلوب» — الحد بيتقرا من invoices.js مش رقم جديد هنا، عشان الفلوس تتصرف
    // بنفس الطريقة مهما كان الباب اللي دخلت منه.
    const { CREDIT_REFUND_MIN } = require('./invoices');
    const state = amount >= CREDIT_REFUND_MIN ? 'رد مطلوب' : 'رصيد';
    const at = D.now();
    D.db.prepare('INSERT INTO client_credits(party_code,amount,cur,currency,remaining,refund_state,bol_id,bol_no,ref,source,source_ref,at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(party, amount, 'EGP', 'جنيه', state === 'رصيد' ? amount : 0, state, bolId || null, bolNo || null, ref || null, source, ref || null, at, at);
    try { D.audit('easykash', 'client_credit_added', 'client_credits', party, { amount, bol_no: bolNo || null, ref: ref || null, source }); } catch (e) {}
    return { party, amount, source };
  }
  function summary(party) {
    ensure(); const code = String(party).toUpperCase();
    const bal = D.db.prepare('SELECT COALESCE(SUM(amount),0) s FROM client_credits WHERE UPPER(party_code)=?').get(code).s;
    const items = D.db.prepare('SELECT amount,bol_no,source,created_at FROM client_credits WHERE UPPER(party_code)=? ORDER BY id DESC LIMIT 20').all(code);
    return { balance: Math.round(bal * 100) / 100, items, auto_apply: false };
  }
  return { ensure, partyOfBol, add, summary };
};
