'use strict';
// ============================================================================
// ORDERFLOW-NAV-AND-ASSIGN — أمر محمد ١ يناير ٢٠٢٧ (عبر main): «شاشة موجودة ومحدش يقدر يوصلها».
//   (أ) الباب: البند «مسار الطلبات» لازم يبقى **صف في القايمة** (NAV_GROUPS) — مش بس مفتاح في NAV
//       بيظهر في البحث. والضغط عليه يودّي `#/orderflow`. واللي مش مبيعات/إدارة/تشغيل مايشوفهوش.
//   (ب) التوزيع: قايمة مندوبين من orderflow/pool جنب «خده لنفسي»، والزرار يبعت {to: emp}.
//       قايمة فاضية ⇒ سبب مكتوب. و«خده لنفسي» لما يرد ٤٠٠ «مش مربوط بموظف مبيعات» ⇒ رسالة مفهومة.
//   (ج) سجل الأحداث من orderflow/events/<code> — الأحدث الأول.
//   كله بيرندر الشاشة الحقيقية من public/orderflow.js و public/app.js في jsdom.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const need = (m) => { try { return require(m); } catch (e) { return require(path.join('/workspace/fix2/node_modules', m)); } };
const { JSDOM } = need('jsdom');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 280) : '')); } else console.log('✓ ' + l); };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const OF = fs.readFileSync(path.join(__dirname, '..', 'public', 'orderflow.js'), 'utf8');
function sliceFn(src, marker) {
  const i = src.indexOf(marker); if (i < 0) throw new Error('مش لاقي ' + marker);
  let d = 0, started = false;
  for (let k = src.indexOf('{', i); k < src.length; k++) {
    const c = src[k];
    if (c === '"' || c === "'" || c === '`') { const q = c; k++; while (k < src.length) { if (src[k] === '\\') { k += 2; continue; } if (src[k] === q) break; k++; } continue; }
    if (c === '{') { d++; started = true; } else if (c === '}') { d--; if (started && !d) return src.slice(i, k + 1); }
  }
  throw new Error('قوس مش مقفول: ' + marker);
}
const SRC_H = sliceFn(APP, 'function h(tag, attrs, ...kids)');
const lineOf = (src, marker) => { const i = src.indexOf(marker); if (i < 0) throw new Error('مش لاقي ' + marker); const j = src.indexOf('\n', i); return src.slice(i, j); };
// بيطلّع التعبير بس من سطر تعريف: يشيل البادئة والفاصلة المنقوطة والتعليق
const exprOf = (src, marker, prefix) => {
  let t = lineOf(src, marker).slice(prefix.length);
  const c = t.indexOf('//'); if (c >= 0) t = t.slice(0, c);
  return t.trim().replace(/;+$/, '').trim();
};

function mkdom() {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'https://x.test/#/dashboard', pretendToBeVisual: true });
  const { document, window } = dom.window;
  const tr = (s) => String(s == null ? '' : s);
  const h = new Function('document', 'tr', 'TR_ATTR', 'guard', SRC_H + '; return h;')(document, tr, new Set(), (el, fn) => fn);
  return { dom, document, window, h, tr };
}

