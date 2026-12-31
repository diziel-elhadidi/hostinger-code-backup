'use strict';
// ============================================================================
// test/infra-migrate-notif-audit-wired.test.js — INFRA-MIGRATE-NOTIF
//   العيب: ops/migrations-audit.js كان مبني ومكتوب (فحص كل ALTER TABLE بلا حماية
//   pragma_table_info)، ومذكور في ops/prove-ops-items.sh بس — يعني عمره ما اشتغل
//   في مسار حقيقي على السيرفر، فالـALTERات غير المحمية كانت بتعدّي بصمت.
//   الإصلاح: السكربت بقى بيتشغّل في ops/nightly-cron.sh (وضع run) بعد النسخة،
//   تقريري: نتيجته في اللوج مع rc، ومابيوقفش النسخة.
//   node test/infra-migrate-notif-audit-wired.test.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const H = require('./_evharness').boot('mignotif');
const MA = require('../ops/migrations-audit');

const cron = fs.readFileSync(path.join(__dirname, '..', 'ops', 'nightly-cron.sh'), 'utf8');

// ١) التوصيل: السكربت بيتشغّل في مسار النسخة الليلية
H.ok('١) nightly-cron.sh بينادي ops/migrations-audit.js', /node ops\/migrations-audit\.js/.test(cron), /node ops\/migrations-audit\.js/.test(cron) ? 'موجود' : 'مفيش نداء — لسه مش موصول');
H.ok('١) النداء جوه وضع run (مش --check)', /run\)[\s\S]*node ops\/migrations-audit\.js[\s\S]*--check\)/.test(cron), 'ترتيب الأوضاع');
H.ok('١) نتيجته بتتسجل في اللوج مع rc', /MIGRATE-AUDIT rc=/.test(cron), /MIGRATE-AUDIT rc=/.test(cron) ? 'موجود' : 'مفيش سطر rc');
H.ok('١) تقريري: مفيش exit بعد الفحص (مايوقفش النسخة)', !/migrations-audit\.js[^\n]*\|\|[^\n]*exit/.test(cron) && !/migrations-audit\.js[\s\S]{0,80}exit 1/.test(cron), 'مفيش exit مرتبط بالفحص');

// ٢) الفحص نفسه بيشتغل فعلًا على الشجرة ويرجّع نتيجة مفهومة
const r = MA.scan();
H.ok('٢) الفحص قرا الشجرة', r && r.scanned > 500, 'ملفات مفحوصة: ' + (r && r.scanned));
H.ok('٢) لقى ALTERات', r && r.alters > 0, 'ALTER: ' + (r && r.alters));
H.ok('٢) قسمهم محمي/غير محمي', !!(r && Array.isArray(r.safe) && Array.isArray(r.unsafe)), 'safe=' + (r && r.safe && r.safe.length) + ' unsafe=' + (r && r.unsafe && r.unsafe.length));
H.ok('٢) كل بند غير محمي معاه ملف وسطر وجدول', (r.unsafe || []).every((u) => u && u.file && u.line > 0 && u.table), JSON.stringify((r.unsafe || [])[0] || null));

H.done();
