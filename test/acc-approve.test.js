'use strict';
// A1-٣ (قرار محمد 2026-12-16): سعر العميل مايتنشرش للملاك قبل موافقة مدير الحساب،
// والموافقة مربوطة بقيمة السعر — أي تغيير بيلغيها ويطلب موافقة تانية.
const path = require('path');
const DIR = require('./_harness').prepare('accp');
process.env.DATA_DIR = DIR;
process.env.ADMIN_PASSWORD = 'Ar!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
process.env.NODE_ENV = 'test';

const D = require('../db');
const PA = require('../priceapprove');
const K = require('../compute');
const fail = [];
const ok = (n, c, x) => { if (!c) fail.push(n + (x !== undefined ? ' :: ' + x : '')); };
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length || !have.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
ins('parties', { code: 'CL-AC', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });
const OF = (code, price, up) => ins('offers', { code, date: K.todayISO(), client: 'CL-AC', from_place: 'PL-1', to_place: 'PL-2', tons: 20, trucks_needed: 1, status: 'جديد', approval: 'معتمد', currency: 'EGP', unit: 'طن', calc: 'بالوزن (طن)', qty_plan: 20, price, unit_price: up });
OF('OF-AC1', 20000, 1000);
OF('OF-AC2', null, null);
const rowOf = (c) => D.db.prepare('SELECT code, price, unit_price FROM offers WHERE code=?').get(c);
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };

const st0 = PA.stateOf(rowOf('OF-AC1'));
ok('١ عرض من غير موافقة = مرفوض', st0.approved === false && st0.reason === 'no_approval', JSON.stringify(st0));

let thrown = null;
try { PA.requireApproved(rowOf('OF-AC1'), bad); } catch (e) { thrown = e; }
ok('٢ البث مقفول قبل الموافقة', !!thrown && /ماوافقش عليه مدير الحساب/.test(thrown.message), thrown && thrown.message);

const uAcc = { id: 21, username: 'accmgr1', role: 'acc_mgr' };
ok('٣ مدير الحسابات يقدر يوافق', PA.canApprove(uAcc) === true);
ok('٤ الأوبريشن مايوافقش', PA.canApprove({ id: 22, role: 'operations' }) === false);
ok('٥ السيلز مايوافقش', PA.canApprove({ id: 23, role: 'sales' }) === false);

ok('١٢ الأدمن مايوافقش — مدير الحساب بوابة وحيدة', PA.canApprove({ id: 31, username: 'admin1', role: 'admin' }) === false);
ok('١٣ التنفيذي مايوافقش', PA.canApprove({ id: 32, username: 'exec1', role: 'executive' }) === false);
ok('١٤ المدير المالي مايوافقش', PA.canApprove({ id: 33, username: 'fin1', role: 'fin_mgr' }) === false);

const stA = PA.approve('OF-AC1', uAcc, 'مراجعة سعر العميل');
ok('٦ بعد الموافقة: سارية', stA.approved === true, JSON.stringify(stA));
let okThrow = null;
try { PA.requireApproved(rowOf('OF-AC1'), bad); } catch (e) { okThrow = e; }
ok('٧ البث اتفتح بعد الموافقة', !okThrow, okThrow && okThrow.message);

// السعر اتغير → الموافقة بتبطل لوحدها
D.db.prepare('UPDATE offers SET unit_price=? WHERE code=?').run(1200, 'OF-AC1');
const stB = PA.stateOf(rowOf('OF-AC1'));
ok('٨ تغيير السعر بيلغي الموافقة', stB.approved === false && stB.reason === 'price_changed', JSON.stringify(stB));
let thrown2 = null;
try { PA.requireApproved(rowOf('OF-AC1'), bad); } catch (e) { thrown2 = e; }
ok('٩ البث اتقفل تاني برسالة «محتاج موافقة تانية»', !!thrown2 && /موافقة تانية/.test(thrown2.message), thrown2 && thrown2.message);

// عرض بلا سعر
let thrown3 = null;
try { PA.approve('OF-AC2', uAcc, ''); } catch (e) { thrown3 = e; }
ok('١٠ موافقة على عرض بلا سعر = 400', !!thrown3 && thrown3.status === 400, thrown3 && thrown3.message);

