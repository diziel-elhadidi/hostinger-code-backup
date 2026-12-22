'use strict';
// ============================================================================
// حارس الحصة — القياس الحقيقي والنطاق الموسّع (أمر محمد 221884181 · 2026-12-22)
//   node test/quotaguard-scope.test.js
// (١) القياس بالكتلة الحقيقية، بلا تتبّع سيملينك، والهارد-لينك مرة واحدة.
// (٢) النطاق: كلونات wt-* مش مسجّلة (نضيفة ومدفوعة بس) + لوجات /tmp الأقدم من يوم.
// (٣) الممنوع: باك أب · داتابيز · داتا برود · ووركتري مسجّل · أي مجلد فيه عملية.
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const QG = require('../quotaguard');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x != null ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };
const sh = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const ago = (p, min) => { const t = new Date(Date.now() - min * 60000); try { fs.utimesSync(p, t, t); } catch (e) { } };
const duReal = (p) => Number(execFileSync('du', ['-s', '--block-size=1', p], { encoding: 'utf8' }).trim().split(/\s+/)[0]);

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'qgscope-'));
let origin = null, main = null;
const auditFile = path.join(base, 'audit.log');

// ---------------------------------------------------------------- (١) القياس
try {
  const big = path.join(base, 'big');
  fs.mkdirSync(big);
  fs.writeFileSync(path.join(big, 'blob.bin'), Buffer.alloc(4 * 1048576, 1));
  const dir = path.join(base, 'measured');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'one.bin'), Buffer.alloc(1048576, 2));
  fs.symlinkSync(path.join(big, 'blob.bin'), path.join(dir, 'link.bin'));

  const mine = QG.realBytes(dir);
  const du = duReal(dir);
  ok(Math.abs(mine - du) / du < 0.10, 'القياس يطابق du (كتلة حقيقية)', 'mine=' + mine + ' du=' + du);
  ok(mine < 2 * 1048576, 'السيملينك مااتعدّش (٤ ميجا مستبعدة)', 'mine=' + mine);

  // الهارد-لينك بيتعدّ مرة واحدة
  const hl = path.join(base, 'hard');
  fs.mkdirSync(hl);
  fs.writeFileSync(path.join(hl, 'a.bin'), Buffer.alloc(1048576, 3));
  fs.linkSync(path.join(hl, 'a.bin'), path.join(hl, 'b.bin'));
  const hlm = QG.realBytes(hl);
  ok(hlm < 1.5 * 1048576, 'الهارد-لينك بيتعدّ مرة واحدة', 'mine=' + hlm);

  // tick() يستخدم القياس الحقيقي لما usedGb مش متمرّر
  const t2 = QG.tick({ home: dir, quotaGb: 102, triggerPct: 85, root: path.join(base, 'nope') });
  ok(typeof t2.used === 'number' && t2.used >= 0, 'tick بيرجّع used رقم', String(t2.used));
} catch (e) { ok(false, 'قسم القياس اتنفّذ', String((e && e.message) || e)); }

