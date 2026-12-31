'use strict';
const N = require('../numinput');
const out = {
  arabic_thousands: N.toMoney('٥٬٠٠٠'),
  arabic_plain: N.toMoney('١٢٣٤'),
  arabic_decimal: N.toMoney('١٢٣٤٫٥٦'),
  persian: N.toNum('۱۲۳'),
  latin_commas: N.toMoney('5,000.50'),
  negative: N.toNum('-٢٥٠'),
  garbage: N.toMoney('خمسة آلاف'),
  empty: N.toMoney(''),
  nullish: N.toMoney(null),
  number_passthrough: N.toMoney(5000),
  bounds_fail: N.toMoney('9000', { max: 8000 }),
  bounds_ok: N.toMoney('٧٬٥٠٠', { max: 8000 }),
  float_round: N.toMoney('10.005'),
  detect: [N.hasArabicDigits('٥٬٠٠٠'), N.hasArabicDigits('5000')],
};
console.log(JSON.stringify(out, null, 1));
