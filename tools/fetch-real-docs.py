#!/usr/bin/env python3
"""
Fetch and render the real-world corpus.

Reads fixtures/real/sources.json, downloads each public PDF once into
fixtures/real/src/ (git-ignored), renders the recorded page to a PNG in
fixtures/real/, and stamps the SHA-256 of the source PDF into
fixtures/real/sources.lock.json so a re-fetch can be compared.

    python3 -m venv .venv && .venv/bin/pip install pymupdf pillow
    .venv/bin/python tools/fetch-real-docs.py
    .venv/bin/python tools/fetch-real-docs.py --check     # verify, do not download
    .venv/bin/python tools/fetch-real-docs.py --only 05-dd214

The rendered PNGs are committed, so `npm run corpus:replay -- --corpus real`
works without network access or a PDF toolchain.
"""
import argparse
import hashlib
import json
import os
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CORPUS = os.path.join(ROOT, 'fixtures', 'real')
SOURCES = os.path.join(CORPUS, 'sources.json')
LOCK = os.path.join(CORPUS, 'sources.lock.json')
SRC = os.path.join(CORPUS, 'src')
UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/120 Safari/537.36')


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def download(url, dest):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    if os.path.exists(dest) and os.path.getsize(dest) > 1024:
        return dest
    req = urllib.request.Request(url, headers={
        'User-Agent': UA,
        'Accept': 'application/pdf,image/*;q=0.9,*/*;q=0.8',
    })
    last = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=90) as res:
                data = res.read()
            with open(dest, 'wb') as fh:
                fh.write(data)
            return dest
        except Exception as exc:  # network flake or an agency blocking the request
            last = exc
            time.sleep(2 * (attempt + 1))
    raise RuntimeError(f'{url}: {last}')


def render(doc):
    import pymupdf
    from PIL import Image

    src = os.path.join(SRC, doc['id'] + os.path.splitext(doc['url'].split('?')[0])[1])
    download(doc['url'], src)
    pdf = pymupdf.open(src)
    page = int(doc.get('page', 1)) - 1
    if page < 0 or page >= len(pdf):
        raise RuntimeError(f"{doc['id']}: page {page + 1} outside {len(pdf)}-page PDF")
    pix = pdf[page].get_pixmap(dpi=int(doc.get('dpi', 200)))
    tmp = os.path.join(SRC, doc['id'] + '.render.png')
    pix.save(tmp)
    image = Image.open(tmp)
    crop = doc.get('crop')
    if crop:
        w, h = image.size
        image = image.crop((int(w * crop[0]), int(h * crop[1]), int(w * crop[2]), int(h * crop[3])))
    out = os.path.join(CORPUS, doc['id'] + '.png')
    image.save(out, optimize=True)
    return src, out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true', help='verify committed renders and hashes only')
    ap.add_argument('--only', help='comma-separated document ids')
    ap.add_argument('--force', action='store_true', help='re-download even when src/ is populated')
    args = ap.parse_args()

    sources = json.load(open(SOURCES))
    docs = sources['documents']
    if args.only:
        wanted = {s.strip() for s in args.only.split(',') if s.strip()}
        docs = [d for d in docs if d['id'] in wanted]
    lock = json.load(open(LOCK)) if os.path.exists(LOCK) else {'documents': {}}
    os.makedirs(SRC, exist_ok=True)
    failures = []
    for doc in docs:
        out = os.path.join(CORPUS, doc['id'] + '.png')
        if args.check:
            if not os.path.exists(out):
                failures.append(f"{doc['id']}: missing {doc['id']}.png")
                print(f"✖ {doc['id']}: missing render")
                continue
            print(f"✔ {doc['id']}: {os.path.getsize(out) // 1024} KB")
            continue
        try:
            if args.force:
                src = os.path.join(SRC, doc['id'] + os.path.splitext(doc['url'].split('?')[0])[1])
                if os.path.exists(src):
                    os.remove(src)
            src, out = render(doc)
            lock['documents'][doc['id']] = {
                'sha256': sha256(src),
                'url': doc['url'],
                'page': doc.get('page', 1),
                'renderedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()),
            }
            print(f"✔ {doc['id']}: {os.path.getsize(out) // 1024} KB")
        except Exception as exc:
            failures.append(f"{doc['id']}: {exc}")
            print(f"✖ {doc['id']}: {exc}")
    if not args.check:
        os.makedirs(os.path.dirname(LOCK), exist_ok=True)
        with open(LOCK, 'w') as fh:
            json.dump(lock, fh, indent=2, sort_keys=True)
            fh.write('\n')
    if failures:
        print('\n' + '\n'.join(failures), file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
