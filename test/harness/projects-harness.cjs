'use strict';
// test/harness/projects-harness.cjs — هارنس قياس شاشة #/projects (PROJECTS-SCREEN-STUCK-LOADING).
// التشغيل:
//   node test/harness/projects-harness.cjs                       # الكوميت الحالي
//   node test/harness/projects-harness.cjs /tmp/wt47/public/app.js   # أب الكوميت (worktree)
// الملف بيشتغل في وضعين:
//   الأب (الافتراضي): بيشغّل نفسه كطفل بحد زمني، وبيطبع سطر نتيجة صريح + كود خروج:
//     RESULT=PASS  (الشاشة طلعت المشروع)        → exit 0
//     RESULT=HANG  (الطفل اتقتل بالحد الزمني)     → exit 1
//     RESULT=FAIL  (ردّ لكن مش صح)                → exit 1
//   الطفل (HARNESS_CHILD=1): بيطبع STEP=/STILL_LOADING=/HAS_PROJECT=/ELAPSED_MS=/TEXT=.
// الحد الزمني الافتراضي ٩٠ ثانية (HARNESS_TIMEOUT_MS).
// jsdom مش تبعية: npm i --no-save jsdom (أو JSDOM_PATH=/path/node_modules).
// هارنس قياس لشاشة #/projects — PROJECTS-SCREEN-STUCK-LOADING
// بيحمّل public/app.js جوه jsdom، بيخلي نداء المهام يعلّق للأبد، بينادي pageProjects،
// وبعد مهلة الإصلاح بيطبع نص/HTML اللي الشاشة وصلت له.
const { spawnSync } = require('node:child_process');
const SELF = __filename;
const LIMIT_MS = Number(process.env.HARNESS_TIMEOUT_MS || 90000);
if (!process.env.HARNESS_CHILD) {
  const r = spawnSync(process.execPath, [SELF].concat(process.argv.slice(2)), {
    encoding: 'utf8', timeout: LIMIT_MS, env: Object.assign({}, process.env, { HARNESS_CHILD: '1' }),
  });
  const out = String(r.stdout || '');
  process.stdout.write(out);
  if (r.stderr) process.stderr.write(String(r.stderr));
  const killed = (r.signal === 'SIGTERM') || (r.error && r.error.code === 'ETIMEDOUT');
  if (!/STILL_LOADING=/.test(out) && (killed || r.status === null)) { console.log('RESULT=HANG'); console.log('HANG_LIMIT_MS=' + LIMIT_MS); process.exit(1); }
  if (/STILL_LOADING=false/.test(out) && /HAS_PROJECT=true/.test(out)) { console.log('RESULT=PASS'); process.exit(0); }
  console.log('RESULT=FAIL rc=' + r.status); process.exit(1);
}
const fs = require('node:fs');
const path = require('node:path');
// jsdom مش تبعية في package.json (الريبو مش بيعتمد عليه في الران العادي).
// لو مش متسطّب: npm i --no-save jsdom   أو   NODE_PATH=/path/to/node_modules node ...
function requireJsdom() {
  try { return require('jsdom'); } catch (e) {}
  const extra = process.env.JSDOM_PATH || '/workspace/harness/node_modules';
  try { return require(extra + '/jsdom'); } catch (e) {}
  console.log('NO_JSDOM: سطّب jsdom الأول (npm i --no-save jsdom) أو حط مساره في JSDOM_PATH');
  process.exit(2);
}
const { JSDOM, VirtualConsole } = requireJsdom();

const APP = process.argv[2] || path.join('/workspace/repo', 'public', 'app.js');
const src = fs.readFileSync(APP, 'utf8');

const vc = new VirtualConsole();
vc.on('jsdomError', () => {}); vc.on('error', () => {}); vc.on('warn', () => {});

const dom = new JSDOM('<!doctype html><html><head><meta charset="utf-8"></head><body><div id="main"></div></body></html>', {
  runScripts: 'outside-only', url: 'https://test.diziel.app/staff/#/projects', virtualConsole: vc, pretendToBeVisual: true,
});
const w = dom.window;

// fetch وهمي: المشاريع بترد، المهام بتعلّق للأبد (نفس عيب الشاشة)
const calls = [];
w.fetch = (u, o) => {
  const url = String(u);
  calls.push(url);
  if (/\/api\/projects(\?|$)/.test(url)) return Promise.resolve({ ok: true, status: 200, json: async () => ({ rows: [
    { code: 'PRJ-1', name: 'مشروع تجربة أول', status: 'نشط', client_name: 'عميل تجربة', due: '2026-12-30' },
    { code: 'PRJ-2', name: 'مشروع تجربة تاني', status: 'متوقف', client_name: 'عميل تجربة', due: '2026-12-31' },
  ] }), headers: { get: () => 'application/json' }, text: async () => '' });
  if (/\/api\/tasks(\?|$)/.test(url)) return new Promise(() => {});   // تعليق مقصود
  return Promise.resolve({ ok: true, status: 200, json: async () => ({}), headers: { get: () => 'application/json' }, text: async () => '{}' });
};
w.localStorage.setItem('dz-prefs', JSON.stringify({ lang: 'ar' }));

// الشاشة معرّفة جوه closure — بنحط خطاف بعد نهاية الدالة عشان نقدر نناديها من برّه
function expose(src, name) {
  const at = src.indexOf('async function ' + name + '(');
  if (at < 0) throw new Error('مش لاقي الدالة ' + name);
  let i = src.indexOf('{', at), depth = 0;
  for (; i < src.length; i++) { const c = src[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) { i++; break; } } }
  return src.slice(0, i) + '\nwindow.__PJ = ' + name + ';\n' + src.slice(i);
}
const src2 = expose(src, 'pageProjects');
console.log('STEP=before_eval');
try { w.eval(src2); } catch (e) { console.log('APP_EVAL_ERR: ' + e.message); }
console.log('STEP=after_eval __PJ=' + typeof w.__PJ);
console.log('PROBE=' + JSON.stringify({ pj: typeof w.pageProjects, route: typeof w.route, h: typeof w.h, api: typeof w.api, keys: Object.keys(w).filter((k) => /project|pageP/i.test(k)).slice(0, 5) }));

const main = w.document.getElementById('main');
const t0 = Date.now();
console.log('STEP=before_call');
Promise.resolve()
  .then(() => (typeof w.__PJ === 'function' ? w.__PJ(main) : Promise.reject(new Error('pageProjects مش متاحة'))))
  .catch((e) => console.log('CALL_ERR: ' + e.message))
  .then((v) => { console.log('STEP=after_call'); return v; })
  .then(() => new Promise((r) => setTimeout(r, 9000)))   // المهلة في الإصلاح ٨ ثواني
  .then(() => {
    const text = main.textContent.replace(/\s+/g, ' ').trim();
    console.log('ELAPSED_MS=' + (Date.now() - t0));
    console.log('FETCH_CALLS=' + JSON.stringify(calls.slice(0, 6)));
    console.log('STILL_LOADING=' + /جاري تحميل المشاريع/.test(text));
    console.log('HAS_PROJECT=' + /مشروع تجربة أول/.test(text));
    console.log('TEXT=' + text.slice(0, 600));
    fs.writeFileSync('/workspace/harness/projects-screen.html', main.innerHTML);
    console.log('HTML_BYTES=' + main.innerHTML.length);
    process.exit(0);
  });
