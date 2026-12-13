// IP العميل الموثوق (D38-ملحق، 2026-12-09): قيمة x-forwarded-for اللي بيبعتها العميل ما بتتاخدش.
// لو الاتصال جاي من بروكسي داخلي (عنوان خاص/loopback) ناخد آخر قيمة في الهيدر — دي اللي بروكسي السيرفر بيضيفها.
// لو الاتصال مباشر (عنوان عام) ناخد عنوان الاتصال نفسه ونتجاهل الهيدر تمامًا.
const PRIV = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd]|::ffff:(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.))/i;
function clientIp(req, max) {
  const sock = String((req && req.socket && req.socket.remoteAddress) || '');
  let ip = sock;
  if (!sock || PRIV.test(sock)) {
    const xf = String((req && req.headers && req.headers['x-forwarded-for']) || '')
      .split(',').map((s) => s.trim()).filter(Boolean).pop();
    if (xf) ip = xf;
  }
  ip = String(ip || '').replace(/^::ffff:/i, '');
  return max ? ip.slice(0, max) : (ip || null);
}
module.exports = { clientIp };
