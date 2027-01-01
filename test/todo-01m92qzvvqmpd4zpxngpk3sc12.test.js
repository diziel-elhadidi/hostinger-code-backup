'use strict';
// ============================================================================
// test/todo-01m92qzvvqmpd4zpxngpk3sc12.test.js (٢٨ ديسمبر ٢٠٢٦ — بند ١٤ من قايمة محمد)
//   «الدليل العام تفاعلي للمستخدمين مع فيديوهات» — الجزئي كان: الدليل التفاعلي موجود
//   (tour.js + درج «دليل الخطوات») لكن **مفيش فيديو**.
//
//   اللي بيتبني هنا: الخطوة الواحدة بقى ليها فيديو شرح، ومصدره الإعدادات (guide_videos)
//   مش الكود — لأن مصدر الفيديوهات نفسه قرار محمد (يوتيوب ولا ملف مرفوع)، فالكود بيقبل الاتنين
//   وبيقيس النوع من الرابط. الفحص هنا سلوكي على المسار الحقيقي:
//     GET /api/guide            ← الخطوة بترجع video: null (مفيش رابط مزروع)
//     POST /api/guide/video     ← مدير النظام بس يحدد/يمسح الفيديو
//     GET /api/guide            ← الخطوة بترجع الفيديو بعد التحديد
//     GET /api/tour?tour=...    ← خطوة الجولة بترجع فيديوها كذلك
//     POST /api/guide/event     ← «video_played» حدث مقبول ومسجَّل
//   والفحوص اللي على الشيفرة نفسها معلّمة **بنيوي** صراحةً.
//   node test/todo-01m92qzvvqmpd4zpxngpk3sc12.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('guide-video');
const D = require('../db');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const stepOf = (g, id) => (g && Array.isArray(g.steps) ? g.steps.find((s) => s.id === id) : null);

