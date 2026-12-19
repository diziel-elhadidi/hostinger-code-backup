'use strict';
// 2026-12-19 (طلب محمد): المنحة من شاشة صلاحيات IT لازم تتفعّل فعلاً لأي دور، وتنتهي لوحدها، وتتسحب.
// كان has() بيرد false لأي حد مش admin، وgrant() كان بيرفض أي حساب مش أدمن — فالمنحة كانت بتتسجل ومش بتشتغل.
const path = require('node:path');
const fs = require('node:fs');
const DIR = require('./_drill').mk('itperms');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
// envguard بيشترط وجود ملف القاعدة والعلامة جوه مجلد الدريل
try { fs.writeFileSync(path.join(DIR, '.drill'), ''); fs.writeFileSync(path.join(DIR, 'app.db'), ''); } catch (e) { }
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x ? ' — ' + x : '')); } };
const D = require('../db');
const IT = require('../itperms');
const U = { username: 'claude', role: 'reviewer' };
D.db.prepare("INSERT OR IGNORE INTO users(username,name,role,active) VALUES('claude','كلود','reviewer',1)").run();
const own = (D.db.prepare("SELECT username FROM users WHERE username<>'claude' LIMIT 1").get() || {}).username || 'melhadidi';

ok(IT.has(U, 'backup') === false, 'قبل المنحة: ممنوع');
const g1 = IT.grant(own, 'claude', 'backup', 30);
ok(!g1.err, 'المنحة اتعملت لحساب reviewer (كانت بترفض: لازم حساب أدمن شغال)', g1.err);
ok(IT.has(U, 'backup') === true, 'بعد المنحة: مسموح فورًا');
const row = D.db.prepare("SELECT * FROM admin_grants WHERE username='claude' AND section='backup' AND revoked_at IS NULL ORDER BY id DESC LIMIT 1").get();
ok(!!row, 'المنحة اتسجلت في admin_grants');
ok(row && row.expires_at > Date.now(), 'المدة لسه ما انتهتش');
const au = D.db.prepare("SELECT * FROM audit WHERE action='it_grant' AND entity_id='claude' ORDER BY id DESC LIMIT 1").get();
ok(!!au, 'المنحة اتسجلت في سجل التدقيق (it_grant)');

D.db.prepare("UPDATE admin_grants SET expires_at=? WHERE id=?").run(Date.now() - 1000, row.id);
ok(IT.has(U, 'backup') === false, 'بعد انتهاء المدة: ممنوع تلقائيًا');

const g2 = IT.grant(own, 'claude', 'actlog', 7);
ok(!g2.err, 'منحة تانية (7 أيام) اتعملت', g2.err);
ok(IT.has(U, 'actlog') === true, 'المنحة التانية شغالة');
const id2 = D.db.prepare("SELECT id FROM admin_grants WHERE username='claude' AND section='actlog' AND revoked_at IS NULL ORDER BY id DESC LIMIT 1").get().id;
const rv = IT.revoke(own, id2);
ok(!rv.err, 'السحب نجح', rv.err);
ok(IT.has(U, 'actlog') === false, 'بعد السحب: ممنوع');
ok(IT.has(U, 'mail') === false, 'قسم «للمالك فقط» ما بيتمنحش', 'mail');
const bad = IT.grant(own, 'claude', 'mail', 30);
ok(!!bad.err, 'محاولة منح قسم المالك مرفوضة');
const nobody = IT.grant(own, 'ghost-user', 'backup', 30);
ok(!!nobody.err, 'منحة لحساب مش موجود مرفوضة');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
console.log(fail ? ('FAILED — ' + pass + ' نجح · ' + fail + ' فشل') : ('PASSED — ' + pass + ' نجح'));
process.exit(fail ? 1 : 0);
