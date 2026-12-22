'use strict';
// monitor/probe.js — فحص جاهزية من جوّه السيرفر (بند 388).
// كل فحص لوحده بيرجع { id, ok, ms, detail }، و ok=null معناها «مش متاح» مش فشل.
// الفحص ما بيلمسش بيانات حقيقية: كتابة الفحص في جدول مؤقت (monitor_probe) بيتكتب ويتقرأ ويتمسح.
//
// ٢٢ ديسمبر (عيب مقيس): الفحص كان بيضرب http://127.0.0.1:<PORT> — وعلى LiteSpeed التطبيق
// مش بيسمع TCP خالص، فالفحوص التلاتة (http_health · http_page · http_api_guard) كانت
// بترجع فشل دايمًا: ٣٧٢ عيّنة في يوم كلها ok=0، وحادثتين مفتوحتين بيقولوا «الموقع واقع» وهو سليم.
// الإصلاح: بنضرب الدومين الحقيقي (نفس اللي المستخدم بيفتحه)، والـloopback بقى استثناء صريح
// (MONITOR_BASE_URL=http://127.0.0.1:PORT) لو حد شغّله على جهاز بيسمع TCP.
//
// وعيب تاني: «degraded» كان بيتعدّى كأنه سليم، فالكوتة وصلت ٨١٫٩/١٠٢ ومحدش عرف.
// دلوقتي النجاح = status 200 و status === 'ok' بس. أي حاجة تانية = فشل بيتسجل.
const DEFAULT_BASE = 'https://dashboard.diziel.app';

function baseUrl(o) {
  const e = (o && o.env) || process.env;
  const b = String((o && o.baseUrl) || e.MONITOR_BASE_URL || DEFAULT_BASE);
  return b.replace(/\/+$/, '');
}
const fs = require('node:fs');
const path = require('node:path');

const LABELS = {
  db_read: 'قراءة القاعدة',
  db_write: 'كتابة القاعدة',
  http_health: 'فحص الصحة /api/health',
  http_page: 'صفحة الدخول',
  http_api_guard: 'حماية الـAPI (بدون جلسة)',
  backup_fresh: 'النسخة الليلية',
  quota: 'كوتة الحساب',
};
const ORDER = Object.keys(LABELS);

const BACKUP_STALE_H = 26;   // نفس حد nightly.js (قرار المالك 51928975)
const QUOTA_DOWN_GB = 92;    // نفس حد health.js

function ms(fn) {
  const t = Date.now();
  try { return Object.assign({ ok: true, ms: Date.now() - t }, fn() || {}); }
  catch (e) { return { ok: false, ms: Date.now() - t, detail: String((e && e.message) || e).slice(0, 200) }; }
}

async function fetchWithTimeout(f, url, timeoutMs) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs || 5000);
  try { return await f(url, { signal: ctl.signal, headers: { accept: 'application/json,text/html' }, redirect: 'manual' }); }
  finally { clearTimeout(t); }
}

