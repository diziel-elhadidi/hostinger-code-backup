'use strict';
// test/invite-type-campaign-0102.test.js — INVITE-TYPE (٢ يناير ٢٠٢٧)
//   البند: دعوة برابط فيه نوع المستخدم وكود الحملة، ومتابعة مين دخل من أنهي دعوة.
//   الفحص:
//     (١) وحدة الدعوة بتبعت نوع الحساب مع الطلب، والافتراضي «عميل»، والنوع الغلط بيترجع عميل.
//     (٢) نص المشاركة بيقول النوع بالعربي والإنجليزي (والتسجيل بياخده من الكود مش من الفورم).
//     (٣) بوابة الويب: نافذة الدعوة فيها اختيار نوع، ودعوة جهة الاتصال مبقتش مثبّتة على «عميل»،
//         وشاشة الإحالة بتعرض «الدعوات اللي بعتها» من GET /api/invite-links.
//     (٤) السيرفر: دعوة بنوع «سواق» → القايمة بتقول سائق/سارية، وصفحة /join العامة بتقول النوع،
//         والتسجيل بالكود بيسجّل النوع من الكود حتى لو الفورم قال «عميل»، والدعوة بتتربط بالحساب للأبد.
const fs = require('node:fs');
const path = require('node:path');
const N = require('./_named')('INVITE-TYPE');
const CI = require('../public/contactinvites.js');

const A = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ---- ١) الوحدة ----
N.ok(Array.isArray(CI.KINDS) && CI.KINDS.join(',') === 'client,driver,supplier,agent', 'أنواع الحساب الأربعة زي السيرفر', CI.KINDS);
const body = CI.bodyFor({ phone: '0100 111 2222', name: 'سامي', kind: 'driver' });
N.ok(body.phone === '01001112222' && body.kind === 'driver', 'الطلب فيه النوع المختار', body);
N.ok(CI.bodyFor({ phone: '01001112222' }).kind === 'client', 'من غير اختيار = عميل (الافتراضي)', CI.bodyFor({ phone: '01001112222' }));
N.ok(CI.bodyFor({ phone: '01001112222', kind: 'owner' }).kind === 'client', 'نوع مش معروف بيرجع عميل مش بيتبعت زي ما هو', CI.bodyFor({ phone: '01001112222', kind: 'owner' }));
N.ok(CI.kindLabel('driver', 'ar') === 'سائق' && CI.kindLabel('driver', 'en') === 'Driver', 'اسم النوع بالعربي والإنجليزي');

// ---- ٢) نص المشاركة ----
const inv = { code: 'AB12CD34', kind: 'driver' };
const ar = CI.shareText(inv, 'ar', 'https://test.diziel.app');
const en = CI.shareText(inv, 'en', 'https://test.diziel.app');
N.ok(/انضم لديزل/.test(ar) && /سائق/.test(ar) && /AB12CD34/.test(ar), 'نص عربي فيه النوع واللينك', ar);
N.ok(/Join Diziel/.test(en) && /Driver/.test(en) && /AB12CD34/.test(en), 'نص إنجليزي فيه النوع واللينك', en);
N.ok(/عميل/.test(CI.shareText({ code: 'X1', kind: 'client' }, 'ar', 'https://x')), 'دعوة عميل بتقول عميل', CI.shareText({ code: 'X1', kind: 'client' }, 'ar', 'https://x'));

