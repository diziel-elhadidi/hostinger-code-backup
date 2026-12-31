'use strict';
// TRUCK-DOC-UPLOAD-NO-UI — بند: «رفع مستندات العربية: المسار موجود والزرار ناقص في الواجهة».
// المطلوب: (١) مسار الرفع بيقبل مستند على العربية من جلسة مكتب · (٢) الزرار موجود في شاشة العربية.
const fs = require('node:fs'), path = require('node:path');
const N = require('./_named')('TRUCK-DOC-UPLOAD-NO-UI');
const H = require('./_evharness').boot('truckdocui');
(async () => {
  const ck = H.sess(H.user('qa-ops-td', 'operations'));
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'TD-TRK', type: 'تريلا', status: 'متاحة', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', is_test: 0 }, 'test'));
  const { DatabaseSync } = require('node:sqlite');
  const raw = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db'));
  try { raw.prepare('UPDATE trucks SET is_test=0 WHERE code=?').run(truck); } finally { raw.close(); }
  const r = await H.call('POST', '/api/attachments', { cookie: ck, body: { entity: 'trucks', code: truck, kind: 'رخصة عربية', name: 'lic.png', reason: 'صاحب العربية بعت الرخصة واترفعت من المكتب', source: 'camera', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' } });
  N.ok(r.status === 200 || r.status === 201, 'مسار رفع مستند العربية بيقبل الرفع من جلسة مكتب', String(r.status) + ' ' + String(r.body || '').slice(0, 140));
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8').split('\n');
  const idx = app.findIndex((l) => l.includes('truckDocUpload('));
  N.ok(idx >= 0, 'الزرار موجود في الواجهة (public/app.js) وبيبعت للمسار', idx >= 0 ? 'public/app.js:' + (idx + 1) : 'مش موجود');
  N.done();
})();
