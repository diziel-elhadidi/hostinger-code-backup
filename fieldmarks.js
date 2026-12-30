'use strict';
// UI-133: مطابقة أسماء الحقول الناقصة بلافتات الحقول عشان تتحط علامة حمرا جنب الحقل نفسه.
function matchLabels(labels, missing) {
  const out = [];
  const L = (labels || []).map((t) => String(t || ''));
  for (const raw of (missing || [])) {
    const name = String(raw || '').trim();
    if (!name) continue;
    const idx = L.findIndex((t) => t.includes(name));
    if (idx >= 0) out.push({ name, label: L[idx], index: idx });
  }
  return out;
}
module.exports = { matchLabels };
