'use strict';
// ============================================================================
// الترجمة — الـ٧ نصوص اللي بتتولد على السيرفر: لازم الإنجليزي يوصل للمستلم
//   node test/i18n-server-notify-en-1231.test.js
// الفحص بيتكلم مع notify الحقيقي وقاعدة بيانات حقيقية (drill) — مش grep.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

const DIR = require('./_drill').mk('srvnotif-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), new Date().toISOString());
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.ADMIN_PASSWORD = 'Srv!notif1234'; process.env.FEATURE_2FA = '0';

const D = require('../db');
const NT = require('../notify');

const u = (() => {
  try {
    const row = D.db.prepare('SELECT id FROM users LIMIT 1').get();
    if (row) return row;
    D.db.prepare('INSERT INTO users(username,name,role,salt,hash,created_at) VALUES(?,?,?,?,?,?)')
      .run('notif-en-test', 'مستلم اختبار', 'admin', 'x', 'x', new Date().toISOString());
    return D.db.prepare('SELECT id FROM users LIMIT 1').get();
  } catch (e) { return null; }
})();
ok(!!u, 'فيه مستخدم في قاعدة الاختبار', u);

if (u) {
  const n = NT.notify([u.id], {
    title: 'إيقاف سواق عليه رحلة جارية', title_en: 'Driver suspended with a trip in progress',
    body: 'سيد اتوقف وفيه ٢ رحلة مفتوحة — السبب: مخالفة', body_en: 'Sayed was suspended with 2 open trips — reason: violation',
    tag: 'srv-notif-en-test', type: 'trip',
  });
  ok(n >= 1, 'الإشعار اتسجل', n);
  const row = D.db.prepare("SELECT * FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1").get(u.id);
  ok(!!row, 'الصف موجود');
  if (row) {
    ok(row.title_en === 'Driver suspended with a trip in progress', 'العنوان الإنجليزي اتخزن زي ما اتبعت', row.title_en);
    ok(row.body_en === 'Sayed was suspended with 2 open trips — reason: violation', 'المتن الإنجليزي اتخزن زي ما اتبعت', row.body_en);
    ok(row.title === 'إيقاف سواق عليه رحلة جارية', 'العنوان العربي فضل عربي (التخزين دايمًا عربي)', row.title);
  }

  // بلا *_en: لازم يفضل يشتغل (المسار القديم) وميتكسرش
  const n2 = NT.notify([u.id], { title: 'إشعار من غير إنجليزي', body: 'نص', tag: 'srv-notif-en-test2', type: 'trip' });
  ok(n2 >= 1, 'إشعار من غير نسخة إنجليزية لسه بيتبعت', n2);
}

fs.rmSync(DIR, { recursive: true, force: true });
console.log((fail ? 'FAILED' : 'OK') + ' — ' + pass + ' ناجح / ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
