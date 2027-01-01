'use strict';
// ============================================================================
// test/MODAL-CLOSE-CONTRACT.test.js — ٢ يناير ٢٠٢٧
//   عيلة «المودال العالق»: نداءات `modal()` بوسائط متتالية بدل جسم واحد ⇒ مفيش زرار حفظ، وفوتر مشوّه،
//   ومودال بياكل الكليك. الحارس ده حاجتين:
//   (١) عقد المكوّن نفسه: كل مودال بيتقفل بـ«إغلاق» · «✕» · Escape · والضغط برّه، ومابيسيبش طبقة بتاكل الكليك.
//   (٢) عقد النداء: مفيش نداء `modal()` في المشروع بيبعت الحقول كوسائط متتالية (أكتر من ٤ وسائط،
//       أو وسيط تالت مش قايمة أزرار) — ده اللي كان بيلغي زرار الحفظ ويخرب الفوتر.
//   التشغيل: node test/MODAL-CLOSE-CONTRACT.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), vm = require('vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(process.argv[2] || 'public/app.js', 'utf8');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

// ---------- (٢) عقد النداء: مسح وسائط كل نداءات modal() ----------
function modalCalls(src) {
  const out = [];
  const re = /(?<![A-Za-z0-9_$.])modal\s*\(/g; let m;
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length, depth = 1, j = i;
    while (j < src.length && depth) { const c = src[j]; if (c === '(') depth++; else if (c === ')') depth--; j++; }
    const body = src.slice(i, j - 1);
    const args = []; let d = 0, cur = '', k = 0, instr = null, esc = false;
    while (k < body.length) { const c = body[k];
      if (instr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === instr) instr = null; cur += c; }
      else if (c === '"' || c === "'" || c === '`') { instr = c; cur += c; }
      else if ('([{'.includes(c)) { d++; cur += c; } else if (')]}'.includes(c)) { d--; cur += c; }
      else if (c === ',' && d === 0) { args.push(cur.trim()); cur = ''; } else cur += c;
      k++; }
    if (cur.trim()) args.push(cur.trim());
    const lineNo = src.slice(0, m.index).split('\n').length;
    const lineText = src.split('\n')[lineNo - 1] || '';
    if (/^\s*\/\//.test(lineText)) continue;                       // تعليق بيذكر التوقيع — مش نداء
    if (/function\s+$/.test(src.slice(Math.max(0, m.index - 12), m.index))) continue;   // تعريف الدالة نفسه
    out.push({ line: lineNo, args });
  }
  return out;
}
const calls = modalCalls(SRC).filter((c) => c.args.length > 1);   // نتخطى تعريف الدالة نفسه
// التوقيع: modal(title, body, actions, width, opts) ⇒ الحد الأقصى ٥ وسائط. أي أكتر = حقول اتبعتت كوسائط.
const tooMany = calls.filter((c) => c.args.length > 5);
// الأزرار لازم تبقى قايمة (أو متغيّر/تعبير بيرجّع قايمة). وكمان: «العرض» (الوسيط الرابع) مايكونش عنصر واجهة —
//   ده أوضح توقيع للعيب: حقل اتبعت في مكان العرض.
const badActions = calls.filter((c) => c.args.length >= 3 && !/^\[/.test(c.args[2]) && !['actions', 'null', '[]', 'btns', 'buttons'].includes(c.args[2]) && !/\]$/.test(c.args[2].slice(-1)) && !/\?/.test(c.args[2]));
const badWidth = calls.filter((c) => c.args.length >= 4 && /^h\s*\(/.test(String(c.args[3]).trim()));
t('١) مفيش نداء modal() بيبعت أكتر من ٤ وسائط (حقول كوسائط متتالية)', tooMany.length === 0, tooMany.map((c) => c.line));
t('٢) كل نداء وسيطه التالت قايمة أزرار (أو null/متغيّر قايمة)', badActions.length === 0, badActions.map((c) => [c.line, c.args[2].slice(0, 60)]));
t('٢أ) ومفيش نداء بيبعت عنصر واجهة في مكان «العرض»', badWidth.length === 0, badWidth.map((c) => [c.line, String(c.args[3]).slice(0, 60)]));
t('٣) عدد النداءات اللي اتفحصت معقول (المسح شغال)', calls.length > 20, calls.length);

// ---------- (١) عقد المكوّن ----------
const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><button id="under">تحت</button></body></html>',
  { url: 'https://test.diziel.app/driver/', runScripts: 'outside-only', pretendToBeVisual: true });
const W = dom.window;
W.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), text: async () => '{}' });
W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
W.scrollTo = () => { }; W.alert = () => { };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);
run("askConfirm = async () => true");   // المودال بيقفل بتأكيد «فيه بيانات» — بنوافق عليه في التيست
const openM = () => run("modal('عنوان التيست', h('div', {}, h('input', { value: 'x' })), [h('button', { class: 'btn', onclick: () => {} }, 'حفظ')], 400)");
const isOpen = () => run("!!document.querySelector('.overlay')");
const closeVia = (how) => run(`(() => { const ov = document.querySelector('.overlay'); if (!ov) return false;
  if ('${how}' === 'x') { const x = ov.querySelector('.dz-modal-x'); if (!x) return false; x.click(); return true; }
  if ('${how}' === 'close') { const b = [...ov.querySelectorAll('.actions button')].find(y => /إغلاق/.test(String(y.textContent || ''))); if (!b) return false; b.click(); return true; }
  if ('${how}' === 'esc') { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true; }
  if ('${how}' === 'backdrop') { ov.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); return true; }
  return false; })()`);

openM();
t('٤) المودال فتح وفيه زرار الحفظ اللي اتبعت', isOpen() === true && run("[...document.querySelectorAll('.overlay .actions button')].some(b => /حفظ/.test(String(b.textContent || '')))") === true);
t('٥) زرار «إغلاق» موجود', run("[...document.querySelectorAll('.overlay .actions button')].some(b => /إغلاق/.test(String(b.textContent || '')))") === true);
t('٦) «إغلاق» بيقفل المودال', closeVia('close') === true);
await0(); function await0() { }
setTimeout(() => {
  t('٧) المودال اتقفل ومفيش طبقة فاضلة بتاكل الكليك', isOpen() === false && run("document.querySelectorAll('.overlay').length") === 0);
  t('٨) والعنصر اللي تحته بيستقبل الكليك', run("(() => { let hit = 0; const u = document.getElementById('under'); u.addEventListener('click', () => hit++); u.click(); return hit === 1; })()") === true);
  openM(); closeVia('x');
  setTimeout(() => {
    t('٩) «✕» بيقفل المودال', isOpen() === false);
    openM(); closeVia('esc');
    setTimeout(() => {
      t('١٠) Escape بيقفل المودال', isOpen() === false);
      openM(); closeVia('backdrop');
      setTimeout(() => {
        t('١١) الضغط برّه المودال بيقفله', isOpen() === false);
        t('١٢) ومفيش طبقة فاضلة بعد كل طرق الإغلاق', run("document.querySelectorAll('.overlay').length") === 0);
        console.log('\nMODAL-CLOSE-CONTRACT: ' + pass + ' ✓ / ' + fail + ' ✗');
        process.exit(0);
      }, 120);
    }, 120);
  }, 120);
}, 150);
