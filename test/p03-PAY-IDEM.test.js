'use strict';
// PAY-IDEM — منع تكرار الدفع: نفس مفتاح التكرار = نفس النتيجة، مفيش صف تاني.
const DIR = require('./_drill').mk('p03idem-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03idem');
const D = H.D;
const I = require('../idem');

(async () => {
  I.ensure();
  const uid = H.user('acc_idem1', 'accountant', { phone: '01000008807', phone_verified: 1, verified: 1, active: 1, must_change: 0 });
  const key = 'idem-p03-1';

  H.ok(I.prior(uid, 'portal/payment', key) === null, 'PAY-IDEM: مفيش نتيجة سابقة قبل أول تنفيذ');

  let runs = 0;
  const first = I.once(key, 'portal/payment', () => { runs++; return { ok: true, id: 77 }; });
  H.ok(runs === 1, 'PAY-IDEM: أول تنفيذ بيشغّل العملية مرة واحدة', String(runs));
  I.save(uid, 'portal/payment', key, first);

  const prev = I.prior(uid, 'portal/payment', key);
  H.ok(!!prev, 'PAY-IDEM: المفتاح بقى مسجل بعد التنفيذ');
  const replay = I.replay(prev);
  H.ok(replay && replay.ok === true && replay.id === 77 && replay.idempotent_replay === true, 'PAY-IDEM: إعادة الطلب بترجع نفس النتيجة ومعلّمة idempotent_replay', JSON.stringify(replay));

  let dupErr = null;
  try { I.once(key, 'portal/payment', () => { runs++; return { ok: true, id: 999 }; }); } catch (e) { dupErr = e; }
  H.ok(!!dupErr && dupErr.status === 409 && dupErr.duplicate === true, 'PAY-IDEM: نفس المفتاح تاني بيرمي 409 duplicate مش بينفّذ', dupErr && dupErr.status);
  H.ok(runs === 1, 'PAY-IDEM: العملية ماتنفذتش مرتين', String(runs));

  H.done();
})();
