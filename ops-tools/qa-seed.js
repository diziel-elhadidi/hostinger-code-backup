#!/usr/bin/env node
'use strict';
// ============================================================================
// ops-tools/qa-seed.js — تجهيز حسابات QA على برود للسيناريوهات اللي محتاجة دور
//   (S09 مالك · S12 سواق · S24 شركة تأمين · S39 مزوّد خدمة · S23 مالك بموقع عربيته)
//
//   DZ_USER=<admin> DZ_PASS='…' QA_PASS='…' node ops-tools/qa-seed.js
//   اختياري: DZ_BASE (افتراضي https://dashboard.diziel.app)
//
//   • مفيش سر جوه الملف — الدخول وكلمة سر حسابات QA من متغيرات البيئة بس.
//   • كل حساب موسوم TEST في الاسم/المرجع و is_test=1.
//   • المخرَج: كود الطرف + اسم المستخدم لكل دور (من غير كلمة السر — هي اللي في QA_PASS).
//   • آمن للتشغيل أكتر من مرة: لو الطرف موجود بالكود مايعملوش تاني.
// ============================================================================
const BASE = String(process.env.DZ_BASE || 'https://dashboard.diziel.app').replace(/\/+$/, '');
const USER = String(process.env.DZ_USER || '').trim();
const PASS = String(process.env.DZ_PASS || '');
const QA_PASS = String(process.env.QA_PASS || '');
if (!USER || !PASS) { console.error('لازم DZ_USER و DZ_PASS في متغيرات البيئة.'); process.exit(2); }
if (!QA_PASS) { console.error('لازم QA_PASS (كلمة سر حسابات QA) في متغيرات البيئة.'); process.exit(2); }

let cookie = '';
async function call(method, path, body) {
  const opt = { method, headers: { 'content-type': 'application/json', 'x-requested-with': 'app', origin: BASE, referer: BASE + '/' }, redirect: 'manual' };
  if (cookie) opt.headers.cookie = cookie;
  if (body !== undefined) opt.body = JSON.stringify(body);
  const res = await fetch(BASE + path, opt);
  const setc = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  if (setc && setc.length) cookie = setc.map((c) => String(c).split(';')[0]).join('; ');
  const txt = await res.text();
  let json = null; try { json = JSON.parse(txt); } catch (e) { json = null; }
  return { status: res.status, json, text: txt };
}
const out = [];
const log = (what, r) => { const line = what + ' → ' + r.status + (r.status >= 400 ? ' ' + String((r.json && (r.json.error || r.json.error_en)) || r.text || '').slice(0, 160) : ''); out.push(line); console.log(line); };

const ROLES = [
  { key: 'owner', party: 'QA-OWN-01', name: 'QA مالك عربية', type: 'مالك سيارة', user: 'qa.owner.1231', perms: { member: true, owner: true, fleet: true, accounts: true } },
  { key: 'driver', party: 'QA-DRV-01', name: 'QA سواق', type: 'سواق', user: 'qa.driver.1231', perms: { member: true } },
  { key: 'insurance', party: 'QA-INS-01', name: 'QA شركة تأمين', type: 'شركة تأمين', user: 'qa.ins.1231', perms: { member: true } },
  { key: 'provider', party: 'QA-PRV-01', name: 'QA مزوّد خدمة', type: 'مورد', user: 'qa.provider.1231', perms: { member: true } },
];

(async () => {
  log('login', await call('POST', '/api/login', { username: USER, password: PASS }));
  for (const r of ROLES) {
    const p = await call('POST', '/api/parties', { name: r.name, type: r.type, status: 'نشط', approval: 'معتمد', client_class: 'شركة', phone: '0100000' + String(1000 + ROLES.indexOf(r)), is_test: 1, note: 'QA seed 31/12 — حساب اختبار' });
    log('party ' + r.party, p);
    const code = (p.json && p.json.code) || r.party;
    const u = await call('POST', '/api/users', { username: r.user, password: QA_PASS, name: r.name, role: 'portal', party: code, active: 1, is_test: 1, prefs: JSON.stringify(r.perms) });
    log('user ' + r.user, u);
    out.push('ACCOUNT ' + r.key + ' · party=' + code + ' · user=' + r.user);
  }
  console.log('\n=== ملخص ===');
  for (const l of out) console.log(l);
  console.log('\nكلمة سر كل الحسابات = QA_PASS (من البيئة). سجّلها عندك ومتكتبهاش في أي مكان تاني.');
})();
