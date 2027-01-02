'use strict';
// test/feat-contact-invites-wiring.test.js — FEAT-CONTACT-INVITES: سطر التركيب في بوابة الويب.
//   الفحص: (١) زرار «دعوة جهة اتصال» موجود على شاشة الإحالة وبيستخدم وحدة dzContactInvites (مش نسخة تانية).
//           (٢) الوحدة محمّلة قبل app.js في الصفحة.
//           (٣) سلوك الوحدة نفسها على fetch مزيّف: بيبعت POST /api/invite-links بالرقم والاسم، ويرجّع لينك ونص مشاركة بالعربي والإنجليزي.
//           (٤) السيرفر: POST /api/invite-links بحساب حقيقي بيعمل دعوة بكود، وبيتسجل تدقيق invite_contact.
const fs = require('node:fs');
const path = require('node:path');
const N = require('./_named')('FEAT-CONTACT-INVITES');
const CI = require('../public/contactinvites.js');

const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');

// ---- ١) الربط ----
N.ok(/function inviteContactDialog\(prefill\)/.test(A), 'نافذة دعوة جهة الاتصال موجودة في بوابة الويب (وبتقبل تمهيد رقم/اسم)');   // INVITE-TYPE: التوقيع بقى بـprefill عشان دعوة جهة الاتصال تفتح النافذة بنفس الرقم
N.ok(/window\.dzContactInvites/.test(A) && /CI\.send\(/.test(A), 'الزرار بينادي dzContactInvites.send (نفس الوحدة مش نسخة)');
N.ok(/CI\.linkOf\(inv, location\.origin\)/.test(A) && /CI\.shareText\(inv, L, location\.origin\)/.test(A), 'اللينك ونص المشاركة من الوحدة نفسها');
N.ok(/inviteContactDialog\(\)/.test(A) && /portalReferral/.test(A), 'الزرار مركّب على شاشة الإحالة');
const iModule = HTML.indexOf('/contactinvites.js');
const iApp = HTML.indexOf('/app.js');
N.ok(iModule > -1 && iApp > iModule, 'contactinvites.js محمّل قبل app.js', { iModule, iApp });

// ---- ٢) سلوك الوحدة على fetch مزيّف ----
(async () => {
  const calls = [];
  const fakeFetch = (url, opts) => { calls.push({ url, opts }); return Promise.resolve({ ok: true, json: () => Promise.resolve({ code: 'INV-77', phone: '+201000000000' }) }); };
  const inv = await CI.send({ phone: '0100 000 0000', name: 'سامي' }, { lang: 'ar', fetch: fakeFetch });
  N.ok(calls.length === 1 && calls[0].url === '/api/invite-links' && calls[0].opts.method === 'POST', 'الوحدة بتبعت POST /api/invite-links', calls.map((c) => c.url + ' ' + c.opts.method));
  const sent = JSON.parse(calls[0].opts.body);
  N.ok(sent.phone === '01000000000' && sent.name === 'سامي', 'الجسم فيه الرقم منظّف والاسم', sent);
  N.ok(inv && inv.code === 'INV-77', 'الوحدة بترجّع الدعوة زي ما السيرفر ردها', inv);
  N.ok(CI.linkOf(inv, 'https://test.diziel.app') === 'https://test.diziel.app/join?c=INV-77', 'اللينك مبني على الهوست الصح', CI.linkOf(inv, 'https://test.diziel.app'));
  const ar = CI.shareText(inv, 'ar', 'https://test.diziel.app'), en = CI.shareText(inv, 'en', 'https://test.diziel.app');
  N.ok(/انضم لديزل/.test(ar) && /INV-77/.test(ar), 'نص المشاركة بالعربي فيه اللينك', ar);
  N.ok(/Join Diziel/.test(en) && /INV-77/.test(en), 'ونفس النص بالإنجليزي', en);
  let rejected = null;
  try { await CI.send({ phone: '123' }, { lang: 'ar', fetch: fakeFetch }); } catch (e) { rejected = e.message; }
  N.ok(!!rejected && calls.length === 1, 'رقم غلط بيترفض قبل أي نداء للسيرفر', rejected);
  const picked = CI.fromContact({ tel: ['0100 111 2222'], name: ['نور'] });
  N.ok(picked.phone === '01001112222' && picked.name === 'نور', 'اختيار جهة اتصال بيتحوّل لرقم واسم', picked);

  // ---- ٣) السيرفر: دعوة حقيقية + تدقيق ----
  const H = require('./_evharness').boot('contact-invites-wiring');
  const D = require('../db');
  H.ins('parties', { code: 'CL-CI', name: 'عميل دعوات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.D.bump && H.D.bump();
  const ck = H.sess(H.user('ci_client', 'portal', { party: 'CL-CI', perms: JSON.stringify({ owner: true }) }));
  await H.call('GET', '/api/invite-links', { cookie: ck });   // تسخين
  let r = await H.call('POST', '/api/invite-links', { cookie: ck, body: { phone: '01001112233', name: 'جهة اتصال' } });
  if (!r.status) r = await H.call('POST', '/api/invite-links', { cookie: ck, body: { phone: '01001112233', name: 'جهة اتصال' } });
  N.ok(r.status === 200 && !!(r.json && r.json.code), 'السيرفر بيعمل دعوة بكود من حساب العميل', r.status + ' ' + r.body.slice(0, 160));
  const code = r.json && r.json.code;
  const audit = D.db.prepare("SELECT action, entity, code FROM audit WHERE action='invite_contact' AND code=?").get(String(code));
  N.ok(!!audit, 'التدقيق invite_contact متسجل على كود الدعوة', audit);
  const again = await H.call('POST', '/api/invite-links', { cookie: ck, body: { phone: '01001112233', name: 'جهة اتصال' } });
  N.ok(again.status === 200 && String(again.json && again.json.code) === String(code), 'نفس الرقم تاني = نفس الكود (مفيش تكرار)', { first: code, again: again.json && again.json.code });
  N.done();
})();
