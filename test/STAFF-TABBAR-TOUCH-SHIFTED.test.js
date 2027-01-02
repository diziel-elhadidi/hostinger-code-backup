'use strict';
// ============================================================================
// test/STAFF-TABBAR-TOUCH-SHIFTED.test.js — ٢ يناير ٢٠٢٧ (بند ٣٦٧٢)
//   التاب بار السفلي في الستاف: اللمسة بتقع على تاب تاني.
//   السبب: الشريط بيحط ٧ تابات (٤ أقسام + الدليل + حسابي + الأدوار) بـ flex:1،
//   فكل تاب ~٥١px على شاشة ٣٦٠px، والنص الطويل (زي «الأدوار والصلاحيات») كان
//   بيطلع برّه صندوق التاب — فالضغط على النص المرئي بيقع في صندوق التاب اللي جنبه.
//   الإصلاح: صندوق التاب بيقص اللي برّاه (overflow:hidden) والنص بيتقصّ بنقط.
//   jsdom مابيحسبش layout، فالفحص بيقرا قواعد الـCSSOM الحقيقية من public/style.css
//   (نفس الملف اللي الشاشة بتحمّله) — مش بحث نص في الكود.
//   التشغيل: node test/STAFF-TABBAR-TOUCH-SHIFTED.test.js
// ============================================================================
function need(mod) {
  try { return require(mod); }
  catch (e) {
    console.log('✗ اعتماد التيست مش موجود: ' + mod + ' — شغّله أو اتأكد إن node_modules موجودة. الفحص مش هيعدّي من غير اعتماده.');
    process.exit(1);
  }
}
const N = require('./_named')('STAFF-TABBAR-TOUCH-SHIFTED');
const fs = require('node:fs'), path = require('node:path');
const { JSDOM } = need('jsdom');

const CSS = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');
const dom = new JSDOM('<!doctype html><html><head><style>' + CSS + '</style></head><body></body></html>', { pretendToBeVisual: true });
const W = dom.window;
const sheet = W.document.styleSheets[0];

// كل القواعد اللي بتخص .dz-tabs a (بما فيها اللي جوه @media)
function rules(sel) {
  const out = [];
  const walk = (list) => { for (const r of list) { if (r.cssRules) { walk(r.cssRules); continue; } if (r.selectorText && r.selectorText.split(',').some(x => x.trim() === sel)) out.push(r.style); } };
  walk(sheet.cssRules);
  return out;
}
const aRules = rules('.dz-tabs a');
N.ok(aRules.length >= 1, '١) الشريط السفلي عنده قاعدة .dz-tabs a في style.css الحقيقي', aRules.length);
const clips = aRules.some(st => st.getPropertyValue('overflow') === 'hidden' || st.getPropertyValue('overflow-x') === 'hidden');
N.ok(clips, '٢) صندوق التاب بيقص اللي برّاه — اللمسة ماتقعش على التاب اللي جنبه', aRules.map(st => st.getPropertyValue('overflow')).join('|'));

const spanRules = rules('.dz-tabs a>span');
N.ok(spanRules.length >= 1, '٣) نص التاب ليه قاعدة لوحده', spanRules.length);
const sp = spanRules[0] || { getPropertyValue: () => '' };
N.ok(sp.getPropertyValue('white-space') === 'nowrap', '٤) النص مابيتلفش (اللي بيلف بيطلع برّه الصندوق)', sp.getPropertyValue('white-space'));
N.ok(sp.getPropertyValue('text-overflow') === 'ellipsis', '٥) والنص الطويل بيتقصّر بنقط', sp.getPropertyValue('text-overflow'));
N.ok(sp.getPropertyValue('max-width') === '100%', '٦) ومحدود بعرض التاب', sp.getPropertyValue('max-width'));

// الشريط نفسه: التابات بتتقسم بالتساوي ومفيش تاب بياخد مساحة زيادة
const navRules = rules('.dz-tabs');
N.ok(navRules.some(st => /fixed/.test(st.getPropertyValue('position'))), '٧) الشريط مثبّت تحت (نفس الشريط اللي البند بيتكلم عنه)');
N.ok(aRules.some(st => /(^|\s)1(\s|$)/.test(st.getPropertyValue('flex'))), '٨) التابات بتتقسم بالتساوي (flex:1) — فكل واحدة ~٥١px على شاشة ٣٦٠', aRules.map(st => st.getPropertyValue('flex')).join('|'));
N.done();
