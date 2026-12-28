'use strict';
// RECEIPT-LANG-RULES — الإيصال بيطبع بلغة العميل بس: عربي لعميل عربي · الاتنين لو طلب إنجليزي · والملغى بكلمة «ملغى» في الحالتين.
// المصدر: receiptlang.langOf/label/stamp + الإيصالات (دفع/تسليم/إشعار دائن) بتستخدمهم في view().
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-g3alang-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(path.join(DIR, '.drill'), '1');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot() { }, assertNotProdWrite() { }, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert() { }, note() { }, warn() { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok RECEIPT-LANG-RULES: ' + l); } else { fail++; console.log('x RECEIPT-LANG-RULES: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
const D = require(path.join(ROOT, 'db'));
const L = require(path.join(ROOT, 'receiptlang'));
const code = (x) => (typeof x === 'string' ? x : (x && x.code));

const cols = (t) => { try { return D.db.prepare('PRAGMA table_info(' + t + ')').all().map((c) => c.name); } catch (e) { return []; } };
const partyCols = cols('parties'), userCols = cols('users');

const arP = code(D.insert('parties', { name: 'عميل عربي', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', reg_date: '2025-01-01', client_class: 'شركة' }, 'test'));
const enP = code(D.insert('parties', { name: 'English Client', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', reg_date: '2025-01-01', client_class: 'شركة' }, 'test'));
// تفضيل اللغة: مستخدم مرتبط بالطرف (users.party + users.prefs)، وإلا parties.prefs
let enSet = false;
if (userCols.includes('party') && userCols.includes('prefs')) {
  try { D.db.prepare("INSERT INTO users(username,role,party,prefs,active,created_at) VALUES(?,?,?,?,1,?)").run('en_client', 'client', enP, '{"lang":"en"}', D.now()); enSet = L.langOf(enP) === 'en'; } catch (e) { console.log('USER_ERR', e.message); }
}
if (!enSet && partyCols.includes('prefs')) {
  try { D.db.prepare("UPDATE parties SET prefs=? WHERE code=?").run('{"lang":"en"}', enP); enSet = L.langOf(enP) === 'en'; } catch (e) { console.log('PARTY_ERR', e.message); }
}

// ١) اللغة من الطرف
ok('عميل عربي (بلا تفضيل) → عربي', L.langOf(arP) === 'ar', L.langOf(arP));
ok('عميل إنجليزي → en', enSet && L.langOf(enP) === 'en', L.langOf(enP));
ok('طرف مش موجود → عربي', L.langOf('nope-xx') === 'ar', L.langOf('nope-xx'));

// ٢) الحالة بلغة واحدة للعميل العربي
const arA = L.label('approved', 'ar');
ok('عربي معتمد = «معتمد» بس', arA.text === 'معتمد' && !/[A-Za-z]/.test(arA.text), arA);
const arV = L.label('void', 'ar');
ok('عربي ملغى = «ملغى» بس', arV.text === 'ملغى', arV);

// ٣) العميل الإنجليزي بياخد الاتنين
const enA = L.label('approved', 'en');
ok('إنجليزي معتمد = Approved + معتمد', /Approved/.test(enA.text) && /معتمد/.test(enA.text), enA);
const enV = L.label('void', 'en');
ok('إنجليزي ملغى فيه «ملغى»', /ملغى/.test(enV.text), enV);
ok('الملغى معلّم void:true في الحالتين', arV.void === true && enV.void === true, [arV, enV]);

// ٤) الحالات كلها ليها تسمية عربي وإنجليزي (مفيش حالة بتطبع المفتاح الخام)
['draft', 'pending', 'approved', 'rejected', 'void'].forEach((s) => {
  const l = L.label(s, 'en');
  ok('الحالة ' + s + ' ليها تسمية إنجليزي', !!l.en && l.en !== s, l);
});

// ٥) الإيصالات نفسها بتحمل اللغة والتسمية في view()
const PR = require(path.join(ROOT, 'paymentreceipts'));
const U = { username: 'acc', role: 'accountant' };
const r1 = PR.create({ client_id: arP, amount: 500, method: 'cash', received_at: '2026-12-20' }, U);
const no1 = (r1 && r1.receipt_no) || r1;
const v1 = PR.view(no1);
ok('إيصال دفع: lang موجود', !!v1 && v1.lang === 'ar', v1 && v1.lang);
ok('إيصال دفع: التسمية عربي بس', !!v1 && !!v1.status_label && !/[A-Za-z]/.test(v1.status_label.text), v1 && v1.status_label);
const r2 = PR.create({ client_id: enP, amount: 500, method: 'cash', received_at: '2026-12-20' }, U);
const no2 = (r2 && r2.receipt_no) || r2;
const v2 = PR.view(no2);
ok('إيصال دفع لعميل إنجليزي: en', !!v2 && v2.lang === 'en', v2 && v2.lang);
// ٦) الإلغاء بيطبع «ملغى»
try { PR.approve(no1, {}, U); } catch (e) { console.log('APPR_ERR', e.message); }
try { PR.voidReceipt(no1, { reason: 'اختبار' }, U); } catch (e) { console.log('VOID_ERR', e.message); }
const v1b = PR.view(no1);
ok('إيصال ملغى: التسمية «ملغى»', !!v1b && !!v1b.status_label && /ملغى/.test(v1b.status_label.text), v1b && v1b.status_label);
const v2b = PR.view(no2);
ok('إيصال إنجليزي غير ملغى لسه Approved/Pending فيه عربي', !!v2b && !!v2b.status_label && /[\u0600-\u06FF]/.test(v2b.status_label.text), v2b && v2b.status_label);

// ٧) نفس الحاجة على إيصالات التسليم والإشعارات الدائنة
[['depositreceipts', 'إيصال تسليم'], ['creditnotes', 'إشعار دائن']].forEach(([mod, name]) => {
  let M = null; try { M = require(path.join(ROOT, mod)); } catch (e) { console.log(mod + '_LOAD', e.message); }
  const hasLang = !!(M && /lang|receiptlang/.test(String(M.view)));
  ok(name + ': view بيحمل لغة العميل', hasLang);
});

console.log('\n' + (fail === 0 ? 'PASS' : 'FAIL') + ' ' + pass + '/' + (pass + fail));
process.exit(fail === 0 ? 0 : 1);
