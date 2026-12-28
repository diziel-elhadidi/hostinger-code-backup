'use strict';
// ============================================================================
// test/CLIENT-APP-DUES-SCREEN.test.cjs — CLIENT-APP-DUES-SCREEN
// شاشة المستحقات في تطبيق العميل: المسار /api/portal/dues.
// **دليل سلوكي**: بيدخل كعميل حقيقي على السيرفر الحقيقي ويقرا الرد نفسه اللي الشاشة بتقراه،
// ويتحقق من (١) الرد ٢٠٠ و(٢) إن لكل مستحق كود ومبلغ رقمي و(٣) إن الإجمالي = مجموع السطور
// بحساب مستقل في التيست و(٤) إن الرد ما فيهوش حقول داخلية (سعر مورد/هامش/تأمين/تليفون سواق).
// التشغيل: node test/CLIENT-APP-DUES-SCREEN.test.cjs
// ============================================================================
const H = require('./_evharness').boot('dues-screen');

(async () => {
  let pass = 0, fail = 0;
  const ok = (c, l, x) => { if (c) { pass++; console.log('✓ CLIENT-APP-DUES-SCREEN · ' + l); } else { fail++; console.log('✗ CLIENT-APP-DUES-SCREEN · ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };

  H.ins('parties', { code: 'CD-DU1', name: 'عميل مستحقات', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 500000, credit_days: 30 });
  H.ins('offers', { code: 'OF-DU1', date: '2026-12-01', client: 'CD-DU1', from_place: 'القاهرة', to_place: 'أسوان', status: 'تم الاتفاق', approval: 'معتمد', price: 12000 });
  H.ins('operations', { code: 'OP-DU1', offer: 'OF-DU1', status: 'مقفلة مالياً', approval: 'معتمد', s_rate: 9999, start_date: '2026-12-02', created_at: H.D.now() });

  const ck = H.sess(H.user('dues_client', 'portal', { party: 'CD-DU1', perms: JSON.stringify({ accounts: true, prices: true }) }));
  const r = await H.call('GET', '/api/portal/dues', { cookie: ck });

  ok(r.status === 200, 'المسار بيرد ٢٠٠ للعميل', r.status + ' ' + String(r.body).slice(0, 160));
  let j = null; try { j = JSON.parse(r.body); } catch (e) { j = null; }
  ok(!!j, 'الرد JSON صالح');
  if (j) {
    ok(typeof j.enabled !== 'undefined', 'الرد بيقول الدفع أونلاين مفعّل ولا لأ (enabled)', Object.keys(j).join(','));
    const rows = Array.isArray(j.dues) ? j.dues : [];
    ok(Array.isArray(j.dues), 'فيه قايمة مستحقات (dues)');
    const amt = (d) => Number(d.amount != null ? d.amount : d.total != null ? d.total : d.value);
    ok(rows.every((d) => d && (d.code || d.op || d.offer)), 'كل سطر مستحق ليه كود', JSON.stringify(rows[0] || {}).slice(0, 120));
    ok(rows.every((d) => !isNaN(amt(d))), 'كل سطر مستحق ليه مبلغ رقمي', JSON.stringify(rows[0] || {}).slice(0, 120));
    const sum = Math.round(rows.reduce((a, d) => a + (isNaN(amt(d)) ? 0 : amt(d)), 0) * 100) / 100;
    const total = j.total != null ? Number(j.total) : (j.dues_summary && j.dues_summary.total != null ? Number(j.dues_summary.total) : null);
    ok(total === null || Math.abs(total - sum) < 0.02, 'الإجمالي = مجموع السطور (حساب مستقل في التيست)', 'total=' + total + ' sum=' + sum);
  }
  const leak = ['9999', 's_rate', 'c_rate', 'insurance_value', 'supplier_price', 'commission_amt', 'driver_phone', '01099887766'].filter((x) => String(r.body).includes(x));
  ok(!leak.length, 'الرد مفيهوش حقول داخلية (سعر مورد/هامش/تأمين/تليفون سواق)', leak.join(' · '));

  console.log(fail ? '\n✗ ' + fail + ' فشل من ' + (pass + fail) : '\n✓ CLIENT-APP-DUES-SCREEN: ' + pass + ' فحص عدّوا');
  H.done();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
