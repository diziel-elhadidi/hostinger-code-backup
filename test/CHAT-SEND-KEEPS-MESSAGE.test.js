'use strict';
// ============================================================================
// test/CHAT-SEND-KEEPS-MESSAGE.test.js — ١ يناير ٢٠٢٧
// سؤال main على سقف `chat.js`: لما السقف يضرب، الرسالة اللي المستخدم كتبها بتختفي؟
//   الإجابة من الكود: الخانة بتتفضّى **في النجاح بس** (`if (text == null) { $('inp').value = '' }`
//   جوه .then)، والفشل بيروح لـcatch (toast) وبعده الزرار بيرجع. التيست ده بيثبتها بالتشغيل
//   الحقيقي لـ`send` من chat.js في تلات حالات: نجاح · سقف/فشل · فشل شبكة.
//   node test/CHAT-SEND-KEEPS-MESSAGE.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const CHAT = fs.readFileSync(path.join(__dirname, '..', 'public', 'chat.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const cut = (src, sig) => { const i = src.indexOf(sig); if (i < 0) return ''; const j = src.indexOf('{', i + sig.length - 1); let d = 0, k = j; for (; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (!d) break; } } return src.slice(j, k + 1); };
const body = cut(CHAT, 'function send(text, isQuick)');
ok(!!body, '٠) دالة send اتقرأت من chat.js');

const runSend = (apiImpl) => {
  const inp = { value: 'الرسالة اللي كتبتها', style: {} };
  const snd = { disabled: false };
  const toasts = [];
  const state = { sending: false, reply: null, me: { role: 'client', label: 'أنا' }, atBottom: false, msgs: {}, lastId: 0 };
  const $ = (id) => (id === 'inp' ? inp : id === 'send' ? snd : { value: '', style: {}, textContent: '' });
  const f = new Function('$', 'api', 'state', 'toast', 'appendMsgs', 'clearReply', 'markRead', 'autoGrow', 'snippetOf', 'BASE',
    'return function send(text, isQuick) ' + body);
  const send = f($, apiImpl, state, (m, e) => toasts.push(String(m)), () => { }, () => { }, () => { }, () => { }, () => '', 'trip-chat/1');
  return { send, inp, snd, toasts, state };
};

(async () => {
  // ١) نجاح: الخانة بتتفضّى والزرار بيرجع
  const a = runSend(() => Promise.resolve({ id: 5, body: 'الرسالة اللي كتبتها', at: '2027-01-01T00:00:00Z' }));
  a.send(); await new Promise((r) => setTimeout(r, 30));
  ok(a.inp.value === '', '١) نجاح ⇒ الخانة بتتفضّى (بعد ما الرسالة تتبعت)', a.inp.value);
  ok(a.snd.disabled === false && a.state.sending === false, '١) الزرار بيرجع بعد النجاح');

  // ٢) السقف/الفشل: الرسالة **بتفضل** في الخانة والزرار بيرجع
  const b = runSend(() => Promise.reject(new Error('السيرفر بطيء — جرّب تاني.')));
  b.send(); await new Promise((r) => setTimeout(r, 30));
  ok(b.inp.value === 'الرسالة اللي كتبتها', '٢) السقف بيضرب ⇒ الرسالة **فاضلة** في الخانة (مش بتتمسح)', b.inp.value);
  ok(b.toasts.length === 1 && /بطيء/.test(b.toasts[0]), '٢) رسالة السقف ظاهرة للمستخدم', b.toasts);
  ok(b.snd.disabled === false && b.state.sending === false, '٢) الزرار رجع — المستخدم يقدر يبعت تاني بضغطة', { d: b.snd.disabled, s: b.state.sending });

  // ٣) فشل شبكة عادي: نفس السلوك
  const c = runSend(() => Promise.reject(new Error('تعذر الاتصال بالخادم')));
  c.send(); await new Promise((r) => setTimeout(r, 30));
  ok(c.inp.value === 'الرسالة اللي كتبتها', '٣) فشل شبكة ⇒ الرسالة فاضلة كمان', c.inp.value);
  ok(c.snd.disabled === false, '٣) الزرار بيرجع بعد فشل الشبكة');

  // ٤) مفيش إرسال مكرر أثناء الإرسال
  let calls = 0;
  const d = runSend(() => { calls++; return new Promise(() => { }); });
  d.send(); d.send(); d.send();
  ok(calls === 1, '٤) ضغطتين ورا بعض ⇒ طلب واحد بس (state.sending)', { calls });

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
