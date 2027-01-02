'use strict';
// REVIEW-GATE-KEY-0102 — باب حساب المراجعة لازم مفتاح إعدادات، مش تعديل صف.
// node test/REVIEW-GATE-KEY-0102.test.js
const path = require('path');
const dbPath = path.join(__dirname, '..', 'db.js');
const stub = { getSettings: () => ({}) };
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub };
const RM = require('../reviewmode');
let ok = 0, bad = 0;
const t = (name, cond, got) => { if (cond) { ok++; console.log('✓ ' + name); } else { bad++; console.log('✗ ' + name + (got !== undefined ? ' — ' + JSON.stringify(got) : '')); } };

const reviewer = { username: 'play-review', role: 'reviewer', review_account: 1 };
const admin = { username: 'boss', role: 'admin', review_account: 1 };
const plain = { username: 'staff1', role: 'operations', review_account: 0 };

// ١) المفتاح مقفول (مفيش إعداد) — التخطّي ممنوع حتى لو الحساب معلّم
stub.getSettings = () => ({});
t('بدون review_mode: حساب مراجعة معلّم ⇒ مفيش تخطّي', RM.isReviewBypass(reviewer) === false, RM.isReviewBypass(reviewer));
t('بدون review_mode: on() = false', RM.on() === false);

// ٢) المفتاح مفتوح — التخطّي شغال للحساب المعلّم بدور reviewer
stub.getSettings = () => ({ review_mode: 1 });
t('review_mode=1 + review_account=1 + reviewer ⇒ تخطّي', RM.isReviewBypass(reviewer) === true);
t('review_mode=true (نص) بيتقبل', (() => { stub.getSettings = () => ({ review_mode: 'true' }); return RM.isReviewBypass(reviewer) === true; })());
stub.getSettings = () => ({ review_mode: 1 });

// ٣) الضوابط السالبة
t('دور admin + review_account=1 + المفتاح ⇒ مفيش تخطّي', RM.isReviewBypass(admin) === false);
t('حساب عادي ⇒ مفيش تخطّي', RM.isReviewBypass(plain) === false);
t('review_account=0 + reviewer + المفتاح ⇒ مفيش تخطّي', RM.isReviewBypass({ role: 'reviewer', review_account: 0 }) === false);
t('مفيش مستخدم ⇒ مفيش تخطّي', RM.isReviewBypass(null) === false);
t('review_mode=0 ⇒ مقفول', (() => { stub.getSettings = () => ({ review_mode: 0 }); return RM.isReviewBypass(reviewer) === false; })());

// ٤) الدور: reviewer بس
t('roleOk(reviewer)=true', RM.roleOk({ role: 'reviewer' }) === true);
t('roleOk(admin)=false', RM.roleOk({ role: 'admin' }) === false);
t('roleOk(operations)=false', RM.roleOk({ role: 'operations' }) === false);

// ٥) لو getSettings وقع ⇒ مقفول (فشل مقفول)
t('getSettings بيرمي ⇒ مقفول', (() => { stub.getSettings = () => { throw new Error('x'); }; return RM.isReviewBypass(reviewer) === false; })());


// ===== ٦) ضوابط بنيوية: مفيش باب تاني بيتفتح من غير reviewmode =====
const fs = require('fs');
const P = (f) => path.join(__dirname, '..', f);
const read = (f) => fs.readFileSync(P(f), 'utf8');
const has = (f, s) => read(f).includes(s);
const noMore = (f, s) => !read(f).includes(s);

t('twofa.reviewGate بيمر على reviewmode', has('twofa.js', "!require('./reviewmode').isReviewBypass(row)"));
t('twofa: الشرط القديم (علامة لوحدها) اتشال', noMore('twofa.js', "if (!row || !row.review_account) return { ok: true };"));
t('twofa: state=review من نفس الموديول', has('twofa.js', "if (require('./reviewmode').isReviewBypass(row)) state = 'review';"));
t('server: إعفاء الإيميل بيمر على reviewmode', has('server.js', "!_highNoEmail && !require('./reviewmode').isReviewBypass(u)"));
t('server: الإعفاء القديم للإيميل اتشال', noMore('server.js', "!_highNoEmail && !u.review_account &&"));
t('sec2fa: enforcedNow بيمر على reviewmode', has('sec2fa.js', "require('./reviewmode').isReviewBypass(o) || o.totp_enabled"));
t('sec2fa: emailGate بيمر على reviewmode', has('sec2fa.js', "if (require('./reviewmode').isReviewBypass(u)) return { block: false };"));
t('reviewgate: الدور من الموديول', has('reviewgate.js', "return require('./reviewmode').roleOk(u);"));
t('مفيش شرط review_account خام في server.js غير play-review', (read('server.js').match(/!u\.review_account/g) || []).length === 0);

console.log('COUNTER ok=' + ok + ' bad=' + bad);
process.exit(bad ? 1 : 0);
