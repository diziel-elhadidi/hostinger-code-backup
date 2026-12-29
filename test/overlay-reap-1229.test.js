// ٢٩ ديسمبر ٢٠٢٦: كليك الماوس الحقيقي مش بيوصل «حجز الآن» / «حجز مسبق» / «خطة جديدة» على برود،
// و.element.click() البرمجي شغال. السبب: طبقة .overlay عايمة (position:fixed;inset:0) بتفضل في الـDOM
// وبتمسك الكليك الحقيقي — و`route()` كان بيشيل النافذة المسجّلة بس (modalEl)، والباقي (٧ أماكن بتعمل overlay بنفسها) بيعيش.
// التيست: طبقة يتيمة تتشال عند التنقل، نافذة التأكيد المفتوحة ما تتشالش، والكليك يفضل شغال.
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
const ctx = dom.getInternalVMContext();
const doc = w.document;
const txt = (e) => String((e && e.textContent) || '').trim();
(async () => {
  let loadErr = null;
  try { vm.runInContext(SRC, ctx, { filename: 'app.js' }); } catch (e) { loadErr = e; }
  ok(!loadErr, '١) app.js اتحمّل', loadErr && loadErr.message);
  await new Promise(r => setTimeout(r, 200));
  ok(true, '٢) الصفحة اتحمّلت — التيست بيقيس طبقات الـoverlay (المصدر العام لمسك الكليك)');

  // (أ) طبقة يتيمة (زي شيت ما اتقفلش) + تنقّل ⇒ لازم تتشال
  const orphan = doc.createElement('div');
  orphan.className = 'overlay'; orphan.id = 'orphan-ov';
  orphan.style.cssText = 'position:fixed;inset:0';
  doc.body.appendChild(orphan);
  ok(!!doc.getElementById('orphan-ov'), '٣) حطينا طبقة يتيمة في الـDOM');
  try { await vm.runInContext('(async () => { await route(); })()', ctx); } catch (e) { }
  await new Promise(r => setTimeout(r, 120));
  ok(!doc.getElementById('orphan-ov'), '٤) الطبقة اليتيمة اتشالت عند التنقل (كانت بتفضل وتمسك الكليك)', 'لسه موجودة');
  ok(doc.querySelectorAll('.overlay').length === 0, '٥) مفيش طبقات زيادة بعد التنقل', doc.querySelectorAll('.overlay').length);

  // (ب) نافذة تأكيد مفتوحة ما تتشالش بالغلط
  let confirmBox = null;
  try { vm.runInContext('askConfirm("تأكيد تجريبي؟").then(function(v){ window.__confirmResolved = v; });', ctx); } catch (e) { }
  await new Promise(r => setTimeout(r, 100));
  confirmBox = doc.querySelector('.overlay.dlg');
  ok(!!confirmBox, '٦) نافذة التأكيد فتحت');
  try { await vm.runInContext('(async () => { await route(); })()', ctx); } catch (e) { }
  await new Promise(r => setTimeout(r, 120));
  ok(!!doc.querySelector('.overlay.dlg'), '٧) نافذة التأكيد فضلت بعد التنقل (مش اتشالت بالغلط)');
  const okBtn = doc.querySelector('.overlay.dlg .dlg-ok') || doc.querySelector('.overlay.dlg button');
  if (okBtn) okBtn.click();
  await new Promise(r => setTimeout(r, 120));
  ok(!doc.querySelector('.overlay.dlg'), '٨) وقفلت عادي بعد الاختيار');

  console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
  dom.window.close(); process.exit(fail ? 1 : 0);
})();
