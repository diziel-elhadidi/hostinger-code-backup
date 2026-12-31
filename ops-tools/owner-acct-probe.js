#!/usr/bin/env node
'use strict';
// ============================================================================
// ops-tools/owner-acct-probe.js — «حساب صرف المالك: محدش سجّل ولا محدش يقدر؟»
//   DZ_ADMIN_USER=qa.admin.1231 DZ_PASS_ADMIN='…' [DZ_PASS_OWNER='…'] node ops-tools/owner-acct-probe.js
//
//   • قراءة بس في الأول (GET) — مفيش أي كتابة قبل ما نعرف الوضع.
//   • بعدها محاولة تسجيل حساب اختباري لمالك QA: owner_code=QA-OWN-01 · bank · QA-1230-TEST
//   • بعدها قراءة تانية: هل الحساب ظهر؟ وبأي حالة (active / needs second approval)؟
//   • بعدها محاولة الموافقة التانية: بالأدمن (المفروض ترفض — اللي سجّل مايعتمدش)، وبحساب المالك لو الباسورد موجود.
//   • صفر تعديل على أي بيانات إنتاج غير الحساب الاختباري نفسه (موسوم QA).
// ============================================================================
const BASE = String(process.env.DZ_BASE || 'https://dashboard.diziel.app').replace(/\/+$/, '');
const out = [];
const say = (s, r, extra) => { const l = s + ' | ' + r.status + ' | ' + String(extra === undefined ? JSON.stringify(r.json || {}).slice(0, 300) : extra); out.push(l); console.log(l); };
async function login(user, pass) {
  if (!user || !pass) return null;
  const res = await fetch(BASE + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'app', origin: BASE, referer: BASE + '/' }, body: JSON.stringify({ username: user, password: pass }) });
  const setc = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  if (!setc || !setc.length) { console.error('login فشل ' + user + ': ' + res.status); return null; }
  return setc.map((c) => String(c).split(';')[0]).join('; ');
}
const mk = (cookie) => async (method, path, body) => {
  const opt = { method, headers: { 'content-type': 'application/json', 'x-requested-with': 'app', origin: BASE, referer: BASE + '/' }, redirect: 'manual' };
  if (cookie) opt.headers.cookie = cookie;
  if (body !== undefined) opt.body = JSON.stringify(body);
  const res = await fetch(BASE + path, opt);
  const txt = await res.text(); let json = null; try { json = JSON.parse(txt); } catch (e) { json = null; }
  return { status: res.status, json, text: txt };
};
(async () => {
  const A = mk(await login(process.env.DZ_ADMIN_USER || 'qa.admin.1231', process.env.DZ_PASS_ADMIN));
  const O = mk(await login('qa.owner.1231', process.env.DZ_PASS_OWNER));

  const before = await A('GET', '/api/owner-accounts');
  say('١) قراءة قبل أي كتابة — عدد الحسابات', before, 'count=' + ((before.json && before.json.accounts || []).length));

  const post = await A('POST', '/api/owner-accounts', { owner_code: 'QA-OWN-01', label: 'QA حساب استلام — اختبار ١٢٣٠', channel: 'bank', bank: 'بنك اختبار', account_no: 'QA-1230-TEST' });
  say('٢) تسجيل حساب من الـAPI (أدمن)', post);

  const after = await A('GET', '/api/owner-accounts?owner=QA-OWN-01');
  const mine = ((after.json && after.json.accounts) || []).filter((x) => String(x.account_no || '') === 'QA-1230-TEST' || String(x.owner_code || '') === 'QA-OWN-01');
  say('٣) قراءة بعد التسجيل — هل ظهر؟', after, 'مطابق=' + mine.length + ' · ' + JSON.stringify(mine).slice(0, 300));

  const id = (post.json && post.json.id) || (mine[0] && mine[0].id) || null;
  if (id) {
    const adm2 = await A('POST', '/api/owner-accounts/' + id + '/approve2', {});
    say('٤) الموافقة التانية بالأدمن (اللي سجّل) — المفروض ترفض', adm2);
    if (O) { const ow2 = await O('POST', '/api/owner-accounts/' + id + '/approve2', {}); say('٥) الموافقة التانية بحساب المالك', ow2); }
    else say('٥) الموافقة التانية بحساب المالك', { status: 0, json: {} }, 'تخطّي — DZ_PASS_OWNER مش موجود');
    const fin = await A('GET', '/api/owner-accounts?owner=QA-OWN-01');
    const row = ((fin.json && fin.json.accounts) || []).find((x) => String(x.id) === String(id));
    say('٦) حالة الحساب النهائية', fin, JSON.stringify(row || {}).slice(0, 300));
  } else say('٦) حالة الحساب النهائية', { status: 0, json: {} }, 'مفيش id — التسجيل نفسه فشل، شوف السطر ٢');

  console.log('\n=== ملخص ==='); out.forEach((l) => console.log(l));
})().catch((e) => { console.error('EX ' + (e && e.message)); process.exit(1); });
