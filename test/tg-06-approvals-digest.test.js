'use strict';
// test/tg-06-approvals-digest.test.js — 2026-12-22 · TG-06
//
// العيب: payreview.js بيبعت ملخص الدفعات المعلقة بس — مفيش ملخص للموافقات المعلقة
// (حسابات · عروض · عمليات…). الطلب يقعد أيام مستني اعتماد ومحدش شايفه.
// الإصلاح: ops/approvalsdigest.js + تايمر كل ساعة في startBackground.
//
// بيفشل على الكود القديم (مفيش الموديول ولا التايمر) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

let A = null;
try { A = require(path.join(ROOT, 'ops', 'approvalsdigest')); } catch (e) { A = null; }
ok(!!A && typeof A.tick === 'function', 'فيه ملخص موافقات: ops/approvalsdigest.js');
if (!A) { console.log('\nFAILED: مفيش approvalsdigest.js'); process.exit(1); }

const db = new DatabaseSync(':memory:');
db.exec("CREATE TABLE parties (code TEXT PRIMARY KEY, approval TEXT, created_at TEXT)");
db.exec("CREATE TABLE offers (code TEXT PRIMARY KEY, approval TEXT, created_at TEXT)");
db.exec("CREATE TABLE trucks (code TEXT PRIMARY KEY, approval TEXT, created_at TEXT)");
const P = 'بانتظار الموافقة';
db.prepare('INSERT INTO parties VALUES(?,?,?)').run('CL1', P, '2026-12-18T09:00:00Z');
db.prepare('INSERT INTO parties VALUES(?,?,?)').run('CL2', P, '2026-12-19T09:00:00Z');
db.prepare('INSERT INTO parties VALUES(?,?,?)').run('CL3', 'معتمد', '2026-12-19T09:00:00Z');
db.prepare('INSERT INTO offers VALUES(?,?,?)').run('OF1', P, '2026-12-20T09:00:00Z');
db.prepare('INSERT INTO trucks VALUES(?,?,?)').run('TR1', 'معتمد', '2026-12-20T09:00:00Z');

(async function main() {
  const now = Date.parse('2026-12-22T06:00:00Z');
  const sent = [];
  const send = async (o) => { sent.push(o); return { sent: true, via: 'telegram' }; };

  const r = await A.tick({ D: { db }, now, send });
  ok(r.total === 3, 'العدد الكلي للمعلّق ٣', String(r.total));
  ok(sent.length === 1, 'رسالة واحدة');
  ok(/إجمالي المعلّق: 3/.test(sent[0].body), 'الرسالة فيها الإجمالي', String(sent[0].body).split('\n')[0]);
  ok(/حسابات\/أطراف: 2/.test(sent[0].body), 'الرسالة فيها عدد الحسابات', String(sent[0].body));
  ok(/عروض\/طلبات: 1/.test(sent[0].body), 'الرسالة فيها عدد العروض');
  ok(!/شاحنات/.test(sent[0].body), 'النوع اللي مفيش فيه معلّق مش بيتكتب');
  ok(/أقدم واحد مستني 4 يوم/.test(sent[0].body), 'الرسالة بتقول أقدم معلّق', String(sent[0].body));
  ok(sent[0].key === 'approvals:hourly', 'مفتاح التنبيه approvals:hourly');

  // مفيش معلّق = مفيش رسالة
  const db2 = new DatabaseSync(':memory:');
  db2.exec("CREATE TABLE parties (code TEXT PRIMARY KEY, approval TEXT, created_at TEXT)");
  db2.prepare('INSERT INTO parties VALUES(?,?,?)').run('CL9', 'معتمد', '2026-12-20T09:00:00Z');
  const sent2 = [];
  const r2 = await A.tick({ D: { db: db2 }, now, send: async (o) => { sent2.push(o); return { sent: true }; } });
  ok(r2.sent === false && r2.reason === 'none' && sent2.length === 0, 'مفيش معلّق = مفيش رسالة', JSON.stringify(r2));

  // التايمر في الخلفية
  const srv = read('server.js');
  ok(/approvalsdigest'\)\.tick\(/.test(srv), 'السيرفر بينادي الملخص');
  ok(/approvalsdigest'\)\.tick\(\)[\s\S]{0,140}60 \* 60 \* 1000/.test(srv), 'التايمر كل ساعة');

  console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
  process.exit(fail ? 1 : 0);
})();
