'use strict';
// sysstatus.js — شريط حالة النظام: كل رقم بيتحسب لحظة الطلب من مصدره، ومفيش رقم مخزّن.
// 2026-12-17 (أمر main): لو المصدر مش متاح بيرجع null + سبب، والواجهة بتكتب «مش متاح» مش صفر.
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const D = require('./db');

function run(cmd, args, ms) {
  try { return String(cp.execFileSync(cmd, args, { cwd: __dirname, timeout: ms || 4000, encoding: 'utf8' }) || '').trim(); }
  catch (e) { return null; }
}

function git() {
  const local = run('git', ['rev-parse', 'HEAD'], 3000);
  if (!local) return { local: null, remote: null, equal: null, why: 'مش قادر أقرا كوميت الشجرة' };
  let remote = null, why = null;
  const rem = (run('git', ['remote'], 2000) || '').split('\n').filter(Boolean);
  const name = rem.includes('bk') ? 'bk' : rem[0];
  let branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], 2000);
  if (name) {
    const MIRROR = 'prod-live-20261217';   // الفرع اللي كل الرفعات بتروحه — هو مرآة برود
    let out = run('git', ['ls-remote', name, 'refs/heads/' + MIRROR], 6000);
    if (out) branch = MIRROR; else out = run('git', ['ls-remote', name, 'refs/heads/' + branch], 6000);
    if (out) remote = (out.split(/\s+/)[0] || null); else why = 'الريموت مش متاح دلوقتي';
  } else why = 'مفيش ريموت مضبوط';
  return { local, remote, equal: remote ? local === remote : null, branch, why };
}

function services() {
  const out = []; const now = new Date().toISOString();
  try { const r = D.db.prepare('SELECT count(*) n FROM sqlite_master WHERE type=?').get('table'); out.push({ name: 'قاعدة البيانات', ok: true, note: r.n + ' جدول', at: now }); }
  catch (e) { out.push({ name: 'قاعدة البيانات', ok: false, note: String(e && e.message || e).slice(0, 120), at: now }); }
  try {
    const q = JSON.parse(fs.readFileSync(path.join(D.DATA_DIR, 'quota-state.json'), 'utf8'));
    const used = +(q.used != null ? q.used : (q.used_gb != null ? q.used_gb : 0));
    out.push({ name: 'كوتة الحساب', ok: used < 92, note: used.toFixed(1) + ' من 102 جيجا', at: q.at ? new Date(q.at).toISOString() : null });
  } catch (e) { out.push({ name: 'كوتة الحساب', ok: null, note: 'مش متاح', at: null }); }
  try {
    const lines = fs.readFileSync(path.join(D.DATA_DIR, 'startup.log'), 'utf8').trim().split('\n');
    const last = JSON.parse(lines[lines.length - 1]);
    out.push({ name: 'آخر إقلاع للتطبيق', ok: true, note: 'pid ' + last.pid, at: last.at });
  } catch (e) { out.push({ name: 'آخر إقلاع للتطبيق', ok: null, note: 'مش متاح', at: null }); }
  try {
    const r = D.db.prepare('SELECT last_ok, last_success_at FROM backup_auto WHERE id=1').get() || {};
    out.push({ name: 'النسخة الليلية', ok: r.last_ok == null ? null : !!r.last_ok, note: r.last_success_at ? ('آخر نجاح ' + r.last_success_at) : 'مفيش نجاح مسجّل', at: r.last_success_at || null });
  } catch (e) { out.push({ name: 'النسخة الليلية', ok: null, note: 'مش متاح', at: null }); }
  return out;
}

function evidencePending() {   // 2026-12-17 (أمر main): عدّاد من audit_verdicts — ولو المزامنة فشلت أو ما اتعملتش بيقول «مش متاح»، مش رقم قديم.
  try {
    const has = D.db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name='audit_verdicts'").get().n;
    if (!has) return { count: null, why: 'المصدر تاب أحكام التدقيق — الجدول مش موجود في القاعدة' };
    const st = D.db.prepare('SELECT last_ok_at, last_fail_at, rows FROM audit_sync WHERE id=1').get();
    if (!st || !st.last_ok_at) return { count: null, why: 'مفيش مزامنة ناجحة للشيت لحد الآن' };
    const failNewer = st.last_fail_at && String(st.last_fail_at) > String(st.last_ok_at);
    const n = D.db.prepare("SELECT count(*) n FROM audit_verdicts WHERE (verdict LIKE '%مبني%' OR verdict IN ('مؤكد','مؤكد من قاعدة برود','مؤكد مش مطبق')) AND (shot_ref IS NULL OR trim(shot_ref)='')").get().n;
    if (failNewer) return { count: null, why: 'آخر مزامنة فاشلة من ' + st.last_fail_at + ' — آخر نجاح ' + st.last_ok_at, stale: true, last_ok_at: st.last_ok_at };
    const ageH = (Date.now() - Date.parse(st.last_ok_at)) / 36e5;   // أمر main: مفيش رقم قديم — أقدم من ٦ ساعات = مش متاح
    if (!(ageH < 6)) return { count: null, why: 'آخر مزامنة ناجحة من ' + st.last_ok_at + ' — قديمة (' + Math.round(ageH) + ' ساعة)', stale: true, last_ok_at: st.last_ok_at };
    return { count: n, why: null, last_ok_at: st.last_ok_at, rows: st.rows };
  } catch (e) { return { count: null, why: 'مش متاح: ' + String(e && e.message || e).slice(0, 100) }; }
}
function testBackup() {
  const dm = __dirname.match(/^(\/home\/[^/]+\/domains\/[^/]+)\//);
  const p = process.env.TEST_DATA_DIR || (dm ? path.join(dm[1], '..', 'test.diziel.app', 'ops-data') : '');
  try {
    const st = JSON.parse(fs.readFileSync(path.join(p, 'served-db-copy.state.json'), 'utf8'));
    return { ok: true, day: st.day || null, file: st.file || null, at: st.at || null, bytes: st.gz || null, integrity: st.integrity || null, why: null };
  } catch (e) { return { ok: null, why: 'مفيش ملف حالة للنسخة اليومية على التست' }; }
}

function strip() { return { at: new Date().toISOString(), git: git(), services: services(), evidence: evidencePending(), test_backup: testBackup() }; }
module.exports = { strip };
