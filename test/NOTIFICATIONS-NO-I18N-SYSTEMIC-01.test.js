'use strict';
// ============================================================================
// test/NOTIFICATIONS-NO-I18N-SYSTEMIC-01.test.js — (١ يناير ٢٠٢٧)
//   العيب: نصوص الإشعارات عربي متحطوط في title/body في ٥٧ ملف، ومفيش ترجمة.
//   الطريقة: الحقن مركزي — notify.js:413 بينادي notifytext.en() على كل إشعار،
//   فالإصلاح قاموس واحد (i18n/notify-en.json) + مطابقة كاملة في notifytext.en()،
//   مش تعديل ٥٧ ملف.
//   المطلوب: إشعار في وضع إنجليزي ⇒ إنجليزي · عربي ⇒ عربي · مفتاح ناقص ⇒ عربي مش فاضي.
//   التشغيل: node test/NOTIFICATIONS-NO-I18N-SYSTEMIC-01.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path'); const { Readable } = require('node:stream');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 200) : '')); } };

const T = require('../notifytext');
const EXACT = require('../i18n/notify-en.json');

// ١) القاموس: ٣ ملفات الإثبات (أعلى ٣ بعدد النصوص) كلها متغطية
const SAMPLE = {
  'tour.js': ['هذه شاشتك', 'أهلاً بيك. من هنا بتشوف كل شحنة جارية أو خلصت، وأي عروض أسعار جديدة توصلك.', 'اطلب نقل'],
  'ops/agent_roster.js': ['نقلة بلا عربية —', 'حمل منشور بلا طلبات —', 'مستندات عربية بتنتهي —'],
  'notifbell.js': ['اتسندت عربية على النقلة', 'محتاجين:', 'عرض السعر على طلبك']
};
for (const [file, list] of Object.entries(SAMPLE)) {
  if (!list) continue;
  const bad = list.filter((s) => { const e = T.en(s); return !e || /[\u0600-\u06FF]/.test(e); });
  ok(bad.length === 0, '١) نصوص ' + file + ' بتترجم إنجليزي', bad);
}
ok(Object.keys(EXACT).length >= 490, '٢) القاموس فيه ٤٩١ نص إشعار', Object.keys(EXACT).length);
const withVars = Object.keys(EXACT).filter((k) => k.includes('${'));
ok(withVars.length === 0, '٣) النصوص اللي فيها ${} ما اتحطتش كمدخل دقيق (متسابة زي ما هي)', withVars.slice(0, 3));

// ٤) سلوك الدالة في الحالات التلاتة
ok(T.en('هذه شاشتك') === 'This is your screen', '٤) نص معروف ⇒ إنجليزي', T.en('هذه شاشتك'));
ok(T.en('Hello') === 'Hello', '٥) نص إنجليزي أصلاً ⇒ زي ما هو', T.en('Hello'));
ok(T.en('جملة عربية مش موجودة في القاموس خالص') === null, '٦) مفتاح ناقص ⇒ null (والنداء بيرجع عربي)', T.en('جملة عربية مش موجودة في القاموس خالص'));
ok(T.en('') === '', '٧) فاضي ⇒ فاضي');

// ٥) المسار الحقيقي: notify → صف في الداتابيز → اللي العميل بيقراه
const DIR = require('./_drill').mk('notif53-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); require('../server'); const N = require('../notify');
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const h = cols(t); const k = Object.keys(o).filter((x) => h.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };

const U = Number(ins('users', { username: 'nf53_u', name: 'مستخدم إشعار', role: 'staff', salt: 's', hash: 'h', active: 1, must_change: 0 }).lastInsertRowid);
D.bump();
const rowOf = (tag) => D.db.prepare('SELECT title,body,title_en,body_en FROM notifications WHERE user_id=? AND tag=? ORDER BY id DESC LIMIT 1').get(U, tag);

N.notify([U], { title: 'هذه شاشتك', body: 'اطلب نقل', url: '/staff/#/sos', tag: 't53-known' });
const r1 = rowOf('t53-known') || {};
ok(r1.title === 'هذه شاشتك', '٨) العنوان المخزَّن عربي (التخزين دايمًا عربي)', r1.title);
ok(r1.title_en === 'This is your screen', '٩) الإنجليزية اتخزنت في title_en — إشعار إنجليزي', r1.title_en);
ok(String(r1.body_en || '').length > 0 && !/[\u0600-\u06FF]/.test(String(r1.body_en)), '١٠) الجسم الإنجليزي كذلك', r1.body_en);

N.notify([U], { title: 'جملة عربية مش موجودة في القاموس خالص', body: 'نص تاني مش موجود', url: '/staff/#/sos', tag: 't53-missing' });
const r2 = rowOf('t53-missing') || {};
ok(r2.title === 'جملة عربية مش موجودة في القاموس خالص', '١١) مفتاح ناقص: العربي متخزن زي ما هو', r2.title);
ok(!r2.title_en, '١٢) مفتاح ناقص: مفيش إنجليزي مزيّف (title_en فاضي)', r2.title_en);
ok(String(r2.title_en || r2.title) === r2.title, '١٣) العميل الإنجليزي بياخد العربي مش خانة فاضية', r2.title_en || r2.title);

// ٦) طبقة القوالب
ok(T.en('ترخيص شاحنة ينتهي بعد 5 يوم') === 'Truck licence expires in 5 days', '١٤) قالب بمتغير ⇒ إنجليزي بالرقم', T.en('ترخيص شاحنة ينتهي بعد 5 يوم'));
ok(T.en('تنبيه ساعات قيادة: 12 ساعة') === 'Driving hours alert: 12 hours', '١٥) قالب بمتغير تاني', T.en('تنبيه ساعات قيادة: 12 ساعة'));
ok(T.en('النقلة OP-1: سبب حر مكتوب بالإيد') === null, '١٦) نص حر جوه القالب ⇒ null (عربي كامل مش إنجليزي مخلوط)', T.en('النقلة OP-1: سبب حر مكتوب بالإيد'));
// ٧) ضمان: أي ترجمة إنجليزية مافيهاش حرف عربي
const mixed = Object.keys(EXACT).filter((k) => /[\u0600-\u06FF]/.test(String(EXACT[k])));
ok(mixed.length === 0, '١٧) القاموس إنجليزي نضيف — مفيش حرف عربي في أي ترجمة', mixed.slice(0, 3));
const PATT = require('../i18n/notify-en-patterns.json');
ok(PATT.filter((x) => /[\u0600-\u06FF]/.test(String(x.en))).length === 0, '١٨) قوالب الترجمة إنجليزي نضيف');
ok(PATT.length >= 19, '١٩) عدد قوالب المتغيرات ١٩', PATT.length);

console.log('\nNOTIFICATIONS-NO-I18N-SYSTEMIC-01: ' + pass + ' ✓ / ' + fail + ' ✗');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
