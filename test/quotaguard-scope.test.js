'use strict';
// ============================================================================
// حارس الحصة — القياس الحقيقي والنطاق الموسّع (أوامر محمد 221884181 · 221862580)
//   node test/quotaguard-scope.test.js
// (١) القياس بالكتلة الحقيقية، بلا تتبّع سيملينك، والهارد-لينك مرة واحدة،
//     وhealth.js بياخد نفس الرقم من نفس الدالة (مصدر واحد).
// (٢) النطاق: restore-drill-* و gate-* يتمسحوا · لوجات /tmp ≥ ١٠ ميجا وأقدم من يوم
//     · كلونات wt-* غير المسجّلة **بتتبلّغ بس** (RECLAIMABLE) وما بتتمسحش.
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
const auditFile = path.join(base, 'audit.log');
let origin = null, main = null;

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

  const hl = path.join(base, 'hard');
  fs.mkdirSync(hl);
  fs.writeFileSync(path.join(hl, 'a.bin'), Buffer.alloc(1048576, 3));
  fs.linkSync(path.join(hl, 'a.bin'), path.join(hl, 'b.bin'));
  const hlm = QG.realBytes(hl);
  ok(hlm < 1.5 * 1048576, 'الهارد-لينك بيتعدّ مرة واحدة', 'mine=' + hlm);

  const t2 = QG.tick({ home: dir, quotaGb: 102, triggerPct: 85, root: path.join(base, 'nope') });
  ok(typeof t2.used === 'number' && t2.used >= 0, 'tick بيرجّع used رقم', String(t2.used));

  // مصدر واحد: نفس الطريقة اللي health.js بيشغّلها في عملية منفصلة
  const script = 'const Q=require(process.argv[1]);process.stdout.write(String(Q.realBytes(process.argv[2])))';
  const childOut = execFileSync(process.execPath, ['-e', script, path.join(__dirname, '..', 'quotaguard'), dir], { encoding: 'utf8' });
  ok(Number(childOut) === mine, 'health بياخد نفس الرقم من نفس الدالة', childOut + ' vs ' + mine);
} catch (e) { ok(false, 'قسم القياس اتنفّذ', String((e && e.message) || e)); }

