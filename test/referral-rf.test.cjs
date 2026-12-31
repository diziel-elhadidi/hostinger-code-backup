// ITEM: UJ-RF-4.1
'use strict';
// test/referral-rf.test.cjs — UJ-RF-3 · UJ-RF-5 · UJ-RF-6
//   RF-3: مكافأة للمُحال كمان (ناحية تانية على نفس النقلة)
//   RF-5: الصرف رصيد دائن/خصم على حساب الطرف — قيد مالي، مش حالة نصية
//   RF-6: سقف ومدة من الإعدادات + فحص عند الصرف
//   node test/referral-rf.test.cjs
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-rf-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

const D = require('../db');
const RF = require('../referral');

// ---------- RF-6: الإعدادات والسقف والمدة ----------
RF.ensureRewardCols();
const cols = D.db.prepare('PRAGMA table_info(rewards)').all().map((c) => c.name);
for (const c of ['side', 'beneficiary_user', 'expires_at', 'redeemed_at', 'redeemed_ref', 'payout_mode', 'capped']) ok(cols.includes(c), 'عمود rewards.' + c + ' موجود');

D.setSetting('reward_referral_value', 500);
D.setSetting('reward_referee_value', 200);
D.setSetting('reward_cap_egp', 300);
D.setSetting('reward_expiry_days', 90);
D.setSetting('reward_payout_mode', 'credit');
let C = RF.rcfg();
ok(C.referrer === 500 && C.referee === 200, 'القيم من الإعدادات', JSON.stringify(C));
ok(C.cap === 300 && C.days === 90, 'السقف والمدة من الإعدادات');
ok(RF.capAmount(500, 300).amount === 300 && RF.capAmount(500, 300).capped === true, 'السقف بيقص المكافأة');
ok(RF.capAmount(200, 300).capped === false, 'تحت السقف مفيش قص');
ok(RF.capAmount(100, 0).amount === 100, 'سقف صفر = مفيش سقف');
const exp = RF.expiresAt(90);
ok(/^\d{4}-\d{2}-\d{2}$/.test(exp), 'المدة بتطلع تاريخ صلاحية', exp);
ok(RF.expiresAt(0) === null, 'مدة صفر = بدون انتهاء');

// ---------- RF-3: ناحيتين على نفس النقلة ----------
const now = D.now();
const ins = (un, party, referrer) => D.db.prepare('INSERT INTO users(username,salt,hash,role,party,referrer_user,active,created_at) VALUES(?,?,?,?,?,?,1,?)').run(un, 's', 'h', 'client', party, referrer || null, now).lastInsertRowid;
const refId = ins('rf-ref-1', null, null);
const kidId = ins('rf-kid-1', 'CD-001', refId);
const ops = [{ code: 'OP-RF-1', status: 'مقفلة مالياً', client: 'CD-001', delivery_date: '2026-12-19' }];
// UJ-RF-4.1 + PAY-GATE-FAIL-CLOSED (قرار ٢٢ ديسمبر ٢٠٢٦): المكافأة بتتسجل blocked لو بوابة الدفع
// شايفة ناقص، ولو مفيش snapshot خالص بتتقفل كمان (الفشل يقفل). النقلة الوهمية دي مش موجودة في
// compute، فبنبني snapshot بيوصف الواقع اللي بيتكافأ عليه: النقلة مقفولة والحساب متحصّل بالكامل.
D.db.prepare("INSERT INTO ledger(code,date,type,party,operation,net,currency,review,void) VALUES(?,?,?,?,?,?,?,?,?)")
  .run('TX-RF-1', D.now().slice(0, 10), 'تحصيل من عميل', 'CD-001', 'OP-RF-1', 20000, 'جنيه', 'معتمد', 'لا');
