'use strict';
// ============================================================================
// STAGE-GATE-SCREEN-RENDER — الجزء التاني من قرار محمد (١ يناير ٢٠٢٧): الشاشة نفسها.
//   التيست ده **بيرسم** لوحة المراحل الحقيقية من `public/app.js` في jsdom (نفس دالة h الحقيقية)،
//   وبيقروا النص من الـDOM — مش من الكود ومش من الـAPI.
//   الضابط السالب: نفس الرسم بترد فيه نقطة القراءة من غير `why` ⇒ السبب مش بيظهر في الـDOM،
//   والفحص بيقع. يعني التيست بيمسك غياب السبب، مش بيدور على وجود زرار وبس.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const need = (m) => { try { return require(m); } catch (e) { return require(path.join('/workspace/fix2/node_modules', m)); } };
const { JSDOM } = need('jsdom');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else console.log('✓ ' + l); };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
function slice(startMarker, name) {
  const i = APP.indexOf(startMarker);
  if (i < 0) throw new Error('مش لاقي ' + name + ' في app.js');
  let d = 0, j = APP.indexOf('{', i);
  for (let k = j; k < APP.length; k++) { if (APP[k] === '{') d++; else if (APP[k] === '}') { d--; if (!d) return APP.slice(i, k + 1); } }
  throw new Error('قوس مش مقفول في ' + name);
}
const SRC_PANEL = slice('function stageEventsPanel(row) {', 'stageEventsPanel');
const SRC_H = slice('function h(tag, attrs, ...kids) {', 'h');

// نص السبب اللي "السيرفر" بيرجّعه — من عند التيست، والشاشة لازم تعرضه زي ما هو
const SERVER_WHY = 'صورة التسليم (POD) ناقصة — مفيش POD مكتمل على النقلة';
const SERVER_LABEL = 'صورة التسليم (POD)';

function renderPanel(withWhy) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true });
  const { document, window } = dom.window;
  const guard = (el, fn) => fn;
  const tr = (s) => String(s == null ? '' : s);
  const trf = (s, v) => String(s || '');
  const TR_ATTR = new Set();
  const h = new Function('document', 'tr', 'TR_ATTR', 'guard', SRC_H + '; return h;')(document, tr, TR_ATTR, guard);
  const S = { meta: { user: { role: 'operations' } } };
  const calls = [];
  const api = async (url) => {
    calls.push(url);
    if (url === 'op-stages/OP-R1') return { names: { 1: 'طلب', 2: 'مراجعة', 3: 'قبول', 4: 'إسناد', 5: 'تحرك للتحميل', 8: 'تم التحميل', 15: 'انتهت' }, stages: [{ stage: 1 }, { stage: 2 }, { stage: 3 }], can_write: true, timing: { stages: [] } };
    if (url === 'op-stages/OP-R1/move-ready') return { stage_no: 15, can_move: true, conditions: [], blockers: [] };
    if (url === 'op-stages/OP-R1/unload-ready') return { applies: false };
    if (url.indexOf('/gate?stage=') > 0) {
      const st = +url.split('stage=')[1];
      if (st === 15) return { can_move: false, blockers: [{ key: 'pod', label: SERVER_LABEL, ok: false, why: withWhy ? SERVER_WHY : null }] };
      return { can_move: true, blockers: [] };
    }
    return {};
  };
  const panel = new Function('h', 'api', 'tr', 'trf', 'toast', 'S', 'dialog', 'askText', 'askConfirm', 'fmtDT', 'fmtNum', 'window', 'document', 'PORTAL', SRC_PANEL + '; return stageEventsPanel;')(
    h, api, tr, trf, () => { }, S, () => Promise.resolve(null), () => Promise.resolve(null), () => Promise.resolve(true),
    (x) => String(x || ''), (x) => String(x || 0), window, document, {});
  const box = panel({ code: 'OP-R1' });
  document.getElementById('root').appendChild(box);
  return { box, document, calls };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  // (١) الحالة الطبيعية: السبب موجود في الرد ⇒ لازم يبان في الـDOM
  const a = renderPanel(true);
  for (let i = 0; i < 60 && !a.box.querySelector('.dz-gate-why'); i++) await wait(25);
  const whyEl = a.box.querySelector('.dz-gate-why');
  ok(!!whyEl, '(١) الشاشة بترسم بلوك السبب (.dz-gate-why) تحت الزرار');
  const txt = whyEl ? whyEl.textContent : '';
  ok(txt.indexOf(SERVER_WHY) >= 0, '(٢) نص السبب اللي راجع من السيرفر ظاهر في الـDOM حرفيًا', txt);
  ok(txt.indexOf(SERVER_LABEL) >= 0, '(٣) اسم الشرط الناقص ظاهر كمان', txt);
  // TRIP-CLOSE (٢ يناير ٢٠٢٧): زرار المرحلة ١٥ بقى «إغلاق النقلة» — التيست كان بيدور على «سجّل الوقت» بس فبقى
  // يقول «مفيش زرار» وهو موجود. بنقبل الاتنين، والفحص لسه على زرار المرحلة نفسه وحالته.
  const isStageBtn = (x) => /سجّل الوقت|إغلاق النقلة/.test(String(x.textContent || ''));
  const btns = Array.from(a.box.querySelectorAll('button')).filter(isStageBtn);
  const stage15Row = Array.from(a.box.querySelectorAll('tr')).find((r) => r.textContent.indexOf('انتهت') >= 0);
  const b15 = stage15Row ? Array.from(stage15Row.querySelectorAll('button')).find(isStageBtn) : null;
  ok(!!b15 && b15.disabled === true, '(٤) زرار المرحلة المقفولة نفسه disabled', b15 ? ('disabled=' + b15.disabled) : 'مفيش زرار');
  ok(btns.length >= 1 && btns.some((b) => b.disabled === false), '(٥) مرحلة شروطها متحققة زرارها شغال (مش قافل الكل)', btns.map((b) => b.textContent + ':' + b.disabled));
  ok(a.calls.some((u) => u.indexOf('/gate?stage=15') > 0), '(٦) الشاشة فعلاً بتسأل نقطة القراءة قبل الضغط', a.calls.join(' , ').slice(0, 200));

  // (٧) الضابط السالب: نفس الرسم بـwhy=null ⇒ السبب مايظهرش. لو ظهر، يبقى الشاشة بتخترع نص.
  const b = renderPanel(false);
  for (let i = 0; i < 60 && !b.box.querySelector('.dz-gate-why'); i++) await wait(25);
  const whyEl2 = b.box.querySelector('.dz-gate-why');
  const txt2 = whyEl2 ? whyEl2.textContent : '';
  ok(txt2.indexOf(SERVER_WHY) < 0, '(٧) ضابط سالب: من غير why السبب مش بيظهر (مفيش نص مخترع)', txt2);
  const s15 = Array.from(b.box.querySelectorAll('tr')).find((r) => r.textContent.indexOf('انتهت') >= 0);
  const bb = s15 ? Array.from(s15.querySelectorAll('button')).find(isStageBtn) : null;
  ok(!!bb && bb.disabled === true, '(٨) الزرار بيفضل مقفول حتى لو السبب مش موجود (fail-closed)', bb ? ('disabled=' + bb.disabled) : 'مفيش زرار');

  console.log('');
  if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
  console.log('OK STAGE-GATE-SCREEN-RENDER — السبب ظاهر في الـDOM والزرار مقفول');
  process.exit(0);
})();
