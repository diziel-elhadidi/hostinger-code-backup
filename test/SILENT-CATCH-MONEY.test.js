'use strict';
// SILENT-CATCH-MONEY — #19 «مفيش catch صامت في مسار فلوس» (١ يناير ٢٠٢٧، أمر main)
//   القاعدة: كل catch في نطاق كتابة فلوس لازم يرمي، أو يسجّل (note/audit/console.error/bad/reject).
//   الـcatch اللي بيرجع null أو '' أو بيسكت = أحمر.
//   الحارس بيشتغل بطريقتين: (١) بيقيس الملفات الحقيقية ضد خط أساس معتمد، (٢) بيتأكد إن الكاشف نفسه
//   بيمسك كاتش صامت مدسوس (اختبار الكاشف) — فلو حد ضعّف الكاشف، الفحص بيقع.
// node test/SILENT-CATCH-MONEY.test.js
const fs = require('fs'), path = require('path'), os = require('os');
function scan(root) {
  root = root || '/workspace/diesel';
  const files = ['collect.js','invoices.js','moneyatomic.js','moneyaudit.js','moneyconfirm.js','clientwallet.js','depositreceipts.js','invoicesplit.js','adminfee.js','agentcomm.js','payments.js','pricing.js','clientprice.js']
    .filter(f => fs.existsSync(path.join(root, f)));
  const LOUD = /throw |note\(|audit\(|console\.(error|warn)|bad\(|reject\(|process\.stderr/i;
  const WRITE = /D\.insert|D\.update|D\.del\(|INSERT INTO|UPDATE |DELETE FROM|D\.run\(|D\.exec\(/;
  const rows = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    const re = /catch\s*(\([^)]*\))?\s*\{/g; let m;
    while ((m = re.exec(src))) {
      let i = re.lastIndex, depth = 1;
      while (i < src.length && depth > 0) { const ch = src[i]; if (ch === '{') depth++; else if (ch === '}') depth--; i++; }
      const body = src.slice(re.lastIndex, i - 1);
      if (LOUD.test(body)) continue;
      const back = src.slice(Math.max(0, m.index - 1200), m.index);
      if (!WRITE.test(back)) continue;
      rows.push({ f, line: src.slice(0, m.index).split('\n').length, body: body.replace(/\s+/g, ' ').trim().slice(0, 60) });
    }
  }
  return rows;
}


let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } };

const ROOT = path.join(__dirname, '..');
const BASE_FILE = path.join(ROOT, 'ops', 'baseline', 'silent-catch-money.txt');

const keysOf = (rows) => { const cnt = {}; return rows.map(r => { const k = r.f + '|' + r.body + '|'; cnt[k] = (cnt[k] || 0) + 1; return k + cnt[k]; }); };
const readBase = () => fs.readFileSync(BASE_FILE, 'utf8').split('\n').filter(l => l && !l.startsWith('#')).map(l => l.trim());

// ---------- ١) الكاشف نفسه: كاتش صامت مدسوس لازم يتمسك ----------
{
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scm-'));
  const src = fs.readFileSync(path.join(ROOT, 'payments.js'), 'utf8');
  // حقن: catch صامت بيرجع '' جوه دالة فيها كتابة
  const injected = src + '\nfunction _inj(a) { try { D.insert("ledger", { net: a }); } catch (e) { return ""; } }\n';
  fs.writeFileSync(path.join(tmp, 'payments.js'), injected);
  const found = scan(tmp).filter(r => r.f === 'payments.js');
  const caught = found.some(r => /return ""/.test(r.body));
  ok(caught, '١) الكاشف بيمسك catch صامت مدسوس بيرجع "" (اختبار الكاشف)', JSON.stringify(found.slice(-2)));
  // وكاش صامت بيرجع null
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'scm2-'));
  fs.writeFileSync(path.join(tmp2, 'payments.js'), src + '\nfunction _inj2(a) { try { D.update("ledger", a); } catch (e) { return null; } }\n');
  ok(scan(tmp2).filter(r => r.f === 'payments.js').some(r => /return null/.test(r.body)), '٢) الكاشف بيمسك catch صامت بيرجع null');
  // وكاش ساكت تمامًا
  const tmp3 = fs.mkdtempSync(path.join(os.tmpdir(), 'scm3-'));
  fs.writeFileSync(path.join(tmp3, 'payments.js'), src + '\nfunction _inj3(a) { try { D.insert("ledger", a); } catch (e) { } }\n');
  ok(scan(tmp3).filter(r => r.f === 'payments.js').some(r => r.body === ''), '٣) الكاشف بيمسك catch فاضي تمامًا');
  // وكاش سليم (بيسجل) مايتمسكش
  const tmp4 = fs.mkdtempSync(path.join(os.tmpdir(), 'scm4-'));
  fs.writeFileSync(path.join(tmp4, 'payments.js'), src + '\nfunction _ok(a) { try { D.insert("ledger", a); } catch (e) { require("./procsafe").note("swallowed_write", e, { where: "x" }); } }\n');
  ok(!scan(tmp4).filter(r => r.f === 'payments.js').some(r => /swallowed_write/.test(r.body)), '٤) الكاش اللي بيسجل مش بيتمسك (مفيش إيجابيات كاذبة)');
}

// ---------- ٢) الملفات الحقيقية ضد خط الأساس ----------
{
  const base = new Set(readBase());
  const now = keysOf(scan(ROOT));
  const added = now.filter(k => !base.has(k));
  const fixed = [...base].filter(k => !now.includes(k));
  ok(added.length === 0, '٥) مفيش catch صامت جديد في نطاق كتابة الفلوس', added.slice(0, 6).join(' · '));
  console.log('  خط الأساس: ' + base.size + ' · الحالي: ' + now.length + ' · اتصلّح: ' + fixed.length);
  ok(now.length <= base.size, '٦) العدد مش بيزيد عن خط الأساس', now.length + ' > ' + base.size);
}
console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
process.exit(fail ? 1 : 0);
