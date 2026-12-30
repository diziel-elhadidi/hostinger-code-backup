#!/usr/bin/env node
// prodguard.js <db-file> <archive-bytes> — حارس محتوى أرشيف برود.
// 2026-12-17 (أمر main): برود فاضي بقرار المالك (مسح 2026-12-17)، فالحدود القديمة trucks>=400 / ops>=200
// صارت تحذيرًا وليس رفضًا. الشروط الإلزامية: integrity ok · جداول >=400 · users/audit/settings موجودين · audit>0 · الحجم > حد أدنى.
const { DatabaseSync } = require('node:sqlite');
const file = process.argv[2], bytes = +(process.argv[3] || 0);
const MIN_BYTES = 1000000;
const d = new DatabaseSync(file, { readOnly: true });
const one = (s) => { try { return d.prepare(s).get(); } catch (e) { return null; } };
const n = (s) => { const r = one(s); return r ? Number(Object.values(r)[0]) : -1; };
const names = (() => { try { return new Set(d.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name)); } catch (e) { return new Set(); } })();
const ic = (() => { const r = one('PRAGMA integrity_check'); return r ? String(Object.values(r)[0]) : 'err'; })();
const tables = n("SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'");
const audit = n('SELECT COUNT(*) c FROM audit');
const users = n('SELECT COUNT(*) c FROM users');
const settings = n('SELECT COUNT(*) c FROM settings');
const tr = n('SELECT COUNT(*) c FROM trucks WHERE CAST(COALESCE(is_test,0) AS REAL)=0');
// CANCELLED-TRIP-NOT-FILTERED: مقصود إنه مش مفلتر — ده عدّاد وجود بيانات لبرود،
// لو استبعدنا الملغاة ممكن الحارس يفتكر القاعدة فاضية. متفلترهوش.
const op = n('SELECT COUNT(*) c FROM operations WHERE CAST(COALESCE(is_test,0) AS REAL)=0');
const us = n('SELECT COUNT(*) c FROM users WHERE CAST(COALESCE(is_test,0) AS REAL)=0');
d.close();
console.log(`   الحارس: integrity=${ic} tables=${tables} audit=${audit} users=${users} settings=${settings} bytes=${bytes}`);
console.log(`   تحذير (حدود قديمة): trucks_real=${tr} operations_real=${op} users_real=${us} — الحدود 400/200 مابقتش رفض`);
const fail = [];
if (ic !== 'ok') fail.push('integrity=' + ic);
if (!(tables >= 400)) fail.push('tables=' + tables);
for (const t of ['users', 'audit', 'settings']) if (!names.has(t)) fail.push('missing-table=' + t);
if (!(audit > 0)) fail.push('audit-rows=' + audit);
if (!(bytes > MIN_BYTES)) fail.push('archive-bytes=' + bytes);
if (fail.length) { console.log('STATUS=FAIL reason=guard ' + fail.join(' ')); process.exit(1); }
if (tr === 0 && op === 0) console.log('   ملاحظة: trucks=0 و operations=0 — متوقع بسبب مسح البيانات التجريبية بأمر المالك 2026-12-17 · نسخة ما قبل المسح: private-backups-diziel/prod-wipe-20261217T052207Z/app.db');
console.log('   الحارس: PASS');
