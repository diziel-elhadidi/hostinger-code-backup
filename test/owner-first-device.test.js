// بند 348 (2026-12-17، قرار محمد عبر main): أول جهاز للمالك لازم يفضل pending — ممنوع أي اعتماد تلقائي.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os');
const tmp = path.join(process.env.HOME, 'domains/test.diziel.app/restore-drill-t348');
fs.mkdirSync(tmp, { recursive: true }); fs.writeFileSync(path.join(tmp, '.drill'), '');
const src = path.join(process.env.HOME, 'domains/test.diziel.app/ops-data/app.db');
fs.copyFileSync(src, path.join(tmp, 'app.db'));
process.env.DATA_DIR = tmp;
process.env.DIZIEL_DRILL = '1';
process.env.NODE_ENV = 'test';
const D = require('../db');
const DV = require('../devices');
const out = [];
const owner = D.db.prepare("SELECT id,username,email FROM users WHERE role='admin' ORDER BY id LIMIT 1").get();
if (!owner) { console.log('FAIL no admin row'); process.exit(1); }
const BX = require('../backupx'); BX.ownerNames = () => [String(owner.username).toLowerCase()];
console.log('OWNER ' + owner.username);
D.db.prepare('DELETE FROM registered_devices WHERE user_id=?').run(owner.id);
// 1) أول جهاز، والحساب مالوش إيميل شغّال → لازم pending + need_admin
D.db.prepare('UPDATE users SET email=NULL WHERE id=?').run(owner.id);
const u1 = Object.assign({}, owner, { email: null });
const r1 = DV.ownerGate(u1, 'did-test-1', 'Mozilla/5.0 test', '10.9.9.1');
const row1 = D.db.prepare('SELECT status,approved_by FROM registered_devices WHERE user_id=? AND did=?').get(owner.id, 'did-test-1');
out.push(['first_noemail', r1 && r1.action, row1 && row1.status, row1 && row1.approved_by]);
// 2) جهاز تاني وأول جهاز معتمد موجود → لازم pending برضه
D.db.prepare("UPDATE registered_devices SET status='approved', approved_by='owner' WHERE user_id=? AND did='did-test-1'").run(owner.id);
const r2 = DV.ownerGate(u1, 'did-test-2', 'Mozilla/5.0 test', '10.9.9.2');
const row2 = D.db.prepare('SELECT status,approved_by FROM registered_devices WHERE user_id=? AND did=?').get(owner.id, 'did-test-2');
out.push(['second_device', r2 && r2.action, row2 && row2.status, row2 && row2.approved_by]);
// 3) نفس الجهاز المعتمد → مسموح (null)
const r3 = DV.ownerGate(u1, 'did-test-1', 'Mozilla/5.0 test', '10.9.9.1');
out.push(['approved_device', String(r3)]);
let bad = 0;
for (const o of out) console.log('CASE ' + JSON.stringify(o));
if (out[0][1] !== 'login_owner_device_pending' || out[0][2] !== 'pending' || out[0][3]) { console.log('FAIL first device not pending'); bad++; }
if (out[1][2] !== 'pending' || out[1][3]) { console.log('FAIL second device auto-approved'); bad++; }
if (out[2][1] !== 'null') { console.log('FAIL approved device blocked'); bad++; }
console.log(bad ? 'RESULT FAIL ' + bad : 'RESULT PASS 3/3');

process.exit(bad ? 1 : 0);
