'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// test/monitor.test.js — اختبار مراقبة بند ٣٨٨ (تنبيه + حادثة + جاهزية ٩٩٫٥٪)
//   node test/monitor.test.js
// بيشتغل على قاعدة مؤقتة من الصفر — مفيش أي لمس لبرود ولا حتى لملفات المشروع.
const fs = require('fs'), os = require('os'), path = require('path');
const DIR = process.env.DATA_DIR || require('./_drill').mk('dzmon-');   // 2026-12-19 (أمر main): مجلد مؤقت في tmpdir مش في الـhome — الأطلال كانت بتتكوم
// الحارس في db.js بيرفض /tmp على الاستضافة. skip واضح بدل ما نرجع للـhome.
{ const { tmpRefusedByGuard } = require('../ops/tmpguard');
  if (tmpRefusedByGuard(DIR, __dirname)) { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} console.log('SKIP: حارس /tmp رفض مجلد مؤقت — شغّل من الـCI (TMPDIR=$RUNNER_TEMP)'); process.exit(0); } }
process.env.DATA_DIR = DIR;
process.env.ADMIN_PASSWORD = 'Mon!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
// 2026-12-18: التيست بيشتغل على مجلد مؤقت بره أي بيئة معروفة، والحارس بيرفضه.
// نفس النمط المعتمد في test/641-expense-caps.test.js: نستبدل الحارس في require.cache (إعداد تيست، مش منطق مراقبة).
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const probe = require('../monitor/probe');
const uptime = require('../monitor/uptime');
const alerts = require('../monitor/alert');
const incidents = require('../monitor/incidents');
const monitor = require('../monitor');

let pass = 0; const fails = [];
// ٢٢ ديسمبر (عيب في التيست نفسه): الأقسام الـasync كانت بتتشغل وبعدين finish() بيتنفذ
// فورًا ويخرج بالعملية قبل ما الوعود تتحل — يعني نص الفحوصات (الفحص والدورة الكاملة)
// ماكانتش بتتنفذ أصلًا والرقم اللي كان بيتطبع نص الرقم. دلوقتي بنستنى كل الوعود الأول.
const pending = [];
const ok = (name, cond, extra) => { if (cond) pass++; else fails.push(name + (extra ? ' :: ' + extra : '')); };

// مستخدم واحد عشان فحص القراءة يعدّي
const h = D.hashPw('pw');
D.db.prepare('INSERT INTO users(username,name,role,salt,hash,active,must_change) VALUES(?,?,?,?,?,1,0)').run('admin', 'admin', 'admin', h.salt, h.hash);

