'use strict';
// test/gis-login-prod.test.cjs — جوجل-لوجن على برود (قرار محمد ٢٥ ديسمبر ٢٠٢٦).
//  ١) على dashboard.diziel.app: الرجوع من جوجل (#id_token=…) لازم يبعت POST /api/login/google
//     (الدخول مدفون قبل الإصلاح) — ٢) والزرار العائم «تيست» ممنوع يظهر (أمر ٢١ ديسمبر)
//     — ٣) وممنوع يتكتب عميل التيست على برود — ٤) وعلى التيست الزرار موجود ببيانات عميل السيرفر.
// بيشغّل jsdom عن طريق هارنس برّه الريبو (jsdom مش تبعية في package.json).
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const t = (() => { let ok = 0, bad = 0; return {
  ok(c, m, d) { if (c) { ok++; console.log('  ✓ ' + m); } else { bad++; console.log('  ✗ ' + m + (d ? ' — ' + d : '')); } },
  done() { console.log('\nالنتيجة: ' + ok + ' ✓ / ' + bad + ' ✗'); console.log('CHECKS=' + (ok + bad)); console.log('COUNTER ok=' + ok + ' bad=' + bad); process.exit(bad || (ok + bad) === 0 ? 1 : 0); },
}; })();

// السيرفر بيقدّم /app/* من app-private/app (server.js:5037)، و public/app نسخة بناء مش متتبَّعة في git.
// فالمقاس هو app-private، وبنشترط إن النسختين متطابقتين (انحراف بينهم = اللي بيتحط في الإنتاج مش اللي اتقاس).
const FILE = path.join(__dirname, '..', 'app-private', 'app', 'client', 'gis-login.js');
const PUBLIC_COPY = path.join(__dirname, '..', 'public', 'app', 'client', 'gis-login.js');
const HARNESS = process.env.GIS_HARNESS || path.join(__dirname, 'harness', 'gis-harness.cjs');
const NODE_PATH = process.env.GIS_NODE_PATH || '/workspace/harness/node_modules';

function run(which) {
  const r = spawnSync(process.execPath, [HARNESS, FILE, which], { encoding: 'utf8', timeout: 60000, env: Object.assign({}, process.env, { NODE_PATH }) });
  const out = String(r.stdout || '') + String(r.stderr || '');
  const g = (k) => { const m = out.match(new RegExp('^' + k + '=(.*)$', 'm')); return m ? m[1].trim() : ''; };
  return { rc: r.status, out, get: g };
}

// تيست من غير هارنس = إشارة خضراء كدابة. لازم يفشل.
if (!fs.existsSync(HARNESS)) { console.error('HARNESS MISSING: ' + HARNESS); console.log('CHECKS=0'); process.exit(1); }

if (fs.existsSync(PUBLIC_COPY)) {
  t.ok(fs.readFileSync(FILE, 'utf8') === fs.readFileSync(PUBLIC_COPY, 'utf8'), 'نسخة app-private (اللي بتتقدم) ونسخة public/app متطابقتين', 'انحراف بين النسختين');
} else { console.log('  (مفيش نسخة public/app في البيئة دي — قفزة المقارنة)'); }

const p = run('prod');
t.ok(p.rc === 0 && p.get('POST_CALLED') === 'true', 'برود: الرجوع من جوجل بيبعت POST /api/login/google', 'POST_CALLED=' + p.get('POST_CALLED') + ' rc=' + p.rc);
t.ok(p.get('POST_CREDENTIAL') === 'FAKE_TOKEN_123', 'برود: نفس الـid_token اللي في العنوان بيتبعت للسيرفر', p.get('POST_CREDENTIAL'));
t.ok(p.get('BUTTON_PRESENT') === '0', 'برود: الزرار العائم مش موجود (أمر ٢١ ديسمبر)', 'BUTTON_PRESENT=' + p.get('BUTTON_PRESENT'));
t.ok(p.get('TEST_CLIENT_IN_DOM') === 'false', 'برود: عميل التيست مش مكتوب في الصفحة', 'TEST_CLIENT_IN_DOM=' + p.get('TEST_CLIENT_IN_DOM'));

const s = run('test');
t.ok(s.get('BUTTON_PRESENT') === '1', 'التيست: الزرار العائم موجود', 'BUTTON_PRESENT=' + s.get('BUTTON_PRESENT'));
t.ok(/^46778932944-/.test(s.get('BUTTON_CLIENT')), 'التيست: الزرار بياخد عميل السيرفر من /api/public مش المكتوب في الكود', 'BUTTON_CLIENT=' + s.get('BUTTON_CLIENT'));

if (process.env.GIS_SHOW_LOG) console.log('--- prod log ---\n' + p.out + '\n--- test log ---\n' + s.out);
t.done();
