'use strict';
// ============================================================================
// WALLET-RULES-TOPUP — قواعد الشحن (قرار محمد ٢٩ ديسمبر ٢٠٢٦ عبر main)
//
//   - القنوات: إنستاباي · تحويل بنكي · كاش في المكتب. **مفيش فيزا**.
//   - الرصيد مايتحركش قبل اعتماد الحسابات أو الأدمن.
//   - الـ٥٠٠٠ («رد مطلوب») **مش** حد للمحفظة: شحن ٦٠٠٠ قابل للاستخدام كله.
//   - القواعد في مكان واحد (settings/wallet_rules) — تتغير من الإعدادات من غير نشر كود.
//
// التشغيل: node test/wallet-rules-topup.test.js
// ============================================================================
const H = require('./_wallet');
H.setup('rules-topup');
const D = require('../db');
const PO = require('../portal');
const RULES = require('../walletrules');
const { ok, done, caller, people } = H;

(async () => {
  const U = people(D, [
    ['a', 'PT-RL-A', 'portal', 'rl-a'],
    ['acc', null, 'acc_mgr', 'rl-acc'],
    ['fin', null, 'fin_mgr', 'rl-fin'],
    ['ops', null, 'operations', 'rl-ops'],
    ['exec', null, 'executive', 'rl-exec'],
  ]);
  const call = caller(PO);
  const bal = async () => (await call(['portal', 'wallet'], 'GET', U.a)).payload.available;

  console.log('== ١) القنوات من مكان واحد ==');
  const m = RULES.methods();
  ok('تلات قنوات بس', m.length === 3, JSON.stringify(m));
  ok('إنستاباي وتحويل وكاش', ['إنستاباي', 'تحويل بنكي', 'كاش'].every((x) => m.includes(x)), JSON.stringify(m));
  ok('مفيش فيزا', !m.some((x) => /فيزا|فيزا|card|visa/i.test(x)), JSON.stringify(m));
  const view = await call(['portal', 'wallet'], 'GET', U.a);
  ok('الشاشة بتعرض نفس القنوات', JSON.stringify(view.payload.methods) === JSON.stringify(m), JSON.stringify(view.payload.methods));
  const visa = await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 100, method: 'فيزا', ref_no: 'X' });
  ok('شحن بفيزا ⇒ ٤٠٠', visa.status === 400, JSON.stringify(visa.error));

  console.log('== ٢) أدوار الاعتماد ==');
  ok('الحسابات (acc_mgr) من أدوار الاعتماد', RULES.confirmRoles().includes('acc_mgr'), JSON.stringify(RULES.confirmRoles()));
  ok('الأدمن من أدوار الاعتماد', RULES.confirmRoles().includes('admin'));
  const rq = await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 6000, method: 'تحويل بنكي', ref_no: 'BNK-1' });
  const id = rq.payload.topup.id;
  ok('التشغيل مايعتمدش ⇒ ٤٠٣', (await call(['fin', 'wallet', 'topup', String(id), 'confirm'], 'POST', U.ops, {})).status === 403);
  ok('التنفيذي مايعتمدش ⇒ ٤٠٣', (await call(['fin', 'wallet', 'topup', String(id), 'confirm'], 'POST', U.exec, {})).status === 403);
  const cf = await call(['fin', 'wallet', 'topup', String(id), 'confirm'], 'POST', U.acc, {});
  ok('الحسابات بتعتمد', cf.status === 200 && cf.payload.status === 'مؤكد', JSON.stringify(cf.payload || cf.error));

  console.log('== ٣) الـ٥٠٠٠ مش حد للمحفظة ==');
  ok('القاعدة: الـ٥٠٠٠ مش سارية على المحفظة', RULES.creditRefundMinApplies() === false);
  ok('الرصيد بقى ٦٠٠٠ كله متاح', (await bal()) === 6000, await bal());
  const row = D.db.prepare('SELECT remaining,refund_state FROM client_credits WHERE party_code=?').get('PT-RL-A');
  ok('صف الرصيد «رصيد» ومتبقي كامل', row && row.refund_state === 'رصيد' && row.remaining === 6000, JSON.stringify(row));

  console.log('== ٤) القواعد بتتغير من الإعدادات ==');
  const before = RULES.all();
  RULES.save({ wallet: { methods: ['إنستاباي', 'تحويل بنكي', 'كاش', 'فيزا'] } }, U.acc);
  ok('الإعداد اتخزن في settings/wallet_rules', !!(D.getSettings() || {}).wallet_rules, 'missing');
  ok('والقايمة بقت فيها فيزا بعد التعديل', RULES.methods().includes('فيزا'), JSON.stringify(RULES.methods()));
  const nowOk = await call(['portal', 'wallet', 'topup'], 'POST', U.a, { amount: 50, method: 'فيزا', ref_no: 'V-1' });
  ok('والشحن بيها بقى مقبول', nowOk.status === 200, JSON.stringify(nowOk.error));
  RULES.save({ wallet: { methods: before.wallet.methods } }, U.acc);
  ok('ورجّعناها زي قرار محمد', JSON.stringify(RULES.methods()) === JSON.stringify(before.wallet.methods), JSON.stringify(RULES.methods()));

  done('WALLET-RULES-TOPUP');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
