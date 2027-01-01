'use strict';
// ============================================================================
// ORPHAN-SCREENS-DOORS — أمر محمد ١ يناير ٢٠٢٧: «٩ شاشات اتبنت واتنسيت» — كلهم بياخدوا باب.
//   الشاشات اللي الراوتر بيفتحها ومفيش أي حاجة في التطبيق بتودّيها.
//   التيست بيثبت لكل واحدة: (١) صف في NAV_GROUPS في قسم منطقي · (٢) اسم عربي (مش مفتاح لاتيني) ·
//   (٣) صلاحية (الدور الصح بيشوف، والغلط مايشوفش) · (٤) الرابط بيشاور على #/<key> فعلًا.
//   (orderflow اتغطى في ORDERFLOW-NAV-AND-ASSIGN.)
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('/workspace/fix2/node_modules/jsdom');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const lineOf = (m) => { const i = APP.indexOf(m); if (i < 0) throw new Error('مش لاقي ' + m); const j = APP.indexOf('\n', i); return APP.slice(i, j); };
const exprOf = (m, p) => { let t = lineOf(m).slice(p.length); const c = t.indexOf('//'); if (c >= 0) t = t.slice(0, c); return t.trim().replace(/;+$/, '').trim(); };

const CASES = [
  { key: 'payaccounts', group: 'الحسابات', yes: ['admin', 'executive', 'accountant'], no: ['driver', 'sales'] },
  { key: 'partner_withdrawals', group: 'الحوكمة والشركاء', yes: ['admin', 'executive'], no: ['driver', 'sales'] },
  { key: 'releases', group: 'النظام', yes: ['admin', 'executive'], no: ['sales', 'operations'] },
  { key: 'datagaps', group: 'التشغيل', yes: ['admin', 'operations'], no: ['driver', 'sales'] },
  { key: 'nlog', group: 'النظام', yes: ['admin', 'executive'], no: ['sales', 'operations'] },
  { key: 'liccalc', group: 'الملاك والأسطول', yes: ['admin', 'executive'], no: ['sales', 'operations'] },
];

(async () => {
 try {
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://x.test/#/dashboard' });
  const document = dom.window.document;
  const tr = (x) => String(x == null ? '' : x);
  const h = (tag, attrs, ...kids) => { const el = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v === false || v == null) continue; if (k === 'class') el.className = v; else el.setAttribute(k, v); } for (const kid of kids.flat(Infinity)) { if (kid == null) continue; el.append(kid.nodeType ? kid : document.createTextNode(String(kid))); } return el; };

  const G = new Function('return (' + exprOf('const NAV_GROUPS = ', 'const NAV_GROUPS = ') + ');')();
  const NAV = new Function('return (' + exprOf('const NAV = [', 'const NAV = ') + ');')();
  // كل NAV.push في app.js — عشان الأسماء اللي بتتضاف بره المصفوفة
  // كل NAV.push — ممكن تكون على أكتر من سطر، فبنقفل القوس بالعدّ
  for (let i = APP.indexOf('NAV.push('); i >= 0; i = APP.indexOf('NAV.push(', i + 1)) {
    const st = APP.indexOf('(', i); let d = 0, end = -1;
    for (let k = st; k < APP.length; k++) {
      const c = APP[k];
      if (c === '"' || c === "'" || c === '`') { const q = c; k++; while (k < APP.length) { if (APP[k] === '\\') { k += 2; continue; } if (APP[k] === q) break; k++; } continue; }
      if (c === '(') d++; else if (c === ')') { d--; if (!d) { end = k; break; } }
    }
    if (end < 0) continue;
    try { const arr = new Function('return [' + APP.slice(st + 1, end) + '];')(); arr.forEach((x) => { if (Array.isArray(x) && x[0]) NAV.push(x); }); } catch (e) { }
  }
  const LBL = Object.fromEntries(NAV);
  // allowed بقى على أكتر من سطر (البنود الجديدة) — بناخد من تعريفه لحد `;  S.allowed`
  const ai = APP.indexOf('const allowed = (k) =>'); const ae = APP.indexOf('S.allowed = allowed', ai);
  const allowedExpr = APP.slice(ai + 'const allowed = '.length, ae).replace(/;\s*$/, '').trim();
  // بوابة payaccounts بالقدرات مش بالدور (زي المسار نفسه: money || finance || admin) —
  // فالحساب الفحص بياخد نفس الأعلام اللي السيرفر بيدّيها للدور ده.
  const CAPS = { admin: { money: true, finance: true }, executive: { finance: true }, accountant: { finance: true }, 'acc_mgr': { finance: true }, 'fin_mgr': { money: true } };
  const allowedFor = (role) => new Function('m', '_allowedBase', 'return (' + allowedExpr + ');')({ user: Object.assign({ role, id: 1 }, CAPS[role] || {}) }, () => true);
  const linkSrc = exprOf('const link = (k) =>', 'const link = ');
  const link = new Function('h', 'LBL', 'cur', 'ACC_TABS', 'E', 'S', 'icon', 'NAV_IC', 'accPill', 'PILL_TIP', 'return (' + linkSrc + ');')(
    h, LBL, 'dashboard', [], {}, {}, () => document.createElement('i'), {}, () => null, {});

  for (const c of CASES) {
    const grp = G.find(([g, ks]) => ks.includes(c.key));
    ok(!!grp, '(' + c.key + ') صف في القايمة', grp && grp[0]);
    ok(!!grp && grp[0] === c.group, '(' + c.key + ') في القسم المنطقي «' + c.group + '»', grp && grp[0]);
    ok(LBL[c.key] && /[\u0600-\u06FF]/.test(LBL[c.key]), '(' + c.key + ') اسمه عربي مش مفتاح لاتيني', LBL[c.key]);
    ok(c.yes.every((r) => allowedFor(r)(c.key) === true), '(' + c.key + ') الصلاحية: ' + c.yes.join('/') + ' بيشوفوه');
    ok(c.no.every((r) => allowedFor(r)(c.key) === false), '(' + c.key + ') والغلط مايشوفهوش: ' + c.no.join('/'));
    const a = link(c.key);
    ok(a.getAttribute('href') === '#/' + c.key, '(' + c.key + ') اللينك بيروح على #/' + c.key, a.getAttribute('href'));
  }
  // ملاحظة موثّقة: plans اسم بديل لـdevplan (مش شاشة مستقلة)، وlawyer_review إجراء جوه مودال مش شاشة
  ok(/k === 'devdocs' \|\| k === 'devplan' \|\| k === 'plans'/.test(APP), '(٧) plans اسم بديل لـdevplan — مش باب جديد');
 } catch (e) { fails++; console.log('✗ الاعتماد الناقص: ' + String((e && e.message) || e)); }
  console.log('');
  if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
  console.log('OK ORPHAN-SCREENS-DOORS — ٦ شاشات بقى ليهم باب في القايمة بصلاحية ولينك');
  process.exit(0);
})();
