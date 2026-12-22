'use strict';
// test/monitor-status-endpoint.test.js — 2026-12-22 · /api/monitor/status (طلب main)
//
// المطلوب: GET /api/monitor/status (قراءة فقط، محمي بجلسة) يرجّع:
//   watchdog{last_check_at,last_alert_at,consecutive_failures} · errors_5xx{window_minutes,count,top_paths}
//   notify_failures{last_24h,last_row} · release_sha · env
// كل رقم من مصدره: monitor/watchdog.js · monitor/errors.js · جدول notify_failures · BUILD_SHA.
//
// بيفشل على الكود القديم (مفيش monitor/status.js والراوت بيرجع الحالة القديمة بس) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

(async function main() {
  let ST = null;
  try { ST = require(path.join(ROOT, 'monitor', 'status')); } catch (e) { ST = null; }
  ok(!!ST && typeof ST.snapshot === 'function', 'فيه لقطة مراقبة: monitor/status.js');
  if (!ST) { console.log('\nFAILED: مفيش monitor/status.js'); process.exit(1); }

  // ---- ١) قاعدة فيها فشل إشعارات ----
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE notify_failures (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, module TEXT, ref TEXT, recipients INTEGER, error TEXT)');
  const nowMs = Date.parse('2026-12-22T07:00:00Z');
  const ins = db.prepare('INSERT INTO notify_failures(at,module,ref,recipients,error) VALUES(?,?,?,?,?)');
  ins.run(new Date(nowMs - 30 * 3600 * 1000).toISOString(), 'payreview', 'old', 0, 'قديم');
  ins.run(new Date(nowMs - 3600 * 1000).toISOString(), 'drvsos.tg_open', 'sos-1', 0, 'telegram down');

  // ---- ٢) ملف حالة المراقب ----
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'monstatus-'));
  const stFile = path.join(dir, 'watchdog-state.json');
  fs.writeFileSync(stFile, JSON.stringify({ fails: 2, down: true, down_since: '2026-12-22T06:50:00Z', last_ok: '2026-12-22T05:00:00Z', last_check: '2026-12-22T06:59:00Z' }));
  const env = { WATCHDOG_STATE_FILE: stFile, WATCHDOG_URL: 'https://dashboard.diziel.app/api/health', MONITOR_5XX_WINDOW_MS: '300000', MONITOR_5XX_THRESHOLD: '10' };

  // ---- ٣) عدّاد 5xx ----
  const E = require(path.join(ROOT, 'monitor', 'errors'));
  E.reset();
  const noop = async () => ({ sent: true });
  for (let i = 0; i < 4; i++) await E.record({ status: 500, url: '/api/orders', now: nowMs - 1000 * i, env, send: noop });
  await E.record({ status: 502, url: '/api/plans', now: nowMs, env, send: noop });

  const snap = ST.snapshot({ D: { db, DATA_DIR: dir }, sha: '5cb92cf480', env, now: nowMs });

  // ---- ٤) الشكل والقيم ----
  ok(!!snap.watchdog, 'فيه بلوك watchdog');
  ok(snap.watchdog.consecutive_failures === 2, 'watchdog: عدد الفشل ورا بعض', String(snap.watchdog.consecutive_failures));
  ok(snap.watchdog.last_check_at === '2026-12-22T06:59:00Z', 'watchdog: آخر فحص', String(snap.watchdog.last_check_at));
  ok(snap.watchdog.last_alert_at === '2026-12-22T06:50:00Z', 'watchdog: وقت آخر تنبيه', String(snap.watchdog.last_alert_at));
  ok(snap.watchdog.down === true, 'watchdog: الحالة واقعة');

  ok(!!snap.errors_5xx, 'فيه بلوك errors_5xx');
  ok(snap.errors_5xx.window_minutes === 5, 'errors_5xx: النافذة ٥ دقايق', String(snap.errors_5xx.window_minutes));
  ok(snap.errors_5xx.count === 5, 'errors_5xx: عدد الأخطاء في النافذة', String(snap.errors_5xx.count));
  ok(Array.isArray(snap.errors_5xx.top_paths) && snap.errors_5xx.top_paths[0].path === '/api/orders' && snap.errors_5xx.top_paths[0].count === 4, 'errors_5xx: أكتر المسارات', JSON.stringify(snap.errors_5xx.top_paths));

  ok(!!snap.notify_failures, 'فيه بلوك notify_failures');
  ok(snap.notify_failures.last_24h === 1, 'notify_failures: آخر ٢٤ ساعة بس', String(snap.notify_failures.last_24h));
  ok(snap.notify_failures.last_row && snap.notify_failures.last_row.module === 'drvsos.tg_open', 'notify_failures: آخر صف', JSON.stringify(snap.notify_failures.last_row && snap.notify_failures.last_row.module));

  ok(snap.release_sha === '5cb92cf480', 'release_sha من السيرفر', String(snap.release_sha));
  ok(typeof snap.env === 'string' && snap.env.length > 0, 'env مذكور', String(snap.env));

  // ---- ٥) الراوت في السيرفر: محمي بجلسة + قراءة بس + مفيش كاش ----
  const srv = read('server.js');
  const route = (srv.match(/p\[0\] === 'monitor' && p\[1\] === 'status'[\s\S]{0,1800}?\n  \}/) || [''])[0];
  ok(route.length > 0, 'لقيت راوت /api/monitor/status');
  ok(/if \(!_mu\) throw forbid/.test(route), 'الراوت بيرفض من غير جلسة');
  ok(/require\('\.\/monitor\/status'\)\.snapshot\(/.test(route), 'الراوت بيرجّع لقطة monitor/status');
  ok(/no-store/.test(route), 'الرد مش متكاش');
  ok(!/\.run\(|\.exec\(|INSERT|UPDATE|DELETE/.test(route), 'الراوت قراءة بس (مفيش كتابة)');
  // 2026-12-22 (قرار main): الحارس الخارجي بيقرا بتوكن — نفس توكن monitor/tick، والجلسة لازمة من غيره
  const tokSrc = read('monitor/token.js');
  ok(/x-monitor-token/.test(tokSrc) && /searchParams\.get\('token'\)/.test(tokSrc), 'توكن القراءة: هيدر x-monitor-token و?token= في monitor/token.js');
  ok(/timingSafeEqual/.test(tokSrc), 'مقارنة التوكن بوقت ثابت');
  ok(!/writeFileSync|mkdirSync/.test(tokSrc), 'توكن القراءة قراية بس (مفيش إنشاء ملف)');
  ok(/require\('\.\/monitor\/token'\)\.allow\(req, D\)/.test(route), 'الراوت بيستخدم monitor/token.allow(req, D)');
  ok(/if \(!_tokOk\) \{[\s\S]*if \(!_mu\) throw forbid/.test(route), 'من غير توكن صحيح الجلسة لازمة زي الأول');

  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* تنظيف */ }
  console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
  process.exit(fail ? 1 : 0);
})();
