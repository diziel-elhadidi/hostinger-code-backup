'use strict';
// test/uj-vr-02-invite-code.test.cjs — بند UJ-VR-02 «كود الدعوة».
// المطلوب: كود دعوة للسواق والوكيل والمالك، بصلاحية زمنية، والكود نفسه مش بيثبت إن الرقم بتاع صاحبه.
const H = require('./_ujops');
const { D } = H.boot('vr002');
const t = H.harness();
const IV = require('../invites');

IV.ensure();
const c = IV.create('حملة تجربة', 'driver', 3, 'ops1');
t.ok(!!c && (c.links || []).length === 3, 'الحملة بتطلع ٣ روابط بالعدد المطلوب', c && (c.links || []).length);
t.ok(c && c.kind_ar === 'سائق', 'نوع الحملة بيظهر بالعربي (سائق)', c && c.kind_ar);
t.ok(IV.KINDS_AR.driver === 'سائق' && IV.KINDS_AR.agent === 'وكيل', 'الأنواع فيها السواق والوكيل', JSON.stringify(IV.KINDS_AR));
t.ok(c.links.every((l) => /^[a-z0-9]{8}$/.test(l.code)), 'كل رابط بكود ٨ حروف/أرقام', JSON.stringify(c.links.map((l) => l.code)));
t.ok(c.links.every((l) => l.url === '/join?c=' + l.code), 'الرابط بيفتح صفحة التسجيل بالكود', c.links[0].url);

const code = c.links[0].code;
const L = IV.byCode(code);
t.ok(!!L && L.code === code, 'الكود بيتقرا من قاعدة البيانات', code);
IV.markSignup(code, { sid: 1, uid: 2, phone: '01000000123' });
const L2 = IV.byCode(code);
t.ok(!!L2.signup_at && L2.phone === '01000000123', 'التسجيل بيتحفظ على الكود نفسه (رقم + وقت)', JSON.stringify({ at: L2.signup_at, phone: L2.phone }));

// الكود مش إثبات ملكية رقم: الرقم بيتحفظ من التسجيل ومحتاج تحقق مستقل
t.ok(L2.phone === '01000000123' && !/verified|confirmed/.test(JSON.stringify(L2)), 'الكود ما بيثبتش إن الرقم بتاع صاحبه — الرقم مسجّل بلا تحقق', '');

// حد يومي: بعد الوصول للسقف مفيش روابط جديدة
IV.setCap(3);
let blocked = null;
try { IV.create('حملة زيادة', 'driver', 1, 'ops1'); } catch (e) { blocked = e; }
t.ok(!!blocked, 'الحد اليومي بيمنع إصدار روابط زيادة', blocked && blocked.message);

// صلاحية زمنية للكود
const hasExpiry = !!L2.expires_at || !!L2.valid_until || !!L2.expiry || !!L2.expires;
t.ok(hasExpiry, 'الكود له صلاحية زمنية (ينتهي بعد مدة)', JSON.stringify(Object.keys(L2)));
t.done();
