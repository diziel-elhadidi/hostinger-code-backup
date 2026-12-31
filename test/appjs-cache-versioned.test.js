'use strict';
// test/appjs-cache-versioned.test.js — APPJS-CACHE-RULE-MISS
//
// المقيس على برود (٢٣ ديسمبر ٢٠٢٦، curl مباشر):
//   /app.81cab6170e.js?v=…  → public, max-age=31536000, immutable   · 574,417 بايت br
//   /app.js?v=81cab6170e    → no-cache, must-revalidate, max-age=0  · 623,566 بايت br كل مرة
// يعني النسخة المفلترة كانت بتتكاش صح، والاسم المجرد + البصمة لأ — رغم إن الـ?v بصمة محتوى.
//
// الحارس ده بيختبر الطبقتين:
//   ١) طبقة Node: assetcache.forPath — القرار نفسه، ويستخدمه server.js.
//   ٢) طبقة السيرفر الاستاتيكي: public/.htaccess — لازم يفرّق بين طلب فيه بصمة وطلب من غيرها،
//      وإلا LiteSpeed بيخدم الملف بنفسه (زي ما حصل على برود) وقاعدة Node ما بتشتغلش أصلًا.
const fs = require('node:fs');
const path = require('node:path');

let ok = 0, bad = 0;
const t = (cond, label, extra) => { if (cond) { ok++; console.log('✓ ' + label); } else { bad++; console.log('✗ ' + label + (extra ? ' :: ' + extra : '')); } };

const AC = require('../assetcache');
const IMM = 'public, max-age=31536000, immutable';

// ١) طبقة Node — القرار
t(AC.forPath('/app.81cab6170e.js', false) === IMM, 'النسخة المفلترة في المسار → immutable', AC.forPath('/app.81cab6170e.js', false));
t(AC.forPath('/app.js', true) === IMM, '/app.js مع بصمة → immutable (ده العيب اللي اتصلح)', AC.forPath('/app.js', true));
t(AC.forPath('/app.js', false) === 'no-cache, must-revalidate, max-age=0', '/app.js من غير بصمة → no-cache', AC.forPath('/app.js', false));
t(AC.forPath('/tour.js', true) === IMM, '/tour.js مع بصمة → immutable', AC.forPath('/tour.js', true));
t(AC.forPath('/style.css', true) === IMM, '/style.css مع بصمة → immutable', AC.forPath('/style.css', true));
t(AC.forPath('/style.css', false) === 'public, max-age=3600, must-revalidate', '/style.css من غير بصمة → revalidate', AC.forPath('/style.css', false));

// ٢) server.js بيستخدم القرار ده فعلًا — مش موديول معزول
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
t(/assetcache'\)\.forPath\(pth, url\.searchParams\.has\('v'\)\)/.test(srv), 'server.js بيستخدم assetcache.forPath بالبصمة');

// ٣) طبقة السيرفر الاستاتيكي — .htaccess
const ht = fs.readFileSync(path.join(__dirname, '..', 'public', '.htaccess'), 'utf8');
t(/SetEnvIf\s+Query_String\s+"[^"]*v=/.test(ht), '.htaccess بيميّز الطلب اللي فيه بصمة (SetEnvIf على Query_String)');
t(/Header always set Cache-Control "public, max-age=31536000, immutable" env=DZ_ASSET_VERSIONED/.test(ht), '.htaccess بيدي immutable للطلب اللي فيه بصمة');
t(/Header always set Cache-Control "no-cache, must-revalidate, max-age=0" env=!DZ_ASSET_VERSIONED/.test(ht), '.htaccess بيسيب الاسم المجرد no-cache');
t(/<FilesMatch "\^app\\\.\[a-f0-9\]\{6,40\}\\\.js\$">/.test(ht), '.htaccess بيغطي النسخة المفلترة app.<hash>.js كمان');

// ٤) البصمة بتيجي من محتوى الملف — عشان «النسخة القديمة ما تتعيشش للأبد»
t(/createHash\('sha1'\)\.update\(fs\.readFileSync/.test(srv), 'البصمة (assetV) محسوبة من محتوى الملفات على القرص مش من مانيفست');

console.log((bad ? 'FAILED' : 'OK') + ' — ' + ok + ' ناجح · ' + bad + ' فاشل');
process.exit(bad ? 1 : 0);
