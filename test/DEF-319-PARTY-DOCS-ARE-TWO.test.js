'use strict';
// DEF-319-PARTY-DOCS-ARE-TWO — قرار محمد ٣١ ديسمبر ٢٠٢٦: ورق العميل = السجل التجاري + البطاقة الضريبية.
//   قبل التصليح كان في ٣ تعريفات مختلفة: البوابة ٢ (idverify) · تقرير التوثيق ٤ (docscore.requirements.parties)
//   · شاشة «نسبة توثيق حسابي» ٥ (docscore.PARTY_FIELDS.company). بعد التصليح التلاتة = ٢.
// node test/DEF-319-PARTY-DOCS-ARE-TWO.test.js
const H = require('./_evharness').boot('party-docs-two');
const D = H.D;
const DS = require('../docscore');
const IV = require('../idverify');
const RQ = require('../reqquote');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const addDoc = (code, kind) => H.ins('attachments', { entity: 'parties', ref_code: code, kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: D.now(), created_by: 'qa', review: 'معتمد', review_at: D.now(), status: 'معتمد' });
const mkParty = (code) => H.ins('parties', { code, name: 'عميل ' + code, type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 5000000 });

(async () => {
try {
  // ---------- ١) البوابة (الحقيقة) ----------
  const need = IV.requirements('client', 'شركة');
  ok(need.length === 2 && need.indexOf(IV.CR) > -1 && need.indexOf(IV.TAX) > -1, '١) بوابة الطلب: ٢ — السجل التجاري + البطاقة الضريبية', JSON.stringify(need));
  const gd = RQ.clientDocs; // مرجع
  mkParty('P2-OK'); addDoc('P2-OK', 'السجل التجاري'); addDoc('P2-OK', 'البطاقة الضريبية');
  const gate = gd('P2-OK');
  ok(gate.ok === true && gate.need.length === 2, '٢) reqquote.clientDocs: مطلوب ٢ والباب مفتوح بالورقين', JSON.stringify({ need: gate.need, ok: gate.ok }));

  // ---------- ٢) تقرير التوثيق (docscore requirements) ----------
  const reqs = DS.cfg().requirements.parties;
  const required = reqs.filter((r) => r.req).map((r) => r.ar);
  ok(required.length === 2, '٣) docscore.requirements.parties: المطلوب ٢ بس', JSON.stringify(required));
  ok(required.indexOf('السجل التجاري') > -1 && required.indexOf('البطاقة الضريبية') > -1, '٤) المطلوب هو الورقين نفسهم', JSON.stringify(required));
  ok(reqs.filter((r) => ['بطاقة الممثل القانوني', 'عقد التوريد الموقّع'].indexOf(r.ar) > -1).every((r) => r.req === false), '٥) بطاقة الممثل القانوني وعقد التوريد بقوا اختياريين (بقرار مكتوب)', JSON.stringify(reqs.filter((r) => !r.req).map((r) => r.ar)));
  const c = DS.compute('parties', 'P2-OK');
  ok(c.required_total === 2 && c.required_done === 2, '٦) compute: متحقق ٢ من ٢', c.required_done + '/' + c.required_total);
  ok((c.missing || []).length === 0, '٧) مفيش ناقص على حساب ورفه مكتمل', JSON.stringify(c.missing));

  // ---------- ٣) شاشة «نسبة توثيق حسابي» (partyScore) ----------
  const ps = DS.partyScoreOf('P2-OK');
  ok(ps.total === 2 && ps.done === 2, '٨) شاشة التوثيق: ٢ من ٢', ps.done + '/' + ps.total);
  ok(ps.pct === 100 && ps.missing.length === 0, '٩) النسبة ١٠٠٪ ومفيش ناقص', ps.pct + ' · ' + JSON.stringify(ps.missing));
  ok(ps.exempt === true, '١٠) الإعفاء من الديبوزيت بيتحقق بالورقين (قاعدة «شركة + ١٠٠٪» زي ما هي)', String(ps.exempt));
  mkParty('P2-ONE'); addDoc('P2-ONE', 'السجل التجاري');
  const ps1 = DS.partyScoreOf('P2-ONE');
  ok(ps1.total === 2 && ps1.done === 1 && ps1.pct === 50 && ps1.exempt === false, '١١) ورق واحد ⇒ ١ من ٢ و٥٠٪ ومش معفي', JSON.stringify({ done: ps1.done, total: ps1.total, pct: ps1.pct, exempt: ps1.exempt }));
  ok(ps1.missing.length === 1 && ps1.missing[0] === 'البطاقة الضريبية', '١٢) الناقص بالاسم = البطاقة الضريبية', JSON.stringify(ps1.missing));

  // ---------- ٤) الاختياري لسه بيتحسب لو موجود ----------
  addDoc('P2-OK', 'عقد توريد');
  const c2 = DS.compute('parties', 'P2-OK');
  ok(c2.required_done === 2 && c2.optional_done >= 1, '١٣) العقد المرفوع بيتحسب اختياري (مش مطلوب ومش ناقص)', JSON.stringify({ req: c2.required_done, opt: c2.optional_done }));

  // ---------- ٥) الشاشة اللي العميل بيشوفها (/api/portal/home) ----------
  const ck = H.sess(H.user('p2_client', 'portal', { party: 'P2-OK', perms: JSON.stringify({ owner: true }) }));
  const h = await H.call('GET', '/api/portal/home', { cookie: ck });
  const j = J(h) || {};
  ok(j.account_docs_total === 2 && j.account_docs_done === 2, '١٤) الشاشة: «المكتمل ٢ من ٢»', JSON.stringify({ total: j.account_docs_total, done: j.account_docs_done }));
  ok((j.account_docs_missing_ar || []).length === 0, '١٥) الشاشة مابتقولش ناقص على حساب مكتمل', JSON.stringify(j.account_docs_missing_ar));

  // ---------- ٦) الحساب الفردي مااتأثرش ----------
  H.ins('parties', { code: 'P2-IND', name: 'فرد', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
  const ind = DS.partyScoreOf('P2-IND');
  ok(ind.total === 2, '١٦) الفرد لسه ٢ (الرقم القومي + تليفون موثّق)', ind.total);
} catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e).toString().slice(0, 400)); }
console.log('\nDEF-319-PARTY-DOCS-ARE-TWO: ' + pass + ' ✓ / ' + fail + ' ✗');
H.done({ pass, fail }, { pass, fail });
process.exitCode = fail ? 1 : 0;
})();
