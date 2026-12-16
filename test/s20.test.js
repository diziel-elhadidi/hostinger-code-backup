'use strict';
// S20: رخصة العربية شرط قفل على الإصدار (مش تحذير)، ومستند الرخصة مبيتحفظش من غير تاريخ انتهاء.
// التشغيل: node test/s20.test.js
const path = require('path'), fs = require('fs');
const DIR = require('./_harness').prepare('s20');
process.env.DATA_DIR = DIR;
process.env.ADMIN_PASSWORD = 'Ar!pass1234';
process.env.FEATURE_2FA = '0';
process.env.DIZIEL_BREAKGLASS = '1';
process.env.NODE_ENV = 'test';

const D = require('../db');
const B = require('../bol');
const L = require('../licinput');
const fail = [];
const ok = (n, c, x) => { if (!c) fail.push(n + (x !== undefined ? ' :: ' + x : '')); };

const cols = (t) => { try { return new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name)); } catch (e) { return new Set(); } };
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); if (!k.length || !have.size) return null; return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }

const src = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
ok('bol.js: مفيش تحذير بدل القفل', !/warns\.push\(!\(truck && truck\.head_exp\)/.test(src));
ok('bol.js: الرخصة بتدخل الناقص', /missing\.push\('truck\.head_exp/.test(src));

const today = new Date().toISOString().slice(0, 10);
const future = '2099-12-31', past = '2000-01-01';
ins('trucks', { code: 'TR-S20-NONE', head_plate: 'س20-1', status: 'متاحة' });
ins('trucks', { code: 'TR-S20-OK', head_plate: 'س20-2', status: 'متاحة', head_exp: future, insurance_exp: future });
ins('trucks', { code: 'TR-S20-OLD', head_plate: 'س20-3', status: 'متاحة', head_exp: past, insurance_exp: future });
const mkOp = (code, truck) => { ins('operations', { code, truck, status: 'تم التحميل', start_date: today, tons: 20 }); return D.db.prepare('SELECT * FROM operations WHERE code=?').get(code); };
const snapOf = (trip) => { try { return B.buildSnapshot(trip, {}) || {}; } catch (e) { return { __err: String(e && e.message) }; } };

const s1 = snapOf(mkOp('OP-S20-1', 'TR-S20-NONE'));
ok('عربية بلا تاريخ: السبب في الناقص', (s1.missing || []).some(m => /truck\.head_exp/.test(m)), JSON.stringify(s1.missing || s1.__err));
ok('عربية بلا تاريخ: مفيش تحذير بدل السبب', !(s1.warnings || []).some(w => /رخصة العربية/.test(w)));

const s2 = snapOf(mkOp('OP-S20-2', 'TR-S20-OK'));
ok('رخصة سارية: السبب مش موجود', !(s2.missing || []).some(m => /truck\.head_exp/.test(m)), JSON.stringify(s2.missing || s2.__err));

const s3 = snapOf(mkOp('OP-S20-3', 'TR-S20-OLD'));
ok('رخصة منتهية: السبب موجود', (s3.missing || []).some(m => /truck\.head_exp/.test(m)), JSON.stringify(s3.missing || s3.__err));
ok('رخصة منتهية: الرسالة بتقول منتهية', (s3.missing || []).some(m => /منتهية 2000-01-01/.test(m)), JSON.stringify(s3.missing));

const gate = B.gateReasons({ missing: s1.missing || [], money: {}, cargo: {} }, { lawyer_draft: false, broker_reg_ready: true, vat_base: true });
ok('gateReasons: السبب بيوصل للبوابة', gate.some(x => /truck\.head_exp/.test(x)), JSON.stringify(gate));

ok('استيراد بلا تاريخ = رفض', L.expiryProblem({ code: 'TR-S20-NONE' }, { head_exp: null }) !== null);
ok('استيراد بتاريخ صحيح = يعدي', L.expiryProblem({ head_exp: future }, { head_exp: null }) === null);
ok('عربية عندها تاريخ بالفعل = يعدي', L.expiryProblem({}, { head_exp: future }) === null);
ok('تاريخ بصيغة غلط = رفض', L.expiryProblem({ head_exp: '31/12/2027' }, { head_exp: null }) !== null);

if (fail.length) { console.error('FAIL\n' + fail.join('\n')); process.exit(1); }
console.log('OK s20 10 checks');
