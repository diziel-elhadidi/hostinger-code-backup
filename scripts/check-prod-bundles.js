#!/usr/bin/env node
'use strict';
// ============================================================================
// PROD-BUNDLE-HASH (2026-12-31): حارس «اللي على برود هو اللي في الفرع».
//
//   node scripts/check-prod-bundles.js
//   node scripts/check-prod-bundles.js --ref origin/release --base https://dashboard.diziel.app
//   node scripts/check-prod-bundles.js --json
//
// ليه: الفحص test/g3a-PARTNER-BUNDLE-STALE-1205.test.js بيقرا تاريخ كوميت الباندل
// في جيت، فبينجح وبرود لسه شايل باندل قديم (حصل ٣١ ديسمبر: الشيت قال «ستاف من ٥ ديسمبر»
// وجيت كان محدّث). الحارس ده بيقيس الحقيقة: بصمة الملف اللي السيرفر بيقدّمه
// مقابل بصمة نفس الملف في الفرع.
//
// قراءة بس: مبيكتبش ولا بيرفع ولا بينشر أي حاجة.
//
// الفشل (exit 1):
//   - الباندل مش 200
//   - بصمة برود ≠ بصمة الفرع
//   - آخر تعديل على السيرفر أقدم من --max-age-days (افتراضي ٧ أيام)
// خطأ شبكة (exit 2): مقدرناش نوصل لبرود — مش نفس فشل التطابق.
// ============================================================================
const { execSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const BASE = String(opt('base', 'https://dashboard.diziel.app')).replace(/\/+$/, '');
const REF = opt('ref', 'origin/release');
const MAX_AGE = Number(opt('max-age-days', '7'));
const JSON_OUT = args.includes('--json');
const TIMEOUT_MS = Number(opt('timeout-ms', '60000'));

// الباندلات المنشورة: كل مجلد تحت public/app فيه main.dart.js (تطبيق جديد يدخل الفحص لوحده)
function apps() {
  const dir = path.join(ROOT, 'public', 'app');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(dir, d.name, 'main.dart.js')))
    .map((d) => d.name).sort();
}

// بصمة blob زي ما جيت بيحسبها: sha1("blob <الطول>\0" + المحتوى) — نقدر نقارنها بـgit rev-parse من غير ما نسحب الملف من جيت
const gitBlobSha = (buf) => crypto.createHash('sha1').update(Buffer.concat([Buffer.from('blob ' + buf.length + '\0'), buf])).digest('hex');

function gitSha(ref, relPath) {
  try { return execSync('git rev-parse ' + JSON.stringify(ref + ':' + relPath), { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch (e) { return ''; }
}

async function checkApp(app) {
  const rel = 'public/app/' + app + '/main.dart.js';
  const want = gitSha(REF, rel);
  const url = BASE + '/app/' + app + '/main.dart.js';
  const row = { app, url, ref: REF, git_sha: want, prod_sha: '', size: 0, last_modified: '', age_days: null, status: '', note: '' };
  if (!want) { row.status = 'fail'; row.note = 'مفيش الملف في ' + REF; return row; }
  let res;
  try { res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) }); }
  catch (e) { row.status = 'neterr'; row.note = String((e && e.message) || e).slice(0, 160); return row; }
  if (!res.ok) { row.status = 'fail'; row.note = 'HTTP ' + res.status; return row; }
  const lm = res.headers.get('last-modified') || '';
  const buf = Buffer.from(await res.arrayBuffer());
  row.size = buf.length;
  row.last_modified = lm;
  row.prod_sha = gitBlobSha(buf);
  if (lm) { const t = Date.parse(lm); if (!Number.isNaN(t)) row.age_days = Math.floor((Date.now() - t) / 86400000); }
  if (row.prod_sha !== want) { row.status = 'fail'; row.note = 'بصمة برود مختلفة عن ' + REF; return row; }
  if (row.age_days != null && row.age_days > MAX_AGE) { row.status = 'stale'; row.note = 'مطابق بس آخر تعديل ' + row.age_days + ' يوم'; return row; }
  row.status = 'ok';
  return row;
}

(async () => {
  const list = apps();
  if (!list.length) { console.log('✗ مفيش باندلات تحت public/app'); process.exit(1); }
  const rows = [];
  for (const app of list) rows.push(await checkApp(app));   // واحد ورا التاني: باندل الشريك ١٦ م.ب
  const bad = rows.filter((r) => r.status === 'fail').length;
  const stale = rows.filter((r) => r.status === 'stale').length;
  const neterr = rows.filter((r) => r.status === 'neterr').length;

  if (JSON_OUT) { console.log(JSON.stringify({ base: BASE, ref: REF, max_age_days: MAX_AGE, ok: !bad && !stale && !neterr, rows }, null, 2)); }
  else {
    console.log('برود: ' + BASE + '   الفرع: ' + REF + '   حد القدم: ' + MAX_AGE + ' يوم');
    for (const r of rows) {
      const mark = r.status === 'ok' ? '✓' : r.status === 'stale' ? '⚠' : r.status === 'neterr' ? '!' : '✗';
      const lm = r.last_modified ? r.last_modified.replace(' GMT', ' UTC') + (r.age_days != null ? ' (من ' + r.age_days + ' يوم)' : '') : 'مفيش last-modified';
      const sizes = r.size ? ' · ' + (r.size / 1048576).toFixed(1) + ' م.ب' : '';
      console.log(mark + ' ' + r.app + ' — ' + (r.status === 'ok' ? 'مطابق للفرع' : r.note) + ' · ' + lm + sizes);
      if (r.status === 'fail' || r.status === 'neterr') console.log('   ' + r.url + '\n   برود: ' + (r.prod_sha || '—') + '\n   ' + REF + ': ' + (r.git_sha || '—'));
    }
    console.log('\nالنتيجة: ' + rows.filter((r) => r.status === 'ok').length + ' مطابق · ' + bad + ' مختلف · ' + stale + ' قديم · ' + neterr + ' خطأ شبكة');
    if (bad) console.log('يعني: اللي منشور مش نسخة الفرع — محتاج نشر (مش إصلاح كود).');
    else if (stale) console.log('يعني: المحتوى مطابق للفرع بس التعديل قديم على السيرفر — راجع إن مفيش نشر ناقص.');
  }
  process.exit(neterr && !bad && !stale ? 2 : bad || stale ? 1 : 0);
})();
