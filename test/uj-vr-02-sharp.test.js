'use strict';
// uj-vr-02-sharp.test.js — UJ-VR-02 «كود الدعوة»: إصدار → تحقق → استهلاك مرة واحدة، مربوط بالرقم والنوع.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-vr02-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const C = require(path.join(ROOT, 'codes'));
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
class HttpErr extends Error { constructor(s, m) { super(m); this.status = s; } }
const PH = '01000000777';

const r = C.issue({ kind: 'driver', phone: PH, by: 'admin', bad });
ok(!!r && r.id && /^DRV/.test(String(r.code)), 'الكود اتصدر ببادئة الدور', r && r.code);

const v = C.verify({ code: r.code, phone: PH, kind: 'driver', ip: '1.2.3.4', HttpErr, bad });
ok(v && v.id === r.id, 'التحقق بيرجع نفس صف الكود بالرقم الصح', v && v.id);

let wrongPhone = null; try { C.verify({ code: r.code, phone: '01000000778', kind: 'driver', ip: '1.2.3.4', HttpErr, bad }); } catch (e) { wrongPhone = e; }
ok(!!wrongPhone, 'نفس الكود برقم تاني بيترفض', wrongPhone && wrongPhone.message);

let wrongKind = null; try { C.verify({ code: r.code, phone: PH, kind: 'supplier', ip: '1.2.3.4', HttpErr, bad }); } catch (e) { wrongKind = e; }
ok(!!wrongKind, 'نفس الكود بنوع حساب تاني بيترفض', wrongKind && wrongKind.message);

C.consume(r.id, { phone: PH });
ok(D.db.prepare('SELECT status FROM referral_codes WHERE id=?').get(r.id).status === 'used', 'الاستهلاك حوّل الحالة لـ used', D.db.prepare('SELECT status FROM referral_codes WHERE id=?').get(r.id).status);

let twice = null; try { C.consume(r.id, { phone: PH }); } catch (e) { twice = e; }
ok(!!twice && twice.codeUsed === true, 'الاستهلاك التاني بيترفض (codeUsed)', twice && twice.message);

let afterUse = null; try { C.verify({ code: r.code, phone: PH, kind: 'driver', ip: '1.2.3.4', HttpErr, bad }); } catch (e) { afterUse = e; }
ok(!!afterUse, 'كود مستخدم مايتحققش تاني', afterUse && afterUse.message);

const r2 = C.issue({ kind: 'supplier', phone: '01000000779', by: 'admin', bad });
C.revoke(r2.id, 'admin');
let revoked = null; try { C.verify({ code: r2.code, phone: '01000000779', kind: 'supplier', ip: '1.2.3.4', HttpErr, bad }); } catch (e) { revoked = e; }
ok(!!revoked, 'الكود الملغي مايتحققش', revoked && revoked.message);

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
