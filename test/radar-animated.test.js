'use strict';
// test/radar-animated.test.js — RADAR-ANIMATED (قرار محمد ٢٥ ديسمبر، ٨:٣٥م + تعديل ٩:٤٥م)
// الشاشة: نوع عربية واحد · شعاع بيلف · عدّاد «لقينا ن عربيات» · أزرار النطاق من الإعدادات ·
// كارت النقطة (النوع · المسافة · توصلك خلال · آخر تحديث · احجز العربية دي) · القديمة متلمومة في سطر ·
// حالة «مفيش عربيات» · ومن غير نوع: اختيار النوع الأول.
// القاعدة: كل القياس من الرسم المرسوم (cx/cy/fill/x/y/text) مش من كائن البيانات.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

const RC = require(path.join(ROOT, 'public', 'radar-client.js'));
ok(!!RC && typeof RC.render === 'function', 'موديول شاشة الرادار موجود', RC && typeof RC.render);
if (!RC || typeof RC.render !== 'function') { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(1); }

const RADIUS_KM = 50, RING_PX = 138;   // الدايره الخارجية = ٥٠ كم على ١٣٨ بكسل
const truck = (o) => Object.assign({ truck: 'T', plate: 'ط س 1', type: 'جامبو', distance_km: 10, heading: { deg: 0 }, last: { age_min: 2, state: 'live' } }, o);
const DATA = {
  type: 'جامبو', radius_km: RADIUS_KM, radii: [25, 50, 100, 250], updated_min: 3,
  trucks: [
    truck({ truck: 'T1', plate: 'ط ج 1111', distance_km: 8.2, heading: { deg: 0 }, distance_kind: 'straight', approx: true }),
    truck({ truck: 'T2', plate: 'ط ج 2222', distance_km: 21.5, heading: { deg: 90 }, distance_kind: 'straight', approx: true }),
    truck({ truck: 'T3', plate: 'ط ج 3333', distance_km: 44.9, heading: { deg: 180 }, distance_kind: 'straight', approx: true }),
    truck({ truck: 'T4', plate: 'ط ج 4444', distance_km: 12.0, heading: { deg: 45 }, last: { age_min: 190, state: 'stale', stale: true } }),
    truck({ truck: 'T5', plate: 'ط ج 5555', distance_km: 30.0, heading: { deg: 270 }, last: { age_min: 400, state: 'stale', stale: true } }),
  ],
};
const H = RC.render(DATA);

// ---------- (أ) المقياس: بُعد كل نقطة عن المركز = المسافة ÷ النطاق × نصف قطر الدايره ----------
const dotCircles = (H.match(/<circle cx="[\d.]+" cy="[\d.]+" r="5"[^>]*>/g) || []).map((s) => ({
  truck: (s.match(/data-truck="([^"]*)"/) || [])[1],
  kind: (s.match(/data-kind="([^"]*)"/) || [])[1],
  fill: (s.match(/fill="(#[0-9a-f]{6})"/) || [])[1],
  cx: +(s.match(/cx="([\d.]+)"/) || [])[1],
  cy: +(s.match(/cy="([\d.]+)"/) || [])[1],
}));
ok(dotCircles.length === 5, '٥ نقط مرسومة على الخريطة', dotCircles.length);
const ringPx = (() => {   // نصف قطر الدايره الخارجية من الرسم نفسه
  const rs = (H.match(/stroke-dasharray[^>]*r="(\d+)"/g) || []).map((s) => +(s.match(/r="(\d+)"/) || [])[1]);
  const alt = (H.match(/<circle cx="150" cy="150" r="(\d+)" fill="none" stroke="#9fb6c8"/g) || []).map((s) => +(s.match(/r="(\d+)"/) || [])[1]);
  const all = rs.concat(alt);
  return all.length ? Math.max.apply(null, all) : 0;
})();
ok(ringPx === RING_PX, 'دايرة النطاق الخارجية = ١٣٨ بكسل (مقروءة من الـSVG)', ringPx);
const geoBad = [];
for (const t of DATA.trucks) {
  const d = dotCircles.find((c) => c.truck === t.truck);
  if (!d) { geoBad.push([t.truck, 'مفيش نقطة']); continue; }
  const got = Math.round(Math.hypot(d.cx - 150, d.cy - 150) * 10) / 10;
  const want = Math.round((t.distance_km / RADIUS_KM) * ringPx * 10) / 10;
  if (Math.abs(got - want) > 1) geoBad.push([t.truck, t.distance_km, got, want]);
}
ok(geoBad.length === 0, 'كل نقطة على بُعد = المسافة ÷ النطاق × نصف قطر الدايره (لكل عربية بقيمتها)', geoBad);
// والاتجاه كمان: النقطة اللي شمال (deg 0) فوق المركز، والشرق (90) يمينه
const c1 = dotCircles.find((c) => c.truck === 'T1'), c2 = dotCircles.find((c) => c.truck === 'T2');
ok(c1 && Math.abs(c1.cx - 150) < 1 && c1.cy < 150, 'شمال = فوق المركز', c1 && [c1.cx, c1.cy]);
ok(c2 && c2.cx > 150 && Math.abs(c2.cy - 150) < 1, 'شرق = يمين المركز', c2 && [c2.cx, c2.cy]);

