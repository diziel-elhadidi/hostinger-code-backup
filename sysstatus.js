'use strict';
// sysstatus.js — شريط حالة النظام: كل رقم يُحسب لحظة الطلب من مصدره، ولا رقم مخزَّن.
// 2026-12-17 (أمر main): إن لم يكن المصدر متاحًا يرجع null + سبب، والواجهة تكتب «غير متاح» لا صفر.
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const D = require('./db');

function run(cmd, args, ms) {
  try { return String(cp.execFileSync(cmd, args, { cwd: __dirname, timeout: ms || 4000, encoding: 'utf8' }) || '').trim(); }
  catch (e) { return null; }
}

function git() {
  // 2026-12-19 (قرار main): الكوميت المعروض = الكوميت اللي اتنشر فعلًا (deployed.json)، مش git rev-parse لشجرة واقفة.
  try { const dp = require('./deployed').read(D);
    if (dp.commit) return { local: dp.commit, remote: dp.commit, equal: !!dp.ok, branch: 'deployed', why: dp.why || null, deployed: { at: dp.at, pid: dp.pid, files: (dp.files || []).length, live: !!dp.live } };
    return { local: null, remote: null, equal: false, branch: 'deployed', why: dp.why, deployed: null };
  } catch (e) {}
  const local = run('git', ['rev-parse', 'HEAD'], 3000);
  if (!local) return { local: null, remote: null, equal: null, why: 'تعذّرت قراءة كوميت الشجرة' };
  let remote = null, why = null;
  const rem = (run('git', ['remote'], 2000) || '').split('\n').filter(Boolean);
  const name = rem.includes('bk') ? 'bk' : rem[0];
  let branch = run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], 2000);
  if (name) {
    // 2026-12-19 (عيب: الشاشة بتعرض SHA غلط): كانت بتقارن مع فرع مرآة قديم «prod-live-20261217» مش مع فرع الرفع الفعلي،
    // فكانت بتقول «مختلفين» والجيت مطابق. الصح: الفرع الحالي (اللي الرفعات بتروح عليه) وبعده المرآة كاحتياطي.
    let out = run('git', ['ls-remote', name, 'refs/heads/' + branch], 6000);
    if (!out) { const MIRROR = 'prod-live-20261217'; out = run('git', ['ls-remote', name, 'refs/heads/' + MIRROR], 6000); if (out) branch = MIRROR; }
    if (out) remote = (out.split(/\s+/)[0] || null); else why = 'الريموت غير متاح الآن';
  } else why = 'لا ريموت مضبوط';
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
  } catch (e) { out.push({ name: 'كوتة الحساب', ok: null, note: 'غير متاح', at: null }); }
  try {
    const lines = fs.readFileSync(path.join(D.DATA_DIR, 'startup.log'), 'utf8').trim().split('\n');
    const last = JSON.parse(lines[lines.length - 1]);
    out.push({ name: 'آخر إقلاع للتطبيق', ok: true, note: 'pid ' + last.pid, at: last.at });
  } catch (e) { out.push({ name: 'آخر إقلاع للتطبيق', ok: null, note: 'غير متاح', at: null }); }
  try {
    const r = D.db.prepare('SELECT last_ok, last_success_at FROM backup_auto WHERE id=1').get() || {};
    out.push({ name: 'النسخة الليلية', ok: r.last_ok == null ? null : !!r.last_ok, note: r.last_success_at ? ('آخر نجاح ' + r.last_success_at) : 'لا نجاح مسجل', at: r.last_success_at || null });
  } catch (e) { out.push({ name: 'النسخة الليلية', ok: null, note: 'غير متاح', at: null }); }
  return out;
}

function evidencePending() {   // function evidencePending() {   // 2026-12-17 (أمر main): عدّاد من audit_verdicts — ولو فشلت المزامنة أو لم تُعمل يقول «غير متاح»، لا رقم قديم.
  try {
    const has = D.db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name='audit_verdicts'").get().n;
    if (!has) return { count: null, why: 'المصدر تاب أحكام التدقيق — الجدول غير موجود في القاعدة' };
    const st = D.db.prepare('SELECT last_ok_at, last_fail_at, rows FROM audit_sync WHERE id=1').get();
    if (!st || !st.last_ok_at) return { count: null, why: 'لا مزامنة ناجحة للشيت حتى الآن' };
    const failNewer = st.last_fail_at && String(st.last_fail_at) > String(st.last_ok_at);
    const n = D.db.prepare("SELECT count(*) n FROM audit_verdicts WHERE (verdict LIKE '%مبني%' OR verdict IN ('مؤكد','مؤكد من قاعدة برود','مؤكد مش مطبق')) AND (shot_ref IS NULL OR trim(shot_ref)='')").get().n;
    if (failNewer) return { count: null, why: 'آخر مزامنة فاشلة من ' + st.last_fail_at + ' — آخر نجاح ' + st.last_ok_at, stale: true, last_ok_at: st.last_ok_at };
    const ageH = (Date.now() - Date.parse(st.last_ok_at)) / 36e5;   //     const ageH = (Date.now() - Date.parse(st.last_ok_at)) / 36e5;   // أمر main: لا رقم قديم — أقدم من ٦ ساعات = غير متاح
    if (!(ageH < 6)) return { count: null, why: 'آخر مزامنة ناجحة من ' + st.last_ok_at + ' — قديمة (' + Math.round(ageH) + ' ساعة)', stale: true, last_ok_at: st.last_ok_at };
    return { count: n, why: null, last_ok_at: st.last_ok_at, rows: st.rows };
  } catch (e) { return { count: null, why: 'غير متاح: ' + String(e && e.message || e).slice(0, 100) }; }
}
function testBackup() {
  const dm = __dirname.match(/^(\/home\/[^/]+\/domains\/[^/]+)\//);
  const p = process.env.TEST_DATA_DIR || (dm ? path.join(dm[1], '..', 'test.diziel.app', 'ops-data') : '');
  try {
    const st = JSON.parse(fs.readFileSync(path.join(p, 'served-db-copy.state.json'), 'utf8'));
    return { ok: true, day: st.day || null, file: st.file || null, at: st.at || null, bytes: st.gz || null, integrity: st.integrity || null, why: null };
  } catch (e) { return { ok: null, why: 'لا ملف حالة للنسخة اليومية على التست' }; }
}

function strip() { return { at: new Date().toISOString(), git: git(), services: services(), evidence: evidencePending(), test_backup: testBackup() }; }
module.exports = { strip };
