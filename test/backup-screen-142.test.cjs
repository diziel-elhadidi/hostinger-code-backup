'use strict';
// test/backup-screen-142.test.cjs — بند ١٤٢ (باتش p54h13): شاشة النسخ بتعرض المجلد المختار وآخر حفظ
// (مجلد/ملف/حجم/وقت) ورسالة نجاح واضحة.
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.BK_DIR || path.join(__dirname, '..', '.testdata-bk142');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
require('../db');
const BX = require('../backupx');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

// ---- ١) الخلفية: آخر حفظ بيتسجل بالاسم والمجلد والحجم والوقت ----
const before = BX.status().last_saved;
ok(before === null || typeof before === 'object', 'قبل أي حفظ: مفيش سجل (أو سجل فاضي)', JSON.stringify(before));
BX.noteSaved('admin', { name: 'Diziel-backup-20261218-0900.zip', where: 'نسخ ديزل/2026-12', bytes: 1234567, sha: 'abc123', verified: true });
const ls = BX.status().last_saved;
ok(!!ls, 'بعد الحفظ: سجل آخر حفظ موجود');
ok(ls && ls.name === 'Diziel-backup-20261218-0900.zip', 'اسم الملف متسجل', ls && ls.name);
ok(ls && ls.folder === 'نسخ ديزل/2026-12', 'المجلد المختار متسجل', ls && ls.folder);
ok(ls && Number(ls.bytes) === 1234567, 'الحجم متسجل', ls && String(ls.bytes));
ok(ls && !!Date.parse(ls.at), 'الوقت متسجل', ls && ls.at);
ok(ls && Number(ls.verified) === 1, 'علامة التحقق متسجلة');
ok(ls && ls.by === 'admin', 'مين حفظها متسجل');

// ---- ٢) الحفظ المحظور ما بيسجلش (مكان مش مسموح) ----
BX.noteSaved('admin', { name: 'Diziel-backup-20261218-1000.zip', where: 'Desktop', bytes: 10, blocked: true });
ok(BX.status().last_saved.name === 'Diziel-backup-20261218-0900.zip', 'الحفظ المحظور ما بيمسحش آخر حفظ سليم');

// ---- ٣) الشاشة: السطرين + رسالة النجاح ----
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/المجلد المختار دلوقتي/.test(app), 'الشاشة بتعرض «المجلد المختار دلوقتي»');
ok(/آخر حفظ على جهازك/.test(app), 'الشاشة بتعرض «آخر حفظ على جهازك»');
ok(/bk-last-saved/.test(app) && /bk-path-now/.test(app), 'العنصرين لهم معرّفات (bk-path-now / bk-last-saved)');
ok(/sv\.folder/.test(app) && /sv\.name/.test(app) && /sv\.bytes/.test(app) && /sv\.at/.test(app), 'سطر آخر حفظ فيه المجلد + الملف + الحجم + الوقت');
ok(/bk-success/.test(app), 'رسالة نجاح واضحة بعد الحفظ (bk-success)');
ok(/اتحفظت نسخة على جهازك وتم التحقق منها/.test(app), 'نص رسالة النجاح صريح');
ok(/action: 'saved'/.test(app) && /last_saved/.test(fs.readFileSync(path.join(__dirname, '..', 'backupx.js'), 'utf8')), 'الحفظ بيتسجل على السيرفر وبيرجع في status()');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
