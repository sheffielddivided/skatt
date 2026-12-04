#!/usr/bin/env python3
"""Flytrafikken: passasjerer på Avinors lufthavner måned for måned siden 2015.

Kilde:
  Avinor, trafikkstatistikk (https://om.avinor.no/om-oss/trafikkstatistikk/).
  Avinor legger ut ett Excel-ark per måned. Skriptet leser lenkene på siden, laster ned
  alle månedsfilene og henter terminalpassasjerer per lufthavn fra arket for måneden
  (ikke «hittil i år»). Filene har hatt to oppsett: norske overskrifter 2015–2019 og
  engelske 2020–. Begge leses ut fra overskriftene.
  Koordinater for lufthavnene er hentet fra OurAirports (public domain) og ligger i skriptet.
Eurostat avia_paoa (passasjerer per lufthavn og måned, rapportert fra Norge):
  Lufthavner Avinor ikke driver, men som har rutetrafikk i dag: Sandefjord Torp og Haugesund.
  For disse brukes Eurostat for hele perioden (også årene Avinor hadde dem med), så hver
  lufthavn har én kilde. Eurostat ligger gjerne en måned eller to etter Avinor.

Skriver data/fly.json. Bruker bare Python-standardbiblioteket (xlsx leses med zipfile).
Nedlastede filer mellomlagres i scripts/.cache/avinor (slettes ikke automatisk), så en ny kjøring
bare henter filer den ikke har fra før.
"""
from __future__ import annotations

import html
import io
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
CACHE = os.path.join(ROOT, "scripts", ".cache", "avinor")
PAGE = "https://om.avinor.no/om-oss/trafikkstatistikk/"
UA = {"User-Agent": "norge-asa-visualisering/1.0"}
EUROSTAT = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/avia_paoa"
# IATA → ICAO for lufthavnene som hentes fra Eurostat
EUROSTAT_AIRPORTS = {"TRF": "ENTO", "HAU": "ENHD"}

