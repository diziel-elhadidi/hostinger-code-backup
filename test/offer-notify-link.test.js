'use strict';
// 2026-12-17: رابط إشعار الطلب لازم يشيل كود الطلب — /client/#/order/<code> (راوت التفاصيل؛ #/requests هو القايمة)
// (كلود جرّب #/request الأول وطلع غلط). الاختبار بيمسك الـpayload قبل ما يتبعت.
const H = require('./_harness');
H.prepare('notifylink');
const D = require('../db');
const NT = require('../notify');

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '✓ ' : '✗ ') + m + (c ? '' : ' — ' + JSON.stringify(got))); if (!c) fails++; };

const cap = [];
const orig = NT.notify;
NT.notify = (ids, n) => { cap.push(n); return true; };

const PT = D.insert('parties', { name: 'عميل رابط الإشعار', type: 'عميل مباشر', phone: '01000000099', approval: 'معتمد' }, 'test');
const party = typeof PT === 'string' ? PT : PT.code;
// مستخدم بوابة مربوط بالطرف — NT.party بترجع المستخدمين مش الأطراف
D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,must_change,active,created_at,email,phone) VALUES(?,?,?,?,?,?,?,0,1,?,?,?)")
  .run("nl-portal", "عميل رابط", "portal", "s", "h", party, "{}", D.now(), "nl@example.com", "01000000099");

const OF = D.insert('offers', { client: party, from_place: 'القاهرة', to_place: 'الإسكندرية', date: D.now(), status: 'جديد' }, 'test');
const code = typeof OF === 'string' ? OF : OF.code;

const find = (pref) => cap.filter((x) => x && x.tag === pref + code).pop();
const p1 = find('req-in-');
ok(!!p1, 'إشعار «طلبك وصل» اتبعت', cap.map((x) => x && x.tag));
ok(!!p1 && p1.url === '/client/#/order/' + code, 'الرابط فيه كود الطلب', p1 && p1.url);
ok(!!p1 && p1.tag === 'req-in-' + code, 'الـtag فيه الكود', p1 && p1.tag);

D.update('offers', code, { status: 'تم الاتفاق' }, 'test');
const p2 = find('req-truck-');
ok(!!p2, 'إشعار «بندور على شاحنة» اتبعت', cap.map((x) => x && x.tag));
ok(!!p2 && p2.url === '/client/#/order/' + code, 'رابط تغيير الحالة فيه الكود', p2 && p2.url);

NT.notify = orig;
console.log(fails ? 'FAILED ' + fails : 'OK');
process.exit(fails ? 1 : 0);
