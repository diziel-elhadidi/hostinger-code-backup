'use strict';
// test/uj-dep-26-sharp.test.js — UJ-DEP-26 (دليل أحدّ)
// البند: بوابة الدفع قبل «تم التحميل» (مرحلة ٨) كانت مدفونة جوه تعليق بعد دمج — سطرين اتلزقوا في بعض،
// فالمسار كان بيعدّي من غير بوابة، في مسار السواق وفي مسار المكتب.
// التيست بيثبت الاتنين: الحارس نفسه بيمنع قبل العربون، والتوصيل موجود **بعد شيل التعليقات** (كود مش تعليق).
// الأب: bee060b^ (السطر جوه تعليق) · البناء: bee060b.
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_ujops');
const { D } = H.boot('dep26sharp');
const K = require('../compute');
const PG = require('../paygate');
const t = H.harness();
const setS = (k, v) => (D.setSetting ? D.setSetting(k, v) : D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)));

const s = H.seed(D);
D.db.prepare('UPDATE operations SET c_rate=?, c_cur=?, c_class=? WHERE code=?').run(1000, 'جنيه', 'فرد', s.op);
setS('move_pay_gate_mode', 'block');
setS('load_pay_gate_mode', 'block');
const cols = (tb) => new Set(D.db.prepare('PRAGMA table_info("' + tb + '")').all().map((r) => r.name));
const ins = (tb, o) => { const have = cols(tb); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare('INSERT INTO "' + tb + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };

const chk = PG.checkMove(s.op, K.computeAll());
t.ok('الحارس بيحسب العربون المستحق على نقلة فرد', chk && chk.required > 0 && chk.missing > 0, JSON.stringify(chk));
let threw = null;
try { PG.guardMove(s.op, { role: 'operations', username: 'ops1' }, {}); } catch (e) { threw = e; }
t.ok('guardMove بيرمي MOVE_PAY_GATE قبل تحصيل العربون', !!threw && threw.code === 'MOVE_PAY_GATE', threw && (threw.code + ' · ' + threw.message));

ins('ledger', { type: 'تحصيل من عميل', party: s.client, operation: s.op, offer: s.offer, net: Math.ceil(Number(chk.required)), currency: 'جنيه', review: 'معتمد', date: '2026-12-25', created_at: D.now() });
let threw2 = null;
try { PG.guardMove(s.op, { role: 'operations', username: 'ops1' }, {}); } catch (e) { threw2 = e; }
t.ok('guardMove بيعدّي بعد التحصيل المعتمد', !threw2, threw2 && threw2.message);

// التوصيل: نفس الفحص على مصدر من غير تعليقات — التعليق اللي بلع السطر هو العيب نفسه
const strip = (src) => src.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
const SG = strip(fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8'));
const cGuard = (SG.match(/require\('\.\/paygate'\)\.guard\(o\.code, u, b\)/g) || []).length;
const cMove = (SG.match(/require\('\.\/paygate'\)\.guardMove\(o\.code, u, b\)/g) || []).length;
t.ok('بوابة التحميل (٨) متوصلة كود حقيقي في المسارين', cGuard === 2, 'count=' + cGuard);
t.ok('بوابة التحرك (٥) متوصلة كود حقيقي في المسارين', cMove === 2, 'count=' + cMove);

t.done();