// ---------- (ب) نوع واحد: الشاشة بترسم نوع واحد بس ----------
ok(new RegExp('<h2>جامبو قريبة منك</h2>').test(H), 'اسم النوع فوق الرادار', (H.match(/<h2>[^<]*/) || [])[0]);
ok(/class="rdr-change"[^>]*>غيّر النوع</.test(H), 'ومعاه زرار «غيّر النوع»', null);
ok(!/تريلا|قلاب/.test(H.replace(/<style>[\s\S]*?<\/style>/, '')), 'ومفيش أي نوع تاني في الشاشة', null);

// ---------- (ج) الألوان: لون واحد للمتاحة، رمادي للقديمة بس ----------
const liveFills = Array.from(new Set(dotCircles.filter((c) => c.kind === 'live').map((c) => c.fill)));
const oldFills = Array.from(new Set(dotCircles.filter((c) => c.kind === 'old').map((c) => c.fill)));
ok(liveFills.length === 1, 'المتاحة كلها بلون واحد', liveFills);
ok(oldFills.length === 1, 'والقديمة كلها بلون واحد', oldFills);
ok(liveFills[0] !== oldFills[0], 'والرمادي للقديمة بس (لون مختلف)', [liveFills, oldFills]);
ok(dotCircles.every((c) => (c.kind === 'old' ? c.fill === RC.OLD_COLOR : c.fill === RC.LIVE_COLOR)), 'ومفيش لون تالت', dotCircles.map((c) => c.fill));
ok(!/rdr-legend|rdr-lg|مفتاح ألوان/.test(H), 'ومفتاح الألوان اتشال', null);

// ---------- (د) القديمة: مفيش في الجدول الرئيسي، والتنبيه مرة واحدة ----------
const tbody = (H.match(/<tbody>([\s\S]*?)<\/tbody>/) || [])[1] || '';
const rowCount = (tbody.match(/<tr>/g) || []).length;
ok(rowCount === 3, 'الجدول الرئيسي فيه المتاحة بس (٣)', rowCount);
ok(!/ط ج 4444|ط ج 5555/.test(tbody), 'ومفيش عربية قديمة في الجدول الرئيسي', tbody.slice(0, 120));
ok(!/موقع قديم/.test(tbody), 'ولا أي سطر «موقع قديم» جوه الجدول', null);
const alerts = (H.match(/مش محسوبة في المتاح/g) || []).length;
ok(alerts === 1, 'والتنبيه ظاهر مرة واحدة بس', alerts);
ok(/<details class="rdr-old"><summary>عربيتين موقعهم قديم — مش محسوبة في المتاح/.test(H), 'سطر القديمة: «عربيتين موقعهم قديم» — من غير رقم و«موقعهم»', (H.match(/<summary>[^<]*/) || [])[0]);
ok(RC.countText(1) === 'عربية واحدة' && RC.countText(2) === 'عربيتين' && RC.countText(3) === '3 عربيات' && RC.countText(11) === '11 عربية', 'الجمع في أربع حالات: ١ · ٢ · ٣ · ١١', [RC.countText(1), RC.countText(2), RC.countText(3), RC.countText(11)]);
ok(RC.oldText(1) === 'عربية واحدة موقعها قديم' && RC.oldText(2) === 'عربيتين موقعهم قديم', 'والمثنى «موقعهم» مش «موقعها»', [RC.oldText(1), RC.oldText(2)]);
ok(/ط ج 4444/.test(H) && /ط ج 5555/.test(H), 'والقديمة لسه موجودة جوه السطر المتلموم', null);

