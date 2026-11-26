#!/usr/bin/env python3
"""Generate the extraction-accuracy corpus.

Deterministic: every document is drawn from the layout table below with Pillow's
bundled scalable font, and the one degraded scan uses a fixed noise seed. The
rendered PNGs and manifest are committed, so the bench does not need Python at
runtime; this script only reproduces them.

    python3 -m pip install pillow
    python3 tools/gen-extraction-corpus.py

Outputs into fixtures/corpus/:
    <id>.png          rendered document
    manifest.json     schema, expected extraction and notes per document
"""

import json
import os
import random

from PIL import Image, ImageDraw, ImageEnhance, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "fixtures", "corpus")
W = 1240
BG = (252, 252, 250)
INK = (24, 24, 26)


def font(size, bold=False):
    # Pillow >= 10.1 ships a scalable default font. The bold face is simulated
    # with a second pass so the corpus does not depend on a system font.
    return ImageFont.load_default(size=size)


def draw_text(draw, x, y, text, size, bold=False):
    draw.text((x, y), text, font=font(size), fill=INK)
    if bold:
        draw.text((x + 2, y), text, font=font(size), fill=INK)


def render(rows, degrade=False):
    """rows: list of (gap, [(text, x_fraction, size, bold), ...])."""
    height = 180 + sum(gap for gap, _ in rows)
    img = Image.new("RGB", (W, height), BG)
    draw = ImageDraw.Draw(img)
    y = 110
    for gap, items in rows:
        for text, xf, size, bold in items:
            draw_text(draw, int(W * xf), y, text, size, bold)
        y += gap
    if degrade:
        # A phone-photo style scan: slight skew, washed-out contrast and sparse
        # speckle. Fixed seed and angle keep regeneration byte-stable.
        img = img.rotate(1.2, resample=Image.BICUBIC, fillcolor=BG)
        img = ImageEnhance.Contrast(img).enhance(0.72)
        rnd = random.Random(20260314)
        px = img.load()
        for _ in range(int(W * height * 0.00035)):
            x = rnd.randrange(W)
            yy = rnd.randrange(height)
            v = rnd.choice((40, 90, 200, 235))
            px[x, yy] = (v, v, v)
    # Render at 1x then upscale. Tesseract is much happier with ~40px glyphs,
    # and this is what a 200–300 dpi scan of the same page looks like.
    return img.resize((img.width * 2, img.height * 2), Image.LANCZOS)


def money(amount, style="usd"):
    """Format an amount the way the document prints it."""
    if style == "eu":
        s = f"{abs(amount):,.2f}"
        return s.replace(",", "\u00a0").replace(".", ",").replace("\u00a0", ".")
    if style == "paren":
        return f"({abs(amount):,.2f})" if amount < 0 else f"{amount:,.2f}"
    return f"{amount:,.2f}"


def line_items(items, y):
    rows = [(34, [("DESCRIPTION", 0.07, 22, True), ("QTY", 0.55, 22, True),
                  ("RATE", 0.65, 22, True), ("AMOUNT", 0.80, 22, True)])]
    for desc, qty, rate, amount in items:
        rows.append((30, [(desc, 0.07, 22, False), (str(qty), 0.55, 22, False),
                          (rate, 0.65, 22, False), (amount, 0.80, 22, False)]))
    return rows


# --- document definitions ----------------------------------------------------
# Every core amount is chosen so subtotal + tax = total exactly; the three
# label-free receipts rely on that identity for deterministic grounding.