const comp = { maps: { ops: new Map([['OP-RF-1', { code: 'OP-RF-1', status: 'مقفلة مالياً', client_price: 20000, c_rate: 20000, c_cur: 'جنيه', offer: null }]]), off: new Map() }, R: { operations: [] } };
const out = RF.sweep(ops, comp);
ok(out.added === 2, 'sweep سجّل مكافأتين (مُحيل + مُحال)', JSON.stringify(out));
const rows = D.db.prepare('SELECT * FROM rewards WHERE trip=? ORDER BY side').all('OP-RF-1');
ok(rows.length === 2, 'صفين على نفس النقلة', String(rows.length));
const refRow = rows.find((r) => r.side === 'referrer'), kidRow = rows.find((r) => r.side === 'referee');
ok(!!refRow && !!kidRow, 'الناحيتين موجودين');
ok(refRow.amount === 300, 'مكافأة المُحيل اتحط عليها السقف', String(refRow.amount));
ok(kidRow.amount === 200, 'مكافأة المُحال بقيمتها', String(kidRow.amount));
ok(+kidRow.beneficiary_user === +kidId && +refRow.beneficiary_user === +refId, 'كل صف مستفيده صح');
ok(!!refRow.expires_at && !!kidRow.expires_at, 'المدة اتسجلت على الصفين');
const again = RF.sweep(ops, comp);
ok(again.added === 0, 'sweep تاني مش بيكرر (التفرّد على النقلة + الناحية)', JSON.stringify(again));

// ---------- RF-5: الصرف قيد مالي ----------
require('../credits')(D).ensure();   // جدول الرصيد الدائن
const before = D.db.prepare('SELECT COUNT(*) n FROM client_credits').get().n;
const res = RF.redeem(kidRow.id, { username: 'mgr' }, {});
ok(res.ok && res.status === 'redeemed', 'الصرف نجح');
ok(res.party === 'CD-001', 'الرصيد اتحط على حساب الطرف', String(res.party));
const after = D.db.prepare('SELECT COUNT(*) n FROM client_credits').get().n;
ok(after === before + 1, 'اتعمل صف رصيد دائن في client_credits', before + '→' + after);
const cc = D.db.prepare('SELECT * FROM client_credits WHERE ref=?').get('RW-' + kidRow.id);
ok(!!cc && cc.amount === 200, 'قيمة القيد = قيمة المكافأة', JSON.stringify(cc && cc.amount));
const r2 = D.db.prepare('SELECT * FROM rewards WHERE id=?').get(kidRow.id);
ok(r2.status === 'redeemed' && r2.redeemed_ref === 'RW-' + kidRow.id && r2.redeemed_by === 'mgr', 'المكافأة اتعلّمت منصرفة بالمرجع');

let dup = false; try { RF.redeem(kidRow.id, { username: 'mgr' }, {}); } catch (e) { dup = e.status === 409; }
ok(dup, 'صرف تاني لنفس المكافأة مرفوض');

// من غير حساب طرف
const noParty = D.db.prepare('SELECT * FROM rewards WHERE id=?').get(refRow.id);
ok(+noParty.beneficiary_user === +refId, 'مكافأة المُحيل مستفيدها المُحيل');
let np = null; try { RF.redeem(refRow.id, { username: 'mgr' }, {}); } catch (e) { np = e.status; }
ok(np === 400, 'مكافأة حساب مش مربوط بطرف بتترفض برسالة واضحة', String(np));

// ---------- RF-6: الانتهاء ----------
D.db.prepare("UPDATE rewards SET expires_at='2020-01-01' WHERE id=?").run(refRow.id);
const expiredN = RF.expireSweep();
ok(expiredN >= 1, 'السكان بيمعلّم المنتهي', String(expiredN));
ok(D.db.prepare('SELECT status FROM rewards WHERE id=?').get(refRow.id).status === 'expired', 'المكافأة القديمة بقت expired');
let ex = null; try { RF.redeem(refRow.id, { username: 'mgr' }, {}); } catch (e) { ex = e.status; }
ok(ex === 409, 'صرف مكافأة منتهية مرفوض');

// ---------- الملخص ----------
const sum = RF.rewardsSummary();
ok(sum.total_redeemed === 200, 'الملخص بيحسب المصروف رصيد', JSON.stringify(sum.by_status));
ok(sum.settings.cap === 300, 'الملخص بيطلّع الإعدادات');

console.log('\n' + (fail ? 'FAILED' : 'ALL PASS') + ' — ' + pass + ' ok / ' + fail + ' failed');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
