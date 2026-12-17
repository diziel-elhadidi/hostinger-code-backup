'use strict';
// PUT /api/portal/me بيحدّث المبعوت بس، ومابيمسحش الباقي.
require('./_portal1217')(async ({ D, call, ok, party, uid }) => {
  // ---- PUT /api/portal/me ----
  const user = () => D.db.prepare('SELECT name,phone,email FROM users WHERE id=?').get(uid);
  const prt = () => D.db.prepare('SELECT address,contact FROM parties WHERE code=?').get(party);
  let r = await call('PUT', '/api/portal/me', { address: 'عنوان جديد' });
  ok(r.status === 200, 'PUT بحقل واحد 200', r.j);
  ok(prt().address === 'عنوان جديد', 'العنوان اتحدّث', prt());
  ok(user().email === 'qa1217@example.com', 'الإيميل فضل', user());
  ok(user().phone === '01000000017', 'الموبايل فضل', user());
  ok(prt().contact === 'مسؤول', 'المسؤول فضل', prt());
  await call('PUT', '/api/portal/me', { email: 'new1217@example.com' });
  ok(user().email === 'new1217@example.com' && prt().address === 'عنوان جديد', 'تحديث الإيميل لوحده مابيمسحش العنوان', [user(), prt()]);
  await call('PUT', '/api/portal/me', { contact: '' });
  ok(prt().contact === null, 'المبعوت فاضي بيتمسح', prt());
});
