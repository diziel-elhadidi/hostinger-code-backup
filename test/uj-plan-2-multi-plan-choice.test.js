'use strict';
// UJ-PLAN-2 — أكثر من خطة بتتحفظ، والعميل بيختار الخطة وقت الطلب
//   الشحنة #1 — خطوة الطلب: عميل عنده خطتين، بيطلب من التانية، والطلب بيتسجل مربوط بخطته هو.
//   node test/uj-plan-2-multi-plan-choice.test.js
const path = require('path');
// بوابة أوراق العميل بتقرا قاعدة النظام الحقيقية — في حَمالة الميموري بتتحقن صريحة (زي بوابة الائتمان المحقونة)
try { const rq = require.resolve('../reqquote'); require.cache[rq] = { id: rq, filename: rq, loaded: true, exports: { assertClientDocs() { } } }; } catch (e) { }
const { DatabaseSync } = require('node:sqlite');
const T = require('../transportplans');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const rej = (fn, l) => { try { fn(); fail++; console.log('x ' + l + ' — مفيش رفض'); } catch (e) { pass++; console.log('ok ' + l + ' (' + (e && e.message || '').slice(0, 60) + ')'); } };

const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE offers (code TEXT PRIMARY KEY, plan_id INTEGER)');
const made = [];
const tp = T.create({
  db, now: () => '2026-12-31T10:00:00.000Z', guard: () => { },
  audit: () => { },
  insertOffer: (row) => { const code = 'OF-' + String(made.length + 1).padStart(4, '0'); made.push({ code, row }); return code; }
});
tp.ensure();

const P = (to, tons) => ({ name: 'خطة ' + to, from_place: 'العاشر من رمضان', to_place: to, cargo: 'رمل', truck_type: 'تريلا فرش', tons, trucks_count: 1, frequency: 'مرة واحدة', next_date: '2027-01-05' });
const p1 = tp.create('C1', P('الإسكندرية', 25), 'client1');
const p2 = tp.create('C1', P('بورسعيد', 30), 'client1');

ok(!!p1.id && !!p2.id && p1.id !== p2.id, '١) خطتين اتحفظوا لنفس العميل بأرقام مختلفة', [p1.id, p2.id]);
ok(tp.list('C1').length === 2, '٢) قايمة العميل فيها الخطتين', tp.list('C1').length);

const r = tp.order('C1', p2.id, { date: '2027-01-05' }, 'client1');
ok(r && r.ok === true && !!r.offer, '٣) الطلب من الخطة التانية عدّى ورجّع رقم طلب', r);
ok(made.length === 1 && made[0].row.plan_id === p2.id, '٤) الطلب متسجل مربوط بالخطة المختارة (plan_id)', made.map(m => m.row.plan_id));
ok(made[0].row.to_place === 'بورسعيد', '٥) الطلب واخد مسار الخطة المختارة مش التانية', made[0].row.to_place);
const v2 = tp.view(tp.rowOf('C1', p2.id)), v1 = tp.view(tp.rowOf('C1', p1.id));
ok(v2.status === tp.STATUS.USED && !!v2.locked, '٦) الخطة المختارة اتقفلت واتعلّمت مستعملة', [v2.status, v2.locked]);
ok(v1.status !== tp.STATUS.USED && !v1.locked, '٧) الخطة التانية ما اتلمستش (لسه متاحة)', [v1.status, v1.locked]);
ok(tp.usesOf(p2.id).length === 1 && tp.usesOf(p1.id).length === 0, '٨) سجل الاستخدام على الخطة المختارة بس', [tp.usesOf(p2.id).length, tp.usesOf(p1.id).length]);
rej(() => tp.order('C2', p2.id, { date: '2027-01-05' }, 'client2'), '٩) عميل تاني ما يقدرش يطلب من خطة مش بتاعته');

console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