(async () => {
  const opsUser = H.user('gv_ops', 'operations', {});
  const admUser = H.user('gv_admin', 'admin', {});
  const ckOps = H.sess(opsUser);
  const ckAdm = H.sess(admUser);

  // ١) خط الأساس: مفيش فيديو مزروع في الكود — الخطوة بترجع video: null
  const g0 = await H.call('GET', '/api/guide', { cookie: ckOps });
  ok(g0.status === 200, '١) الدليل بيرد ٢٠٠', g0.status + ' ' + String(g0.body).slice(0, 160));
  const j0 = g0.json || {};
  ok(Array.isArray(j0.steps) && j0.steps.length > 0, '١) الخطوات موجودة', (j0.steps || []).length);
  ok(j0.steps.every((s) => 'video' in s), '١) كل خطوة فيها حقل video (مش ناقص)', 'field');
  ok(j0.steps.every((s) => s.video == null), '١) ومفيش فيديو افتراضي — المصدر قرار محمد', JSON.stringify((j0.steps || []).slice(0, 2).map((s) => s.video)));

  // ٢) غير المدير مايحددش فيديو
  const rNo = await H.call('POST', '/api/guide/video', { cookie: ckOps, body: { step_id: 'o1', url: 'https://cdn.example.test/g/o1.mp4' } });
  ok(rNo.status === 403, '٢) موظف عادي: ٤٠٣ (تحديد الفيديو من صلاحية مدير النظام)', rNo.status);
  ok(!D.db.prepare("SELECT 1 x FROM settings WHERE k='guide_videos'").get(), '٢) ومفيش كتابة على الإعدادات', 'settings');

  // ٣) المدير يحدد فيديو لخطوة — ملف مباشر
  const rSet = await H.call('POST', '/api/guide/video', { cookie: ckAdm, body: { step_id: 'o1', url: 'https://cdn.example.test/guides/o1.mp4', title: 'شرح مراجعة الطلب', seconds: 95 } });
  ok(rSet.status === 200, '٣) التحديد ٢٠٠', rSet.status + ' ' + String(rSet.body).slice(0, 200));
  const vSet = (rSet.json || {}).video || {};
  ok(vSet.url === 'https://cdn.example.test/guides/o1.mp4', '٣) الرابط اتخزن زي ما هو', vSet.url);
  ok(vSet.kind === 'file', '٣) ملف مباشر => kind=file', vSet.kind);
  ok(vSet.seconds === 95, '٣) المدة اتخزنت', vSet.seconds);

  // ٤) الخطوة بقت جاية بالفيديو في رد الدليل الحقيقي
  const g1 = await H.call('GET', '/api/guide', { cookie: ckOps });
  const s1 = stepOf(g1.json || {}, 'o1');
  ok(!!s1, '٤) الخطوة o1 موجودة', 'step');
  ok(s1 && s1.video && s1.video.url === 'https://cdn.example.test/guides/o1.mp4', '٤) والخطوة بترجع فيديوها', JSON.stringify(s1 && s1.video));
  ok(s1 && s1.video.title === 'شرح مراجعة الطلب', '٤) وعنوان الفيديو', s1 && s1.video && s1.video.title);
  const other = (g1.json || {}).steps.filter((s) => s.id !== 'o1');
  ok(other.every((s) => s.video == null), '٤) باقي الخطوات لسه من غير فيديو', other.length);

  // ٥) يوتيوب/فيميو: نوعه embed مش ملف
  const rYt = await H.call('POST', '/api/guide/video', { cookie: ckAdm, body: { step_id: 'o2', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } });
  ok(rYt.status === 200 && (rYt.json || {}).video && rYt.json.video.kind === 'embed', '٥) يوتيوب => kind=embed', rYt.status + ' ' + JSON.stringify((rYt.json || {}).video));

  // ٦) رابط تنفيذي مرفوض، ومفيش كتابة
  const rJs = await H.call('POST', '/api/guide/video', { cookie: ckAdm, body: { step_id: 'o3', url: 'javascript:alert(1)' } });
  ok(rJs.status >= 400 && rJs.status < 500, '٦) javascript: مرفوض', rJs.status + ' ' + String(rJs.body).slice(0, 120));
  const g2 = await H.call('GET', '/api/guide', { cookie: ckOps });
  ok(!stepOf(g2.json || {}, 'o3').video, '٦) والخطوة o3 فضلت من غير فيديو', JSON.stringify(stepOf(g2.json || {}, 'o3').video));

  // ٧) خطوة مش موجودة => رفض واضح (مش كتابة عشوائية)
  const rBad = await H.call('POST', '/api/guide/video', { cookie: ckAdm, body: { step_id: 'nope-999', url: 'https://cdn.example.test/x.mp4' } });
  ok(rBad.status >= 400 && rBad.status < 500, '٧) خطوة غير موجودة => ٤xx', rBad.status);

  // ٨) المسح: رابط فاضي بيشيل الفيديو
  const rDel = await H.call('POST', '/api/guide/video', { cookie: ckAdm, body: { step_id: 'o1', url: '' } });
  ok(rDel.status === 200 && (rDel.json || {}).video === null, '٨) المسح ٢٠٠ و video=null', rDel.status + ' ' + JSON.stringify((rDel.json || {}).video));
  const g3 = await H.call('GET', '/api/guide', { cookie: ckOps });
  ok(!stepOf(g3.json || {}, 'o1').video, '٨) والخطوة o1 رجعت من غير فيديو', JSON.stringify(stepOf(g3.json || {}, 'o1').video));
  ok(!!stepOf(g3.json || {}, 'o2').video, '٨) والمسح مالمسش خطوة تانية (o2 لسه بفيديو)', JSON.stringify(stepOf(g3.json || {}, 'o2').video));

  // ٩) الجولة التفاعلية نفسها بقت بتحمل فيديو الخطوة
  const rTourSet = await H.call('POST', '/api/guide/video', { cookie: ckAdm, body: { media_id: 'tour:client.c2#0', url: 'https://cdn.example.test/guides/request-step0.mp4' } });
  ok(rTourSet.status === 200, '٩) تحديد فيديو لخطوة جولة ٢٠٠', rTourSet.status + ' ' + String(rTourSet.body).slice(0, 160));
  const ckClient = H.sess(H.user('gv_client', 'portal', { party: 'CL-GV', perms: JSON.stringify({ owner: true }) }));
  const gTour = await H.call('GET', '/api/tour?tour=client.c2', { cookie: ckClient, headers: { 'x-app-area': 'client' } });
  ok(gTour.status === 200, '٩) الجولة بترد ٢٠٠', gTour.status + ' ' + String(gTour.body).slice(0, 160));
  const tSteps = (gTour.json || {}).steps || [];
  ok(tSteps.length > 0 && 'video' in tSteps[0], '٩) خطوات الجولة فيها حقل video', tSteps.length);
  ok(tSteps[0] && tSteps[0].video && tSteps[0].video.url === 'https://cdn.example.test/guides/request-step0.mp4', '٩) وأول خطوة جاية بفيديوها', JSON.stringify(tSteps[0] && tSteps[0].video));
  ok(tSteps.slice(1).every((s) => s.video == null), '٩) وباقي الخطوات من غير فيديو', tSteps.length - 1);

  // ١٠) حدث المشاهدة مقبول ومسجَّل (وإلا المشاهدة مش بتتحسب)
  const rEv = await H.call('POST', '/api/guide/event', { cookie: ckOps, body: { event: 'video_played', step_id: 'o1', role: 'operations' } });
  ok(rEv.status === 200, '١٠) video_played مقبول', rEv.status + ' ' + String(rEv.body).slice(0, 160));
  ok(!!D.db.prepare("SELECT 1 x FROM guide_events WHERE event='video_played' AND step_id='o1'").get(), '١٠) والمشاهدة اتسجلت في guide_events', 'row');
  const rEvBad = await H.call('POST', '/api/guide/event', { cookie: ckOps, body: { event: 'video_hacked', step_id: 'o1' } });
  ok(rEvBad.status >= 400 && rEvBad.status < 500, '١٠) وحدث غريب مرفوض', rEvBad.status);

  // ١١) **بنيوي**: الشاشات بقت بتحط المشغّل فعلاً — مش مجرد حقل في الـAPI
  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const TOURJS = fs.readFileSync(path.join(__dirname, '..', 'public', 'tour.js'), 'utf8');
  ok(APP.indexOf('function guideVideo(') > -1, '١١) بنيوي: guideVideo موجودة في app.js', 'app.js');
  ok(/guideShot\(cur\),\s*\n\s*guideVideo\(cur\),/.test(APP), '١١) بنيوي: المشغّل متحطوط في درج الدليل بعد الصورة', 'drawer');
  ok(APP.indexOf("guideEvent('video_played'") > -1, '١١) بنيوي: تشغيل الفيديو بيسجل video_played', 'app.js');
  ok(TOURJS.indexOf('function vidBox(') > -1 && TOURJS.indexOf("track('video_played'") > -1, '١١) بنيوي: كارت الجولة بيعرض الفيديو ويسجل المشاهدة', 'public/tour.js');
  ok(TOURJS.indexOf("if (vb) c.appendChild(vb)") > -1, '١١) بنيوي: الكارت بيركّب المشغّل لما يكون فيه فيديو', 'public/tour.js');

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
