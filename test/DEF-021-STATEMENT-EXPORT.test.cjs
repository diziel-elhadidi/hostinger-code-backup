// DEF-021 (UI-270) — «مفيش تصدير Excel/CSV، طباعة PDF بس، والشاشة مش ظاهرة في الشريط الجانبي فوق الطية».
// الفحص: تصدير CSV من نفس مسار الكشف (نفس الصلاحية، نفس الصفوف اللي على الشاشة)، والشاشة بقت جوه القايمة.
const H = require('./_evharness').boot('def021export');
const fs = require('node:fs'), path = require('node:path'), assert = require('assert');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

(async () => {
  H.ins('parties', { code: 'DF021-C', type: 'عميل', name: 'عميل تصدير الكشف', active: 1, status: 'نشط' });
  const owner = H.sess(H.user('def021owner@example.test', 'portal', { party: 'DF021-C' }));
  const member = H.sess(H.user('def021member@example.test', 'portal', { party: 'DF021-C', perms: JSON.stringify({ member: true, owner: false }) }));

  let j = await H.call('GET', '/api/portal/statement', { cookie: owner });
  assert.strictEqual(j.status, 200, 'الكشف العادي ⇒ ٢٠٠ — الفعلي ' + j.status + ' ' + String(j.body).slice(0, 120));
  assert.ok(Array.isArray(j.json.lines), 'الكشف بيرجّع lines');
  const nLines = j.json.lines.length;

  let c = await H.call('GET', '/api/portal/statement?format=csv', { cookie: owner });
  assert.strictEqual(c.status, 200, 'تصدير CSV ⇒ ٢٠٠ — الفعلي ' + c.status + ' ' + String(c.body).slice(0, 120));
  assert.ok(/text\/csv/.test(String(c.headers['Content-Type'] || c.headers['content-type'] || '')), 'Content-Type = text/csv');
  const cd = String(c.headers['Content-Disposition'] || c.headers['content-disposition'] || '');
  assert.ok(/attachment/.test(cd) && /statement-DF021-C-/.test(cd), 'تنزيل باسم ملف فيه كود الطرف — ' + cd);
  assert.strictEqual(c.body.charCodeAt(0), 0xFEFF, 'الملف بيبدأ بـ BOM (عشان العربي يفتح صح في Excel)');
  const rows = c.body.replace(/^\uFEFF/, '').split('\r\n').filter((x) => x.length);
  assert.strictEqual(rows[0], 'التاريخ,البيان,العملية,النوع,الكمية,النولون,بياتات,عطلات,رسوم طريق,إكرامية,الإجمالي,الضريبة,عهدة,دفعة,القيمة النهائية,الرصيد,ملاحظات', 'سطر العناوين زي أعمدة الشاشة — ' + rows[0]);
  assert.strictEqual(rows.length, nLines + 1, 'عدد سطور الملف = سطور الكشف + العناوين (' + nLines + ' + 1)');

  let d = await H.call('GET', '/api/portal/statement?format=csv', { cookie: member });
  assert.strictEqual(d.status, 403, 'من غير صلاحية الحسابات ⇒ ٤٠٣ على التصدير — الفعلي ' + d.status);

  const pa = SRC.slice(SRC.indexOf('async function portalAccount('), SRC.indexOf('async function portalAccount(') + 3500);
  assert.ok(/تصدير Excel\/CSV/.test(pa), 'زر «تصدير Excel/CSV» موجود في شاشة كشف الحساب');
  assert.ok(/location\.href = '\/api\/portal\/statement\?format=csv'/.test(pa), 'الزر بينده مسار التصدير');
  const nav = SRC.slice(SRC.indexOf('function portalNav()'), SRC.indexOf('function portalNav()') + 2200);
  assert.ok(/items\.push\(\['account', 'كشف الحساب', 'acct'\]\)/.test(nav), '«كشف الحساب» بقه جوه items (فوق الطية)');
  assert.ok(/const acctItem = null;/.test(nav), 'ومش مكرر تحت الخط للعميل');

  console.log('DEF-021-STATEMENT-EXPORT PASS ' + JSON.stringify({ lines: nLines, csv_rows: rows.length, cols: 17, member_no_perm: 403, nav_above_fold: true }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
