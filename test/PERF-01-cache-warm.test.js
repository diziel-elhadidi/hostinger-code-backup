'use strict';
// ============================================================================
// PERF-01 — كاش مُوسَّم بالنسخة + تسخين في الخلفية بعد كل كتابة (تصميم main ٣١ ديسمبر)
//
//   القاعدة الحاكمة: الرقم اللي بيطلع من الكاش **مطابق بالحرف** للي بيطلع من الحساب الطازج،
//   ومفيش قراءة بعد كتابة ترجع رقم قديم — أبدًا.
//
// التشغيل: node test/PERF-01-cache-warm.test.js
// ============================================================================
const H = require('./_evharness').boot('perf01warm');
const D = require('../db');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + l); };
const sleep = (n) => new Promise((r) => setTimeout(r, n));
const ms = async (fn) => { const t0 = process.hrtime.bigint(); const r = await fn(); return { ms: Number(process.hrtime.bigint() - t0) / 1e6, r }; };
const J = (s) => { try { return JSON.parse(String(s)); } catch (e) { return null; } };

(async () => {
  const u = H.user('perf.warm', 'admin', {});
  const ck = H.sess(u);
  const t = D.now();
  const opIns = D.db.prepare('INSERT INTO operations(code,status,start_date,c_rate,c_cur,approval,created_at) VALUES(?,?,?,?,?,?,?)');
  for (let i = 0; i < 400; i++) opIns.run('PW-' + i, 'في الطريق', t.slice(0, 10), 5000 + i, 'جنيه', 'معتمد', t);
  D.bump();

  console.log('== الكاش = الحساب الطازج، بالحرف ==');
  const fresh = await ms(() => H.call('GET', '/api/deficit', { cookie: ck }));   // بعد الكتابة: حساب كامل
  const cached = await ms(() => H.call('GET', '/api/deficit', { cookie: ck }));  // من الكاش
  ok(fresh.r.status === 200 && cached.r.status === 200, 'المسار بيرد ٢٠٠', fresh.r.status + '/' + cached.r.status);
  ok(String(fresh.r.body) === String(cached.r.body), 'رد الكاش مطابق بالحرف لرد الحساب الطازج', (fresh.r.body || '').length + ' بايت');
  ok(cached.ms < fresh.ms, 'الكاش أسرع من الحساب الطازج', fresh.ms.toFixed(1) + ' ⇒ ' + cached.ms.toFixed(1) + 'ms');
  console.log('   طازج ' + fresh.ms.toFixed(1) + 'ms · كاش ' + cached.ms.toFixed(1) + 'ms');

  console.log('== مفيش قراءة قديمة بعد كتابة ==');
  opIns.run('PW-NEW', 'في الطريق', t.slice(0, 10), 99999, 'جنيه', 'معتمد', t);
  D.bump();
  const immediate = J((await H.call('GET', '/api/deficit', { cookie: ck })).body);   // من غير أي انتظار
  const again = J((await H.call('GET', '/api/deficit', { cookie: ck })).body);
  ok(!!immediate, 'القراءة بعد الكتابة ردّت', JSON.stringify(immediate && Object.keys(immediate).slice(0, 6)));
  ok(JSON.stringify(immediate) === JSON.stringify(again), 'القراءة الفورية واللي بعدها نفس الرقم (مفيش رقم قديم عالق)', '');

  console.log('== التسخين بيخلّي أول طلب بعد الكتابة سريع ==');
  opIns.run('PW-WARM', 'في الطريق', t.slice(0, 10), 12000, 'جنيه', 'معتمد', t);
  D.bump();
  await sleep(400);                                            // التسخين بيشتغل في الخلفية
  const afterWarm = await ms(() => H.call('GET', '/api/deficit', { cookie: ck }));
  console.log('   بعد الكتابة والتسخين: ' + afterWarm.ms.toFixed(1) + 'ms');
  ok(afterWarm.ms < fresh.ms / 2, 'أول طلب بعد الكتابة بقى سريع (الكاش مسخَّن)', fresh.ms.toFixed(1) + ' ⇒ ' + afterWarm.ms.toFixed(1) + 'ms');
  const second = await H.call('GET', '/api/deficit', { cookie: ck });
  ok(String(afterWarm.r.body) === String(second.body), 'والرقم لسه مطابق للحساب من الكاش', '');

  console.log(fails ? 'PERF-01-CACHE: ' + fails + ' فاشل' : 'PERF-01-CACHE: كله ناجح · 0 فاشل');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); process.exit(1); });
