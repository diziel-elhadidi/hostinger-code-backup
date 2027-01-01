'use strict';
// ============================================================================
// test/TOAST-ERROR-VISIBLE.test.js — ٢ يناير ٢٠٢٧
//   عيب اتكشف من تيست «إلغاء طلب الفك»: `toast(msg, true)` كان بيضيف الرسالة وبعدها **يشيل كل**
//   رسائل الخطأ — بما فيها اللي لسه اتضافت. يعني كل رفض من السيرفر كان بيتبلع، والشاشة تفضل زي ما هي.
//   الحارس ده بيثبّت: رسالة الخطأ بتظهر · واحدة بس في المرة · ورسالة النجاح العادية ماتتأثرش.
//   التشغيل: node test/TOAST-ERROR-VISIBLE.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), vm = require('vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(process.argv[2] || 'public/app.js', 'utf8');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });
const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>',
  { url: 'https://test.diziel.app/driver/', runScripts: 'outside-only', pretendToBeVisual: true });
const W = dom.window;
W.fetch = async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), text: async () => '{}' });
W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
W.scrollTo = () => { }; W.alert = () => { };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);
const toastText = () => run("(() => { const c = document.getElementById('toast'); return c ? String(c.textContent || '') : ''; })()");
const toastCount = () => run("(() => { const c = document.getElementById('toast'); return c ? c.children.length : 0; })()");

run("toast('رسالة خطأ أولى', true)");
t('١) رسالة الخطأ ظاهرة للمستخدم (مش بتتبلع)', /رسالة خطأ أولى/.test(toastText()), toastText());
t('٢) وفيه عنصر واحد في صندوق الرسائل', toastCount() === 1, toastCount());
t('٣) وعليها role=alert (قارئ الشاشة بيقراها)', run("(() => { const c = document.getElementById('toast'); const n = c && c.children[0]; return !!(n && n.getAttribute('role') === 'alert'); })()") === true);
run("toast('رسالة خطأ تانية', true)");
t('٤) رسالة خطأ تانية بتستبدل الأولى (واحدة بس في المرة)', /رسالة خطأ تانية/.test(toastText()) && !/رسالة خطأ أولى/.test(toastText()), toastText());
t('٥) ومفيش تراكم', toastCount() === 1, toastCount());
run("toast('تم الحفظ')");
t('٦) رسالة النجاح العادية ظاهرة كمان', /تم الحفظ/.test(toastText()), toastText());
t('٧) ورسالة الخطأ لسه موجودة معاها (مش بتتشال برسالة نجاح)', /رسالة خطأ تانية/.test(toastText()), toastText());
t('٨) والزرار × بيقفل رسالة الخطأ', run("(() => { const c = document.getElementById('toast'); const n = [...c.children].find(x => x.classList.contains('e')); const x = n && n.querySelector('.toast-x'); if (!x) return false; x.click(); return !/رسالة خطأ تانية/.test(String(c.textContent || '')); })()") === true);

console.log('\nTOAST-ERROR-VISIBLE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(0);
