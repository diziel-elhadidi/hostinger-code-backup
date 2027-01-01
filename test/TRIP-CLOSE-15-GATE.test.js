'use strict';
// ============================================================================
// test/TRIP-CLOSE-15-GATE.test.js — ٢ يناير ٢٠٢٧
//   (٤) إغلاق النقلة: إجراء المكتب بعد التسليم. الحارس ده بيثبّت إن البوابة **بتشرح** اللي ناقص قبل الضغط
//   (نفس نقطة القراءة اللي شاشة الأوبريشن بتستعملها): المرحلة السابقة + إثبات التسليم (صورة + توقيع).
//   ومفيش إغلاق من غيرهم. والشاشة بتسمّي زرار المرحلة ١٥ «إغلاق النقلة».
//   التشغيل: node test/TRIP-CLOSE-15-GATE.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const H = require('./_evharness').boot('close15t');
H.ins('users', { id: 981, username: 'qa.close', name: 'أوبريشن', role: 'operations', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1 });
H.ins('operations', { code: 'OP-CLOSE-1', status: 'تم التسليم', start_date: '2027-01-02', approval: 'معتمد', client_ok: 'موافق' });
const c = H.sess(981);

(async () => {
  const r = await H.call('GET', '/api/op-stages/OP-CLOSE-1/gate?stage=15', { cookie: c });
  const j = r.json || {};
  H.ok('١) بوابة الإغلاق بترجع وصف شروط (مش رفض أعمى)', r.status === 200 && Array.isArray(j.conditions), 'status ' + r.status);
  H.ok('٢) الإغلاق مقفول دلوقتي (can_move=false)', j.can_move === false, j.can_move);
  const all = (j.conditions || []).map((x) => String(x.why || '') + ' ' + String(x.label || '')).join(' | ');
  H.ok('٣) وبيقول إن المرحلة السابقة (تحصيل) ناقصة', /تحصيل/.test(all), all.slice(0, 200));
  H.ok('٤) وبيقول إن إثبات التسليم (POD + توقيع) ناقص', /إثبات تسليم|POD|توقيع/.test(all), all.slice(0, 300));
  H.ok('٥) وكل شرط ناقص معاه سبب مكتوب', (j.conditions || []).filter((x) => !x.ok).every((x) => String(x.why || '').trim().length > 5), (j.conditions || []).filter((x) => !x.ok).map((x) => [x.key, x.why]));
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  H.ok('٦) والشاشة بتسمّي زرار المرحلة ١٥ «إغلاق النقلة»', /n === 15 \? 'إغلاق النقلة'/.test(src), 'label');
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
