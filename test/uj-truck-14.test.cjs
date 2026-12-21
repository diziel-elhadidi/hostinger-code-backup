'use strict';
// UJ-TRUCK-14 — تسجيل «تحرك للحميل»: زر في شاشة النقلة، مرحلة ٥ في سجل الرحلة.
const H = require('./_ujops');
const { D } = H.boot('truck14');
const S = require('../stages');
const t = H.harness();

const s = H.seed(D);

console.log('== المرحلة في سجل الرحلة ==');
t.ok('المرحلة رقمها ٥', S.NUM.MOVE_LOAD === 5);
t.ok('اسمها «تحرك للحميل»', S.NAMES[5] === 'تحرك للتحميل', S.NAMES[5]);
t.ok('قبلها الإسناد (٤)', S.PREV[5] === 4, String(S.PREV[5]));
t.ok('المكتب هو اللي بيسجلها', (S.OFFICE_STAGES || []).includes(5));

console.log('== التسجيل الفعلي ==');
t.ok('قبل التسجيل: المرحلة مش موجودة', S.has(s.op, 5) === false);
S.rec(s.op, 5, { user: 'ops1', role: 'operations' });
const ev = D.db.prepare('SELECT * FROM op_stage_events WHERE op=? AND stage=5 AND COALESCE(void,0)=0').get(s.op);
t.ok('حدث المرحلة ٥ اتكتب في op_stage_events', !!ev);
t.ok('الحدث مسجل باسم الموظف ووقته', ev.by_user === 'ops1' && !!ev.event_at);
t.ok('has() بقت شايفة المرحلة', S.has(s.op, 5) === true);
const v = S.view(s.op);
t.ok('شاشة النقلة بتعرض المرحلة ٥ في سجلها', !!(v && JSON.stringify(v).includes('"stage":5')), JSON.stringify(v).slice(0, 200));

console.log('== الزر في الشاشة والمسار ==');
const app = H.read('public/app.js');
const stg = H.read('stages.js');
t.ok('مسار تسجيل المراحل موجود (POST op-stages)', /p\[0\] === 'op-stages'/.test(stg));
t.ok('مسار جاهزية التحرك بيرجّع can_move', /move-ready/.test(stg) && /can_move/.test(H.read('movegate.js')));
t.ok('الشاشة بتعرض زر «تحرك للحميل» من أسماء المراحل', /move-ready|can_move|تحرك للحميل/.test(app));

t.done();
