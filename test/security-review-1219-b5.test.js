'use strict';
// ============================================================================
// test/security-review-1219-b5.test.js — بنود ١٥ و١٦ (19 ديسمبر 2026) — إثبات سلوكي مش قراءة كود
//   ١٦: المورد بيأكّد عرضه المقبول من مساره (b.confirm) — قبل الفيكس الطلب كان بيدخل مسار التسعير ويرمي خطأ.
//   ١٥: مستند التسجيل بيتحفظ بنوعه الأصلي لو محكوم، فبوابة المستندات (docacl.isLic) بتعرفه؛ لو اتخزن «أخرى» مش بتعرفه.
// التشغيل: node test/security-review-1219-b5.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(typeof x === 'object' ? JSON.stringify(x) : x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-secrev-1219b5');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.ADMIN_PASSWORD = 'Sr!pass1219b5'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map(r => r.name));
function ins(t, o) { const have = cols(t); const k = Object.keys(o).filter(x => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map(x => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map(x => o[x])).lastInsertRowid; }
const httpErr = (code) => (m) => { const e = new Error(m); e.status = code; return e; };

(async () => {
  const now = new Date().toISOString();
  const quotes = require('../quotes');
  const docacl = require('../docacl');

  // ===== ١٦) تأكيد المورد لعرضه المقبول =====
  ins('parties', { code: 'SP-1', type: 'مورد', name: 'مورد تجريبي', status: 'نشط', created_at: now });
  ins('offers', { code: 'OF-16', date: '2026-12-01', client: 'CD-16', from_place: 'القاهرة', to_place: 'أسوان', status: 'قيد التسعير', price: 12000, tons: 30, created_at: now });
  ins('supplier_quotes', { code: 'Q-16', offer: 'OF-16', supplier: 'SP-1', status: quotes.ST.accepted, price: 9000, basis: 'للنقلة', requested_at: now });
  const ctx = { u: { username: 'sp-1', name: 'مورد تجريبي' }, bad: httpErr(400), forbid: httpErr(403), nf: httpErr(404) };
  const x = { p: { code: 'SP-1' }, perms: { quote: true }, c: { maps: { off: new Map(), par: new Map() } } };

  const r1 = quotes.portalReply(ctx, x, 'Q-16', { confirm: true });
  const row1 = D.db.prepare('SELECT status,confirm_at,confirm_by FROM supplier_quotes WHERE code=?').get('Q-16');
  ok(r1 && r1.ok === true, '١٦أ) المورد أكّد عرضه المقبول من مساره → ok', r1);
  ok(!!(row1 && row1.confirm_at), '١٦ب) التأكيد اتسجل على العرض (confirm_at) — العرض بقى ملزم', row1);

  const r2 = quotes.portalReply(ctx, x, 'Q-16', { confirm: true });
  ok(r2 && r2.ok === true && r2.already === true, '١٦ج) تأكيد تاني بيرجع already (مش بيكسر ولا بيكرر)', r2);

  D.db.prepare("UPDATE supplier_quotes SET status=? WHERE code='Q-16'").run(quotes.ST.wait);
  let threw = null; try { quotes.portalReply(ctx, x, 'Q-16', { confirm: true }); } catch (e) { threw = e; }
  ok(!!threw, '١٦د) تأكيد عرض مش مقبول بيترفض', threw && threw.message);

  // ===== ١٥) نوع المستند المحكوم =====
  ok(docacl.LICENSE_KINDS.indexOf('رخصة قيادة') >= 0, '١٥أ) «رخصة قيادة» نوع محكوم في docacl (بوابة المستندات بتعتمد عليه)', docacl.LICENSE_KINDS.slice(0, 4));
  ok(docacl.isLic({ kind: 'رخصة قيادة' }) === true, '١٥ب) مستند بنوعه الأصلي بيعدي بوابة الرخصة', docacl.isLic({ kind: 'رخصة قيادة' }));
  ok(docacl.isLic({ kind: 'أخرى' }) === false, '١٥ج) نفس المستند لو اتخزن «أخرى» مش بيعدي البوابة — يعني الفيكس له أثر حقيقي', docacl.isLic({ kind: 'أخرى' }));
  const ob = fs.readFileSync(path.join(__dirname, '..', 'onboard.js'), 'utf8');
  ok(/LICENSE_KINDS\.indexOf\(String\(d\.title/.test(ob), '١٥د) مسار تحويل التسجيل بيستخدم نفس القايمة وقت الحفظ', 'لسه أخرى');

  console.log('\nPASS ' + pass + '   FAIL ' + fail);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('CRASH', e && e.message); process.exit(2); });
