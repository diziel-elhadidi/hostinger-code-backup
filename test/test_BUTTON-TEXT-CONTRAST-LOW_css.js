'use strict';
// ============================================================================
// test/test_BUTTON-TEXT-CONTRAST-LOW_css.js — BUTTON-TEXT-CONTRAST-LOW (١ يناير ٢٠٢٧)
//   العيب: في الثيم الغامق صفوف خطوات الدليل كانت `background:var(--id-card)` (#292C30)
//   والنص موروث كحلي غامق (#0B2240) ⇒ تباين ≈ 1.3:1، وزرار «تخطي» كان أبيض على أبيض
//   بسبب قاعدة `html[data-theme="dark"] .btn.ghost{color:var(--id-text)!important}`.
//   الفحص بيقرا ملفات CSS الحقيقية اللي الصفحة بتحمّلها، بيحلّ متغيّرات الهوية لكل ثيم،
//   وبيحسب نسبة التباين (WCAG 2.1) لكل زرار — لازم ≥ 4.5:1.
//   التشغيل: node test/test_BUTTON-TEXT-CONTRAST-LOW_css.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const PUB = path.join(__dirname, '..', 'public');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

// الملفات اللي public/index.html بيحمّلها بالترتيب (المتغيّرات في identity-tokens بتغلب style.css)
const FILES = ['style.css', 'ux-fixes.css', 'identity-tokens.css', 'roomview.css', 'convo.css', 'tech-table.css', 'mobile.css'];
const css = FILES.filter((f) => fs.existsSync(path.join(PUB, f))).map((f) => fs.readFileSync(path.join(PUB, f), 'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');

// ── تحليل القواعد: sel => {prop: {val, imp}} ──
const rules = [];
{
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    const sel = m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim();
    if (!sel || sel.startsWith('@')) continue;
    const decls = {};
    for (const d of m[2].split(';')) {
      const i = d.indexOf(':');
      if (i < 0) continue;
      const p = d.slice(0, i).trim().toLowerCase();
      let v = d.slice(i + 1).trim();
      const imp = /!important/i.test(v);
      v = v.replace(/!important/i, '').trim();
      if (p) decls[p] = { val: v, imp };
    }
    rules.push({ sels: sel.split(',').map((s) => s.trim()), decls });
  }
}

// ── متغيّرات الثيم ──
function vars(theme) {
  const out = {};
  for (const r of rules) {
    const s = r.sels.join(',');
    const isDark = /data-theme=["']?dark/.test(s);
    const isRoot = r.sels.some((x) => x === ':root');
    if (theme === 'dark' ? !(isDark || isRoot) : !isRoot) continue;
    if (theme === 'dark' && isRoot && rules.indexOf(r) > rules.map((x) => /data-theme=["']?dark/.test(x.sels.join(','))).lastIndexOf(true)) continue;
    for (const [p, d] of Object.entries(r.decls)) if (p.startsWith('--')) out[p] = d.val;
  }
  return out;
}
const V = { light: vars('light'), dark: vars('dark') };

function resolve(val, theme, depth = 0) {
  if (depth > 8) return val;
  const m = String(val).match(/var\(\s*(--[\w-]+)\s*(?:,\s*([^)]+))?\)/);
  if (!m) return val;
  const v = V[theme][m[1]] || (m[2] ? m[2].trim() : '');
  return resolve(String(val).replace(m[0], v || '#000000'), theme, depth + 1);
}

// آخر إعلان لخاصية داخل قاعدة مطابقة (الأهمية بتغلب، وبعدها الترتيب)
const norm = (x) => String(x).replace(/\s+/g, ' ').trim();
function decl(selector, prop, theme) {
  let best = null;
  const want = norm(selector);
  for (const r of rules) {
    const hit = r.sels.some((x) => { const n = norm(x); return n === want || n.endsWith(' ' + want) || n.endsWith('>' + want); });
    if (!hit) continue;
    const s = r.sels.join(',');
    const isDark = /data-theme=["']?dark/.test(s);
    if (isDark && theme !== 'dark') continue;
    const d = r.decls[prop];
    if (!d) continue;
    if (!best || d.imp || !best.imp) best = d;
  }
  return best ? resolve(best.val, theme) : null;
}

function hex(c) {
  if (!c) return null;
  const m = String(c).trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((x) => x + x).join('');
  return h;
}
const lum = (h) => {
  const x = hex(h); if (!x) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
function ratio(a, b) {
  const la = lum(a), lb = lum(b);
  if (la == null || lb == null) return null;
  const hi = Math.max(la, lb), lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

// ── الحالات المطلوبة: كل زرار في الدليل، في الثيمين ──
const CASES = [
  // [اسم الحالة, محدد الخلفية, محدد النص, خلفية احتياطية لو مش متعرّفة]
  ['صف خطوة (عادي) — .dz-gd-steps button', '.dz-gd-steps button', '.dz-gd-steps button', '#fff', '#0B2240'],
  ['صف الخطوة الحالية — li.now button', '.dz-gd-steps li.now button', '.dz-gd-steps li.now button', '#eef6fa', '#0B2240'],
  ['زرار «تخطي» — .dz-gdrawer .btn.ghost', '.dz-gdrawer .btn.ghost', '.dz-gdrawer .btn.ghost', '#fff', '#0B2240'],
  ['الزرار الأساسي — .btn', '.btn', '.btn', '#1F2A44', '#FFFFFF'],
];

for (const theme of ['light', 'dark']) {
  for (const [label, bgSel, fgSel, bgFallback, fgFallback] of CASES) {
    const bg = decl(bgSel, 'background', theme) || decl(bgSel, 'background-color', theme) || bgFallback;
    const fg = decl(fgSel, 'color', theme) || fgFallback;
    const r = ratio(bg, fg);
    ok(r != null && r >= 4.5, `[${theme}] ${label}: تباين ${r == null ? '?' : r.toFixed(2)}:1 (المطلوب ≥ 4.5)`, `${fg} على ${bg}`);
  }
}

// الدليل لوحة فاتحة في الثيمين: الخلفية لازم تفضل فاتحة والنص غامق
const darkBg = decl('.dz-gd-steps button', 'background', 'dark');
const darkFg = decl('.dz-gd-steps button', 'color', 'dark');
ok(/^#(f{3}|f{6})$/i.test(darkBg || '') || (lum(darkBg) || 0) > 0.7, 'الثيم الغامق: صفوف الخطوات خلفيتها فاتحة (الدليل لوحة فاتحة)', darkBg);
ok((lum(darkFg) || 1) < 0.3, 'الثيم الغامق: نص صفوف الخطوات غامق', darkFg);

console.log('\nBUTTON-TEXT-CONTRAST-LOW: ' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