// ---------- 1) الجاهزية: ٩٩٫٥٪ = ٢١٦ دقيقة توقف مسموحة في ٣٠ يوم ----------
(function availability() {
  ok('جاهزية: ميزانية ٣٠ يوم = ٢١٦ دقيقة', uptime.budgetMinutes(30) === 216, String(uptime.budgetMinutes(30)));
  ok('جاهزية: ميزانية ٧ أيام = 50.4 دقيقة', uptime.budgetMinutes(7) === 50.4, String(uptime.budgetMinutes(7)));
  uptime.ensure(D); alerts.ensure(D); incidents.ensure(D);
  D.wipeTable('monitor_samples', { reason: 'monitor test' });

  // ٣٠ يوم عيّنة كل ٥ دقايق (وزن العينة الأقصى ٥ دقايق = نفس الدقة)
  const now = Date.parse('2026-12-18T12:00:00Z');
  const start = now - 30 * 864e5;
  const STEP = 300000;
  const total = Math.round((30 * 864e5) / STEP);
  const ins = D.db.prepare('INSERT INTO monitor_samples(at, ok, failed, ms) VALUES(?,?,?,?)');
  const fill = (downFrom, downTo) => {
    D.wipeTable('monitor_samples', { reason: 'monitor test' });
    D.tx(() => {
      for (let i = 0; i < total; i++) {
        const at = new Date(start + i * STEP).toISOString();
        const down = i >= downFrom && i < downTo;
        ins.run(at, down ? 0 : 1, down ? 'http_health' : '', 20);
      }
    });
  };
  fill(1000, 1020);   // ٢٠ عينة × ٥ دقايق = ١٠٠ دقيقة توقف
  const a = uptime.availability(D, { days: 30, now });
  ok('جاهزية: العينات اتقاست', a.samples === total, String(a.samples));
  ok('جاهزية: التوقف ≈ ١٠٠ دقيقة', Math.abs(a.down_minutes - 100) <= 5, String(a.down_minutes));
  ok('جاهزية: النسبة ≈ 99.77%', a.uptime_pct > 99.7 && a.uptime_pct < 99.85, String(a.uptime_pct));
  ok('جاهزية: فوق الهدف = ok', a.status === 'ok', a.status);
  ok('جاهزية: الميزانية المتبقية ≈ ١١٦', Math.abs(a.remaining_minutes - 116) <= 5, String(a.remaining_minutes));

  // توقف ٣٠٠ دقيقة → تحت ٩٩٫٥٪ = خرق
  fill(1000, 1060);
  const b = uptime.availability(D, { days: 30, now });
  ok('جاهزية: ٣٠٠ دقيقة توقف = خرق الهدف', b.status === 'breach', b.status + ' ' + b.uptime_pct);

  // بيانات قليلة → مش حكم
  D.wipeTable('monitor_samples', { reason: 'monitor test' });
  ins.run(new Date(now - 60000).toISOString(), 1, '', 10);
  const c = uptime.availability(D, { days: 30, now });
  ok('جاهزية: عينة واحدة = بيانات غير كافية', c.status === 'insufficient', c.status);
  ok('جاهزية: مفيش نسبة وهمية', c.uptime_pct === null, String(c.uptime_pct));
})();

// ---------- 2) التنبيه: تسجيل + تهدئة + إغلاق ----------
pending.push((async function alerting() {  D.wipeTable('ops_alerts', { reason: 'monitor test' });
  let calls = 0;
  const fakeFetch = async () => { calls++; return { status: 200, json: async () => ({ ok: true }) }; };
  const env = { MONITOR_TELEGRAM_TOKEN: 'T', MONITOR_CHAT_ID: 'C' };

  const r1 = await alerts.send({ D, key: 'monitor:db_read', title: 'عطل أ', body: 'تفاصيل', now: 1000000, env, fetch: fakeFetch });
  ok('تنبيه: أول مرة بيتبعت', r1.sent === true && calls === 1, JSON.stringify(r1));
  const r2 = await alerts.send({ D, key: 'monitor:db_read', title: 'عطل أ', body: 'تفاصيل', now: 1000000 + 60000, env, fetch: fakeFetch });
  ok('تنبيه: التكرار جوه التهدئة ما بيتبعتش', r2.sent === false && r2.deduped === true && calls === 1, JSON.stringify(r2));
  const row = D.db.prepare("SELECT * FROM ops_alerts WHERE key='monitor:db_read'").get();
  ok('تنبيه: التكرار اتعدّ في نفس الصف', row.repeats === 1, String(row.repeats));
  ok('تنبيه: التنبيه المسجل فيه وسيلة الإرسال', row.via === 'telegram', String(row.via));

  // 2026-12-22 (APPROVALS-HOURLY-NEW-ROW): المفتاح المفتوح مايتقفلش ويتفتح صف جديد كل ساعة.
  const r3 = await alerts.send({ D, key: 'monitor:db_read', title: 'عطل أ', body: 'تفاصيل', now: 1000000 + 31 * 60000, env, fetch: fakeFetch });
  ok('تنبيه: جوه التهدئة ما بيتبعتش', r3.sent === false && r3.deduped === true, JSON.stringify(r3));
  const r3b = await alerts.send({ D, key: 'monitor:db_read', title: 'عطل أ', body: 'تفاصيل', now: 1000000 + 2 * 3600000, env, fetch: fakeFetch });
  ok('تنبيه: بعد ساعتين لسه مفتوح — نفس الصف مش صف جديد', r3b.still_open === true && r3b.alert_id === r3.alert_id, JSON.stringify(r3b));
  ok('تنبيه: صف واحد بس للمفتاح المفتوح', D.db.prepare("SELECT count(*) c FROM ops_alerts WHERE key='monitor:db_read'").get().c === 1);
  const r4 = await alerts.send({ D, key: 'monitor:db_read', title: 'عطل أ', body: 'تفاصيل', now: 1000000 + 25 * 3600000, env, fetch: fakeFetch });
  ok('تنبيه: تذكير بعد ٢٤ ساعة على نفس الصف', r4.reminder === true && r4.alert_id === r3.alert_id, JSON.stringify(r4));
  ok('تنبيه: التذكير ما فتحش صف جديد', D.db.prepare("SELECT count(*) c FROM ops_alerts WHERE key='monitor:db_read'").get().c === 1);
  ok('تنبيه: العدّاد كبر على نفس الصف', D.db.prepare("SELECT repeats FROM ops_alerts WHERE key='monitor:db_read'").get().repeats >= 4);

  const dry = await alerts.send({ D, key: 'monitor:http_page', title: 'عطل ب', body: '', now: 1000000, env: { MONITOR_DRY: '1' }, fetch: fakeFetch });
  ok('تنبيه: DRY بيسجل من غير إرسال', dry.sent === false && dry.via === 'dry', JSON.stringify(dry));
  const noenv = await alerts.send({ D, key: 'monitor:quota', title: 'عطل ج', body: '', now: 1000000, env: {}, fetch: fakeFetch });
  ok('تنبيه: من غير إعداد بيتسجل noenv', noenv.sent === false && noenv.via === 'noenv', JSON.stringify(noenv));
  ok('تنبيه: الصمت مش مسموح — مفيش تنبيه ضايع', D.db.prepare("SELECT count(*) c FROM ops_alerts WHERE key IN ('monitor:db_read','monitor:http_page','monitor:quota')").get().c === 3, String(D.db.prepare('SELECT count(*) c FROM ops_alerts').get().c));

  alerts.close(D, 'monitor:http_page', 2000000);
  ok('تنبيه: الإغلاق بيسيب صفر مفتوح للمفتاح', !alerts.openAlerts(D).some((x) => x.key === 'monitor:http_page'));
})());

