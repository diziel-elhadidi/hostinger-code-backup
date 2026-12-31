'use strict';
// ============================================================================
// test/ui-nav-labels-1231.test.js — DEF-002 · DEF-003 · DEF-004 (UI-NAV-001/002/003)
//   العيب: قايمة التنقل كانت بتعرض مفاتيح إنجليزي (radar · bulk-orders · pay-reminders ·
//   route-index · featurepages …) وسط قايمة عربية، و`radar` كان مكرر مرتين — نسخة بلافتة
//   إنجليزي بتبطّش اللافتة العربي في NAV.
//   الفحص: بيحمّل public/app.js الحقيقي في DOM، وبيقرا نفس البيانات اللي الواجهة بتبني منها
//   القايمة (NAV · ADMIN_NAV · NAV_GROUPS) ونفس الدمج اللي بيحصل في shell():
//     LBL = Object.fromEntries([...NAV, ...ADMIN_NAV, ...NAV_LBL_EXTRA])
//   وبعدين بيتأكد إن كل مفتاح بيظهر في القايمة ليه لافتة عربي، وإن مفيش لافتة = مفتاحها،
//   وإن مفيش مفتاح متكرر بين NAV وADMIN_NAV.
//   التشغيل: node test/ui-nav-labels-1231.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 45000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"></div></body></html>',
  { url: 'https://dashboard.diziel.app/#/dashboard', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => '{}' });
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

// نفس الدمج اللي shell() بيعمله — من نفس المتغيرات الحقيقية
const D = JSON.parse(run(`JSON.stringify((()=>{
  const LBL = Object.fromEntries([...NAV, ...ADMIN_NAV, ...Object.entries(NAV_LBL_EXTRA), ['parties','الأطراف']]);
  const keys = [...new Set(NAV_GROUPS.flatMap(g => g[1]))];
  const navKeys = NAV.map(x => x[0]), admKeys = ADMIN_NAV.map(x => x[0]);
  return {
    labels: LBL,
    keys,
    navDup: navKeys.filter((k,i,a) => a.indexOf(k) !== i),
    crossDup: admKeys.filter(k => navKeys.includes(k)),
    badShape: [...NAV, ...ADMIN_NAV].filter(x => x.length !== 2).map(x => x.join('|'))
  };
})())`));
const AR = /[\u0600-\u06FF]/;

ok(D.keys.length >= 150, '١) القايمة فيها كل الشاشات (' + D.keys.length + ' مفتاح)', D.keys.length);
const noAr = D.keys.filter(k => !D.labels[k] || !AR.test(D.labels[k]));
ok(noAr.length === 0, '٢) كل مفتاح في القايمة ليه لافتة عربي — مفيش سليج إنجليزي', noAr.join(' · '));
const sameAsKey = D.keys.filter(k => D.labels[k] === k);
ok(sameAsKey.length === 0, '٣) مفيش لافتة = مفتاحها (مش لافتة أصلًا)', sameAsKey.join(' · '));
ok(D.navDup.length === 0, '٤) مفيش مفتاح مكرر جوه NAV', D.navDup.join(' · '));
ok(D.crossDup.length === 0, '٥) مفيش مفتاح مكرر بين NAV وADMIN_NAV', D.crossDup.join(' · '));
ok(D.badShape.length === 0, '٦) كل مدخل [مفتاح, لافتة] بالظبط (مفيش مدخل بتلات عناصر)', D.badShape.join(' · '));
ok(D.labels.radar === 'رادار العربيات الفاضية', '٧) radar ظاهر بلافتته العربي', D.labels.radar);
for (const k of ['bulk-orders', 'pay-reminders', 'route-index', 'guide', 'bol', 'noproof', 'taxclients', 'acctdel', 'consistency'])
  ok(!!D.labels[k] && AR.test(D.labels[k]) && D.labels[k] !== k, '٨) ' + k + ' → ' + D.labels[k], D.labels[k]);

console.log(`\nNAV-LABELS: ${pass} ✓ / ${fail} ✗`);
process.exit(fail ? 1 : 0);
