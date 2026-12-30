'use strict';
// test/uj-sc-08-lockouts.test.cjs — UJ-SC-08 (٢٥ ديسمبر ٢٠٢٦): عرض وفك الأقفال.
// العيب: loginlock.js بيقفل (زوج حساب+IP وقفل حساب) ومفيش أي راوت يخلّي الإدارة تشوف مين مقفول أو تفكّه.
const H = require('./_ujops');
const { D } = H.boot('sc08');
const t = H.harness();
const LL = require('../loginlock');
const LO = require('../lockouts');

const IP = '10.9.9.9', USER = 'sc08user';
for (let i = 0; i < LL.MAX_FAILS + 1; i++) LL.noteFail(D, IP, USER);
for (let i = 0; i < LL.ACC_MAX + 1; i++) LL.noteFailAccount(D, USER, IP);

const r = LO.list();
t.ok(r && r.ok === true, 'الراوت بيرجّع قايمة أقفال', JSON.stringify(r).slice(0, 80));
t.ok(r.pairs.some((x) => x.user === USER && x.ip === IP), 'القفل على الزوج (حساب+IP) ظاهر', JSON.stringify(r.pairs));
t.ok(r.accounts.some((x) => x.user === USER), 'قفل الحساب ظاهر', JSON.stringify(r.accounts));
t.ok(r.pairs.every((x) => x.seconds_left > 0), 'مع كل قفل مدة متبقية بالثواني', JSON.stringify(r.pairs.map((x) => x.seconds_left)));

LO.unlock('pair', USER, IP, { username: 'adm' });
LO.unlock('account', USER, null, { username: 'adm' });
const after = LO.list();
t.ok(!after.pairs.some((x) => x.user === USER && x.ip === IP), 'فك قفل الزوج شغال', JSON.stringify(after.pairs));
t.ok(!after.accounts.some((x) => x.user === USER), 'فك قفل الحساب شغال', JSON.stringify(after.accounts));
const aud = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='login_lock_released'").get().c;
t.ok(aud >= 2, 'كل فك اتسجل في التدقيق', aud);

let threw = null; try { LO.unlock('nonsense', USER, IP, {}); } catch (e) { threw = e; }
t.ok(!!threw && threw.status === 400, 'نوع قفل غير معروف = 400', threw && threw.status);

// الراوت محصور على الأدمن/التنفيذي
let forb = null;
try { LO.route({ p: ['lockouts'], method: 'GET', u: { role: 'operations' }, res: {}, send: () => {}, forbid: (m) => Object.assign(new Error(m), { status: 403 }) }); } catch (e) { forb = e; }
t.ok(!!forb && forb.status === 403, 'غير الأدمن بيترفض 403', forb && forb.status);
let out = null;
const handled = LO.route({ p: ['lockouts'], method: 'GET', u: { role: 'admin', username: 'adm' }, res: {}, send: (res, code, body) => { out = { code, body }; }, forbid: (m) => Object.assign(new Error(m), { status: 403 }) });
t.ok(handled === true && out && out.code === 200 && Array.isArray(out.body.pairs), 'الأدمن بياخد 200 بقايمة', out && out.code);
// الراوت متوصل فعلاً في السيرفر (مش موديول لوحده)
const srv = H.read('server.js');
t.ok(/require\('\.\/lockouts'\)\.route\(\{ req, res, p, method/.test(srv), 'server.js بينادي lockouts.route على مسار الـAPI', 'مش متوصل');
t.done();
