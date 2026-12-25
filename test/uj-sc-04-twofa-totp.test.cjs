'use strict';
// test/uj-sc-04-twofa-totp.test.cjs — بند UJ-SC-04 «٢FA» (الصلاحيات والأمان).
// المطلوب: TOTP مع إعداد إلزامي.
const H = require('./_ujops');
const { D } = H.boot('sc004');
const t = H.harness();
const TOTP = require('../totp');
const TW = require('../twofa');

const cols = D.db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
t.ok(cols.includes('totp_secret') && cols.includes('totp_enabled'), 'الحساب بيحمل سر TOTP وحالة التفعيل', JSON.stringify(cols.filter((c) => c.startsWith('totp'))));
t.ok(typeof TOTP.newSecret === 'function' && typeof TOTP.verify === 'function', 'موديول TOTP موجود (سر جديد + تحقق)');
t.ok(/^otpauth:\/\/totp\//.test(TOTP.uri('diziel', 'ops1', TOTP.newSecret())), 'السر بيطلع uri يتقرا QR لتطبيق التوثيق');
const sec = TOTP.newSecret();
const code = TOTP.hotp(sec, TOTP.stepNow());
t.ok(!!TOTP.verify(sec, code), 'كود TOTP الصحيح بيتقبل');
const rc = TOTP.newRecovery();
t.ok(Array.isArray(rc.codes) && rc.codes.length >= 5, 'أكواد طوارئ احتياطية بتتولد مع الإعداد', String(rc && rc.codes && rc.codes.length));
t.ok(!!D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='user_recovery_codes'").get(), 'أكواد الطوارئ محفوظة في جدول خاص');
t.ok(TW.DEFAULT_MANDATORY.includes('operations') && TW.DEFAULT_MANDATORY.includes('accountant'), 'الإعداد إلزامي لموظفي ديزل افتراضيًا', JSON.stringify(TW.DEFAULT_MANDATORY.slice(0, 6)));
t.ok(!TW.DEFAULT_MANDATORY.includes('driver') && !TW.DEFAULT_MANDATORY.includes('portal'), 'السواق والبوابة بره الإلزام');
t.ok(TW.classOf('admin') === 'mandatory', 'الأدمن إجباري مهما كانت السياسة', String(TW.classOf('admin')));
t.ok(/api\/twofa\/me/.test(H.read('twofa.js')), 'مسار الإعداد الذاتي موجود');
t.done();
