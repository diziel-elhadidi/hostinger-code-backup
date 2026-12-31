'use strict';
// test/entry-06-referral-code.test.cjs — بند ENTRY-06 «كود الإحالة» (قنوات الدخول والتسجيل).
// المطلوب: كل حساب له كود إحالة ثابت، الكود بيتحفظ على الحساب اللي جاء بيه، والتحايل (إحالة النفس/نفس الرقم) مرفوض.
const H = require('./_ujops');
const { D } = H.boot('entry006');
const t = H.harness();
const R = require('../referral');

const mk = (name, phone, role) => { const pw = D.hashPw('pw-' + name); return D.db.prepare('INSERT INTO users(username,name,role,active,phone,salt,hash) VALUES(?,?,?,1,?,?,?)').run(name, name, role || 'client', phone, pw.salt, pw.hash).lastInsertRowid; };
const a = mk('ref.a', '01000000101');
const b = mk('ref.b', '01000000102');

const code = R.myCode(a);
t.ok(!!code && /^[A-Z]{3}\d{4}[A-Z0-9]{6}$/.test(code), 'كل حساب بياخد كود إحالة بصيغة ثابتة', code);
t.ok(R.myCode(a) === code, 'الكود ثابت لنفس الحساب (مش بيتغير كل مرة)');
t.ok(R.myCode(b) !== code, 'حسابين مختلفين = كودين مختلفين');

const res = R.attach(b, { code: code });
t.ok(!!res && res.referrer_user === a, 'الحساب الجديد بيرتبط بصاحب الكود', JSON.stringify(res));
const rowB = D.db.prepare('SELECT ref_code, referrer_user FROM users WHERE id=?').get(b);
t.ok(rowB.ref_code === code && +rowB.referrer_user === +a, 'الكود محفوظ على الحساب نفسه (users.ref_code + referrer_user)', JSON.stringify(rowB));

let self = null;
try { R.attach(a, { code: code }); } catch (e) { self = e; }
t.ok(!!self, 'إحالة النفس مرفوضة', self && self.message);

let junk = null;
try { R.attach(mk('ref.c', '01000000103'), { code: 'ZZZZ' }); } catch (e) { junk = e; }
t.ok(!!junk, 'كود غير صحيح مرفوض', junk && junk.message);

const cfg = R.rcfg();
t.ok(!!cfg && typeof cfg.enabled === 'boolean' && typeof cfg.referrer === 'number', 'قيمة المكافأة من الإعدادات مش من الشات', JSON.stringify(cfg));

const u = D.db.prepare('SELECT * FROM users WHERE id=?').get(a);
const ref = D.db.prepare('SELECT * FROM users WHERE id=?').get(b);
const why = R.fraudReason(Object.assign({}, ref, { phone: u.phone, referrer_user: a }), u);
t.ok(!!why, 'نفس رقم تليفون المُحيل = تحايل مرفوض', String(why));
t.done();
