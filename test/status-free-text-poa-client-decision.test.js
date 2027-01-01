'use strict';
// ============================================================================
// test/status-free-text-poa-client-decision.test.js (٢٨ ديسمبر ٢٠٢٦)
//   بند STATUS-FREE-TEXT-POA-CLIENT-DECISION: `poa_state` كان بيتقارن بنص حر و«قرار العميل»
//   تسميته مكتوبة في مكان واحد. الاتنين بقوا مفردات بمفاتيح (vocab.js) — والمقارنة على المعنى
//   (statuskeys.norm) مش على رسم الحروف. القيمة المخزّنة مابتتغيّرش.
//   التيست بيقيس: (أ) البوابة بتمسك كل صيغ «مستني توكيل» وبتعدّي «توكيل مرفوع»،
//   (ب) /api/public بيبعت المفردتين بعربي وإنجليزي، (ج) قرار العميل ليه تسمية من مصدر واحد.
//   node test/status-free-text-poa-client-decision.test.js
// ============================================================================
const H = require('./_evharness').boot('poa-vocab');
const D = require('../db');
const V = require('../vocab');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  // ١) المفردات نفسها: المفتاح بيتحل من العربي والإنجليزي وأشكال الكتابة
  ok(V.keyOf('مستني توكيل') === 'waiting', '١) «مستني توكيل» ⇒ waiting', V.keyOf('مستني توكيل'));
  ok(V.keyOf('مستنى توكيل') === 'waiting', '١) «مستنى توكيل» (ى) ⇒ نفس المفتاح', V.keyOf('مستنى توكيل'));
  ok(V.keyOf('بانتظار توكيل') === 'waiting', '١) «بانتظار توكيل» ⇒ نفس المفتاح', V.keyOf('بانتظار توكيل'));
  ok(V.keyOf('توكيل مرفوع') === 'raised' && V.keyOf('raised') === 'raised', '١) «توكيل مرفوع»/raised ⇒ raised', V.keyOf('توكيل مرفوع'));
  ok(V.keyOf('حاجة غريبة') === null, '١) قيمة مجهولة ⇒ مفيش مفتاح (مش تخمين)', V.keyOf('حاجة غريبة'));
  ok(V.isPoaWaiting('مستنى توكيل') === true && V.isPoaWaiting('توكيل مرفوع') === false, '١) isPoaWaiting بتقارن المعنى', 'ok');

  // ٢) قرار العميل: تسمية واحدة من مصدر واحد
  ok(V.bolDecisionLabel('objected', 'ar') === 'تحفظ العميل على التسليم', '٢) objected ⇒ عربي', V.bolDecisionLabel('objected', 'ar'));
  ok(V.bolDecisionLabel('objected', 'en') === 'Client objected to the delivery', '٢) objected ⇒ إنجليزي', V.bolDecisionLabel('objected', 'en'));
  ok(V.bolDecisionLabel('approved', 'ar') === 'موافقة العميل على البوليصة', '٢) approved ⇒ عربي', V.bolDecisionLabel('approved', 'ar'));

  // ٣) البوابة بقت بتقارن المفتاح — فحص **بنيوي** على المصدر (مش دليل سلوك):
  //    مفيش مقارنة نص حر بـ«مستني توكيل» في مسار الاعتماد، والتسمية من مصدر واحد.
  const fs = require('node:fs'); const path = require('node:path');
  const APPR = fs.readFileSync(path.join(__dirname, '..', 'approve.js'), 'utf8');
  ok(APPR.indexOf("require('./vocab').isPoaWaiting(r.poa_state)") > -1, '٣) بنيوي: الاعتماد بيستخدم isPoaWaiting', 'vocab');
  ok(APPR.indexOf("=== 'مستني توكيل'") === -1, '٣) بنيوي: مفيش مقارنة نص حر بـ«مستني توكيل» في approve.js', 'literal gone');
  const BOL = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
  ok(BOL.indexOf("require('./vocab').bolDecisionLabel(") > -1, '٣) بنيوي: تسمية قرار العميل من vocab (مصدر واحد)', 'bol');
  const OWN = fs.readFileSync(path.join(__dirname, '..', 'ownergate.js'), 'utf8');
  ok(OWN.indexOf('statuskeys').isPendingPoa ? true : OWN.indexOf('isPendingPoa') > -1, '٣) بنيوي: بوابة المالك بتستخدم isPendingPoa', 'ownergate');

  // ٤) المفردات في /api/public بعربي وإنجليزي
  const r3 = await H.call('GET', '/api/public');
  const j = r3.json || {};
  ok(Array.isArray(j.poa_states) && j.poa_states.length === 2, '٤) poa_states في /api/public', JSON.stringify(j.poa_states));
  ok((j.poa_states || []).every((x) => x.key && x.ar && x.en), '٤) كل حالة ليها مفتاح وعربي وإنجليزي', JSON.stringify(j.poa_states));
  ok(Array.isArray(j.bol_decisions) && j.bol_decisions.length === 2, '٤) bol_decisions في /api/public', JSON.stringify(j.bol_decisions));
  ok((j.bol_decisions || []).every((x) => x.key && x.ar && x.en), '٤) كل قرار ليه مفتاح وعربي وإنجليزي', JSON.stringify(j.bol_decisions));

  console.log('\n' + (fails ? 'FAILED ' + fails + '/' + checks : 'OK ' + checks + '/' + checks));
  H.done(null, { pass: checks - fails, fail: fails });
})();
