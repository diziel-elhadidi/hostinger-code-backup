'use strict';
// ops/run-jobs-once.js — TEST-JOBS-DISABLED
//
// المشكلة: سيرفر التيست بيشتغل بـDZ_STAGING_NO_JOBS=1، فكل الجوبات الخلفية (تذكيرات · أتمتة ·
// مسح تحصيل · تنبيهات · مونيتور …) **متقفلة**. يعني أي تحقق على التيست بيقول «الجوب شغال» وهو
// عمره ما اشتغل. الفلاج ده مقصود (مش عايزين رسائل حقيقية من بيئة فحص)، فالحل مش نفتح المؤقتات —
// الحل إننا نقدر **نشغّل الجوب مرة واحدة عند الطلب**.
//
//   DZ_STAGING_RUN_ONCE=1 node ops/run-jobs-once.js --all
//   DZ_STAGING_RUN_ONCE=1 node ops/run-jobs-once.js --job=collect
//   DZ_STAGING_RUN_ONCE=1 node ops/run-jobs-once.js --all --dry     (يعرض اللي هيتنفّذ من غير تنفيذ)
//
// قواعد صارمة:
//   • مفيش تفعيل افتراضي: لازم DZ_STAGING_RUN_ONCE=1
//   • **ممنوع على برود**: لو البيئة برود بيرفض ويخرج بـ2 — جوب بيبعت تليجرام/إيميل بالغلط على برون مرفوض
//   • مفيش مؤقتات: بينفّذ الدالة مرة واحدة وبس
const path = require('node:path');   // مسارات الموديولات بتتحل من جذر التطبيق، مش من ops/

// السجل: اسم الجوب → الموديول والدالة اللي بتنفّذ دورة واحدة.
// الدالة لازم تكون موجودة فعلًا في الموديول (الفحص في test/run-jobs-once.test.js).
const JOBS = [
  { name: 'insurance.deadlines', mod: './insurance', fn: 'sweepDeadlines' },
  { name: 'tenders.remind', mod: './tenders', fn: 'remindOnce' },
  { name: 'sla.scan', mod: './sla', fn: 'scan' },
  { name: 'licalert.tick', mod: './licalert', fn: 'tick' },
  { name: 'monitor.tick', mod: './monitor', fn: 'tick' },
  { name: 'activity.tick', mod: './activity', fn: 'tick' },
  { name: 'adhan.tick', mod: './adhan', fn: 'tick' },
  { name: 'actlog.prune', mod: './actlog', fn: 'prune' },
  { name: 'automation.tick', mod: './automation', fn: 'tick' },
  { name: 'hr.autoclose', mod: './hr', fn: 'autoClose' },
  { name: 'podpurge.run', mod: './podpurge', fn: 'run' },
  { name: 'licgate.scan', mod: './licgate', fn: 'scan' },
  { name: 'telegrambot.tick', mod: './telegrambot', fn: 'tick' },
  { name: 'advisorbot.tick', mod: './advisorbot', fn: 'tick' },
  { name: 'chatbot.tick', mod: './chatbot', fn: 'tick' },
  { name: 'drvsess.tick', mod: './drvsess', fn: 'tick' },
  { name: 'payreview.tick', mod: './payreview', fn: 'tick' },
  { name: 'payremind.tick', mod: './payremindtick', fn: 'tick' },
  { name: 'depositnotice.sweep', mod: './depositnotice', fn: 'sweep' },
  { name: 'aiclose.daily', mod: './aiclose', fn: 'dailyRun' },
  { name: 'quotaguard.tick', mod: './quotaguard', fn: 'tick' },
  { name: 'backuparchive.daily', mod: './backuparchive', fn: 'dailyTick' },
  { name: 'claimstore.overdue', mod: './claimstore', fn: 'alertOverdue' },
  { name: 'drvsos.sweep', mod: './drvsos', fn: 'sweep' },
  { name: 'weighmatch.stale', mod: './weighmatch', fn: 'notifyStaleReviews' },
  { name: 'approvalsdigest.tick', mod: './ops/approvalsdigest', fn: 'tick' },
  { name: 'quotes.lapse', mod: './quotes', fn: 'lapseDue' },
  { name: 'quotes.remind', mod: './quotes', fn: 'remindDue' },
  { name: 'nightly.run', mod: './nightly', fn: 'run' },
  { name: 'dwellalert.sweep', mod: '../dwellalert', fn: 'sweep' },   // DWELL-ALERT (2954)
  { name: 'podretention.run', mod: '../podretention', fn: 'run' },   // POD-RETENTION-24M (todo-01M9HE19R)
  { name: 'dailyreport.run', mod: './monitor/daily-report', fn: 'run' },
];