MND = {m: i + 1 for i, m in enumerate(
    ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august", "september", "oktober", "november", "desember"])}
MND["septermber"] = 9  # skrivefeil på Avinors side (september 2021)

# Navn, fylke og koordinater (OurAirports). Navnene følger Avinors korte form.
AIRPORTS = {
    "AES": ("Ålesund", "Møre og Romsdal", 62.5625, 6.1197),
    "ALF": ("Alta", "Finnmark", 69.9761, 23.3717),
    "ANX": ("Andøya", "Nordland", 69.2925, 16.1442),
    "BDU": ("Bardufoss", "Troms", 69.0558, 18.5404),
    "BGO": ("Bergen", "Vestland", 60.2934, 5.2181),
    "BJF": ("Båtsfjord", "Finnmark", 70.6005, 29.6914),
    "BNN": ("Brønnøysund", "Nordland", 65.4611, 12.2175),
    "BOO": ("Bodø", "Nordland", 67.2692, 14.3653),
    "BVG": ("Berlevåg", "Finnmark", 70.8714, 29.0342),
    "EVE": ("Harstad/Narvik", "Nordland", 68.4913, 16.6781),
    "FDE": ("Førde", "Vestland", 61.3911, 5.7569),
    "FRO": ("Florø", "Vestland", 61.5836, 5.0247),
    "HAA": ("Hasvik", "Finnmark", 70.4867, 22.1397),
    "HAU": ("Haugesund", "Rogaland", 59.3453, 5.2084),
    "HFT": ("Hammerfest", "Finnmark", 70.6797, 23.6686),
    "HOV": ("Ørsta-Volda", "Møre og Romsdal", 62.1800, 6.0742),
    "HVG": ("Honningsvåg", "Finnmark", 71.0097, 25.9836),
    "KKN": ("Kirkenes", "Finnmark", 69.7258, 29.8913),
    "KRS": ("Kristiansand", "Agder", 58.2042, 8.0854),
    "KSU": ("Kristiansund", "Møre og Romsdal", 63.1118, 7.8245),
    "LKL": ("Lakselv", "Finnmark", 70.0688, 24.9735),
    "LKN": ("Leknes", "Nordland", 68.1525, 13.6094),
    "LYR": ("Svalbard", "Svalbard", 78.2461, 15.4656),
    "MEH": ("Mehamn", "Finnmark", 71.0297, 27.8267),
    "MJF": ("Mosjøen", "Nordland", 65.7840, 13.2149),
    "MOL": ("Molde", "Møre og Romsdal", 62.7447, 7.2625),
    "MQN": ("Mo i Rana", "Nordland", 66.3639, 14.3014),
    "NVK": ("Narvik", "Nordland", 68.4369, 17.3867),
    "OSL": ("Oslo", "Akershus", 60.1939, 11.1004),
    "OSY": ("Namsos", "Trøndelag", 64.4722, 11.5786),
    "RET": ("Røst", "Nordland", 67.5278, 12.1033),
    "RRS": ("Røros", "Trøndelag", 62.5784, 11.3423),
    "RVK": ("Rørvik", "Trøndelag", 64.8383, 11.1461),
    "RYG": ("Rygge", "Østfold", 59.3789, 10.7856),
    "SDN": ("Sandane", "Vestland", 61.8300, 6.1058),
    "SKN": ("Stokmarknes", "Nordland", 68.5788, 15.0334),
    "SOG": ("Sogndal", "Vestland", 61.1561, 7.1378),
    "SOJ": ("Sørkjosen", "Troms", 69.7868, 20.9594),
    "SSJ": ("Sandnessjøen", "Nordland", 65.9568, 12.4689),
    "SVG": ("Stavanger", "Rogaland", 58.8767, 5.6378),
    "SVJ": ("Svolvær", "Nordland", 68.2433, 14.6692),
    "TOS": ("Tromsø", "Troms", 69.6833, 18.9189),
    "TRD": ("Trondheim", "Trøndelag", 63.4578, 10.9240),
    "VAW": ("Vardø", "Finnmark", 70.3554, 31.0449),
    "VDB": ("Fagernes", "Innlandet", 61.0156, 9.2881),
    "VDS": ("Vadsø", "Finnmark", 70.0653, 29.8447),
    "VRY": ("Værøy", "Nordland", 67.6544, 12.7272),
    "FBU": ("Oslo Fornebu", "Akershus", 59.8958, 10.6172),
    "TRF": ("Sandefjord Torp", "Vestfold", 59.1867, 10.2586),
    "SRP": ("Stord", "Vestland", 59.7919, 5.3408),
    "OLA": ("Ørland", "Trøndelag", 63.6989, 9.6040),
    "NTB": ("Notodden", "Telemark", 59.5657, 9.2122),
    "SKE": ("Skien", "Telemark", 59.1850, 9.5669),
    "GLL": ("Gol", "Buskerud", 60.7911, 9.0486),
}


def get(url, tries=4):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if k == tries - 1:
                raise
            print("  feil:", e, "– prøver igjen", file=sys.stderr)
            time.sleep(4 * (k + 1))


# ---------------------------------------------------------------- lenker
def month_links():
    """(år, måned) → url for alle månedsfilene på Avinors side."""
    page = get(PAGE).decode("utf-8", "replace")
    out = {}
    for m in re.finditer(r'<a[^>]*href="([^"]+\.xlsx)"[^>]*>(.*?)</a>', page, re.S):
        href, text = m.group(1), html.unescape(re.sub(r"<[^>]+>", " ", m.group(2))).lower()
        fname = href.rsplit("/", 1)[-1].lower()
        if re.search(r"passasjer|passenger|flybevegelser|movements", fname):
            continue  # årsfiler
        ym = None
        t = re.search(r"(" + "|".join(MND) + r")[\s_-]*(20\d\d)", text) or re.search(r"(" + "|".join(MND) + r")[\s_-]*(20\d\d)", fname)
        if t:
            ym = (int(t.group(2)), MND[t.group(1)])
        else:
            t = re.search(r"(20\d\d)(0[1-9]|1[0-2])_", fname) or re.search(r"(20\d\d)(0[1-9]|1[0-2])_", text)
            if t:
                ym = (int(t.group(1)), int(t.group(2)))
            elif re.match(r"(\d{1,2})\.(20\d\d)\.xlsx", fname):
                a, b = fname.split(".")[:2]
                ym = (int(b), int(a))
        if not ym:
            print("  hopper over lenke uten måned:", href, file=sys.stderr)
            continue
        out[ym] = urllib.parse.urljoin(PAGE, href)
    return out


def fetch(url):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, re.sub(r"[^a-z0-9._-]", "_", urllib.parse.urlparse(url).path.lower()))
    if not os.path.exists(path):
        b = get(url)
        with open(path, "wb") as f:
            f.write(b)
    with open(path, "rb") as f:
        return f.read()


# ---------------------------------------------------------------- minimal xlsx-leser
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
      "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
      "p": "http://schemas.openxmlformats.org/package/2006/relationships"}


