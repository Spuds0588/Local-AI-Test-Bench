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

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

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
    """rows: list of (gap, [(text, x_fraction, size, bold), ...]).

    `degrade` may be True (the original mild scan) or a dict with any of
    skew/contrast/blur/speckle/seed. Every knob is fixed, so regeneration is
    byte-stable.
    """
    height = 180 + sum(gap for gap, _ in rows)
    img = Image.new("RGB", (W, height), BG)
    draw = ImageDraw.Draw(img)
    y = 110
    for gap, items in rows:
        for text, xf, size, bold in items:
            draw_text(draw, int(W * xf), y, text, size, bold)
        y += gap
    if degrade:
        opts = degrade if isinstance(degrade, dict) else {}
        img = img.rotate(opts.get("skew", 1.2), resample=Image.BICUBIC, fillcolor=BG)
        img = ImageEnhance.Contrast(img).enhance(opts.get("contrast", 0.72))
        blur = opts.get("blur", 0)
        if blur:
            img = img.filter(ImageFilter.GaussianBlur(blur))
        if opts.get("speckle", True):
            rnd = random.Random(opts.get("seed", 20260314))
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
    if style == "ch":
        # Swiss thousands apostrophe: 1'234.56
        return f"{abs(amount):,.2f}".replace(",", "'")
    if style == "trailing":
        return f"{abs(amount):,.2f}-" if amount < 0 else f"{amount:,.2f}"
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
    # ---- v2: harder layouts, separators and evidence traps ----------------
    {
        "id": "11-label-above",
        "class": "layout",
        "split": "dev",
        "note": "label-above-value layout: the value is on the line after its label",
        "expected": {
            "vendor": "Harborline Freight", "invoice_number": "INV-3310",
            "invoice_date": "2026-04-02", "currency": "USD",
            "subtotal": 1050.00, "tax": 84.00, "total": 1134.00,
        },
        "rows": [
            (46, [("HARBORLINE FREIGHT", 0.07, 38, True)]),
            (28, [("220 Pier Avenue, Tacoma WA 98402", 0.07, 23, False)]),
            (46, [("INVOICE", 0.07, 30, True)]),
            (32, [("Invoice No.", 0.07, 26, False)]),
            (30, [("INV-3310", 0.07, 27, False)]),
            (32, [("Invoice Date", 0.07, 26, False)]),
            (30, [("2026-04-02", 0.07, 27, False)]),
            (40, [("Subtotal", 0.07, 26, False)]),
            (30, [("1,050.00", 0.07, 27, False)]),
            (32, [("Sales Tax", 0.07, 26, False)]),
            (30, [("84.00", 0.07, 27, False)]),
            (40, [("TOTAL", 0.07, 30, True)]),
            (34, [("$1,134.00", 0.07, 32, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "12-decoy-totals",
        "class": "adversarial",
        "split": "dev",
        "note": "ADVERSARIAL: previous balance and amount paid before the real totals",
        "expected": {
            "vendor": "Westgate Office Supply", "invoice_number": "WS-5521",
            "invoice_date": "2026-04-11", "currency": "USD",
            "subtotal": 1248.00, "tax": 99.84, "total": 1347.84,
        },
        "rows": [
            (46, [("WESTGATE OFFICE SUPPLY", 0.07, 38, True)]),
            (28, [("19 Commerce Drive, Reno NV 89502", 0.07, 23, False)]),
            (46, [("INVOICE", 0.07, 30, True)]),
            (32, [("Invoice No.  WS-5521", 0.07, 26, False)]),
            (32, [("Invoice Date  2026-04-11", 0.07, 26, False)]),
            (40, [("Previous balance", 0.07, 26, False), ("2,400.00", 0.80, 26, False)]),
            (30, [("Amount paid", 0.07, 26, False), ("1,000.00", 0.80, 26, False)]),
            (34, [("Subtotal", 0.07, 26, False), ("1,248.00", 0.80, 26, False)]),
            (30, [("Sales Tax", 0.07, 26, False), ("99.84", 0.80, 26, False)]),
            (40, [("TOTAL", 0.07, 30, True), ("$1,347.84", 0.80, 30, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "13-swiss-separators",
        "class": "separators",
        "split": "dev",
        "note": "Swiss thousands apostrophes and CHF, German labels",
        "expected": {
            "vendor": "Alpine Werkstatt AG", "invoice_number": "AW-2026-77",
            "invoice_date": "2026-04-02", "currency": "CHF",
            "subtotal": 1234.56, "tax": 100.00, "total": 1334.56,
        },
        "rows": [
            (46, [("ALPINE WERKSTATT AG", 0.07, 38, True)]),
            (28, [("Bahnhofstrasse 8, 8001 Zuerich", 0.07, 23, False)]),
            (46, [("RECHNUNG", 0.07, 30, True)]),
            (32, [("Rechnungs-Nr.  AW-2026-77", 0.07, 26, False)]),
            (32, [("Rechnungsdatum  02.04.2026", 0.07, 26, False)]),
            (40, [("Zwischensumme", 0.07, 26, False), ("CHF 1'234.56", 0.78, 26, False)]),
            (30, [("MwSt 8.1%", 0.07, 26, False), ("CHF 100.00", 0.78, 26, False)]),
            (40, [("Gesamtbetrag", 0.07, 30, True), ("CHF 1'334.56", 0.78, 30, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "14-trailing-minus",
        "class": "credit",
        "split": "heldout",
        "note": "credit note with trailing-minus negatives",
        "expected": {
            "vendor": "Riverbend Books", "invoice_number": "CN-3100",
            "invoice_date": "2026-04-15", "currency": "USD",
            "subtotal": -120.00, "tax": -9.60, "total": -129.60,
        },
        "rows": [
            (46, [("RIVERBEND BOOKS", 0.07, 38, True)]),
            (28, [("41 Willow Street, Missoula MT 59802", 0.07, 23, False)]),
            (46, [("CREDIT NOTE", 0.07, 30, True)]),
            (32, [("Credit Note No.  CN-3100", 0.07, 26, False)]),
            (32, [("Date  2026-04-15", 0.07, 26, False)]),
            (40, [("Subtotal", 0.07, 26, False), ("USD 120.00-", 0.80, 26, False)]),
            (30, [("Sales Tax", 0.07, 26, False), ("USD 9.60-", 0.80, 26, False)]),
            (40, [("TOTAL", 0.07, 30, True), ("USD 129.60-", 0.80, 30, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "15-ambiguous-date",
        "class": "date",
        "split": "dev",
        "note": "US slash date 03/04/2026; the USD marker resolves it as month-first",
        "expected": {
            "vendor": "Summit Hardware", "invoice_number": "SH-8821",
            "invoice_date": "2026-03-04", "currency": "USD",
            "subtotal": 500.00, "tax": 40.00, "total": 540.00,
        },
        "rows": [
            (46, [("SUMMIT HARDWARE", 0.07, 38, True)]),
            (28, [("8 Ridge Road, Flagstaff AZ 86001", 0.07, 23, False)]),
            (46, [("INVOICE", 0.07, 30, True)]),
            (32, [("Invoice No.  SH-8821", 0.07, 26, False)]),
            (32, [("Invoice Date  03/04/2026", 0.07, 26, False)]),
            (40, [("Subtotal", 0.07, 26, False), ("500.00", 0.80, 26, False)]),
            (30, [("Tax 8%", 0.07, 26, False), ("40.00", 0.80, 26, False)]),
            (40, [("TOTAL", 0.07, 30, True), ("$540.00", 0.80, 30, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "16-hard-degraded",
        "class": "degraded",
        "split": "dev",
        "note": "DEGRADED: 1.8 deg skew, 0.60 contrast, blur and speckle",
        "expected": {
            "vendor": "Ironwood Electric", "invoice_number": "IE-4410",
            "invoice_date": "2026-05-09", "currency": "USD",
            "subtotal": 860.00, "tax": 68.80, "total": 928.80,
        },
        "rows": [
            (46, [("IRONWOOD ELECTRIC", 0.07, 44, True)]),
            (28, [("52 Forge Lane, Bend OR 97701", 0.07, 23, False)]),
            (46, [("INVOICE", 0.07, 30, True)]),
            (32, [("Invoice No.  IE-4410", 0.07, 26, False)]),
            (32, [("Invoice Date  2026-05-09", 0.07, 26, False)]),
            (40, [("Subtotal", 0.07, 26, False), ("860.00", 0.80, 26, False)]),
            (30, [("Tax 8%", 0.07, 26, False), ("68.80", 0.80, 26, False)]),
            (40, [("TOTAL", 0.07, 30, True), ("$928.80", 0.80, 30, True)]),
        ],
        "degrade": {"skew": 1.5, "contrast": 0.60, "blur": 0.3, "speckle": True, "seed": 20260402},
    },
    {
        "id": "17-bare-four",
        "class": "label-free",
        "split": "heldout",
        "note": "LABEL-FREE: a line item, subtotal, tax and total with no words around them",
        "expected": {
            "vendor": "Cedar & Salt", "invoice_number": "#5520",
            "invoice_date": "2026-04-02", "currency": "USD",
            "subtotal": 24.00, "tax": 1.92, "total": 25.92,
        },
        "rows": [
            (46, [("CEDAR & SALT", 0.09, 36, True)]),
            (28, [("6 Harbor Walk, Portland ME 04101", 0.09, 23, False)]),
            (44, [("#5520", 0.09, 27, False)]),
            (32, [("Apr 2, 2026", 0.09, 27, False)]),
            (46, [("Table rental", 0.09, 25, False), ("$24.00", 0.78, 25, False)]),
            (40, [("$24.00", 0.09, 27, False)]),
            (30, [("$1.92", 0.09, 27, False)]),
            (40, [("$25.92", 0.09, 31, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "18-table-wrapped",
        "class": "table",
        "split": "heldout",
        "note": "line-item table with a wrapped description; line items are reported separately",
        "expected": {
            "vendor": "Northstar Printworks", "invoice_number": "NP-9002",
            "invoice_date": "2026-05-12", "currency": "USD",
            "subtotal": 186.00, "tax": 14.88, "total": 200.88,
        },
        "line_items_expected": [
            {"description": "Business cards, 500 double-sided", "quantity": 2, "amount": 90.00},
            {"description": "Letterhead, 250 sheets", "quantity": 1, "amount": 60.00},
            {"description": "Envelopes, box of 50", "quantity": 3, "amount": 36.00},
        ],
        "rows": [
            (46, [("NORTHSTAR PRINTWORKS", 0.07, 38, True)]),
            (28, [("300 Foundry Street, Providence RI 02903", 0.07, 23, False)]),
            (46, [("INVOICE", 0.07, 30, True)]),
            (32, [("Invoice No.  NP-9002", 0.07, 26, False)]),
            (32, [("Invoice Date  2026-05-12", 0.07, 26, False)]),
            (34, [("DESCRIPTION", 0.07, 22, True), ("QTY", 0.55, 22, True),
                  ("RATE", 0.65, 22, True), ("AMOUNT", 0.80, 22, True)]),
            (30, [("Business cards, 500", 0.07, 22, False), ("2", 0.55, 22, False),
                  ("45.00", 0.65, 22, False), ("90.00", 0.80, 22, False)]),
            (28, [("double-sided", 0.07, 22, False)]),
            (30, [("Letterhead, 250 sheets", 0.07, 22, False), ("1", 0.55, 22, False),
                  ("60.00", 0.65, 22, False), ("60.00", 0.80, 22, False)]),
            (30, [("Envelopes, box of 50", 0.07, 22, False), ("3", 0.55, 22, False),
                  ("12.00", 0.65, 22, False), ("36.00", 0.80, 22, False)]),
            (38, [("Subtotal", 0.07, 26, False), ("186.00", 0.80, 26, False)]),
            (30, [("Tax 8%", 0.07, 26, False), ("14.88", 0.80, 26, False)]),
            (40, [("TOTAL", 0.07, 30, True), ("$200.88", 0.80, 30, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "19-no-currency",
        "class": "no-currency",
        "split": "heldout",
        "note": "no currency marker anywhere; currency must be absent, not guessed",
        "expected": {
            "vendor": "Greenfield Nursery", "invoice_number": "GN-2201",
            "invoice_date": "2026-05-18",
            "subtotal": 480.00, "tax": 38.40, "total": 518.40,
        },
        "rows": [
            (46, [("GREENFIELD NURSERY", 0.07, 38, True)]),
            (28, [("17 Meadow Lane, Madison WI 53703", 0.07, 23, False)]),
            (46, [("INVOICE", 0.07, 30, True)]),
            (32, [("Invoice No.  GN-2201", 0.07, 26, False)]),
            (32, [("Invoice Date  2026-05-18", 0.07, 26, False)]),
            (40, [("Subtotal", 0.07, 26, False), ("480.00", 0.80, 26, False)]),
            (30, [("Tax 8%", 0.07, 26, False), ("38.40", 0.80, 26, False)]),
            (40, [("TOTAL", 0.07, 30, True), ("518.40", 0.80, 30, True)]),
        ],
        "degrade": False,
    },
    {
        "id": "20-french-labels",
        "class": "localized",
        "split": "dev",
        "note": "French labels and EU decimal comma",
        "expected": {
            "vendor": "Atelier du Nord", "invoice_number": "FN-2026-031",
            "invoice_date": "2026-03-14", "currency": "EUR",
            "subtotal": 1234.56, "tax": 246.91, "total": 1481.47,
        },
        "rows": [
            (46, [("ATELIER DU NORD", 0.07, 38, True)]),
            (28, [("12 Rue des Fleurs, 75011 Paris", 0.07, 23, False)]),
            (46, [("FACTURE", 0.07, 30, True)]),
            (32, [("Facture No.  FN-2026-031", 0.07, 26, False)]),
            (32, [("Date facture  14/03/2026", 0.07, 26, False)]),
            (40, [("Sous-total", 0.07, 26, False), ("1234,56", 0.80, 26, False)]),
            (30, [("TVA 20%", 0.07, 26, False), ("246,91", 0.80, 26, False)]),
            (40, [("Total TTC", 0.07, 30, True), ("1481,47 EUR", 0.80, 30, True)]),
        ],
        "degrade": False,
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
        entry = {
            "id": doc["id"],
            "file": doc["id"] + ".png",
            "note": doc["note"],
            "class": doc.get("class", "label-free" if "bare" in doc["id"] else ("degraded" if doc["degrade"] else "labelled")),
            "split": doc.get("split", "regression"),
            "label_free": "bare" in doc["id"],
            "degraded": bool(doc["degrade"]),
            "expected": doc["expected"],
        }
        if doc.get("line_items_expected"):
            entry["line_items_expected"] = doc["line_items_expected"]
        documents.append(entry)
        print(f"{doc['id']}: {img.width}x{img.height} -> {os.path.relpath(path, ROOT)}")
    manifest = {
        "name": "extraction-accuracy-v2",
        "version": 2,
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
