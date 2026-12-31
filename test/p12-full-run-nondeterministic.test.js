'use strict';
// p12-full-run-nondeterministic.test.js — بند الشيت FULL-RUN-NON-DETERMINISTIC (P12)
// البند: الران الكامل مش حتمي — ٣ تيستات بيعدّوا لوحدهم وبيقعوا في الران الكامل
// (uj-form-01-typebox-keep · uj-load-23 · evt2-disp072-proof).
// القياس الممكن من غير تشغيل الـ٢٥٥٤ ملف: كل واحد منهم لوحده مرتين. لو فشل لوحده كمان ⇒ فشل حتمي
// (مش تفاعل ران). لو نجح مرتين ⇒ التيست مستقر لوحده، والتفاعل بيحصل في الران الكامل بس — والفرق ده
// هو المطلوب إثباته قبل أي إصلاح.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

const FILES = ['uj-form-01-typebox-keep.test.js', 'uj-load-23-verify.test.cjs', 'evt2-disp072-proof.test.cjs'];
const ROOT = path.join(__dirname, '..');
const results = {};
for (const f of FILES) {
  const runs = [];
  for (let i = 0; i < 2; i++) {
    const r = spawnSync(process.execPath, [path.join('test', f)], { cwd: ROOT, encoding: 'utf8', timeout: 120000, env: Object.assign({}, process.env, { NODE_ENV: 'test' }) });
    const out = (r.stdout || '') + (r.stderr || '');
    runs.push({ rc: r.status, ok: /ALL PASS|\b0 فاشل|\b0 failed|كله نجح/.test(out) && !/✗/.test(out) });
  }
  results[f] = runs;
  console.log('   ' + f + ' → ' + runs.map((x) => 'rc=' + x.rc + (x.ok ? '/نجح' : '/فشل')).join(' · '));
}

const stable = Object.entries(results).filter(([, r]) => r.every((x) => x.ok));
ok(stable.length === FILES.length, '١) التلاتة بيعدّوا لوحدهم في تشغيلين متتاليين (فشلهم في الران الكامل تفاعل مش فشل ذاتي) — نجح ' + stable.length + '/' + FILES.length, Object.fromEntries(Object.entries(results).map(([k, v]) => [k, v.map((x) => x.ok)])));
const det = Object.entries(results).filter(([, r]) => r[0].ok !== r[1].ok);
ok(det.length === 0, '٢) مفيش تيست بيقلب بين نجاح وفشل في تشغيلين لوحده — ' + det.length + ' حالة', det.map(([k]) => k));

console.log('\np12-full-run-nondeterministic: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