def col_index(ref):
    n = 0
    for ch in ref:
        if ch.isalpha():
            n = n * 26 + ord(ch.upper()) - 64
        else:
            break
    return n - 1


class Xlsx:
    def __init__(self, data):
        self.z = zipfile.ZipFile(io.BytesIO(data))
        self.shared = []
        if "xl/sharedStrings.xml" in self.z.namelist():
            for si in ET.fromstring(self.z.read("xl/sharedStrings.xml")).findall("m:si", NS):
                self.shared.append("".join(t.text or "" for t in si.iter("{%s}t" % NS["m"])))
        wb = ET.fromstring(self.z.read("xl/workbook.xml"))
        rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(self.z.read("xl/_rels/workbook.xml.rels")).findall("p:Relationship", NS)}
        self.sheets = {}
        for s in wb.find("m:sheets", NS).findall("m:sheet", NS):
            t = rels[s.get("{%s}id" % NS["r"])]
            t = t.lstrip("/") if t.startswith("/") else "xl/" + t
            self.sheets[s.get("name")] = t

    def rows(self, name):
        root = ET.fromstring(self.z.read(self.sheets[name]))
        out = []
        for row in root.iter("{%s}row" % NS["m"]):
            r = {}
            for c in row.findall("m:c", NS):
                t, v = c.get("t"), c.find("m:v", NS)
                if t == "inlineStr":
                    val = "".join(x.text or "" for x in c.iter("{%s}t" % NS["m"]))
                elif v is None or v.text is None:
                    continue
                elif t == "s":
                    val = self.shared[int(v.text)]
                elif t in ("str", "e"):
                    val = v.text
                elif t == "b":
                    val = v.text == "1"
                else:
                    try:
                        val = float(v.text)
                    except ValueError:
                        val = v.text
                r[col_index(c.get("r"))] = val
            out.append([r.get(i) for i in range(max(r) + 1)] if r else [])
        return out


# ---------------------------------------------------------------- tolking av månedsarket
def num(v):
    if v is None or v == "" or v == "-":
        return 0.0
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).replace(" ", "").replace("\xa0", "").replace(",", "."))
    except ValueError:
        return 0.0


def pick_sheet(names):
    """Arket med passasjerer for måneden (ikke hittil i år). Foretrekker norsk ark i eldre filer."""
    cands = []
    for n in names:
        s = n.lower()
        if not re.search(r"pas|pax", s):
            continue
        if re.search(r"hittil|ytd|yeartodate|year to date|- y|\bår\b", s):
            continue
        cands.append(n)
    if not cands:
        raise ValueError("fant ikke passasjerark i " + ", ".join(names))
    cands.sort(key=lambda n: (0 if re.search(r"måne|monthly|pax", n, re.I) else 1, 0 if "pass" in n.lower() and "passenger" not in n.lower() else 1))
    return cands[0]


def is_iata(v):
    return isinstance(v, str) and re.fullmatch(r"[A-ZÆØÅ]{3}", v.strip() or "") is not None