// ---------- العدّاد: من غير القديمة، وبالجمع الصح ----------
ok(/<div class="rdr-found"[^>]*hidden/.test(H), 'العدّاد المتحرك مخفي في الحالة النهائية — العدد مايتكتبش مرتين', (H.match(/rdr-found[^>]*>/) || [])[0]);
ok(/<b>3<\/b> متاحة الآن/.test(H), 'و«متاحة الآن» ٣', null);
ok(RC.foundHtml(1) === 'لقينا عربية واحدة' && RC.foundHtml(2) === 'لقينا عربيتين' && RC.foundHtml(7) === 'لقينا <b data-found>7</b> عربيات' && RC.foundHtml(12) === 'لقينا <b data-found>12</b> عربية', 'العدّاد بالجمع الصح: ١ · ٢ · ٧ · ١٢', [RC.foundHtml(1), RC.foundHtml(2), RC.foundHtml(7), RC.foundHtml(12)]);

// ---------- أسامي النقط مابتركبش على بعض (من إحداثيات النص المرسوم) ----------
const labels = (H.match(/<text x="([\d.-]+)" y="([\d.-]+)"[^>]*data-label="([^"]*)"[^>]*>([^<]*)<\/text>/g) || []).map((s) => ({
  x: +(s.match(/x="([\d.-]+)"/) || [])[1], y: +(s.match(/y="([\d.-]+)"/) || [])[1],
  truck: (s.match(/data-label="([^"]*)"/) || [])[1], txt: (s.match(/>([^<]*)<\/text>/) || [])[1],
  inside: /data-inside="1"/.test(s) }));