// ---------- 3) الحادثة: استلام → إصلاح → إغلاق، ووقت الإصلاح ----------
(function incidentLifecycle() {
  D.wipeTable('ops_incidents', { reason: 'monitor test' });
  const t0 = '2026-12-18T10:00:00Z';
  const inc = incidents.open(D, { title: 'عطل: قراءة القاعدة', failed: ['db_read'], at: t0 });
  ok('حادثة: اتفتحت', inc && inc.status === 'open', JSON.stringify(inc));
  const again = incidents.open(D, { title: 'عطل: قراءة القاعدة', failed: ['db_read'], at: '2026-12-18T10:05:00Z' });
  ok('حادثة: مفيش حادثة مكررة بنفس الفحص', again.id === inc.id && again.existing === true, JSON.stringify(again));

  incidents.ack(D, inc.id, 'mostafa', '2026-12-18T10:07:00Z');
  incidents.startRepair(D, inc.id, 'mostafa', '2026-12-18T10:10:00Z');
  const done = incidents.resolve(D, inc.id, 'mostafa', '2026-12-18T11:30:00Z', 'رجعت');
  ok('حادثة: اتقفلت', done.status === 'resolved', done.status);
  ok('حادثة: وقت الإصلاح ٩٠ دقيقة', done.mttr_minutes === 90, String(done.mttr_minutes));
  ok('حادثة: جوه هدف الساعتين', done.mttr_minutes <= incidents.MTTR_TARGET_MIN);

  const slow = incidents.open(D, { title: 'عطل: صفحة', failed: ['http_page'], at: '2026-12-18T08:00:00Z' });
  incidents.resolve(D, slow.id, 'auto', '2026-12-18T12:00:00Z', 'بطيء');
  const st = incidents.stats(D, { days: 30, now: Date.parse('2026-12-18T13:00:00Z') });
  ok('حادثة: الإحصاء عدّ ٢', st.total === 2 && st.resolved === 2, JSON.stringify(st));
  ok('حادثة: المتوسط ١٦٥ دقيقة', st.avg_mttr_minutes === 165, String(st.avg_mttr_minutes));
  ok('حادثة: واحدة بس جوه الهدف = 50%', st.within_target_pct === 50, String(st.within_target_pct));
  ok('حادثة: أسوأ حالة ٢٤٠', st.worst_mttr_minutes === 240, String(st.worst_mttr_minutes));

  const rb = incidents.runbook(['http_api_guard', 'db_read']);
  ok('مسار الإصلاح: خطوات للفحصين', rb.checks.length === 2 && rb.checks.every((c) => c.steps.length > 0), JSON.stringify(rb.checks.map((c) => c.steps.length)));
  ok('مسار الإصلاح: كل فحص في probe ليه خطوات', probe.ORDER.every((id) => (incidents.RUNBOOK[id] || []).length > 0), probe.ORDER.filter((id) => !(incidents.RUNBOOK[id] || []).length).join(','));
})();

