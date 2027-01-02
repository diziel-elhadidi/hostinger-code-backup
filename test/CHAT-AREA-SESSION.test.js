'use strict';
// ============================================================================
// test/CHAT-AREA-SESSION.test.js — محادثة الرحلة بتفتح للطرف الصح على متصفح فيه جلستين
// العيب المقاس على تيست (٢ يناير ٢٠٢٧): صفحة /chat.html?op=… بتبعت هيدر x-app-area: chat،
//   و«chat» مش من مناطق الأطراف في getUser — فلو المتصفح فيه كمان جلسة موظف (sid)، السيرفر
//   بياخد جلسة الموظف، والمحادثة بترجع ٤٠٣ «ليس لديك صلاحية» لعميل هو طرف فعلي في النقلة.
//   القياس الحي: نفس الطلب بـarea=chat ⇒ 403، وبـarea=client ⇒ 200، و/api/meta بـarea=chat
//   بيرجّع حساب الموظف (QA-ADMIN).
// الإصلاح: /api/chat مسار أطراف ⇒ بياخد جلسة الطرف (csid) الأول، وجلسة الموظف بديل.
//   node test/CHAT-AREA-SESSION.test.js
// ============================================================================
const { boot } = require('./_evharness');
const H = boot('chat-area');
const ok = H.ok;

const OPS = 'qa.ops.chatarea';
const CLI = 'qa.cli.chatarea';

(async () => {
  const opsId = H.user(OPS, 'operations');
  H.ins('parties', { code: 'CL-AREA-1', name: 'عميل محادثة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
  const cliId = H.user(CLI, 'portal', { party: 'CL-AREA-1' });
  const opsCk = H.sess(opsId);                        // sid  = موظف
  const cliCk = 'csid=' + H.sess(cliId).slice(4);     // csid = حساب بوابة (عميل)
  const mix = opsCk + '; ' + cliCk;

  // (١) كل جلسة لوحدها — الأساس
  const a = await H.call('GET', '/api/chat/trips', { cookie: opsCk, headers: { 'x-requested-with': 'app' } });
  ok(a.status === 200 && a.json && a.json.me && a.json.me.role === 'ops', 'الموظف لوحده: محادثاتي بترجّع دور ops', JSON.stringify({ status: a.status, me: a.json && a.json.me }));
  const b = await H.call('GET', '/api/chat/trips', { cookie: cliCk, headers: { 'x-requested-with': 'app' } });
  ok(b.status === 200 && b.json && b.json.me && b.json.me.role === 'client', 'العميل لوحده: محادثاتي بترجّع دور client', JSON.stringify({ status: b.status, me: b.json && b.json.me }));

  // (٢) العيب: نفس المتصفح فيه الاتنين + الهيدر اللي الصفحة بتبعته
  const page = await H.call('GET', '/api/chat/trips', { cookie: mix, headers: { 'x-requested-with': 'app', 'x-app-area': 'chat' } });
  const role = page.json && page.json.me && page.json.me.role;
  ok(page.status === 200, 'طلبات صفحة المحادثة (x-app-area: chat) بترجّع ٢٠٠', JSON.stringify({ status: page.status, body: page.json }));
  ok(role === 'client', 'مع جلستين على نفس المتصفح: صفحة المحادثة بتاخد حساب العميل مش الموظف', JSON.stringify({ role, body: page.json && page.json.me }));

  // (٣) الموظف من غير جلسة بوابة لسه بيدخل (بديل)
  const only = await H.call('GET', '/api/chat/trips', { cookie: opsCk, headers: { 'x-requested-with': 'app', 'x-app-area': 'chat' } });
  ok(only.status === 200 && only.json && only.json.me && only.json.me.role === 'ops', 'من غير جلسة بوابة: الموظف لسه بيدخل المحادثة', JSON.stringify({ status: only.status, me: only.json && only.json.me }));

  // (٤) السطح التاني ما اتغيرش: /api/operations لسه بياخد الموظف
  const ops = await H.call('GET', '/api/operations?limit=1', { cookie: mix, headers: { 'x-requested-with': 'app' } });
  ok(ops.status === 200, 'شاشات الموظف (/api/operations) لسه شغالة مع وجود جلسة البوابة', JSON.stringify({ status: ops.status }));

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
