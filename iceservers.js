'use strict';
// iceservers.js — بيانات خادم الترحيل (STUN/TURN) للعميل، باعتماد مؤقت قصير الأجل.
// كل الأسرار من متغيرات البيئة. مفيش أي سر في الريبو.
// المخطط: TURN REST API (username = "<expiry>:<user>", credential = base64(HMAC-SHA1(secret, username))).
const crypto = require('node:crypto');

function cfg() {
  const secret = String(process.env.TURN_STATIC_AUTH_SECRET || '').trim();
  const host = String(process.env.TURN_HOST || '').trim();
  const ttlRaw = +(process.env.TURN_TTL_SECONDS || 600);
  const ttl = Math.max(60, Math.min(3600, isFinite(ttlRaw) ? ttlRaw : 600));
  const list = (v) => String(v || '').split(',').map((s) => s.trim()).filter(Boolean);
  const urls = list(process.env.TURN_URLS);
  const stun = list(process.env.TURN_STUN_URLS);
  return { secret, host, ttl, urls, stun: stun.length ? stun : ['stun:stun.l.google.com:19302'] };
}

function credentials(userId) {
  const c = cfg();
  if (!c.secret || (!c.urls.length && !c.host)) return null;
  const urls = c.urls.length ? c.urls : [
    'turn:' + c.host + ':3478?transport=udp',
    'turn:' + c.host + ':3478?transport=tcp',
    'turns:' + c.host + ':5349?transport=tcp',
  ];
  const exp = Math.floor(Date.now() / 1000) + c.ttl;
  const username = exp + ':' + String(userId || 'anon');
  const credential = crypto.createHmac('sha1', c.secret).update(username).digest('base64');
  return { ttl: c.ttl, iceServers: [{ urls: c.stun }, { urls: urls, username: username, credential: credential }] };
}

async function route({ res, p, method, u, send, forbid }) {
  if (p[0] !== 'ice-servers' || method !== 'GET') return false;
  if (!u) throw forbid('لازم تسجيل الدخول.');
  const out = credentials(u.id);
  if (!out) { send(res, 503, { error: 'خادم الترحيل غير مهيأ على السيرفر.' }); return true; }
  send(res, 200, out); return true;
}

module.exports = { route, credentials, cfg };
