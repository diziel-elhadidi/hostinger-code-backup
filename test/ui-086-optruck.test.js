// UI-086 — شاشة #/optruck:
//  1) «تغيير العربية» كان بيتنفذ بضغطة من غير تأكيد (الإلغاء بس هو اللي كان بيأكد)
//  2) رسوم الإلغاء كانت رقم من غير عملة
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'optruckview.js'), 'utf8');

function mk(tag, attrs, ...kids) {
  const e = {
    tag: tag || 'div', attrs: attrs || {}, kids: [], textContent: '', value: '', checked: false, disabled: false,
    className: (attrs && attrs.class) || '', style: (attrs && attrs.style) || '', onclick: null,
    append(...n) { this.kids.push(...n.filter(Boolean)); return this; },
    appendChild(n) { this.kids.push(n); return n; },
    replaceChildren(...n) { this.kids = n.filter(Boolean); },
    focus() {}, addEventListener() {}
  };
  kids.forEach((k) => { if (k != null) e.kids.push(k); });
  return e;
}
function all(node, out) {
  out = out || [];
  if (!node || typeof node !== 'object') return out;
  out.push(node);
  (node.kids || []).forEach((k) => all(k, out));
  return out;
}
function find(node, pred) { return all(node).find(pred) || null; }

const PAYLOAD = { status: 'بدأت', truck: 'TRK-OLD', cancel_fee: 1500, cancel_basis: 'بعد التحرك', settled: false };

function run(confirmAnswer) {
  const calls = { api: [], confirm: [] };
  const sandbox = {
    console, Promise, setTimeout,
    h: mk,
    document: { createElement: mk, getElementById: () => null, head: mk('head') },
    api: async (p, o) => { calls.api.push({ p, o }); return PAYLOAD; },
    askConfirm: async (m, ok) => { calls.confirm.push({ m, ok }); return confirmAnswer; },
    toast: () => {}, closeModal: () => {},
    location: { hash: '' }
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox, { filename: 'optruckview.js' });
  const main = mk('div');
  return sandbox.window.pageOptruck(main).then(async () => {
    // الشاشة بتبدأ بخانة كود النقلة — بنكتب الكود وندوس «اعرض» عشان تتحمّل شاشة التغيير
    const codeIn = find(main, (e) => e.attrs && e.attrs.placeholder === 'كود النقلة');
    const go = find(main, (e) => e.tag === 'button' && /اعرض/.test(e.kids.join(' ')));
    codeIn.value = 'OP-1';
    go.onclick();
    await new Promise((r) => setTimeout(r, 40));
    return { main, calls, sandbox };
  });
}

(async () => {
  // --- أ) بدون تأكيد مايتبعتش أي طلب ---
  const a = await run(false);
  const truckInput = find(a.main, (e) => e.attrs && e.attrs.placeholder === 'كود العربية الجديدة');
  const saveBtn = find(a.main, (e) => e.tag === 'button' && /تغيير العربية/.test(e.kids.join(' ')));
  assert(truckInput, 'UI-086: خانة كود العربية مش موجودة');
  assert(saveBtn, 'UI-086: زرار تغيير العربية مش موجود');

  // العربية الحالية في الخانة → مفيش تأكيد ومفيش طلب
  truckInput.value = 'TRK-OLD';
  await saveBtn.onclick();
  assert.strictEqual(a.calls.confirm.length, 0, 'UI-086: بيسأل تأكيد على نفس العربية');
  assert.strictEqual(a.calls.api.filter((c) => /\/truck$/.test(c.p)).length, 0, 'UI-086: بيبعت طلب لنفس العربية');

  // عربية جديدة + المستخدم رفض التأكيد → مفيش POST
  truckInput.value = 'TRK-NEW';
  await saveBtn.onclick();
  assert.strictEqual(a.calls.confirm.length, 1, 'UI-086: مفيش تأكيد قبل تغيير العربية');
  assert(/TRK-OLD/.test(a.calls.confirm[0].m) && /TRK-NEW/.test(a.calls.confirm[0].m),
    'UI-086: نص التأكيد مش بيوري من/إلى: ' + a.calls.confirm[0].m);
  assert.strictEqual(a.calls.api.filter((c) => /\/truck$/.test(c.p)).length, 0, 'UI-086: نفّذ التغيير رغم رفض التأكيد');

  // --- ب) الموافقة → الطلب بيتبعت بالعربية الجديدة ---
  const b = await run(true);
  const ti = find(b.main, (e) => e.attrs && e.attrs.placeholder === 'كود العربية الجديدة');
  const sb = find(b.main, (e) => e.tag === 'button' && /تغيير العربية/.test(e.kids.join(' ')));
  ti.value = 'TRK-NEW';
  await sb.onclick();
  const post = b.calls.api.find((c) => /\/truck$/.test(c.p));
  assert(post, 'UI-086: مفيش POST بعد الموافقة');
  assert.strictEqual(post.o.body.truck, 'TRK-NEW', 'UI-086: الكود المبعوت غلط');

  // --- ج) العملة ظاهرة على رسوم الإلغاء ---
  const feeCell = find(a.main, (e) => (e.kids || []).some((k) => typeof k === 'string' && /1,500/.test(k)));
  const feeText = feeCell ? feeCell.kids.filter((k) => typeof k === 'string').join(' ') : '';
  assert(feeCell && /ج\.م/.test(feeText), 'UI-086: رسوم الإلغاء لسه من غير عملة: ' + feeText);

  // --- د) خانة فاضية → مفيش تأكيد ومفيش طلب ---
  const c = await run(true);
  const ti2 = find(c.main, (e) => e.attrs && e.attrs.placeholder === 'كود العربية الجديدة');
  const sb2 = find(c.main, (e) => e.tag === 'button' && /تغيير العربية/.test(e.kids.join(' ')));
  ti2.value = '   ';
  await sb2.onclick();
  assert.strictEqual(c.calls.confirm.length, 0, 'UI-086: بيسأل تأكيد بخانة فاضية');
  assert.strictEqual(c.calls.api.filter((x) => /\/truck$/.test(x.p)).length, 0, 'UI-086: بيبعت طلب بخانة فاضية');

  console.log('ui-086-optruck: 11✓ 0✗');
})().catch((e) => { console.error('ui-086-optruck: FAIL — ' + e.message); process.exit(1); });