// الموافقة على سعر مختلف بعد التغيير بترجّع الحالة سارية على القيمة الجديدة
const stC = PA.approve('OF-AC1', uAcc, 'بعد تعديل السعر');
ok('١١ موافقة جديدة على القيمة الجديدة سارية', stC.approved === true && stC.unit_price === 1200, JSON.stringify(stC));

// ١٧-٢٠ (قرار محمد 154299132): المالك بديل لما مفيش مدير حسابات نشط.
D.db.exec('CREATE TABLE IF NOT EXISTS owner_accounts (username TEXT PRIMARY KEY, decision_txt TEXT, set_by TEXT, at TEXT)');
ins('users', { id: 300, username: 'owner1', name: 'المالك', role: 'admin', active: 1 });
ins('users', { id: 301, username: 'admin2', name: 'أدمن عادي', role: 'admin', active: 1 });
ins('owner_accounts', { username: 'owner1', decision_txt: 'اختبار', set_by: 'test', at: K.todayISO() });
const uOwner = { id: 300, username: 'owner1', role: 'admin' };
ok('١٧ المالك يوافق لما مفيش مدير حسابات نشط', PA.canApprove(uOwner) === true);
ok('١٨ أدمن مش معلّم كمالك مايوافقش', PA.canApprove({ id: 301, username: 'admin2', role: 'admin' }) === false);
ins('users', { id: 302, username: 'accmgr2', name: 'مدير حسابات', role: 'acc_mgr', active: 1 });
ok('١٩ وجود مدير حسابات نشط بيمنع المالك', PA.canApprove(uOwner) === false);
D.db.prepare('UPDATE users SET active=0 WHERE id=302').run();
ok('٢٠ رجوع المالك لما المدير يتوقف', PA.canApprove(uOwner) === true);

// ٢٢-٢٣ (قرار محمد 154711084): مدير الحسابات يقرا العروض — والمحاسب العادي لأ
const SC = require('../scope');
const OFFROW = { code: 'OF-AC1', client: 'CL-AC', status: 'جديد' };
ok('٢٢ مدير الحسابات يشوف العرض', SC.see('offers', OFFROW, { id: 256, role: 'acc_mgr', role_full: 'acc_mgr' }, {}) === true);
ok('٢٣ المحاسب العادي لسه مش شايف العرض', SC.see('offers', OFFROW, { id: 244, role: 'accountant', role_full: 'accountant' }, {}) === false);

(async () => {
  const sent = [];
  const forbid = (m) => { const e = new Error(m); e.status = 403; return e; };
  const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
  const mk = (u2) => ({ req: {}, res: {}, url: '/api/offers/OF-AC1/price-approve', p: ['offers', 'OF-AC1', 'price-approve'], method: 'POST', u: u2, send: (r, st, b) => { sent.push({ st, b }); return true; }, readBody: async () => ({ note: 'route' }), bad, forbid, nf });
  try { await PA.route(mk(uAcc)); ok('١٥ المسار بيرد 200 لمدير الحساب', sent.length === 1 && sent[0].st === 200, JSON.stringify(sent[0] && sent[0].st)); } catch (e) { ok('١٥ المسار بيرد 200 لمدير الحساب', false, e.message); }
  let f403 = null;
  try { await PA.route(mk({ id: 31, username: 'admin1', role: 'admin' })); } catch (e) { f403 = e; }
  ok('١٦ المسار بيرفض الأدمن 403', !!f403 && f403.status === 403, f403 && f403.message);
  const sent2 = [];
  const ctxO = mk(uOwner); ctxO.send = (r, st, b) => { sent2.push({ st, b }); return true; };
  try { await PA.route(ctxO); ok('٢١ المسار بيقبل المالك 200', sent2.length === 1 && sent2[0].st === 200, JSON.stringify(sent2[0] && sent2[0].st)); } catch (e) { ok('٢١ المسار بيقبل المالك 200', false, e.message); }
  if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
  console.log('OK acc-approve 23 checks');
})();
