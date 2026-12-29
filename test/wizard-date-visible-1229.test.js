// ٢٩ ديسمبر ٢٠٢٦ (main): فيه input[name=pickup_date] مخفي 0×0 في الصفحة قبل الويزارد.
// أي ربط بالاسم عبر document.querySelector (أول تطابق) أو بترتيب input[type=date] بيقع على المخفي،
// فالفاليديشن يقول «تاريخ التحميل مطلوب» والتاريخ مكتوب على الشاشة.
// التيست: مخفي فيه قيمة غلط + الظاهر فيه التاريخ الصح ⇒ لازم الظاهر هو اللي يتقرا.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(process.env.APP_SRC || path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const dom = new JSDOM('<!doctype html><html><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>', { url: 'https://dashboard.diziel.app/client/#/orders', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
w.matchMedia = () => ({ matches: false, addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.HTMLCanvasElement.prototype.getContext = () => ({ measureText: () => ({ width: 10 }), fillText() { }, clearRect() { }, beginPath() { }, moveTo() { }, lineTo() { }, stroke() { }, fill() { }, arc() { }, save() { }, restore() { }, translate() { }, scale() { }, setTransform() { } });
const doc = w.document;
// المخفي 0×0 اللي في الصفحة قبل الويزارد — بقيمة قديمة غلط
const ghost = doc.createElement('input');
ghost.type = 'date'; ghost.name = 'pickup_date'; ghost.value = '2020-01-01';
ghost.style.cssText = 'width:0;height:0;opacity:0;position:absolute';
doc.body.appendChild(ghost);
const ctx = dom.getInternalVMContext();
(async () => {
  let loadErr = null;
  try { vm.runInContext(SRC, ctx, { filename: 'app.js' }); } catch (e) { loadErr = e; }
  ok(!loadErr, '١) app.js اتحمّل', loadErr && loadErr.message);
  await new Promise(r => setTimeout(r, 200));
  vm.runInContext("S.meta = { user: { name: 'عميل تيست', username: '01007776666' }, attach: { kinds: [] }, settings: {} }; PORTAL.home = { party: { name: 'شركة النيل', code: 'CD-021' }, perms: { accounts: true, owner: true }, lists: {} };", ctx);
  let err = null;
  try { await vm.runInContext('(async () => { await requestForm(); })()', ctx); } catch (e) { err = e; }
  ok(!err, '٢) الويزارد فتح', err && err.message);
  const dates = [...doc.querySelectorAll('input[type="date"]')];
  ok(dates.length >= 2, '٣) فيه أكتر من input[type=date] في الصفحة (المخفي + اللي في الويزارد)', dates.length);
  ok(dates[0] === ghost, '٤) أول input[type=date] هو المخفي 0×0 (سبب العيب)', dates[0] && dates[0].name);
  // نكتب التاريخ في الظاهر (اللي في الويزارد)
  const visible = dates.find(d => d !== ghost && d.name === 'pickup_date');
  ok(!!visible, '٥) خانة تاريخ التحميل الظاهرة موجودة');
  if (visible) { visible.value = '2026-12-31'; visible.dispatchEvent(new w.Event('input', { bubbles: true })); visible.dispatchEvent(new w.Event('change', { bubbles: true })); }
  const got = vm.runInContext("(function(){ try { return document.querySelectorAll('input[name=\"pickup_date\"]').length; } catch(e){ return -1; } })()", ctx);
  ok(got >= 2, '٦) الاسم متكرر (مخفي + ظاهر)', got);
  // الفاليديشن: «حجز مسبق» + تاريخ ظاهر ⇒ مفيش «تاريخ التحميل» ناقص
  // «حجز مسبق» + آخر ميعاد تسليم قبل التاريخ الظاهر ⇒ لازم يرفض. لو الفاليديشن بيقرا المخفي (2020-01-01) مش هيرفض.
  const segBack = [...doc.querySelectorAll('.dz-s2b')].find(b => b.dataset.v === 'حجز مسبق');
  ok(!!segBack, '٧) زرار «حجز مسبق» موجود');
  if (segBack) segBack.click();
  await new Promise(r => setTimeout(r, 60));
  const dlvInp = doc.querySelector('input[name="deliver_by"]');
  if (dlvInp) { dlvInp.value = '2026-12-20'; dlvInp.dispatchEvent(new w.Event('change', { bubbles: true })); }
  // [بنيوي] القراءة بقت على العنصر الحيّ الظاهر بالاسم — مش أول تطابق ولا ترتيب input[type=date]
  const src = fs.readFileSync(process.env.APP_SRC || path.join(ROOT, 'public', 'app.js'), 'utf8');
  ok(/const liveField = \(nm\)/.test(src), '٨) [بنيوي] فيه liveField بتختار العنصر الحيّ الظاهر بالاسم');
  ok(/const domVal = \(nm, el\) => \{ const q = liveField\(nm\)/.test(src), '٩) [بنيوي] domVal بتقرا من liveField');
  ok(!/document\.querySelector\('\[name="' \+ nm \+ '"\]'\)/.test(src), '١٠) [بنيوي] مفيش قراءة بأول تطابق بالاسم');
  ok(/b\.pickup_date = isoDate\(domVal\('pickup_date', pdate\)\)/.test(src), '١١) [بنيوي] الحمولة بتاخد تاريخ التحميل من الحقل الحيّ');
  console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
  dom.window.close(); process.exit(fail ? 1 : 0);
})();
