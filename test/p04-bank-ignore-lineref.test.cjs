'use strict';
// BANK-IGNORE-LINEREF — مسار «تجاهل سطر كشف البنك» كان بيرمي ٥٠٠.
//   العيب: في فرع `p[3] === 'ignore'` كان بينادي `lineId(ig)` — دالة **مش موجودة** (اتسمّت `lineRef`
//   لما الباراميترات اتسمّت lineId في موجة ١). ⇒ ReferenceError بعد ما الـUPDATE اتنفّذ، فالرد ٥٠٠
//   رغم إن السطر اتعلّم «متجاهل» — قارئ الرد بيفتكر إن العملية فشلت.
//   الفحص: نادي bank.route الحقيقي على قاعدة فيها سطر كشف، ونتأكد إن الرد ٢٠٠ وإن الحالة اتغيّرت.
const H = require('./_evharness').boot('bank-ignore');
const D = H.D;
let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('  ok   ' + n + (extra ? '  [' + extra + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (extra ? '  [' + extra + ']' : '')); } };

(async () => {
  const B = require('../bank');
  B.ensure();
  const now = new Date().toISOString();
  // بنك: statement_id + seq + value_date + debit/credit (مفيش عمود statement)
  let stId = null;
  try {
    D.db.prepare("INSERT INTO bank_statements(account_id,period_from,period_to,opening,closing,file_name,status,imported_at) VALUES(1,?,?,0,0,'t.csv','open',?)")
      .run(now.slice(0, 10), now.slice(0, 10), now);
    stId = (D.db.prepare("SELECT id FROM bank_statements ORDER BY id DESC LIMIT 1").get() || {}).id;
  } catch (e) { stId = null; }
  if (stId == null) { const cols = D.db.prepare("PRAGMA table_info('bank_statements')").all().map((c) => c.name); console.log('  (bank_statements cols: ' + cols.join(',') + ')'); }
  D.db.prepare("INSERT INTO bank_statement_lines(statement_id,seq,value_date,description,debit,credit,match_status) VALUES(?,1,?, 'سطر تجريبي', 0, 1000, 'open')")
    .run(stId, now.slice(0, 10));
  const row = D.db.prepare("SELECT id FROM bank_statement_lines WHERE description='سطر تجريبي' ORDER BY id DESC LIMIT 1").get();
  ok('١) سطر الكشف موجود', !!(row && row.id), 'id=' + (row && row.id));

  let out = null, err = null, code = null;
  const ctx = {
    req: { url: '/api/bank/line/' + row.id + '/ignore', method: 'POST', headers: {} },
    res: { writeHead(c) { code = c; }, end() { }, setHeader() { } },
    p: ['bank', 'line', String(row.id), 'ignore'], method: 'POST',
    u: { id: 1, username: 'acc-test', role: 'accountant' },
    send: (res, c, b) => { code = c; out = b; return true; },
    readBody: async () => ({}),
    bad: (m) => { const e = new Error(m); e.status = 400; return e; },
    forbid: (m) => { const e = new Error(m); e.status = 403; return e; },
    nf: () => { const e = new Error('nf'); e.status = 404; return e; }
  };
  try { await B.route(ctx); } catch (e) { err = String((e && e.message) || e); }
  ok('٢) مفيش ReferenceError', err === null, err ? err.slice(0, 80) : 'نضيف');
  ok('٣) الرد ٢٠٠', code === 200 && !!(out && out.ok), 'code=' + code);

  const after = D.db.prepare('SELECT match_status FROM bank_statement_lines WHERE id=?').get(row.id) || {};
  ok('٤) السطر بقى «متجاهل» في القاعدة', String(after.match_status) === 'ignored', String(after.match_status));

  // (٥) صفر أسماء حرة في bank.js
  const A = require('../astscan.js'), fs = require('node:fs'), path = require('node:path');
  const free = A.freeNames(A.parse(fs.readFileSync(path.join(__dirname, '..', 'bank.js'), 'utf8')).ast).map((x) => x.name);
  ok('٥) صفر أسماء حرة في bank.js', free.length === 0, free.join(',') || 'نضيف');

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass: pass });
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