// ----------------------------- (٢) النطاق: الكلونات بتتبلّغ بس · اللوجات بحد أدنى
try {
  origin = path.join(base, 'origin.git');
  sh(base, 'init', '--bare', '-q', origin);
  const seed = path.join(base, 'seed');
  sh(base, 'clone', '-q', origin, seed);
  sh(seed, 'config', 'user.email', 'qg@test.local'); sh(seed, 'config', 'user.name', 'qg');
  fs.writeFileSync(path.join(seed, 'a.txt'), 'a\n');
  sh(seed, 'add', '-A'); sh(seed, 'commit', '-q', '-m', 'seed'); sh(seed, 'push', '-q', 'origin', 'HEAD:master');
  main = path.join(base, 'main');
  sh(base, 'clone', '-q', origin, main);
  sh(main, 'config', 'user.email', 'qg@test.local'); sh(main, 'config', 'user.name', 'qg');

  const mk = (name, ageMin) => { const p = path.join(base, name); sh(base, 'clone', '-q', origin, p); sh(p, 'config', 'user.email', 'qg@test.local'); sh(p, 'config', 'user.name', 'qg'); if (ageMin) ago(p, ageMin); return p; };

  const wtClean = mk('wt-clean', 300);                    // نضيف ومدفوع ⇒ يتبلّغ عنه ومايتمسحش
  const wtDirty = mk('wt-dirty', 300);
  fs.writeFileSync(path.join(wtDirty, 'junk.txt'), 'x\n'); ago(wtDirty, 300);
  const wtUnpushed = mk('wt-unpushed', 300);
  fs.writeFileSync(path.join(wtUnpushed, 'b.txt'), 'b\n'); sh(wtUnpushed, 'add', '-A'); sh(wtUnpushed, 'commit', '-q', '-m', 'local'); ago(wtUnpushed, 300);
  const wtRegistered = path.join(base, 'wt-registered');
  sh(main, 'worktree', 'add', '-q', '-b', 'reg-branch', wtRegistered); ago(wtRegistered, 300);
  const wtBackup = mk('wt-backup-old', 300);
  const wtFresh = mk('wt-fresh', 0);

  // دليل المسح: دريل قديم (يتمسح) + لوجات
  const drill = path.join(base, 'restore-drill-old');
  fs.mkdirSync(drill); ago(drill, 300);

  const tmpRoot = path.join(base, 'tmp');
  fs.mkdirSync(tmpRoot);
  fs.writeFileSync(path.join(tmpRoot, 'big-old.log'), Buffer.alloc(11 * 1048576, 1)); ago(path.join(tmpRoot, 'big-old.log'), 3000);
  fs.writeFileSync(path.join(tmpRoot, 'small-old.log'), Buffer.alloc(2 * 1048576, 1)); ago(path.join(tmpRoot, 'small-old.log'), 3000);
  fs.writeFileSync(path.join(tmpRoot, 'new.log'), 'x\n');
  fs.writeFileSync(path.join(tmpRoot, 'notes.txt'), 'x\n'); ago(path.join(tmpRoot, 'notes.txt'), 3000);

  const stateFile = path.join(base, 'quota-state.json');
  fs.writeFileSync(stateFile, JSON.stringify({ used: 88.8, at: Date.now() }));

  const r = QG.sweep(base, Date.now(), 60, 360, {
    workRoot: base, tmpRoot: tmpRoot, mainRepo: main, wtAgeMin: 120, tmpLogAgeMin: 1440, tmpLogMinMb: 10,
    logFile: auditFile, busy: new Set(), quotaStateFile: stateFile,
  });

  // الكلونات: تبلّغ بس
  ok(fs.existsSync(wtClean), 'الكلون النضيف المدفوع مااتمسحش (بيتبلّغ بس)');
  ok(fs.existsSync(wtDirty) && fs.existsSync(wtUnpushed) && fs.existsSync(wtRegistered) && fs.existsSync(wtBackup) && fs.existsSync(wtFresh), 'الباقي كله فضل');
  ok(r.reclaimable_count === 1, 'مرشح واحد للاسترداد (الكلون النضيف)', String(r.reclaimable_count));
  ok(r.reclaimable[0].name === 'wt-clean' && typeof r.reclaimable[0].mb === 'number', 'المرشح بالاسم والحجم', JSON.stringify(r.reclaimable[0] && { n: r.reclaimable[0].name, mb: r.reclaimable[0].mb }));
  ok(!fs.existsSync(drill), 'الدريل القديم اتمسح (ده اللي بيفرج مساحة فعلًا)');
  ok(!fs.existsSync(path.join(tmpRoot, 'big-old.log')), 'لوج ١١ ميجا أقدم من يوم اتمسح');
  ok(fs.existsSync(path.join(tmpRoot, 'small-old.log')), 'لوج ٢ ميجا أقدم من يوم فضل (تحت الحد)');
  ok(fs.existsSync(path.join(tmpRoot, 'new.log')) && fs.existsSync(path.join(tmpRoot, 'notes.txt')), 'الجديد واللي مش .log فضلوا');
  ok(r.removed === 2, 'الممسوح فعليًا: دريل + لوج كبير = ٢', String(r.removed));

  // اللوج: تبلّغ عن المرشح + سطر RECLAIMABLE + المرفوضات
  const raw = fs.readFileSync(auditFile, 'utf8');
  const lines = raw.split('\n').filter((l) => l.trim().startsWith('{')).map((l) => JSON.parse(l));
  ok(lines.some((x) => x.action === 'reclaimable_clone' && x.name === 'wt-clean' && typeof x.mb === 'number'), 'اللوج فيه reclaimable_clone بالمسار والحجم');
  ok(/RECLAIMABLE 1 clones \d+ MB/.test(raw), 'اللوج فيه سطر RECLAIMABLE بالعدد والحجم');
  ok(raw.includes('wt-clean='), 'والسطر فيه اسم الكلون');
  ok(lines.filter((x) => x.action === 'removed').length === 2, 'اللوج فيه سطرين مسح بس', String(lines.filter((x) => x.action === 'removed').length));

  // quota-state.json: المفتاح اتضاف من غير ما يمسح used/at
  const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  ok(st.reclaimable && st.reclaimable.clones === 1 && Array.isArray(st.reclaimable.items), 'quota-state.json فيه reclaimable', JSON.stringify(st.reclaimable && st.reclaimable.clones));
  ok(typeof st.used === 'number' && st.used > 0, 'used مااتمسحش من الملف', String(st.used));

  // فشل مقفول
  const fcRoot = path.join(base, 'fcroot'); fs.mkdirSync(fcRoot);
  const wtClean2 = path.join(fcRoot, 'wt-clean2');
  sh(fcRoot, 'clone', '-q', origin, wtClean2); ago(wtClean2, 300);
  const r2 = QG.sweep(fcRoot, Date.now(), 60, 360, {
    workRoot: fcRoot, tmpRoot: null, mainRepo: path.join(base, 'no-such-repo'), wtAgeMin: 120,
    logFile: auditFile, busy: new Set(), quotaStateFile: stateFile,
  });
  ok(fs.existsSync(wtClean2) && r2.reclaimable_count === 0, 'سجل الووركتريز مش مقروء = صفر تبلّغ وصفر مسح', String(r2.reclaimable_count));

  // مجلد عليه عملية
  const busyRoot = path.join(base, 'busyroot'); fs.mkdirSync(busyRoot);
  const wtBusy = path.join(busyRoot, 'wt-busy');
  sh(busyRoot, 'clone', '-q', origin, wtBusy); ago(wtBusy, 300);
  const r3 = QG.sweep(busyRoot, Date.now(), 60, 360, {
    workRoot: busyRoot, tmpRoot: null, mainRepo: main, wtAgeMin: 120,
    logFile: auditFile, busy: new Set([path.join(wtBusy, 'a.txt')]), quotaStateFile: stateFile,
  });
  ok(fs.existsSync(wtBusy) && r3.reclaimable_count === 0, 'الكلون اللي عليه عملية مااتبلّغش عنه كمان');
} catch (e) { ok(false, 'قسم النطاق اتنفّذ', String((e && e.message) || e)); }

