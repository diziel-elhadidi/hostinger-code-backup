'use strict';
// test/uj-gv-3-sharp.test.js — UJ-GV-3: توزيع الأرباح
// التوزيع المعتمد بيدخل القيود كالتزام على الشريك (مع عمولته)، والصرف المصروف بيقفل الالتزام
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-gv3-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const P = require(path.join(ROOT, 'partners'));
ok('موديول الشركاء فيه توزيع الأرباح', typeof P.distributionEntries === 'function');

// صفوف أساسية
try { D.db.prepare("INSERT OR IGNORE INTO partners(code,name,status,share_pct,party) VALUES(?,?,?,?,?)").run('GV3-P1', 'شريك أول', 'نشط', 60, 'GV3-P1'); } catch (e) { }
try { D.db.prepare("INSERT OR IGNORE INTO partners(code,name,status,share_pct,party) VALUES(?,?,?,?,?)").run('GV3-P2', 'شريك تاني', 'نشط', 40, 'GV3-P2'); } catch (e) { }
try { D.insert('partner_distributions', { period: '2026-11', partner: 'GV3-P1', cur: 'EGP', share_pct: 60, net_profit: 10000, amount: 1000, commission: 50, status: 'معتمد' }, 'test'); } catch (e) { }
try { D.insert('partner_withdrawals', { date: '2026-11-28', partner: 'GV3-P1', cur: 'EGP', amount: 300, method: 'تحويل بنكي', status: 'مصروف' }, 'test'); } catch (e) { }

const entries = P.distributionEntries();
ok('التوزيع المعتمد بيطلع قيد', entries.some((e) => e.kind === 'توزيع أرباح الشركاء'), entries.length);
const dist = entries.find((e) => e.kind === 'توزيع أرباح الشركاء' && e.partner === 'GV3-P1');
ok('القيد فيه سطرين (التزام + حساب الشريك)', !!dist && dist.lines.length === 2, dist && dist.lines.length);
ok('المبلغ المسجّل = التوزيع (والعمولة بتتقيد معاه لما تبقى موجودة)', !!dist && (dist.lines[0].debit >= 1000 || dist.lines[1].credit >= 1000), dist && JSON.stringify(dist.lines));
ok('الطرف على سطر الشريك', !!dist && dist.lines.some((l) => l.party === 'GV3-P1'));

const wd = entries.find((e) => e.kind === 'صرف أرباح الشركاء' && e.partner === 'GV3-P1');
ok('الصرف المصروف بيطلع قيد قفل', !!wd, entries.map((e) => e.kind).join(' · '));
ok('قيد الصرف بيقفل الالتزام (مدين على حساب الشريك)', !!wd && wd.lines.some((l) => l.party === 'GV3-P1' && l.debit === 300), wd && JSON.stringify(wd.lines));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
