'use strict';
// بديل gl.js في التيستات — بيعرّف glPost(tx, o) بنفس التوقيع المطلوب من gl.js: بيستقبل نفس شكل الـpayload اللي wallet.js بيبعته ويسجله في قاعدة التيست.
// الشكل: { entry_date, memo, ref, source, currency, total, created_by, created_at, lines:[{account_code,party_code,op_code,debit,credit,note}] }
module.exports = function fakeGl(db) {
  const calls = [];
  return {
    calls,
    glPost(tx, o) {
      calls.push(o);
      const no = 'WM-' + String(o.ref || '');
      const info = db.prepare('INSERT INTO gl_entries(no,entry_date,memo,ref,source,status,currency,total,created_by,created_at,posted_by,posted_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(no, String(o.entry_date || '').slice(0, 10), o.memo || '', o.ref || null, o.source || 'wallet', 'posted', o.currency, o.total, o.created_by, o.created_at || 't', o.created_by, o.created_at || 't');
      const id = info.lastInsertRowid;
      let seq = 0;
      for (const l of (o.lines || [])) {
        db.prepare('INSERT INTO gl_lines(entry_id,seq,account_code,party_code,op_code,debit,credit,note) VALUES(?,?,?,?,?,?,?,?)')
          .run(id, ++seq, l.account_code, l.party_code || null, l.op_code || null, l.debit || 0, l.credit || 0, l.note || null);
      }
      return { id, no };
    },
  };
};
