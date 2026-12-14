"""Solar price book for Bill Bachao.

The app prices every solar recommendation from the `solar_prices` table: one row per compatible product
("key"), holding the best verified offer seen from Bangladesh sellers. This module keeps that table honest:

  * listings come from a seller page (fetch_woocommerce.py) or from a hand-reviewed JSON file (data/solar-prices/);
  * a listing counts only if it is complete, in stock, compatible and has a sane price;
  * a stored price is replaced only by a cheaper counted listing for the same key;
  * if the stored offer is seen again, its price and date are refreshed;
  * if nothing for a key can be verified in a run, the old price is kept and marked "needs_verification".

Every row keeps the seller, the source URL and the date it was last verified.
"""
from __future__ import annotations

import json
import re

KINDS = ("battery", "inverter", "panel")
# Prices outside these bounds are treated as typos or wrong units, not offers.
PRICE_BOUNDS = {"battery": (5_000, 1_000_000), "inverter": (5_000, 600_000), "panel": (2_000, 60_000)}
BATTERY_VOLTS = {12, 24, 48}


def key(l: dict) -> str | None:
    """Compatibility key: listings with the same key are interchangeable for the app."""
    k = l.get("kind")
    try:
        if k == "battery":
            return f"battery:{l['chemistry']}:{int(l['voltage'])}v:{float(l['kwh']):g}kwh"
        if k == "inverter":
            return f"inverter:{int(l['voltage'])}v:{float(l['kw']):g}kw"
        if k == "panel":
            return f"panel:{int(l['watts'])}w"
    except (KeyError, TypeError, ValueError):
        return None
    return None


def counts(l: dict) -> tuple[bool, str]:
    """Whether a listing may set a price, and why not."""
    k = l.get("kind")
    if k not in KINDS:
        return False, "unknown kind"
    if key(l) is None:
        return False, "incomplete"
    if not l.get("url") or not l.get("checked_on"):
        return False, "no source or date"
    if l.get("in_stock") is not True:
        return False, "not confirmed in stock"
    lo, hi = PRICE_BOUNDS[k]
    p = l.get("price_tk")
    if not isinstance(p, (int, float)) or not lo <= p <= hi:
        return False, "price out of range"
    if k == "battery":
        if l.get("chemistry") not in ("lfp", "lead") or int(l["voltage"]) not in BATTERY_VOLTS:
            return False, "incompatible battery"
    if k == "inverter":
        # Only off-grid hybrid inverters (battery charger + MPPT solar charger) suit a battery-backed home system.
        if l.get("type") != "offgrid_hybrid" or int(l["voltage"]) not in BATTERY_VOLTS:
            return False, "incompatible inverter"
    return True, ""


def _row(l: dict, status: str = "verified") -> dict:
    r = {"key": key(l), "kind": l["kind"], "label": f"{l['brand']} {l['model']}", "price_tk": int(round(l["price_tk"])),
         "seller": l["seller"], "source_url": l["url"], "verified_on": l["checked_on"], "status": status}
    for f in ("chemistry", "voltage", "kwh", "kw", "watts"):
        r[f] = l.get(f)
    return r


def update(book: list[dict], listings: list[dict]) -> tuple[list[dict], list[str]]:
    """Apply one refresh. Returns the new book and a log of what changed."""
    old = {r["key"]: dict(r) for r in book}
    best: dict[str, dict] = {}
    for l in listings:
        ok, _ = counts(l)
        if not ok:
            continue
        k = key(l)
        if k not in best or l["price_tk"] < best[k]["price_tk"]:
            best[k] = l
    out, log = {}, []
    for k in sorted(set(old) | set(best)):
        cur, cand = old.get(k), best.get(k)
        if cur is None:
            out[k] = _row(cand)
            log.append(f"add {k}: Tk {out[k]['price_tk']} ({cand['seller']})")
            continue
        same = [l for l in listings if key(l) == k and l.get("url") == cur["source_url"] and counts(l)[0]]
        if cand is not None and cand["price_tk"] < cur["price_tk"]:
            out[k] = _row(cand)
            log.append(f"cheaper {k}: Tk {cur['price_tk']} -> Tk {out[k]['price_tk']} ({cand['seller']})")
        elif same:
            l = min(same, key=lambda x: x["price_tk"])
            out[k] = {**cur, "price_tk": int(round(l["price_tk"])), "verified_on": l["checked_on"], "status": "verified"}
            if out[k]["price_tk"] != cur["price_tk"]:
                log.append(f"same offer, new price {k}: Tk {cur['price_tk']} -> Tk {out[k]['price_tk']}")
        elif cur.get("pack_of"):
            out[k] = cur  # priced from its unit battery below
        else:
            out[k] = {**cur, "status": "needs_verification"}
            log.append(f"kept {k} at Tk {cur['price_tk']}, needs verification")
    return derive_packs([out[k] for k in sorted(out)], log), log


