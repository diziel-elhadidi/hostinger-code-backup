'use strict';
// TRIP-CREATE-REQUIRES-OPERATOR (٣١ ديسمبر ٢٠٢٦، قرار main):
// النقلة ما تتعملش من غير مورد مربوط. من غير مورد مفيش سعر عربية ⇒ مفيش نصيب مالك ومفيش تسعير،
// يعني نقلة مش قابلة للتسعير أصلاً. لو المورد لسه مش معروف، النقلة تفضل «محتاجة عربية» في الطابور —
// مش تتسجل بمورد فاضي. مفيش استثناء: ديزل وسيط ومعندهاش عربيات، فكل عربية لها مورد.
const CODE = 'TRIP-CREATE-REQUIRES-OPERATOR';
const MSG = CODE + ': النقلة محتاجة عربية مربوطة بمورد — من غير مورد مفيش سعر عربية ولا نصيب مالك ولا تسعير. '
  + 'لو المورد لسه مش معروف، سيبها «محتاجة عربية» في الطابور لحد ما يتحدد.';

function operatorOf(trucks, truckCode) {
  const code = String(truckCode == null ? '' : truckCode).trim();
  if (!code) return '';
  const t = (trucks || []).find(x => x && String(x.code || '').trim() === code);
  if (!t) return '';
  return String(t.supplier == null ? '' : t.supplier).trim();
}

function check(trucks, truckCode) {
  const code = String(truckCode == null ? '' : truckCode).trim();
  if (!code) return { ok: false, code: CODE, supplier: '', reason: 'مفيش عربية مربوطة بالنقلة' };
  const supplier = operatorOf(trucks, code);
  if (!supplier) return { ok: false, code: CODE, supplier: '', reason: 'العربية ' + code + ' مش مربوطة بمورد' };
  return { ok: true, code: CODE, supplier: supplier, reason: '' };
}

module.exports = { CODE, MSG, operatorOf, check };
