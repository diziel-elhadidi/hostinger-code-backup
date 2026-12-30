'use strict';
// test/ui-005.test.js — UI-005 (قرار محمد 2026-12-22، بيلغي قفل 462)
// المطلوب: أي موظف مسجّل يفتح #/my2fa ويفعّل تحققه لحسابه هو بس · مفيش تفعيل لحد تاني ·
// مفيش وصول لإعدادات التحقق العامة · المالك زي ما هو.
const fs = require('node:fs'), path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const EXT = fs.readFileSync(path.join(__dirname, '..', 'extras.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 160) : '')); } };

// ---- ١) الموظف العادي بيفتح الشاشة ----
const m0 = APP.indexOf('const allowed = (k) => (');
const m1 = APP.indexOf('S.allowed = allowed;', m0);
ok(m0 > 0 && m1 > m0, 'لقينا دالة الصلاحية allowed');
const expr = APP.slice(m0 + 'const allowed = '.length, m1).trim().replace(/;$/, '');   // "(k) => ( ... )"
const build = (user) => new Function('m', '_allowedBase', 'return (' + expr + ');')({ user }, () => true);
const emp = build({ id: 7, role: 'operations', is_owner: false });
const own = build({ id: 1, role: 'admin', is_owner: true });
ok(emp('my2fa') === true, 'موظف عادي (operations) بيوصل لشاشة #/my2fa');
ok(own('my2fa') === true, 'المالك زي ما هو — بيوصل');
ok(build({})(('my2fa')) === false, 'غير المسجّل مابيوصلش');
// الراوت نفسه بيرسم الشاشة مش رسالة منع
const r = APP.indexOf("else if (k === 'my2fa')");
ok(r > 0 && /await pageMy2FA\(main\)/.test(APP.slice(r, r + 700)), 'الراوت بينادي pageMy2FA');
ok(!/هذه الشاشة للمالك فقط/.test(APP.slice(r, r + 700)), 'رسالة «هذه الشاشة للمالك فقط» اتشالت من الراوت');

// ---- ٢) الشاشة بتمشي على حساب المستخدم نفسه ----
const p0 = APP.indexOf('async function pageMy2FA');
const page = APP.slice(p0, p0 + 4000);
ok(/const BASE = isOwner \? 'owner-2fa' : '2fa'/.test(page), 'غير المالك بيمشي على 2fa والمالك على owner-2fa (زي ما هو)');
// السيرفر: 2fa بيقرا ويكتب على u.id بس — مفيش يوزر تاني في الطلب
const s0 = EXT.indexOf("if (p[0] === '2fa' &&");
const s1 = EXT.indexOf("if (p[0] === 'owner-2fa')", s0);
ok(s0 > 0 && s1 > s0, 'لقينا بلوك 2fa في extras.js');
const blk = EXT.slice(s0, s1);
ok(/WHERE id=\?/.test(blk) && /u\.id/.test(blk), 'كل أوامر 2fa على u.id (حساب المستخدم نفسه)');
ok(!/b\.(username|user_id|user|id)\b/.test(blk), 'مفيش أي معامل في الطلب بيحدد مستخدم تاني');
ok(!/require_2fa\s*=|setSettings/.test(blk), 'مفيش كتابة لإعدادات التحقق العامة من المسار الذاتي');

// ---- ٣) إعدادات التحقق العامة لسه للمالك بس ----
const o0 = EXT.indexOf("if (p[0] === 'owner-2fa')");
ok(o0 > 0 && /if \(!BX\.isOwner\(u\)\) throw forbid/.test(EXT.slice(o0, o0 + 200)), 'owner-2fa محمي: غير المالك بياخد forbid');

console.log('\nui-005: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