def parse_month(data):
    x = Xlsx(data)
    sheet = pick_sheet(list(x.sheets))
    rows = x.rows(sheet)
    # Finn IATA-kolonnen og første datarad
    first = next(i for i, r in enumerate(rows) if any(is_iata(c) for c in r) and sum(isinstance(c, (int, float)) for c in r) >= 3)
    ic = next(j for j, c in enumerate(rows[first]) if is_iata(c))
    head = rows[max(0, first - 4):first]
    labels = {}
    for hr in head:
        for j, c in enumerate(hr):
            if isinstance(c, str) and c.strip():
                labels.setdefault(j, []).append(re.sub(r"\s+", " ", c.strip().lower()))
    flat = {j: " | ".join(v) for j, v in labels.items()}
    norsk = any("innland" in v for v in flat.values())
    if norsk:
        def find(pat):
            for j, v in flat.items():
                if re.search(pat, v):
                    return j
            raise ValueError("fant ikke kolonne " + pat)
        cols = {
            "dom": find(r"^sum innland$"),
            "dom_t": find(r"^transfer innland$"),
            "int": find(r"^sum utland$"),
            "int_t": find(r"^transfer utland$"),
            "off": find(r"kommet/ ?reist offshore"),
            "tr": find(r"^transitt$"),
        }
    else:
        # Engelsk oppsett 2020–: Domestic (arr/dep, transfer, sum, change), International (…), Offshore, Terminal, Transit, Total
        top = {j: v for j, v in flat.items()}
        dj = next(j for j, v in top.items() if v.startswith("domestic") or "| domestic" in v or v == "domestic")
        ij = next(j for j, v in top.items() if "international" in v)
        tj = next(j for j, v in top.items() if "transit" in v and j > ij)
        offj = next((j for j, v in top.items() if "offshore" in v and ij < j < tj and "incl" not in v), ij + 4)
        assert dj == ic + 1 and ij == dj + 4, (dj, ij, flat)
        cols = {"dom": dj + 2, "dom_t": dj + 1, "int": ij + 2, "int_t": ij + 1, "off": offj, "tr": tj}
    out = {}
    for r in rows[first:]:
        if len(r) <= ic or not is_iata(r[ic]):
            continue
        code = r[ic].strip()
        g = lambda k: num(r[cols[k]]) if cols[k] < len(r) else 0.0  # noqa: E731
        rec = {k: g(k) for k in cols}
        if code in out:  # samme lufthavn to ganger: behold første
            continue
        out[code] = rec
    if not out:
        raise ValueError("ingen lufthavner i ark " + sheet)
    return out, sheet


# ---------------------------------------------------------------- Eurostat (lufthavner utenfor Avinor)
def eurostat_airport(icao, since):
    """{'YYYY-MM': (innland, utland)} for alle passasjerer (rute + charter)."""
    q = urllib.parse.urlencode([("format", "JSON"), ("lang", "EN"), ("freq", "M"), ("unit", "PAS"), ("tra_meas", "PAS_CRD"),
                                ("schedule", "TOTAL"), ("tra_cov", "TOTAL"), ("tra_cov", "NAT"),
                                ("rep_airp", "NO_" + icao), ("sinceTimePeriod", since)])
    d = json.loads(get(EUROSTAT + "?" + q))
    ids, size = d["id"], d["size"]
    inv = {i: {v: k for k, v in d["dimension"][i]["category"]["index"].items()} for i in ids}
    vals = {}
    for k, v in d["value"].items():
        k, pos = int(k), {}
        for i, n in zip(reversed(ids), reversed(size)):
            pos[i] = inv[i][k % n]
            k //= n
        vals.setdefault(pos["time"], {})[pos["tra_cov"]] = v
    out = {}
    for t, r in vals.items():
        if "TOTAL" in r:
            nat = r.get("NAT", 0) or 0
            out[t] = (nat, max(0, r["TOTAL"] - nat))
    return out


