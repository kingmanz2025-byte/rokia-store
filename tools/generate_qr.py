#!/usr/bin/env python3
"""توليد QR ثابت SVG لرابط المتجر المختصر -> assets/qr-store.svg
يحتاج مكتبة segno:  pip install segno   (أو pip install --target /tmp/pylibs segno)
تشغيل:  PYTHONPATH=/tmp/pylibs python3 tools/generate_qr.py
"""
import segno

URL = "https://is.gd/rokiastore"
qr = segno.make(URL, error="m")
qr.save("assets/qr-store.svg", scale=6, border=2, dark="#4a0e22", light="#fbf6ef")
print("saved assets/qr-store.svg for", URL)
