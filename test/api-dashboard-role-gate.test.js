'use strict';
// DEF-185 — الحماية على الـAPI مش على الصفحة.
//   التشغيل: node test/api-dashboard-role-gate.test.js
const fs = require('node:fs');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
let pass = 0; const fails = [];
const ok = (c, l, extra) => { if (c) { pass++; console.log('✓ ' + l); } else { fails.push(l); console.log('✗ ' + l + (extra !== undefined ? ' :: ' + extra : '')); } };

// ١) دالة الحارس موجودة
ok(/function requireRole\(u, \.\.\.roles\)/.test(src), 'requireRole موجودة');
ok(/function requireStaff\(u\)/.test(src), 'requireStaff موجودة');

// ٢) الراوت بيمر على الحارس قبل ما يبني الرد
const line = (src.split('\n').find(l => l.indexOf("p[0] === 'dashboard'") >= 0 && l.indexOf('dashboardFor') >= 0) || '');
ok(/requireStaff\(u\)/.test(line), 'راوت /api/dashboard بينادي requireStaff قبل dashboardFor', line.slice(0, 120));

// ٢ب) /api/home بيرجّع نفس حمولة الداشبورد — لازم نفس الحارس
const srcLines = src.split('\n');
const homeIdx = srcLines.findIndex(l => l.indexOf("p[0] === 'home'") >= 0);
const homeBlock = homeIdx >= 0 ? srcLines.slice(homeIdx, homeIdx + 4).join('\n') : '';
ok(homeIdx >= 0 && /requireStaff\(u\)/.test(srcLines[homeIdx]), 'راوت /api/home بينادي requireStaff', (srcLines[homeIdx] || '').slice(0, 120));
ok(homeBlock.indexOf('dashboardFor') >= 0, '/api/home فعلاً بيرجّع حمولة dashboardFor');

// ٣) نفس شرط الصفحة — EXT_ROLES_CK
ok(/EXT_ROLES_CK\.includes\(String\(u\.role\)\)/.test(src), 'requireStaff بيستخدم EXT_ROLES_CK زي صفحة /dashboard');

// ٤) سلوك الحارس نفسه (وحدة، بلا شبكة)
const sandbox = { HttpErr: class extends Error { constructor(s, m, x) { super(m); this.status = s; this.data = x; } } };
function loadGuard() {
  const m = src.match(/function requireRole\(u, \.\.\.roles\) \{[\s\S]*?\n\}/);
  const m2 = src.match(/function requireStaff\(u\) \{[\s\S]*?\n\}/);
  if (!m || !m2) return null;
  const f = new Function('HttpErr', 'EXT_ROLES_CK', m[0] + '\n' + m2[0] + '\nreturn { requireRole, requireStaff };');
  return f(sandbox.HttpErr, ['portal', 'driver', 'agent', 'owner']);
}
const G = loadGuard();
ok(!!G, 'الحارس قابل للتحميل');
if (G) {
  const t = (fn, arg, wantStatus) => { try { fn(arg); return wantStatus === 0; } catch (e) { return e.status === wantStatus; } };
  ok(t(G.requireStaff, null, 401), 'بدون جلسة ⇒ 401');
  ok(t(G.requireStaff, { role: 'portal' }, 403), 'جلسة عميل portal ⇒ 403');
  ok(t(G.requireStaff, { role: 'driver' }, 403), 'جلسة سواق ⇒ 403');
  ok(t(G.requireStaff, { role: 'sales' }, 0), 'جلسة sales ⇒ بتعدّي');
  ok(t(G.requireStaff, { role: 'admin' }, 0), 'جلسة admin ⇒ بتعدّي');
  ok(t(G.requireRole, null, 401), 'requireRole بدون مستخدم ⇒ 401');
}

if (fails.length) { console.log('\n✗ فشل ' + fails.length + ' من ' + (pass + fails.length)); process.exit(1); }
console.log('\n✓ نجح ' + pass + ' فحص');
