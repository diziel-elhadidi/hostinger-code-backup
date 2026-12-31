'use strict';
// ============================================================================
// scripts/qa-truck-licenses.js — QA-TRUCKS-NO-LICENSE
//   عربيات الفحص (QA2-TRK-*) رخصها وتأمينها غير مسجّلة، فمفيش عربية فحص جاهزة للإسناد.
//   السكربت ده بيسجّل بيانات الرخصة والتأمين على عربيات الفحص **عن طريق الـAPI** بحساب QA
//   (مفيش كتابة مباشرة في القاعدة)، وبيفحص الأول وبيقوله هيكتب إيه.
//
//   الاستخدام (بيئة التيست أو برود بحساب QA):
//     BASE=https://test.diziel.app QA_USER=qa QA_PASS=... node scripts/qa-truck-licenses.js --check
//     BASE=https://test.diziel.app QA_USER=qa QA_PASS=... node scripts/qa-truck-licenses.js --apply
//
//   --check (الافتراضي): يقرا ويسرد الناقص بس، مفيش كتابة.
//   --apply: يكتب الحقول الناقصة على كل عربية فحص، ويسجل سبب التعديل.
//   المفاتيح: QA_PREFIX (افتراضي QA2-TRK-) · LIC_EXP (افتراضي 2027-12-31) · INS_EXP (افتراضي 2027-12-31)
// ============================================================================
const BASE = String(process.env.BASE || '').replace(/\/$/, '');
const USER = process.env.QA_USER || '';
const PASS = process.env.QA_PASS || '';
const PREFIX = process.env.QA_PREFIX || 'QA2-TRK-';
const LIC_EXP = process.env.LIC_EXP || '2027-12-31';
const INS_EXP = process.env.INS_EXP || '2027-12-31';
const APPLY = process.argv.includes('--apply');

if (!BASE || !USER || !PASS) {
  console.error('لازم BASE و QA_USER و QA_PASS. مثال:\n  BASE=https://test.diziel.app QA_USER=qa QA_PASS=*** node scripts/qa-truck-licenses.js --check');
  process.exit(2);
}

let cookie = '';
async function api(path, opt) {
  opt = opt || {};
  const r = await fetch(BASE + '/api/' + path, {
    method: opt.method || 'GET',
    headers: Object.assign({ 'content-type': 'application/json', 'x-requested-with': 'app', cookie }, opt.headers || {}),
    body: opt.body ? JSON.stringify(opt.body) : undefined
  });
  const set = r.headers.get('set-cookie');
  if (set) cookie = set.split(',').map((c) => c.split(';')[0]).join('; ');
  let j = null; const txt = await r.text();
  try { j = JSON.parse(txt); } catch (e) { j = { raw: txt.slice(0, 200) }; }
  if (!r.ok && opt.throwOnFail !== false) { const e = new Error('HTTP ' + r.status + ' ' + path + ' — ' + JSON.stringify(j).slice(0, 200)); e.status = r.status; throw e; }
  return { status: r.status, json: j };
}

// الحقول اللي بوابة التوثيق بتطلبها للعربية
const FIELDS = {
  license_start: '2026-01-01',
  license_exp: LIC_EXP,
  head_exp: LIC_EXP,
  insurance_exp: INS_EXP,
  insurance_company: 'شركة تأمين — بيانات فحص',
  insurance_policy_no: null   // بيتولد لكل عربية
};

(async () => {
  await api('login', { method: 'POST', body: { username: USER, password: PASS } });
  const list = await api('trucks');
  const rows = (list.json && (list.json.rows || list.json)) || [];
  const qa = rows.filter((t) => String(t.code || '').toUpperCase().startsWith(PREFIX.toUpperCase()));
  if (!qa.length) { console.log('مفيش عربيات بكود يبدأ بـ' + PREFIX + ' — مفيش حاجة تتكتب.'); process.exit(0); }
  let need = 0, wrote = 0, failed = 0;
  for (const t of qa) {
    const missing = [];
    if (!String(t.license_exp || '').trim()) missing.push('license_exp');
    if (!String(t.license_start || '').trim()) missing.push('license_start');
    if (!String(t.head_exp || '').trim()) missing.push('head_exp');
    if (!String(t.insurance_exp || '').trim()) missing.push('insurance_exp');
    if (!String(t.insurance_policy_no || '').trim()) missing.push('insurance_policy_no');
    if (!missing.length) { console.log('✓ ' + t.code + ' — بياناتها كاملة'); continue; }
    need++;
    console.log((APPLY ? '→ ' : '• ') + t.code + ' — ناقص: ' + missing.join('، '));
    if (!APPLY) continue;
    const body = {};
    for (const k of missing) body[k] = FIELDS[k] != null ? FIELDS[k] : ('QA-' + String(t.code || '').replace(/[^A-Za-z0-9]/g, '') + '-' + LIC_EXP.slice(0, 4));
    body.reason = 'QA-TRUCKS-NO-LICENSE: تسجيل رخصة/تأمين عربية فحص';
    try { await api('trucks/' + encodeURIComponent(t.code), { method: 'PUT', body }); wrote++; console.log('  ✓ اتكتب'); }
    catch (e) { failed++; console.log('  ✗ ' + e.message); }
  }
  console.log('\nعربيات فحص: ' + qa.length + ' · ناقصة: ' + need + (APPLY ? ' · اتكتبت: ' + wrote + ' · فشلت: ' + failed : ' (وضع فحص — استخدم --apply للكتابة)'));
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('فشل: ' + String((e && e.message) || e)); process.exit(1); });
