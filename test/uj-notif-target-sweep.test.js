// ITEM: UJ-NOTIF-DEEP
'use strict';
// ============================================================================
// UJ-NOTIF-DEEP-SWEEP — مفيش إشعار في النظام بيطلع بلا هدف
//   بيمسح كل نداءات notify( في كل ملفات .js وبيتأكد إن كل نداء معاه url أو
//   type/kind، يعني openTarget() بيلاقي حاجة يفتحها. لو حد ضاف نداء جديد بلا
//   إشارة، التيست ده بيفشل ويقول الملف والسطر.
//   node test/uj-notif-target-sweep.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

// ---------- الماسح ----------
function scan(root) {
  // الملفات اللي مش في نطاقي (البوابة/العروض/الحراس/الموقع) مش بتتحاسب هنا — ليها وكيل تاني
  const SKIP = new Set(['portal.js', 'quotes.js', 'guards.js', 'seo.js']);
  const files = fs.readdirSync(root).filter((f) => f.endsWith('.js') && !SKIP.has(f) && fs.statSync(path.join(root, f)).isFile());
  const out = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    const re = /notify\s*\(/g; let m;
    while ((m = re.exec(src))) {
      let i = m.index + m[0].length, depth = 0, start = -1;
      for (; i < src.length; i++) {
        const c = src[i];
        if (c === '(') depth++;
        else if (c === ')') { if (depth === 0) break; depth--; }
        else if (c === '{' && depth === 0) { start = i; break; }
      }
      if (start < 0) continue;
      let d = 0, j = start;
      for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}') { d--; if (d === 0) { j++; break; } } }
      const obj = src.slice(start, j);
      if (!/title\s*:/.test(obj)) continue;
      const pick = (k) => { const mm = obj.match(new RegExp('\\b' + k + '\\s*:\\s*([^,}]+)')); return mm ? mm[1].trim() : null; };
      const url = pick('url'), type = pick('type'), kind = pick('kind'), tag = pick('tag');
      const lit = (v) => { if (!v) return null; const q = v.match(/^'([^']*)'$/); return q ? q[1] : undefined; };   // undefined = تعبير مش ثابت
      out.push({ f, line: src.slice(0, m.index).split('\n').length, url, urlLit: lit(url), type, typeLit: lit(type), kind, tag });
    }
  }
  return out;
}

const sites = scan(ROOT);
ok(sites.length >= 150, 'الماسح لقى كل نداءات الإشعارات', sites.length);

const generic = sites.filter((s) => {
  const hasUrl = !!s.url && s.urlLit !== '/';
  const hasType = !!(s.type || s.kind);
  return !hasUrl && !hasType;
});
ok(generic.length === 0, 'مفيش نداء إشعار بلا هدف (url أو type/kind)', generic.map((g) => g.f + ':' + g.line).join(' · '));

// UJ-NOTIF-TYPES: كل إشعار له نوع (type/kind) — المركز بيصنّف بالأنواع، ونداء بلا نوع = إشعار أعمى
const noType = sites.filter((s) => !s.type && !s.kind);
ok(noType.length === 0, 'كل نداء إشعار ليه نوع (type أو kind)', noType.map((g) => g.f + ':' + g.line).join(' · '));
const typeSet = new Set(sites.map((s) => s.typeLit || s.type).filter(Boolean));
ok(typeSet.size >= 25, 'عدد أنواع الإشعارات المعرّفة', typeSet.size);
const noUrlNoType = sites.filter((s) => !s.url && !s.type && !s.kind);
ok(noUrlNoType.length === 0, 'مفيش نداء من غير url خالص', noUrlNoType.map((g) => g.f + ':' + g.line).join(' · '));

// ---------- openTarget بتحل هدف لكل نداء رابط نصي ثابت ----------
const DIR = path.join(os.homedir(), '.dz-test-notif-sweep-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
const N = require(path.join(ROOT, 'notify'));

const withLiteralUrl = sites.filter((s) => typeof s.urlLit === 'string');
let bad = [];
for (const s of withLiteralUrl) {
  const t = N.openTarget({ url: s.urlLit, type: s.typeLit || null });
  if (!t.url || t.url === '/') bad.push(s.f + ':' + s.line + ' → ' + JSON.stringify(t.url));
}
ok(bad.length === 0, 'كل نداء له رابط ثابت بيحل لهدف مش "/"', bad.slice(0, 5).join(' · '));
ok(withLiteralUrl.length >= 80, 'عدد النداءات اللي اتحققت', withLiteralUrl.length);

// ---------- الحالة اللي بلا أي إشارة بتروح لمركز الإشعارات ----------
const t2 = N.openTarget({ url: '/' });
ok(t2.url === '/#/notifications', 'إشعار بلا أي إشارة بيروح مركز الإشعارات (مش صفحة فاضية)', t2.url);

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
