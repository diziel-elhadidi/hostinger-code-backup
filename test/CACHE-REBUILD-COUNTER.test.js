'use strict';
// ============================================================================
// CACHE-REBUILD-COUNTER (١ يناير ٢٠٢٧) — رقم واحد يقول الكاش اتبنى كام مرة.
// البصمة بتبطّل الكاش مع أي كتابة (مقبول دلوقتي)، بس من غير عدّاد مش بنعرف إمتى
//   إعادة الحساب بقت كتير. العدّاد بيظهر في /api/health: { rebuilds, hits }.
// ============================================================================
// تحديث ١ يناير ٢٠٢٧ (مبرر مكتوب): بعد ما التبطيل بقى `PRAGMA data_version` بدل بصمة الملف،
//   كتابة من **نفس** اتصال التطبيق مابقتش تبطّل الكاش (ده التصميم، ومنعًا للحلقة: poll ⇒ كتابة إشعار
//   ⇒ إعادة بناء كل قراءة). فالتيست بقى بيقيس: bump ⇒ بناء · اتصال تاني ⇒ بناء · نفس الاتصال ⇒ مفيش بناء.
// ============================================================================
const H = require('./_evharness').boot('cachecount');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };
const K = require('../compute');
const D = H.D;

(async () => {
  const before = K.cacheStats();
  ok(typeof before.rebuilds === 'number' && typeof before.hits === 'number', '١) العدّاد موجود وله رقمين', before);

  // ٢) إبطال من التطبيق (bump) ⇒ بناء واحد
  D.bump();
  const b0 = K.cacheStats().rebuilds;
  K.computeAll();
  ok(K.cacheStats().rebuilds === b0 + 1, '٢) bump + computeAll = rebuilds + ١', { before: b0, after: K.cacheStats().rebuilds });

  // ٣) نداء تاني ⇒ هيت مش بناء
  const h0 = K.cacheStats().hits, r0 = K.cacheStats().rebuilds;
  K.computeAll();
  ok(K.cacheStats().hits === h0 + 1 && K.cacheStats().rebuilds === r0, '٣) نداء من الكاش = hits + ١ والبناء ما اتزادش', K.cacheStats());

  // ٤) كتابة من **اتصال تاني** (سكربت/تصحيح يدوي) ⇒ بناء جديد — ده سبب الإصلاح
  {
    const { DatabaseSync } = require('node:sqlite');
    const other = new DatabaseSync(require('node:path').join(H.DIR, 'app.db'));
    other.prepare("INSERT INTO parties(code,name,type,status) VALUES('CL-CC1','عميل عدّاد','عميل مباشر','نشط')").run();
    other.close();
    const rb = K.cacheStats().rebuilds;
    K.computeAll();
    ok(K.cacheStats().rebuilds === rb + 1, '٤) كتابة من اتصال تاني ⇒ بناء جديد', { before: rb, after: K.cacheStats().rebuilds });
  }

  // ٥) كتابة من **نفس** اتصال التطبيق (إشعارات/سجل) ⇒ **مفيش** بناء — منع الحلقة
  {
    const rb = K.cacheStats().rebuilds;
    H.db.prepare("INSERT INTO notifications(user_id,title,body,at,kind) VALUES(?,?,?,?,?)").run(1, 'x', 'y', Date.now(), 'info');
    K.computeAll();
    ok(K.cacheStats().rebuilds === rb, '٥) كتابة إشعارات من نفس الاتصال مابتبطّلش الكاش (مفيش حلقة)', { before: rb, after: K.cacheStats().rebuilds });
  }

  // ٦) ظهوره في /api/health
  const r = await H.call('GET', '/api/health');
  let j = {}; try { j = JSON.parse(String(r.body)); } catch (e) { j = {}; }
  ok(!!j.cache_rebuilds && typeof j.cache_rebuilds.rebuilds === 'number', '٦) /api/health بيرجّع cache_rebuilds', j.cache_rebuilds);

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  if (fail) process.exitCode = 1;
  H.done(null, { pass: pass, fail: fail });
})().catch((e) => { console.log('✗ التيست وقع: ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(); } catch (x) { } });
