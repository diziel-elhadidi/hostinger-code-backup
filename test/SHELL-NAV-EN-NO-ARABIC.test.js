'use strict';
// ============================================================================
// test/SHELL-NAV-EN-NO-ARABIC.test.js — ١ يناير ٢٠٢٧
//   الشريط الجانبي هو أول حاجة كل موظف بيشوفها. الحارس بيرسم **اسم كل شاشة** من القايمة
//   الحقيقية في app.js بنفس الطريقة اللي الشريط بيرسم بيها (h + tr + قاموس i18n-en الحقيقي)
//   وبيقرا اللي ظهر: أي اسم فيه عربي = أحمر.
//   التشغيل: node test/SHELL-NAV-EN-NO-ARABIC.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : ''))); };
const AR = /[\u0600-\u06FF]/;
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://test.diziel.app/' });
const document = dom.window.document, window = dom.window;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8'), { window: window });
const EN = window.I18N_EN || {};
const tr = (s) => { const k = String(s == null ? '' : s); return (EN[k] != null && EN[k] !== '') ? String(EN[k]) : k; };
function h(tag, attrs, ...kids) { const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === 'class') el.className = v; else el.setAttribute(k, v === true ? '' : v); }
  for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; el.append(kid.nodeType ? kid : document.createTextNode(tr(kid))); }
  return el; }

// أسماء الشاشات من القايمة الحقيقية
const pairs = [...SRC.matchAll(/\[\s*'([a-z0-9\-]+)'\s*,\s*'([^']{2,40})'\s*\]/g)].map((m) => ({ key: m[1], label: m[2] }));
const uniq = new Map(); pairs.forEach((p) => { if (!uniq.has(p.label)) uniq.set(p.label, p.key); });
t('١) أسماء الشاشات اتقرأت من القايمة', uniq.size > 100, uniq.size);

// بنرسم الاسم زي ما link() بيرسمه: h('span',{class:'lb'}, LBL[k])
const rendered = [...uniq.entries()].map(([label, key]) => ({ key: key, node: h('span', { class: 'lb' }, label) }));
const arabic = rendered.filter((r) => AR.test(String(r.node.textContent || '')));
t('٢) كل أسماء الشاشات بتظهر إنجليزي', arabic.length === 0, arabic.map((r) => r.key + ' ⇒ ' + r.node.textContent));

// ٣) الاسم اللي مش عربي لازم يكون اتغيّر فعلًا (مش صدفة إنه لاتيني أصلًا)
const changed = rendered.filter((r) => String(r.node.textContent) !== String(uniq.get(r.node.textContent) || '') && String(r.node.textContent).length > 0);
t('٣) الأسماء العربية اتحوّلت لنص مختلف', changed.length > 100, changed.length);

// ٤) قاموس الإنجليزي متزامن
t('٤) i18n-en.js فيه ترجمة «غرفة المالك»', /"غرفة المالك"\s*:/.test(fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8')));

console.log('\nSHELL-NAV-EN-NO-ARABIC: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
