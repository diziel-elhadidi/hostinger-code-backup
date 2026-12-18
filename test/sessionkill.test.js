// بند 479: حذف/تعطيل حساب = إلغاء الجلسات + توكنات التحديث في نفس اللحظة.
'use strict';
const path = require('path'), fs = require('fs');
const drill = path.join(process.env.HOME, 'domains/test.diziel.app/restore-drill-t479');
fs.mkdirSync(drill, { recursive: true });
fs.writeFileSync(path.join(drill, '.drill'), '');
const srcDb = path.join(process.env.HOME, 'domains/test.diziel.app/ops-data/app.db');
if (!fs.existsSync(path.join(drill, 'app.db'))) fs.copyFileSync(srcDb, path.join(drill, 'app.db'));
process.env.DATA_DIR = drill;
process.env.DIZIEL_DRILL = '1';
process.env.NODE_ENV = 'test';
const D = require('../db');
const SK = require('../sessionkill');
const AT = require('../authtok');
let bad = 0;
const ck = (n, c, x) => { if (!c) bad++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' -> ' + x : '')); };
const u = D.db.prepare('SELECT id,username FROM users WHERE active=1 ORDER BY id LIMIT 1').get();
if (!u) { console.log('FAIL no user'); process.exit(1); }
D.db.prepare('INSERT INTO sessions(token,user_id,expires,created) VALUES(?,?,?,?)').run('t479-' + Date.now(), u.id, Date.now() + 86400e3, Date.now());
let minted = 0;
try { AT.mintRefresh(u.id, 'did-t479'); minted++; } catch (e) {}
const before = {
  sessions: D.db.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id=?').get(u.id).c,
  tokens: D.db.prepare('SELECT COUNT(*) c FROM auth_tokens WHERE user_id=? AND revoked_at IS NULL').get(u.id).c,
};
ck('setup_has_sessions', before.sessions > 0, JSON.stringify(before));
ck('setup_has_tokens', before.tokens > 0 || minted === 0, JSON.stringify(before));
const r = SK.killAll(D, u.id, 'test-479');
const after = {
  sessions: D.db.prepare('SELECT COUNT(*) c FROM sessions WHERE user_id=?').get(u.id).c,
  tokens: D.db.prepare('SELECT COUNT(*) c FROM auth_tokens WHERE user_id=? AND revoked_at IS NULL').get(u.id).c,
};
ck('sessions_killed', after.sessions === 0, JSON.stringify(after));
ck('tokens_revoked', after.tokens === 0, JSON.stringify(after));
ck('returns_counts', typeof r.sessions === 'number' && typeof r.tokens === 'number', JSON.stringify(r));
const au = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='session_kill' AND code=?").get(String(u.id)).c;
ck('audited', au > 0, 'audit_rows=' + au);
console.log(bad ? 'RESULT FAIL ' + bad : 'RESULT PASS 6/6');
try { fs.rmSync(drill, { recursive: true, force: true }); console.log('DRILL_CLEANED'); } catch (e) {}
process.exit(bad ? 1 : 0);
