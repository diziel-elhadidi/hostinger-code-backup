'use strict';
// 2026-12-13 (قرار محمد عبر Main): مصدر واحد لأدوار المال. أي قايمة مالية تانية بتستورد من هنا — مفيش قايمة خامسة.
//   APPROVE = اعتماد فلوس · READ = قراءة الماليات · PRICING = سلطة التسعير والخصومات (منفصلة، زي ما هي)
const APPROVE = ['admin', 'acc_mgr', 'fin_mgr'];
const READ = ['admin', 'acc_mgr', 'fin_mgr', 'executive'];
const PRICING = ['admin', 'fin_mgr'];
const MONEY_ENTITIES = ['custody', 'ledger', 'shortages', 'rent_bills', 'tax_payments', 'expenses'];
const MONEY_2FA = ['admin', 'executive', 'fin_mgr', 'accountant', 'acc_mgr'];   // 2026-12-13: إلزام التوثيق من أول دخول
module.exports = { APPROVE, READ, PRICING, MONEY_ENTITIES, MONEY_2FA };
