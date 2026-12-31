'use strict';
// test/12-custody-payer-client.test.js — CUSTODY-PAYER (قرار محمد ٢٨ ديسمبر ٢٠٢٦ — رسالة 282502810)
// القاعدة: قيمة العهدة تظهر للعميل **بس** لما يكون هو اللي دافعها. غير كده المرحلة متظهرش خالص (مش رقم فاضي ولا «مخفي»).
// الحجب على السيرفر: الدالة اللي بتبني حقل العهدة في payload النقلة لازم ترجّع amount = null لو العميل مش دافع.
// القياس: على 21fcb1c5 الدالة مش موجودة أصلاً ⇒ كل الفحوص تفشل. على الفرع لازم تعدّي كلها.
const path = require('node:path');
const portal = require(path.join(__dirname, '..', 'portal.js'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const cv = typeof portal.custodyView === 'function' ? portal.custodyView : () => ({});

// ١) العميل دافع: الرقم بيتبعت + الدافع = client، حتى من غير صلاحية دفتر الحسابات
{
  const r = cv('client', { accounts: false }, { c_custody: 12000 });
  ok(r.amount === 12000, 'عميل دافع (12,000) ⇒ القيمة بتوصل له', r);
  ok(r.payer === 'client', 'عميل دافع ⇒ custody_payer = client', r);
}
// ٢) العميل مش دافع (مفيش عهدة على حسابه): مفيش رقم ومفيش دافع ⇒ المرحلة متظهرش
{
  const r = cv('client', { accounts: true }, { c_custody: 0 });
  ok(r.amount === null, 'عميل مش دافع (0) ⇒ مفيش رقم في الـpayload حتى بصلاحية الحسابات', r);
  ok(r.payer === null, 'عميل مش دافع ⇒ custody_payer = null (المرحلة تختفي)', r);
}
// ٣) عهدة على حساب المورد بس: العميل مبيشوفهاش
{
  const r = cv('client', { accounts: true }, { c_custody: null, s_custody: 5000 });
  ok(r.amount === null && r.payer === null, 'عهدة على المورد ⇒ مش بتوصل للعميل', r);
}
// ٤) المورد: سلوكه زي ما كان بالحرف (شرط perms.accounts) — القرار خاص بالعميل
{
  const noPerm = cv('supplier', { accounts: false }, { s_custody: 5000 });
  const withPerm = cv('supplier', { accounts: true }, { s_custody: 5000 });
  ok(noPerm.amount === null, 'مورد من غير صلاحية حسابات ⇒ مفيش رقم (زي الأول)', noPerm);
  ok(withPerm.amount === 5000, 'مورد بصلاحية حسابات ⇒ الرقم زي الأول', withPerm);
}
// ٥) المالك: سلوكه زي ما كان (شرط perms.accounts)
{
  const r = cv('owner', { accounts: false }, { c_custody: 5000 });
  ok(r.amount === null, 'مالك من غير صلاحية حسابات ⇒ مفيش رقم (زي الأول)', r);
}
// ٦) العهدة السالبة/المشوهة متبقاش دافع
{
  const r = cv('client', { accounts: false }, { c_custody: -100 });
  ok(r.amount === null && r.payer === null, 'قيمة سالبة ⇒ مش دافع', r);
}
// ٧) المصدر واحد: الدالة هي اللي بتبني الحقل في shipment()
{
  const fs = require('node:fs');
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  ok(/custody_amount:\s*_cv\.amount,\s*custody_payer:\s*_cv\.payer/.test(SRC), 'shipment() بتاخد القيمة والدافع من custodyView (مفيش حساب تاني)', null);
  ok(!/custody_amount:\s*perms\.accounts && cuAmt > 0/.test(SRC), 'شرط perms.accounts القديم اتشال من حقل العميل', null);
}

console.log('\n12-custody-payer-client: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
