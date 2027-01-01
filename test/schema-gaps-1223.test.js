'use strict';
// 2026-12-23 — بنود ٧ موانع في مجالي: أعمدة/جداول ناقصة بين الكود والمخطط.
// كل فحص بيثبت الحالة اللي كانت بتوقع على برود، وبعد الإصلاح بتنجح.
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const DIR = require('./_drill').mk('sgap-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const D = require('../db');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };

// ١) OWNER-RECOVERY-8COLS: على برود الجدول متعرّف بشكل الفورم (reference/cookie_digest) —
//    والمسار المؤجَّل كان بيحاول يكتب (method/status/ip) فيه ⇒ ٥٠٠. بقى ليه جدوله.
D.db.exec("CREATE TABLE IF NOT EXISTS owner_recovery_requests (reference TEXT PRIMARY KEY, cookie_digest TEXT UNIQUE NOT NULL, requested_at INTEGER NOT NULL, pending_until INTEGER NOT NULL, owner_id INTEGER, activated_at INTEGER, active_until INTEGER, used_at INTEGER, attempts INTEGER NOT NULL DEFAULT 0)");
let orOk = false, orErr = '';
try {
  require('../ownerrecovery').ensure();
  D.db.prepare('INSERT INTO owner_recovery_requests_v2(method,code_id,requested_at,activate_at,status,ip) VALUES(?,?,?,?,?,?)').run('code', 1, 'x', 'y', 'pending', '1.1.1.1');
  orOk = true;
} catch (e) { orErr = e.message; }
ok(orOk, '١) مسار الاسترجاع المؤجَّل بيكتب في جدوله (مش في جدول الفورم)', orErr);

// ٢) TRUCKS-TRAILER-PLATE-COLUMN-MISSING
let tcol = [];
try { tcol = D.db.prepare('PRAGMA table_info("trucks")').all().map((c) => c.name); } catch (e) {}
ok(tcol.includes('trailer_plate'), '٢) trucks.trailer_plate موجودة بعد الإقلاع');

// ٣) SESSIONS-ACTIVE-COLUMN-MISSING — التقرير بيرجّع رقم مش null
D.db.prepare('INSERT INTO sessions(token,user_id,expires,created) VALUES(?,?,?,?)').run('t-old', 1, Date.now() - 1000, Date.now() - 5000);
D.db.prepare('INSERT INTO sessions(token,user_id,expires,created) VALUES(?,?,?,?)').run('t-new', 1, Date.now() + 3600000, Date.now());
const TM = require('../teamroles');
let sec = null, tmErr = '';
try { const T = TM.create({ db: D.db, D: D }); sec = T.securityReport('2026-12-23'); } catch (e) { tmErr = e.message; }
ok(sec && typeof sec.sessions === 'number' && sec.sessions >= 1, '٣) تقرير الأمن بيرجّع عدد جلسات (مش null)', sec ? JSON.stringify({ sessions: sec.sessions, pending: sec.pending_devices }) : (tmErr || 'مفيش تقرير'));

// ٤) SCHEMA-SCAN-GATE — الماسح نفسه كبوابة: أي عمود ناقص = فشل
let scan = '', scanErr = '';
// DEF-138 (٣١ ديسمبر ٢٠٢٦): كان بياخد قالب الاسترجاع (مبني من `prod-schema-1226.sql` + ترحيلات قديمة)،
//   فالفحص بيقيس مخطط **قديم** مش مخطط الكود الحالي — و`execFileSync` بيرمي على exit!=0 فيضيع الـstdout
//   ويبقى عندنا «فشل» بلا رقم. الصح: قاعدة مبنية من الكود الحالي (DIR/app.db) + قراءة الـstdout حتى مع الفشل.
const tplDb = path.join(DIR, 'app.db');
// القاعدة دي لازم تكون قاعدة **بعد إقلاع كامل** (كل الموديولات عملت جداولها) — `require('../db')` لوحده
//   بيسيب جداول كتير مش متعملة فيطلع «ناقص» كذاب. فبنعمل إقلاع كامل في عملية منفصلة على نفس المجلد.
try { execFileSync(process.execPath, ['-e', "require(" + JSON.stringify(path.join(__dirname, '_evharness')) + ").boot('sgapscan').done()"], { encoding: 'utf8', timeout: 180000, env: Object.assign({}, process.env, { DATA_DIR: DIR }) }); } catch (e) { }
try { scan = execFileSync(process.execPath, [path.join(__dirname, '..', 'ops', 'sql-cols-scan.js'), path.join(__dirname, '..'), tplDb], { encoding: 'utf8', timeout: 180000 }); } catch (e) { scan = String((e && e.stdout) || ''); scanErr = String(e.message || e); }
const probs = /PROBLEMS=(\d+)/.exec(scan);
ok(probs && probs[1] === '0', '٤) بوابة الماسح: صفر عمود/جدول ناقص', probs ? 'PROBLEMS=' + probs[1] : scanErr.slice(0, 120));

// ٥) SCHEMA-OBJECTS: views/triggers/indexes اللي في schema.sql — بعد الإقلاع مفيش ناقص
let missN = -1, missNames = '';
try {
  const fs = require('node:fs');
  const SO = require('../ops/schema-objects');
  const m = SO.missing(D.db, fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8'), { existingTablesOnly: true });
  missN = m.length; missNames = m.map((x) => x.kind + ':' + x.name).slice(0, 6).join(' , ');
} catch (e) { missNames = e.message; }
ok(missN === 0, '٥) مفيش view/trigger/index ناقص بعد الإقلاع', 'ناقص=' + missN + ' ' + missNames);

console.log((bad ? 'FAIL' : 'OK') + ' sgap — ' + (n - bad) + '/' + n);
process.exit(bad ? 1 : 0);
