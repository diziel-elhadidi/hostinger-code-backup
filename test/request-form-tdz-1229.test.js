// ٢٩ ديسمبر ٢٠٢٦: requestForm كانت بترمي «Cannot access 'rcvName' before initialization» (TDZ)
//   فزرار «اطلب الآن» مكانش بيفتح الفورم خالص. التيست ده بيفتح الدالة فعلًا في DOM حقيقي (jsdom)
//   ويتأكد إنها بترسم الفورم من غير ما ترمي.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = process.env.DZ_APPJS || path.join(ROOT, 'public', 'app.js');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const src = fs.readFileSync(SRC, 'utf8');
const html = '<!doctype html><html><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/#/orders', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const emptyRes = () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
w.fetch = async () => emptyRes();
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
try { Object.defineProperty(w.navigator, 'geolocation', { value: { getCurrentPosition: (okcb) => okcb({ coords: { latitude: 0, longitude: 0, accuracy: 1 } }), watchPosition: () => 0, clearWatch() { } }, configurable: true }); } catch (e) { }
w.HTMLCanvasElement.prototype.getContext = () => ({ measureText: () => ({ width: 10 }), fillText() { }, clearRect() { }, beginPath() { }, moveTo() { }, lineTo() { }, stroke() { }, fill() { }, arc() { }, save() { }, restore() { }, translate() { }, scale() { }, setTransform() { } });
const ctx = dom.getInternalVMContext();   // سياق الصفحة الحقيقي: سكربت عادي، فتعريفات app.js العليا بتفضل متاحة
let loadErr = null;
try { vm.runInContext(src, ctx, { filename: 'app.js' }); } catch (e) { loadErr = e; }
(async () => {
  ok(!loadErr, '١) app.js اتحمّل في DOM من غير ما يرمي', loadErr && (loadErr.name + ': ' + loadErr.message));
  let callErr = null;
  try { await vm.runInContext('(async () => { const out = await requestForm(); return out; })()', ctx); } catch (e) { callErr = e; }
  ok(!callErr, '٢) requestForm() اشتغلت فعلًا من غير ReferenceError', callErr && (callErr.name + ': ' + callErr.message));
  ok(!(callErr && /before initialization/i.test(String(callErr.message))), '٣) مفيش TDZ على rcvName', callErr && callErr.message);
  const doc = w.document;
  const host = doc.querySelector('#app') || doc.querySelector('#main');
  ok(!!(host && host.children.length), '٤) الفورم اترسم في الصفحة', host ? 'أطفال: ' + host.children.length : 'مفيش حاوية');
  // كل خطوات الطلب بتتبني بنفس الدالة — لو فيه TDZ في أي جزء، الخطوة اللي بتوصله هترمي
  const stepErrs = [];
  for (const st of ['type', 'place', 'goods', 'ops', 'pay']) {
    try { await vm.runInContext('(async () => { await requestForm(' + JSON.stringify(st) + '); })()', ctx); } catch (e) { stepErrs.push(st + ': ' + e.message); }
  }
  ok(!stepErrs.length, '٥) كل خطوات الطلب (٥) بتفتح من غير TDZ', stepErrs.join(' · '));
  // «طلبات متعددة» — مسار تاني (contractForm) ظهر فيه TDZ على step على برود
  let multiErr = null;
  try { await vm.runInContext('(async () => { await contractForm("open"); })()', ctx); } catch (e) { multiErr = e; }
  ok(!multiErr, '٥ب) «طلبات متعددة» بتفتح من غير TDZ', multiErr && (multiErr.message + ' | ' + String(multiErr.stack || '').split('\n')[1]));
  const txt = (doc.body.textContent || '');
  ok(txt.indexOf('مكان التحميل') >= 0 || txt.indexOf('البضاعة') >= 0, '٦) خطوات الطلب ظاهرة (مكان التحميل/البضاعة)');
  console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
  dom.window.close();
  process.exit(fail ? 1 : 0);
})();
