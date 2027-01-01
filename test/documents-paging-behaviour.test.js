'use strict';
// ============================================================================
// test/documents-paging-behaviour.test.js (٢٩ ديسمبر ٢٠٢٦ — DOC-PAGING · إثبات سلوكي)
//   القياس القديم قال إن الشاشة بتطلب limit=120 من غير offset. الكود الحالي فيه «المزيد»
//   بيبعت offset — والفحص ده بيثبته بالسلوك مش بقراءة الكود:
//   يشغّل public/documents.js في ساندبوكس، يفتح الصفحة، يضغط «المزيد»، ويتأكد إن:
//     · النداء التاني فيه offset = عدد الصفحات المحمّلة (١٢٠)
//     · الإجمالي (total) صح
//     · الزرار بيختفي لما نوصل لآخر المستودع
//   node test/documents-paging-behaviour.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

// عنصر DOM مصغّر — يكفي لبناء الشاشة والبحث فيها
function el(tag, attrs, ...kids) {
  const e = { tag, attrs: attrs || {}, children: [], _text: '', value: (attrs && 'value' in attrs) ? String(attrs.value) : '', style: {}, dataset: {} };
  Object.defineProperty(e, 'childNodes', { get() { return this.children; } });
  Object.defineProperty(e, 'textContent', {
    get() { return this._text + this.children.map((c) => (c && c.textContent) || '').join(''); },
    set(v) { this._text = String(v == null ? '' : v); this.children = []; },
  });
  e.append = function (...k) { k.flat(Infinity).forEach((x) => { if (x == null || x === false) return; this.children.push(typeof x === 'string' ? { tag: '#text', attrs: {}, children: [], childNodes: [], textContent: x, _text: x } : x); }); return this; };
  e.prepend = e.append;
  e.replaceChildren = function (...k) { this.children = []; this._text = ''; return this.append(...k); };
  e.addEventListener = function (ev, fn) { this['on' + ev] = fn; return this; };
  e.setAttribute = function (k, v) { this.attrs[k] = v; };
  e.querySelector = () => null;
  e.querySelectorAll = () => [];
  e.remove = () => {};
  if (kids) e.append(...kids);
  return e;
}
const walk = (n, out) => { out = out || []; if (!n) return out; out.push(n); (n.children || []).forEach((c) => walk(c, out)); return out; };
const textOf = (n) => String((n && n.textContent) || '');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'documents.js'), 'utf8');
const PAGE = 120, TOTAL = 300;
const row = (i) => ({ id: i, name: 'مستند ' + i, kind: 'pdf', kind_label: 'PDF', size: 1024, uploaded_at: '2026-12-01' });

async function run() {
  const calls = [];
  const main = el('div');
  const ctx = {
    window: null, document: { getElementById: () => null, createElement: (t) => el(t), head: Object.assign(el('head'), { appendChild: function (x) { this.append(x); return x; } }), body: Object.assign(el('body'), { appendChild: function (x) { this.append(x); return x; } }), addEventListener: () => {}, querySelector: () => null },
    console: console, setTimeout, clearTimeout, Promise, JSON, Math, Number, String, Object, Array, Date, RegExp, Error, Intl, encodeURIComponent, decodeURIComponent,
    S: { meta: { user: { role: 'admin', lead: true }, data: {} }, data: {} },
    h: el, T: (x) => x, tr: (x) => x, trf: (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m)),
    toast: () => {}, modal: () => {}, fmtSize: (n) => String(n), fmtDate: (v) => String(v || ''), icon: () => el('svg'),
    dzToday: () => '2026-12-29', localStorage: { getItem: () => null, setItem: () => {} },
    dzDmy: (v) => String(v || ''), dzBadge: (t) => el('span', {}, t), dzStat: (l, v) => el('div', {}, l + ': ' + v),
    watchI18n: () => {}, confirm: () => true, prompt: () => '', alert: () => {}, URL, URLSearchParams, TextEncoder, Uint8Array, Blob: class {}, File: class {},
    fetch: async () => ({ ok: true, json: async () => ({}) }), navigator: { clipboard: { writeText: async () => {} } },
    api: async (p) => {
      calls.push(p);
      const u = new URL('http://x/' + String(p));
      const limit = Number(u.searchParams.get('limit') || PAGE);
      const offset = Number(u.searchParams.get('offset') || 0);
      const n = Math.max(0, Math.min(limit, TOTAL - offset));
      const rows = Array.from({ length: n }, (_, i) => row(offset + i + 1));
      return { rows, sections: [{ key: 'all', label: 'كل المستندات', count: TOTAL }], total: TOTAL, total_size: 0, tags: [], chips: [] };
    },
  };
  ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  await vm.runInContext('pageDocuments', ctx)(main);
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setTimeout(r, 30));
  return { calls, main };
}

(async () => {
  process.on('unhandledRejection', (e) => console.log('[unhandled] ' + (e && e.message)));
  const { calls, main } = await run();
  ok(calls.length >= 1, 'الصفحة عملت نداء تحميل أول', calls.join(' | '));
  ok(/limit=120/.test(calls[0]) && !/offset=/.test(calls[0]), 'النداء الأول limit=120 من غير offset', calls[0]);

  const btn = () => walk(main).find((n) => n.tag === 'button' && /المزيد/.test(textOf(n)));
  const b1 = btn();
  ok(!!b1, 'زرار «المزيد» ظاهر لأن فيه باقي', b1 ? textOf(b1) : 'مفيش زرار');
  ok(!!b1 && /120/.test(textOf(b1)) && /300/.test(textOf(b1)), 'والزرار بيقول المحمّل والإجمالي', b1 && textOf(b1));

  if (b1) { b1.attrs.onclick(); await new Promise((r) => setTimeout(r, 60)); }
  ok(calls.length === 2, 'الضغط عمل نداء تاني واحد', calls.join(' | '));
  ok(/offset=120/.test(String(calls[1])), 'والنداء التاني فيه offset=120', calls[1]);

  // نوصل لآخر المستودع: الضغط لحد ما الزرار يختفي
  for (let i = 0; i < 4; i++) { const b = btn(); if (!b) break; b.attrs.onclick(); await new Promise((r) => setTimeout(r, 60)); }
  ok(!btn(), 'الزرار اختفى عند آخر المستودع', btn() ? textOf(btn()) : 'مختفي');
  const last = String(calls[calls.length - 1]);
  ok(/offset=\d+/.test(last) && Number((last.match(/offset=(\d+)/) || [])[1]) >= 240, 'وآخر نداء طلب الصفحة الأخيرة', last);

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
