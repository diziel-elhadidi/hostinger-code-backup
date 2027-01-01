'use strict';
// test/uj-rf-codes.test.js — UJ-RF-1 · UJ-RF-1.1 · UJ-RF-2 · UJ-RF-4 · UJ-RF-4.1
//   RF-1  : كود لكل حساب + لينك مشاركة بيوصل الكود للتسجيل
//   RF-1.1: العميل بيشوف كوده واللي جابهم (أسماء وأرقام مقنّعة) ومكافآته — ومحدش بيشوف حساب غيره
//   RF-2  : كود مُصدر من الشركة (يتولّد للسيرفر، يتبعت واتساب، يتستخدم مرة واحدة، مربوط بالرقم والنوع)
//   RF-4  : مفيش مكافأة قبل أول نقلة مكتملة
//   RF-4.1: النقلة لازم تكون مقفولة ماليًا، وبوابة الدفع متأكدش إن فيه ناقص
//   node test/uj-rf-codes.test.js
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-rfc-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

const D = require('../db');
const RF = require('../referral');
const CD = require('../codes');

const now = D.now();
const mkUser = (un, o) => D.db.prepare('INSERT INTO users(username,name,salt,hash,role,party,phone,referrer_user,active,created_at) VALUES(?,?,?,?,?,?,?,?,1,?)')
  .run(un, (o && o.name) || un, 's', 'h', (o && o.role) || 'client', (o && o.party) || null, (o && o.phone) || null, (o && o.referrer) || null, now).lastInsertRowid;
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const HttpErr = function (s, m) { return Object.assign(new Error(m), { status: s }); };

