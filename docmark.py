#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# docmark.py — ختم صورة الرخصة بالعلامة المائية (Pillow + Raqm لتشكيل العربي)
# الاستخدام: python3 docmark.py <input> <output> "<text>" [opacity]
import sys
from PIL import Image, ImageDraw, ImageFont

import os as _os
_CANDS = [_os.environ.get('DIZIEL_WM_FONT'),
          _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), 'fonts', 'NotoNaskhArabic-Regular.ttf'),   # 2026-12-25 (DOCMARK-WATERMARK-BROKEN-PROD): الفونت اللي في الشجرة — كان مش في القايمة فبرود كان بيقع على load_default
          '/home/u203575446/diziel-assets/fonts/NotoNaskhArabic-Regular.ttf',
          _os.path.expanduser('~/diziel-assets/fonts/NotoNaskhArabic-Regular.ttf'),
          '/home/u203575446/domains/test.diziel.app/nodejs/fonts/NotoNaskhArabic-Regular.ttf']
FONT = next((x for x in _CANDS if x and _os.path.exists(x)), None)   # 2026-12-15: الفونت كان مسار تيست غير موجود — يبحث في مكان ثابت خارج مجلد النشر
try:
    from PIL import features as _feat
    _RTL = bool(_feat.check('raqm'))
except Exception:
    _RTL = False
# 2026-12-22: النص المختوم فيه عربي — من غير direction='rtl' الكلمات بتطلع بترتيب مقلوب وحروفها مفصولة.
#   libraqm موجود في Pillow، فبنستخدمه للشكل والترتيب الصح، وبنرجع للسلوك القديم لو مش موجود.
_KT = {'direction': 'rtl', 'language': 'ar'} if _RTL else {}
STEP_Y = 160          # تباعد ثابت (المواصفة: حوالي ١٦٠ بكسل)
ANGLE = -30


def _sig(font, ch):
    im = Image.new("L", (40, 40), 0)
    ImageDraw.Draw(im).text((4, 4), ch, font=font, fill=255)
    return im.tobytes()


def sanitize(text, font):
    # أي حرف غير موجود في الخط يتحول إلى فاصلة عربية بدل المربع الفارغ
    tofu = _sig(font, chr(0xFFFF))
    out = []
    for ch in text:
        if ch.isspace():
            out.append(ch)
            continue
        if _sig(font, ch) == tofu:
            if not out or out[-1] not in (chr(0x60C), " "):
                out.append(chr(0x60C))
        else:
            out.append(ch)
    s = "".join(out)
    while (chr(0x60C) + " " + chr(0x60C)) in s or (chr(0x60C) + "  ") in s:
        s = s.replace(chr(0x60C) + " " + chr(0x60C), chr(0x60C)).replace(chr(0x60C) + "  ", chr(0x60C) + " ")
    return s.strip(" " + chr(0x60C))


def main():
    if len(sys.argv) < 4:
        print('usage: docmark.py in out text [opacity]', file=sys.stderr)
        return 2
    src, out, text = sys.argv[1], sys.argv[2], sys.argv[3]
    op = float(sys.argv[4]) if len(sys.argv) > 4 else 0.35
    mask = sys.argv[5] if len(sys.argv) > 5 else ''
    img = Image.open(src).convert('RGB')
    W, H = img.size
    # صور ضخمة: نصغّرها قبل الختم (حد ٢٤٠٠ بكسل) لتوفير الوقت والحجم
    scale = 1.0
    if max(W, H) > 2400:
        scale = 2400.0 / max(W, H)
        img = img.resize((int(W * scale), int(H * scale)), Image.LANCZOS)
        W, H = img.size

    if mask:
        try:
            _t, _h = [float(x) for x in mask.split(',')[:2]]
            _y0 = int(max(0.0, min(100.0, _t)) * H / 100.0)
            _y1 = int(min(100.0, max(0.0, _t) + max(1.0, _h)) * H / 100.0)
            ImageDraw.Draw(img).rectangle([0, _y0, W, _y1], fill=(0, 0, 0))
        except Exception:
            pass
    fs = max(20, int(min(W, H) * 0.036))
    # 2026-12-25 (DOCMARK-WATERMARK-BROKEN-PROD): كان بيرجع لـload_default لو الفونت مش موجود —
    # ده فونت لاتيني من غير أي حرف عربي، فكل حرف عربي بيتحول tofu وsanitize بيحوّله فاصلة عربية،
    # والنتيجة صورة مختومة بنقط فاضية والبرنامج بيقول ok. الفشل الصامت ده هو العيب: بقى يرمي.
    if not FONT:
        raise SystemExit('DOCMARK: مفيش فونت عربي. حط DIZIEL_WM_FONT أو الملف fonts/NotoNaskhArabic-Regular.ttf في الشجرة.')
    font = ImageFont.truetype(FONT, fs)
    text = sanitize(text, font)
    probe = ImageDraw.Draw(Image.new('RGBA', (8, 8)))
    b = probe.textbbox((0, 0), text, font=font, **_KT)
    tw, th = b[2] - b[0], b[3] - b[1]
    tile = Image.new('RGBA', (tw + 80, th + 60), (0, 0, 0, 0))
    td = ImageDraw.Draw(tile)
    ox, oy = 40 - b[0], 30 - b[1]
    td.text((ox + 2, oy + 2), text, font=font, fill=(255, 255, 255, int(255 * min(0.6, op + 0.2))), **_KT)   # ظل أبيض خفيف
    td.text((ox, oy), text, font=font, fill=(70, 70, 70, int(255 * op)), **_KT)                                # رمادي داكن شفاف

    LW, LH = W * 2, H * 2
    layer = Image.new('RGBA', (LW, LH), (0, 0, 0, 0))
    step_x = max(260, tw + 90)
    for y in range(0, LH, STEP_Y):
        for x in range(0, LW, step_x):
            layer.alpha_composite(tile, (x, y))
    layer = layer.rotate(ANGLE, resample=Image.BICUBIC, expand=False)
    left, top = (LW - W) // 2, (LH - H) // 2
    layer = layer.crop((left, top, left + W, top + H))
    stamped = Image.alpha_composite(img.convert('RGBA'), layer).convert('RGB')
    if out.lower().endswith(('.jpg', '.jpeg')):
        stamped.save(out, 'JPEG', quality=88)
    else:
        stamped.save(out, 'PNG')
    print('ok %dx%d' % (W, H))
    return 0


if __name__ == '__main__':
    sys.exit(main())
