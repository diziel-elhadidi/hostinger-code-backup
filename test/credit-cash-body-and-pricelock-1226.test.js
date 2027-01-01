'use strict';
// ٢٦ ديسمبر ٢٠٢٦ — مراجعة كلود (بندان اتأكدوا بالكود):
//   (١) بوابة الائتمان كانت بتقرا شرط الدفع من **جسم طلب العميل** (portal.js:1798 و2228 بتبعت b،
//       وcreateguard.js:39-41 بتقرا input.pay_terms) ⇒ عميل حده صفر يكتب «كاش» ويعدّي، ومايكتبش حاجة ويترفض.
//       الإصلاح: حساب البوابة (role=portal) مايحددش الشرط — الشروط من الشركة (opts.payTerms المحسوبة).
//   (٢) قفل السعر بعد أول دفعة كان بيفتح لو القراءة وقعت (tripsplit.js:90 catch→false وserver.js:706 catch→false).
//       الإصلاح: الجهل = «فيه دفعة» (fail-closed)؛ والجدول الناقص بس هو اللي بيتعامل كـ«مفيش دفعة».
//   node test/credit-cash-body-and-pricelock-1226.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, '.testdata-cashlock-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };

const CG = require(path.join(ROOT, 'createguard'));
const TS = require(path.join(ROOT, 'tripsplit'));
const now = D.now();
D.db.prepare('INSERT INTO parties(code,name,type,status,credit_limit,created_at) VALUES(?,?,?,?,?,?)').run('C-ZERO', 'عميل حده صفر', 'عميل مباشر', 'نشط', 0, now);
const PORTAL = { id: 50, username: 'client50', role: 'portal' };
const STAFF = { id: 7, username: 'acc7', role: 'accountant' };
const run = (u, body, opts) => { try { return { ok: true, r: CG.guard('C-ZERO', u, body, opts) }; } catch (e) { return { ok: false, status: e.status, code: e.code, msg: String(e.message) }; } };

// ===== (١) شرط الدفع من العميل =====
{
  // ٣٠ ديسمبر ٢٠٢٦ (قرار محمد 312477061): «الكاش أو شرط غير محدد يعدّي، البوابة على الآجل بس».
  //   فالحالة اللي بتثبت «الجسم مالوش صوت» هي: الجسم بيقول كاش **وشروط الشركة آجل** ⇒ البوابة بتحكم بشروط الشركة.
  const r = run(PORTAL, { pay_terms: 'كاش' }, { value: 5000, where: 'portal.request_submit', payTerms: 'آجل ٣٠ يوم' });
  ok(r.ok === false && r.status === 409 && r.code === 'CREDIT_LIMIT', '١أ) عميل حده صفر كتب «كاش» في الجسم ⇒ ٤٠٩ (الجسم مالوش صوت)', r);
}
{
  const r = run(PORTAL, {}, { value: 5000, where: 'portal.request_submit', payTerms: 'آجل ٣٠ يوم' });
  ok(r.ok === false && r.status === 409, '١ب) نفس العميل من غير شرط ⇒ ٤٠٩ (زي الأول — مفيش فرق بين «كتب» و«ماكتبش»)', r);
}
{
  const r = run(PORTAL, { pay_terms: 'كاش' }, { value: 5000, where: 'portal.request_submit', payTerms: 'immediate' });
  ok(r.ok === true && r.r && r.r.over === false, '١ج) نفس العميل وشروط الشركة «فوري» ⇒ بيعدي (الكاش مش ائتمان)', r);
}
{
  const r = run(STAFF, { pay_terms: 'كاش' }, { value: 5000, where: 'createguard.rest' });
  ok(r.ok === true, '١د) الستاف: السلوك زي ما هو (الجسم لسه بيتقرا لغير حساب البوابة)', r);
}
{
  const por = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
  ok(/where: 'portal\.contract_order', payTerms: c\.pay_terms/.test(por), '١هـ) portal.js:1798 بيبعت شرط العقد مش جسم العميل');
  ok(/where: 'portal\.request_submit', payTerms: out\.pay_terms/.test(por), '١و) portal.js:2228 بيبعت الشرط المحسوب (out.pay_terms)');
}

// ===== (٢) قفل السعر بعد أول دفعة =====
{
  const throwing = { prepare: () => ({ get: () => { throw new Error('disk I/O error'); } }) };
  let threw = false; try { TS.hasFirstPayment('OP-X', throwing); } catch (e) { threw = true; }
  ok(threw === true, '٢أ) فشل قراءة الدفعات ⇒ بيرمي (مش «مفيش دفعة») — والمستدعي بيعامله كأن فيه دفعة', threw);
}
{
  const noTable = { prepare: () => ({ get: () => { throw new Error('no such table: bol_payments'); } }) };
  let out = null; try { out = TS.hasFirstPayment('OP-X', noTable); } catch (e) { out = 'THREW'; }
  ok(out === false, '٢ب) جدول مش موجود ⇒ مفيش دفعة من النوع ده (سماح مقصود)', out);
}
{
  const hasRow = { prepare: () => ({ get: () => ({ c: 2 }) }) };
  ok(TS.hasFirstPayment('OP-X', hasRow) === true, '٢ج) فيه صف دفعة ⇒ true');
}
{
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  // ١ يناير ٢٠٢٧: الـcatch بقى بيسجّل القراءة المبلوعة (procsafe.note) قبل ما يرجّع fail-closed —
//   السلوك زي ما هو (_paid2 = true)، الفحص بقى بيسمح بأي كود بين قوسين الـcatch.
ok(/let _paid2 = true; try \{ _paid2 = require\('\.\/tripsplit'\)\.hasFirstPayment\(existing\.code\); \} catch \(e2\) \{[\s\S]{0,300}_paid2 = true;/.test(srv), '٢د) server.js:706 بيفشل مقفول (_paid2 = true في الـcatch)');
}
{
  const src = fs.readFileSync(path.join(ROOT, 'tripsplit.js'), 'utf8');
  ok(/no such table\/i\.test/.test(src) && /throw e;/.test(src), '٢هـ) tripsplit بيفرّق بين «جدول ناقص» و«فشل قراءة»');
}

console.log('\nCASH-BODY + PRICELOCK: ' + pass + ' ✓ / ' + fail + ' ✗');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
