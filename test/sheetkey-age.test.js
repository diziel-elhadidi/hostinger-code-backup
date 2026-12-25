// بند SEC-FIXES (ج) — sheet-export.keyAge: آخر تدوير + العمر + stale عند ٩٠ يوم في /api/sheet-key. متحقق على برود 3c375fa7 كمان.
'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// test/sheetkey-age.test.js — عمر مفتاح تصدير الشيت (٢٢ ديسمبر ٢٠٢٦، أمر main):
// الشاشة لازم تعرف آخر تدوير وعمر المفتاح، وتنبّه لو عدّى ٩٠ يوم.
// التشغيل: node test/sheetkey-age.test.js
const H = require('./_evharness').boot('sheetkey');
const X = require('../sheet-export');
(async () => {
  const a0 = X.keyAge();
  H.ok('keyAge بترجّع الحقول', a0 && 'changed_at' in a0 && 'age_days' in a0 && 'stale' in a0, JSON.stringify(a0));
  H.ok('الحد ٩٠ يوم', a0.max_days === 90, String(a0.max_days));
  // مفيش تدوير مسجل → مش stale
  H.ok('من غير تدوير مسجل: مش stale', a0.stale === false, JSON.stringify(a0));
  // سجّل تدوير قديم ١٢٠ يوم
  const old = new Date(Date.now() - 120 * 864e5).toISOString().replace('T', ' ').slice(0, 19);
  H.db.prepare("INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)").run(old, 'qa', 'sheet_key_rotate', 'settings', '', '{}');
  const a1 = X.keyAge();
  H.ok('تدوير من ١٢٠ يوم → age_days ≥ ١١٩', a1.age_days >= 119, JSON.stringify(a1));
  H.ok('وتنبيه stale', a1.stale === true, JSON.stringify(a1));
  // ٢٢ ديسمبر ٢٠٢٦: قاعدة التيست مفيهاش حساب مالك، وisOwner فشل مقفول بالتصميم (9 ديسمبر) → 403 صح.
  // فالتيست بيعمل مالك حقيقي الأول، وبعدها المسار المفروض يرجّع ٢٠٠ — ده اللي بيختبر المسار مش بيكسره.
  H.ok('sheet-export بتصدّر keyAge (شجرة مدموجة نص-نص = 500 على الشاشة)', typeof X.keyAge === 'function');
  const own = 'elhadidi';
  H.db.prepare('INSERT OR REPLACE INTO owner_accounts(username) VALUES(?)').run(own);
  const ck = H.sess(H.user(own, 'admin', { email_verified: 1 }));
  const r = await H.call('GET', '/api/sheet-key', { cookie: ck });
  H.ok('GET sheet-key بيرجّع العمر', r.status === 200 && r.json && 'age_days' in r.json && 'stale' in r.json, r.status + ' ' + String(r.body).slice(0, 140));
  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
