"""Read product listings from a WooCommerce seller through its public Store API, politely.

    python scripts/prices/fetch_woocommerce.py https://gptechbd.com battery solar-batteries > new.json

It checks robots.txt first and stops if the API path is disallowed, waits 2 seconds between requests and reads at most
5 pages. Names are parsed into fields (prices.parse_name); anything that cannot be parsed stays incomplete and will not
set a price. Review the output, then run prices.py with it. Sites without the Store API: add listings by hand to a JSON
file in data/solar-prices/ (same shape).
"""
import datetime
import json
import sys
import time
import urllib.parse
import urllib.request
import urllib.robotparser

from prices import parse_name

UA = "BillBachaoPriceCheck/1.0 (+https://github.com/mijan-x/bill-bachao)"


def fetch(base: str, kind: str, category: str, pages: int = 5) -> list[dict]:
    rp = urllib.robotparser.RobotFileParser(urllib.parse.urljoin(base, "/robots.txt"))
    rp.read()
    api = urllib.parse.urljoin(base, "/wp-json/wc/store/v1/products")
    if not rp.can_fetch(UA, api):
        sys.exit(f"robots.txt disallows {api}; add listings by hand instead")
    today, out = datetime.date.today().isoformat(), []
    for page in range(1, pages + 1):
        url = f"{api}?per_page=50&page={page}&category={urllib.parse.quote(category)}"
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=20) as r:
            items = json.load(r)
        for it in items:
            p = it.get("prices") or {}
            minor = int(p.get("currency_minor_unit", 0) or 0)
            price = int(p["price"]) / (10 ** minor) if p.get("price") else None
            out.append({"kind": kind, "brand": "", "model": it.get("name", ""), "price_tk": price, "seller": urllib.parse.urlparse(base).netloc,
                        "url": it.get("permalink"), "in_stock": bool(it.get("is_in_stock")) if "is_in_stock" in it else None,
                        "checked_on": today, **parse_name(it.get("name", ""), kind)})
        if len(items) < 50:
            break
        time.sleep(2)
    return out


if __name__ == "__main__":
    base, kind, category = sys.argv[1:4]
    json.dump({"checked_on": datetime.date.today().isoformat(), "listings": fetch(base, kind, category)}, sys.stdout, indent=1, ensure_ascii=False)
