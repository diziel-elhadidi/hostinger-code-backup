'use strict';
// test/devices-self.test.js — M17: حماية «ما تقفلش جلستك الحالية» لازم تعيش بعد ما التوكن بقى هاش.
// revoke/block بيقارنوا التوكن الجاي من الكوكي (خام) بالمتخزن (هاش) — من غير D.th المقارنة دايمًا false،
// فالمستخدم بيقفل جلسته الحالية والنظام مايقولش self.
const H = require('./_evharness').boot('devself');
const DV = require('../devices');
const D = H.D;

const u = H.user('qa-devself', 'operations', { email_verified: 1 });
const raw = 'rt-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
const stored = D.th(raw);
H.ins('sessions', { token: stored, user_id: u, expires: Date.now() + 86400000, did: 'd'.repeat(32) });
const id = require('../devices').list(u, stored).sessions[0].id;

const r1 = DV.revoke(u, id, raw);
H.ok('revoke بالتوكن الخام للجلسة الحالية → self', r1 === 'self', String(r1));
H.ok('والصف لسه موجود (متقفلش)', !!H.db.prepare('SELECT 1 FROM sessions WHERE token=?').get(stored), 'الصف اتشال');

const r2 = DV.block(u, id, raw, 'qa');
H.ok('block بالتوكن الخام للجلسة الحالية → self', r2 === 'self', String(r2));
H.ok('والجلسة لسه شغالة', !!H.db.prepare('SELECT 1 FROM sessions WHERE token=?').get(stored), 'اتشالت');

const r3 = DV.revoke(u, id, stored);
H.ok('revoke بالتوكن المخزن كمان → self', r3 === 'self', String(r3));
H.done();
