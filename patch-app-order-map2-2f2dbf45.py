#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""patch-app-order-map2.py — تصحيح لافتات خريطة الطلب (بيتطبق بعد patch-app-order-map.py).

الاستخدام (من مجلد السيرفر):
    python3 patch-app-order-map2.py app.js

اللي بيتغير — دالة orderMapDraw كلها بتتبدل بنسخة مصحّحة:
  1. مساحة فوق وشمال أكبر (paddingTopLeft) فالخريطة مش بتلزق الماركرات في الحد ولا تحت مربع الزوم.
  2. اللافتة اللي ماركرها قريب من الحد من فوق بتترسم تحت النقطة (class dn) بدل ما تتقصّ.
  3. ترتيب اللافتات بيتحسب بعد ما الخريطة تخلص حركة الزوم (٢٢٠ مللي) وبيتعاد كل مرة الخريطة تتحرك،
     فمفيش حساب على إحداثيات قديمة أثناء الأنيميشن.
  4. اللافتات المتزاحمة بتطلع مستويات فوق بعض (lv0..lv4، كل مستوى ٢٠ بكسل).
"""
import io, os, sys, time, shutil, subprocess

DEFAULT = "app.js"

START = "async function orderMapDraw(mapBox, mapEl, mapInfo, od) {"
END = "  PORTAL.timer = setInterval(async () => { if (!document.body.contains(mapEl)) { clearInterval(PORTAL.timer); return; } try { paint(await api('portal/order/' + encodeURIComponent(oc))); } catch (e) {} }, 30000);\n}"

NEW_FN = r"""async function orderMapDraw(mapBox, mapEl, mapInfo, od) {
  if (!((od && od.trucks) || []).some(t => t.live)) { mapBox.hidden = true; return; }
  let map; try { await loadLeaflet(); pinLevelCss(); map = makeMap(mapEl); } catch (e) { mapBox.hidden = true; mapInfo.replaceChildren(h('span', { class: 'muted' }, 'تعذر تحميل الخريطة — المواقع ظاهرة تحت في كروت العربيات.')); return; }
  let layer = null, tok = 0, mks = [];
  const reflow = () => {
    if (!map) return;
    const placed = [];
    const fits = (r) => !placed.some(q => r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top);
    for (const it of mks) {
      const pt = map.latLngToContainerPoint(it.ll);
      const label = it.t.plate || it.t.code;
      const w = Math.max(62, String(label).length * 8 + 20);
      const dn = pt.y < 104;                       // ماركر قريب من الحد من فوق: اللافتة تحته عشان متتقصّش
      let lv = 0, ok = false;
      for (; lv < 5; lv++) {
        const r = dn ? { left: pt.x - w / 2, right: pt.x + w / 2, top: pt.y + 26, bottom: pt.y + 44 }
          : { left: pt.x - w / 2, right: pt.x + w / 2, top: pt.y - 16 - lv * 20 - 18, bottom: pt.y - 16 - lv * 20 };
        if (fits(r)) { placed.push(r); ok = true; break; }
      }
      if (!ok) lv = 4;
      it.mk.setIcon(pinLv(it.t.live.state, label, lv, dn));
    }
  };
  const paint = (d) => {
    if (!map) return;
    if (layer) layer.remove(); layer = L.layerGroup().addTo(map); mks = [];
    const b = [];
    if (d.from_ll && d.to_ll) L.polyline([d.from_ll, d.to_ll], { color: '#8fa2c4', weight: 2, dashArray: '6 8', opacity: .9 }).addTo(layer);
    if (d.from_ll) L.circleMarker(d.from_ll, { radius: 7, color: '#fff', weight: 2, fillColor: '#2f6f4f', fillOpacity: 1 }).addTo(layer).bindTooltip('من: ' + (d.from_place || ''));
    if (d.to_ll) { L.circleMarker(d.to_ll, { radius: 7, color: '#fff', weight: 2, fillColor: '#a33', fillOpacity: 1 }).addTo(layer).bindTooltip('إلى: ' + (d.to_place || '')); b.push(d.to_ll); }
    const movers = (d.trucks || []).filter(t => t.live);
    for (const t of movers) {
      const ll = [t.live.lat, t.live.lng]; b.push(ll);
      if (t.trail && t.trail.length > 1) L.polyline(t.trail, { color: '#B8892B', weight: 3, opacity: .5 }).addTo(layer);
      if (t.bearing != null) L.polyline([ll, noseLL(ll, t.bearing, .4)], { color: '#B8892B', weight: 4, opacity: .95 }).addTo(layer);
    }
    if (b.length > 1) map.fitBounds(b, { paddingTopLeft: [58, 64], paddingBottomRight: [36, 36] }); else if (b.length) map.setView(b[0], 11);
    const my = ++tok;
    for (const t of movers) {
      const ll = [t.live.lat, t.live.lng];
      const mk = L.marker(ll, { icon: pinLv(t.live.state, t.plate || t.code, 0, false) }).addTo(layer);
      mk.bindTooltip(`${t.plate || t.code}${t.driver_name ? ' • ' + t.driver_name : ''}${t.km_left != null ? ' • باقي ' + fmtNum(t.km_left) + ' كم' : ''}`);
      mk.on('click', () => { const el = document.getElementById('tcard-' + t.code); if (!el) return; el.scrollIntoView({ behavior: 'smooth', block: 'center' }); const old = el.style.boxShadow; el.style.boxShadow = '0 0 0 2px #B8892B'; setTimeout(() => { el.style.boxShadow = old; }, 1800); });
      mks.push({ t, ll, mk });
    }
    const schedule = () => { let n = 0; const tick = () => { if (my !== tok || !map) return; const sz = map.getSize(); if (!sz.x || !sz.y) map.invalidateSize(); if (sz.x && sz.y) return reflow(); if (++n > 15) return; setTimeout(tick, 120); }; tick(); };   // الخريطة ممكن تكون لسه من غير مقاس لحظة الرسم — ساعتها منعدّلش حاجة
    schedule();
    const n = movers.length;
    mapInfo.replaceChildren(h('span', { class: 'badge live' }, `${n} عربية على الخريطة`), h('span', { class: 'muted' }, ' • بيتحدّث كل ٣٠ ثانية'));
  };
  paint(od);
  map.on('moveend resize', () => reflow());
  const oc = od.code;
  PORTAL.timer = setInterval(async () => { if (!document.body.contains(mapEl)) { clearInterval(PORTAL.timer); return; } try { paint(await api('portal/order/' + encodeURIComponent(oc))); } catch (e) {} }, 30000);
}"""


def main():
    path = sys.argv[1] if len(sys.argv) > 1 else DEFAULT
    if not os.path.isfile(path):
        sys.exit("مفيش ملف بالمسار ده: " + path)
    src = io.open(path, encoding="utf-8").read()
    if src.count(START) != 1:
        sys.exit("وقف: دالة orderMapDraw مش موجودة مرة واحدة (%d). الملف مش فيه خريطة الطلب أو مختلف — مفيش أي كتابة." % src.count(START))
    i = src.index(START)
    j = src.find(END, i)
    if j < 0:
        sys.exit("وقف: آخر دالة orderMapDraw مش مطابق للنص المتوقع — مفيش أي كتابة.")
    out = src[:i] + NEW_FN + src[j + len(END):]
    bak = path + ".bak-" + time.strftime("%Y%m%d-%H%M")
    shutil.copy2(path, bak)
    io.open(path, "w", encoding="utf-8").write(out)
    print("backup: " + bak)
    print("patched: %s (دالة orderMapDraw اتبدلت)" % path)
    try:
        r = subprocess.run(["node", "--check", path], capture_output=True, text=True)
        print("node --check: " + ("OK" if r.returncode == 0 else "FAILED\n" + r.stderr))
        if r.returncode != 0:
            shutil.copy2(bak, path)
            sys.exit("رجّعت النسخة القديمة لأن الفحص فشل.")
    except FileNotFoundError:
        print("node مش موجود هنا — اعمل node --check يدوي قبل الريستارت.")
    print("changelog: %s | app.js | تصحيح لافتات خريطة الطلب: مساحة فوق وشمال + اللافتة اللي عند الحد بترسم تحت النقطة + ترتيب بعد الزوم وكل تحريك | تنفيذ آلي" % time.strftime("%Y-%m-%d %H:%M", time.localtime()))


if __name__ == "__main__":
    main()