// opts: { D, dir, baseUrl, fetch, now }
async function run(opts) {
  const o = opts || {};
  const D = o.D || require('../db');
  const dir = o.dir || D.DATA_DIR;
  const base = baseUrl(o);
  const f = o.fetch || global.fetch;
  const started = Date.now();
  const checks = [];

  checks.push(Object.assign({ id: 'db_read' }, ms(() => {
    const n = D.db.prepare('SELECT count(*) AS c FROM users').get().c;
    if (!(n > 0)) throw new Error('مفيش مستخدمين في القاعدة');
    return { detail: n + ' مستخدم' };
  })));

  checks.push(Object.assign({ id: 'db_write' }, ms(() => {
    D.db.exec('CREATE TABLE IF NOT EXISTS monitor_probe (id INTEGER PRIMARY KEY CHECK (id = 1), at TEXT)');
    const at = new Date().toISOString();
    D.db.prepare('INSERT INTO monitor_probe(id, at) VALUES(1, ?) ON CONFLICT(id) DO UPDATE SET at = excluded.at').run(at);
    const back = D.db.prepare('SELECT at FROM monitor_probe WHERE id = 1').get();
    if (!back || back.at !== at) throw new Error('الكتابة ما رجعتش زي ما اتكتبت');
    return { detail: 'كتابة وقراءة سليمة' };
  })));

  // --- HTTP: السيرفر بيردّ فعلًا، والصفحة بتتخدم، والحماية شغالة
  if (typeof f === 'function') {
    const t0 = Date.now();
    try {
      const r = await fetchWithTimeout(f, base + '/api/health', 5000);
      const body = await r.text();
      let j = null; try { j = JSON.parse(body); } catch (e) { /* مش JSON */ }
      const st = j && j.status;
      // النجاح = ok بس. degraded معناه خدمة متعثرة (كوتة/نسخة/ذاكرة) — لازم تنبيه، مش صمت.
      const okStatus = r.status === 200 && st === 'ok';
      const detail = okStatus ? ('الحالة ' + st)
        : (st === 'degraded' ? ('الحالة degraded — خدمة متعثرة' + (j && j.note ? ' (' + String(j.note).slice(0, 90) + ')' : ''))
          : ('HTTP ' + r.status + ' / ' + String(st || body.slice(0, 80))));
      checks.push({ id: 'http_health', ok: okStatus, ms: Date.now() - t0, status: r.status, health_status: st || null, detail });
    } catch (e) {
      checks.push({ id: 'http_health', ok: false, ms: Date.now() - t0, detail: 'مفيش رد: ' + String((e && e.message) || e).slice(0, 120) });
    }

    const t1 = Date.now();
    try {
      const r = await fetchWithTimeout(f, base + '/', 5000);
      const body = await r.text();
      const ct = String((r.headers && r.headers.get && r.headers.get('content-type')) || '');
      const okPage = r.status === 200 && /html/i.test(ct) && body.length > 500;
      checks.push({ id: 'http_page', ok: okPage, ms: Date.now() - t1, status: r.status, detail: okPage ? 'صفحة الدخول بتتخدم' : ('HTTP ' + r.status + ' · ' + ct.slice(0, 40) + ' · ' + body.length + ' بايت') });
    } catch (e) {
      checks.push({ id: 'http_page', ok: false, ms: Date.now() - t1, detail: 'مفيش رد: ' + String((e && e.message) || e).slice(0, 120) });
    }

    const t2 = Date.now();
    try {
      const r = await fetchWithTimeout(f, base + '/api/meta', 5000);
      const guarded = r.status === 401 || r.status === 403;
      checks.push({ id: 'http_api_guard', ok: guarded, ms: Date.now() - t2, status: r.status, detail: guarded ? ('اترفض صح (' + r.status + ')') : ('رد ' + r.status + ' من غير جلسة — ممكن تسريب') });
    } catch (e) {
      checks.push({ id: 'http_api_guard', ok: false, ms: Date.now() - t2, detail: 'مفيش رد: ' + String((e && e.message) || e).slice(0, 120) });
    }
  }

  checks.push(Object.assign({ id: 'backup_fresh' }, ms(() => {
    const has = D.db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name='backup_auto'").get().n;
    if (!has) return { ok: null, detail: 'جدول النسخة مش موجود' };
    const r = D.db.prepare('SELECT enabled, last_ok, last_note, last_success_at FROM backup_auto WHERE id=1').get();
    if (!r) return { ok: null, detail: 'مفيش سجل نسخة' };
    const ls = r.last_success_at || null;
    if (!ls) return { ok: false, detail: 'مفيش نسخة ناجحة مسجّلة' };
    const ageH = (Date.now() - Date.parse(ls)) / 36e5;
    if (ageH > BACKUP_STALE_H) return { ok: false, detail: 'آخر نسخة ناجحة بقالها ' + Math.round(ageH) + ' ساعة (الحد ' + BACKUP_STALE_H + ')' };
    if (r.last_ok === 0 && r.last_note) return { ok: false, detail: 'آخر محاولة فشلت: ' + String(r.last_note).slice(0, 120) };
    return { detail: 'آخر نسخة ناجحة ' + ls };
  })));

  checks.push(Object.assign({ id: 'quota' }, ms(() => {
    const file = path.join(dir || '.', 'quota-state.json');
    let j = null;
    try { j = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return { ok: null, detail: 'مفيش قياس كوتة' }; }
    const used = Number(j && (j.used != null ? j.used : j.used_gb));
    if (!(used >= 0)) return { ok: null, detail: 'قياس الكوتة غير صالح' };
    const ok = used < QUOTA_DOWN_GB;
    return { ok, detail: used.toFixed(1) + ' من 102 جيجا' };
  })));

  checks.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
  const failed = checks.filter((c) => c.ok === false).map((c) => c.id);
  const _hc = checks.filter((c) => c.id === 'http_health')[0] || {};
  return {
    ok: failed.length === 0,
    at: new Date().toISOString(),
    base_url: base,
    health_status: _hc.health_status || null,
    duration_ms: Date.now() - started,
    checks,
    failed,
    label: (id) => LABELS[id] || id,
  };
}

module.exports = { run, LABELS, ORDER, BACKUP_STALE_H, QUOTA_DOWN_GB, DEFAULT_BASE, baseUrl };
