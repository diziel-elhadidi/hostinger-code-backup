'use strict';
// test/uj-dep-26-move-wiring-behavior.test.js — UJ-DEP-26-MOVE-WIRING (٢٥ ديسمبر ٢٠٢٦)
// البند: بوابة الديبوزيت قبل التحرك (مرحلة ٥) كانت مكتوبة ومش متوصلة في مسار واحد،
// وبوابة الدفع قبل «تم التحميل» (٨) في مسار السواق كانت مدفونة جوه تعليق بعد دمج.
// التيست ده سلوكي مش نصي: بيبني نقلة حقيقية في قاعدة تدريب، ويشوف الحارس بيمنع فعلًا
// قبل تحصيل العربون، ويعدّي بعد ما التحصيل المعتمد يتسجل — والاتنين من غير أي خصم أو قيد جديد.
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_ujops');
const { D } = H.boot('dep26wire');
const K = require('../compute');
const PG = require('../paygate');
const t = H.harness();

const setS = (k, v) => (D.setSetting ? D.setSetting(k, v) : D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)));

const s = H.seed(D);
// نقلة بفلوس عميل محسوبة، وعميل فرد (مش معفى) — فالعربون مستحق
D.db.prepare("UPDATE operations SET c_rate=?, c_cur=?, c_class=? WHERE code=?").run(1000, 'جنيه', 'فرد', s.op);
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
const ins = (tb, o) => { const have = cols(tb); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare('INSERT INTO "' + tb + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
setS('move_pay_gate_mode', 'block');

const comp = () => K.computeAll();
const ledgerCount = () => Number(D.db.prepare('SELECT COUNT(*) n FROM ledger').get().n);

console.log('== البوابة بتمنع فعلًا قبل العربون ==');
const before = ledgerCount();
const chk = PG.checkMove(s.op, comp());
t.ok('الحارس بيقرا النقلة ويعرف العربون المستحق', chk && chk.required > 0 && chk.missing > 0, JSON.stringify(chk));
let threw = null;
try { PG.guardMove(s.op, { role: 'operations', username: 'ops1' }, {}); } catch (e) { threw = e; }
t.ok('guardMove بيرمي MOVE_PAY_GATE قبل تحصيل العربون', !!threw && threw.code === 'MOVE_PAY_GATE', threw && (threw.code + ' · ' + threw.message));
t.ok('رسالة المنع بتقول ديبوزيت الحجز والمبلغ الناقص', !!threw && /ديبوزيت الحجز/.test(threw.message) && /ناقص/.test(threw.message), threw && threw.message);

console.log('== بعد ما التحصيل المعتمد يتسجل ==');
const dep = Math.ceil(Number(chk.required));
ins('ledger', { type: 'تحصيل من عميل', party: s.client, operation: s.op, offer: s.offer, net: dep, currency: 'جنيه', review: 'معتمد', date: '2026-12-25', created_at: D.now() });
const chk2 = PG.checkMove(s.op, comp());
t.ok('الفحص بقى ناجح بعد العربون', !!chk2 && chk2.ok === true, JSON.stringify(chk2));
let threw2 = null;
try { PG.guardMove(s.op, { role: 'operations', username: 'ops1' }, {}); } catch (e) { threw2 = e; }
t.ok('guardMove بيعدّي بعد التحصيل', !threw2, threw2 && threw2.message);

console.log('== البوابة مبتعملش حركة فلوس ==');
const after = ledgerCount();
t.ok('مفيش قيد اتكتب من الحارس نفسه (زيادة صف واحد = التحصيل اللي كتبناه بإيدينا)', after === before + 1, 'before=' + before + ' after=' + after);
t.ok('مفيش أي UPDATE على الحسابات من paygate', !/D\.update\(|UPDATE ledger|INSERT INTO payments/.test(fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8')));

console.log('== التوصيل في المسارين (سواق + مكتب) — كود حقيقي مش تعليق ==');
const strip = (src) => src.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
const SG = strip(fs.readFileSync(path.join(__dirname, '..', 'stages.js'), 'utf8'));
const count = (re) => (SG.match(re) || []).length;
t.ok('بوابة التحرك (٥) متوصلة في المسارين', count(/require\('\.\/paygate'\)\.guardMove\(o\.code, u, b\)/g) === 2, String(count(/require\('\.\/paygate'\)\.guardMove\(o\.code, u, b\)/g)));
t.ok('بوابة التحميل (٨) متوصلة في المسارين', count(/require\('\.\/paygate'\)\.guard\(o\.code, u, b\)/g) === 2, String(count(/require\('\.\/paygate'\)\.guard\(o\.code, u, b\)/g)));
t.ok('مسار السواق بيرمي 400 برسالة البوابة مش 500', /st === 8\) \{ try \{ require\('\.\/paygate'\)\.guard\(o\.code, u, b\); \} catch \(e\) \{ if \(e && e\.code === 'PAY_GATE'\) throw bad\(e\.message\)/.test(SG));

t.done();
