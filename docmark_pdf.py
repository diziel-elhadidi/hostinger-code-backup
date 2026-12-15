#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# docmark_pdf.py — ختم كل صفحة في PDF (2026-12-15): كل صفحة تتحول صورة → تتختم بنفس docmark.py → تتركب PDF تاني.
# الاستخدام: python3 docmark_pdf.py <in.pdf> <out.pdf> "<text>" [opacity] [mask] [max_pages]
import os
import subprocess
import sys
import tempfile

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
DOCMARK = os.path.join(HERE, 'docmark.py')
GS = '/usr/bin/gs'


def page_count(path):
    try:
        out = subprocess.run([GS, '-q', '-dNODISPLAY', '-dNOSAFER', '-c',
                              '(%s) (r) file runpdfbegin pdfpagecount = quit' % path],
                             capture_output=True, timeout=30)
        txt = (out.stdout or b'').decode('utf-8', 'replace').strip().splitlines()
        for line in reversed(txt):
            line = line.strip()
            if line.isdigit():
                return int(line)
        return 0
    except Exception:
        return 0


def render_pages(src, outdir, dpi):
    pattern = os.path.join(outdir, 'p-%03d.png')
    subprocess.run([GS, '-q', '-dNOPAUSE', '-dBATCH', '-dSAFER', '-sDEVICE=png16m',
                    '-r%d' % dpi, '-dTextAlphaBits=4', '-dGraphicsAlphaBits=4',
                    '-sOutputFile=' + pattern, src],
                   capture_output=True, timeout=180, check=True)
    return sorted(f for f in os.listdir(outdir) if f.endswith('.png'))


def main():
    if len(sys.argv) < 4:
        print('usage: docmark_pdf.py in out text [opacity] [mask] [max_pages]', file=sys.stderr)
        return 2
    src, out, text = sys.argv[1], sys.argv[2], sys.argv[3]
    op = sys.argv[4] if len(sys.argv) > 4 else '0.35'
    mask = sys.argv[5] if len(sys.argv) > 5 else ''
    max_pages = int(sys.argv[6]) if len(sys.argv) > 6 and sys.argv[6].isdigit() else 15

    n = page_count(src)
    if not n:
        print('ERR pagecount', file=sys.stderr)
        return 3
    if n > max_pages:
        print('TOO_MANY %d %d' % (n, max_pages))
        return 4

    work = tempfile.mkdtemp(prefix='dzpdf-', dir=os.environ.get('HOME', '/tmp'))
    try:
        pages = render_pages(src, work, 120)
        if not pages:
            print('ERR render', file=sys.stderr)
            return 5
        stamped = []
        for name in pages:
            p_in = os.path.join(work, name)
            p_out = os.path.join(work, 'm-' + name)
            args = [sys.executable, DOCMARK, p_in, p_out, text, op]
            if mask:
                args.append(mask)
            r = subprocess.run(args, capture_output=True, timeout=60)
            if r.returncode != 0 or not os.path.exists(p_out):
                print('ERR stamp %s' % name, file=sys.stderr)
                return 6
            stamped.append(p_out)
        imgs = [Image.open(p).convert('RGB') for p in stamped]
        first, rest = imgs[0], imgs[1:]
        first.save(out, 'PDF', resolution=120.0, save_all=True, append_images=rest)
        print('OK %d' % len(imgs))
        return 0
    finally:
        try:
            for f in os.listdir(work):
                os.unlink(os.path.join(work, f))
            os.rmdir(work)
        except Exception:
            pass


if __name__ == '__main__':
    sys.exit(main())
