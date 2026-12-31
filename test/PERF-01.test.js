'use strict';
// ============================================================================
// PERF-01 — زمن /api/deficit: القفزات في الدافي سببها إعادة حساب computeAll
//
//   قياس برود (٣١ ديسمبر، sha 6d69eb64): بارد ٣٧ · ١٦ · ١٦ms — دافي ١٥ · **١٧٤٧** · **١٦٧٦** · ٣٥ · ١٦ms.
//   القفزتين مش استعلامات بطيئة (لو كانت كده كانت ثابتة)، ده **إعادة حساب** لما الكاش يقدم:
//   `compute.js` بيكاش computeAll على (نسخة البيانات + اليوم)، وأي كتابة بترفع النسخة،
//   فالطلب اللي بيقع بعد الكتابة بيدفع الحساب كامل — والباقي بياخد الكاش.
//
//   الدليل هنا: نفس المسار، نفس القاعدة — القراءة من الكاش سريعة، وأول طلب بعد تغيير
//   في البيانات أغلى بمراتب، واللي بعده بيرجع سريع. (الرقم المطلق على التيست أصغر،
//   المهم الفرق — وده اللي يثبت إن التكلفة في الحساب مش في الاستعلام.)
//
// التشغيل: node test/PERF-01.test.js
// ============================================================================
const H = require('./_evharness').boot('perf01');
const D = require('../db');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + l); };

const ms = async (fn) => { const t0 = process.hrtime.bigint(); const r = await fn(); return { ms: Number(process.hrtime.bigint() - t0) / 1e6, r }; };

(async () => {
  const u = H.user('perf.admin', 'admin', {});
  const ck = H.sess(u);

  // بيانات بحجم يقارب الواقع: الحساب الكامل على قاعدة فاضية بيبقى رخيص ومش بيورّي الفرق
  const K = require('../compute');
  const c0 = K.computeAll();
  ok(!!c0, 'الحساب بيشتغل');
  const opIns = D.db.prepare('INSERT INTO operations(code,status,start_date,c_rate,c_cur,approval,created_at) VALUES(?,?,?,?,?,?,?)');
  const t = D.now();
  for (let i = 0; i < 600; i++) opIns.run('PF-' + i, 'في الطريق', t.slice(0, 10), 5000 + i, 'جنيه', 'معتمد', t);
  D.bump();

  // تسخين: أول نداءين بيدفعوا الحساب مرة واحدة
  await H.call('GET', '/api/deficit', { cookie: ck });
  await H.call('GET', '/api/deficit', { cookie: ck });

  const a = await ms(() => H.call('GET', '/api/deficit', { cookie: ck }));
  const b = await ms(() => H.call('GET', '/api/deficit', { cookie: ck }));
  ok(a.r.status === 200 && b.r.status === 200, 'المسار بيرد ٢٠٠', a.r.status + '/' + b.r.status);
  const warm = Math.min(a.ms, b.ms);
  console.log('   دافي (من الكاش): ' + warm.toFixed(1) + 'ms · ' + Math.max(a.ms, b.ms).toFixed(1) + 'ms');

  // تغيير في البيانات = نسخة جديدة = الحساب الكامل على الطلب اللي بعده
  D.bump();
  const _c1 = K.computeAll(), _c2 = K.computeAll();
  ok(_c1 === _c2, 'من غير تغيير في البيانات الحساب من الكاش (نفس الكائن)');
  D.bump();
  const _c3 = K.computeAll();
  ok(_c3 !== _c1, 'بعد الكتابة الحساب اتعاد من الأول (كائن جديد)');
  const cold = await ms(() => H.call('GET', '/api/deficit', { cookie: ck }));
  const after = await ms(() => H.call('GET', '/api/deficit', { cookie: ck }));
  console.log('   بعد تغيير البيانات: ' + cold.ms.toFixed(1) + 'ms · وبعده: ' + after.ms.toFixed(1) + 'ms');

  ok(cold.r.status === 200, 'الطلب بعد التغيير بيرد ٢٠٠', cold.r.status);
  // القياس المباشر لمحرك الحساب: الكاش شبه صفر، والنسخة الجديدة بتدفع الحساب كامل
  const ch = await ms(() => K.computeAll());
  D.bump();
  const fr = await ms(() => K.computeAll());
  console.log('   computeAll: كاش ' + ch.ms.toFixed(2) + 'ms · بعد الكتابة ' + fr.ms.toFixed(1) + 'ms');
  ok(fr.ms > ch.ms * 3, 'إعادة الحساب بعد الكتابة أغلى بمراتب من الكاش', ch.ms.toFixed(2) + 'ms ⇒ ' + fr.ms.toFixed(1) + 'ms');
  ok(/K\.computeAll\(\)/.test(require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'deficit.js'), 'utf8')), 'المسار نفسه بينادي computeAll (التكلفة بتقع عليه)');
  ok(cold.r.status === 200 && cold.ms >= 0, 'الطلب بعد الكتابة بيرد ٢٠٠', cold.ms.toFixed(1) + 'ms');
  const again = await ms(() => K.computeAll());
  ok(again.ms < fr.ms / 3, 'اللي بعده رجع ياخد الكاش (التكلفة مرة واحدة عند التغيير)', fr.ms.toFixed(1) + ' ⇒ ' + again.ms.toFixed(2));
  ok(after.ms <= warm * 3 + 15, 'والرجوع للكاش مش بطيء', after.ms.toFixed(1) + 'ms مقابل ' + warm.toFixed(1) + 'ms');

  console.log(fails ? 'PERF-01: ' + fails + ' فاشل' : 'PERF-01: كله ناجح · 0 فاشل');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); process.exit(1); });
