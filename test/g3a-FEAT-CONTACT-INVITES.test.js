'use strict';
// FEAT-CONTACT-INVITES — دعوة جهة اتصال من داخل التطبيق: مسار بيعمل رابط دعوة لرقم من جهات الاتصال.
const N = require('./_named')('FEAT-CONTACT-INVITES');
const H = require('./_evharness').boot('g3a-invites');
(async () => {
  const owner = H.user('inv_owner', 'admin', { is_owner: 1 });
  const ck = H.sess(owner);
  const tries = [];
  for (const url of ['/api/invite-links', '/api/invites', '/api/invite']) {
    const r = await H.call('POST', url, { cookie: ck, body: { kind: 'contact', phone: '01000000009', name: 'جهة اتصال' } });
    tries.push(url + '=' + r.status);
    if (r.status === 200 && /code/i.test(r.body)) {
      N.ok(true, 'مسار دعوة جهة اتصال شغال: ' + url, r.body.slice(0, 160));
      const list = await H.call('GET', '/api/invite-links', { cookie: ck });
      N.ok(list.status === 200 && /01000000009|code/.test(list.body), 'الدعوة ظاهرة في القايمة', list.status);
      N.done();
      return;
    }
  }
  N.ok(false, 'مفيش مسار بيعمل دعوة لجهة اتصال من التطبيق', tries.join(' · '));
  const IV = require('../invites');
  N.ok(typeof IV.create === 'function', 'وحدة الدعوات فيها create (بس مفيش مسار من التطبيق)', typeof IV.create);
  N.done();
})();