// ------------------------------------------------ (٢ب) المعاينة بدون مسح (dry-run)
try {
  const dryRoot = path.join(base, 'dryroot'); fs.mkdirSync(dryRoot);
  const d1 = path.join(dryRoot, 'restore-drill-x'); fs.mkdirSync(d1); ago(d1, 300);
  const dryLog = path.join(base, 'dry-audit.log');
  const rd = QG.sweep(dryRoot, Date.now(), 60, 360, { workRoot: null, tmpRoot: null, mainRepo: main, logFile: dryLog, busy: new Set(), dryRun: true });
  ok(fs.existsSync(d1), 'المعاينة مامسحتش حاجة');
  ok(rd.would_remove === 1 && rd.removed === 0, 'المعاينة قالت هيتمسح ١ و removed=صفر', JSON.stringify({ w: rd.would_remove, r: rd.removed }));
  ok(fs.readFileSync(dryLog, 'utf8').includes('would_remove'), 'اللوج فيه would_remove');
} catch (e) { ok(false, 'قسم المعاينة اتنفّذ', String((e && e.message) || e)); }

// ------------------------------------------------------------ (٣) الحدود الثابتة
ok(QG.QUOTA_GB === 102, 'الكوتة ١٠٢ مااتغيّرتش', String(QG.QUOTA_GB));
ok(QG.shouldClean(86.7, 102, null) === true, 'الحد ٨٥٪ زي ما هو (86.7 من 102)');
ok(QG.shouldClean(86.6, 102, null) === false, 'تحت ٨٥٪ مايشتغلش');
ok(QG.isCleanable('private-backups-diziel', 99999, 1) === false, 'الباك أب ممنوع');
ok(QG.isCleanable('ops-data', 99999, 1) === false, 'الداتا ممنوعة');
ok(QG.isCleanable('proddata-relA', 99999, 1) === false, 'نسخة داتا برود ممنوعة');
ok(QG.isCleanable('nightly-backup.db', 99999, 1) === false, 'ملف .db ممنوع');
ok(QG.KEEP_NAMES.has('wt-c51') && QG.KEEP_NAMES.has('wt-merge-integ-1222'), 'الووركتريز المحمية بالاسم');

try { fs.rmSync(base, { recursive: true, force: true }); } catch (e) { }
console.log((fails ? '✗ ' : '✓ ') + checks + ' فحص، ' + fails + ' فشل');
process.exit(fails ? 1 : 0);
