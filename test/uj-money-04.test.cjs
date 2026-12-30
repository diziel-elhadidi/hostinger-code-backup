'use strict';
// test/uj-money-04.test.cjs — بند UJ-MONEY-04: ٤ مشغلات على برود مكتوبة بنص بين تنصيص مزدوج،
// والحذف على truck_agent_links · driver_links · truck_owner_links · op_stage_events كان بيرمي no such column.
// المشغلات مش في الريبو (اتعملت على القاعدة مباشرة)، فالحارس لازم يفحص القاعدة نفسها — والاختبار ده
// بيثبت إن الفحص بيكشف، والإصلاح بيرجّع الحذف، ومفيش مشغل في كود الريبو مكتوب بالشكل الغلط.
const path = require('node:path'); const fs = require('node:fs'); const { DatabaseSync } = require('node:sqlite');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const DQT = require('../dqtrig');

// قاعدة مؤقتة مستقلة — الاختبار مش محتاج قاعدة التطبيق
const tmp = path.join(require('node:os').tmpdir(), 'dqtrig-' + process.pid + '.db');
try { fs.unlinkSync(tmp); } catch (e) {}
const db = new DatabaseSync(tmp);

db.exec("CREATE TABLE truck_agent_links (id INTEGER PRIMARY KEY, truck TEXT, agent TEXT)");
db.exec("CREATE TABLE deleted_rows (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, tbl TEXT, code TEXT, row_json TEXT, src TEXT)");
db.exec("INSERT INTO truck_agent_links(truck,agent) VALUES('T-1','A-1')");
// نفس شكل المشغل المكسور على برود: نص بين تنصيص مزدوج جوه VALUES
db.exec('CREATE TRIGGER trg_del_truck_agent_links AFTER DELETE ON truck_agent_links BEGIN INSERT INTO deleted_rows(at,tbl,code,row_json,src) VALUES ("truck_agent_links",1,"T-1","{}","trigger"); END');

const bad0 = DQT.scan(db);
ok(bad0.length === 1 && bad0[0].name === 'trg_del_truck_agent_links', 'الفحص بيكشف المشغل المكسور بالاسم', JSON.stringify(bad0.map((b) => b.name)));

// الحذف مقفول فعلًا — ده العيب نفسه
let delErr = null;
try { db.prepare("DELETE FROM truck_agent_links WHERE id=1").run(); } catch (e) { delErr = e; }
ok(!!delErr && /no such column|no such table/i.test(String(delErr.message)), 'قبل الإصلاح: DELETE بيرمي (الحذف مقفول)', delErr ? String(delErr.message).slice(0, 80) : 'عدّى');
// النسخ الاحتياطي بيتوقف وهو مكسور — نسخة تتاخد دلوقتي بتحفظ العيب جواها
const br0 = DQT.blockReason(db);
ok(!!br0 && /موقوف/.test(br0), 'النسخ الاحتياطي موقوف ومعه سبب مكتوب وهو مكسور', br0 ? br0.slice(0, 70) : 'null');

// الإصلاح
const rep = DQT.repair(db);
ok(rep.found === 1 && rep.fixed.length === 1 && rep.failed.length === 0, 'الإصلاح بيعيد إنشاء المشغل', JSON.stringify(rep));
ok(DQT.scan(db).length === 0, 'بعد الإصلاح: صفر مشغلات بنص بين تنصيص مزدوج');
let delErr2 = null, n = null;
try { db.prepare("DELETE FROM truck_agent_links WHERE id=1").run(); n = db.prepare("SELECT count(*) c FROM truck_agent_links").get().c; } catch (e) { delErr2 = e; }
ok(!delErr2, 'بعد الإصلاح: DELETE شغال', delErr2 ? String(delErr2.message).slice(0, 80) : '');
ok(n === 0, 'الصف اتحذف فعلًا (مش مجرد إن الأمر عدّى)', String(n));
ok(DQT.assertClean(db) === true, 'assertClean بيعدي على قاعدة نضيفة');
ok(DQT.blockReason(db) === null, 'بعد الإصلاح: مفيش منع للنسخ الاحتياطي', String(DQT.blockReason(db)));
// الإصلاح على قاعدة نضيفة مايعملش حاجة (idempotent)
const rep2 = DQT.repair(db);
ok(rep2.found === 0 && rep2.fixed.length === 0, 'الإصلاح على قاعدة نضيفة = صفر تغيير', JSON.stringify(rep2));
db.close();

// حارس الريبو: أي CREATE TRIGGER في الكود مكتوب بنص بين تنصيص مزدوج = فشل
const root = path.join(__dirname, '..');
const hits = [];
const SKIP = new Set(['node_modules', '.git', 'backups', 'tmp', 'vendor', 'pylibs', 'deploys', 'site-preview', 'fonts']);
function walk(dir) {
  for (const f of fs.readdirSync(dir)) {
    if (SKIP.has(f)) continue;
    const p = path.join(dir, f); let st; try { st = fs.statSync(p); } catch (e) { continue; }
    if (st.isDirectory()) { walk(p); continue; }
    if (!/\.(js|cjs|mjs|sql)$/.test(f)) continue;
    if (p.startsWith(path.join(root, 'test') + path.sep)) continue;   // التيستات فيها نماذج مشغلات مقصودة
    const src = fs.readFileSync(p, 'utf8');
    if (!/CREATE\s+TRIGGER/i.test(src)) continue;
    // كل عبارة CREATE TRIGGER لحد END;
    const re = /CREATE\s+TRIGGER[\s\S]*?END\s*;?/gi; let m;
    while ((m = re.exec(src))) { if (/VALUES\s*\(\s*"/.test(m[0])) hits.push(path.relative(root, p)); }
  }
}
walk(root);
ok(hits.length === 0, 'مفيش مشغل في كود الريبو مكتوب بنص بين تنصيص مزدوج', hits.slice(0, 5).join(' · '));

try { fs.unlinkSync(tmp); } catch (e) {}
// الربط: النسخ الاحتياطي فعلاً بيسأل قبل ما ينسخ، والتنبيه بيوصل للأدمن مش لوج بس
const bx = fs.readFileSync(path.join(root, 'backupx.js'), 'utf8');
ok(/dqtrig'\)\.blockReason\(D\.db\)/.test(bx) && /backup_blocked_dqtriggers/.test(bx), 'backupx.run بيمنع النسخة ويسجلها في التدقيق', '');
const dbs = fs.readFileSync(path.join(root, 'db.js'), 'utf8');
ok(/dqtrig'\)\.bootCheck\(db/.test(dbs), 'الفحص بيتنادى وقت الإقلاع', '');
ok(/notify'\)\.notify\(ids/.test(dbs) && /role='admin'/.test(dbs), 'التنبيه إشعار للأدمن النشطين — مش لوج بس', '');

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
