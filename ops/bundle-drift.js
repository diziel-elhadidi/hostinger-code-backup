'use strict';
// ops/bundle-drift.js — تقرير قدم باندل التطبيقات، مش بوابة بناء.
//
//   node ops/bundle-drift.js            # يطبع الجدول، ويرجع 1 بس لو الانحراف اتغيّر عن خط الأساس
//   node ops/bundle-drift.js --update-baseline
//
// ليه مش بوابة: الباندل بيتغير بالبناء على Codemagic (حساب محمد)، فبوابة حمرا دايمًا هتتعلم عليها.
// اللي بيهمنا إن الانحراف مايزيدش من غير ما حد ياخد باله.
//
// المسارات: بيقرا الباندل من الريبو الحالي، والمصدر من APP_SRC (افتراضي: ../diziel-apps).
// لو المصدر مش موجود بيطبع اللي يعرفه ويقول إن المقارنة اتخطت — ومابيفشلش.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const SRC = process.env.APP_SRC || path.resolve(ROOT, '..', 'diziel-apps');
const BASE = path.join(__dirname, 'bundle-drift-baseline.json');

const APPS = [
  { bundle: 'client', src: 'client_app', label: 'العميل' },
  { bundle: 'partner', src: 'provider_app', label: 'الشريك' },
  { bundle: 'staff', src: 'staff_app', label: 'الموظف' },
];

const git = (cwd, args) => {
  try { return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch (e) { return ''; }
};
const readJson = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return null; } };
const readVersion = (p) => {
  try {
    const m = /^version:\s*(\S+)/m.exec(fs.readFileSync(p, 'utf8'));
    return m ? m[1] : '';
  } catch (e) { return ''; }
};

function bundleInfo(app) {
  const dir = path.join(ROOT, 'public', 'app', app.bundle);
  const v = readJson(path.join(dir, 'version.json')) || {};
  const main = path.join(dir, 'main.dart.js');
  let bytes = 0, sha = '';
  try { bytes = fs.statSync(main).size; } catch (e) { }
  try { sha = require('node:crypto').createHash('sha256').update(fs.readFileSync(main)).digest('hex').slice(0, 12); } catch (e) { }
  const lastCommit = git(ROOT, ['log', '-1', '--format=%h %cs', '--', 'public/app/' + app.bundle + '/main.dart.js']);
  return {
    published: (v.version || '?') + (v.build_number ? '+' + v.build_number : ''),
    bytes, sha, lastCommit: lastCommit || '—',
    lastDate: (lastCommit.split(' ')[1] || ''),
  };
}

function sourceInfo(app) {
  const dir = path.join(SRC, 'apps', app.src);
  if (!fs.existsSync(dir)) return null;
  const version = readVersion(path.join(dir, 'pubspec.yaml'));
  const since = bundleInfo(app).lastDate || '1970-01-01';
  const nApp = git(SRC, ['rev-list', '--count', '--since=' + since, 'HEAD', '--', 'apps/' + app.src]);
  const nCore = git(SRC, ['rev-list', '--count', '--since=' + since, 'HEAD', '--', 'packages/diziel_core']);
  const last = git(SRC, ['log', '-1', '--format=%h %cs', '--', 'apps/' + app.src]);
  return { version, commitsApp: Number(nApp || 0), commitsCore: Number(nCore || 0), last: last || '—', since };
}

function report() {
  const rows = [];
  for (const app of APPS) {
    const b = bundleInfo(app);
    const s = sourceInfo(app);
    rows.push({
      app: app.label, key: app.bundle,
      published: b.published, source: s ? s.version : '(مفيش مصدر)',
      bytes: b.bytes, sha: b.sha, lastBundleCommit: b.lastCommit,
      commitsApp: s ? s.commitsApp : null, commitsCore: s ? s.commitsCore : null,
      lastSourceCommit: s ? s.last : '—',
      sameVersion: s ? (s.version === b.published) : null,
    });
  }
  return { at: new Date().toISOString().slice(0, 10), sourceDir: fs.existsSync(SRC) ? SRC : null, rows };
}

const fmt = (n) => (n == null ? '—' : String(n));
const r = report();
console.log('تقرير قدم باندل التطبيقات — ' + r.at);
console.log(r.sourceDir ? 'المصدر: ' + r.sourceDir : 'المصدر مش موجود (APP_SRC) — المقارنة اتخطت');
console.log('');
const head = ['التطبيق', 'المنشور', 'المصدر', 'نفس الرقم؟', 'كوميتات التطبيق', 'كوميتات المكتبة', 'آخر كوميت في الباندل', 'آخر كوميت في المصدر'];
const table = r.rows.map((x) => [x.app, x.published, x.source, x.sameVersion == null ? '—' : (x.sameVersion ? 'أيوه' : 'لأ'), fmt(x.commitsApp), fmt(x.commitsCore), x.lastBundleCommit, x.lastSourceCommit]);
const widths = head.map((h, i) => Math.max(h.length, ...table.map((row) => String(row[i]).length)));
const line = (cells) => cells.map((c, i) => String(c).padEnd(widths[i])).join('  ');
console.log(line(head));
console.log(widths.map((w) => '─'.repeat(w)).join('  '));
for (const row of table) console.log(line(row));

// البصمة: نفس الأرقام = نفس الانحراف. أي زيادة أو نقص = اتغيّر.
const fingerprint = JSON.stringify(r.rows.map((x) => [x.key, x.published, x.source, x.commitsApp, x.commitsCore, x.lastBundleCommit]));
const prev = readJson(BASE);

if (process.argv.includes('--update-baseline')) {
  fs.writeFileSync(BASE, JSON.stringify({ at: r.at, fingerprint: JSON.parse(fingerprint) }, null, 1) + '\n');
  console.log('\nخط الأساس اتحدّث: ' + path.relative(ROOT, BASE));
  process.exit(0);
}

if (!prev) {
  console.log('\nمفيش خط أساس — شغّل --update-baseline مرة. (مش فشل)');
  process.exit(0);
}

const prevFp = JSON.stringify(prev.fingerprint);
if (prevFp === fingerprint) {
  console.log('\nالانحراف زي خط الأساس (' + prev.at + ') — مفيش جديد.');
  process.exit(0);
}

console.log('\n⚠ الانحراف اتغيّر عن خط الأساس (' + prev.at + '):');
const prevRows = new Map((prev.fingerprint || []).map((x) => [x[0], x]));
for (const row of JSON.parse(fingerprint)) {
  const p = prevRows.get(row[0]);
  if (!p) { console.log('  + تطبيق جديد: ' + row[0]); continue; }
  if (JSON.stringify(p) !== JSON.stringify(row)) {
    console.log('  ~ ' + row[0] + ': ' + p[1] + '→' + row[1] + ' · المصدر ' + p[2] + '→' + row[2] + ' · كوميتات ' + p[3] + '/' + p[4] + '→' + row[3] + '/' + row[4]);
  }
}
process.exit(1);
