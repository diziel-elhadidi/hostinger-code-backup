'use strict';
// test_RESET_CHANNEL_MISMATCH_10 — RESET-CHANNEL-MISMATCH-10 (١ يناير ٢٠٢٧)
// البلاغ: شاشة استرجاع كلمة السر بتقول «بعتنا كود على +201000000001» (SMS) والسيرفر بيبعت إيميل.
// القياس هنا: رد POST /api/pwreset/request **مفيهوش أي رقم موبايل ولا قناة SMS** — رسالة عامة واحدة
// على الإيميل، ونفس الرد بالحرف للحساب الموجود والمش موجود (ممنوع تسريب وجود الحساب).
// التيست ده بيقفل السيرفر: أي حد يضيف phone/mask/channel أو كلمة «موبايل» للرد بعد كده، يفشل.
const H = require('./_evharness').boot('reset10');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

(async () => {
  H.ins('users', { username: 'r10@ex.com', name: 'مستخدم', role: 'portal', active: 1, salt: 's', hash: 'h', email: 'r10@ex.com', email_verified: 1, phone: '01000000001' });
  H.ins('users', { username: 'noem10', name: 'بلا إيميل', role: 'portal', active: 1, salt: 's', hash: 'h', email: null, email_verified: 0, phone: '01000000002' });

  const a = await H.call('POST', '/api/pwreset/request', { body: { key: 'r10@ex.com' } });
  ok(a.status === 200, '١) طلب الاسترجاع بيرجع ٢٠٠', { s: a.status });
  const keys = Object.keys(a.json || {}).sort();
  ok(keys.length === 1 && keys[0] === 'msg', '١) الرد فيه رسالة واحدة بس (مفيش حقول زيادة)', { keys });
  ok(!/موبايل|SMS|واتساب|\+20/.test(String((a.json || {}).msg || '')), '١) الرسالة مابتذكرش موبايل ولا SMS ولا رقم دولي', { msg: a.json && a.json.msg });
  ok(/إيميل/.test(String((a.json || {}).msg || '')), '١) الرسالة بتقول إن الكود على الإيميل', { msg: a.json && a.json.msg });

  // ٢) نفس الرد بالحرف للحساب المش موجود (مفيش تسريب وجود حساب)
  const b = await H.call('POST', '/api/pwreset/request', { body: { key: 'ghost@ex.com' } });
  ok(b.status === 200 && JSON.stringify(b.json) === JSON.stringify(a.json), '٢) الرد متطابق للحساب المش موجود', { a: a.json, b: b.json });

  // ٣) بالرقم كمدخل: نفس الرد برضه، ومفيش رقم في الرد
  const c = await H.call('POST', '/api/pwreset/request', { body: { key: '01000000001' } });
  ok(c.status === 200 && JSON.stringify(c.json) === JSON.stringify(a.json), '٣) الطلب برقم الموبايل بيرجع نفس الرد', { c: c.json });

  // ٤) حساب بلا إيميل: رسالة دعم واضحة، من غير أي رقم
  const d = await H.call('POST', '/api/pwreset/request', { body: { key: 'noem10' } });
  ok(d.status === 200 && d.json && d.json.no_email === true, '٤) الحساب بلا إيميل بيرجّع مسار الدعم', { j: d.json });
  ok(!/\+20|موبايل|SMS/.test(JSON.stringify(d.json || {})), '٤) مسار الدعم مافيهوش رقم ولا SMS', { j: d.json });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
