'use strict';
// ============================================================================
// UJ-DISP-11-3 — زرارين شاشة النزاع: «أمر صيانة» و«قيد مطالبة في الحسابات»
//   الفحص هنا على كود الشاشة نفسه (public/app.js): الدالة بتتبني، الزرار بيظهر لصاحب الصلاحية بس،
//   والزرار بينادي نفس المسار اللي على السيرفر. مفيش متصفح — بناء العنصر نفسه بيتفحص.
//   node test/uj-disp-11-3-ui.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', '.testdata-ujdispui');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
process.env.BOOTFP_DB = path.join(DIR, 'app.db');
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = {
    id: ep, filename: ep, loaded: true,
    exports: {
      ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
      drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
      envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
    },
  };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// استخراج الدالة من الملف (من أول تعريفها لحد التعريف اللي بعده)
const start = APP.indexOf('function incidentActionsBox(row) {');
ok(start > 0, 'الدالة مش موجودة في public/app.js');
const nextFn = APP.indexOf('\nfunction ', start + 10);
const SRC = APP.slice(start, nextFn > 0 ? nextFn : undefined);

// بناء العناصر: h() بسيطة بترجع كائن فيه النص والخصائص والأبناء
function h(tag, props, ...kids) {
  const el = { tag, props: props || {}, kids: [] };
  for (const k of kids.flat(Infinity)) { if (k == null || k === false) continue; el.kids.push(k); }
  el.text = () => el.kids.filter((x) => typeof x === 'string').join(' ');
  el.all = () => el.kids.filter((x) => x && x.tag);
  el.deep = () => { const out = []; const walk = (n) => { if (!n || !n.tag) return; out.push(n); n.all().forEach(walk); }; walk(el); return out; };
  return el;
}
const calls = [];
const api = async (p, o) => { calls.push({ p, o }); return { code: 'MO-0001', truck: 'TK-1', ledger: 'LG-1' }; };
const toast = (m) => { calls.push({ toast: m }); };

function build(role, row) {
  const S = { meta: { user: { role }, lists: { ledger_types: ['فاتورة عميل', 'تحصيل من عميل'] } } };
  const tr = (x) => x;
  const fn = new Function('h', 'S', 'api', 'toast', 'tr', 'encodeURIComponent', SRC + '\nreturn incidentActionsBox;')(h, S, api, toast, tr, encodeURIComponent);
  return fn(row);
}

const row = { code: 'IC-77', type: 'عطل', title: 'عربية اتعطلت', status: 'مفتوح', claim: 5000 };

t('UJ-DISP-11-3 زرار «أمر صيانة» بيظهر للتشغيل وبيبعت المسار الصح', async () => {
  const box = build('operations', row);
  ok(box && box.tag === 'div', 'الصندوق مش اتبنى للتشغيل');
  const btns = box.deep().filter((n) => n.tag === 'button');
  const b = btns.find((x) => x.text().includes('أمر صيانة'));
  ok(b, 'زرار أمر الصيانة مش موجود: ' + btns.map((x) => x.text()).join('|'));
  ok(!btns.some((x) => x.text().includes('قيد مطالبة')), 'التشغيل شايف زرار قيد المطالبة');
  await b.props.onclick();
  const c = calls.find((x) => x.p && x.p.startsWith('maint-orders/from-incident/'));
  ok(c && c.p === 'maint-orders/from-incident/IC-77' && c.o.method === 'POST', 'المسار اللي بيتبعت غلط: ' + JSON.stringify(c));
});

t('UJ-DISP-11-3 زرار «قيد مطالبة» للحسابات بس، وبياخد نوع الحركة قبل ما يبعت', async () => {
  const box = build('accountant', row);
  const btns = box.deep().filter((n) => n.tag === 'button');
  const b = btns.find((x) => x.text().includes('قيد مطالبة'));
  ok(b, 'زرار قيد المطالبة مش موجود للحسابات');
  ok(!btns.some((x) => x.text().includes('أمر صيانة')), 'الحسابات شايفة زرار أمر صيانة');
  const sel = box.deep().find((n) => n.tag === 'select');
  ok(sel && sel.kids.length === 3, 'قايمة أنواع الحركة مش متعبّية من إعدادات النظام');
  await b.props.onclick();
  ok(calls.some((x) => x.toast === 'اختار نوع الحركة الأول'), 'بعت من غير نوع حركة');
});

t('UJ-DISP-11-3 مفيش زرار لمين ملوش صلاحية، والشاشة بتحط الصندوق في سجل النزاع', () => {
  ok(build('sales', row) === null, 'السيلز شايف إجراءات النزاع');
  ok(build('portal', row) === null, 'حساب بوابة شايف إجراءات النزاع');
  ok(/claimBox\(row\), incidentActionsBox\(row\)\)/.test(APP), 'الصندوق مش متحطوط في شاشة النزاع');
});

t('UJ-DISP-11-3 المسارات اللي بيناديها الزرارين موجودة على السيرفر', () => {
  const MO = require('../maintorders'), CL = require('../claims');
  ok(typeof MO.route === 'function' && typeof MO.fromIncident === 'function', 'مسار أمر الصيانة مش موجود');
  ok(typeof CL.route === 'function' && typeof CL.postClaim === 'function', 'مسار قيد المطالبة مش موجود');
  const mo = fs.readFileSync(path.join(__dirname, '..', 'maintorders.js'), 'utf8');
  const cl = fs.readFileSync(path.join(__dirname, '..', 'claims.js'), 'utf8');
  ok(/p\[1\] === 'from-incident'/.test(mo), 'راوت from-incident مش مسجل');
  ok(/p\[2\] === 'claim'/.test(cl), 'راوت قيد المطالبة مش مسجل');
});

console.log(fail ? `\n${fail} فشل · ${pass} نجح` : `\n${pass} نجح · 0 فشل`);
process.exit(fail ? 1 : 0);
