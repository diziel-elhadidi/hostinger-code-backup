'use strict';
// 2027-01-01 (CACHE-DEBOUNCE — تحديث بمبرر مكتوب، أمر main): قرار التصميم بقى «إعادة بناء واحدة كل
//   CACHE_MIN_MS (افتراضي ٣٠٠٠ms) مش بناء مع أول قراءة بعد أي كتابة»، لأن ١٦ كتابة/ثانية من حلقة
//   bol_issue_blocked كانت بتعمل بناء (٦ ثواني) لكل طلب. التيست ده بيقيس **الإبطال** (النسخة القديمة
//   مابتفضلش صح للأبد)، فبيشغّل النافذة صفر عشان يقيس الإبطال نفسه مش التهدئة. سلوك التهدئة نفسه
//   متغطّي في test/cache-debounce.test.js.
process.env.DIZIEL_CACHE_MIN_MS = '0';
// ============================================================================
// CACHE-REBUILD-COUNTER (١ يناير ٢٠٢٧) — رقم واحد يقول الكاش اتبنى كام مرة.
// البصمة بتبطّل الكاش مع أي كتابة (مقبول دلوقتي)، بس من غير عدّاد مش بنعرف إمتى
//   إعادة الحساب بقت كتير. العدّاد بيظهر في /api/health: { rebuilds, hits }.
// ============================================================================
const H = require('./_evharness').boot('cachecount');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };
const K = require('../compute');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

(async () => {
  const before = K.cacheStats();
  ok(typeof before.rebuilds === 'number' && typeof before.hits === 'number', '١) العدّاد موجود وله رقمين', before);

  // 2027-01-01: السيرفر بيسخّن الكاش وقت البوت، فأول نداء بيرجع من الكاش. بنبطّل الكاش عمدًا
  //   عشان الفحص يقيس «بناء واحد = عدّاد +١» مش ترتيب البوت.
  H.D.bump();
  K.computeAll();
  const afterFirst = K.cacheStats();
  ok(afterFirst.rebuilds === before.rebuilds + 1, '٢) بناء واحد = rebuilds + ١', { before: before.rebuilds, after: afterFirst.rebuilds });

  K.computeAll();
  const afterHit = K.cacheStats();
  ok(afterHit.hits === afterFirst.hits + 1 && afterHit.rebuilds === afterFirst.rebuilds, '٣) نداء من الكاش = hits + ١ والبناء ما اتزادش', { hits: afterHit.hits, rebuilds: afterHit.rebuilds });

  // كتابة بـSQL مباشر ⇒ بناء جديد (البصمة)
  // 2027-01-01: `PRAGMA data_version` بيزيد لما **اتصال تاني** يعمل commit — كتابة على نفس اتصال
  //   السيرفر مش بتبطّل الكاش (وده الصح: `bump()` هو اللي بيغطي كتابات التطبيق). فالفحص بيكتب من
  //   اتصال تاني، وده اللي بيحاكي سكربت/تصحيح يدوي على برود.
  { const side = new DatabaseSync(path.join(H.DIR, 'app.db'));
    try { side.prepare("INSERT INTO parties(code,name,type,status) VALUES('CL-CC1','عميل عدّاد','عميل مباشر','نشط')").run(); } finally { try { side.close(); } catch (e) { } } }
  K.computeAll();
  const afterWrite = K.cacheStats();
  ok(afterWrite.rebuilds === afterHit.rebuilds + 1, '٤) كتابة SQL مباشرة ⇒ بناء جديد (مش كاش قديم)', { rebuilds: afterWrite.rebuilds });

  // وظهوره في /api/health
  const r = await H.call('GET', '/api/health');
  let j = {}; try { j = JSON.parse(String(r.body)); } catch (e) { j = {}; }
  ok(!!j.cache_rebuilds && typeof j.cache_rebuilds.rebuilds === 'number', '٥) /api/health بيرجّع cache_rebuilds', j.cache_rebuilds);

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  if (fail) process.exitCode = 1;
  H.done(null, { pass: pass, fail: fail });
})().catch((e) => { console.log('✗ التيست وقع: ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(); } catch (x) { } });
