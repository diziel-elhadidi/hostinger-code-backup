'use strict';
// _page.js — قراءة صفحة مع سكربتاتها الـinline (قاعدة P06: «أي فحص UI يقرا الـHTML لازم يقرا public/_inline/ كمان»).
//   السبب: صفحات كتير بتحوّل سكربتها لملف public/_inline/<name>.js، والفحص اللي بيقرا الـHTML
//   لوحده بيقول «الميزة اتشالت» وهي شغالة. استخدم readPage('public/share.html') بدل readFileSync.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

function inlineOf(relHtml) {
  const full = path.join(ROOT, relHtml);
  let html = '';
  try { html = fs.readFileSync(full, 'utf8'); } catch (e) { return ''; }
  const srcs = [...html.matchAll(/<script[^>]+src="([^"]*\/_inline\/[^"]+)"/g)].map((m) => m[1].replace(/^\//, ''));
  const extra = [];
  for (const s of srcs) { try { extra.push(fs.readFileSync(path.join(ROOT, 'public', s.replace(/^public\//, '')), 'utf8')); } catch (e) { } }
  // لو مفيش سكربت معلن، جرّب الاسم المتوقع من المسار
  if (!extra.length) {
    const guess = 'public/_inline/' + relHtml.replace(/^public\//, '').replace(/\//g, '--').replace(/\.html?$/, '') + '-1.js';
    try { extra.push(fs.readFileSync(path.join(ROOT, guess), 'utf8')); } catch (e) { }
  }
  return extra.join('\n');
}

// نص الصفحة + سكربتاتها الـinline
function readPage(relHtml) {
  let html = '';
  try { html = fs.readFileSync(path.join(ROOT, relHtml), 'utf8'); } catch (e) { return ''; }
  return html + '\n' + inlineOf(relHtml);
}

module.exports = { readPage, inlineOf, ROOT };
