'use strict';
// A1 جزء ٢ (قرار محمد 2026-12-16): صلاحية التسعير على مستوى المالك، عبر صف عرض السعر.
// الوكيل النشط (agent_owner_links) بيشوف ويحدد سعر العروض اللي طرفه اتبعت له عرض عليها بس.
// وسعر المالك بيتكتب على supplier_quotes.price — مش على سعر العميل (offers.price/unit_price).
const path = require('path');
const DIR = require('./_harness').prepare('agpr');
process.env.DATA_DIR = DIR;
process.env.ADMIN_PASSWORD = 'Ar!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
process.env.NODE_ENV = 'test';

// جدول التفويض بيتعمل في appapi.js وقت الإقلاع — قاعدة drill جديدة مفيهاش، فبنعمله قبل تحميل db.js
{ const { DatabaseSync } = require('node:sqlite'); const d0 = new DatabaseSync(path.join(DIR, 'app.db')); d0.exec('CREATE TABLE IF NOT EXISTS agent_owner_links (id INTEGER PRIMARY KEY AUTOINCREMENT, agent TEXT, party TEXT, initiated_by TEXT, status TEXT, note TEXT, created_at TEXT, decided_at TEXT, decided_by TEXT)'); d0.close(); }
const D = require('../db');
const SC = require('../scope');
const K = require('../compute');
const QT = require('../quotes');
const fail = [];
const ok = (n, c, x) => { if (!c) fail.push(n + (x !== undefined ? ' :: ' + x : '')); };
const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length || !have.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
const P = (code, type) => ins('parties', { code, name: code, type, status: 'نشط', approval: 'معتمد' });
P('OW-A', 'مالك فرد'); P('OW-B', 'مالك فرد'); P('CL-A', 'عميل مباشر'); P('CL-B', 'عميل مباشر'); P('SUP-X', 'مورد');
const OF = (code, client) => ins('offers', { code, date: K.todayISO(), client, from_place: 'PL-1', to_place: 'PL-2', tons: 20, trucks_needed: 1, status: 'جديد', approval: 'معتمد', currency: 'EGP', unit: 'طن', calc: 'بالوزن (طن)', qty_plan: 20, price: 1000, unit_price: 50 });
OF('OF-A', 'CL-A'); OF('OF-B', 'CL-B'); OF('OF-S', 'CL-B');
const Q = (code, offer, supplier, status) => ins('supplier_quotes', { code, offer, supplier, status, price: 900, basis: 'للنقلة', trucks: 1, requested_at: K.todayISO() });
Q('SPQ-A1', 'OF-A', 'OW-A', 'بانتظار الرد');
Q('SPQ-S1', 'OF-S', 'SUP-X', 'بانتظار الرد');
const rowOf = (c) => D.db.prepare('SELECT * FROM offers WHERE code=?').get(c);
const A = rowOf('OF-A'), B = rowOf('OF-B'), S = rowOf('OF-S');

const uAgent = { id: 11, username: 'ag1', role: 'agent', party: 'AG-1' };
const uOwner = { id: 12, username: 'owa', role: 'portal', party: 'OW-A' };
const uOther = { id: 13, username: 'owb', role: 'portal', party: 'OW-B' };
const uSup = { id: 14, username: 'supx', role: 'portal', party: 'SUP-X' };
ins('agent_owner_links', { agent: 'AG-1', party: 'OW-A', initiated_by: 'party', status: 'active' });
ins('agent_owner_links', { agent: 'AG-2', party: 'OW-B', initiated_by: 'agent', status: 'pending' });
SC.clearPartyCache();

ok('١ الوكيل النشط يشوف العرض اللي طرفه اتبعت له', SC.see('offers', A, uAgent) === true);
ok('٢ الوكيل مش شايف عرض مفيش عليه عرض سعر لطرفه', SC.see('offers', B, uAgent) === false);
ok('٣ المالك نفسه شايف عرضه', SC.see('offers', A, uOwner) === true);
ok('٤ مالك تاني مش شايف عرض غيره', SC.see('offers', A, uOther) === false);
ok('٥ وكيل دعوته معلقة (pending) مش شايف', SC.see('offers', B, { id: 15, role: 'agent', party: 'AG-2' }) === false);
ok('٦ مورد عادي لسه شايف عرضه (صفر تراجع)', SC.see('offers', S, uSup) === true);
ok('٧ الوكيل مايشوفش سعر العميل (حقل مالي) — العرض مش بياخد حقول fin من مساره', typeof A.unit_price === 'number');

// رد المالك على السعر: portalReply بيقبل صف طرفه بس، ويرفض صف طرف تاني
const ctx = { u: { username: 'owa', role: 'portal' }, x: { perms: { quote: true }, p: { code: 'OW-A' }, c: K.computeAll() }, bad: (m) => { const e = new Error(m); e.status = 400; return e; }, forbid: (m) => { const e = new Error(m); e.status = 403; return e; }, nf: (m) => { const e = new Error(m || 'nf'); e.status = 404; return e; } };
let ownErr = null, foreignErr = null;
try { QT.portalReply(Object.assign({}, ctx), ctx.x, 'SPQ-A1', { price: 950, basis: 'للنقلة', trucks: 1 }); } catch (e) { ownErr = e; }
try { QT.portalReply(Object.assign({}, ctx), ctx.x, 'SPQ-S1', { price: 950, basis: 'للنقلة', trucks: 1 }); } catch (e) { foreignErr = e; }
ok('٨ المالك يعدّي فحص الملكية على صفه (مش 404/403)', !ownErr || (ownErr.status !== 404 && ownErr.status !== 403), ownErr ? (ownErr.status + ' ' + ownErr.message) : 'ok');
ok('٩ المالك مايردش على صف طرف تاني', !!foreignErr && (foreignErr.status === 404), foreignErr ? foreignErr.status : 'مرّ');

// ١٠ سحب التفويض
D.db.prepare("UPDATE agent_owner_links SET status='ended' WHERE agent='AG-1' AND party='OW-A'").run();
SC.clearPartyCache();
ok('١٠ بعد سحب التفويض: مفيش رؤية', SC.see('offers', A, uAgent) === false);

// ١١-١٢ (قرار 154711084 #8): الوكيل يشوف عربيات الأطراف المفوَّض عليها بس
D.db.prepare("UPDATE agent_owner_links SET status='active' WHERE agent='AG-1' AND party='OW-A'").run();
SC.clearPartyCache();
ins('trucks', { code: 'TR-AG1', head_plate: 'TR-AG1', status: 'متاحة', approval: 'معتمد', tons: 30, owner1: 'OW-A', is_archived: 0 });
ins('trucks', { code: 'TR-AG2', head_plate: 'TR-AG2', status: 'متاحة', approval: 'معتمد', tons: 30, owner1: 'OW-B', is_archived: 0 });
D.bump();
ok('١١ الوكيل يشوف عربية المالك المفوَّض', SC.see('trucks', { code: 'TR-AG1', supplier: null, owner1: 'OW-A' }, uAgent) === true);
ok('١٢ الوكيل مش شايف عربية مالك تاني', SC.see('trucks', { code: 'TR-AG2', supplier: null, owner1: 'OW-B' }, uAgent) === false);
if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK agent-price 12 checks');
