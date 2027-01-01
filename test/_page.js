'use strict';
// test/_page.js — قراءة صفحة HTML مع سكربتاتها المضمّنة (قاعدة P06)
//
// ٣١ ديسمبر ٢٠٢٦: سكربتات الصفحات اتحوّلت لملفات public/_inline/<path>.js، فالقراءة من الـHTML
// لوحدها بقت تقول «الدالة مش موجودة» وهي شغالة. readPage بيرجّع الـHTML وبعده محتوى أي ملف
// inline مربوط بيه، فالتفتيش على دالة في الصفحة بيلاقيها.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

function inlineFor(rel) {
  const slug = String(rel).replace(/^\/+/, '').replace(/[\/.]/g, '-');   // public/price-policy.html ⇒ public-price-policy-html
  const dir = path.join(ROOT, 'public', '_inline');
  let files = [];
  try { files = fs.readdirSync(dir); } catch (e) { return ''; }
  const base = slug.replace(/-html$/, '');
  const hit = files.filter((f) => f === base + '.js' || f.indexOf(base + '-') === 0 || f.indexOf(base + '.') === 0);
  return hit.map((f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch (e) { return ''; } }).join('\n');
}

function readPage(rel) {
  let html = '';
  try { html = fs.readFileSync(path.join(ROOT, rel), 'utf8'); } catch (e) { html = ''; }
  const inl = inlineFor(rel);
  return inl ? html + '\n' + inl : html;
}

module.exports = { readPage, inlineFor };
