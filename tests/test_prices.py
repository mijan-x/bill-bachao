"""Rules for the solar price book (scripts/prices/prices.py)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts" / "prices"))
from prices import counts, key, parse_name, update  # noqa: E402

BAT = dict(kind="battery", brand="X", model="51.2V 100Ah", chemistry="lfp", voltage=48, kwh=5.12, price_tk=90000,
           seller="S", url="https://a/1", in_stock=True, checked_on="2026-12-13")


def test_cheaper_compatible_listing_replaces_price_and_records_source_and_date():
    book, _ = update([], [BAT])
    cheaper = {**BAT, "price_tk": 85000, "url": "https://b/2", "seller": "T", "checked_on": "2026-12-20"}
    new, log = update(book, [cheaper])
    r = new[0]
    assert (r["price_tk"], r["source_url"], r["seller"], r["verified_on"], r["status"]) == (85000, "https://b/2", "T", "2026-12-20", "verified")
    assert log and log[0].startswith("cheaper")


def test_dearer_listing_does_not_replace_and_unverified_keeps_old_price_flagged():
    book, _ = update([], [BAT])
    new, _ = update(book, [{**BAT, "price_tk": 99000, "url": "https://c/3"}])
    assert new[0]["price_tk"] == 90000 and new[0]["status"] == "needs_verification"


def test_cheaper_but_incompatible_out_of_stock_or_incomplete_is_ignored():
    book, _ = update([], [BAT])
    bad = [
        {**BAT, "price_tk": 50000, "voltage": 24},            # different key: not a replacement for the 48 V pack
        {**BAT, "price_tk": 50000, "in_stock": False},
        {**BAT, "price_tk": 50000, "in_stock": None},
        {**BAT, "price_tk": 500},                              # typo-level price
        {k: v for k, v in BAT.items() if k != "kwh"} | {"price_tk": 50000},
    ]
    new, _ = update(book, bad)
    row = next(r for r in new if r["key"] == key(BAT))
    assert row["price_tk"] == 90000 and row["status"] == "needs_verification"
    assert not counts({**BAT, "in_stock": None})[0]


def test_same_offer_seen_again_refreshes_date():
    book, _ = update([], [BAT])
    new, _ = update(book, [{**BAT, "checked_on": "2027-01-05"}])
    assert new[0]["verified_on"] == "2027-01-05" and new[0]["status"] == "verified"


def test_only_offgrid_hybrid_inverters_count():
    inv = dict(kind="inverter", brand="D", model="6kW 48V", voltage=48, kw=6, type="offgrid_hybrid", price_tk=64000,
               seller="S", url="https://i/1", in_stock=True, checked_on="2026-12-13")
    assert counts(inv)[0]
    assert not counts({**inv, "type": "ongrid"})[0]


def test_parse_name_reads_battery_inverter_and_panel_fields():
    assert parse_name("LVTOPSUN 51.2V 100Ah LiFePO4 Battery", "battery") == {"voltage": 48, "chemistry": "lfp", "kwh": 5.12, "ah": 100}
    assert parse_name("Deye 6kW 48V Off-Grid Hybrid Inverter", "inverter") == {"voltage": 48, "kw": 6.0, "type": "offgrid_hybrid"}
    assert parse_name("Astronergy 620W N-type Bifacial", "panel") == {"watts": 620}


def test_lead_acid_packs_follow_their_unit_battery():
    unit = {"key": "battery:lead:12v:2.4kwh", "kind": "battery", "chemistry": "lead", "voltage": 12, "kwh": 2.4, "price_tk": 26000,
            "seller": "S", "source_url": "https://s.example/b", "verified_on": "2026-12-13", "status": "verified"}
    pack = {**unit, "key": "battery:lead:24v:4.8kwh", "voltage": 24, "kwh": 4.8, "price_tk": 52000, "pack_of": 2, "unit_key": unit["key"]}
    listing = {"kind": "battery", "chemistry": "lead", "voltage": 12, "kwh": 2.4, "seller": "S", "brand": "B", "model": "M",
               "url": "https://s.example/b", "price_tk": 27000, "checked_on": "2026-12-14", "in_stock": True}
    book, log = update([unit, pack], [listing])
    got = {r["key"]: r for r in book}
    assert got["battery:lead:24v:4.8kwh"]["price_tk"] == 54000
    assert got["battery:lead:24v:4.8kwh"]["verified_on"] == "2026-12-14"
    assert not any("needs verification" in x for x in log)
    # if the unit can't be verified, the pack is flagged with it
    book, _ = update([unit, pack], [])
    assert {r["key"]: r["status"] for r in book}["battery:lead:24v:4.8kwh"] == "needs_verification"