ok(labels.length === 5, '٥ وسوم مرسومة (ظاهرة أو رقم جوه النقطة)', labels.length);
const boxOf = (l) => { const w = Math.max(18, 5.2 * l.txt.length); return { x1: l.x - w / 2, x2: l.x + w / 2, y1: l.y - 9, y2: l.y + 2 }; };
const vis = labels.filter((l) => !l.inside);
const overlaps = [];
for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
  const a = boxOf(vis[i]), b = boxOf(vis[j]);
  if (!(a.x2 <= b.x1 || b.x2 <= a.x1 || a.y2 <= b.y1 || b.y2 <= a.y1)) overlaps.push([vis[i].txt, vis[j].txt]);
}
ok(overlaps.length === 0, 'مفيش مستطيلَي وسم بيتقاطعوا (فحص كل الأزواج)', overlaps);
const CENTRE = { x1: 110, x2: 190, y1: 164, y2: 182 };
const nearCentre = vis.filter((l) => { const a = boxOf(l); return !(a.x2 + 4 <= CENTRE.x1 || CENTRE.x2 + 4 <= a.x1 || a.y2 + 4 <= CENTRE.y1 || CENTRE.y2 + 4 <= a.y1); });
ok(nearCentre.length === 0, 'وكل وسم بعيد ٤ بكسل على الأقل عن مستطيل «موقعك»', nearCentre.map((l) => l.txt));
const dotsOverlap = [];
for (const l of vis) { const a = boxOf(l); for (const c of dotCircles) { const bx = { x1: c.cx - 5, x2: c.cx + 5, y1: c.cy - 5, y2: c.cy + 5 }; if (!(a.x2 <= bx.x1 || bx.x2 <= a.x1 || a.y2 <= bx.y1 || bx.y2 <= a.y1)) dotsOverlap.push([l.txt, c.truck]); } }
ok(dotsOverlap.length === 0, 'ولا وسم راكب على نقطة', dotsOverlap);
ok(labels.length === dotCircles.length && labels.every((l) => l.txt && l.txt.length > 0), 'وكل نقطة ليها تعريف (وسم ظاهر أو رقم جوه النقطة)', labels.map((l) => [l.truck, l.txt, l.inside]));
const ownBad = [];
for (const l of vis) {
  const ownDot = dotCircles.find((c) => c.truck === l.truck);
  if (!ownDot) { ownBad.push([l.txt, 'مفيش نقطة']); continue; }
  const dOwn = Math.hypot(l.x - ownDot.cx, l.y - ownDot.cy);
  let dOther = 1e9;
  dotCircles.forEach((c) => { if (c !== ownDot) dOther = Math.min(dOther, Math.hypot(l.x - c.cx, l.y - c.cy)); });
  if (!(dOwn < dOther)) ownBad.push([l.txt, Math.round(dOwn), Math.round(dOther)]);
}
ok(ownBad.length === 0, 'وكل وسم ظاهر أقرب لنقطته من أي نقطة تانية', ownBad);
const farBad = [], margBad = [], circBad = [];
const distToRect = (px, py, b) => { const dx = Math.max(b.x1 - px, 0, px - b.x2), dy = Math.max(b.y1 - py, 0, py - b.y2); return Math.hypot(dx, dy); };
for (const l of vis) {
  const ownDot = dotCircles.find((c) => c.truck === l.truck);
  if (!ownDot) continue;
  const dOwn = Math.hypot(l.x - ownDot.cx, l.y - ownDot.cy);
  let dOther = 1e9;
  dotCircles.forEach((c) => { if (c !== ownDot) dOther = Math.min(dOther, Math.hypot(l.x - c.cx, l.y - c.cy)); });
  if (dOwn > 28) farBad.push([l.txt, Math.round(dOwn)]);
  if (dOther - dOwn < 20) margBad.push([l.txt, Math.round(dOwn), Math.round(dOther)]);
  if (distToRect(150, 150, boxOf(l)) < 33.5 + 4) circBad.push([l.txt, Math.round(distToRect(150, 150, boxOf(l)))]);
}
ok(farBad.length === 0, 'كل وسم على ٢٨ بكسل أو أقل من نقطته', farBad);
ok(margBad.length === 0, 'وكل وسم أقرب لنقطته بـ٢٠ بكسل على الأقل من أي نقطة تانية', margBad);
ok(circBad.length === 0, 'ومفيش وسم جوه دايره «موقعك» (+٤ بكسل)', circBad);
ok(labels.filter((l) => l.inside).length + vis.length === 5, 'واللي ملقاش مكان: رقمه جوه النقطة (خطة ب)', labels.map((l) => [l.txt, l.inside]));

// ---------- (هـ) من غير نوع: اختيار النوع الأول، ومفيش رادار ----------
const NEED = RC.render({ need_type: true, types: ['جامبو', 'تريلا', 'قلاب'], radii: [25, 50, 100, 250], trucks: [] });
ok(!/<svg/.test(NEED), 'من غير نوع مفيش رادار خالص (ولا خريطة)', null);
ok(/اختار نوع العربية الأول/.test(NEED), 'وبتطلب اختيار النوع', null);
const typeBtns = NEED.match(/class="rdr-typebtn" data-type="([^"]+)"/g) || [];
ok(typeBtns.length === 3 && /data-type="جامبو"/.test(typeBtns.join(' ')), 'وزرار لكل نوع متاح', typeBtns);
ok(!/class="rdr-found"|class="rdr-tbl"/.test(NEED), 'ومفيش عدّاد ولا جدول قبل اختيار النوع', null);

