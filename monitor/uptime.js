'use strict';
// monitor/uptime.js — قياس الجاهزية (بند 388: ٩٩٫٥٪).
// العيّنة بتتسجل كل فحص، والجاهزية بتتحسب من الوقت المغطى بالعينات فعلًا (مش من التقويم)،
// وأي فراغ بين عينتين أطول من ٥ دقايق بيتحسب ٥ دقايق بس — الفراغ مش بيتحسب وقت شغل.
const TARGET_PCT = 99.5;
const SAMPLE_CAP_MS = 5 * 60 * 1000;   // أقصى وزن لعينة واحدة
const KEEP_DAYS = 90;
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;

function ensure(D) {
  D.db.exec('CREATE TABLE IF NOT EXISTS monitor_samples (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, ok INTEGER NOT NULL, failed TEXT, ms INTEGER, degraded INTEGER NOT NULL DEFAULT 0)');
  // ٢٢ ديسمبر: عمود التعثر — الجاهزية = «بيرد ولا لأ»، والتعثر رقم منفصل جنبها (قرار main).
  try {
    const cols = D.db.prepare("SELECT name FROM pragma_table_info('monitor_samples')").all().map((r) => r.name);
    if (cols.indexOf('degraded') < 0) D.db.exec('ALTER TABLE monitor_samples ADD COLUMN degraded INTEGER NOT NULL DEFAULT 0');
  } catch (e) { /* قاعدة قديمة: العمود بيتضاف أول مرة */ }
  D.db.exec('CREATE INDEX IF NOT EXISTS monitor_samples_at ON monitor_samples(at)');
}

function record(D, sample) {
  ensure(D);
  const at = sample.at || new Date().toISOString();
  D.db.prepare('INSERT INTO monitor_samples(at, ok, failed, ms, degraded) VALUES(?,?,?,?,?)')
    .run(at, sample.ok ? 1 : 0, String((sample.failed || []).join(',')).slice(0, 300), Number(sample.ms || 0) || 0, sample.degraded ? 1 : 0);
  try { D.db.prepare('DELETE FROM monitor_samples WHERE at < ?').run(new Date(Date.now() - KEEP_DAYS * 864e5).toISOString()); } catch (e) { /* التنضيف اختياري */ }
  return { at };
}

// الجاهزية على مدى أيام: العينات هي الأساس، والميزانية = 0.5% من أيام النافذة
function availability(D, opts) {
  const o = opts || {};
  ensure(D);
  const days = Number(o.days || 30);
  const now = Number(o.now || Date.now());
  const window_minutes = days * 24 * 60;
  const budget_minutes = window_minutes * ((100 - TARGET_PCT) / 100);
  const from = new Date(now - days * 864e5).toISOString();
  const rows = D.db.prepare('SELECT at, ok, failed, degraded FROM monitor_samples WHERE at >= ? ORDER BY at').all(from);
  const base = {
    days, target_pct: TARGET_PCT, window_minutes,
    budget_minutes: r1(budget_minutes),
    samples: rows.length,
    last_sample_at: rows.length ? rows[rows.length - 1].at : null,
  };
  if (!rows.length) return Object.assign(base, { covered_minutes: 0, down_minutes: null, degraded_minutes: null, degraded_pct: null, uptime_pct: null, remaining_minutes: null, status: 'insufficient', why: 'مفيش عينات لسه' });

  let covered = 0, down = 0, degr = 0;
  for (let i = 0; i < rows.length; i++) {
    const t = Date.parse(rows[i].at);
    const next = i + 1 < rows.length ? Date.parse(rows[i + 1].at) : now;
    const w = Math.min(Math.max(next - t, 0), SAMPLE_CAP_MS);
    covered += w;
    if (!rows[i].ok) down += w;
    if (rows[i].degraded) degr += w;   // وقت التعثر: الموقع بيرد بس فيه فحص فاشل — مش توقف
  }
  const covered_minutes = covered / 60000;
  const down_minutes = down / 60000;
  let uptime_pct = covered > 0 ? r2(100 - (down / covered) * 100) : null;
  const remaining = budget_minutes - down_minutes;
  const covered_ratio = window_minutes > 0 ? covered_minutes / window_minutes : 0;

  // 2026-12-18: رقم الجاهزية ما بيطلعش على تغطية ناقصة — زي شريط الحالة: «مش متاح» مش صفر ولا ١٠٠.
  const raw_pct = uptime_pct;
  let status = 'ok', why = null;
  if (covered_ratio < 0.5) { status = 'insufficient'; uptime_pct = null; why = 'العينات بتغطي ' + r1(covered_ratio * 100) + '% من النافذة بس — الرقم مش حكم'; }
  else if (uptime_pct != null && uptime_pct < TARGET_PCT) { status = 'breach'; why = 'الجاهزية ' + uptime_pct + '% أقل من ' + TARGET_PCT + '%'; }
  else if (remaining < budget_minutes * 0.25) { status = 'at_risk'; why = 'فضل من ميزانية التوقف ' + r1(Math.max(remaining, 0)) + ' دقيقة بس'; }

  return Object.assign(base, {
    covered_minutes: r1(covered_minutes),
    covered_ratio_pct: r1(covered_ratio * 100),
    down_minutes: r1(down_minutes),
    degraded_minutes: r1(degr / 60000),
    degraded_pct: covered > 0 ? r2((degr / covered) * 100) : null,
    uptime_pct,
    uptime_pct_raw: raw_pct,
    remaining_minutes: r1(remaining),
    status, why,
  });
}

// ميزانية التوقف المسموحة في أي نافذة (بالدقايق) — ٣٠ يوم = ٢١٦ دقيقة
function budgetMinutes(days) { return r1(Number(days || 30) * 24 * 60 * ((100 - TARGET_PCT) / 100)); }

module.exports = { ensure, record, availability, budgetMinutes, TARGET_PCT, SAMPLE_CAP_MS, KEEP_DAYS };