// ---- ٣) بوابة الويب ----
N.ok(/function inviteContactDialog\(prefill\)/.test(A), 'نافذة الدعوة بتقبل تمهيد (رقم/اسم)');
N.ok(/CI\.KINDS/.test(A) && /CI\.kindLabel\(k, L\)/.test(A), 'النافذة بتبني أزرار النوع من الوحدة نفسها');
N.ok(/CI\.send\(\{ phone: phone\.value, name: nameIn\.value, kind \}/.test(A), 'النافذة بتبعت النوع المختار', '');
N.ok(/inviteContactDialog\(\{ phone: c\.phone, name: c\.name \}\)/.test(A), 'دعوة جهة الاتصال بتفتح النافذة بالرقم والاسم');
const inviteFrom = (A.match(/const inviteFrom = async \(c\) => \{[^\n]*\};/) || [''])[0];
N.ok(inviteFrom && !/kind: 'client'/.test(inviteFrom), 'مفيش «عميل» مثبّت في دعوة جهة الاتصال', inviteFrom.slice(0, 120));
N.ok(/api\('invite-links'\)/.test(A) && /الدعوات اللي بعتها/.test(A), 'شاشة الإحالة بتقرا دعواتي من GET /api/invite-links', '');

// ---- ٤) السيرفر ----
(async () => {
  const H = require('./_evharness').boot('invite-type-0102');
  const D = require('../db');
  const owner = H.user('inv_type_owner', 'admin', { is_owner: 1 });
  const ck = H.sess(owner);
  const phone = '01007770001';
  const made = await H.call('POST', '/api/invite-links', { cookie: ck, body: { phone, name: 'سواق تجربة', kind: 'driver' } });
  N.ok(made.status === 200 && !!(made.json && made.json.code), 'السيرفر بيعمل دعوة بكود', made.status + ' ' + made.body.slice(0, 140));
  const code = String((made.json || {}).code || '');
  N.ok(String((made.json || {}).kind) === 'driver', 'الدعوة اتسجلت بنوع سواق', made.body.slice(0, 160));

  const list = await H.call('GET', '/api/invite-links', { cookie: ck });
  const row = ((list.json || {}).invites || []).find((x) => x.code === code) || {};
  N.ok(row.kind_ar === 'سائق', 'القايمة بتقول نوع الدعوة بالعربي', row);
  N.ok(row.state === 'سارية', 'القايمة بتقول حالة الدعوة (سارية)', row.state);

  const join = await H.call('GET', '/api/public/join/' + code, {});
  N.ok(join.status === 200 && String((join.json || {}).kind) === 'driver' && (join.json || {}).kind_ar === 'سائق', 'صفحة /join العامة بتعرض نوع الحساب من الكود', join.status + ' ' + join.body.slice(0, 140));

  // التسجيل بالكود: الفورم بيقول «عميل» والسيرفر لازم ياخد النوع من الكود
  const OB = require('../onboard');
  let out = null;
  const send = (res, status, b) => { out = { status, body: b }; return true; };
  const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
  const HttpErr = class extends Error { constructor(s, m) { super(m); this.status = s; } };
  try {
    await OB.publicRoute({
      req: { headers: { host: 'test.local' }, socket: { remoteAddress: '10.44.1.9' } },
      res: { headers: {}, writeHead() { }, end() { } }, p: ['signup'], method: 'POST', send,
      readBody: async () => ({ invite: code, kind: 'client', name: 'سواق تجربة', phone, password: 'Driver!pass123', email: 'inv.type.0102@example.com', accept_terms: true }),
      bad, HttpErr, ip: '10.44.1.9', newSession: () => 'sess=1', staffGoogle: null,
    });
  } catch (e) { out = { status: e.status || 500, body: { error: e.message } }; }
  N.ok(out && out.status === 200, 'التسجيل بالكود نجح', out && out.status + ' ' + JSON.stringify(out.body).slice(0, 160));

  const sg = D.db.prepare('SELECT id, kind, phone FROM signups WHERE phone=? ORDER BY id DESC LIMIT 1').get(phone);
  N.ok(sg && sg.kind === 'driver', 'نوع التسجيل من الكود (سواق) مش من الفورم (عميل)', sg);
  const link = D.db.prepare('SELECT code, user_id, signup_at FROM invite_links WHERE code=?').get(code);
  N.ok(link && Number(link.user_id) > 0 && !!link.signup_at, 'الدعوة اتقفلت على الحساب (user_id + signup_at) — الكود محفوظ مع المستخدم', link);

  const after = await H.call('GET', '/api/invite-links', { cookie: ck });
  const row2 = ((after.json || {}).invites || []).find((x) => x.code === code) || {};
  N.ok(row2.state === 'مسجّل', 'بعد التسجيل القايمة بتقول مسجّل', row2.state);
  N.done();
})();