DOCS = [
    {
        "id": "01-hardware-labeled",
        "note": "US invoice, thousands separator, line-item table, $ totals",
        "expected": {
            "vendor": "Harbor View Hardware", "invoice_number": "INV-2048",
            "invoice_date": "2026-03-14", "currency": "USD",
            "subtotal": 1248.00, "tax": 99.84, "total": 1347.84,
        },
        "rows": [
            (46, [("HARBOR VIEW HARDWARE", 0.07, 40, True)]),
            (26, [("1204 Dock Street, Bellingham, WA 98225", 0.07, 24, False)]),
            (34, [("(360) 555-0142", 0.07, 24, False)]),
            (44, [("INVOICE", 0.07, 32, True)]),
            (34, [("Invoice No.  INV-2048", 0.07, 26, False)]),
            (34, [("Invoice Date  2026-03-14", 0.07, 26, False)]),
            (56, [("BILL TO", 0.07, 24, True)]),
            (30, [("R. Alvarez, 88 Cedar Lane, Ferndale WA", 0.07, 24, False)]),
            *line_items([
                ("Cordless drill 18V", 1, "129.00", "129.00"),
                ("Wood screws 2 in box", 2, "42.50", "85.00"),
                ("Sanding discs 5 in", 10, "18.40", "184.00"),
                ("Shop rag pack", 3, "58.50", "175.50"),
                ("Hex bit set", 1, "37.00", "37.00"),
                ("Work light LED", 5, "127.50", "637.50"),
            ], 0),
            (30, [("SUBTOTAL", 0.07, 26, False), ("1,248.00", 0.80, 26, False)]),
            (30, [("SALES TAX 8.0%", 0.07, 26, False), ("99.84", 0.80, 26, False)]),
            (40, [("TOTAL", 0.07, 30, True), ("$1,347.84", 0.80, 30, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "02-cafe-labeled",
        "note": "receipt, abbreviated month in the date, USD",
        "expected": {
            "vendor": "North Pier Coffee", "invoice_number": "R-77120",
            "invoice_date": "2026-03-14", "currency": "USD",
            "subtotal": 34.75, "tax": 2.95, "total": 37.70,
        },
        "rows": [
            (46, [("NORTH PIER COFFEE", 0.09, 36, True)]),
            (28, [("14 Salmon Row, Astoria OR 97103", 0.09, 23, False)]),
            (52, [("RECEIPT", 0.09, 30, True)]),
            (32, [("Receipt #  R-77120", 0.09, 26, False)]),
            (32, [("Date  Mar 14, 2026", 0.09, 26, False)]),
            (50, [("2 x Flat white", 0.09, 25, False), ("9.00", 0.78, 25, False)]),
            (30, [("1 x Almond croissant", 0.09, 25, False), ("4.25", 0.78, 25, False)]),
            (30, [("1 x Drip coffee", 0.09, 25, False), ("3.50", 0.78, 25, False)]),
            (30, [("1 x Bag of beans", 0.09, 25, False), ("18.00", 0.78, 25, False)]),
            (44, [("Subtotal", 0.09, 26, False), ("34.75", 0.78, 26, False)]),
            (30, [("Tax 8.5%", 0.09, 26, False), ("2.95", 0.78, 26, False)]),
            (40, [("TOTAL", 0.09, 30, True), ("$37.70", 0.78, 30, True)]),
            (30, [("Card ending 4417 — thank you", 0.09, 23, False)]),
        ],
        "degrade": False,
    },
    {
        "id": "03-consulting-labeled",
        "note": "services invoice, line-item table, zero tax, USD",
        "expected": {
            "vendor": "Meridian Data Consulting LLC", "invoice_number": "MDC-2026-0117",
            "invoice_date": "2026-01-17", "currency": "USD",
            "subtotal": 3890.00, "tax": 0.00, "total": 3890.00,
        },
        "rows": [
            (46, [("MERIDIAN DATA CONSULTING LLC", 0.07, 36, True)]),
            (28, [("400 Market Street, Suite 900, Portland OR 97205", 0.07, 23, False)]),
            (50, [("INVOICE", 0.07, 30, True)]),
            (32, [("Invoice Number  MDC-2026-0117", 0.07, 26, False)]),
            (32, [("Issue Date  2026-01-17", 0.07, 26, False)]),
            (50, [("CLIENT  Cascade Robotics Inc.", 0.07, 24, True)]),
            *line_items([
                ("Data pipeline assessment", 12, "145.00", "1740.00"),
                ("Schema design workshop", 6, "165.00", "990.00"),
                ("Implementation review", 8, "145.00", "1160.00"),
            ], 0),
            (34, [("Subtotal", 0.07, 26, False), ("3,890.00", 0.80, 26, False)]),
            (30, [("Tax", 0.07, 26, False), ("0.00", 0.80, 26, False)]),
            (40, [("Total Due", 0.07, 30, True), ("$3,890.00", 0.80, 30, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "04-eu-labeled",
        "note": "German invoice, dotted date, EU decimal comma, EUR",
        "expected": {
            "vendor": "Mueller & Soehne GmbH", "invoice_number": "RE-2026-0042",
            "invoice_date": "2026-03-14", "currency": "EUR",
            "subtotal": 1234.56, "tax": 234.56, "total": 1469.12,
        },
        "rows": [
            (46, [("MUELLER & SOEHNE GMBH", 0.07, 38, True)]),
            (28, [("Hafenstrasse 12, 20457 Hamburg", 0.07, 23, False)]),
            (52, [("RECHNUNG", 0.07, 30, True)]),
            (32, [("Rechnungs-Nr.  RE-2026-0042", 0.07, 26, False)]),
            (32, [("Rechnungsdatum  14.03.2026", 0.07, 26, False)]),
            (52, [("Position", 0.07, 23, True), ("Betrag", 0.78, 23, True)]),
            (30, [("Montage", 0.07, 24, False), ("834,56", 0.78, 24, False)]),
            (30, [("Material", 0.07, 24, False), ("400,00", 0.78, 24, False)]),
            (44, [("Zwischensumme", 0.07, 26, False), ("1.234,56", 0.78, 26, False)]),
            (30, [("MwSt 19%", 0.07, 26, False), ("234,56", 0.78, 26, False)]),
            (40, [("Gesamtbetrag", 0.07, 30, True), ("1.469,12 EUR", 0.78, 30, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "05-credit-note-labeled",
        "note": "credit note with negative amounts printed in parentheses",
        "expected": {
            "vendor": "Northwind Supply", "invoice_number": "CN-9921",
            "invoice_date": "2026-03-14", "currency": "USD",
            "subtotal": -120.00, "tax": -9.60, "total": -129.60,
        },
        "rows": [
            (46, [("NORTHWIND SUPPLY", 0.07, 36, True)]),
            (28, [("77 Granite Way, Boise ID 83702", 0.07, 23, False)]),
            (52, [("CREDIT NOTE", 0.07, 30, True)]),
            (32, [("Credit Note No.  CN-9921", 0.07, 26, False)]),
            (32, [("Date  14 Mar 2026", 0.07, 26, False)]),
            (44, [("Returned goods", 0.07, 25, False), ("(120.00)", 0.80, 25, False)]),
            (34, [("Subtotal", 0.07, 26, False), ("(120.00)", 0.80, 26, False)]),
            (30, [("Sales Tax", 0.07, 26, False), ("(9.60)", 0.80, 26, False)]),
            (40, [("TOTAL CREDIT", 0.07, 30, True), ("($129.60)", 0.80, 30, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "06-bistro-labeled",
        "note": "GBP bistro bill, dash-separated date, currency symbol",
        "expected": {
            "vendor": "Copper Kettle Bistro", "invoice_number": "B-4471",
            "invoice_date": "2026-03-14", "currency": "GBP",
            "subtotal": 86.40, "tax": 6.91, "total": 93.31,
        },
        "rows": [
            (46, [("COPPER KETTLE BISTRO", 0.07, 36, True)]),
            (28, [("9 Market Square, Leeds LS1 4BR", 0.07, 23, False)]),
            (52, [("BILL", 0.07, 30, True)]),
            (32, [("Bill No.  B-4471", 0.07, 26, False)]),
            (32, [("Date  14-Mar-2026", 0.07, 26, False)]),
            (44, [("Two courses", 0.07, 25, False), ("GBP 58.40", 0.80, 25, False)]),
            (30, [("Drinks", 0.07, 25, False), ("GBP 28.00", 0.80, 25, False)]),
            (38, [("Subtotal", 0.07, 26, False), ("GBP 86.40", 0.80, 26, False)]),
            (30, [("VAT 8%", 0.07, 26, False), ("GBP 6.91", 0.80, 26, False)]),
            (40, [("TOTAL", 0.07, 30, True), ("GBP 93.31", 0.80, 30, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "07-bare-receipt",
        "note": "LABEL-FREE: header, id, abbreviated date and three bare amounts",
        "expected": {
            "vendor": "Bluebird Bakery", "invoice_number": "#4471",
            "invoice_date": "2026-03-14", "currency": "USD",
            "subtotal": 18.50, "tax": 1.60, "total": 20.10,
        },
        "rows": [
            (46, [("BLUEBIRD BAKERY", 0.09, 36, True)]),
            (28, [("3 Orchard Lane, Salem OR 97301", 0.09, 23, False)]),
            (44, [("#4471", 0.09, 27, False)]),
            (32, [("Mar 14, 2026", 0.09, 27, False)]),
            (46, [("Sourdough loaf", 0.09, 25, False), ("6.50", 0.78, 25, False)]),
            (30, [("Morning buns", 0.09, 25, False), ("12.00", 0.78, 25, False)]),
            (44, [("18.50", 0.09, 27, False)]),
            (30, [("1.60", 0.09, 27, False)]),
            (40, [("$20.10", 0.09, 31, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "08-bare-eu",
        "note": "LABEL-FREE EU receipt: comma decimals, EUR, id and date",
        "expected": {
            "vendor": "Osterbro Cafe", "invoice_number": "B-88213",
            "invoice_date": "2026-05-02", "currency": "EUR",
            "subtotal": 1234.56, "tax": 98.76, "total": 1333.32,
        },
        "rows": [
            (46, [("OSTERBRO CAFE", 0.09, 36, True)]),
            (28, [("Norrebrogade 44, 2200 Kobenhavn", 0.09, 23, False)]),
            (44, [("B-88213", 0.09, 27, False)]),
            (32, [("2026-05-02", 0.09, 27, False)]),
            (46, [("Kaffe og kage", 0.09, 25, False), ("1.234,56", 0.74, 25, False)]),
            (40, [("1.234,56", 0.09, 27, False)]),
            (30, [("98,76", 0.09, 27, False)]),
            (40, [("1.333,32 EUR", 0.09, 31, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "09-bare-credit",
        "note": "LABEL-FREE credit: negative totals, no words around the values",
        "expected": {
            "vendor": "Northwind Supply", "invoice_number": "CN-9922",
            "invoice_date": "2026-03-14", "currency": "USD",
            "subtotal": -120.00, "tax": -9.60, "total": -129.60,
        },
        "rows": [
            (46, [("NORTHWIND SUPPLY", 0.09, 36, True)]),
            (28, [("77 Granite Way, Boise ID 83702", 0.09, 23, False)]),
            (44, [("CN-9922", 0.09, 27, False)]),
            (32, [("14 Mar 2026", 0.09, 27, False)]),
            (46, [("Returned goods", 0.09, 25, False), ("-120.00", 0.78, 25, False)]),
            (40, [("-120.00", 0.09, 27, False)]),
            (30, [("-9.60", 0.09, 27, False)]),
            (40, [("-$129.60", 0.09, 31, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "10-degraded-scan",
        "note": "DEGRADED: 1.2 deg skew, low contrast and speckle noise",
        "expected": {
            "vendor": "Ridgeline Plumbing", "invoice_number": "INV-7741",
            "invoice_date": "2026-02-28", "currency": "USD",
            "subtotal": 742.00, "tax": 59.36, "total": 801.36,
        },
        "rows": [
            (46, [("RIDGELINE PLUMBING", 0.07, 38, True)]),
            (28, [("18 Quarry Road, Boulder CO 80302", 0.07, 23, False)]),
            (50, [("INVOICE", 0.07, 30, True)]),
            (32, [("Invoice No.  INV-7741", 0.07, 26, False)]),
            (32, [("Invoice Date  2026-02-28", 0.07, 26, False)]),
            (46, [("Emergency callout", 0.07, 25, False), ("480.00", 0.80, 25, False)]),
            (30, [("Parts and fittings", 0.07, 25, False), ("262.00", 0.80, 25, False)]),
            (38, [("Subtotal", 0.07, 26, False), ("742.00", 0.80, 26, False)]),
            (30, [("Tax 8%", 0.07, 26, False), ("59.36", 0.80, 26, False)]),
            (40, [("TOTAL", 0.07, 30, True), ("$801.36", 0.80, 30, True)]),
        ],
        "degrade": True,
    },
]

SCHEMA = {
    "type": "object",
    "required": ["vendor", "invoice_number", "invoice_date", "subtotal", "tax", "total"],
    "properties": {
        "vendor": {"type": "string"},
        "invoice_number": {"type": "string"},
        "invoice_date": {"type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$"},
        "currency": {"type": "string"},
        "subtotal": {"type": "number"},
        "tax": {"type": "number"},
        "total": {"type": "number"},
        "line_items": {
            "type": "array",
            "items": {
                "type": "object",
                "required": ["description", "quantity", "amount"],
                "properties": {
                    "description": {"type": "string"},
                    "quantity": {"type": "number"},
                    "amount": {"type": "number"},
                },
            },
        },
    },
}


def main():
    os.makedirs(OUT, exist_ok=True)
    documents = []
    for doc in DOCS:
        img = render(doc["rows"], degrade=doc["degrade"])
        path = os.path.join(OUT, doc["id"] + ".png")
        img.save(path, optimize=True)
        documents.append({
            "id": doc["id"],
            "file": doc["id"] + ".png",
            "note": doc["note"],
            "label_free": "bare" in doc["id"],
            "degraded": bool(doc["degrade"]),
            "expected": doc["expected"],
        })
        print(f"{doc['id']}: {img.width}x{img.height} -> {os.path.relpath(path, ROOT)}")
    manifest = {
        "name": "extraction-accuracy-v1",
        "version": 1,
        "generatedBy": "tools/gen-extraction-corpus.py",
        "schema": SCHEMA,
        "documents": documents,
    }
    with open(os.path.join(OUT, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=2, sort_keys=True)
        f.write("\n")
    print(f"manifest: {len(documents)} documents -> {os.path.relpath(os.path.join(OUT, 'manifest.json'), ROOT)}")


if __name__ == "__main__":
    main()
