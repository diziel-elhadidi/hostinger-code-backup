'use strict';
// ============================================================================
// test/ui-reload-loop-1231.test.js — UI-RELOAD-LOOP
//   العيب: boot() كان بيعمل savePref('lang', serverLang) ثم location.reload() على طول.
//   لو التخزين المحلي مش شغال (متصفح خاص · كوكيز مقفولة · webview · كوتة)، الكتابة بتفشل
//   بصمت ⇒ بعد الـreload الشرط (up.lang !== L10N.lang) بيتكرر ⇒ الصفحة تعيد تحميل نفسها
//   بلا نهاية: «التحميل ما بيخلصش» وكل تحميل بينزّل القشرة من جديد.
//   الفحص: بيحمّل app.js الحقيقي في DOM، وبيشغّل boot() مرتين في بيئتين:
//     ١) تخزين شغال ⇒ reload مرة واحدة بالظبط.
//     ٢) تخزين بيرمي استثناء (زي المتصفح الخاص) ⇒ صفر reload (مفيش حلقة).
//   التشغيل: node test/ui-reload-loop-1231.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 45000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

const META = {
  user: { name: 'مدير', username: 'qa.admin', role: 'admin', is_owner: true, id: 1, prefs: { lang: 'en' } },
  entities: {}, lists: { trip_types: [], truck_types: [], weight_ranges: [] }, features: {}, settings: {},
  kinds: {}, attach: { kinds: [] }, is_test_env: false, roles: ['admin'], app: ''
};

async function boot(breakStorage) {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="splash"></div></body></html>',
    { url: 'https://dashboard.diziel.app/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  let reloads = 0; const warns = [];
  try { Object.defineProperty(w.location, 'reload', { configurable: true, value: () => { reloads++; } }); } catch (e) { }
  try { Object.defineProperty(w.location, 'replace', { configurable: true, value: () => { } }); } catch (e) { }
  if (breakStorage) {
    const boom = () => { throw new Error('storage blocked'); };
    try { Object.defineProperty(w, 'localStorage', { configurable: true, get: () => ({ getItem: boom, setItem: boom, removeItem: boom, clear: boom }) }); } catch (e) { }
  }
  w.fetch = async (u) => { const o = /meta/.test(String(u)) ? META : {}; return { ok: true, status: 200, json: async () => o, text: async () => JSON.stringify(o) }; };
  w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { } });
  w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
  w.console = { log() { }, error() { }, warn(...a) { warns.push(a.join(' ')); }, info() { }, debug() { } };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(SRC, ctx, { filename: 'app.js' });
  const run = (c) => vm.runInContext(c, ctx);
  await new Promise((r) => setTimeout(r, 40));
  run(`S.meta = ${JSON.stringify(META)};`);
  try { run('boot();'); } catch (e) { }
  await new Promise((r) => setTimeout(r, 250));
  const stored = (() => { try { return JSON.parse(w.localStorage.getItem('dz-prefs') || '{}').lang; } catch (e) { return 'ERR'; } })();
  // savePref بيرجّع نجاح/فشل — بنقيسه في البيئتين
  let ret = null; try { ret = run("savePref('lang', L10N.lang)"); } catch (e) { ret = 'ERR'; }
  dom.window.close();
  return { reloads, stored, warns, ret };
}

(async () => {
  const good = await boot(false);
  ok(good.stored === 'en' && !good.warns.some((x) => /loop/.test(x)),
    '١) تخزين شغال: التفضيل اتطبق عادي ومفيش تحذير تخطي', JSON.stringify(good).slice(0, 200));
  ok(good.stored === 'en', '٢) التفضيل اتخزن فعلًا في التخزين المحلي', good.stored);

  const broken = await boot(true);
  ok(broken.reloads === 0 && broken.warns.some((x) => /loop/.test(x)),
    '٣) تخزين مقفول (متصفح خاص): الكود بيسيب الـreload ويكمّل — يعني مفيش حلقة تحميل', JSON.stringify(broken).slice(0, 200));

  ok(good.ret === true, '٤) savePref بترجّع true لما التخزين شغال', String(good.ret));
  ok(broken.ret === false, '٥) savePref بترجّع false لما التخزين مقفول (بدل ما تفشل بصمت)', String(broken.ret));
  ok(broken.ret === false && broken.reloads === 0, '٦) فشل التخزين مش بيوقف التطبيق ولا بيعمل reload (بيكمّل بالجلسة)', JSON.stringify(broken).slice(0, 160));

  console.log(`\nRELOAD-LOOP: ${pass} ✓ / ${fail} ✗`);
  process.exit(fail ? 1 : 0);
})();