// ---------- UJ-RF-1: كود لكل حساب + لينك المشاركة ----------
const a = mkUser('rf1-a', { party: 'CD-RF1', phone: '01011112222', name: 'محمد أحمد علي حسن' });
const code = RF.myCode(a);
ok(/^CLI\d{4}[A-Z0-9]{6}$/.test(String(code)), 'UJ-RF-1 · الكود بيتولّد على صيغة CLI+رقم+جزء عشوائي', String(code));
ok(RF.myCode(a) === code, 'UJ-RF-1 · نفس الحساب بيرجّع نفس الكود (مش بيتولد جديد كل مرة)');
const link = RF.shareLink(code, 'https://test.diziel.app');
ok(link.indexOf('ref=' + code) > 0 && /#signup$/.test(link), 'UJ-RF-1 · لينك المشاركة شايل الكود ويفتح التسجيل', link);
const b = mkUser('rf1-b', { party: 'CD-RF2' });
ok(RF.myCode(b) !== code, 'UJ-RF-1 · كل حساب كوده مختلف');

// ---------- UJ-RF-1.1: شاشة العميل ----------
mkUser('rf1-kid', { party: 'CD-RF3', phone: '01033334444', name: 'سامي إبراهيم فؤاد سعد', referrer: a });
const v = RF.myView(a, 'https://test.diziel.app');
ok(v && v.code === code, 'UJ-RF-1.1 · الشاشة بترجّع كود صاحبها', v && v.code);
ok(v && v.share_link === link, 'UJ-RF-1.1 · الشاشة بترجّع نفس لينك المشاركة');
ok(v && v.brought === 1 && v.accounts.length === 1, 'UJ-RF-1.1 · اللي جابهم ظاهرين', v && JSON.stringify({ brought: v.brought }));
const acc = v.accounts[0];
ok(acc.name === 'سامي إبراهيم' && acc.name !== 'سامي إبراهيم فؤاد سعد', 'UJ-RF-1.1 · الاسم مقنّع (أول كلمتين)', acc.name);
ok(acc.phone === '0103****44' && String(JSON.stringify(v)).indexOf('01033334444') < 0, 'UJ-RF-1.1 · الرقم مقنّع ومفيش رقم كامل في الرد', acc.phone);
ok(v.rewards && typeof v.rewards.eligible === 'number' && typeof v.rewards.value === 'number', 'UJ-RF-1.1 · المكافآت (المستحق والقيمة) في الشاشة');
const vb = RF.myView(b, 'https://test.diziel.app');
ok(vb.brought === 0 && vb.accounts.length === 0, 'UJ-RF-1.1 · حساب تاني مش شايف اللي جابهم حد غيره');
ok(vb.code !== v.code, 'UJ-RF-1.1 · كل واحد بيشوف كوده هو');

// ---------- UJ-RF-2: كود مُصدر من الشركة ----------
mkUser('rf-admin', { role: 'admin' });
const phone2 = '01098765432';
const issued = CD.issue({ kind: 'driver', phone: phone2, by: 'rf-admin', note: 'اختبار', bad });
ok(/^DRV\d{4}[A-Z0-9]{6}$/.test(String(issued.code)), 'UJ-RF-2 · الكود صادر من الشركة بصيغة DRV+رقم+عشوائي', issued.code);
ok(!!issued.expires_at && new Date(issued.expires_at).getTime() > Date.now(), 'UJ-RF-2 · الكود له مدة صلاحية من الإعدادات');
const wa = CD.whatsappText(issued, 'ديزل');
ok(wa.indexOf(CD.pretty(issued.code)) > 0 && wa.indexOf(phone2) > 0, 'UJ-RF-2 · نص واتساب جاهز فيه الكود والرقم', wa.slice(0, 60));
let wrong = null; try { CD.verify({ code: issued.code, phone: '01000000001', kind: 'driver', bad, HttpErr }); } catch (e) { wrong = e.status; }
ok(wrong === 400, 'UJ-RF-2 · الكود مرفوض لرقم غير الرقم اللي اتصدر له', String(wrong));
const drv = mkUser('rf-drv', { role: 'driver', phone: phone2 });
const at = RF.attach(drv, { code: issued.code, kind: 'driver', phone: phone2, bad, HttpErr });
ok(at && at.via === 'issued', 'UJ-RF-2 · التسجيل بالكود المُصدر بيربط الحساب بالمُصدر', at && at.via);
const adminId = D.db.prepare('SELECT id FROM users WHERE username=?').get('rf-admin').id;
ok(+D.db.prepare('SELECT referrer_user FROM users WHERE id=?').get(drv).referrer_user === +adminId, 'UJ-RF-2 · المُحيل بقى مُصدر الكود');
let reused = null; try { CD.consume(issued.id, { phone: phone2 }); } catch (e) { reused = !!e.codeUsed; }
ok(reused === true, 'UJ-RF-2 · الكود ما يتستخدمش مرتين');

// ---------- UJ-RF-4: مفيش مكافأة قبل أول نقلة مكتملة ----------
D.setSetting('reward_referral_value', 100);
D.setSetting('reward_referee_value', 50);
const running = [{ code: 'OP-RF-4A', status: 'جاري التنفيذ', client: 'CD-RF3', delivery_date: '2026-12-20' }];
const out0 = RF.sweep(running);
ok(out0.added === 0, 'UJ-RF-4 · نقلة لسه شغالة = مفيش مكافأة', JSON.stringify(out0));
const delivered = [{ code: 'OP-RF-4B', status: 'تم التسليم', client: 'CD-RF3', delivery_date: '2026-12-20' }];
ok(RF.sweep(delivered).added === 0, 'UJ-RF-4 · نقلة متسلمة بس مش مقفولة = مفيش مكافأة');
const closed = [{ code: 'OP-RF-4C', status: 'مقفلة مالياً', client: 'CD-RF3', delivery_date: '2026-12-20' }];
const out1 = RF.sweep(closed);
ok(out1.added === 2, 'UJ-RF-4 · أول نقلة مكتملة ومقفولة = مكافأتين (مُحيل + مُحال)', JSON.stringify(out1));
ok(D.db.prepare("SELECT COUNT(*) n FROM rewards WHERE trip='OP-RF-4C'").get().n === 2, 'UJ-RF-4 · الصفوف اتسجلت على النقلة');

// ---------- UJ-RF-4.1: مقفولة ماليًا + بوابة الدفع ----------
const op4d = { code: 'OP-RF-4D', status: 'مقفلة مالياً', client: 'CD-RF3', delivery_date: '2026-12-21', client_price: 1000, c_cur: 'EGP', offer: 'OF-RF' };
const comp = { maps: { ops: new Map([[op4d.code, op4d]]) }, R: { operations: [op4d] } };
const out2 = RF.sweep([op4d], comp);
const rows4d = D.db.prepare("SELECT status, note FROM rewards WHERE trip='OP-RF-4D'").all();
ok(out2.payblocked === 2 && rows4d.length === 2 && rows4d.every((r) => r.status === 'blocked'), 'UJ-RF-4.1 · بوابة الدفع شايفة ناقص = المكافأة blocked مش مستحقة', JSON.stringify({ payblocked: out2.payblocked, rows: rows4d }));
ok(rows4d.every((r) => /بوابة الدفع/.test(String(r.note))), 'UJ-RF-4.1 · سبب الإيقاف مكتوب على الصف للمراجعة', rows4d[0] && rows4d[0].note);
const pg = RF.payGateCheck(op4d.code, comp);
ok(pg.checked && pg.ok === false && pg.missing > 0, 'UJ-RF-4.1 · الفحص بيقرا من paygate.js ويطلع الناقص', JSON.stringify(pg));

console.log('\n' + (fail ? 'FAILED' : 'ALL PASS') + ' — ' + pass + ' ok / ' + fail + ' failed');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