function arg(name) { const p = process.argv.find((a) => a.startsWith('--' + name + '=')); return p ? p.slice(name.length + 3) : (process.argv.includes('--' + name) ? true : null); }

function envName() {
  try {
    const D = require('../db');
    const eg = require('../envguard');
    const r = eg.check({ dataDir: D.DATA_DIR, codeDir: path.join(__dirname, '..') });
    return r.dataEnv || r.codeEnv || eg.stampOf(path.join(D.DATA_DIR, 'app.db')).stamp || '';
  } catch (e) { return ''; }
}

// الحارس: (فلاج، اسم البيئة) → 0 مسموح · 2 مرفوض. مفصول عشان التيست يتحقق منه من غير تشغيل.
function guard(flag, env) {
  if (String(flag || '') !== '1') { console.error('RUN-JOBS: مرفوض — لازم DZ_STAGING_RUN_ONCE=1 (مفيش تفعيل افتراضي)'); return 2; }
  if (env === 'prod' || env === 'dashboard') { console.error('RUN-JOBS: مرفوض — البيئة "' + env + '". السكربت للتيست بس؛ جوب بيبعت رسائل بالغلط على برود ممنوع.'); return 2; }
  return 0;
}

function main() {
  const env = envName();
  const g = guard(process.env.DZ_STAGING_RUN_ONCE, env);
  if (g) return g;
  const dry = !!arg('dry');
  const one = arg('job');
  const all = !!arg('all');
  if (!one && !all) { console.error('RUN-JOBS: حدّد --all أو --job=<الاسم>'); return 2; }
  const list = one ? JOBS.filter((j) => j.name === one || j.name.split('.')[0] === one) : JOBS;
  if (!list.length) { console.error('RUN-JOBS: مفيش جوب بالاسم ده. المتاح: ' + JOBS.map((j) => j.name).join(' · ')); return 2; }

  let D = null; try { D = require('../db'); } catch (e) { }
  const notifCount = () => { try { return D.db.prepare('SELECT COUNT(*) c FROM notifications').get().c; } catch (e) { return -1; } };

  let ran = 0, skipped = 0, failed = 0;
  for (const j of list) {
    const t0 = Date.now();
    let mod;
    try { mod = require(path.join(__dirname, '..', j.mod)); } catch (e) { console.log('✗ ' + j.name + ' · الموديول مش بيتحمّل: ' + e.message); failed++; continue; }
    const f = mod && mod[j.fn];
    if (typeof f !== 'function') { console.log('✗ ' + j.name + ' · الدالة ' + j.fn + ' مش موجودة'); failed++; continue; }
    if (dry) { console.log('· ' + j.name + ' · هيتنفّذ (' + j.fn + ') — dry'); skipped++; continue; }
    const before = notifCount();
    try {
      const r = f();
      if (r && typeof r.then === 'function') { console.log('· ' + j.name + ' · async — اتساب في الخلفية'); }
      const after = notifCount();
      const delta = (before >= 0 && after >= 0) ? (after - before) : '؟';
      console.log('✓ ' + j.name + ' · اشتغل · ' + (Date.now() - t0) + 'ms · إشعارات جديدة: ' + delta);
      ran++;
    } catch (e) {
      console.log('✗ ' + j.name + ' · فشل: ' + (e && e.message));
      failed++;
    }
  }
  console.log('RUN-JOBS: اشتغل ' + ran + ' · اتخطى ' + skipped + ' · فشل ' + failed + ' · البيئة: ' + (env || 'غير معروفة'));
  return failed ? 1 : 0;
}

module.exports = { JOBS, envName, guard, main };
if (require.main === module) process.exit(main());
