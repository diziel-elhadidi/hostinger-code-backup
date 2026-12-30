'use strict';
// بند ٥٦٦ (قرار مؤقت عبر main، ١٨ ديسمبر ٢٠٢٦): جملة سقف مسؤولية ديزل عند عمولة الوساطة
// 2026-12-24 (أمر-٢٧٢/٣٠٥): صندوق سقف المسؤولية اتشال من نص البوليصة — النص بقى ٦ نقاط بلا أي سقف بمبلغ أو نسبة.
// 2026-12-25 (أمر-٢٧٢): الفلتر ده اتشال من مسار الطباعة خالص (bol.js وdocsen.js بيطبعوا الإعداد بالحرف).
// الوحدة باقية للاختبارات القديمة بس — مفيش أي مسار طباعة بينادي عليها.
const AR_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

function arNum(n) {
  return String(n).split('').map((d) => (/[0-9]/.test(d) ? AR_DIGITS[+d] : d)).join('');
}

// الجملة المستهدفة: أي نقطة مرقّمة بتتكلم عن سقف مسؤولية ديزل/الوسيط عند العمولة
function isBrokerCapPoint(body) {
  const t = String(body || '');
  return /عمولة\s+الوساطة/.test(t) && /(مسؤولية|تعويض)/.test(t) && /ديزل|الوسيط/.test(t);
}

// يشيل النقطة دي من النص ويعيد ترقيم الباقي (الأرقام علامات قائمة، مفيش إحالة ليها في مكان تاني)
function stripBrokerCap(text, heading) {
  // 2026-12-18 (بند ٥٦٦، قرار main): عنوان «المسؤولية عن البضاعة» بيتطبع مرة واحدة — أول سطر في الإعداد بيتشال لو هو نفس العنوان.
  const dropHeading = heading === undefined ? 'المسؤولية عن البضاعة' : heading;
  const src = String(text == null ? '' : text);
  if (!src.trim()) return { text: src, dropped: 0 };
  const lines = src.split('\n');
  const out = [];
  let dropped = 0;
  let pending = null;   // {head, body:[]}
  const flush = () => {
    if (!pending) return;
    const body = pending.body.join('\n').trim();
    if (isBrokerCapPoint(body)) { dropped++; pending = null; return; }
    out.push({ head: pending.head, body });
    pending = null;
  };
  for (const line of lines) {
    const m = line.match(/^\s*[٠-٩0-9]+\s*[.．]\s*(.*)$/);
    if (m) { flush(); pending = { head: true, body: [m[1]] }; continue; }
    if (pending) pending.body.push(line);
    else out.push({ head: false, body: line });
  }
  flush();
  if (dropHeading) { const k = out.findIndex((x) => String(x.body).trim()); if (k >= 0 && String(out[k].body).trim() === dropHeading && !out[k].head) out.splice(k, 1); }
  let n = 0;
  const res = out.map((seg) => {
    if (!seg.head) return seg.body;
    n += 1;
    return arNum(n) + '. ' + seg.body;
  }).join('\n');
  return { text: res, dropped: dropped };
}

module.exports = { stripBrokerCap, isBrokerCapPoint, arNum };
