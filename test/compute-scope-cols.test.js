// بند COMPUTE-SCOPE-400 — عمود مش موجود في where = ٤٠٠ «عمود غير معروف» مش ٥٠٠ (compute.js:139). متحقق على برود 3c375fa7 كمان.
'use strict';
// test/compute-scope-cols.test.js — نطاق computeAll: عمود مش موجود في where = ٤٠٠ «عمود غير معروف»
// (٢٢ ديسمبر ٢٠٢٦). قبل كده كان بيوصل كخطأ SQL ٥٠٠، واللي بيدوّر على عيب في السيرفر بيضيّع وقت.
// التشغيل: node test/compute-scope-cols.test.js
const H = require('./_evharness').boot('scopecols');
const K = require('../compute');

H.ins('operations', { code: 'OP-1', status: 'تم التسليم', date: '2026-12-01', client: 'CL-1' });
H.ins('operations', { code: 'OP-2', status: 'تم التسليم', date: '2026-12-02', client: 'CL-2' });

const grab = (fn) => { try { fn(); return null; } catch (e) { return e; } };

const e1 = grab(() => K.computeAll({ scope: { entity: 'operations', where: { foo: 'x' } } }));
H.ok('عمود مش موجود → ٤٠٠ مش ٥٠٠', !!e1 && e1.status === 400, e1 && (e1.status + ' · ' + e1.message));
H.ok('رسالة الخطأ بتسمّي العمود', !!e1 && /foo/.test(String(e1.message)), e1 && e1.message);

const e2 = grab(() => K.computeAll({ scope: { entity: 'operations', where: { '$$$': 'x' } } }));
H.ok('مفتاح مفيهوش حروف ولا أرقام → ٤٠٠ (مش تجاهل صامت)', !!e2 && e2.status === 400, e2 && (e2.status + ' · ' + e2.message));

const e3 = grab(() => K.computeAll({ scope: { entity: 'nope' } }));
H.ok('كيان غير معروف لسه بيرمي', !!e3, e3 && e3.message);

const ok = K.computeAll({ scope: { entity: 'operations', where: { code: 'OP-1' } } });
H.ok('عمود حقيقي لسه بيشتغل', !!ok && Array.isArray(ok.R.operations) && ok.R.operations.length === 1 && ok.R.operations[0].code === 'OP-1', ok && ok.R && ok.R.operations && ok.R.operations.length);

const okArr = K.computeAll({ scope: { entity: 'operations', where: { code: ['OP-1', 'OP-2'] }, limit: 10 } });
H.ok('IN على أكتر من قيمة لسه بيشتغل', !!okArr && okArr.R.operations.length === 2, okArr && okArr.R && okArr.R.operations && okArr.R.operations.length);

H.done();