// ---------- (و) «احجز العربية دي» بيكمّل بنفس النوع ----------
ok(!/اطلب عربية زي دي/.test(H), 'النص القديم «اطلب عربية زي دي» اتشال', null);
const book = H.match(/<a class="rdr-order" href="[^"]*" data-type="([^"]*)">احجز العربية دي<\/a>/g) || [];
ok(book.length === 5, 'زرار «احجز العربية دي» على كل نقطة', book.length);
ok(book.every((b) => /data-type="جامبو"/.test(b) && /truck_type=%D8%AC%D8%A7%D9%85%D8%A8%D9%88/.test(b)), 'وكلهم بيكمّلوا بنفس نوع العربية', book[0]);
ok(!/توصلك خلال/.test(H), 'من غير مسافة طريق: «توصلك خلال» مش موجودة خالص', null);
ok(/آخر تحديث/.test(H) && /8.2 كم/.test(H), 'والكارت فيه المسافة وآخر تحديث', null);
const HR = RC.render(Object.assign({}, DATA, { trucks: [truck({ truck: 'R1', plate: 'ط ج 9', distance_km: 41.7, distance_kind: 'road', road_minutes: 38 })] }));
ok(/توصلك خلال 38 دقيقة/.test(HR), 'ولما المحرك يرجّع وقت طريق: «توصلك خلال» بترجع لوحدها', (HR.match(/rdr-card-reach">[^<]*/) || [])[0]);

// ---------- حالة «مفيش عربيات» ----------
const EMPTY = RC.render({ type: 'جامبو', radius_km: 25, radii: [25, 50, 100, 250], trucks: [] });
ok(/مفيش عربيات في 25 كم/.test(EMPTY), 'حالة فاضية: «مفيش عربيات في ٢٥ كم»', (EMPTY.match(/rdr-empty-t">[^<]*/) || [])[0]);
ok(/<button[^>]*class="rdr-try"[^>]*data-km="50"[^>]*>جرّب 50 كم<\/button>/.test(EMPTY), 'ومعاها زرار «جرّب ٥٠ كم»', null);
ok(RC.nextRadius({ radius_km: 25, radii: [25, 50, 100, 250] }) === 50, 'والزرار بيودّي على النطاق اللي بعده', RC.nextRadius({ radius_km: 25, radii: [25, 50, 100, 250] }));

// ---------- النطاق من الإعدادات ----------
const btns = H.match(/<button[^>]*class="rdr-range[^"]*"[^>]*>/g) || [];
ok(btns.length === 4 && btns.some((b) => /data-km="50"/.test(b) && /aria-pressed="true"/.test(b)), 'أزرار النطاق ٤ والمختار ٥٠', btns.length);
ok(btns.filter((b) => /aria-pressed="true"/.test(b)).length === 1, 'ومختار واحد بس', null);
const src = fs.readFileSync(path.join(ROOT, 'public', 'radar-client.js'), 'utf8');
ok(!/\b25,\s*50,\s*100,\s*250\b/.test(src), 'مفيش قايمة نطاقات مكتوبة في كود الشاشة', null);

// ---------- قارئ الشاشة + الكيبورد ----------
const dotTags = H.match(/<g class="rdr-dot"[^>]*>/g) || [];
ok(dotTags.length === 5 && dotTags.every((g) => /role="button"/.test(g) && /tabindex="0"/.test(g) && /aria-label="[^"]+"/.test(g)), 'كل نقطة role=button وtabindex=0 ووصف', dotTags[0]);
const HID = RC.render(Object.assign({}, DATA, { hideIdentity: true }));
ok(!/ط ج 1111|ط ج 4444/.test(HID), 'وضع العميل: مفيش لوحات في الرسم ولا الوسوم ولا الكروت', null);
ok(/عربية 1/.test(HID) && /عربية 5/.test(HID), 'وبدالها «عربية N» بنفس ترتيب الجدول', null);

// ---------- الحركة + تقليل الحركة (مقيس) ----------
const plan = RC.appearPlan(3, false);
ok(plan.length === 3 && plan[0].delay < plan[1].delay && plan[1].delay < plan[2].delay && plan.map((p) => p.count).join(',') === '1,2,3', 'النقط بتظهر واحدة ورا التانية والعدّاد ١→٢→٣', plan);
ok(RC.appearPlan(3, true).every((p) => p.delay === 0), 'وتقليل الحركة: كله فورًا', null);
const cssTxt = (RC.css() || '').replace(/\/\*[\s\S]*?\*\//g, '');
function cutBlock(txt, head) {
  const i = txt.indexOf(head); if (i < 0) return null;
  let depth = 0, start = -1;
  for (let k = i; k < txt.length; k++) {
    if (txt[k] === '{') { if (depth === 0) start = k; depth++; }
    else if (txt[k] === '}') { depth--; if (depth === 0) return [txt.slice(0, i), txt.slice(start + 1, k), txt.slice(k + 1)]; }
  }
  return null;
}
function parseRules(txt) { const out = []; const re = /([^{}]+)\{([^{}]*)\}/g; let m; while ((m = re.exec(txt))) out.push({ sel: m[1].trim(), decls: m[2] }); return out; }
let baseCss = cssTxt;
const rm = cutBlock(baseCss, '@media (prefers-reduced-motion: reduce)');
ok(!!rm, 'في الشاشة قاعدة prefers-reduced-motion', null);
const reduceRules = rm ? parseRules(rm[1]) : [];
if (rm) baseCss = rm[0] + rm[2];
let guard = 0; while (/@keyframes/.test(baseCss) && guard++ < 20) { const kf = cutBlock(baseCss, '@keyframes'); if (!kf) break; baseCss = kf[0] + kf[2]; }
const animated = parseRules(baseCss).filter((r) => /(^|;)\s*animation\s*:\s*(?!none)/.test(r.decls));
const sels = animated.reduce((a, r) => a.concat(r.sel.split(',').map((s) => s.trim())), []);
ok(sels.indexOf('.rdr-beam') > -1 && sels.indexOf('.rdr-pulse') > -1 && sels.indexOf('.rdr-dot') > -1, 'الشعاع والنبض وظهور النقط متحركين', sels);
const off = (s) => reduceRules.some((r) => r.sel.split(',').map((x) => x.trim()).indexOf(s) > -1 && /animation\s*:\s*none/.test(r.decls));
ok(sels.every(off), 'وكل عنصر متحرك بيتقفل تحت «تقليل الحركة»', sels.filter((s) => !off(s)));
ok(!/stroke-dasharray/.test(cssTxt), 'والـCSS مابيلخبطش دواير المسافة', null);

function el() { const h = {}, attrs = {}; return { hidden: true, textContent: '', attrs: attrs, addEventListener: function (t, f) { h[t] = f; }, fire: function (t, ev) { return h[t] ? h[t](ev || {}) : undefined; }, setAttribute: function (k, v) { attrs[k] = v; } }; }
const dotEls = [el(), el(), el()];
const cardEls = { '#rdr-c-0': el(), '#rdr-c-1': el(), '#rdr-c-2': el() };
const counterEl = el();
const counterBox = el(); counterBox.hidden = true;
const host = { querySelectorAll: () => dotEls, querySelector: (s) => (s === '[data-found]' ? counterEl : (s === '.rdr-found' ? counterBox : (cardEls[s] || null))) };
const calls = [];
const m1 = RC.mount(host, DATA, { schedule: (fn, ms) => { calls.push({ fn, ms }); return calls.length; }, reduced: false });
ok(calls.length === 3 && calls[0].ms < calls[1].ms && calls[1].ms < calls[2].ms, 'الحركة جدولت ظهور ٣ بفواصل متزايدة', calls.map((c) => c.ms));
calls.slice().sort((a, b) => a.ms - b.ms).forEach((c) => c.fn());
ok(counterEl.textContent === '3' && counterBox.hidden === true, 'وفي النهاية: العدّاد وصل ٣ واتخفى (العدد مرة واحدة)', [counterEl.textContent, counterBox.hidden]);
dotEls[1].fire('click');
ok(cardEls['#rdr-c-1'].hidden === false && dotEls[1].attrs['aria-expanded'] === 'true', 'الضغط على النقطة بيفتح كارتها', null);
dotEls[0].fire('keydown', { key: 'Enter', preventDefault: () => { } });
ok(cardEls['#rdr-c-0'].hidden === false, 'وEnter بيفتحها', null);
dotEls[2].fire('keydown', { key: 'Escape' });
ok(cardEls['#rdr-c-2'].hidden === true, 'وEscape بيقفلها', null);
const calls2 = []; const counter2 = el();
RC.mount({ querySelectorAll: () => [el(), el(), el()], querySelector: (s) => (s === '[data-found]' ? counter2 : null) }, DATA, { schedule: (fn, ms) => { calls2.push(ms); return calls2.length; }, reduced: true });
ok(calls2.length === 0 && counter2.textContent === '3', 'وتقليل الحركة: صفر مؤقتات والعدّاد ٣ على طول', [calls2.length, counter2.textContent]);
ok(RC.prefersReduced({ matchMedia: () => ({ matches: true }) }) === true, 'وقراية إعداد الجهاز بتشتغل', null);

// ---------- (ب) السيرفر: نوع واحد في الرد نفسه + مفيش لوحة ----------
const DIR = path.join(os.homedir(), '.dz-test-radaranim-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const R = require(path.join(ROOT, 'radar'));
R.ensure();
const cols = (t) => new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])); };
ins('trucks', { code: 'TR-J', head_plate: 'ط ح 777', type: 'جامبو', tons: 30, status: 'متاحة', approval: 'معتمد', owner1: 'مالك سر', agent: 'AG-1' });
ins('truck_positions', { truck: 'TR-J', lat: 30.05, lng: 31.25, acc: 20, speed: 0, ts: Date.now(), source: 'app', driver: 'DRV-9' });
ins('trucks', { code: 'TR-T', head_plate: 'ط ت 888', type: 'تريلا', tons: 30, status: 'متاحة', approval: 'معتمد' });
ins('truck_positions', { truck: 'TR-T', lat: 30.06, lng: 31.26, acc: 20, speed: 0, ts: Date.now(), source: 'app' });
ins('trucks', { code: 'TR-Q', head_plate: 'ط ق 999', type: 'قلاب', tons: 30, status: 'متاحة', approval: 'معتمد' });
ins('truck_positions', { truck: 'TR-Q', lat: 30.07, lng: 31.27, acc: 20, speed: 0, ts: Date.now(), source: 'app' });
async function callRoute(url, seg, role, party) {
  let body = null;
  const ctx = { req: { url }, res: {}, p: ['radar', seg], method: 'GET', u: { role, party },
    send: (res, code, b) => { body = b; return true; }, readBody: async () => null, bad: (m) => { throw new Error(m); }, forbid: (m) => { throw new Error(m); } };
  const handled = await R.route(ctx);
  return { handled, body };
}
(async () => {
  const jam = await callRoute('/api/radar/client?lat=30.04&lng=31.23&radius_km=50&type=' + encodeURIComponent('جامبو'), 'client', 'portal', 'C-1');
  ok(jam.handled === true && jam.body && jam.body.type === 'جامبو', 'الرد بيقول النوع المطلوب', jam.body && jam.body.type);
  ok(jam.body.trucks.length === 1 && jam.body.trucks.every((t) => t.type === 'جامبو'), 'والرد فيه عربيات النوع ده بس', jam.body.trucks.map((t) => [t.truck, t.type]));
  const raw = JSON.stringify(jam.body);
  ok(!/TR-T|TR-Q|تريلا|قلاب/.test(JSON.stringify(jam.body.trucks)), 'مفيش عربية من نوع تاني في الرد (مش مستخبية في الشاشة)', null);
  ok(!/ط ح 777/.test(raw) && !/"plate"/.test(raw) && !/"owner"/.test(raw) && !/"driver"/.test(raw), 'ولا لوحة ولا مالك ولا سواق للعميل', null);
  const noType = await callRoute('/api/radar/client?lat=30.04&lng=31.23&radius_km=50', 'client', 'portal', 'C-1');
  ok(noType.body && noType.body.need_type === true && noType.body.type === null, 'من غير نوع: السيرفر بيقول need_type', noType.body && noType.body.need_type);
  ok(Array.isArray(noType.body.types) && noType.body.types.indexOf('جامبو') > -1 && noType.body.types.indexOf('قلاب') > -1, 'وبيرجّع الأنواع المتاحة للاختيار', noType.body.types);
  const ops = await callRoute('/api/radar/empty-trucks?lat=30.04&lng=31.23&radius_km=50', 'empty-trucks', 'operations', '');
  ok(/"plate":"ط ح 777"/.test(JSON.stringify(ops.body)), 'وللعمليات اللوحة موجودة (فحص تحكّم — التيست مش فاضي)', null);
  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('FAIL crash :: ' + (e && e.message)); console.log('\n' + pass + ' ✓ / ' + (fail + 1) + ' ✗'); process.exit(1); });
