'use strict';
// ============================================================================
// test/uj-grw-01-growth-tab.test.js — بند UJ-GRW-01
// «إعدادات النمو: التبويب بيرمي خطأ money is not defined ومش بيفتح».
//
// العيب الأصلي: مركز النمو اتنقل لـIIFE تاني في public/adv.js مالوش access لـmoney بتاع البلوك الأول،
// فكل تبويب بيستدعي money كان بيرمي ReferenceError والسكربت بيقف.
// الإصلاح (٢١ ديسمبر): تعريف money محلي جوه البلوك التاني (public/adv.js:92-94).
//
// الفحص:
//   ١) ساكن: كل IIFE في adv.js بينادي money() لازم يعرّفه بنفسه (مفيش متغير حر).
//   ٢) تشغيل حقيقي: adv.js بيتحمّل في sandbox ويتم استدعاء كل تبويبات ADV.growth —
//      أي خطأ «X is not defined» = فشل.
//
// التشغيل: node test/uj-grw-01-growth-tab.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

const FILE = path.join(__dirname, '..', 'public', 'adv.js');
const src = fs.readFileSync(FILE, 'utf8');
const lines = src.split('\n');

// ---------- ١) الفحص الساكن ----------
const starts = [], ends = [];
lines.forEach((l, i) => { if (/^\(function \(\) \{$/.test(l)) starts.push(i); if (l === '})();') ends.push(i); });
let badBlocks = [];
for (const st of starts) {
  const en = ends.filter((e) => e > st)[0];
  if (en == null) continue;
  const body = lines.slice(st, en + 1).join('\n');
  const uses = (body.match(/(?<![\w.])money\(/g) || []).length;
  const defines = /(const|let|var)\s+money\s*=/.test(body) || /function money\s*\(/.test(body);
  if (uses > 0 && !defines) badBlocks.push({ from: st + 1, to: en + 1, uses });
}
ok(badBlocks.length === 0, '(١) كل بلوك بينادي money() عرّفه بنفسه — مفيش متغير حر', badBlocks);

// ---------- ٢) تشغيل حقيقي لكل تبويبات مركز النمو ----------
function mkNode(tag) {
  const n = {
    tag, children: [], attrs: {}, style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    textContent: '', innerHTML: '', value: '', checked: false, disabled: false, href: '', src: '',
    appendChild(c) { n.children.push(c); return c; }, append(...c) { n.children.push(...c); }, replaceChildren(...c) { n.children = c; },
    prepend() {}, insertBefore() {}, removeChild() {}, remove() {}, setAttribute() {}, removeAttribute() {}, getAttribute() { return null; },
    addEventListener() {}, removeEventListener() {}, focus() {}, blur() {}, click() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    closest() { return null; }, scrollIntoView() {}, getBoundingClientRect() { return { top: 0, left: 0, width: 0, height: 0 }; },
  };
  return n;
}
const h = (tag, attrs, ...kids) => { const n = mkNode(String(tag)); const isAttrs = attrs && typeof attrs === 'object' && !Array.isArray(attrs); if (isAttrs) n.attrs = attrs; const k = isAttrs ? kids : [attrs].concat(kids); n.children = k.filter((x) => x != null); return n; };
const emptyData = () => new Proxy({}, { get(t, k) { if (k === 'then') return undefined; if (k === 'length') return 0; if (k === Symbol.iterator) return [][Symbol.iterator].bind([]); return emptyData(); } });

const sandbox = {
  console, Intl, Date, Math, JSON, Promise, Number, String, Object, Array, Boolean, RegExp, Error, parseInt, parseFloat, isNaN, setTimeout, clearTimeout,
  document: { createElement: (t) => mkNode(t), querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, body: mkNode('body'), documentElement: mkNode('html') },
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} }, location: { hash: '', href: '' },
  h, api: async () => emptyData(), S: { meta: { user: { manager: true, finance: true, role: 'admin', username: 'admin' } }, route: {}, taxUi: {} },
  modal: () => {}, closeModal: () => {}, toast: () => {}, fail: () => {}, fmtNum: (v) => String(v), fmtSize: () => '', T: (s) => s, dzToday: () => '2026-12-25',
  confirm: () => true, alert: () => {}, prompt: () => '', fetch: async () => ({ ok: true, json: async () => ({}) }),
  BASE_CUR: 'جنيه', TONS_MAX: 40, requestAnimationFrame: (f) => setTimeout(f, 0),
};
sandbox.window = sandbox; sandbox.globalThis = sandbox; sandbox.self = sandbox;
vm.createContext(sandbox);
let loadErr = null;
try { vm.runInContext(src, sandbox, { filename: 'public/adv.js' }); } catch (e) { loadErr = e; }
ok(!loadErr, '(٢) public/adv.js بيتحمّل من غير أخطاء تحميل', loadErr && loadErr.message);
ok(sandbox.ADV && typeof sandbox.ADV.growth === 'function', '(٢) مركز النمو ADV.growth موجود', sandbox.ADV && Object.keys(sandbox.ADV).length);

(async () => {
  const tabs = ['content', 'campaigns', 'rewards', 'weekly', 'referrals', 'settings'];
  const undef = [];
  for (const t of tabs) {
    const main = mkNode('div');
    try { await sandbox.ADV.growth(main, t); } catch (e) { const m = String((e && e.message) || e); if (/is not defined/.test(m)) undef.push({ tab: t, msg: m }); }
  }
  ok(undef.length === 0, '(٢) كل تبويبات مركز النمو بتفتح من غير أي «X is not defined»', undef);
  const main2 = mkNode('div');
  let settingsErr = null;
  try { await sandbox.ADV.growth(main2, 'settings'); } catch (e) { settingsErr = e; }
  ok(!settingsErr || !/is not defined/.test(String(settingsErr.message)), '(٢) تبويب إعدادات النمو بيفتح — مفيش money is not defined', settingsErr && settingsErr.message);

  console.log('\nUJ-GRW-01: ' + (fails ? 'FAILED: ' + fails : 'ALL PASS'));
  process.exit(fails ? 1 : 0);
})();
