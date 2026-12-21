'use strict';
// اختبار ترقيم الشاشات والأزرار: الترقيم ثابت، وكل صف في الجرد زرار مستقل، واللي بلا اسم بيتعلم unlabeled.
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const S = require('../scripts/screens-seed');
let fails = 0; const ok = (c, l) => { if (!c) { fails++; console.log('✗ ' + l); } else console.log('✓ ' + l); };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'screens-'));
const csv = path.join(dir, 'inv.csv');
fs.writeFileSync(csv, 'file,screen,screen_roles,button_label,button_id,handler,button_gate\n' +
  'a.js,pageB,,حفظ,b1,() => save(1),\n' +
  'a.js,pageB,,,b2,() => close(1),\n' +
  'a.js,pageB,,حفظ,b1,() => save(1),\n' +
  'c.js,pageA,,فتح,a1,() => open(1),\n', 'utf8');
const db = new DatabaseSync(path.join(dir, 'app.db'));
const r1 = S.seed(db, csv);
ok(r1.screens === 2, 'شاشتين اتزرعوا');
ok(r1.buttons === 4, 'كل صف في الجرد = زرار (٤ صفوف) — التكرار ماتشالش');
ok(r1.unlabeled === 1, 'الزرار اللي بلا اسم اتعلّم unlabeled');
const a = db.prepare("SELECT screen_no FROM screens WHERE screen_name='pageA'").get();
const b = db.prepare("SELECT screen_no FROM screens WHERE screen_name='pageB'").get();
ok(a.screen_no === 1 && b.screen_no === 2, 'الترقيم أبجدي (pageA=1, pageB=2)');
const nums = db.prepare('SELECT button_no FROM buttons WHERE screen_no=? ORDER BY button_no').all(b.screen_no).map((x) => x.button_no);
ok(JSON.stringify(nums) === '[1,2,3]', 'أزرار الشاشة مرقّمة ١..n بترتيب الجرد');
const r2 = S.seed(db, csv);
ok(r2.added_buttons === 0 && r2.added_screens === 0, 'إعادة التشغيل مابتضيفش ومابتغيّرش الترقيم');
ok(db.prepare('SELECT COUNT(*) c FROM buttons').get().c === 4, 'العدد ثابت بعد إعادة التشغيل');
try { db.close(); } catch (e) { /* ignore */ }
try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
console.log(fails ? 'FAILED: ' + fails : 'تمام: 0 فشل');
process.exit(fails ? 1 : 0);
