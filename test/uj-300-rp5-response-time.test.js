'use strict';
// test/uj-300-rp5-response-time.test.js — بند ٣٠٠ (UJ-RP-5): متوسط زمن الرد ونسبة الرد.
//   node test/uj-300-rp5-response-time.test.js
const S = require('./_ujseed');
const { D, op, offer, supplier } = S('uj300');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

const QT = require('../quotes');
const K = require('../compute');
const ST = QT.ST;

// ===== ١) البيانات: مورد رد بعد ١٠ ساعات، ومورد تاني لسه مستني =====
const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const qCode = (i) => 'SQ-' + Date.now().toString(36) + '-' + i;
D.db.prepare('INSERT INTO supplier_quotes(code,offer,supplier,status,requested_at,replied_at,price,basis,replied_by) VALUES(?,?,?,?,?,?,?,?,?)')
  .run(qCode(1), offer, supplier, ST.replied, iso(now - 10 * 3600e3), iso(now), 1500, 'للنقلة', 'qa-300');

const xo = D.insert('parties', { name: 'مورد تاني', type: 'مورد', phone: '01000000009', status: 'نشط' }, 'qa-300');
const other = (typeof xo === 'string' ? xo : xo.code);
D.db.prepare('INSERT INTO supplier_quotes(code,offer,supplier,status,requested_at,deadline) VALUES(?,?,?,?,?,?)')
  .run(qCode(2), offer, other, ST.wait, iso(now - 2 * 3600e3), iso(now + 20 * 3600e3));

const rows = D.db.prepare('SELECT * FROM supplier_quotes WHERE offer=?').all(offer);
const c = K.computeAll();
const stats = QT.supplierStats(rows, c, false, iso(now));
const me = stats.find((s) => s.supplier === supplier) || {};
const ot = stats.find((s) => s.supplier === other) || {};

// ===== ٢) نسبة الرد =====
ok(me.asked === 1 && me.replied === 1, 'المورد اللي رد: طلب واحد ورد واحد', { asked: me.asked, replied: me.replied });
ok(me.response_rate === 1, 'نسبة الرد ١٠٠٪ للمورد اللي رد', me.response_rate);
ok(ot.waiting === 1 && ot.response_rate === null, 'المورد اللي لسه مستني مش محسوب في النسبة', { waiting: ot.waiting, rate: ot.response_rate });

// ===== ٣) متوسط الساعات =====
ok(me.avg_hours != null && Math.abs(me.avg_hours - 10) < 0.3, 'متوسط زمن الرد ١٠ ساعات من وقت الطلب لوقت الرد', me.avg_hours);
ok(ot.avg_hours === null, 'مفيش متوسط لمورد ما ردّش', ot.avg_hours);

// ===== ٤) الرقم بيتعرض في شاشة العروض =====
const fs = require('node:fs'), path = require('node:path');
const ui = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/response_rate/.test(ui) && /avg_hours/.test(ui), 'الشاشة بتعرض نسبة الرد ومتوسط الساعات');
ok(/بيرد على/.test(ui) && /متوسط الرد/.test(ui), 'النص الظاهر: «بيرد على …» و«متوسط الرد …»');

// ===== ٥) نسبة الرد بتتحسب على الطلبات المستحقة فقط (المستني مش مقام) =====
ok(me.response_rate === (me.replied + me.declined) / (me.asked - me.waiting), 'المعادلة: (رد + اعتذر) ÷ (طلبات − مستني)', { rate: me.response_rate });

console.log('\n' + (fail ? '✗' : '✓') + ' 300 (UJ-RP-5): ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
