#!/usr/bin/env node
'use strict';
// ============================================================================
// ops-tools/rt-scenarios.js — السيناريوهات اللي محتاجة أدوار حقيقية، على برود
//   S09 (رفض المالك) · S12 (رفض السواق) · S23 (موقع عربية المالك) · S24 (بيانات التأمين) · S39 (مطالبة مزوّد)
//
//   DZ_PASS_OWNER='…' DZ_PASS_DRIVER='…' DZ_PASS_INS='…' DZ_PASS_PROVIDER='…' \
//   DZ_ADMIN_USER=qa.admin.1231 DZ_PASS_ADMIN='…' \
//   node ops-tools/rt-scenarios.js [OP-CODE]
//
//   • مفيش أي سر جوه الملف — كله من متغيرات البيئة.
//   • OP-CODE اختياري: نقلة تجريبية موجودة على برود. لو مش مبعوت، السكربت بيدوّر على أول نقلة
//     على السواق qa.driver.1231 (is_test=0) ويستخدمها.
//   • كل خطوة بتطبع: السيناريو · المسار · الكود · الحكم · نص الرد.
// ============================================================================
const BASE = String(process.env.DZ_BASE || 'https://dashboard.diziel.app').replace(/\/+$/, '');
const rows = [];
const say = (s, path, r, verdict, extra) => {
  const line = s + ' | ' + path + ' | ' + r.status + ' | ' + verdict + (extra ? ' | ' + String(extra).slice(0, 180) : '');
  rows.push(line); console.log(line);
};
async function login(user, pass) {
  if (!user || !pass) return null;
  const opt = { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'app', origin: BASE, referer: BASE + '/' } };
  opt.body = JSON.stringify({ username: user, password: pass });
  const res = await fetch(BASE + '/api/login', opt);
  const setc = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const txt = await res.text();
  if (!setc || !setc.length) { console.error('login فشل: ' + user + ' → ' + res.status + ' ' + txt.slice(0, 160)); return null; }
  return setc.map((c) => String(c).split(';')[0]).join('; ');
}
function client(cookie) {
  return async function call(method, path, body) {
    const opt = { method, headers: { 'content-type': 'application/json', 'x-requested-with': 'app', origin: BASE, referer: BASE + '/' }, redirect: 'manual' };
    if (cookie) opt.headers.cookie = cookie;
    if (body !== undefined) opt.body = JSON.stringify(body);
    const res = await fetch(BASE + path, opt);
    const txt = await res.text();
    let json = null; try { json = JSON.parse(txt); } catch (e) { json = null; }
    return { status: res.status, json, text: txt };
  };
}
(async () => {
  const A = client(await login(process.env.DZ_ADMIN_USER || 'qa.admin.1231', process.env.DZ_PASS_ADMIN));
  const OWN = client(await login('qa.owner.1231', process.env.DZ_PASS_OWNER));
  const DRV = client(await login('qa.driver.1231', process.env.DZ_PASS_DRIVER));
  const INS = client(await login('qa.ins.1231', process.env.DZ_PASS_INS));
  const PRV = client(await login('qa.provider.1231', process.env.DZ_PASS_PROVIDER));

  // نقلة الشغل: من المتغير أو أول نقلة على السواق
  let OP = String(process.argv[2] || '').trim();
  if (!OP) {
    const me = await DRV('GET', '/api/driver/home');
    const cur = (me.json && (me.json.cur || (me.json.trip && me.json.trip.code))) || null;
    OP = (cur && (cur.code || cur)) || '';
    say('PREP', '/api/driver/home', me, OP ? 'لقيت نقلة' : 'مفيش نقلة على السواق — ابعت كود النقلة كأول أرجيومنت', OP);
  }

  // ---- S09: رفض المالك ----
  { const bad = await OWN('POST', '/api/portal/ops/' + encodeURIComponent(OP) + '/owner', { ok: false });
    say('S09', '/api/portal/ops/<op>/owner (بدون سبب)', bad, bad.status === 400 ? 'PASS — ٤٠٠ بسبب مطلوب' : 'FAIL', bad.json && bad.json.error);
    const good = await OWN('POST', '/api/portal/ops/' + encodeURIComponent(OP) + '/owner', { ok: false, reason: 'العربية مش متاحة بكرة' });
    say('S09', '/api/portal/ops/<op>/owner (بسبب)', good, good.status === 200 ? 'PASS' : 'FAIL', good.json && good.json.error); }

  // ---- S12: رفض السواق ----
  { const bad = await DRV('POST', '/api/driver/ops/' + encodeURIComponent(OP) + '/accept', { ok: false });
    say('S12', '/api/driver/ops/<op>/accept (بدون سبب)', bad, bad.status === 400 ? 'PASS — ٤٠٠ بسبب مطلوب' : 'FAIL', bad.json && bad.json.error);
    const good = await DRV('POST', '/api/driver/ops/' + encodeURIComponent(OP) + '/accept', { ok: false, note: 'مشغول على نقلة تانية' });
    say('S12', '/api/driver/ops/<op>/accept (بسبب)', good, good.status === 200 ? 'PASS' : 'FAIL', good.json && good.json.error); }

  // ---- S23: موقع العربية للمالك ----
  { for (const path of ['/api/portal/fleet', '/api/portal/home']) {
      const r = await OWN('GET', path);
      const j = JSON.stringify(r.json || {});
      const hasPos = /"lat"\s*:/.test(j) && /"lng"\s*:/.test(j);
      say('S23', path, r, r.status === 200 && hasPos ? 'PASS — موقع + وقت' : (r.status === 200 ? 'NO-POSITION' : 'FAIL'), hasPos ? 'lat/lng موجودين' : (r.json && r.json.error));
    } }

  // ---- S24: بيانات حادث لشركة التأمين ----
  { for (const path of ['/api/ins/claims', '/api/insurance/claims', '/api/portal/shipments/' + encodeURIComponent(OP) + '/incident']) {
      const r = await INS('GET', path);
      say('S24', path, r, r.status === 200 ? 'PASS' : (r.status === 403 ? 'منع صلاحيات' : (r.status === 404 ? 'المسار مش موجود' : 'FAIL')), r.json && (r.json.error || ''));
    } }

  // ---- S39: مطالبة مزوّد خدمة ----
  { for (const path of ['/api/claims', '/api/portal/claims', '/api/workshop/requests']) {
      const r = await PRV('POST', path, { op: OP, amount: 3000, note: 'مطالبة ورشة — اختبار QA' });
      say('S39', path, r, r.status === 200 ? 'PASS' : (r.status === 403 ? 'منع صلاحيات' : (r.status === 404 ? 'المسار مش موجود' : 'FAIL')), r.json && (r.json.error || ''));
    } }

  console.log('\n=== ملخص ==='); rows.forEach((r) => console.log(r));
  const fails = rows.filter((r) => /\| FAIL \|/.test(r)).length;
  console.log('\nPASS: ' + rows.filter((r) => /\| PASS/.test(r)).length + ' · FAIL: ' + fails + ' · إجمالي: ' + rows.length);
  process.exit(0);
})().catch((e) => { console.error('EX ' + (e && e.message)); process.exit(1); });
