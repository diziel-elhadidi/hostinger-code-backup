'use strict';
// test/daily-report.test.js — 2026-12-22 · التقرير اليومي بدل الوكيل اليومي (طلب main)
//
// المطلوب: monitor/daily-report.js بيجمع النسخة والبيئة وعمر التشغيل وأخطاء 5xx آخر ٢٤ ساعة
// وحالة المراقب وآخر نسخة احتياطية والحوادث المفتوحة والاختبارات الفاشلة، وبيبعت رسالة واحدة
// من monitor/tg.js، وبيكتب صف في daily_report، ومبيشتغلش خالص على التيست.
//
// بيفشل على الكود القديم (مفيش daily-report.js) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

let R = null;
try { R = require(path.join(ROOT, 'monitor', 'daily-report')); } catch (e) { R = null; }
ok(!!R && typeof R.run === 'function', 'فيه تقرير يومي: monitor/daily-report.js');
if (!R) { console.log('\nFAILED: مفيش daily-report.js'); process.exit(1); }

(async function main() {
  const now = Date.parse('2026-12-22T06:00:00Z');   // ٨ الصبح بتوقيت القاهرة
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dailyrep-'));

  // ---- مصادر البيانات ----
  // api-errors.log: ٣ أخطاء 5xx جوه ٢٤ ساعة + واحد قديم + سطر سقوط عملية
  const log = [
    { ref: 'E1', at: '2026-12-22T05:00:00Z', url: '/api/a' },
    { ref: 'E2', at: '2026-12-22T04:00:00Z', url: '/api/b' },
    { ref: 'E3', at: '2026-12-21T20:00:00Z', url: '/api/c' },
    { ref: 'E4', at: '2026-12-20T04:00:00Z', url: '/api/old' },
    { kind: 'uncaughtException', at: '2026-12-22T03:00:00Z' },
  ].map((x) => JSON.stringify(x)).join('\n');
  fs.writeFileSync(path.join(dir, 'api-errors.log'), log + '\n');

  // latest.json بتاع النسخة الاحتياطية
  fs.mkdirSync(path.join(dir, 'backups-archive'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'backups-archive', 'latest.json'), JSON.stringify({ name: 'dz-2026-12-22-1200.dzbk', bytes: 52428800, at: '2026-12-22T00:05:00Z', sha256: 'abc' }));

  // تقرير الاختبارات
  const tr = path.join(dir, 'regression-report.json');
  fs.writeFileSync(tr, JSON.stringify({ total: 500, fail: ['t1', 't2', 't3', 't4'], at: '2026-12-22T02:00:00Z' }));
  process.env.DZ_TEST_REPORT = tr;

  // ملف حالة المراقب
  const wf = path.join(dir, 'watchdog-state.json');
  fs.writeFileSync(wf, JSON.stringify({ fails: 2, down: true, down_since: '2026-12-22T05:40:00Z', last_check: '2026-12-22T05:59:00Z' }));

  // قاعدة: حوادث مفتوحة + صف التقرير
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE ops_incidents (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, title TEXT, status TEXT, severity TEXT, opened_at TEXT)');
  db.prepare('INSERT INTO ops_incidents(at,title,status,severity,opened_at) VALUES(?,?,?,?,?)').run('2026-12-22T05:00:00Z', 'عطل أ', 'open', 'critical', '2026-12-22T05:00:00Z');
  db.prepare('INSERT INTO ops_incidents(at,title,status,severity,opened_at) VALUES(?,?,?,?,?)').run('2026-12-22T04:00:00Z', 'عطل ب', 'open', 'critical', '2026-12-22T04:00:00Z');
  db.prepare('INSERT INTO ops_incidents(at,title,status,severity,opened_at) VALUES(?,?,?,?,?)').run('2026-12-21T04:00:00Z', 'قديم', 'resolved', 'critical', '2026-12-21T04:00:00Z');

  const env = { WATCHDOG_STATE_FILE: wf, DATA_DIR: dir, APP_ENV: '' };
  const D = { db, DATA_DIR: dir };
  const sent = [];
  const send = async (t) => { sent.push(t); return { ok: true, via: 'telegram' }; };

  // ---- ١) التجميع من المصادر ----
  const rep = R.collect({ D, env, sha: '5cb92cf480', now });
  ok(rep.day === '2026-12-22', 'يوم التقرير بتوقيت القاهرة', rep.day);
  ok(rep.sha === '5cb92cf480', 'النسخة جاية من السيرفر', String(rep.sha));
  ok(rep.errors_5xx === 3, 'أخطاء 5xx آخر ٢٤ ساعة = ٣', String(rep.errors_5xx));
  ok(rep.errors_fatal === 1, 'سقوط العملية متعدّد لوحده', String(rep.errors_fatal));
  ok(rep.incidents_open === 2, 'الحوادث المفتوحة = ٢', String(rep.incidents_open));
  ok(rep.backup_name === 'dz-2026-12-22-1200.dzbk', 'اسم آخر نسخة من latest.json', String(rep.backup_name));
  ok(rep.backup_bytes === 52428800, 'حجم النسخة من latest.json', String(rep.backup_bytes));
  ok(rep.backup_at === '2026-12-22T00:05:00Z', 'وقت النسخة من latest.json', String(rep.backup_at));
  ok(rep.tests_failed === 4 && rep.tests_total === 500, 'الاختبارات الفاشلة من تقرير التشغيل', rep.tests_failed + '/' + rep.tests_total);
  ok(rep.watchdog_down === true && rep.watchdog_fails === 2, 'حالة المراقب من ملف حالته', JSON.stringify({ d: rep.watchdog_down, f: rep.watchdog_fails }));
  // عمر التشغيل: process.uptime() في عملية التيست بيفضل أقل من ثانية فبيتقرب لصفر — بنثبّته عشان نقيس الوصلة مش عمر العملية
  const realUptime = process.uptime;
  process.uptime = () => 7200;
  const repUp = R.collect({ D, env, sha: '5cb92cf480', now });
  process.uptime = realUptime;
  ok(repUp.uptime_s === 7200, 'عمر التشغيل بيتقرا من العملية (٧٢٠٠ ثانية)', String(repUp.uptime_s));
  ok(/عمر التشغيل: 2 ساعة/.test(repUp.body), 'الرسالة بتعرض عمر التشغيل بالساعات', (repUp.body || '').split('\n').filter((l) => /عمر التشغيل/.test(l)).join(' | '));

  // ---- ٢) الرسالة ----
  ok(/التقرير اليومي/.test(rep.body), 'الرسالة عنوانها التقرير اليومي');
  ok(/5cb92cf480/.test(rep.body) && /أخطاء 5xx آخر ٢٤ ساعة: 3/.test(rep.body), 'الرسالة فيها النسخة وعدد 5xx');
  ok(/dz-2026-12-22-1200\.dzbk/.test(rep.body) && /50\.0 ميجا/.test(rep.body), 'الرسالة فيها اسم النسخة وحجمها', rep.body);
  ok(/حوادث مفتوحة: 2/.test(rep.body), 'الرسالة فيها الحوادث المفتوحة');
  ok(/اختبارات: 4 فاشل من 500/.test(rep.body), 'الرسالة فيها الاختبارات');
  ok(/واقف/.test(rep.body), 'الرسالة بتقول إن المراقب واقف');

  // ---- ٣) الإرسال + الصف ----
  const out = await R.run({ D, env, sha: '5cb92cf480', now, send });
  ok(out.sent === true && sent.length === 1, 'رسالة واحدة اتبعتت', JSON.stringify(out.sent));
  const row = db.prepare('SELECT * FROM daily_report WHERE day=?').get('2026-12-22');
  ok(!!row, 'صف اتكتب في daily_report');
  ok(row && row.sha === '5cb92cf480' && row.errors_5xx === 3 && row.incidents_open === 2 && row.backup_name === 'dz-2026-12-22-1200.dzbk' && row.tests_failed === 4, 'الصف فيه كل الأرقام', JSON.stringify(row && { sha: row.sha, e5: row.errors_5xx, inc: row.incidents_open, b: row.backup_name, t: row.tests_failed }));
  ok(row && row.watchdog_down === 1 && row.watchdog_fails === 2, 'الصف فيه حالة المراقب');

  // ---- ٤) مرة واحدة في اليوم ----
  const again = await R.run({ D, env, sha: '5cb92cf480', now, send });
  ok(again.skipped === 'already' && sent.length === 1, 'تشغيل تاني في نفس اليوم = مفيش رسالة تانية', JSON.stringify(again));

  // ---- ٥) التيست ما بيشغّلش خالص ----
  const st = await R.run({ D, env: Object.assign({ DZ_STAGING_NO_JOBS: '1' }, env), sha: 'x', now, send, force: true });
  ok(st.skipped === 'staging' && sent.length === 1, 'على التيست مبيشتغلش خالص', JSON.stringify(st));

  // ---- ٦) الربط في السيرفر ----
  const srv = read('server.js');
  ok(/require\('\.\/monitor\/daily-report'\)\.start\(\)/.test(srv), 'السيرفر بيشغّل التقرير اليومي');

  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* تنظيف */ }
  delete process.env.DZ_TEST_REPORT;
  console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
  process.exit(fail ? 1 : 0);
})();