// ------------------------------------------------- (٢) النطاق: الكلونات واللوجات
try {
  origin = path.join(base, 'origin.git');
  sh(base, 'init', '--bare', '-q', origin);
  const seed = path.join(base, 'seed');
  sh(base, 'clone', '-q', origin, seed);
  sh(seed, 'config', 'user.email', 'qg@test.local');
  sh(seed, 'config', 'user.name', 'qg');
  fs.writeFileSync(path.join(seed, 'a.txt'), 'a\n');
  sh(seed, 'add', '-A'); sh(seed, 'commit', '-q', '-m', 'seed'); sh(seed, 'push', '-q', 'origin', 'HEAD:master');
  main = path.join(base, 'main');
  sh(base, 'clone', '-q', origin, main);
  sh(main, 'config', 'user.email', 'qg@test.local'); sh(main, 'config', 'user.name', 'qg');

  const mk = (name) => { const p = path.join(base, name); sh(base, 'clone', '-q', origin, p); sh(p, 'config', 'user.email', 'qg@test.local'); sh(p, 'config', 'user.name', 'qg'); ago(p, 300); return p; };

  const wtClean = mk('wt-clean');                        // نضيف ومدفوع ⇒ يتمسح
  const wtDirty = mk('wt-dirty');                        // ملف مش متتبَّع ⇒ يتساب
  fs.writeFileSync(path.join(wtDirty, 'junk.txt'), 'x\n'); ago(wtDirty, 300);
  const wtUnpushed = mk('wt-unpushed');                   // كوميت مش مدفوع ⇒ يتساب
  fs.writeFileSync(path.join(wtUnpushed, 'b.txt'), 'b\n'); sh(wtUnpushed, 'add', '-A'); sh(wtUnpushed, 'commit', '-q', '-m', 'local'); ago(wtUnpushed, 300);
  const wtRegistered = path.join(base, 'wt-registered');
  sh(main, 'worktree', 'add', '-q', '-b', 'reg-branch', wtRegistered); ago(wtRegistered, 300);
  const wtBackup = mk('wt-backup-old');                  // اسم فيه backup ⇒ يتساب
  const wtFresh = path.join(base, 'wt-fresh');           // جديد (من غير تقادم) ⇒ يتساب
  sh(base, 'clone', '-q', origin, wtFresh);

  // دليل مسح مستقل للّوجات
  const tmpRoot = path.join(base, 'tmp');
  fs.mkdirSync(tmpRoot);
  fs.writeFileSync(path.join(tmpRoot, 'old.log'), 'x\n'); ago(path.join(tmpRoot, 'old.log'), 3000);
  fs.writeFileSync(path.join(tmpRoot, 'new.log'), 'x\n');
  fs.writeFileSync(path.join(tmpRoot, 'notes.txt'), 'x\n'); ago(path.join(tmpRoot, 'notes.txt'), 3000);

  const r = QG.sweep(base, Date.now(), 60, 360, {
    workRoot: base, tmpRoot: tmpRoot, mainRepo: main, wtAgeMin: 120, tmpLogAgeMin: 1440,
    logFile: auditFile, busy: new Set(),
  });

  ok(!fs.existsSync(wtClean), 'الكلون النضيف المدفوع غير المسجّل اتمسح');
  ok(fs.existsSync(wtDirty), 'الكلون اللي فيه شغل مش متتبَّع فضل');
  ok(fs.existsSync(wtUnpushed), 'الكلون اللي فيه كوميت مش مدفوع فضل');
  ok(fs.existsSync(wtRegistered), 'الووركتري المسجّل فضل');
  ok(fs.existsSync(wtBackup), 'الاسم اللي فيه backup فضل');
  ok(fs.existsSync(wtFresh), 'الكلون الجديد فضل');
  ok(!fs.existsSync(path.join(tmpRoot, 'old.log')), 'لوج /tmp القديم اتمسح');
  ok(fs.existsSync(path.join(tmpRoot, 'new.log')), 'لوج /tmp الجديد فضل');
  ok(fs.existsSync(path.join(tmpRoot, 'notes.txt')), 'ملف مش .log فضل');
  ok(r.removed === 2, 'عدد المسح ٢ بس (كلون + لوج)', String(r.removed));

  // اللوج: كل مسح فيه المسار والحجم
  const lines = fs.readFileSync(auditFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const rem = lines.filter((x) => x.action === 'removed');
  ok(rem.length === 2, 'اللوج فيه سطرين مسح', String(rem.length));
  ok(rem.every((x) => x.path && typeof x.mb === 'number'), 'كل سطر فيه path و mb');
  ok(lines.some((x) => x.action === 'skipped_dirty'), 'الرفض بيتسجل كمان (dirty)');
  ok(lines.some((x) => x.action === 'skipped_unpushed'), 'الرفض بيتسجل (unpushed)');

  // فشل مقفول: لو سجل الووركتريز مش مقروء، مفيش مسح لأي كلون (مجلد مستقل)
  const fcRoot = path.join(base, 'fcroot');
  fs.mkdirSync(fcRoot);
  const wtClean2 = path.join(fcRoot, 'wt-clean2');
  sh(fcRoot, 'clone', '-q', origin, wtClean2); ago(wtClean2, 300);
  const r2 = QG.sweep(fcRoot, Date.now(), 60, 360, {
    workRoot: fcRoot, tmpRoot: null, mainRepo: path.join(base, 'no-such-repo'), wtAgeMin: 120,
    logFile: auditFile, busy: new Set(),
  });
  ok(fs.existsSync(wtClean2), 'سجل الووركتريز لو مش مقروء: مفيش كلون بيتمسح');
  ok(r2.removed === 0, 'ومفيش أي مسح في الحالة دي', String(r2.removed));

  // مجلد فيه عملية مفتوحة مايتمسحش (مجلد مستقل)
  const busyRoot = path.join(base, 'busyroot');
  fs.mkdirSync(busyRoot);
  const wtBusy = path.join(busyRoot, 'wt-busy');
  sh(busyRoot, 'clone', '-q', origin, wtBusy); ago(wtBusy, 300);
  const r3 = QG.sweep(busyRoot, Date.now(), 60, 360, {
    workRoot: busyRoot, tmpRoot: null, mainRepo: main, wtAgeMin: 120,
    logFile: auditFile, busy: new Set([path.join(wtBusy, 'a.txt')]),
  });
  ok(fs.existsSync(wtBusy), 'الكلون اللي عليه عملية فضل');
  ok(r3.removed === 0, 'ومفيش مسح', String(r3.removed));
} catch (e) { ok(false, 'قسم النطاق اتنفّذ', String((e && e.message) || e)); }

// ------------------------------------------------ (٢ب) المعاينة بدون مسح (dry-run)
try {
  const dryRoot = path.join(base, 'dryroot');
  fs.mkdirSync(dryRoot);
  const wtDry = path.join(dryRoot, 'wt-dry');
  sh(dryRoot, 'clone', '-q', origin, wtDry); ago(wtDry, 300);
  const dryLog = path.join(base, 'dry-audit.log');
  const before = QG.realBytes(wtDry);
  const rd = QG.sweep(dryRoot, Date.now(), 60, 360, {
    workRoot: dryRoot, tmpRoot: null, mainRepo: main, wtAgeMin: 120,
    logFile: dryLog, busy: new Set(), dryRun: true,
  });
  ok(fs.existsSync(wtDry), 'المعاينة مامسحتش حاجة');
  ok(QG.realBytes(wtDry) === before, 'وحجم المجلد زي ما هو');
  ok(rd.would_remove === 1, 'المعاينة قالت هيتمسح ١', String(rd.would_remove));
  ok(rd.removed === 0, 'و removed = صفر في المعاينة', String(rd.removed));
  const dl = fs.readFileSync(dryLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  ok(dl.some((x) => x.action === 'would_remove' && x.path === wtDry && typeof x.mb === 'number'), 'اللوج فيه would_remove بالمسار والحجم');
} catch (e) { ok(false, 'قسم المعاينة اتنفّذ', String((e && e.message) || e)); }

// ------------------------------------------------------------ (٣) الحدود الثابتة
ok(QG.QUOTA_GB === 102, 'الكوتة ١٠٢ مااتغيّرتش', String(QG.QUOTA_GB));
ok(QG.shouldClean(86.7, 102, null) === true, 'الحد ٨٥٪ زي ما هو (86.7 من 102)');
ok(QG.shouldClean(86.6, 102, null) === false, 'تحت ٨٥٪ مايشتغلش');
ok(QG.isCleanable('private-backups-diziel', 99999, 1) === false, 'الباك أب ممنوع');
ok(QG.isCleanable('ops-data', 99999, 1) === false, 'الداتا ممنوعة');
ok(QG.isCleanable('proddata-relA', 99999, 1) === false, 'نسخة داتا برود ممنوعة');
ok(QG.isCleanable('nightly-backup.db', 99999, 1) === false, 'ملف .db ممنوع');

try { fs.rmSync(base, { recursive: true, force: true }); } catch (e) { }
console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
