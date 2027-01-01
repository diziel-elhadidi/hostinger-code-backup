'use strict';
// BR07-CREDIT-SUSPEND-45 (المرحلة ٥): إيقاف خدمة المتأخر = ٤٥ يوم، والافتراضي منع.
const N = require('./_named')('BR07-CREDIT-SUSPEND-45');
const H = require('./_evharness').boot('j5-br07');
const C = require('../collect');
const D = H.D;
(async () => {
  N.ok(Number(C.DEFAULTS.service_stop_days) === 45, 'الافتراضي ٤٥ يوم مش ٣٠', C.DEFAULTS.service_stop_days);
  N.ok(String(C.DEFAULTS.service_stop_mode) === 'block', 'الافتراضي منع مش تحذير', C.DEFAULTS.service_stop_mode);
  const cfg = (() => { try { return C.cfg(); } catch (e) { return {}; } })();
  N.ok(Number(cfg.service_stop_days) === 45, 'الإعداد المقروء من غير تعديل = ٤٥', cfg.service_stop_days);
  try { D.setSetting('collect', { service_stop_days: 30 }); } catch (e) {}
  const cfg2 = (() => { try { return C.cfg(); } catch (e) { return {}; } })();
  N.ok(Number(cfg2.service_stop_days) === 30, 'تعديل الإعداد بيتقرا (القاعدة إعداد مش رقم مكتوب في الكود)', cfg2.service_stop_days);
  N.done();
})();
