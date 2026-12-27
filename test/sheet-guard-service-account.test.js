'use strict';
// test/sheet-guard-service-account.test.js — 2026-12-27 (أمر الأب 272979515)
//   بيثبت إن مسار service account بيبني JWT سليم (توقيع RS256 صح، والادعاءات صح)
//   وبيرفض المفتاح الناقص برسالة واضحة — من غير أي اتصال بـGoogle.
// التشغيل: node test/sheet-guard-service-account.test.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); }
  else { pass++; console.log('ok ' + l); }
};

const SA = require('../tools/sheet-guard/sa.js');
const GUARD = path.join(__dirname, '..', 'tools', 'sheet-guard', 'guard.mjs');
const guardSrc = fs.readFileSync(GUARD, 'utf8');
ok(/service-account/.test(guardSrc), 'الحارس فيه خيار --service-account');
ok(/import sa from '\.\/sa\.js'/.test(guardSrc), 'الحارس بيستورد sa.js');

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
});
const key = { type: 'service_account', client_email: 'sheet-guard@diziel-tracking.iam.gserviceaccount.com', private_key: privateKey };

const NOW = 1700000000;
const jwt = SA.buildAssertion(key, { now: NOW });
const parts = jwt.split('.');
ok(parts.length === 3, 'الـJWT ٣ أجزاء');
const head = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
ok(head.alg === 'RS256' && head.typ === 'JWT', 'الترويسة RS256/JWT', head);
const claim = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
ok(claim.iss === key.client_email, 'الادعاء iss = إيميل الـservice account', claim.iss);
ok(claim.scope === 'https://www.googleapis.com/auth/spreadsheets.readonly', 'الادعاء scope قراءة شيتات بس', claim.scope);
ok(claim.aud === 'https://oauth2.googleapis.com/token', 'الادعاء aud = نقطة التوكن', claim.aud);
ok(claim.iat === NOW && claim.exp === NOW + 3600, 'صلاحية ساعة', { iat: claim.iat, exp: claim.exp });
const v = crypto.createVerify('RSA-SHA256').update(parts[0] + '.' + parts[1]).verify(publicKey, parts[2], 'base64url');
ok(v === true, 'التوقيع بيتحقق بالمفتاح العام');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-sa-'));
const good = path.join(tmp, 'good.json');
fs.writeFileSync(good, JSON.stringify(key));
const bad = path.join(tmp, 'bad.json');
fs.writeFileSync(bad, JSON.stringify({ type: 'service_account' }));
const notJson = path.join(tmp, 'nj.json');
fs.writeFileSync(notJson, 'not json');
ok(SA.loadKey(good).client_email === key.client_email, 'loadKey بيقرا مفتاح سليم');

const throws = (fn, re, label) => {
  try { fn(); ok(false, label + ' (مافشلش)'); }
  catch (e) { ok(re.test(String(e.message)), label, String(e.message).slice(0, 120)); }
};
throws(() => SA.loadKey(path.join(tmp, 'nope.json')), /مش قادر أقرا/, 'ملف مش موجود → رسالة واضحة');
throws(() => SA.loadKey(notJson), /مش JSON/, 'ملف مش JSON → رسالة واضحة');
throws(() => SA.loadKey(bad), /مش مكتمل/, 'مفتاح ناقص → رسالة واضحة');
throws(() => SA.buildAssertion({}, {}), /مش مكتمل/, 'buildAssertion بمفتاح ناقص → رسالة واضحة');
const throwsAsync = async (fn, re, label) => {
  try { await fn(); ok(false, label + ' (مافشلش)'); }
  catch (e) { ok(re.test(String(e.message)), label, String(e.message).slice(0, 120)); }
};
(async () => {
  await throwsAsync(() => SA.readValues({ keyPath: path.join(tmp, 'nope.json'), spreadsheetId: 'x', range: 'a' }), /مش قادر أقرا/, 'readValues بملف مش موجود → رسالة واضحة');
  await throwsAsync(() => SA.readValues({ key, range: 'a' }), /spreadsheetId/, 'readValues بلا spreadsheetId → رسالة واضحة');
  await throwsAsync(() => SA.readValues({ key, spreadsheetId: 'x' }), /range/, 'readValues بلا range → رسالة واضحة');
  console.log('تيستات service account: نجح ' + pass + ' · فشل ' + fail);
  process.exit(fail ? 1 : 0);
})();
