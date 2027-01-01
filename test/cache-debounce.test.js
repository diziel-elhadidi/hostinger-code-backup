'use strict';
// ============================================================================
// CACHE-DEBOUNCE — «إعادة البناء بعد هدوء، مش مع أول قراءة» (١ يناير ٢٠٢٧، أمر main)
//
// العيب اللي اتقاس على التيست: ١٦ كتابة/ثانية من حلقة `bol_issue_blocked`، كل صف commit
//   بيغيّر `PRAGMA data_version` ⇒ الكاش يسقط ⇒ `computeAll` (٦ ثواني) مع الطلب اللي بعده
//   ⇒ الطلبات تتراكم ⇒ timeout ⇒ العميل يعيد ⇒ كتابة جديدة. حلقة بتغذّي نفسها.
//
// القرار: `CACHE_MIN_MS` (DIZIEL_CACHE_MIN_MS، افتراضي ٣٠٠٠ms) — جوه النافذة بنخدم النسخة
//   القديمة **السليمة** (مش بيانات مخلوطة: البناء ذرّي، النسخة القديمة متسقة) والبناء بيحصل
//   على أول قراءة بعد النافذة. الرقم ظاهر في /api/health: cache_rebuilds.deferred / .last_ms.
//
// التيست بيشغّل النافذة ٢٥٠ms عشان يقيسها في زمن معقول، وبيقيس السلوك مش شكل الكود.
// ============================================================================
process.env.DIZIEL_CACHE_MIN_MS = '250';
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const H = require('./_evharness').boot('cachedeb');
const K = require('../compute');
const D = H.D;
const sleep = (n) => new Promise((s) => setTimeout(s, n));

(async () => {
  const st0 = K.cacheStats();
  H.ok('النافذة مضبوطة من البيئة', st0.min_gap_ms === 250, st0.min_gap_ms);

  // بناء أول (ساخن)
  D.bump(); K.computeAll();
  const base = K.cacheStats();
  H.ok('البناء الأول اتسجّل مع زمنه', base.rebuilds >= 1 && base.last_ms >= 0, { rebuilds: base.rebuilds, last_ms: base.last_ms });

  // ---------- ١) كتابة خارجية + قراءة فورية ⇒ مفيش بناء ----------
  const side = new DatabaseSync(path.join(H.DIR, 'app.db'));
  const writeSide = (i) => { try { side.prepare("INSERT INTO parties(code,name,type,status) VALUES(?,'عميل تهدئة','عميل مباشر','نشط')").run('CL-DB-' + i); } catch (e) { } };

  const beforeObj = K.computeAll();
  writeSide(1);
  // القياس معزول: نقرا العدّاد **قبل** القراءة اللي بنقيسها بالظبط.
  //   قبل كده كان بيقارن بـ`base.deferred` اللي اتاخد قبل قراءة `beforeObj` كمان،
  //   فالفرق كان بيطلع ٢–٣ ويبان فشل وهو مش فشل. المعيار: قراءة واحدة = +١ بالظبط، مش «>=».
  const d0 = K.cacheStats().deferred;
  const served = K.computeAll();
  const after1 = K.cacheStats();
  H.ok('١) كتابة خارجية + قراءة فورية ⇒ نفس النسخة القديمة (مفيش بناء)', served === beforeObj && after1.rebuilds === base.rebuilds, { rebuilds: after1.rebuilds, deferred: after1.deferred });
  H.ok('١ب) والقراءة اتحسبت مؤجَّلة (deferred +١ بالظبط)', after1.deferred === d0 + 1, { before: d0, after: after1.deferred });

  // ---------- ٢) عاصفة: ١٠ كتابات في النافذة ⇒ صفر بناء ----------
  for (let i = 2; i <= 11; i++) { writeSide(i); K.computeAll(); }
  const storm = K.cacheStats();
  H.ok('٢) ١٠ كتابات جوه النافذة ⇒ rebuilds مالمسش (العاصفة وقفت)', storm.rebuilds === base.rebuilds, { rebuilds: storm.rebuilds, deferred: storm.deferred });
  H.ok('٢ب) وكل قراءة اتحسبت مؤجَّلة مش بناء', storm.deferred === after1.deferred + 10, { deferred: storm.deferred });

  // ---------- ٣) بعد النافذة ⇒ بناء واحد ----------
  await sleep(320);
  const fresh = K.computeAll();
  const afterWindow = K.cacheStats();
  H.ok('٣) بعد النافذة ⇒ بناء جديد واحد', afterWindow.rebuilds === base.rebuilds + 1, { rebuilds: afterWindow.rebuilds });
  H.ok('٣ب) والنسخة الجديدة مختلفة عن القديمة', fresh !== served);

  // ---------- ٤) والنسخة الجديدة فيها الكتابة اللي حصلت ----------
  const got = (fresh.maps && fresh.maps.par && fresh.maps.par.get('CL-DB-1')) || null;
  H.ok('٤) البناء الجديد شاف الصفوف اللي اتكتبت جوه النافذة', !!got, got ? got.name : 'مش موجود');
  try { side.close(); } catch (e) { }

  // ---------- ٥) APP-WRITE-IMMEDIATE: كتابة التطبيق (bump) ⇒ إبطال فوري، مش تأجيل ----------
  // القرار (١ يناير ٢٠٢٧، أمر main): التأجيل للكتابة **الخارجية** بس. كتابة التطبيق نفسها لازم
  // تبان في القراءة اللي بعدها — وإلا العميل بيعمل طلب ويقرا بعده فيشوف «مفيش طلبات».
  const b0 = K.cacheStats();
  H.ins('parties', { code: 'CL-APP-1', name: 'عميل التطبيق', type: 'عميل مباشر', status: 'نشط' });   // ins بينادي D.bump()
  const nowObj = K.computeAll();
  const b1 = K.cacheStats();
  H.ok('٥) كتابة من التطبيق ⇒ بناء فوري (مش مؤجَّل)', b1.rebuilds === b0.rebuilds + 1 && b1.deferred === b0.deferred, { rebuilds: b1.rebuilds, deferred: b1.deferred });
  H.ok('٥ب) والقراءة الفورية شافت الصف الجديد', !!(nowObj.maps && nowObj.maps.par && nowObj.maps.par.get('CL-APP-1')), 'مش موجود');

  // (مسار الكتابة الخارجية متغطّي فوق في الفحوص ١-٣: ١٠ كتابات جوه النافذة ⇒ صفر بناء.)

  H.done(null, { pass: H.T.pass, fail: H.T.fail.length });
})().catch((e) => { console.log('✗ التيست وقع: ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(); } catch (x) { } });
