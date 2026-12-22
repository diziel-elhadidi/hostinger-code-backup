'use strict';
// test/_doctruck.js — 2026-12-22: عربية موثّقة ≥٧٠٪ للفيكستشر.
// بعد DOCSCORE-ENFORCE أي نقلة على عربية أقل من ٧٠٪ بتترفض (docscore.js:48 gates.trucks.min=70)،
// فالفيكستشر لازم يحدد النسبة عشان يقيس اللي هو عايز يقيسه، مش البوابة.
// الوصفة من test/docscore.test.js: تأمين معتمد ٣٠ + رخصة ٢٥ + صور معتمدة ١٠ + GPS ١٠ = ٧٥٪
function seedDocumentedTruck(D, code, opts) {
  const DS = require('../docscore');
  const future = (opts && opts.future) || '2027-12-31';
  const by = (opts && opts.by) || 'admin';
  D.db.prepare('UPDATE trucks SET insurance_exp=?, head_exp=?, gps_no=? WHERE code=?').run(future, future, 'GPS-' + code, code);
  const att = (kind) => Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,stored,created_at) VALUES(?,?,?,?,?,?)')
    .run('trucks', code, kind, kind + '.jpg', 'seed-' + kind + '.jpg', new Date().toISOString()).lastInsertRowid);
  DS.approve({ entity: 'trucks', code, kind: 'التأمين', attachment_id: att('التأمين'), by, expires_at: future });
  DS.approve({ entity: 'trucks', code, kind: 'صور العربية', attachment_id: att('صورة العربية — أمامي'), by });
  const c = DS.compute('trucks', code);
  if (!c || !(c.score >= 70)) throw new Error('seedDocumentedTruck: النسبة ' + (c && c.score) + '٪ أقل من ٧٠');
  return c.score;
}
module.exports = { seedDocumentedTruck };
