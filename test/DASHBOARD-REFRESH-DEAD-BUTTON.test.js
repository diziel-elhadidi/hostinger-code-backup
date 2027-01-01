'use strict';
// ============================================================================
// test/DASHBOARD-REFRESH-DEAD-BUTTON.test.js — ١ يناير ٢٠٢٧
// زرار تحديث لوحة التحكم (`public/app.js` ~:4982) كان بيستبدل نفسه spinner والصفحة بتتعاد،
//   ومفيش أي رجوع لو التحديث علّق: زرار «إعادة المحاولة» كان بيظهر **بس** لو pageDashboard رمى خطأ.
// الإصلاح: مخرج بعد سقف ٨ ثواني — الزرار يرجع «إعادة المحاولة» + سطر يوضّح، والسقف بيتلغي لو نجح.
// التيست بيشغّل **الهاندلر الحقيقي** من app.js على DOM وهمي.
//   node test/DASHBOARD-REFRESH-DEAD-BUTTON.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const j = (x) => { try { return JSON.stringify(x); } catch (e) { return String(x); } };
const flat = (n) => { if (n == null) return ''; if (typeof n === 'string') return n; let t = String(n.textContent || n.nodeText || ''); for (const k of (n.kids || [])) t += ' ' + flat(k); return t; };
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + j(x).slice(0, 260) : '')); } };

const cut = (src, sig) => { const i = src.indexOf(sig); if (i < 0) return ''; const j = src.indexOf('{', i + sig.length - 1); let d = 0, k = j; for (; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (!d) break; } } return src.slice(j, k + 1); };
const body = cut(APP, 'const onRefresh = async (e) =>');
ok(!!body, '٠) هاندلر التحديث اتقرأ من الملف');

// ---- DOM وهمي بسيط ----
const mkEl = (tag, attrs, kids) => {
  const el = {
    tag, attrs: attrs || {}, kids: (kids || []).filter(Boolean), children: [], className: (attrs && attrs.class) || '', textContent: '',
    replaceChildren(...n) { this.kids = n.filter(Boolean); for (const k of this.kids) k.parent = this; },
    prepend(n) { if (n) { this.kids.unshift(n); n.parent = this; } },
    append(...n) { for (const k of n.filter(Boolean)) { this.kids.push(k); k.parent = this; } },
    remove() { this.removed = true; const p = this.parent; if (p) p.kids = p.kids.filter((k) => k !== this); },
    querySelector(sel) { const cls = String(sel).replace('.', ''); const walk = (x) => { if (!x) return null; if (String(x.className || '').split(' ').includes(cls)) return x; for (const k of (x.kids || [])) { const r = walk(k); if (r) return r; } return null; }; return walk(this); },
    addEventListener() { }, setAttribute() { }, removeAttribute() { },
  };
  return el;
};
const h = (tag, attrs, ...kids) => mkEl(tag, attrs, kids);
const documentStub = { createTextNode: (t) => ({ nodeText: t }), querySelector: () => null, getElementById: () => null };

const run = (dashboard) => {
  const main = mkEl('div', {});
  const b = mkEl('button', {});
  const S = { routeN: 7 };
  const f = new Function('h', 'document', 'main', 'S', 'myRoute', 'pageDashboard', 'loadPills', 'ntfNudge', 'fail',
    'return (async (e) => ' + body + ');');
  const handler = f(h, documentStub, main, S, 7, dashboard, () => Promise.resolve(), () => null, () => { });
  return { main, b, S, p: handler({ currentTarget: b }) };
};

(async () => {
  // ١) نجاح سريع: مفيش أي مخرج بيتعرض
  const a = run(() => Promise.resolve());
  await a.p;
  ok(!a.main.querySelector('.dz-refresh-slow'), '١) نجاح فوري ⇒ مفيش سطر «بياخد وقت»');
  ok(a.b.disabled === true, '١) الزرار فضل زي ما الصفحة الجديدة بتستبدله (مفيش رجوع مبكر)');

  // ٢) علّق: بعد ٨ ثواني الزرار يرجع وسطر يظهر
  let release; const hanging = new Promise((r) => { release = r; });
  const c = run(() => hanging);
  const t0 = Date.now();
  await new Promise((r) => setTimeout(r, 8300));
  ok(Date.now() - t0 >= 8000, '٢) استنينا السقف فعلًا', Date.now() - t0);
  ok(c.b.disabled === false, '٢) الزرار رجع قابل للضغط بعد السقف');
  ok(j(c.b.kids.map((k) => k.nodeText || k.textContent || '')).includes('إعادة المحاولة'), '٢) نص الزرار بقى «إعادة المحاولة»', c.b.kids.map((k) => k.nodeText || k.textContent || ''));
  ok(!!c.main.querySelector('.dz-refresh-slow'), '٢) سطر «بياخد وقت أطول» ظهر');
  release(); await c.p;
  ok(!c.main.querySelector('.dz-refresh-slow'), '٢) السطر بيتشال أول ما التحديث يحسم');

  // ٣) رمى خطأ: السلوك القديم زي ما هو (بانل + زرار إعادة المحاولة)
  const d = run(() => Promise.reject(new Error('السيرفر مش متاح')));
  await d.p;
  const panel = d.main.kids[0];
  ok(!!panel && flat(panel).includes('إعادة المحاولة'), '٣) الخطأ لسه بيعرض زرار «إعادة المحاولة»', flat(panel));

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
