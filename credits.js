'use strict';
// 2026-12-07: رصيد دائن للعميل (دفع زيادة عن المتبقي). يُسجل ويُعرض فقط، ولا يُخصم تلقائيًا من بوليصات جديدة (قرار محمد لم يصدر بعد).
module.exports = function (D) {
  function ensure() {
    D.db.exec("CREATE TABLE IF NOT EXISTS client_credits (id INTEGER PRIMARY KEY AUTOINCREMENT, party_code TEXT NOT NULL, amount REAL NOT NULL, cur TEXT NOT NULL DEFAULT 'EGP', bol_id INTEGER, bol_no TEXT, ref TEXT, source TEXT, created_at TEXT NOT NULL)");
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
    D.db.prepare('INSERT INTO client_credits(party_code,amount,bol_id,bol_no,ref,source,created_at) VALUES(?,?,?,?,?,?,?)').run(party, amount, bolId || null, bolNo || null, ref || null, source, D.now());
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
