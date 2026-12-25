'use strict';
// ============================================================================
// test/daily-plan.test.js — DAILY-PLAN
//   البند: «خطة يومية صباحية ومراجعة المهام آخر اليوم».
//   العيب: `monitor/daily-report.js` كان بيبعت تقرير صحة النظام بس — مفيش خطة مهام ولا مراجعة آخر اليوم.
//   الحل: `monitor/dayplan.js` بيقرا من جدول `tasks` (نفس مصدر شاشة المهام) وبيرجّع:
//     morning() خطة الصباح (مستحق النهاردة · متأخر · أولوية عالية · بلا موعد)
//     review()  مراجعة آخر اليوم (خلص · لسه مفتوح · فات ميعاده)
//   وبيتضاف للتقرير الصباحي اللي بيتبعت ٨ الصبح، و`--review` بيطبع المراجعة.
//   node test/daily-plan.test.js
// ============================================================================
const D0 = require('./_drill').mk('dayplan');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

(async () => {
  try {
    const D = require('../db');
    const P = require('../monitor/dayplan');
    const t0 = require('../dzday').today();
    const y = new Date(Date.parse(t0 + 'T00:00:00Z') - 86400000).toISOString().slice(0, 10);

    const ins = (code, title, due, prio, status) => D.db.prepare('INSERT INTO tasks (code,title,due,priority,status,dept) VALUES (?,?,?,?,?,?)').run(code, title, due, prio, status, 'تشغيل');
    ins('TK-DP-1', 'مهمة النهاردة', t0, 'متوسطة', 'قيد التنفيذ');
    ins('TK-DP-2', 'مهمة متأخرة', y, 'متوسطة', 'جديدة');
    ins('TK-DP-3', 'مهمة عاجلة بكرة', new Date(Date.parse(t0 + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10), 'عالية', 'جديدة');
    ins('TK-DP-4', 'مهمة خلصت', t0, 'متوسطة', 'مكتملة');
    ins('TK-DP-5', 'مهمة بلا موعد', null, 'متوسطة', 'جديدة');

    const b = P.bucket(D);
    ok('١) مستحق النهاردة = ١', b.today.length === 1 && b.today[0].code === 'TK-DP-1', JSON.stringify(b.today.map((x) => x.code)));
    ok('١) المتأخر = ١', b.overdue.length === 1 && b.overdue[0].code === 'TK-DP-2', JSON.stringify(b.overdue.map((x) => x.code)));
    ok('١) العاجل (غير النهاردة) = ١', b.urgent.length === 1 && b.urgent[0].code === 'TK-DP-3', JSON.stringify(b.urgent.map((x) => x.code)));
    ok('١) بلا موعد = ١', b.noDue.length === 1 && b.noDue[0].code === 'TK-DP-5', JSON.stringify(b.noDue.map((x) => x.code)));
    ok('١) المكتملة مش داخلة في المفتوح', b.openAll.every((x) => x.code !== 'TK-DP-4'), JSON.stringify(b.openAll.map((x) => x.code)));

    const m = P.morning({ D });
    ok('٢) خطة الصباح فيها تاريخ النهاردة', m.indexOf(t0) >= 0, m.slice(0, 80));
    ok('٢) خطة الصباح فيها مهمة النهاردة', /مهمة النهاردة/.test(m));
    ok('٢) خطة الصباح فيها المتأخرة', /متأخرة/.test(m));
    ok('٢) خطة الصباح فيها العاجل', /أولوية عالية/.test(m));

    const rv = P.review({ D });
    ok('٣) المراجعة فيها اللي خلص', /خلص: 1/.test(rv), rv.slice(0, 120));
    ok('٣) المراجعة فيها المفتوح', /لسه مفتوح: 4/.test(rv), rv.slice(0, 200));
    ok('٣) المراجعة فيها اللي فات ميعاده', /فات ميعاده/.test(rv));

    // ٤) قاعدة فاضية: مفيش انفجار
    const D2 = require('./_drill').mk('dayplan2');
    const { DatabaseSync } = require('node:sqlite');
    const d2 = new DatabaseSync(require('node:path').join(D2, 'app.db'));
    d2.exec('CREATE TABLE IF NOT EXISTS tasks (code TEXT, title TEXT, assignee TEXT, assignee_name TEXT, due TEXT, priority TEXT, status TEXT, dept TEXT)');
    const P2 = require('../monitor/dayplan');
    const m2 = P2.morning({ D: { db: d2 } });
    const r2 = P2.review({ D: { db: d2 } });
    ok('٤) قاعدة فاضية: الخطة بتطلع', /مفيش|مفتوح بإجمالي: 0/.test(m2), m2.slice(0, 120));
    ok('٤) قاعدة فاضية: المراجعة بتطلع', /لسه مفتوح: 0/.test(r2), r2.slice(0, 120));

    console.log('daily-plan: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); }
})();
