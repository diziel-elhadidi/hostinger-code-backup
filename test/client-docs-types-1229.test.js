// ٢٩ ديسمبر ٢٠٢٦: «حسابي ← مستنداتي» كانت قايمة الأنواع مكتوبة بإيد («بطاقة / سجل تجاري» و«مستند آخر»)،
// ومفيش اختيار بينتج «السجل التجاري» ولا «البطاقة الضريبية» — وهما شرط بوابة الطلب لحساب شركة.
// التيست بيفتح الشاشة فعليًا ويقرا الاختيارات من القايمة اللي السيرفر رجّعها، وبيرفع مستند ويتحقق من النوع اللي اتبعت.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(process.env.APP_SRC || path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const DQ = require(path.join(ROOT, 'docreqs.js'));
const dom = new JSDOM('<!doctype html><html><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>', { url: 'https://dashboard.diziel.app/client/#/account', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const TYPES = DQ.TYPES.map(t => ({ ar: t.ar, en: t.en, required: !!t.required, party: t.party }));
const DOCS_REPLY = { docs: [], cargo_photos: [], types: TYPES, party_kind: 'company', required: DQ.requiredFor('شركة') };
let posted = null;
w.fetch = async (url, opt) => {
  const u = String(url || '');
  const mk = (obj) => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => obj, text: async () => JSON.stringify(obj) });
  if (u.indexOf('portal/docs') >= 0 && opt && String(opt.method || '').toUpperCase() === 'POST') { try { posted = JSON.parse(opt.body); } catch (e) { posted = { raw: opt.body }; } return mk({ ok: true, id: 1, kind: posted && posted.kind }); }
  if (u.indexOf('portal/docs') >= 0) return mk(DOCS_REPLY);
  return mk({});
};
w.matchMedia = () => ({ matches: false, addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.HTMLCanvasElement.prototype.getContext = () => ({ measureText: () => ({ width: 10 }), fillText() { }, clearRect() { }, beginPath() { }, moveTo() { }, lineTo() { }, stroke() { }, fill() { }, arc() { }, save() { }, restore() { }, translate() { }, scale() { }, setTransform() { } });
const ctx = dom.getInternalVMContext();
let loadErr = null; try { vm.runInContext(SRC, ctx, { filename: 'app.js' }); } catch (e) { loadErr = e; }
const doc = w.document;
const txt = (e) => String((e && e.textContent) || '').trim();
(async () => {
  ok(!loadErr, '١) app.js اتحمّل', loadErr && loadErr.message);
  await new Promise(r => setTimeout(r, 150));
  vm.runInContext("S.meta = { user: { name: 'عميل تيست', username: '01007776666' }, attach: { kinds: [] }, settings: {} }; PORTAL.home = { party: { name: 'شركة النيل للتجارة', code: 'CD-021' }, perms: { accounts: true, owner: true }, lists: {} }; PORTAL.accTab = 'docs';", ctx);
  let err = null;
  try { await vm.runInContext('(async () => { const el = portalDocsPane(); document.body.appendChild(el); })()', ctx); } catch (e) { err = e; }
  ok(!err, '٢) شاشة «مستنداتي» اترسمت', err && err.message);
  await new Promise(r => setTimeout(r, 250));
  ok(!!doc.querySelector('input[type="file"]'), '٣) خانة الرفع ظهرت');
  const sel = doc.querySelector('select[aria-label="نوع المستند"]');
  ok(!!sel, '٤) قايمة نوع المستند موجودة');
  const opts = sel ? [...sel.options].map(o => o.value) : [];
  ok(opts.includes('السجل التجاري'), '٥) القايمة فيها «السجل التجاري»', JSON.stringify(opts));
  ok(opts.includes('البطاقة الضريبية'), '٦) القايمة فيها «البطاقة الضريبية»', JSON.stringify(opts));
  ok(!opts.includes('بطاقة / سجل تجاري'), '٧) النوع القديم اللي مش معروف مش موجود', JSON.stringify(opts));
  ok(sel && sel.value === 'السجل التجاري', '٨) الافتراضي أول نوع مطلوب للشركة', sel && sel.value);
  ok(opts.every(o => DQ.typeOf(o)), '٩) كل اختيار نوع معروف عند الفاليديشن', JSON.stringify(opts.filter(o => !DQ.typeOf(o))));
  // رفع مستند فعليًا: النوع اللي بيتبعت للسيرفر هو نفس نص الاختيار
  if (sel) sel.value = 'البطاقة الضريبية';
  const fileInp = doc.querySelector('input[type="file"]');
  ok(!!fileInp, '١٠) خانة الرفع موجودة');
  if (fileInp && sel) {
    const f = new w.File(['x'], 'tax.pdf', { type: 'application/pdf' });
    Object.defineProperty(fileInp, 'files', { value: [f], configurable: true });
    fileInp.dispatchEvent(new w.Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 400));
  }
  ok(posted && posted.kind === 'البطاقة الضريبية', '١١) النوع المرفوع للسيرفر = «البطاقة الضريبية» بالحرف', posted && JSON.stringify(posted).slice(0, 120));
  console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
  dom.window.close(); process.exit(fail ? 1 : 0);
})();
