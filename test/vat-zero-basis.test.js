'use strict';
// الضريبة: صفر يفضل صفر (إصدار وطباعة)، والوعاء غير المحدد يمنع الطباعة
require('./_portal1217')(async ({ ok }) => {
  const D = require('../db'), INV = require('../invoices'), port = require('../server').server.address().port, gate = require('./_harness').withGate;
  D.setSetting('staff_login_otp', false);
  const h = D.hashPw('Qa!vat-pass-1217');
  D.db.prepare("INSERT INTO users(username,name,role,salt,hash,perms,must_change,active,review_account,created_at,email) VALUES('qa-vat','qa-vat','admin',?,?,'{}',0,1,1,?,'qa-vat@example.com')").run(h.salt, h.hash, D.now());
  const J = { 'content-type': 'application/json', 'x-requested-with': 'app' };
  const l = await fetch('http://127.0.0.1:' + port + '/api/login', { method: 'POST', headers: Object.assign({ cookie: gate('') }, J), body: JSON.stringify({ username: 'qa-vat', password: 'Qa!vat-pass-1217' }) });
  const ck = l.headers.getSetCookie().map((c) => c.split(';')[0]).join('; '); ok(!!ck, 'دخول الأدمن', l.status);
  const print = async (no) => { const r = await fetch('http://127.0.0.1:' + port + '/api/invoices/' + no + '/print', { headers: Object.assign({ cookie: gate(ck) }, J) }); return { s: r.status, t: await r.text() }; };
  const P = D.insert('parties', { name: 'طرف ضريبة', type: 'عميل مباشر', phone: '01000001217', approval: 'معتمد' }, 'test'); const party = typeof P === 'string' ? P : P.code;
  D.setSetting('vat_base_by_service', { 'بالنقلة (مبلغ مقطوع)': 'total' });
  D.setSetting('vat_rate', 0);
  const F = D.insert('offers', { client: party, from_place: 'أ', to_place: 'ب', status: 'جديد', date: '2026-12-17', approval: 'معتمد' }, 'test'); const offer = typeof F === 'string' ? F : F.code;
  D.db.prepare("UPDATE offers SET pay_terms='كاش' WHERE code=?").run(offer);
  const O = D.insert('operations', { offer, client: party, calc: 'بالنقلة (مبلغ مقطوع)', c_rate: 1000, c_class: 'شركة', status: 'جديد', from_place: 'أ', to_place: 'ب' }, 'test'); const op = typeof O === 'string' ? O : O.code;
  D.db.prepare('UPDATE parties SET credit_limit=1000000 WHERE code=?').run(party); D.bump();
  let row = null; try { const r = INV.createFromOp({ opCode: op, user: 'qa-vat' }); row = D.db.prepare('SELECT * FROM invoices WHERE invoice_no=?').get(r.invoice_no); } catch (e) { ok(false, 'إصدار الفاتورة', e.message); }
  ok(!!row && row.vat_rate === 0 && row.vat_amount === 0, 'إعداد صفر → الفاتورة صفر', row && [row.vat_rate, row.vat_amount]);
  D.setSetting('vat_rate', 0.14);
  const add = (no, base, rate, amt) => D.db.prepare("INSERT INTO invoices(invoice_no,op_code,party_code,issue_date,currency,subtotal,vat_rate,vat_amount,total,status,vat_base,created_by,created_at) VALUES(?,?,?,?,'EGP',1000,?,?,?,'صادرة',?,'qa',?)").run(no, no, party, '2026-12-17', rate, amt, 1000 + amt, base, D.now());
  add('QA-ZERO', 'total', 0, 0); add('QA-UND', 'undetermined', 0.14, 0); add('QA-NULL', null, 0.14, 140); add('QA-OK', 'total', 0.14, 140);
  const z = await print('QA-ZERO'); ok(z.s === 200 && /\(0٪\)/.test(z.t), 'فاتورة نسبتها صفر بتتطبع 0٪', [z.s, (z.t.match(/\([\d.]+٪\)/) || [])[0]]);
  for (const no of ['QA-UND', 'QA-NULL']) { const x = await print(no); ok(x.s === 409 && !x.t.includes('<html'), 'وعاء غير محدد = مفيش طباعة ' + no, x.s); }
  const g = await print('QA-OK'); ok(g.s === 200 && /\(14٪\)/.test(g.t), 'وعاء محدد بيتطبع', g.s);
});
