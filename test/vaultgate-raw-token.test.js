// بند SEC-FIXES (ب) — vaultgate بيرجّع otpauth_uri بس، مفيش HTML/SVG خام في رد JSON. متحقق على برود 3c375fa7 كمان.
'use strict';
// test/vaultgate-raw-token.test.js — VAULTGATE-RAW-TOKEN (٢٢ ديسمبر ٢٠٢٦)
//  • جلسة بوابة الخزنة بتتخزن هاش: قراءة الداتابيز مابقتش مفتاح للبوابة.
//  • القراءة مزدوجة: الجلسة القديمة الخام لسه بتفتح لحد ما تنتهي (محدش يتطرد من الخزنة).
//  • القيمة المخزنة (هاش) مش بتتقبل كمفتاح، وkillSession بتشيل الصف بالخام.
//  • wipeops بيكتب صف الجلسة هاش (منع الرجوع للخام).
const fs = require('node:fs'), path = require('node:path');
const H = require('./_evharness').boot('vaultgate');
const V = require('../vaultgate');
const D = H.D;

try {
  const u = H.user('qa-vaultgate', 'admin', { email_verified: 1 });
  const s = V.newSession(u);
  const raw = s.token;
  const rows = H.db.prepare('SELECT token FROM vault_gate_sessions WHERE user_id=?').all(u).map((r) => r.token);
  H.ok('صف جلسة الخزنة متخزن هاش', rows.length === 1 && /^h:[0-9a-f]{64}$/.test(rows[0]), JSON.stringify(rows).slice(0, 100));
  H.ok('التوكن الخام مش مكتوب في الداتابيز', !rows.includes(raw), String(rows[0]).slice(0, 16));

  H.ok('البوابة بتفتح بالخام (الجلسة الجديدة)', !!V.sessionOf(raw) && Number(V.sessionOf(raw).user_id) === Number(u), 'null');
  H.ok('ونفس التوكن شغال تاني', !!V.sessionOf(raw), 'null');

  const legacy = 'legacy-' + Math.random().toString(36).slice(2);
  H.ins('vault_gate_sessions', { token: legacy, user_id: u, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + 300000).toISOString() });
  H.ok('جلسة قديمة خام لسه بتفتح', !!V.sessionOf(legacy), 'null');

  H.ok('القيمة المخزنة (هاش) مش مفتاح', V.sessionOf(rows[0]) === null, JSON.stringify(V.sessionOf(rows[0])).slice(0, 80));

  V.killSession(raw);
  H.ok('killSession شالت الصف بالخام', V.sessionOf(raw) === null && !H.db.prepare('SELECT 1 FROM vault_gate_sessions WHERE token=?').get(rows[0]), 'الصف لسه موجود');
} catch (e) { H.ok('vaultgate', false, e && e.message); }

try {
  const src = fs.readFileSync(path.join(__dirname, '..', 'wipeops.js'), 'utf8');
  const m = src.match(/INSERT INTO sessions\(token,user_id,expires,created,last_seen,demo\) VALUES\(\?,\?,\?,\?,\?,0\)'\)\s*\n\s*\.run\(([^,]+),/);
  H.ok('wipeops بيكتب جلسة الخزنة هاش (مش خام)', !!m && /D\.th\(tok\)/.test(m[1]), m ? m[1] : 'مش لاقي الـINSERT');
} catch (e) { H.ok('wipeops', false, e && e.message); }

H.done();
