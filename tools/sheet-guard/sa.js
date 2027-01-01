'use strict';
// tools/sheet-guard/sa.js — 2026-12-27 (أمر الأب 272979515)
// قراءة الشيت بمفتاح service account بدل مفتاح API.
// ليه: الشيت محتاج صلاحية على مستوى الشيت نفسه، والـAPI key مابيديش وصول لشيت مش عام.
// العقد: buildAssertion(key, opts) بترجّع JWT موقّع، وreadValues() بترجّع {values} من Sheets API.
// مفيش أي طباعة للمفتاح أو للتوكن هنا.
const fs = require('node:fs');
const crypto = require('node:crypto');

const TOKEN_HOST = 'https://oauth2.googleapis.com/token';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';

function b64url(o) {
  return Buffer.from(JSON.stringify(o)).toString('base64url');
}

function buildAssertion(key, opts) {
  const o = opts || {};
  if (!key || !key.client_email || !key.private_key) {
    throw new Error('مفتاح service account مش مكتمل: لازم client_email و private_key');
  }
  const now = o.now || Math.floor(Date.now() / 1000);
  const claim = {
    iss: key.client_email,
    scope: o.scope || SCOPE,
    aud: o.aud || TOKEN_HOST,
    iat: now,
    exp: now + (o.ttl || 3600)
  };
  const unsigned = b64url({ alg: 'RS256', typ: 'JWT' }) + '.' + b64url(claim);
  const sig = crypto.createSign('RSA-SHA256').update(unsigned).sign(String(key.private_key), 'base64url');
  return unsigned + '.' + sig;
}

function loadKey(path) {
  let raw;
  try {
    raw = fs.readFileSync(String(path), 'utf8');
  } catch (e) {
    throw new Error('مش قادر أقرا ملف service account: ' + path);
  }
  let key;
  try {
    key = JSON.parse(raw);
  } catch (e) {
    throw new Error('ملف service account مش JSON صالح');
  }
  if (!key.client_email || !key.private_key) {
    throw new Error('مفتاح service account مش مكتمل: لازم client_email و private_key');
  }
  return key;
}

async function getToken(key, opts) {
  const assertion = buildAssertion(key, opts);
  const r = await fetch((opts && opts.tokenHost) || TOKEN_HOST, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion })
  });
  const text = await r.text();
  if (!r.ok) throw new Error('فشل توكن service account — HTTP ' + r.status + ' ' + text.slice(0, 200));
  const j = JSON.parse(text);
  if (!j.access_token) throw new Error('رد التوكن مفيهوش access_token');
  return j.access_token;
}

async function readValues(opts) {
  const o = opts || {};
  const id = o.spreadsheetId;
  const range = o.range;
  if (!id) throw new Error('مفيش spreadsheetId');
  if (!range) throw new Error('مفيش range');
  const key = o.key || loadKey(o.keyPath);
  const token = o.token || (await getToken(key, o));
  const url = ((o.sheetsHost || SHEETS) + '/' + encodeURIComponent(id) + '/values/' + encodeURIComponent(range) +
    '?valueRenderOption=FORMATTED_VALUE&majorDimension=ROWS');
  let r = await fetch(url, { headers: { authorization: 'Bearer ' + token } });
  // 2026-12-27 (تحذير الأب): حصة قراءة Sheets بترجع 429 لما أكتر من وكيل يقرا في نفس الدقيقة.
  // 429/quota مش فشل بوابة — استنى ٦٠ ثانية كاملة وأعد مرة واحدة، وبعدها بلّغ بالحالة الحقيقية.
  if (r.status === 429 && !o.noRetry) {
    await new Promise((res) => setTimeout(res, o.retryMs || 60000));
    r = await fetch(url, { headers: { authorization: 'Bearer ' + token } });
  }
  const text = await r.text();
  if (!r.ok) throw new Error('فشل قراءة الشيت بمفتاح service account — HTTP ' + r.status + ' ' + text.slice(0, 200));
  const j = JSON.parse(text);
  return { values: Array.isArray(j.values) ? j.values : [], range: j.range || range };
}

module.exports = { buildAssertion, loadKey, getToken, readValues, SCOPE };
