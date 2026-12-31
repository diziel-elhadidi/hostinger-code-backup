'use strict';
// perms-coverage.test.js — بوابة الـCI لبند «الصلاحيات مقفولة افتراضيًا»
//
// بيغطي ٤ حاجات:
//   ١) كل مسار في الكود لازم يكون في REGISTRY أو في routeperms.pending.json (ratchet).
//   ٢) مسار مش معلن ومش في الـpending ⇒ **مرفوض** (403).
//   ٣) مسار معلن ودوره مسموح ⇒ **مسموح** (200).
//   ٤) مسار معلن ودور مش مسموح ⇒ **مرفوض**.
//
// التشغيل: node test/perms-coverage.test.js
// إعادة توليد قايمة الـpending بعد مراجعة الفروق: --record  (بترجع تنقص بس، مبتزيدش)
const fs = require('node:fs');
const path = require('node:path');
const P = require('../routeperms');

const ROOT = path.join(__dirname, '..');
const PENDING = path.join(ROOT, 'routeperms.pending.json');
const SKIP = new Set(['test', 'public', 'ops-tools', 'docs', '.github', 'app-private', 'migrations', 'node_modules', '.git', 'tmp-money2', 'zf-run']);
const P0 = /p\[0\]\s*===\s*'([a-z0-9\-]+)'(?:\s*&&\s*p\[1\]\s*===\s*'([a-z0-9\-]+)')?/g;
const QUOTED = /['"](\/api\/[A-Za-z0-9_\-/.:]*)['"]/g;

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.js') && !e.name.endsWith('.test.js')) out.push(p);
  }
  return out;
}

function routesInCode() {
  const set = new Set();
  for (const file of walk(ROOT, [])) {
    let src = '';
    try { src = fs.readFileSync(file, 'utf8'); } catch { continue; }
    let m;
    P0.lastIndex = 0;
    while ((m = P0.exec(src))) set.add('/api/' + m[1] + (m[2] ? '/' + m[2] : ''));
    QUOTED.lastIndex = 0;
    while ((m = QUOTED.exec(src))) { const r = m[1].replace(/\/+$/, ''); if (r && r !== '/api') set.add(r); }
  }
  return set;
}

let failures = 0;
function ok(name, cond, extra) {
  if (cond) { console.log('  ✓ ' + name); return; }
  failures++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : ''));
}

function main() {
  const code = [...routesInCode()].sort();
  const record = process.argv.includes('--record');
  const pending = JSON.parse(fs.readFileSync(PENDING, 'utf8'));
  const pendingSet = new Set(pending.routes || []);

  if (record) {
    const keep = code.filter((r) => pendingSet.has(r) || Object.keys(P.REGISTRY).includes(r));
    fs.writeFileSync(PENDING, JSON.stringify({ ...pending, generated_at: new Date().toISOString(), routes: keep }, null, 2) + '\n');
    console.log('pending: ' + (pending.routes || []).length + ' ⇒ ' + keep.length);
    return 0;
  }

  console.log('مسارات في الكود: ' + code.length + ' · معلنة: ' + Object.keys(P.REGISTRY).length + ' · مستنتجة (enforce): ' + Object.keys(P.knownMap()).length + ' · pending (log): ' + pendingSet.size);

  console.log('\n١) ratchet — كل مسار في الكود معلن أو في الـpending:');
  const unmapped = code.filter((r) => !pendingSet.has(r) && !P.knownMap()[r] && !P.lookup(r) && !P.isPublic(r));
  ok('مفيش مسار جديد من غير إعلان', unmapped.length === 0, unmapped.slice(0, 5).join(', '));
  const covered = code.filter((r) => pendingSet.has(r) || P.knownMap()[r] || P.lookup(r) || P.isPublic(r));
  ok('كل مسار في الكود مغطى (معلن/مستنتج/pending/public): ' + covered.length + '/' + code.length, covered.length === code.length);

  console.log('\n٢) مسار غير معلن ⇒ مرفوض:');
  const d1 = P.decide('/api/zzz-undeclared-route', { role: 'admin' });
  ok('unmapped مرفوض للأدمن كمان', d1.allow === false && d1.reason === 'unmapped_denied', JSON.stringify(d1));

  console.log('\n٣) مسار معلن ودوره مسموح ⇒ مسموح:');
  P.REGISTRY['/api/__perm_test__'] = { roles: ['admin', 'operations'] };
  const d2 = P.decide('/api/__perm_test__', { role: 'operations' });
  ok('declared + role مسموح', d2.allow === true && d2.reason === 'declared', JSON.stringify(d2));

  console.log('\n٤) مسار معلن ودور مش مسموح ⇒ مرفوض:');
  const d3 = P.decide('/api/__perm_test__', { role: 'portal' });
  ok('declared + role غلط مرفوض', d3.allow === false && d3.reason === 'role_denied', JSON.stringify(d3));
  delete P.REGISTRY['/api/__perm_test__'];

  console.log('\n٤-ب) مسار مستنتج من الكود (known) ⇒ enforce بأدواره:');
  const km = P.knownMap(); const kk = Object.keys(km).find((r) => km[r].length);
  const goodRole = km[kk][0]; const badRole = ['portal', 'driver', 'sales', 'accountant'].find((x) => !km[kk].includes(x)) || 'seed';
  ok(kk + ' [' + km[kk].join(',') + '] دور مسموح', P.decide(kk, { role: goodRole }).allow === true);
  ok(kk + ' دور غير مسموح مرفوض', P.decide(kk, { role: badRole }).allow === false);

  console.log('\n٥) المسارات العامة مفتوحة:');
  for (const r of ['/api/login', '/api/health', '/api/version']) ok(r + ' مفتوح', P.decide(r, null).allow === true);

  console.log('\n٦) مسارات الـpending مسموحة مؤقتًا ومسجلة:');
  const sample = [...pendingSet].slice(0, 3);
  for (const r of sample) { const d = P.decide(r, { role: 'sales' }); ok(r + ' (' + d.reason + ')', d.allow === true && (d.reason === 'pending_log' || d.reason === 'public')); }

  console.log('\n' + (failures ? 'فشل ' + failures + ' شرط' : 'كله تمام: ' + code.length + ' مسار، الافتراضي منع.'));
  return failures ? 1 : 0;
}

process.exit(main());