// ---------- 4) الفحص نفسه: سليم وفاشل ----------
pending.push((async function probing() {
  const goodFetch = async (u) => {
    if (u.endsWith('/api/health')) return { status: 200, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ status: 'ok' }) };
    if (u.endsWith('/api/meta')) return { status: 401, headers: { get: () => 'application/json' }, text: async () => '{"error":"سجّل الدخول"}' };
    return { status: 200, headers: { get: () => 'text/html; charset=utf-8' }, text: async () => '<html>' + 'x'.repeat(900) + '</html>' };
  };
  const p1 = await probe.run({ D, fetch: goodFetch, baseUrl: 'http://x', dir: DIR });
  ok('فحص: النظام السليم بيعدّي', p1.ok === true, JSON.stringify(p1.failed));
  ok('فحص: كل الفحوصات اتنفذت', p1.checks.length === probe.ORDER.length, String(p1.checks.length));

  const badFetch = async (u) => {
    if (u.endsWith('/api/health')) return { status: 503, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ status: 'down' }) };
    if (u.endsWith('/api/meta')) return { status: 200, headers: { get: () => 'application/json' }, text: async () => '{"user":"x"}' };
    return { status: 500, headers: { get: () => 'text/html' }, text: async () => 'err' };
  };
  const p2 = await probe.run({ D, fetch: badFetch, baseUrl: 'http://x', dir: DIR });
  ok('فحص: العطل بينكشف', p2.ok === false && p2.failed.includes('http_health'), JSON.stringify(p2.failed));
  ok('فحص: تسريب الـAPI بينكشف', p2.failed.includes('http_api_guard'), JSON.stringify(p2.failed));
  ok('فحص: صفحة واقعة بينكشف', p2.failed.includes('http_page'), JSON.stringify(p2.failed));
  ok('فحص: كل فحص فاشل ليه تفاصيل', p2.checks.filter((c) => c.ok === false).every((c) => c.detail), JSON.stringify(p2.checks));
})());

