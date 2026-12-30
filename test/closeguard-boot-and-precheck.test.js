
'use strict';
// ============================================================================
// test/closeguard-boot-and-precheck.test.js - CLOSE-GUARD-BOOT
//   العيب: قاعدة «مفيش بند يتقفل من غير لقطة شاشة» كانت triggers على مستوى القاعدة،
//   وبيتفعّلها بس سكربت يدوي (scripts/close-guard-apply.js) — يعني على برود ممكن
//   تكون مش مفعّلة خالص. و canClose (الفحص المسبق) كان صفر نداءات.
//   الإصلاح: البوت بيعمل install وقت التحميل، ومسار تعديل البند بيفحص بـcanClose
//   فبيرجّع رسالة عربية واضحة بدل خطأ SQL خام.
//   node test/closeguard-boot-and-precheck.test.js
// ============================================================================
const H = require('./_evharness').boot('closeguardboot');
const D = H.D;
const CG = require('../closeguard');

H.ok('١) الـtriggers موجودة على القاعدة بعد تحميل السيرفر', CG.installed(D.db) >= 4, 'عدد: ' + CG.installed(D.db));

(async () => {
  const uid = H.user('rev-close', 'admin');
  const ck = H.sess(uid);
  H.ins('tasks', { code: 'TSK-CG-1', title: 'بند اختبار الإقفال', status: 'قيد التنفيذ', proof_kind: 'none', assignee: 'rev-close' });

  const r1 = await H.call('POST', '/api/tasks/TSK-CG-1/edit', { cookie: ck, body: { field: 'status', value: CG.CLOSED_STATUS } });
  const body1 = (r1.json && (r1.json.error || r1.json.message)) || '';
  H.ok('٢) إغلاق بلا إثبات مرفوض', r1.status === 400, r1.status + ' ' + String(body1).slice(0, 120));
  H.ok('٢) الرسالة عربية وواضحة (مش خطأ SQL)', /مفيش إغلاق|لقطة شاشة|دليل/.test(String(body1)), String(body1).slice(0, 140));
  H.ok('٢) وحالة البند ما اتغيّرتش', String((D.db.prepare('SELECT status FROM tasks WHERE code=?').get('TSK-CG-1') || {}).status) === 'قيد التنفيذ', 'الحالة اتغيّرت');

  H.ins('task_proofs', { task_code: 'TSK-CG-1', kind: 'file', ref: 'shot.png', note: 'لقطة', at: D.now() });
  const chk = CG.canClose(D.db, 'TSK-CG-1');
  H.ok('٣) canClose بتوافق بعد الإثبات', !!(chk && chk.ok === true), JSON.stringify(chk).slice(0, 140));
  const r2 = await H.call('POST', '/api/tasks/TSK-CG-1/edit', { cookie: ck, body: { field: 'status', value: CG.CLOSED_STATUS } });
  H.ok('٣) إغلاق بإثبات مقبول', r2.status === 200, r2.status + ' ' + JSON.stringify(r2.json || {}).slice(0, 140));

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); process.exit(1); });
