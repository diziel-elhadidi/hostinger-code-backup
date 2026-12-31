'use strict';
// DEF-SECRETS-IN-DASH-LOG (٣١ ديسمبر ٢٠٢٦): سجل الإجراءات (اللي بيتعرض في الداش) كان بياخد الصف كامل
// في مسارات الحذف، فـ salt/hash/token كانوا بيتكتبوا في before_json ويتقروا بصلاحيات أوسع من الجدول.
const H = require('./_evharness').boot('dashlog-secrets');
const D = H.D, AL = require('../actionlog');
let pass = 0, fail = 0;
const ok = (c, label, extra) => { if (c) { pass++; console.log('✓ ' + label); } else { fail++; console.log('✗ ' + label + (extra ? ' — ' + JSON.stringify(extra) : '')); } };

const hash = 'deadbeef'.repeat(8), salt = 'cafe'.repeat(8);
const uid = H.user('u-secret', 'admin', { salt, hash });
AL.log({ action: 'delete', entity: 'users', entity_id: 'u-secret', before: { id: uid, username: 'u-secret', salt, hash, role: 'admin', active: 1 }, username: 't', role: 'admin' });
const row = D.db.prepare("SELECT before_json, after_json FROM action_log WHERE entity='users' AND entity_id='u-secret' ORDER BY id DESC LIMIT 1").get();
const bj = String((row && row.before_json) || '');
ok(!!row, 'الصف اتسجل في سجل الإجراءات');
ok(bj.indexOf(hash) === -1, 'الهاش مش مكتوب في السجل', bj.slice(0, 120));
ok(bj.indexOf(salt) === -1, 'الـsalt مش مكتوب في السجل', bj.slice(0, 120));
ok(/\[REDACTED\]/.test(bj), 'الحقول السرية متقنّعة بـ[REDACTED]', bj.slice(0, 160));
ok(/u-secret/.test(bj), 'باقي الصف لسه مقروء (اسم المستخدم والدور)', bj.slice(0, 160));
// التوكن في التفاصيل
AL.log({ action: 'api_call', entity: 'api_keys', entity_id: 'k1', detail: 'Authorization: Bearer abcdef1234567890XYZ', username: 't', role: 'admin' });
const d2 = D.db.prepare("SELECT detail FROM action_log WHERE entity='api_keys' ORDER BY id DESC LIMIT 1").get();
ok(d2 && !/abcdef1234567890XYZ/.test(String(d2.detail)), 'التوكن في التفاصيل اتقنّع', d2 && d2.detail);
console.log('النتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