// ---------- 5) الدورة الكاملة: عطل → تنبيه + حادثة، وبعدها رجوع → إغلاق تلقائي ----------
pending.push((async function fullCycle() {
  D.wipeTable('monitor_samples', { reason: 'monitor test' }); D.wipeTable('ops_alerts', { reason: 'monitor test' }); D.wipeTable('ops_incidents', { reason: 'monitor test' });
  const badFetch = async () => ({ status: 500, headers: { get: () => 'text/html' }, text: async () => 'down' });
  const goodFetch = async (u) => {
    if (u.endsWith('/api/health')) return { status: 200, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ status: 'ok' }) };
    if (u.endsWith('/api/meta')) return { status: 401, headers: { get: () => 'application/json' }, text: async () => '{}' };
    return { status: 200, headers: { get: () => 'text/html' }, text: async () => '<html>' + 'x'.repeat(900) + '</html>' };
  };
  const env = { MONITOR_TELEGRAM_TOKEN: 'T', MONITOR_CHAT_ID: 'C' };
  const sent = [];
  const fakeFetch = async (url, o) => { if (String(url).includes('api.telegram.org')) { sent.push(JSON.parse(o.body)); return { status: 200, json: async () => ({ ok: true }) }; } return badFetch(url); };

  // ٢٢ ديسمبر: تنبيه واحد لكل تحوّل — الفشل لازم يثبت فحصين ورا بعض (MONITOR_FAIL_TICKS=2)
  const t1 = await monitor.tick({ D, probe: { D, fetch: fakeFetch, baseUrl: 'http://x', dir: DIR }, alert: { env, fetch: fakeFetch } });
  ok('دورة: أول فحص فاشل بيفتح حادثة', t1.ok === false && t1.incident && t1.incident.status === 'open', JSON.stringify(t1.incident));
  ok('دورة: أول فحص فاشل مابيبعتش تنبيه (لسه بيتأكد)', !!t1.alert && t1.alert.sent === false && sent.length === 0, JSON.stringify(t1.alert));

  const r1 = await monitor.tick({ D, probe: { D, fetch: fakeFetch, baseUrl: 'http://x', dir: DIR }, alert: { env, fetch: fakeFetch } });
  ok('دورة: التنبيه اتبعت لغرفة التحكم مرة واحدة', sent.length === 1 && /عطل في النظام/.test(sent[0].text), String(sent.length));
  ok('دورة: التنبيه فيه أول خطوة إصلاح', /أول خطوة إصلاح/.test(sent[0].text), sent[0].text.slice(0, 120));
  ok('دورة: العينة اتسجلت', D.db.prepare('SELECT count(*) c FROM monitor_samples').get().c === 2);

  const fakeFetch2 = async (url, o) => { if (String(url).includes('api.telegram.org')) { sent.push(JSON.parse(o.body)); return { status: 200, json: async () => ({ ok: true }) }; } return goodFetch(url); };
  const r2a = await monitor.tick({ D, probe: { D, fetch: fakeFetch2, baseUrl: 'http://x', dir: DIR }, alert: { env, fetch: fakeFetch2 } });
  ok('دورة: أول فحص سليم مابيقفلش الحادثة (لسه بيتأكد)', r2a.ok === true && r2a.resolved === 0, JSON.stringify(r2a));
  const r2 = await monitor.tick({ D, probe: { D, fetch: fakeFetch2, baseUrl: 'http://x', dir: DIR }, alert: { env, fetch: fakeFetch2 } });
  ok('دورة: الرجوع المؤكد بيقفل الحادثة تلقائي', r2.ok === true && r2.resolved === 1, JSON.stringify(r2));
  ok('دورة: مفيش حادثة مفتوحة بعد الرجوع', incidents.list(D, 'open').length === 0, String(incidents.list(D, 'open').length));
  ok('دورة: التنبيه المفتوح اتقفل', alerts.openAlerts(D).filter((x) => /^monitor:/.test(x.key)).length === 0);

  const st = monitor.status(D, { now: Date.now() });
  ok('حالة: فيها ٢٤ ساعة و٧ و٣٠ يوم', !!st.availability.h24 && !!st.availability.d7 && !!st.availability.d30);
  ok('حالة: هدف الجاهزية ٩٩٫٥', st.target_pct === 99.5, String(st.target_pct));
  ok('حالة: فيها إحصاء الإصلاح', st.incidents && st.incidents.target_minutes === 120, JSON.stringify(st.incidents && st.incidents.target_minutes));

  // ---------- 6) ٢٢ ديسمبر: هدف الفحص الدومين · degraded بينبّه · تحوّل واحد = تنبيه واحد ----------
  // (أ) الفحص بيضرب الدومين. سيرفر مش بيسمع loopback خالص (زي LiteSpeed) ولسه ok=1.
  {
    const seen = [];
    const domainFetch = async (u) => {
      seen.push(String(u));
      if (/127\.0\.0\.1|localhost/.test(String(u))) throw new Error('ECONNREFUSED 127.0.0.1');
      if (String(u).endsWith('/api/health')) return { status: 200, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ status: 'ok' }) };
      if (String(u).endsWith('/api/meta')) return { status: 401, headers: { get: () => 'application/json' }, text: async () => '{}' };
      return { status: 200, headers: { get: () => 'text/html; charset=utf-8' }, text: async () => '<html>' + 'x'.repeat(900) + '</html>' };
    };
    const pd = await probe.run({ D, fetch: domainFetch, dir: DIR });
    ok('دومين: الافتراضي هو الدومين مش اللوكال', pd.base_url === probe.DEFAULT_BASE && seen.length > 0 && seen.every((u) => u.startsWith(probe.DEFAULT_BASE)), pd.base_url + ' · ' + seen.join(','));
    ok('دومين: مفيش loopback ومع كده ok=1', pd.ok === true && pd.failed.length === 0, JSON.stringify(pd.failed));

    // (ب) degraded مش نجاح — ده اللي كان بيخلّي الكوتة توصل ٨١٫٩ ومحدش يعرف
    const degFetch = async (u) => {
      if (String(u).endsWith('/api/health')) return { status: 200, headers: { get: () => 'application/json' }, text: async () => JSON.stringify({ status: 'degraded', note: 'كوتا الحساب: 81.9 من 102 جيجا' }) };
      if (String(u).endsWith('/api/meta')) return { status: 401, headers: { get: () => 'application/json' }, text: async () => '{}' };
      return { status: 200, headers: { get: () => 'text/html; charset=utf-8' }, text: async () => '<html>' + 'x'.repeat(900) + '</html>' };
    };
    const pg = await probe.run({ D, fetch: degFetch, baseUrl: 'http://x', dir: DIR });
    ok('degraded: مش نجاح', pg.ok === false && pg.failed.includes('http_health') && pg.health_status === 'degraded', JSON.stringify(pg.failed) + ' · ' + pg.health_status);
    ok('degraded: السبب مكتوب في التفاصيل', /degraded/.test(String((pg.checks.filter((c) => c.id === 'http_health')[0] || {}).detail || '')), String((pg.checks.filter((c) => c.id === 'http_health')[0] || {}).detail || ''));

    // (ج) ٥ نداءات ورا بعض في حالة degraded → تنبيه واحد بس
    try { fs.unlinkSync(path.join(DIR, 'monitor-state.json')); } catch (e) { /* أول مرة */ }
    D.wipeTable('ops_alerts', { reason: 'monitor test' }); D.wipeTable('ops_incidents', { reason: 'monitor test' });
    const sentD = [];
    const degAll = async (url, o) => { if (String(url).includes('api.telegram.org')) { sentD.push(JSON.parse(o.body)); return { status: 200, json: async () => ({ ok: true }) }; } return degFetch(url); };
    const degTicks = [];
    for (let i = 0; i < 5; i++) degTicks.push(await monitor.tick({ D, probe: { D, fetch: degAll, baseUrl: 'http://x', dir: DIR }, alert: { env, fetch: degAll } }));
    ok('تحوّل: ٥ فحوصات متعثرة = تنبيه واحد', sentD.length === 1, String(sentD.length));
    ok('تحوّل: نص التنبيه بيقول متعثرة مش «واقع»', /متعثرة/.test(String(sentD[0] && sentD[0].text)) && !/الموقع واقف/.test(String(sentD[0] && sentD[0].text)), String(sentD[0] && sentD[0].text).slice(0, 120));
    ok('تحوّل: حادثة واحدة مش خمسة', incidents.list(D, 'open').length === 1, String(incidents.list(D, 'open').length));
    ok('تحوّل: التنبيه لسه مفتوح (مفيش رجوع لسه)', alerts.openAlerts(D).filter((x) => /^monitor:/.test(x.key)).length === 1, JSON.stringify(alerts.openAlerts(D).map((x) => x.key)));
    ok('جاهزية: الخدمة المتعثرة مش بتتحسب توقف', D.db.prepare('SELECT count(*) c FROM monitor_samples WHERE ok=1').get().c >= 5, String(D.db.prepare('SELECT count(*) c FROM monitor_samples WHERE ok=1').get().c));

    // (د) رجوع الحالة لـok بيمسح التنبيه — وإلا يبقى تنبيه معلّق للأبد
    const okAll = async (url, o) => { if (String(url).includes('api.telegram.org')) { sentD.push(JSON.parse(o.body)); return { status: 200, json: async () => ({ ok: true }) }; } return goodFetch(url); };
    await monitor.tick({ D, probe: { D, fetch: okAll, baseUrl: 'http://x', dir: DIR }, alert: { env, fetch: okAll } });
    const rec = await monitor.tick({ D, probe: { D, fetch: okAll, baseUrl: 'http://x', dir: DIR }, alert: { env, fetch: okAll } });
    ok('رجوع: التنبيه اتقفل', alerts.openAlerts(D).filter((x) => /^monitor:/.test(x.key)).length === 0, JSON.stringify(alerts.openAlerts(D).map((x) => x.key)));
    ok('رجوع: رسالة الرجوع اتبعت مرة واحدة', rec.transition === 'ok' && /رجع سليم/.test(String(sentD[sentD.length - 1] && sentD[sentD.length - 1].text)), String(sentD[sentD.length - 1] && sentD[sentD.length - 1].text).slice(0, 80));
    ok('رجوع: مفيش حادثة مفتوحة', incidents.list(D, 'open').length === 0, String(incidents.list(D, 'open').length));

    // (ه) وقت التعثر رقم منفصل جنب الجاهزية (قرار main: التعثر مايتخصمش من التوقف)
    D.wipeTable('monitor_samples', { reason: 'monitor test' });
    try { fs.unlinkSync(path.join(DIR, 'monitor-state.json')); } catch (e) { /* أول مرة */ }
    for (let i = 0; i < 5; i++) await monitor.tick({ D, probe: { D, fetch: degAll, baseUrl: 'http://x', dir: DIR }, alert: { env, fetch: degAll } });
    const av = uptime.availability(D, { days: 1, now: Date.now() + 1000 });
    ok('تعثر: الجاهزية ١٠٠٪ والموقع بيرد', av.uptime_pct_raw === 100 && av.down_minutes === 0, JSON.stringify({ up: av.uptime_pct_raw, down: av.down_minutes }));
    ok('تعثر: وقت التعثر متسجل كرقم منفصل', av.degraded_pct > 50 && av.degraded_minutes !== null, JSON.stringify({ pct: av.degraded_pct, min: av.degraded_minutes }));

    // (و) الحوادث القديمة الكدّابة: تتقفل بسبب صريح، مش «إغلاق تلقائي» غامض
    D.wipeTable('ops_incidents', { reason: 'monitor test' });
    try { fs.unlinkSync(path.join(DIR, 'monitor-state.json')); } catch (e) { /* أول مرة */ }
    const oldInc = incidents.open(D, { title: 'عطل: فحص الصحة · صفحة الدخول · حماية الـAPI', failed: ['http_health', 'http_page', 'http_api_guard'], at: '2026-12-19T09:00:00Z', severity: 'critical' });
    const okOne = async (url, o) => { if (String(url).includes('api.telegram.org')) return { status: 200, json: async () => ({ ok: true }) }; return goodFetch(url); };
    const rl = await monitor.tick({ D, probe: { D, fetch: okOne, baseUrl: 'http://x', dir: DIR }, alert: { env, fetch: okOne } });
    const closed = incidents.list(D).filter((x) => x.id === oldInc.id)[0] || {};
    ok('قديمة: اتقفلت تلقائي', rl.resolved >= 1 && closed.status === 'resolved', JSON.stringify({ resolved: rl.resolved, st: closed.status }));
    ok('قديمة: سبب الإغلاق بيقول إنها كانت فحص loopback غلط', /loopback/.test(String(closed.note || '')), String(closed.note || '').slice(0, 140));
  }
})());

// 2026-12-19 (أمر main): تنضيف متزامن قبل الخروج — setTimeout كان بينافس الخروج ويسيب الأطلال.
function finish() {
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { /* مفيش */ }
  if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); process.exit(1); }
  console.log('✓ ' + pass + ' فحص ناجح — monitor (بند ٣٨٨)');
  process.exit(0);
}
// كل الأقسام الـasync بتتستنى قبل الحكم — مفيش خروج قبل ما الفحوصات تخلص
Promise.all(pending).then(finish).catch((e) => { fails.push('استثناء في التيست: ' + String((e && e.stack) || e).slice(0, 400)); finish(); });
