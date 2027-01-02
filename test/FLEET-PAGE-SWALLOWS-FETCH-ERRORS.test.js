'use strict';
// ============================================================================
// test/FLEET-PAGE-SWALLOWS-FETCH-ERRORS.test.js — ٢ يناير ٢٠٢٧
//   العيب: صفحة جاهزية الأسطول كانت بتعمل ٥ نداءات، وأي واحد فيهم لو فشل بيرجع []
//   ⇒ الشاشة تقول «صفر عربيات» بهدوء. القاعدة: **الفشل يبان، مايتحولش لصفر.**
//   المطلوب: بانر باسم القسم + الكود + زرار إعادة المحاولة · ومن غير جدول ناقص.
//   التيست بيشغّل **دالة pageFleet الحقيقية** من app.js في jsdom، والـapi مستبدل بردود فاشلة.
//   التشغيل: node test/FLEET-PAGE-SWALLOWS-FETCH-ERRORS.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ok FLEET-PAGE-SWALLOWS-FETCH-ERRORS: ' + n)) : (fail++, console.log('✗ x FLEET-PAGE-SWALLOWS-FETCH-ERRORS: ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ x FLEET-PAGE-SWALLOWS-FETCH-ERRORS: اعتماد التيست مش موجود: ' + m); process.exit(1); } }
const fs = require('fs'), path = require('path');
const { JSDOM } = need('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
setTimeout(() => { console.log('✗ x FLEET-PAGE-SWALLOWS-FETCH-ERRORS: HARD TIMEOUT'); process.exit(3); }, 60000);

function declOf(name) {
  let m = new RegExp('^[ \\t]*(?:async )?function ' + name + '\\s*\\(', 'm').exec(SRC);
  if (m) { let p = SRC.indexOf('(', m.index), pd = 0, j = p;
    for (; j < SRC.length; j++) { const c = SRC[j]; if (c === '(') pd++; else if (c === ')') { pd--; if (!pd) { j++; break; } } }
    let d = 0; for (; j < SRC.length; j++) { if (SRC[j] === '{') break; }
    for (; j < SRC.length; j++) { const c = SRC[j]; if (c === '{') d++; else if (c === '}') { d--; if (!d) return SRC.slice(m.index, j + 1); } }
    return ''; }
  m = new RegExp('^[ \\t]*(?:const|let|var) ' + name + '\\s*=', 'm').exec(SRC);
  if (!m) return '';
  let d = 0; for (let j = m.index; j < SRC.length; j++) { const c = SRC[j]; if ('({['.includes(c)) d++; else if (')}]'.includes(c)) d--; else if (c === ';' && d === 0) return SRC.slice(m.index, j + 1); }
  return '';
}

const parts = ['pageFleet', 'fleetClassify', 'h', 'pageErr'];   // pageErr موجودة عشان الكود القديم يشتغل ويقع بالرسالة مش بكراش
// الثوابت على سطرين: FLEET_CATS لوحده، وFLEET_ACTIVE_OP + FLEET_OPEN_INC في سطر واحد
const constLines = (SRC.match(/^const FLEET_(?:CATS|ACTIVE_OP) = .*$/gm) || []).join('\n');
if (!/FLEET_OPEN_INC/.test(constLines)) { console.log('✗ x FLEET-PAGE-SWALLOWS-FETCH-ERRORS: ثوابت الأسطول مش موجودة في app.js'); process.exit(1); }
const missing = parts.filter((n) => !declOf(n));
if (missing.length) { console.log('✗ x FLEET-PAGE-SWALLOWS-FETCH-ERRORS: مش لاقي في app.js: ' + missing.join(' · ')); process.exit(1); }

const dom = new JSDOM('<!doctype html><html><body><div id="main"></div></body></html>', { url: 'https://test.diziel.app/' });
const document = dom.window.document, window = dom.window, location = dom.window.location;
const main = document.getElementById('main');
const tr = (s) => String(s == null ? '' : s);
const trf = (s) => String(s == null ? '' : s);
const toast = () => { };
const TR_ATTR = new Set();   // h() في app.js بيستخدمها لسمات الترجمة
const guard = (el, fn) => fn;
const S = { ui: {} };
let FAIL_KEYS = {};   // k → {status, message}
const OK = { trucks: [{ code: 'T1', head_plate: 'أ ب ج ١', status: 'متاح', license_status: 'ساري', completeness: 'مكتمل', approval: 'معتمد', trailer: 'R1', owner: 'مالك' }],
  trailers: [{ code: 'R1', plate: 'ر ١', status: 'متاح', license_status: 'ساري', completeness: 'مكتمل', approval: 'معتمد', truck: 'T1', owner: 'مالك' }],
  drivers: [{ code: 'D1', name: 'سيد', status: 'نشط', license_status: 'ساري', completeness: 'مكتمل', approval: 'معتمد' }],
  operations: [], incidents: [] };
const api = async (k) => {
  const key = String(k).split('?')[0];
  if (FAIL_KEYS[key]) { const e = new Error('تعذّر جلب البيانات'); e.status = FAIL_KEYS[key]; throw e; }
  if (key in OK) return OK[key];
  throw new Error('مسار غير متوقع في التيست: ' + key);
};

const code = constLines + '\n' + parts.map((n) => '/* ' + n + ' */\n' + declOf(n)).join('\n');
const run = new Function('document', 'window', 'location', 'main', 'tr', 'trf', 'toast', 'S', 'api', 'console', 'setTimeout', 'clearTimeout', 'String', 'Number', 'Object', 'JSON', 'Math', 'Date', 'Array', 'Set', 'Map', 'Promise', 'RegExp', 'Error', 'Boolean', 'encodeURIComponent', 'TR_ATTR', 'guard',
  code + '\nreturn { pageFleet };');
const apiFns = run(document, window, location, main, tr, trf, toast, S, api, console, setTimeout, clearTimeout, String, Number, Object, JSON, Math, Date, Array, Set, Map, Promise, RegExp, Error, Boolean, encodeURIComponent, TR_ATTR, guard);

const txt = () => String(main.textContent || '');
const hasTable = () => !!main.querySelector('table');

(async () => {
  try {
    // ١) ٤٠٣ على الشاحنات ⇒ بانر واضح + مفيش جدول
    FAIL_KEYS = { trucks: 403 };
    await apiFns.pageFleet(main);
    t('١) نداء بيرجع ٤٠٣ ⇒ بانر خطأ ظاهر', /تعذّر تحميل/.test(txt()), txt().slice(0, 160));
    t('٢) البانر بيسمّي القسم اللي وقع', /الشاحنات/.test(txt()), txt().slice(0, 160));
    t('٣) البانر بيقول الكود (403)', /403/.test(txt()), txt().slice(0, 160));
    t('٤) فيه زرار «إعادة المحاولة»', /إعادة المحاولة/.test(txt()));
    t('٥) مفيش جدول معروض (الفشل مايتحولش لصفر)', !hasTable());
    t('٦) مفيش عدّاد «0» بيوهم إن الأسطول فاضي', !/جاهز للشغل \(\d+\)/.test(txt()));

    // ٢) ٥٠٠ على العمليات ⇒ البانر بيسّم العمليات والكود 500
    FAIL_KEYS = { operations: 500 };
    main.replaceChildren();
    await apiFns.pageFleet(main);
    t('٧) نداء بيرجع ٥٠٠ ⇒ البانر ظاهر باسم «العمليات»', /تعذّر تحميل/.test(txt()) && /العمليات/.test(txt()), txt().slice(0, 160));
    t('٨) الكود 500 مكتوب في البانر', /500/.test(txt()), txt().slice(0, 160));
    t('٩) مفيش جدول في حالة الفشل', !hasTable());

    // ٣) فشلين مع بعض ⇒ الاتنين بيتسموا
    FAIL_KEYS = { trailers: 403, incidents: 500 };
    main.replaceChildren();
    await apiFns.pageFleet(main);
    t('١٠) فشل أكتر من نداء ⇒ كل الأقسام اللي وقعت بتتسمّى', /المقطورات/.test(txt()) && /الحوادث/.test(txt()), txt().slice(0, 200));

    // ٤) كله سليم ⇒ مفيش بانر والجدول ظاهر
    FAIL_KEYS = {};
    main.replaceChildren();
    await apiFns.pageFleet(main);
    t('١١) الكل سليم ⇒ مفيش بانر خطأ', !/تعذّر تحميل/.test(txt()), txt().slice(0, 160));
    t('١٢) الكل سليم ⇒ الجدول ظاهر بصفوفه', hasTable() && /T1/.test(txt()), txt().slice(0, 160));
    t('١٣) الكل سليم ⇒ شريحة «جاهز للشغل» ظاهرة بالعدد', /جاهز للشغل/.test(txt()), txt().slice(0, 200));
  } catch (e) { fail++; console.log('✗ x FLEET-PAGE-SWALLOWS-FETCH-ERRORS: استثناء — ' + (e && e.message)); }
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail || !pass ? 1 : 0);
})();
