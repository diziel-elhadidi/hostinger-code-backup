'use strict';
// ============================================================================
// CLOSE-05-2-POD-BLOCKED — «POD موجود والاقفال بيرجّع ٤٠٠ مفيش إثبات تسليم»
//
// العيب (١ يناير ٢٠٢٧): قبول المستلم من لينك المستلم (bolrecv.record) كان بيكتب صورة/إثبات
// التسليم في attachments بس، ومابيسجّلش توقيع المستلم في bol_signatures.
// hasCompletePod (gates.js:39) بتشترط الاتنين (POD + توقيع)، فكانت بترجّع false والاقفال
// يرجّع ٤٠٠ رغم إن المستلم ردّ باسمه والإثبات اتسجل.
//
// الحارس: المستلم يردّ من اللينك ⇒ hasCompletePod=true ⇒ الاقفال يعدّي.
// الضابط السالب: من غير ردّ المستلم ⇒ false (ومفيش POD ⇒ false كمان).
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-close052-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module');
const _origLoad = Module._load;
Module._load = function (request) {
  if (request === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) };
  return _origLoad.apply(this, arguments);
};
const D = require('../db');
const K = require('../compute');
const G = require('../gates');
const RC = require('../bolrecv');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };

const OP = 'OP-C052-1';
const BOL = 'BOL-C052-1';
const TOK = 'tok-c052-1';
const nowIso = new Date().toISOString();

ins('operations', { code: OP, status: 'تم التسليم', client: 'C-C052', truck: 'T-1', from_place: 'القاهرة', to_place: 'أسيوط', created_at: nowIso });
ins('bols', { bol_no: BOL, op_code: OP, version: 1, created_at: nowIso, status: 'valid', seal_no: 'SEAL-1', verify_code: 'VC-1', snapshot: '{}', issued_by: 'test', issued_at: nowIso, code: BOL });
ins('bol_recv_links', { token: TOK, bol_no: BOL, version: 1, created_by: 'test', created_at: nowIso, expires_at: new Date(Date.now() + 86400e3).toISOString() });
D.bump();

// ١) قبل أي ردّ: مفيش POD ⇒ الحارس بيرفض
ok(G.hasCompletePod(OP) === false, '١) قبل الردّ: مفيش إثبات تسليم (الحارس بيرفض)', G.hasCompletePod(OP));

// ٢) المستلم ردّ من اللينك باسمه (من غير صورة) ⇒ إثبات + توقيع مسجّلين
const r = RC.record(TOK, { name: 'مستلم تجريبي', note: 'استلمت الشحنة' }, { headers: {}, socket: { remoteAddress: '127.0.0.1' } });
ok(r && r.ok === true, '٢) ردّ المستلم من اللينك اتسجل', r && r.code);
const att = D.db.prepare("SELECT COUNT(*) c FROM attachments WHERE entity='operations' AND ref_code=? AND kind=?").get(OP, K.POD_KIND);
ok(+att.c === 1, '٢) إثبات التسليم (POD) على النقلة', +att.c);
const sig = D.db.prepare("SELECT COUNT(*) c FROM bol_signatures s JOIN bols b ON b.id=s.bol_id WHERE b.op_code=? AND s.role='receiver'").get(OP);
ok(+sig.c === 1, '٢) توقيع المستلم في bol_signatures', +sig.c);

// ٣) الحارس بقى بيعدّي — ده اللي كان بيقفل الشغل
ok(G.hasCompletePod(OP) === true, '٣) POD + ردّ المستلم ⇒ الاقفال يعدّي', G.hasCompletePod(OP));

// ٤) الضابط السالب: نقلة تانية ليها POD بس مفيش ردّ مستلم ⇒ الحارس يرفض
const OP2 = 'OP-C052-2';
ins('operations', { code: OP2, status: 'تم التسليم', client: 'C-C052', created_at: nowIso });
D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES('operations',?,?,?,?,?,?,?,?,?)").run(OP2, K.POD_KIND, 'pod.jpg', 'image/jpeg', 1, 'test/pod.jpg', '', nowIso, 'test');
D.bump();
ok(G.hasCompletePod(OP2) === false, '٤) POD لوحده من غير ردّ مستلم ⇒ الحارس يرفض', G.hasCompletePod(OP2));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
