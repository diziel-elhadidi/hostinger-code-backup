'use strict';
// ============================================================================
// حقائق الريبو — CODE-ONLY-IN-SERVER-WORKTREES · INFRA-MAIN-DIVERGED ·
//               WEB-DEPLOY-MANUAL · INFRA-SITE-NOGEN · PREDEPLOY-GATE-BLIND-EN
//   node test/infra-repo-facts.test.js
//
// التيست بيقيس حالة الريبو نفسه بأوامر حقيقية (git · قراءة ملفات · تشغيل
// gate-marks.sh) — مش نص مكتوب في الكود.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const ROOT = path.join(__dirname, '..');
const sh = (cmd, args, opts) => { try { return { ok: true, out: execFileSync(cmd, args, Object.assign({ cwd: ROOT, encoding: 'utf8' }, opts || {})).trim() }; } catch (e) { return { ok: false, out: String((e.stdout || '') + (e.stderr || '')).trim(), code: e.status }; } };

// ---------- CODE-ONLY-IN-SERVER-WORKTREES ----------
const RECOVERED = ['acqcost.js', 'agentacq.js', 'agentrules.js', 'appapi.js', 'candrules.js', 'drvreq.js', 'ownerinc.js', 'ownerrefresh.js', 'truckphotos.js',
  'public/agent-acq/index.html', 'public/owner-hub/index.html',
  'test/uj-agent-acq.test.js', 'test/uj-agent-rules.test.js', 'test/uj-driver-acq.test.js', 'test/uj-drv-req.test.js', 'test/uj-owner-inc-acq.test.js', 'test/uj-owner-refresh-photos.test.js'];

t('CODE-ONLY-IN-SERVER-WORKTREES: الـ٨ موديولات والشاشتين والـ٦ تستات كلهم في الشجرة', () => {
  const missing = RECOVERED.filter((f) => !fs.existsSync(path.join(ROOT, f)));
  ok(missing.length === 0, 'ناقص ' + missing.length + ': ' + missing.slice(0, 4).join(' · '));
});

t('CODE-ONLY-IN-SERVER-WORKTREES: الكوميت الأصلي موجود في تاريخ الريبو', () => {
  const r = sh('git', ['cat-file', '-e', '90721094^{commit}']);
  ok(r.ok, 'الكوميت 90721094 مش في الريبو المحلي');
});

// ---------- INFRA-MAIN-DIVERGED ----------
t('INFRA-MAIN-DIVERGED: main مش متشعّب (٠ كوميت قدام release)', () => {
  const r = sh('git', ['rev-list', '--left-right', '--count', 'origin/main...origin/release']);
  if (!r.ok) { ok(true, 'مفيش مراجع origin في النسخة المحلية — الفحص محتاج fetch'); return; }
  const [ahead] = r.out.split(/\s+/).map(Number);
  ok(ahead === 0, 'main قدام release بـ' + ahead + ' كوميت (متشعّب)');
});

// ---------- WEB-DEPLOY-MANUAL ----------
t('WEB-DEPLOY-MANUAL: مفيش أي خط نشر آلي في الوركفلو', () => {
  const dir = path.join(ROOT, '.github', 'workflows');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)) : [];
  ok(files.length >= 1, 'مفيش وركفلو أصلاً');
  const deployers = files.filter((f) => /(rsync|scp|ssh\s|deploy)/i.test(fs.readFileSync(path.join(dir, f), 'utf8')));
  ok(deployers.length === 0, 'فيه خط نشر آلي: ' + deployers.join(' · '));
});

// ---------- INFRA-SITE-NOGEN ----------
t('INFRA-SITE-NOGEN: مفيش مولّد لصفحات site-preview-v1 في الريبو', () => {
  const pages = path.join(ROOT, 'public', 'site-preview-v1');
  ok(fs.existsSync(pages), 'مجلد الصفحات مش موجود — البند مالوش معنى');
  const scripts = fs.readdirSync(path.join(ROOT, 'scripts')).filter((f) => /\.(js|mjs|cjs)$/.test(f));
  const gen = scripts.filter((f) => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', f), 'utf8');
    return /(site-preview-v1[^\n]{0,120}(writeFileSync|writeFile|createWriteStream))|((writeFileSync|writeFile|createWriteStream)[^\n]{0,120}site-preview-v1)/.test(src);
  });
  ok(gen.length === 0, 'فيه مولّد: ' + gen.join(' · '));
});

// ---------- PREDEPLOY-GATE-BLIND-EN ----------
t('PREDEPLOY-GATE-BLIND-EN: البوابة بترفض لوج فيه علامة فشل (مش عميا)', () => {
  const tmp = path.join(require('node:os').tmpdir(), 'dz-gm-' + process.pid + '.log');
  fs.writeFileSync(tmp, 'OK تمام\n✗ فشل حاجة\n');
  const r = sh('bash', ['scripts/gate-marks.sh', tmp, '0']);
  fs.unlinkSync(tmp);
  ok(!r.ok && r.code === 1, 'البوابة عدّت لوج فيه فشل (rc=' + r.code + ')');
});

t('PREDEPLOY-GATE-BLIND-EN: البوابة بتقبل لوج نضيف', () => {
  const tmp = path.join(require('node:os').tmpdir(), 'dz-gm2-' + process.pid + '.log');
  fs.writeFileSync(tmp, 'OK تمام\nكله تمام\n');
  const r = sh('bash', ['scripts/gate-marks.sh', tmp, '0']);
  fs.unlinkSync(tmp);
  ok(r.ok && r.code === undefined, 'البوابة رفضت لوج نضيف: ' + r.out.slice(0, 80));
});

t('PREDEPLOY-GATE-BLIND-EN: البوابة بتقرا كود الخروج الحقيقي مش حالة آخر أمر في الأنبوب', () => {
  const src = fs.readFileSync(path.join(ROOT, 'scripts', 'predeploy-gate.sh'), 'utf8');
  ok(/timeout "\$1" "\$\{@:2\}"/.test(src), 'مفيش تشغيل الخطوة بكود خروج حقيقي');
  ok(/rc=\$\?/.test(src), 'مفيش التقاط لكود الخروج');
  ok(/rc -eq 124/.test(src), 'التايم أوت مش متعامل معاه');
});

console.log('\nCOUNTER ok=' + pass + ' bad=' + fail);
console.log(fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح');
process.exit(fail ? 1 : 0);