def derive_packs(book: list[dict], log: list[str] | None = None) -> list[dict]:
    """Battery packs built from one listed battery (e.g. 2, 4 or 8 x a 12 V 200 Ah tubular battery in series
    for 24 V and 48 V) follow that battery: price = unit price x count, same seller, link, date and status."""
    units = {r["key"]: r for r in book}
    out = []
    for r in book:
        u = units.get(r.get("unit_key") or "")
        if r.get("pack_of") and u:
            n = int(r["pack_of"])
            r = {**r, "price_tk": u["price_tk"] * n, "seller": u["seller"], "source_url": u["source_url"],
                 "verified_on": u["verified_on"], "status": u["status"]}
            if log is not None and r["price_tk"] != units[r["key"]]["price_tk"]:
                log.append(f"pack {r['key']}: {n} x Tk {u['price_tk']} = Tk {r['price_tk']}")
        out.append(r)
    return out


def to_sql(book: list[dict]) -> str:
    def q(v):
        if v is None:
            return "null"
        if isinstance(v, (int, float)):
            return repr(v)
        return "'" + str(v).replace("'", "''") + "'"
    cols = ["key", "kind", "label", "chemistry", "voltage", "kwh", "kw", "watts", "price_tk", "seller", "source_url", "verified_on", "status"]
    vals = ",\n".join("(" + ", ".join(q(r.get(c)) for c in cols) + ")" for r in book)
    upd = ", ".join(f"{c} = excluded.{c}" for c in cols[1:])
    return f"insert into public.solar_prices ({', '.join(cols)}) values\n{vals}\non conflict (key) do update set {upd}, updated_at = now();\n"


# ---- reading listings from a seller's product names (used by fetch_woocommerce.py)
_V = re.compile(r"(\d{2}(?:\.\d)?)\s*v(?:dc)?\b", re.I)
_AH = re.compile(r"(\d{2,3})\s*ah\b", re.I)
_KWH = re.compile(r"(\d{1,2}(?:\.\d{1,2})?)\s*kwh\b", re.I)
_W = re.compile(r"(\d{3})\s*w(?:p)?\b", re.I)
_KW = re.compile(r"(\d{1,2}(?:\.\d)?)\s*kw\b(?!h)", re.I)


def nominal_volts(v: float) -> int | None:
    for n, lo, hi in ((12, 11.5, 13.5), (24, 23, 27), (48, 46, 54)):
        if lo <= v <= hi:
            return n
    return None


def parse_name(name: str, kind: str) -> dict:
    """Best-effort fields from a product name. Missing fields make the listing incomplete (it will not count)."""
    out: dict = {}
    n = name.replace(",", "")
    if kind == "panel":
        m = _W.search(n)
        if m and 300 <= int(m.group(1)) <= 900:
            out["watts"] = int(m.group(1))
        return out
    v = _V.search(n)
    volts = nominal_volts(float(v.group(1))) if v else None
    if volts:
        out["voltage"] = volts
    if kind == "battery":
        low = n.lower()
        out["chemistry"] = "lfp" if ("lifepo" in low or "lfp" in low or "lithium" in low) else "lead" if ("tubular" in low or "lead" in low) else None
        ah = _AH.search(n)
        kwh = _KWH.search(n)
        if kwh:
            out["kwh"] = float(kwh.group(1))
        elif ah and v:
            out["kwh"] = round(float(v.group(1)) * int(ah.group(1)) / 1000, 2)
        if ah:
            out["ah"] = int(ah.group(1))
    if kind == "inverter":
        kw = _KW.search(n)
        if kw:
            out["kw"] = float(kw.group(1))
        out["type"] = "offgrid_hybrid" if re.search(r"off[- ]?grid", n, re.I) and re.search(r"hybrid", n, re.I) else None
    return {k: v for k, v in out.items() if v is not None}


if __name__ == "__main__":
    import argparse

    ap = argparse.ArgumentParser(description="Refresh the solar price book from reviewed listings.")
    ap.add_argument("--book", required=True, help="current book JSON (a list of rows); missing file = empty book")
    ap.add_argument("--listings", nargs="+", required=True, help="listing JSON files")
    ap.add_argument("--write", action="store_true", help="write the new book back to --book")
    ap.add_argument("--sql", help="also write an upsert SQL file")
    a = ap.parse_args()
    try:
        book = json.load(open(a.book))
    except FileNotFoundError:
        book = []
    listings = [l for f in a.listings for l in json.load(open(f))["listings"]]
    new, log = update(book, listings)
    print("\n".join(log) or "no changes")
    if a.write:
        json.dump(new, open(a.book, "w"), indent=1, ensure_ascii=False)
    if a.sql:
        open(a.sql, "w").write(to_sql(new))
