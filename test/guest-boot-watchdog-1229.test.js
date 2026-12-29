// ٢٩ ديسمبر ٢٠٢٦: زائر من غير جلسة كان بيقف على السبلاش للأبد على برود.
// السبب البنيوي: صفحة البيت في برود بتتحقن فيها محتويات SSR جوه #app، والحراستين (٣ث و٢٠ث)
// كانوا بيقيسوا «#app فاضي» — فمش بيشتغلوا خالص لو بوت الزائر وقع، والزائر يفضل على السبلاش.
// التيست بيحاكي ده: #app مليان SSR + بوت بيفشل ⇒ لازم الشاشة توصل للدخول.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(process.env.APP_SRC || path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const HTML = '<!doctype html><html dir="rtl"><body>'
  + '<div id="splash" aria-hidden="true"><div class="sp">…</div></div>'
  + '<div id="app"><div class="dz-ssr-staff"><a href="/staff/">دخول لوحة التشغيل</a></div><div class="sx-ssr" id="ssr-root"><h1>نقل بري</h1></div></div>'
  + '<div id="toast"></div></body></html>';
const dom = new JSDOM(HTML, { url: 'https://dashboard.diziel.app/', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async () => ({ ok: false, status: 401, headers: { get: () => 'application/json' }, json: async () => ({ error: 'سجّل الدخول' }), text: async () => '{"error":"سجّل الدخول"}' });
w.matchMedia = () => ({ matches: false, addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.HTMLCanvasElement.prototype.getContext = () => ({ measureText: () => ({ width: 10 }), fillText() { }, clearRect() { }, beginPath() { }, moveTo() { }, lineTo() { }, stroke() { }, fill() { }, arc() { }, save() { }, restore() { }, translate() { }, scale() { }, setTransform() { } });
const ctx = dom.getInternalVMContext();
const doc = w.document;
const txt = (e) => String((e && e.textContent) || '').trim();
(async () => {
  let loadErr = null;
  try { vm.runInContext(SRC, ctx, { filename: 'app.js' }); } catch (e) { loadErr = e; }
  ok(!loadErr, '١) app.js اتحمّل', loadErr && loadErr.message);
  // الزائر: مفيش أي شاشة اترسمت (بوت وقع قبل الرسم) — بنعطّل كل مسارات الرسم عشان نقيس الحراسة نفسها
  try { vm.runInContext("boot = async function () { window.__bootCalls = (window.__bootCalls||0) + 1; throw new Error('guest boot failed'); }; showLogin = function(){ window.__loginCalls = (window.__loginCalls||0)+1; }; bootFail = function(){ window.__bootFailCalls = (window.__bootFailCalls||0)+1; };", ctx); } catch (e) { }
  await new Promise(r => setTimeout(r, 4200));   // الحراسة الأولى بعد ٣ ثواني
  const calls = vm.runInContext('window.__bootCalls || 0', ctx);
  ok(calls >= 1, '٢) الحراسة شغلت البوت تاني رغم إن #app مليان محتوى SSR (كانت بتقيس «#app فاضي»)', '#app=' + txt(doc.getElementById('app')).slice(0, 40) + ' · bootCalls=' + calls);
  console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
  dom.window.close(); process.exit(fail ? 1 : 0);
})();
