'use strict';
// test/uj-order-19-draft-device.test.js — UJ-ORDER-19
//   المسودة كانت في الذاكرة بس (PORTAL.reqDraft) فأول refresh كان الفورم كله بيروح.
//   المطلوب: تتحفظ على الجهاز (localStorage) · ترجع بعد refresh · تتمسح بعد الإرسال الناجح.
//   السلوك هنا حقيقي (بنشغّل الدوال في vm بـlocalStorage مزيّف)؛ التوصيل في الفورم بالكود.
//   node test/uj-order-19-draft-device.test.js
const fs = require('node:fs'); const path = require('node:path'); const vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public/app.js'), 'utf8');

// ---- ١) السلوك: حفظ/استرجاع/مسح على جهاز مزيّف ----
const store = new Map();
const localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
};
const i = APP.indexOf("const REQ_DRAFT_KEY = 'dz.reqDraft.v1';");
const j = APP.indexOf("const REQ_STEPS = ['بيانات الطلب'];");
ok(i > -1 && j > i, 'لقيت بلوك المسودة (حفظ/استرجاع/مسح) في public/app.js — لو مش موجود، البند مش متبني');
// بلوك مش موجود = فشل مسمّى، مش كراش
let src = '';
if (i > -1 && j > i) src = APP.slice(i, j);
else src = 'const reqDraftSave = () => {}; const reqDraftLoad = () => null; const reqDraftClear = () => {}; const REQ_DRAFT_KEY = "dz.reqDraft.v1";';
const ctx = { localStorage, JSON, String, console };
vm.createContext(ctx);
vm.runInContext(src + '\n;' +
  'globalThis.__s=(typeof reqDraftSave==="function")?reqDraftSave:(function(){});' +
  'globalThis.__l=(typeof reqDraftLoad==="function")?reqDraftLoad:(function(){return null;});' +
  'globalThis.__c=(typeof reqDraftClear==="function")?reqDraftClear:(function(){});' +
  'globalThis.__k=(typeof REQ_DRAFT_KEY!=="undefined")?REQ_DRAFT_KEY:"dz.reqDraft.v1";', ctx);

ok(!ctx.__l(), 'مفيش مسودة قبل أي حفظ (بترجع null)');
const draft = { code: 'OF-9', cargo: ['cement'], tons: '20', w: { from_place: 'القاهرة', to_place: 'الإسكندرية' }, step: 1 };
ctx.__s(draft);
ok(store.has(ctx.__k), 'الحفظ حط المسودة على الجهاز بمفتاح ' + ctx.__k);
const back = ctx.__l();
ok(back && back.code === 'OF-9' && back.w && back.w.from_place === 'القاهرة', 'الاسترجاع بيرجّع نفس المسودة', back);
ok(Array.isArray(back && back.cargo) && back.cargo[0] === 'cement', 'المصفوفات (البضاعة) راجعة زي ما هي');
ctx.__s({ code: 'OF-10' });
ok((ctx.__l() || {}).code === 'OF-10', 'الحفظ التاني بيستبدل الأول (مسودة واحدة بس)');
ctx.__c();
ok(!ctx.__l(), 'المسح بيشيل المسودة من الجهاز');
ctx.__s(null);
ok(ctx.__l() && ctx.__l().code === undefined, 'حفظ قيمة فاضية مش بيكسر');

// ---- ٢) التوصيل في الفورم ----
ok(/const snapshot = \(\) => \{ PORTAL\.reqDraft = \{/.test(APP), 'snapshot() لسه بتبني المسودة زي ما هي');
const snapLine = (APP.match(/const snapshot = \(\) => \{[\s\S]*?\n/) || [''])[0];
ok(/reqDraftSave\(PORTAL\.reqDraft\)/.test(snapLine), 'كل snapshot بتحفظ المسودة على الجهاز', snapLine.slice(-80));
ok(/if \(!PORTAL\.reqDraft\) \{ const _sd = reqDraftLoad\(\); if \(_sd\) PORTAL\.reqDraft = _sd; \}/.test(APP), 'الفورم بيرجّع المسودة من الجهاز لو الذاكرة فاضية (بعد refresh)');
ok(/api\('portal\/requests', \{ method: 'POST', body: b \}\); PORTAL\.reqDraft = null; reqDraftClear\(\);/.test(APP), 'بعد الإرسال الناجح: المسودة بتتمسح من الذاكرة ومن الجهاز');
const iRestore = APP.indexOf('if (!PORTAL.reqDraft) { const _sd = reqDraftLoad();');
const iSnap = APP.indexOf('const snapshot = () =>');
ok(iRestore > -1 && iRestore < iSnap, 'الاسترجاع قبل أول snapshot (مش بيحفظ فوق المسودة المحفوظة)');

// ---- ٣) المراجعة متوصلة فعلاً بالفورم ----
ok(/if \(reviewPane\.parentNode !== paneA\) paneA\.append\(reviewPane\); buildReview\(\);/.test(APP), 'المراجعة بتتضاف للفورم وبتتحدّث مع كل رسم (كانت مبنية ومش موصولة)');
const iRender = APP.indexOf('if (reviewPane.parentNode !== paneA)');
const iBuild = APP.indexOf('const buildReview = () =>');
ok(iRender > -1 && iBuild > -1 && iRender > iBuild, 'التحديث في render() بعد تعريف buildReview');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
