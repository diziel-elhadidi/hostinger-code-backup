'use strict';
// test/stage-event-recv-name-0102.test.js — RECV-NAME-ON-STAGE-EVENT
// قرار محمد ٢ يناير ٢٠٢٧ (عبر main): «تم التسليم» على مسار الأحداث الجديد لازم إقرار استلام المستلم —
//   المسار القديم driver/status كان بيفرضه (driver.js:275/347) والجديد لأ. الفحص هنا يثبت:
//   ١) unload_end من غير اسم ⇒ 400 وكود RECV_NAME_REQUIRED، ومفيش حدث اتسجل.
//   ٢) unload_end باسم ⇒ بوابة الاسم عدّت (مش بيرجع RECV_NAME_REQUIRED) والاسم اتخزن في operations.recv_name.
//   ٣) أي مرحلة تانية (load_end) مش بتتطلب اسم مستلم.
const H = require('./_evharness').boot('recvname');
const DSE = require('../driver-stage-events');

let pass = 0, fail = 0;
const _ok0 = H.ok.bind(H);
const ok = (c, l, x) => { if (c) pass++; else fail++; _ok0(c, 'RECV-NAME-ON-STAGE-EVENT: ' + l, x); };

H.ins('operations', { code: 'OP-RN-1', status: 'جاري التنفيذ' });
H.ins('operations', { code: 'OP-RN-2', status: 'جاري التنفيذ' });

const base = (code, stage, extra) => Object.assign({
  client_event_id: 'ce-' + code + '-' + stage + '-' + Math.random().toString(36).slice(2),
  trip_code: code, stage: stage, kind: 'stage', action: 'ok',
  captured_at: new Date().toISOString()
}, extra || {});

// ١) من غير اسم
const r1 = DSE.handleStageEvent(H.db, base('OP-RN-1', 'unload_end'), {});
ok(r1 && r1.status === 400, '١) unload_end من غير اسم ⇒ 400', JSON.stringify(r1).slice(0, 120));
ok(r1 && r1.json && r1.json.code === 'RECV_NAME_REQUIRED', '٢) الكود RECV_NAME_REQUIRED', r1 && r1.json && r1.json.code);
ok(r1 && r1.json && /اسم المستلم/.test(String(r1.json.error || '')), '٣) رسالة عربية واضحة', r1 && r1.json && r1.json.error);
const ev1 = H.db.prepare("SELECT count(*) n FROM driver_stage_events WHERE trip_code='OP-RN-1'").get() || { n: 0 };
ok(Number(ev1.n) === 0, '٤) مفيش حدث اتسجل للنقلة', ev1.n);
const op1 = H.db.prepare("SELECT recv_name FROM operations WHERE code='OP-RN-1'").get() || {};
ok(!String(op1.recv_name || '').trim(), '٥) recv_name فضل فاضي', op1.recv_name);

// ٢) باسم — بوابة الاسم بتعدي (الرفض اللي بعدها بيبقى الصور/الميزان، مش الاسم)
const r2 = DSE.handleStageEvent(H.db, base('OP-RN-2', 'unload_end', { recv_name: 'أحمد محمود' }), {});
const code2 = r2 && r2.json && r2.json.code;
ok(code2 !== 'RECV_NAME_REQUIRED', '٦) باسم ⇒ مش بيرجع RECV_NAME_REQUIRED', code2 || ('status ' + (r2 && r2.status)));
const op2 = H.db.prepare("SELECT recv_name FROM operations WHERE code='OP-RN-2'").get() || {};
ok(String(op2.recv_name || '') === 'أحمد محمود', '٧) الاسم اتخزن في operations.recv_name', op2.recv_name);

// ٣) مرحلة تانية مابتتطلبش اسم
const r3 = DSE.handleStageEvent(H.db, base('OP-RN-1', 'load_end'), {});
ok(!(r3 && r3.json && r3.json.code === 'RECV_NAME_REQUIRED'), '٨) load_end مش بيتطلب اسم مستلم', r3 && r3.json && r3.json.code);

// ٤) المصدر: الشرط على unload_end بس، ومربوط بـoperations.recv_name
const _src = require('fs').readFileSync(require('path').join(__dirname, '..', 'driver-stage-events.js'), 'utf8');
ok(/stage === 'unload_end'[\s\S]{0,900}RECV_NAME_REQUIRED/.test(_src), '٩) الشرط داخل فرع unload_end في المصدر');
ok(/storeSignature/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'driver.js'), 'utf8')), '١٠) driver.js بيبعت storeSignature للتوقيع');

console.log('');
console.log('== RECV-NAME-ON-STAGE-EVENT: ' + pass + ' نجح · ' + fail + ' فشل');
if (fail) process.exit(1);
