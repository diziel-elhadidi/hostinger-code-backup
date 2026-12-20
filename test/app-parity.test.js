// 2026-12-20 (أمر main): حاجز ضد السبب الجذري — /staff/ بيقدّم public/app.js، وأي دالة بتتضاف في
// app.js الجذري بس بتفضل ميتة للمستخدم. التيست ده بيفشل لو دالة عليا في app.js مش موجودة في public/app.js.
const fs = require('node:fs'); const path = require('node:path');
const R = path.join(__dirname, '..');
const a = fs.readFileSync(path.join(R, 'app.js'), 'utf8');
const b = fs.readFileSync(path.join(R, 'public', 'app.js'), 'utf8');
const fns = (s) => new Set((s.match(/^(?:async )?function ([A-Za-z_$][\w$]*)/gm) || []).map((l) => l.replace(/^(?:async )?function /, '')));
const fa = fns(a), fb = fns(b);
const missing = [...fa].filter((n) => !fb.has(n)).sort();
const navs = (s) => { const out = new Set(); for (const m of s.matchAll(/^NAV\.push\((.*)\);/gm)) for (const p of m[1].matchAll(/\['[a-z][a-z0-9_-]*', '[^']+'\]/g)) out.add(p[0]); return out; };
const na = navs(a), nb = navs(b);
const navMissing = [...na].filter((n) => !nb.has(n)).sort();
let fail = 0;
const ok = (c, m, x) => { if (!c) { fail++; console.log('✗ ' + m + (x ? ' — ' + x : '')); } else console.log('✓ ' + m); };
ok(missing.length === 0, 'كل دالة في app.js الجذري موجودة في public/app.js', missing.slice(0, 12).join(' · '));
ok(navMissing.length === 0, 'كل مدخل NAV في app.js موجود في public/app.js', navMissing.slice(0, 12).join(' · '));
ok(fa.size > 500, 'قراءة app.js سليمة (عدد الدوال)', String(fa.size));
console.log(fail ? `\n${fail} فشل` : '\nكله نجح');
process.exit(fail ? 1 : 0);
