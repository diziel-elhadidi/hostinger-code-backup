'use strict';
// UJ-AUTH-05: مستخدم غير متحقق مايعملش فعل حساس — والفعل ممكن يكون آخر المسار (صرف مصروف) أو شاشة صلاحيات.
const N = require('./_named')('UJ-AUTH-05');
const G = N.req('guards');
const u = { username: 'x', email_verified: 0, phone_verified: 0 };
for (const [p, m, label] of [
  [['expenses', 'EX-1', 'pay'], 'POST', 'صرف مصروف'],
  [['partnergrants'], 'POST', 'منح صلاحيات شريك'],
  [['caps', 'x'], 'PUT', 'تعديل الصلاحيات'],
]) N.ok(!!G.verifyGate(u, p, m), 'غير المتحقق بيتوقف عند ' + label + ' (/api/' + p.join('/') + ')', 'verifyGate رجّع null');
N.ok(G.verifyGate(u, ['operations'], 'GET') === null, 'القراءة العادية مش موقوفة');
N.done();
