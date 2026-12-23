'use strict';
// needs: empty-db — التيست بيفترض قاعدة فاضية (بيانات البذر من القاعدة الحقيقية بتخليه يفشل في الران الكامل).
// test/trip-stage-notify-4.test.cjs — بند ٤ (باتش ٢٠): إشعار على تغيّر حالة النقلة نفسها (تحميل/طريق/تسليم).
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || process.env.TSN_DIR || path.join(__dirname, '..', '.testdata-tsn4');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const NT = require('../notify');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const db = D.db;

// تجهيز: طرفين + حساب عمليات + حساب عميل + نقلة
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) {}   // عمود موجود على الحي، مش في سكيما الكود
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-4','عميل بند ٤','عميل مباشر','نشط','معتمد')").run();
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('SP-4','مورد بند ٤','مورد','نشط','معتمد')").run();
const mkUser = (name, role, party) => { const h = D.hashPw('pw'); return Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(name, name, role, party || null, h.salt, h.hash).lastInsertRowid); };
const uOps = mkUser('opsm4', 'ops_mgr');
const uClient = mkUser('cl4', 'portal', 'CL-4');
const uActor = mkUser('actor4', 'operations');
const cols = db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
const row = { code: 'OP-4', status: 'تم التحميل', approval: 'معتمد', client: 'CL-4', supplier: 'SP-4', start_date: '2026-12-18' };
const use = Object.keys(row).filter((k) => cols.includes(k));
db.prepare('INSERT INTO operations(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => row[k]));

const notes = () => db.prepare('SELECT user_id,title,tag FROM notifications').all();

// ---- ١) تغيّر الحالة يبعت إشعار للستاف وللطرف ----
NT.tripStage('OP-4', 'في الطريق', { id: uActor });
let n = notes();
ok(n.length >= 1, 'تغيّر الحالة ولّد إشعارات', JSON.stringify(n));
ok(n.some((x) => x.user_id === uOps), 'مسؤول التشغيل وصله إشعار');
ok(NT.party('CL-4').includes(uClient), 'حساب العميل بيتحدد كطرف مستلم (party)');
ok(!n.some((x) => x.user_id === uActor), 'اللي عمل التغيير ما بيوصلهوش إشعار على نفسه');
ok(n.every((x) => /stage-OP-4-في الطريق/.test(String(x.tag || ''))) === true, 'التاج مربوط بالنقلة والمرحلة (مفيش تكرار)');

// ---- ٢) UJ-CLOSE-08: الإقفال بيوصل للعميل بنص العميل، والنص المالي الداخلي للستاف بس ----
db.prepare('DELETE FROM notifications WHERE user_id>0').run();   // مسح مشروط: الحذف الكامل ممنوع في db.js
NT.tripStage('OP-4', 'مقفلة مالياً', { id: uActor });
n = notes();
ok(n.some((x) => x.user_id === uOps), 'الإقفال المالي بيوصل للستاف');
ok(!n.some((x) => x.user_id === uClient && /مالي/.test(String(x.title || ''))), 'UJ-CLOSE-08: العميل ما بياخدش النص المالي الداخلي', JSON.stringify(n.filter((x) => x.user_id === uClient).map((x) => x.title)));
// إشعار العميل نفسه على الإقفال بيتغطى في test/uj-close-08-client-notified.test.js (فيه طرف عميل موصول بالنقلة)

// ---- ٣) مرحلة غير معروفة = مفيش إشعار ----
db.prepare('DELETE FROM notifications WHERE user_id>0').run();   // مسح مشروط: الحذف الكامل ممنوع في db.js
const r = NT.tripStage('OP-4', 'مرحلة مخترعة', { id: uActor });
ok(notes().length === 0 && (r === 0 || r == null), 'مرحلة غير معروفة ما بتولّدش إشعار');

// ---- ٤) نقلة مش موجودة = مفيش انهيار ----
let threw = false; try { NT.tripStage('OP-NOPE', 'في الطريق', { id: uActor }); } catch (e) { threw = true; }
ok(threw === false, 'نقلة غير موجودة ما بتكسرش (safe)');

// ---- ٥) الربط الفعلي: server.js بينادي tripStage على تغيير الحالة ----
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/if \(e === 'operations' && 'status' in patch\) NT\.tripStage\(/.test(srv), 'السيرفر بينادي tripStage لما حالة النقلة تتغيّر');

console.log('\n' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
