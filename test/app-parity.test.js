// 2026-12-20 (أمر main): حاجز ضد السبب الجذري — /staff/ بيقدّم public/app.js، وأي دالة بتتضاف في
// app.js الجذري بس بتفضل ميتة للمستخدم.
// 2026-12-21: app.js الجذري اتحذف (كان 15141 سطر ميت: صفر require ليه، main=server.js).
// فالحاجز بقى: الملف الميت مايرجعش، وpublic/app.js هو الوحيد المخدوم وسليم.
const fs = require('node:fs'); const path = require('node:path');
const R = path.join(__dirname, '..');
const ROOT_APP = path.join(R, 'app.js');
const PUB_APP = path.join(R, 'public', 'app.js');
const hasRoot = fs.existsSync(ROOT_APP);
const b = fs.readFileSync(PUB_APP, 'utf8');
const fns = (s) => new Set((s.match(/^(?:async )?function ([A-Za-z_$][\w$]*)/gm) || []).map((l) => l.replace(/^(?:async )?function /, '')));
const navs = (s) => { const out = new Set(); for (const m of s.matchAll(/^NAV\.push\((.*)\);/gm)) for (const p of m[1].matchAll(/\['[a-z][a-z0-9_-]*', '[^']+'\]/g)) out.add(p[0]); return out; };
const fb = fns(b), nb = navs(b);
let fail = 0;
const ok = (c, m, x) => { if (!c) { fail++; console.log('✗ ' + m + (x ? ' — ' + x : '')); } else console.log('✓ ' + m); };
ok(!hasRoot, 'app.js الجذري الميت مش راجع', hasRoot ? 'موجود — احذفه' : '');
if (hasRoot) {
  const a = fs.readFileSync(ROOT_APP, 'utf8');
  const fa = fns(a), na = navs(a);
  const missing = [...fa].filter((n) => !fb.has(n)).sort();
  const navMissing = [...na].filter((n) => !nb.has(n)).sort();
  ok(missing.length === 0, 'كل دالة في app.js الجذري موجودة في public/app.js', missing.slice(0, 12).join(' · '));
  ok(navMissing.length === 0, 'كل مدخل NAV في app.js الجذري موجود في public/app.js', navMissing.slice(0, 12).join(' · '));
} else {
  console.log('— مقارنة الجذري اتخطت: الملف اتحذف بقرار main (كان ميت)');
}
ok(fb.size > 500, 'قراءة public/app.js سليمة (عدد الدوال)', String(fb.size));
ok(nb.size > 0, 'public/app.js فيه مداخل NAV', String(nb.size));
console.log(fail ? `\n${fail} فشل` : '\nكله نجح');
process.exit(fail ? 1 : 0);
