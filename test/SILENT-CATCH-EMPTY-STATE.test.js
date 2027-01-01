'use strict';
// ============================================================================
// test/SILENT-CATCH-EMPTY-STATE.test.js — ٢ يناير ٢٠٢٧
//   SILENT-CATCH-EMPTY-STATE: نداء بيانات بيفشل كان بيتحوّل لـ«مفيش بيانات».
//   أول موضع اتصلح: «عقودي» عند العميل (`portalContracts`) — `catch (e) {}` كان بيخلي
//   `list = []` والشاشة تقول «مفيش عقود لسه» بدل «فشل التحميل».
//   التيست بيرسم الشاشة الحقيقية في jsdom في التلات حالات: فشل · فاضي فعلًا · فيه عقود.
//   التشغيل: node test/SILENT-CATCH-EMPTY-STATE.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m); process.exit(1); } }
const fs = require('fs'), path = require('path');
const { JSDOM } = need('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const KW = new Set('if for while return const let var function async await new typeof of in else try catch finally this true false null undefined Math Object JSON String Number Date Array Set Map Promise document window console parseInt parseFloat isNaN encodeURIComponent decodeURIComponent switch case default break continue do delete void instanceof throw class extends super static get set'.split(' '));
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);

function declOf(name) {
  let m = new RegExp('^[ \\t]*(?:async )?function ' + name + '\\s*\\(', 'm').exec(SRC);
  if (m) { let p = SRC.indexOf('(', m.index), pd = 0, j = p;
    for (; j < SRC.length; j++) { const c = SRC[j]; if (c === '(') pd++; else if (c === ')') { pd--; if (!pd) { j++; break; } } }
    for (; j < SRC.length; j++) { if (SRC[j] === '{') break; }
    let d = 0; for (; j < SRC.length; j++) { const c = SRC[j]; if (c === '{') d++; else if (c === '}') { d--; if (!d) return SRC.slice(m.index, j + 1); } }
    return ''; }
  m = new RegExp('^[ \\t]*(?:const|let|var) ' + name + '\\s*=', 'm').exec(SRC);
  if (!m) return '';
  let d = 0; for (let j = m.index; j < SRC.length; j++) { const c = SRC[j]; if ('({['.includes(c)) d++; else if (')}]'.includes(c)) d--; else if (c === ';' && d === 0) return SRC.slice(m.index, j + 1); }
  return '';
}

(async () => {
  const dom = new JSDOM('<!doctype html><html><body><div id="app"></div></body></html>', { url: 'https://test.diziel.app/' });
  const document = dom.window.document, window = dom.window;
  const tr = (s) => String(s == null ? '' : s);
  const trf = (s, o) => tr(s).replace(/\{(\w+)\}/g, (m, k) => (o && o[k] != null ? String(o[k]) : m));
  function h(tag, attrs, ...kids) { const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v === false || v == null) continue;
      if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v; else if (k === 'value') el.value = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
    for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; el.append(kid && kid.nodeType ? kid : document.createTextNode(tr(kid))); }
    return el; }
  const captured = [];
  let API = async () => ({ contracts: [] });
  let routed = 0;
  const PORTAL = { home: { perms: { request: true }, lists: {} }, reqType: '' };
  const sb = { document, window, console, String, Number, Object, JSON, Math, Date, Array, Set, Map, Promise, RegExp, Error, Boolean, setTimeout, clearTimeout,
    tr, trf, h, PORTAL, route: () => { routed++; }, icon: () => null, IC: {}, fmtNum: (v, d) => (v == null ? '—' : String(v)), fmtDate: (d) => String(d || ''),
    curLabel: () => 'ج.م', CTR_PAY_AR: {}, CTR_BASIS_AR: {}, ptTxt: () => null, portalOrderAsk: async () => 0, contractDoc: () => null,
    api: (...a) => API(...a), toast: () => { }, dzSilent: () => true,
    portalShell: (r, ...nodes) => { const d = document.createElement('div'); nodes.flat(Infinity).forEach((n) => { if (n && n.nodeType) d.append(n); else if (n != null && n !== false) d.append(document.createTextNode(tr(n))); }); captured.push(d); document.body.append(d); return d; } };

  const parts = ['portalContracts'];
  const miss = parts.filter((n) => !declOf(n));
  if (miss.length) { console.log('✗ مش لاقي في app.js: ' + miss.join(' · ')); process.exit(1); }
  const code = parts.map((n) => '/* ' + n + ' */\n' + declOf(n)).join('\n');
  const free = [...new Set((code.match(/[A-Za-z_$][\w$]*/g) || []))].filter((id) => !parts.includes(id) && !KW.has(id) && !(id in sb));
  const fn = new Function(...Object.keys(sb), ...free, code + '\nreturn portalContracts;')(...Object.keys(sb).map((k) => sb[k]), ...free.map(() => undefined));
  const render = async () => { PORTAL.home = { perms: { request: true }, lists: {} }; captured.length = 0; try { await fn(); } catch (e) { console.log('THROWN: ' + String(e && e.message)); } const d = captured[captured.length - 1]; if (process.env.DBG) console.log('CHILDREN=' + (d ? d.children.length : -1) + ' LAST=' + (d && d.lastElementChild ? d.lastElementChild.outerHTML.slice(0,200) : 'none')); return String((d || {}).textContent || ''); };

  // ---- ١) النداء بيفشل ⇒ رسالة فشل + زرار، مش «مفيش عقود» ----
  API = async () => { const e = new Error('تعذر الاتصال بالسيرفر'); throw e; };
  let txt = await render();
  t('١) ★ الفشل بيبان فشل — «فشل تحميل عقودك»', /فشل تحميل عقودك/.test(txt), txt.slice(0, 200));
  t('٢) ★ ومش بيقول «مفيش عقود لسه»', !/مفيش عقود لسه/.test(txt), txt.slice(0, 200));
  t('٣) والرسالة فيها سبب النداء', /تعذر الاتصال بالسيرفر/.test(txt), txt.slice(0, 200));
  t('٤) وفيه زرار «حاول تاني»', /حاول تاني/.test(txt), txt.slice(0, 200));
  const btn = [...document.querySelectorAll('button')].find((b) => /حاول تاني/.test(b.textContent));
  t('٥) والزرار بيحاول تاني فعلًا (بينادي route)', (() => { const before = routed; if (btn) btn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); return routed > before; })(), { routed });

  // ---- ٢) نجح النداء ومفيش عقود ⇒ الحالة الفاضية الحقيقية زي ما هي ----
  API = async () => ({ contracts: [] });
  txt = await render();
  t('٦) ★ فاضي فعلًا: «مفيش عقود لسه» زي ما هي', /مفيش عقود لسه/.test(txt), txt.slice(0, 200));
  t('٧) ومفيش رسالة فشل كدّابة', !/فشل تحميل عقودك/.test(txt), txt.slice(0, 200));

  // ---- ٣) نجح وفيه عقد ⇒ بيتعرض ----
  API = async () => ({ contracts: [{ id: 12, kind: 'long', status: 'بانتظار تسعير', from_place: 'القاهرة', to_place: 'الإسكندرية', quantities: '٢٠ نقلة' }] });
  txt = await render();
  t('٨) العقد بيظهر في القايمة (عقد مفتوح #12)', /عقد مفتوح #12/.test(txt), txt.slice(0, 240));
  t('٩) ومفيش «مفيش عقود» ولا رسالة فشل', !/مفيش عقود لسه/.test(txt) && !/فشل تحميل عقودك/.test(txt), txt.slice(0, 240));

  console.log('\nSILENT-CATCH-EMPTY-STATE: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
