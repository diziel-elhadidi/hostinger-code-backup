'use strict';
// test/p02-UI-297-modal-a11y.test.js — UI-297
// البند: المودال مالوش role=dialog ولا Escape ولا رجوع للفوكس.
// التيست بيفتح مودال حقيقي من public/app.js جوه DOM ويقيس: الدور، الفوكس الأول، Escape، ورجوع الفوكس.
const fs = require('fs'), path = require('path'), vm = require('vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const dom = new JSDOM('<!doctype html><html><body><div id="app"><div id="main"></div></div><button id="opener">افتح</button></body></html>',
  { url: 'https://dashboard.diziel.app/staff/#/clients', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({}), text: async () => '{}' });
w.matchMedia = () => ({ matches: false, addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.HTMLCanvasElement.prototype.getContext = () => ({ measureText: () => ({ width: 10 }), fillText() { }, clearRect() { }, beginPath() { }, moveTo() { }, lineTo() { }, stroke() { }, fill() { }, arc() { }, save() { }, restore() { }, translate() { }, scale() { }, setTransform() { } });
const ctx = dom.getInternalVMContext();
let loadErr = null; try { vm.runInContext(SRC, ctx, { filename: 'app.js' }); } catch (e) { loadErr = e; }
ok(!loadErr, '١) app.js اتحمّل', loadErr && loadErr.message);

const doc = w.document;
const opener = doc.getElementById('opener');
opener.focus();
ok(doc.activeElement === opener, '٢) قبل الفتح الفوكس على زرار الشاشة', doc.activeElement && doc.activeElement.id);

let err = null;
try { vm.runInContext("modal('تعديل بيانات', h('div',{},'محتوى'), [h('button',{class:'btn'},'حفظ')])", ctx); } catch (e) { err = e; }
ok(!err, '٣) المودال اتفتح من غير خطأ', err && err.message);

const ov = doc.querySelector('.overlay');
const box = doc.querySelector('.overlay .modal');
ok(!!ov && !!box, '٤) المودال مرسوم في الصفحة');
ok(box && box.getAttribute('role') === 'dialog', '٥) role=dialog على صندوق المودال', box && box.getAttribute('role'));
ok(box && box.getAttribute('aria-modal') === 'true', '٦) aria-modal=true', box && box.getAttribute('aria-modal'));
ok(!!box && box.contains(doc.activeElement), '٧) الفوكس دخل جوه المودال', doc.activeElement && doc.activeElement.tagName);

let escErr = null;
try { doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } catch (e) { escErr = e; }
ok(!escErr, '٨) حدث Escape اتنفّذ', escErr && escErr.message);
ok(!doc.querySelector('.overlay'), '٩) Escape قفل المودال وشاله من الصفحة');
ok(doc.activeElement === opener, '١٠) الفوكس رجع لزرار الشاشة بعد الإغلاق', doc.activeElement && (doc.activeElement.id || doc.activeElement.tagName));

console.log('\np02-UI-297: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
