'use strict';
// UJ-VR-02: كود الدعوة ليه صلاحية ٣٠ يوم، والمنتهي مايتقبلش
const N = require('./_named')('UJ-VR-02');
const D = N.boot();
const IV = N.req('invites');
const id = IV.create('حملة', Object.keys(IV.KINDS_AR)[0], 1, 'named');
const row = D.db.prepare('SELECT * FROM invite_links ORDER BY rowid DESC LIMIT 1').get();
const days = row && row.expires_at ? Math.round((Date.parse(row.expires_at) - Date.now()) / 86400000) : null;
N.ok(days === 30, 'الكود الجديد صلاحيته ٣٠ يوم', 'days=' + days);
try { D.db.prepare('UPDATE invite_links SET expires_at=? WHERE code=?').run('2026-01-01T00:00:00Z', row.code); } catch (e) { }
N.ok(row && !IV.byCode(row.code), 'الكود المنتهي byCode بترفضه', 'اتقبل');
N.done();
