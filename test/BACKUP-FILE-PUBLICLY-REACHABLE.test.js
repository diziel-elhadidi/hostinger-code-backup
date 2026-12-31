'use strict';
// BACKUP-FILE-PUBLICLY-REACHABLE — بند: «ملف نسخة احتياطية متاح على الويب». المطلوب: مفيش ملف قاعدة
// أو نسخة احتياطية بيتقدّم على HTTP، حتى لو حد عرف المسار.
const N = require('./_named')('BACKUP-FILE-PUBLICLY-REACHABLE');
const H = require('./_evharness').boot('backupurl');
(async () => {
  const paths = ['/backups/', '/backups/app.db', '/backup.zip', '/app.db', '/data/app.db', '/.data/app.db', '/backup-sync.json', '/files/'];
  const open = [];
  for (const p of paths) {
    const r = await H.call('GET', p, {});
    const b = String(r.body || '');
    if (r.status === 200 && (/SQLite format|PK\x03\x04|"backup|\.db/.test(b) || /attachment/.test(String(r.headers && r.headers['content-disposition'] || '')))) open.push(p + ' (' + r.status + ')');
    else if (r.status === 200 && p.endsWith('/')) open.push(p + ' (listing 200)');
  }
  N.ok(open.length === 0, 'مفيش نسخة احتياطية أو قاعدة بيانات متاحة على HTTP', open.join(' · '));
  N.done();
})();
