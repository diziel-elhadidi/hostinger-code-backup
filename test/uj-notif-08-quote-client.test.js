'use strict';
// ============================================================================
// UJ-NOTIF-08 — العميل بيتبلغ بعرض السعر اللي طلع، ومفيش إشعار لطرف مش محدد
//   القديم: العرض الصادر كان بيتبعت للمديرين بس؛ العميل ما كانش بيوصله أي إشعار.
//   الجديد: العميل = client العرض/الطلب. مفيش عميل → مفيش إشعار + سطر تدقيق
//   notify_skipped_no_client. ونفس القاعدة مركزية: أي إشعار بلا مستلمين بيتسجل
//   notify_skipped_no_recipients ومابيتبعتش.
//   node test/uj-notif-08-quote-client.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-notif-08-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const db = D.db;
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) { }

// ---------- ١) القاعدة المركزية: إشعار بلا مستلمين بيتسجل ومابيتبعتش ----------
const N = require(path.join(ROOT, 'notify'));
const before = db.prepare("SELECT COUNT(*) n FROM notifications").get().n;
const sent = N.notify([], { title: 'إشعار بلا مستلم', body: 'x', url: '/staff/#/operations', type: 'trip', kind: 'x' });
ok(sent === 0, 'إشعار بلا مستلمين مابيتبعتش', sent);
ok(db.prepare("SELECT COUNT(*) n FROM notifications").get().n === before, 'مفيش صف إشعار اتكتب');
const skip = db.prepare("SELECT * FROM audit WHERE action='notify_skipped_no_recipients'").all();
ok(skip.length >= 1, 'اتسجل في التدقيق: notify_skipped_no_recipients', skip.length);

// ---------- ٢) الكود نفسه: الإصدار بيبعت للعميل، وبيتخطى لو مفيش عميل ----------
const src = fs.readFileSync(path.join(ROOT, 'salesquotes.js'), 'utf8');
const issueBlock = (() => { const i = src.indexOf("'issue', 'sales_quotes'"); return i < 0 ? '' : src.slice(i, i + 2600); })();
ok(/UJ-NOTIF-08/.test(issueBlock), 'الإصدار فيه إشعار العميل (UJ-NOTIF-08)');
ok(/NT\.party\(cli\)/.test(issueBlock), 'المستلمين من طرف العميل (client) مش أي حد تاني');
ok(/notify_skipped_no_client/.test(issueBlock), 'مفيش عميل = تسجيل تخطي بدل إرسال');
ok(/type: 'offers'/.test(issueBlock) && /kind: 'quote_sent'/.test(issueBlock), 'الإشعار متصنّف offers/quote_sent');
ok(/\/client\/#\/quotes\//.test(issueBlock), 'الإشعار بيفتح شاشة عروض الأسعار عند العميل');

// ---------- ٣) سلوك فعلي: طرف ليه حساب بوابة بيوصل له الإشعار ----------
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-Q1','عميل عرض','عميل مباشر','نشط','معتمد')").run();
const h = D.hashPw('pw');
const uClient = Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run('clq1', 'عميل عرض', 'portal', 'CL-Q1', h.salt, h.hash).lastInsertRowid);
const ids = N.party('CL-Q1');
ok(ids.length === 1 && ids[0] === uClient, 'طرف العميل بيرجّع حسابه', JSON.stringify(ids));
N.notify(ids, { title: 'وصل عرض سعرك', body: 'عرض السعر SQ-1 جاهز.', url: '/client/#/quotes/SQ-1', type: 'offers', kind: 'quote_sent' });
const row = db.prepare('SELECT * FROM notifications WHERE user_id=?').get(uClient);
ok(!!row && /عرض سعرك/.test(String(row.title || '')), 'العميل وصله إشعار العرض', row && row.title);
ok(row && String(row.url || '').includes('/client/#/quotes/'), 'الإشعار بيفتح شاشة العروض', row && row.url);
ok(N.party('') === null || (Array.isArray(N.party('')) && N.party('').length === 0), 'طرف فاضي ما بيرجّعش مستخدمين', JSON.stringify(N.party('')));

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
