'use strict';
// ============================================================================
// test/p14-carrier-equipment.test.js — بند ١٤: عدادات معدات تأمين الحمولة عند الناقلين
//   تتسجل وتتحقق — ومش أصول لينا
//   node test/p14-carrier-equipment.test.js
// ============================================================================
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const eq = (g, w, label) => ok(+g === +w, label, `متوقع ${w} · طلع ${g}`);

const DIR = fs.mkdtempSync(path.join(os.homedir(), '.p14-'));
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, user TEXT, action TEXT, entity TEXT, code TEXT, detail TEXT)`);
const settings = {};
const stub = (rel, exports) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('../db', {
  DATA_DIR: DIR, db, now: () => '2026-12-18T01:00:00.000Z', getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; },
  getRow: () => null, bump: () => {}, noTest: () => '', prepare: (q) => db.prepare(q),
  audit: (u, a, e, c, d) => db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)').run('x', u, a, e, c, JSON.stringify(d)),
});
let CE;
try { CE = require('../carrierequip'); }
catch (e) { console.log('✗ تحميل carrierequip فشل: ' + (e && e.message)); process.exit(1); }

// ---------- ١) الأنواع ومدة الصلاحية من الإعدادات ----------
eq(CE.kinds().length, 6, '٦ أنواع معدات افتراضية');
ok(CE.kinds().includes('أحزمة تثبيت'), 'منها أحزمة التثبيت');
eq(CE.checkDays(), 180, 'صلاحية الفحص ١٨٠ يوم افتراضيًا');
settings.equip_check_days = 90;
eq(CE.checkDays(), 90, 'مدة الصلاحية بتتغير من الإعدادات');
settings.equip_check_days = 180;

// ---------- ٢) ناقل من غير أي تسجيل: كله ناقص ----------
const s0 = CE.status('SUP-1', '2026-12-18');
ok(s0.ok === false, 'ناقل من غير تسجيل: مش مكتمل');
eq(s0.problems.length, 6, 'كل الأنواع ناقصة');
ok(s0.items.every(x => x.missing === true && x.qty === 0), 'كل نوع عدده صفر');

// ---------- ٣) تسجيل فحص ----------
const r = CE.check({ supplier: 'SUP-1', at_date: '2026-12-18', items: [
  { kind: 'أحزمة تثبيت', qty: 12 }, { kind: 'مشمعات (طرابيل)', qty: 2 }, { kind: 'أختام رصاص', qty: 50 },
  { kind: 'طفايات حريق', qty: 1 }, { kind: 'مثلث تحذير', qty: 2 }, { kind: 'حمالات (وايرات)', qty: 4 },
] }, 'ops1');
eq(r.saved.length, 6, 'اتسجل ٦ أنواع');
ok(r.valid_until === '2027-06-16', 'صلاحية الفحص ١٨٠ يوم من ١٨ ديسمبر = ١٦ يونيو ٢٠٢٧', r.valid_until);
const s1 = CE.status('SUP-1', '2026-12-18');
ok(s1.ok === true, 'بعد التسجيل: الناقل مكتمل');
eq(s1.items.find(x => x.kind === 'أحزمة تثبيت').qty, 12, 'عدد الأحزمة ١٢');
ok(s1.items.every(x => x.expired === false), 'مفيش نوع منتهي');

// ---------- ٤) الفحص بينتهي مع الوقت ----------
const s2 = CE.status('SUP-1', '2027-06-17');
ok(s2.ok === false, 'بعد ١٨٠ يوم: مش مكتمل');
eq(s2.problems.length, 6, 'كل الأنواع محتاجة إعادة فحص');
ok(s2.items.every(x => x.expired === true), 'كلها منتهية');

// ---------- ٥) نوع ناقص = مش مكتمل ----------
CE.check({ supplier: 'SUP-2', at_date: '2026-12-18', items: [{ kind: 'أحزمة تثبيت', qty: 0 }, { kind: 'طفايات حريق', qty: 1 }] }, 'ops1');
const s3 = CE.status('SUP-2', '2026-12-18');
ok(s3.ok === false, 'ناقل ناقصه أنواع: مش مكتمل');
ok(s3.problems.includes('أحزمة تثبيت'), 'الأحزمة بعدد صفر معلّمة ناقصة');

// ---------- ٦) قايمة المشاكل ----------
const probs = CE.problemList();
ok(probs.length === 1 && probs[0].supplier === 'SUP-2', 'قايمة المشاكل فيها الناقل الناقص بس (SUP-1 مكتمل لحد النهاردة)', JSON.stringify(probs.map(x => x.supplier)));

// ---------- ٧) الحمايات ----------
let threw = 0;
try { CE.check({ supplier: '', items: [{ kind: 'أحزمة تثبيت', qty: 1 }] }, 'x'); } catch (e) { threw++; }
ok(threw === 1, 'من غير كود ناقل: مرفوض');
threw = 0;
try { CE.check({ supplier: 'SUP-1', items: [{ kind: 'نوع غلط', qty: 1 }] }, 'x'); } catch (e) { threw++; }
ok(threw === 1, 'نوع معدة غير معروف: مرفوض');
threw = 0;
try { CE.check({ supplier: 'SUP-1', items: [{ kind: 'أحزمة تثبيت', qty: -3 }] }, 'x'); } catch (e) { threw++; }
ok(threw === 1, 'عدد سالب: مرفوض');
threw = 0;
try { CE.check({ supplier: 'SUP-1', items: [] }, 'x'); } catch (e) { threw++; }
ok(threw === 1, 'من غير أي عدد: مرفوض');

// ---------- ٨) التدقيق ----------
const aud = db.prepare("SELECT COUNT(*) n FROM audit WHERE action='carrier_equipment_check'").get().n;
ok(aud >= 2, 'كل فحص بيتسجل في التدقيق', 'العدد: ' + aud);

// ---------- ٩) مش أصول لينا: مفيش أي أثر على جدول أصول/قيمة ----------
const src = fs.readFileSync(path.join(__dirname, '..', 'carrierequip.js'), 'utf8');
ok(!/INSERT INTO (trucks|assets|fixed_assets)/.test(src), 'مفيش أي كتابة على جدول أصول أو شاحنات — التسجيل في جدول المعدات بس');
ok(/carrier_equipment/.test(src), 'البيانات في جدول مستقل اسمه carrier_equipment');

// ---------- ١٠) route(): المسار بيرد ٢٠٠ من غير ReferenceError ----------
(async () => {
  let got = null; const resStub = {};
  const routed = await CE.route({ p: ['carrier-equipment'], method: 'GET', u: { role: 'admin', username: 't' },
    res: resStub, send: (r, st, body) => { got = { r, st, body }; },
    readBody: async () => ({}), forbid: (m) => { throw new Error(m); }, bad: (m) => { throw new Error(m); } });
  ok(routed === true, 'route بيمسك /api/carrier-equipment');
  ok(!!got && got.st === 200 && got.r === resStub, 'route بيرد ٢٠٠ على res اللي جاي من ctx');
  ok(!!got && got.body && Array.isArray(got.body.kinds) && Array.isArray(got.body.problems), 'رد route فيه kinds وproblems');
  try { db.close(); fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
  process.exit(fails ? 1 : 0);
})();
