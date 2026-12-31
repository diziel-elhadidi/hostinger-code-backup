'use strict';
// ============================================================================
// test/def-044-insurer-notice-gate.test.js — INSURER-NOTICE-GATE · DEF-044 (٣١ ديسمبر ٢٠٢٦)
//
// نص البند: «مفيش بوابة إخطار شركة التأمين: من غير رقم وثيقة الناقل مفيش منع، وبرقم وثيقة مسجّل
//   برضه مفيش منع». التصميم في bol.js:837-846: تلات أعمدة + راوت + منع «تم التحميل» بكود
//   INS_NOTICE_MISSING بغض النظر عن insure_policy_gate + استثناء تيست + إعفاء السودان + استثناء محاسب بسبب.
//
//   node test/def-044-insurer-notice-gate.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-def044-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertWrite: () => { }, isDrillDir: () => true, DRILL_ROOT: DIR } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const IN = require(path.join(ROOT, 'insnotice'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };
const set = (k, v) => { try { D.db.prepare("INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(k, v); } catch (e) { } };
const clear = (k) => { try { D.db.prepare('DELETE FROM settings WHERE k=?').run(k); } catch (e) { } };

IN.ensure();
const now = D.now(), today = new Date().toISOString().slice(0, 10);
const mkOp = (code, extra) => D.db.prepare('INSERT INTO operations(code,status,start_date,created_at,is_test) VALUES(?,?,?,?,?)').run(code, 'جاري التنفيذ', today, now, (extra && extra.is_test) ? 1 : 0);
mkOp('OP-IN1'); mkOp('OP-INT', { is_test: 1 });

// ١) غياب الإخطار = منع التحميل بكود معروف
clear('ins_notice_gate');
const g1 = IN.gate('OP-IN1');
ok(g1.ok === false && g1.code === 'INS_NOTICE_MISSING', '١) نقلة بلا إخطار ⇒ ممنوعة بكود INS_NOTICE_MISSING', g1);
ok(/إخطار/.test(String(g1.why)) && /التأمين/.test(String(g1.why)), '١) السبب بيقول إيه الناقص', String(g1.why).slice(0, 90));

// ٢) تسجيل الإخطار = التحميل بيمشي، والتلات أعمدة بتتكتب
const rec = IN.record({ op: 'OP-IN1', channel: 'إيميل', by: 'ops-44', note: 'إخطار رقم ١٢' });
ok(rec.ok === true && rec.channel === 'إيميل', '٢) الإخطار اتسجل', rec);
const st = IN.stateOf('OP-IN1');
ok(st.notified === true && st.by === 'ops-44' && st.channel === 'إيميل', '٢) الحالة: مسجّل · مين · القناة', st);
ok(IN.gate('OP-IN1').ok === true, '٢) بعد الإخطار التحميل مسموح');

// ٣) قناة غلط = مرفوضة (مفيش نص حر)
let bad = null; try { IN.record({ op: 'OP-IN1', channel: 'فاكس', by: 'x' }); } catch (e) { bad = e.code; }
ok(bad === 'BAD_CHANNEL', '٣) قناة مش من القايمة ⇒ BAD_CHANNEL', bad);

// ٤) المفتاح insure_policy_gate مالهوش علاقة (البوابة مستقلة)
set('insure_policy_gate', 'off');
ok(IN.gate('OP-IN1').ok === true, '٤) insure_policy_gate مابيأثرش');
D.db.prepare('UPDATE operations SET ins_notice_at=NULL, ins_notice_by=NULL, ins_notice_channel=NULL WHERE code=?').run('OP-IN1');
ok(IN.gate('OP-IN1').ok === false, '٤) حتى والمفتاح مطفّي: الإخطار الناقص بيمنع', IN.gate('OP-IN1'));
clear('insure_policy_gate');

// ٥) الاستثناءات: تيست · السودان · محاسب بسبب
ok(IN.gate('OP-INT').ok === true && IN.gate('OP-INT').test === true, '٥) نقلة تيست مابتتقفلش');
// دولة الوصول على العرض (offers.country) — النقلة مالهاش عمود دولة
D.db.prepare('INSERT INTO offers(code,date,country,status,created_at) VALUES(?,?,?,?,?)').run('OF-IN1', today, 'السودان', 'DEAL', now);
D.db.prepare("UPDATE operations SET offer='OF-IN1' WHERE code=?").run('OP-IN1');
ok(IN.gate('OP-IN1').ok === true && IN.gate('OP-IN1').exempt === 'السودان', '٥) إعفاء السودان شغال', IN.gate('OP-IN1'));
D.db.prepare("UPDATE offers SET country='مصر' WHERE code=?").run('OF-IN1');
// محاسب من غير سبب ⇒ مرفوض · بسبب ⇒ مسموح
const boss = { username: 'acc44', role: 'accountant' };
try { require(path.join(ROOT, 'caps')).grant({ subject: 'acc44', cap: IN.CAP, by: null }); } catch (e) { }
const noWhy = IN.gate('OP-IN1', { u: boss });
ok(noWhy.ok === false && noWhy.need_reason === true, '٥) استثناء من غير سبب مكتوب ⇒ مرفوض', noWhy);
const withWhy = IN.gate('OP-IN1', { u: boss, reason: 'الشحنة مؤمّنة على وثيقة العميل' });
ok(withWhy.ok === true && withWhy.override === true, '٥) استثناء بسبب مكتوب ⇒ مسموح', withWhy);

// ٦) مفتاح الإيقاف الفوري
set('ins_notice_gate', 'off');
ok(IN.gate('OP-IN1').ok === true && IN.gate('OP-IN1').off === true, '٦) ins_notice_gate=off بيطفي البوابة');
clear('ins_notice_gate');
ok(IN.gateOn() === true, '٦) غياب المفتاح = البوابة شغالة');

// ٧) متوصّلة فعلاً: مساري المرحلة ٨ + الراوت
const S = fs.readFileSync(path.join(ROOT, 'stages.js'), 'utf8');
ok((S.match(/require\('\.\/insnotice'\)\.gate\(o\.code/g) || []).length === 2, '٧) البوابة متوصلة على مساري «تم التحميل» (سواق + مكتب)', (S.match(/require\('\.\/insnotice'\)\.gate\(o\.code/g) || []).length);
const SV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/'ins-notice'/.test(SV), '٧) راوت POST /api/operations/<code>/ins-notice موجود');
const SV2 = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

// ٧-ب) التسجيل بأثر رجعي: نقلة عدّت «تم التحميل» لازم تقدر تتسجل
D.db.prepare('INSERT INTO operations(code,status,start_date,created_at,is_test) VALUES(?,?,?,?,0)').run('OP-AFTER', 'تم التحميل', today, now);
ok(IN.stateOf('OP-AFTER').notified === false, '٧-ب) نقلة بعد التحميل بلا إخطار = ناقصة');
const recAfter = IN.record({ op: 'OP-AFTER', channel: 'واتساب', by: 'acc-44' });
ok(recAfter.ok === true && IN.stateOf('OP-AFTER').notified === true, '٧-ب) التسجيل بأثر رجعي مسموح بعد التحميل', recAfter);
ok(IN.gate('OP-AFTER').ok === true, '٧-ب) وبعد التسجيل البوابة مابتقفلهاش');

// ٨) الشاشة/الزرار موجودين (شرط main: بوابة من غير زرار = قفل بلا مخرج)
const UI = fs.readFileSync(path.join(ROOT, 'public/insnotice-ui.js'), 'utf8');
const APPX = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const IDX = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
ok(/window\.pageInsNotice = function/.test(UI), '٨) شاشة إخطار التأمين موجودة');
ok(/ins-notice\/pending/.test(UI), '٨) الشاشة بتقرا القايمة من السيرفر');
ok(/operations\/' \+ encodeURIComponent\(r\.code\) \+ '\/ins-notice/.test(UI), '٨) زرار التسجيل بينادي الراوت');
ok(/سجّل الإخطار/.test(UI), '٨) الزرار بنص واضح');
ok(/'insnotice'/.test(APPX) && /pageInsNotice/.test(APPX), '٨) الشاشة في القائمة والراوتر');
ok(/insnotice-ui\.js/.test(IDX), '٨) الملف محمّل في index.html');
// ٩) المفتاح موثّق في دليل التشغيل (شرط main: إيقاف فوري معروف)
const RB = fs.readFileSync(path.join(ROOT, 'docs/DEPLOY-RUNBOOK.md'), 'utf8');
ok(/ins_notice_gate/.test(RB) && /off/.test(RB), '٩) ins_notice_gate = off مكتوب في دليل التشغيل');
ok(/INS_NOTICE_MISSING/.test(RB), '٩) الدليل بيسمّي كود الرفض');
ok(/#\/insnotice|إخطار التأمين/.test(RB), '٩) الدليل بيشاور على شاشة التسجيل');
// ٨-ب) المالية تشوف الشاشة: في مجموعتين + الراوت مفتوح للمالية
ok((APPX.match(/'insnotice'/g) || []).length >= 3, '٨-ب) insnotice في أكتر من مجموعة (التشغيل + الحسابات) والراوتر', (APPX.match(/'insnotice'/g) || []).length);
ok(/'accountant'/.test(SV2) && /'fin_mgr'/.test(SV2), '٨-ب) راوت القايمة مفتوح للمحاسب ومدير المالية');
ok(/'ins-notice' && p\[1\] === 'pending'/.test(SV2), '٨) راوت القايمة موجود على السيرفر');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
