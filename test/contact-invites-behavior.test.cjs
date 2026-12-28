'use strict';
// FEAT-CONTACT-INVITES (سلوك): اختيار جهة اتصال ⇒ POST /api/invite-links ⇒ كود + لينك + نص مشاركة.
// نداء حقيقي على دالة send بـfetch مزيّف بيرجّع رد السيرفر — مش فحص نص.
const CI = require('../public/contactinvites.js');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok FEAT-CONTACT-INVITES(سلوك): ' + l); } else { fail++; console.log('x FEAT-CONTACT-INVITES(سلوك): ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const t = (n, f) => Promise.resolve().then(f).then((v) => ok(n, v === true, v), (e) => ok(n, false, e && e.message));

(async () => {
  ok('اختيار جهة اتصال: tel مصفوفة ⇒ رقم نظيف', CI.fromContact({ tel: ['0100 000 0009'], name: ['أحمد'] }).phone === '01000000009', JSON.stringify(CI.fromContact({ tel: ['0100 000 0009'], name: ['أحمد'] })));
  ok('رقم غلط بيترفض قبل أي نداء', CI.phoneOk('123') === false && CI.phoneOk('+201000000009') === true);
  let seen = null;
  const fakeFetch = (url, opt) => { seen = { url: url, opt: opt }; return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true, code: 'abcd2345', url: '/join?c=abcd2345', phone: '01000000009' }) }); };
  const inv = await CI.send({ tel: '01000000009', name: 'أحمد' }, { fetch: fakeFetch, lang: 'ar' });
  ok('النداء بيروح على /api/invite-links بـPOST', seen && seen.url === '/api/invite-links' && seen.opt.method === 'POST', JSON.stringify(seen && seen.url));
  ok('الجسم فيه الرقم بس (مفيش حقول زيادة)', JSON.parse(seen.opt.body).phone === '01000000009' && Object.keys(JSON.parse(seen.opt.body)).length <= 2, seen.opt.body);
  ok('بيرجّع الكود', inv.code === 'abcd2345');
  ok('اللينك كامل', CI.linkOf(inv, 'https://diziel.app') === 'https://diziel.app/join?c=abcd2345', CI.linkOf(inv, 'https://diziel.app'));
  ok('نص المشاركة عربي', CI.shareText(inv, 'ar', 'https://diziel.app').indexOf('https://diziel.app/join?c=abcd2345') > -1 && /ديزل/.test(CI.shareText(inv, 'ar', 'https://diziel.app')));
  ok('نص المشاركة إنجليزي', /Join Diziel/.test(CI.shareText(inv, 'en', 'https://diziel.app')), CI.shareText(inv, 'en', 'https://diziel.app'));
  ok('رد سيرفر بخطأ ⇒ رسالة عربية', await CI.send({ tel: '01000000009' }, { fetch: () => Promise.resolve({ ok: false, json: () => Promise.resolve({ error: 'وصلت لحد الدعوات النهاردة' }) }), lang: 'ar' }).then(() => false, (e) => /الحد/.test(e.message) || /لحد الدعوات/.test(e.message)));
  ok('مفيش Contact Picker ⇒ canPick false (إدخال يدوي)', CI.canPick({}) === false && CI.canPick({ contacts: { select: () => {} } }) === true);
  console.log('FEAT-CONTACT-INVITES(سلوك): ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();