def add_eurostat(ap, months, old):
    for iata, icao in EUROSTAT_AIRPORTS.items():
        try:
            ser = eurostat_airport(icao, months[0])
        except Exception as e:  # noqa: BLE001
            if old and iata in old.get("airports", {}) and old["airports"][iata].get("src") == "eurostat":
                print(f"  Eurostat feilet for {iata} ({e}) – bruker forrige tall", file=sys.stderr)
                prev = old["airports"][iata]
                pm = old["months"]
                ser = {m: (prev["dom"][i], prev["int"][i]) for i, m in enumerate(pm) if prev["dom"][i] is not None}
            else:
                print(f"  Eurostat feilet for {iata} ({e}) – hopper over", file=sys.stderr)
                continue
        if not ser:
            continue
        name, fylke, lat, lon = AIRPORTS[iata]
        rec = {"name": name, "fylke": fylke, "lat": lat, "lon": lon, "src": "eurostat"}
        rec["dom"] = [round(ser[m][0]) if m in ser else None for m in months]
        rec["int"] = [round(ser[m][1]) if m in ser else None for m in months]
        rec["off"] = [0 if m in ser else None for m in months]
        for k in ("tr", "dom_t", "int_t"):
            rec[k] = [None] * len(months)
        last = max(ser)
        print(f"  {name} fra Eurostat: {min(ser)}–{last}")
        ap[iata] = rec


# ---------------------------------------------------------------- bygg
def main():
    links = month_links()
    print(f"Fant {len(links)} månedsfiler ({min(links)[0]}–{max(links)[0]})")
    months = sorted(links)
    parsed = {}
    for ym in months:
        try:
            parsed[ym], sheet = parse_month(fetch(links[ym]))
        except Exception as e:  # noqa: BLE001
            print(f"  {ym[0]}-{ym[1]:02d}: kunne ikke lese ({e})", file=sys.stderr)
            continue
    if not parsed:
        sys.exit("Ingen måneder lest")
    # Sammenhengende månedsrekke fra første til siste
    y0, m0 = min(parsed)
    y1, m1 = max(parsed)
    series = []
    y, m = y0, m0
    while (y, m) <= (y1, m1):
        series.append((y, m))
        m += 1
        if m == 13:
            y, m = y + 1, 1
    missing = [f"{y}-{m:02d}" for (y, m) in series if (y, m) not in parsed]
    if missing:
        print("  mangler:", ", ".join(missing), file=sys.stderr)
    codes = sorted({c for p in parsed.values() for c in p})
    unknown = [c for c in codes if c not in AIRPORTS]
    if unknown:
        print("  ukjente koder (uten koordinater):", unknown, file=sys.stderr)
    keys = ["dom", "int", "off", "tr", "dom_t", "int_t"]
    ap = {}
    for c in codes:
        rec = {k: [] for k in keys}
        for ym in series:
            p = parsed.get(ym)
            v = p.get(c) if p else None
            for k in keys:
                rec[k].append(None if p is None else (round(v[k]) if v else 0))
        tot = sum((a or 0) + (b or 0) + (o or 0) for a, b, o in zip(rec["dom"], rec["int"], rec["off"]))
        if tot <= 0:
            continue
        name, fylke, lat, lon = AIRPORTS.get(c, (c, "", None, None))
        ap[c] = {"name": name, "fylke": fylke, "lat": lat, "lon": lon, **rec}
    old = None
    try:
        with open(os.path.join(DATA, "fly.json"), encoding="utf-8") as f:
            old = json.load(f)
    except (OSError, ValueError):
        pass
    mlist = [f"{y}-{m:02d}" for (y, m) in series]
    add_eurostat(ap, mlist, old)
    out = {
        "updated": time.strftime("%Y-%m-%d"),
        "start": f"{y0}-{m0:02d}",
        "months": [f"{y}-{m:02d}" for (y, m) in series],
        "missing": missing,
        "airports": ap,
        "source": PAGE,
        "eurostat": EUROSTAT,
    }
    os.makedirs(DATA, exist_ok=True)
    with open(os.path.join(DATA, "fly.json"), "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    last = series[-1]
    tot = sum(sum((a[k][-1] or 0) for k in ("dom", "int", "off")) for a in ap.values())
    print(f"Skrev data/fly.json: {len(ap)} lufthavner, {len(series)} måneder, {last[0]}-{last[1]:02d}: {tot:,.0f} passasjerer")


if __name__ == "__main__":
    main()