(async () => {
 try {
  // ---------- (أ) الباب ----------
  const A = mkdom();
  const navGroups = new Function('return (' + exprOf(APP, 'const NAV_GROUPS = ', 'const NAV_GROUPS = ') + ');')();
  const salesGroup = navGroups.find(([g]) => g.indexOf('المبيعات') >= 0);
  ok(!!salesGroup && salesGroup[1].includes('orderflow'), '(١) «مسار الطلبات» بقى صف في قسم «المبيعات والعملاء» في القايمة', salesGroup && salesGroup[1].join(','));

  // الاسم جاي من NAV — وorderflow.js هو اللي بيضيفه
  const NAV = new Function('return (' + exprOf(APP, 'const NAV = [', 'const NAV = ') + ');')();
  const OFIIFE = OF.slice(OF.indexOf('(function () {'), OF.indexOf('window.DZ_ORDERFLOW = async function'));
  new Function('NAV', 'document', OFIIFE)(NAV, A.document);
  const LBL = Object.fromEntries(NAV);
  ok(LBL['orderflow'] === 'مسار الطلبات', '(٢) اسم البند في القايمة «مسار الطلبات» (مش مفتاح لاتيني)', LBL['orderflow']);

  // صلاحية: مبيعات · إدارة · تشغيل بس
  // allowed بقى على أكتر من سطر — بناخد من تعريفه لحد `S.allowed = allowed`
  const _ai = APP.indexOf('const allowed = (k) =>'); const _ae = APP.indexOf('S.allowed = allowed', _ai);
  const allowedExpr = APP.slice(_ai + 'const allowed = '.length, _ae).replace(/;\s*$/, '').trim();
  const allowedFor = (role) => new Function('m', '_allowedBase', 'return (' + allowedExpr + ');')({ user: { role: role, id: 1 } }, () => true);
  ['sales', 'admin', 'executive', 'operations'].forEach((r) => ok(allowedFor(r)('orderflow') === true, '(٣) ' + r + ' بيشوف الباب'));
  ['finance', 'data', 'reviewer', 'driver'].forEach((r) => ok(allowedFor(r)('orderflow') === false, '(٤) ' + r + ' مايشوفش الباب'));

  // الضغط على البند فعلًا بيودّي #/orderflow
  const linkSrc = exprOf(APP, 'const link = (k) =>', 'const link = ');
  const icon = () => A.document.createElement('i');
  const link = new Function('h', 'LBL', 'cur', 'ACC_TABS', 'E', 'S', 'icon', 'NAV_IC', 'accPill', 'PILL_TIP', 'return (' + linkSrc + ');')(
    A.h, LBL, 'dashboard', [], {}, {}, icon, {}, () => null, {});
  const a = link('orderflow');
  A.document.getElementById('root').appendChild(a);
  ok(a.getAttribute('href') === '#/orderflow', '(٥) البند بيروح على #/orderflow', a.getAttribute('href'));
  ok(String(a.textContent).indexOf('مسار الطلبات') >= 0, '(٦) ونصه ظاهر في القايمة', a.textContent);
  // jsdom مش بينفّذ التنقّل الافتراضي لروابط الـhash، فبنثبت الطرفين: البند بيشاور على #/orderflow،
  // والراوتر الحقيقي بيعرف يفتح المفتاح ده على الشاشة (السطر نفسه من app.js) — والشاشة بتترسم فعلًا في (ب).
  const routeLine = lineOf(APP, "k === 'orderflow' && window.DZ_ORDERFLOW");
  ok(routeLine.indexOf("k === 'orderflow' && window.DZ_ORDERFLOW") >= 0, '(٧) الراوتر بيعرف #/orderflow وبيشغّل الشاشة', routeLine.slice(0, 120));

  // ---------- (ب) التوزيع + (ج) السجل ----------
  const B = mkdom();
  const calls = []; const toasts = []; let modalArg = null;
  const api = async (u, o) => {
    calls.push({ u, o });
    if (u === 'orderflow/queues') return { queues: [{ key: 'sales', title: 'توزيع المبيعات', count: 1, rows: [{ code: 'ORD-1', client_name: 'عميل', route: 'أسيوط ← القاهرة', status: 'جديد', docs_state: 'معتمد', sales_name: '' }] }] };
    if (u === 'orderflow/my-queue') return { kind: 'staff' };
    if (u === 'orderflow/pool') return B.pool || { pool: [{ code: 'E1', name: 'مندوب أول' }] };
    if (u.indexOf('orderflow/events/') === 0) return [{ kind: 'created', at: '2027-01-01T09:00:00', actor: 'sales' }, { kind: 'priced', at: '2027-01-01T11:00:00', actor: 'ops' }];
    if (u.indexOf('orderflow/assign/') === 0) { if (B.assignErr) { const e = new Error(B.assignErr); throw e; } return { ok: true }; }
    return {};
  };
  const S = { meta: { user: { role: 'sales', username: 'qa.ops' } } };
  const win = B.window; win.DZ_ORDERFLOW = null;
  const run = new Function('window', 'document', 'h', 'api', 'tr', 'toast', 'askText', 'modal', 'arDigits', 'S', 'NAV',
    OF + '; return window.DZ_ORDERFLOW;');
  const DZ = run(win, B.document, B.h, api, B.tr, (m) => toasts.push(String(m)), async () => 'سبب', (t, body) => { modalArg = { t, body }; }, (x) => String(x), S, []);
  const main = B.document.getElementById('root');
  await DZ(main);
  await new Promise((r) => setTimeout(r, 60));

  const sel = main.querySelector('select[aria-label="مندوب التوزيع"]');
  ok(!!sel, '(٨) فيه قايمة مندوبين جنب «خده لنفسي»');
  ok(!!sel && Array.from(sel.options).some((o) => o.value === 'E1'), '(٩) والقايمة جاية من orderflow/pool (مندوب أول)', sel && Array.from(sel.options).map((o) => o.value).join(','));
  ok(calls.some((c) => c.u === 'orderflow/pool'), '(١٠) والشاشة فعلًا بتنادي orderflow/pool', calls.map((c) => c.u).join(' , '));

  const goBtn = Array.from(main.querySelectorAll('button')).find((b) => b.textContent.trim() === 'وزّع');
  ok(!!goBtn, '(١١) فيه زرار «وزّع»');
  goBtn.click(); await new Promise((r) => setTimeout(r, 20));
  ok(toasts.some((t) => t.indexOf('اختار مندوب') >= 0), '(١٢) من غير اختيار ⇒ رسالة واضحة، مش إرسال فاضي', toasts.join(' | '));
  ok(!calls.some((c) => c.u.indexOf('orderflow/assign/') === 0), '(١٣) ومفيش أي إرسال قبل الاختيار');
  sel.value = 'E1'; goBtn.click(); await new Promise((r) => setTimeout(r, 40));
  const asg = calls.find((c) => c.u.indexOf('orderflow/assign/') === 0);
  ok(!!asg && asg.o.body && asg.o.body.to === 'E1', '(١٤) الاختيار بيبعت {to: emp} — التوزيع على غيرك بقى ممكن', asg && JSON.stringify(asg.o.body));

  // «خده لنفسي» لما يرد ٤٠٠
  const B2 = mkdom();
  const calls2 = []; const toasts2 = [];
  const api2 = async (u) => {
    calls2.push(u);
    if (u === 'orderflow/queues') return { queues: [{ key: 'sales', title: 'توزيع المبيعات', count: 1, rows: [{ code: 'ORD-2', client_name: 'عميل', status: 'جديد' }] }] };
    if (u === 'orderflow/my-queue') return { kind: 'staff' };
    if (u === 'orderflow/pool') return { pool: [] };
    if (u.indexOf('orderflow/assign/') === 0) throw new Error('حسابك مش مربوط بموظف مبيعات — اختار الموظف من القايمة.');
    return {};
  };
  const run2 = new Function('window', 'document', 'h', 'api', 'tr', 'toast', 'askText', 'modal', 'arDigits', 'S', 'NAV',
    OF + '; return window.DZ_ORDERFLOW;');
  const DZ2 = run2(B2.window, B2.document, B2.h, api2, B2.tr, (m) => toasts2.push(String(m)), async () => 'س', (t, b) => { }, (x) => String(x), S, []);
  const main2 = B2.document.getElementById('root');
  await DZ2(main2);
  await new Promise((r) => setTimeout(r, 60));
  ok(main2.textContent.indexOf('مفيش مندوبين متاحين للتوزيع') >= 0, '(١٥) قايمة فاضية ⇒ سبب مكتوب، مش قايمة ساكتة', main2.textContent.slice(0, 200));
  const selfBtn = Array.from(main2.querySelectorAll('button')).find((b) => b.textContent.trim() === 'خده لنفسي');
  selfBtn.click(); await new Promise((r) => setTimeout(r, 40));
  ok(toasts2.some((t) => t.indexOf('حسابك مش مربوط بموظف مبيعات') >= 0 && t.indexOf('وزّع الطلب على مندوب') >= 0), '(١٦) ٤٠٠ «مش مربوط» اتشرحت، مش اترمت خام', toasts2.join(' | '));

  // سجل الأحداث
  const evBtn = Array.from(main.querySelectorAll('button')).find((b) => b.textContent.trim() === 'سجل الأحداث');
  ok(!!evBtn, '(١٧) فيه زرار «سجل الأحداث»');
  evBtn.click(); await new Promise((r) => setTimeout(r, 60));
  ok(calls.some((c) => c.u.indexOf('orderflow/events/ORD-1') === 0), '(١٨) بينادي orderflow/events/<code>', calls.map((c) => c.u).join(' , '));
  ok(!!modalArg && modalArg.body.textContent.indexOf('priced') >= 0, '(١٩) والسجل معروض', modalArg && modalArg.body.textContent);
  const txt = modalArg ? modalArg.body.textContent : '';
  ok(txt.indexOf('priced') < txt.indexOf('created'), '(٢٠) الأحدث الأول (priced قبل created)', txt);
 } catch (e) { fails++; console.log('✗ الاعتماد الناقص: ' + String((e && e.message) || e)); }
  console.log('');
  if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
  console.log('OK ORDERFLOW-NAV-AND-ASSIGN — الباب بيفتح من القايمة، والتوزيع على مندوب، والسجل ظاهر');
  process.exit(0);
})();
