'use strict';
// 2026-12-19 (أمر main): إثبات إن schema.sql بيتهيّأ مرتين ورا بعض على نفس القاعدة من غير خطأ
// ومن غير تغيير عدد الجداول — وإن الجداول اللي كانت ناقصة (bol_payments) بقت موجودة.
const path = require('node:path'), { spawnSync } = require('node:child_process');
const D = require('./_drill').mk('schemainit');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + JSON.stringify(x) : '')); } };
const DBJS = JSON.stringify(path.join(__dirname, '..', 'db'));
const script = "const D=require(" + DBJS + ");" +
  "console.log('TABLES=' + D.db.prepare(\"SELECT count(*) c FROM sqlite_master WHERE type='table'\").get().c);" +
  "console.log('BOL=' + !!D.db.prepare(\"SELECT 1 FROM sqlite_master WHERE type='table' AND name='bol_payments'\").get());" +
  "console.log('TASKCOLS=' + D.db.prepare(\"SELECT count(*) c FROM pragma_table_info('tasks')\").get().c);";
const run = () => spawnSync(process.execPath, ['-e', script], { env: Object.assign({}, process.env, { DATA_DIR: D }), encoding: 'utf8', timeout: 120000 });
const r1 = run(), r2 = run();
ok(r1.status === 0, 'التهيئة الأولى نجحت', { rc: r1.status, err: (r1.stderr || '').slice(-400) });
ok(r2.status === 0, 'التهيئة التانية على نفس القاعدة نجحت (idempotent)', { rc: r2.status, err: (r2.stderr || '').slice(-400) });
const num = (r, k) => Number((new RegExp(k + '=(\\d+)').exec(r.stdout || '') || [])[1] || 0);
const t1 = num(r1, 'TABLES'), t2 = num(r2, 'TABLES');
ok(t1 > 300, 'عدد الجداول بعد التهيئة', t1);
ok(t1 === t2, 'نفس عدد الجداول في التشغيلين', [t1, t2]);
ok(/BOL=true/.test(r1.stdout || ''), 'bol_payments موجودة (كانت ناقصة)');
ok(num(r1, 'TASKCOLS') >= 50, 'tasks بعدد أعمدتها الكامل', num(r1, 'TASKCOLS'));
try { require('node:fs').rmSync(D, { recursive: true, force: true }); } catch (e) { }
console.log(fails ? '\nFAILED ' + fails + '/' + checks : '\nOK ' + checks + '/' + checks);
process.exit(fails ? 1 : 0);
