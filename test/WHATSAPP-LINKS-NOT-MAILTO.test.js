'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — عيب من محمد (فيديو): على الموقع التسويقي، زرار «تواصل واتساب» بيفتح شيت مشاركة
// فيه Outlook وGmail — يعني اللينك mailto مش واتساب. المطلوب: كل عنصر مكتوب عليه واتساب/WhatsApp
// يفتح https://wa.me/<رقم دولي> (بـ?text= لو محتاج)، وصفر mailto على أي عنصر واتساب.
const fs = require('node:fs'), path = require('node:path');
const N = require('./_named')('WHATSAPP-LINKS-NOT-MAILTO');
const ROOT = path.join(__dirname, '..', 'public');
const WA = /^(https:\/\/wa\.me\/\d{8,15}|https:\/\/api\.whatsapp\.com\/send\?phone=\d{8,15}|whatsapp:\/\/)/;
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); let st; try { st = fs.statSync(p); } catch (e) { continue; } if (st.isDirectory()) { if (f !== 'node_modules') walk(p); } else if (/\.(html|js)$/.test(f) && st.size < 8 * 1024 * 1024) files.push(p); } })(ROOT);
N.ok(files.length > 100, '١) فحص صفحات الموقع (' + files.length + ' ملف)', files.length);

let mailtoWa = 0, waText = 0, mailtoWithText = 0, bad = [], waTotal = 0;
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  waText += (s.match(/https:\/\/wa\.me\/\d+\?text=/g) || []).length;
  const mt = s.match(/mailto:[^"'\\\s>]*\?text=/g) || [];
  mailtoWithText += mt.length;
  if (mt.length) bad.push(path.relative(ROOT, f));
  const re = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]{0,120}?)<\/a>/g; let m;
  while ((m = re.exec(s))) {
    const href = m[1], txt = m[2];
    if (!/واتس|whatsapp/i.test(txt)) continue;
    if (/^mailto:/i.test(href)) { mailtoWa++; bad.push(path.relative(ROOT, f) + ' → mailto'); continue; }
    if (WA.test(href)) { waTotal++; if (/\?text=/.test(href)) waText++; }
  }
}
N.ok(mailtoWithText === 0, '٢) صفر لينك mailto فيه ?text= (نية واتساب) في كل الموقع', mailtoWithText + ' في ' + bad.slice(0, 3).join(', '));
N.ok(mailtoWa === 0, '٣) صفر عنصر مكتوب عليه واتساب ولينكه mailto', mailtoWa);
N.ok(waTotal > 0, '٤) فيه لينكات واتساب صحيحة بالرقم الدولي', waTotal);
N.ok(waText > 0, '٥) لينكات واتساب بتحمل نص مسبق (?text=)', waText);
const sample = fs.readFileSync(path.join(ROOT, 'site-preview', 'prerender', 'ar', 'quote.html'), 'utf8');
N.ok(/https:\/\/wa\.me\/201000192313/.test(sample), '٦) صفحة عرض السعر بتفتح واتساب الشركة 201000192313');
N.ok(!/mailto:diziel\.eg@gmail\.com\?text=/.test(sample), '٧) صفحة عرض السعر مابقاش فيها mailto بنية واتساب');
N.ok(/wa\.me|api\.whatsapp\.com/.test(fs.readFileSync(path.join(ROOT, 'site-preview', 'entry.js'), 'utf8')), '٨) [بنيوي] مصدر الموقع (entry.js) بيبني لينكات wa.me');
N.done();
