"""
New Business / New Project feasibility engine (Quantora Module 1).

Combines the founder's own inputs with
  * indicative industry benchmarks (clearly labelled as assumptions),
  * live public data where available and permitted:
      - World Bank Open Data API (country macro indicators, no key needed)
      - OpenStreetMap Nominatim + Overpass (nearby businesses of the same type)
and produces financial scenarios, break-even / ROI / payback, a risk register,
an explainable feasibility score and practical recommendations.

Nothing here is presented as verified market fact: every number carries a
source tag — "your input", "benchmark assumption", "live: World Bank (year)",
"live: OpenStreetMap", or "calculated".
"""

from __future__ import annotations

import json
import math
import os
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np

USER_AGENT = "Quantora-Feasibility/2.0 (business research tool)"
HTTP_TIMEOUT = float(os.environ.get("QUANTORA_HTTP_TIMEOUT", "8"))

# Indicative ranges compiled from public industry reports; used only as
# defaults/assumptions and always labelled as such in the output.
BENCHMARKS = {
    "restaurant":   {"label": "Restaurant", "gross_margin": 62, "competition": "high", "growth": 9, "setup_low": 1500000, "setup_high": 5000000, "fixed_share": 0.30, "complexity": "high", "osm": [("amenity", "restaurant"), ("amenity", "fast_food")]},
    "cafe":         {"label": "Café / coffee shop", "gross_margin": 68, "competition": "high", "growth": 10, "setup_low": 800000, "setup_high": 2500000, "fixed_share": 0.30, "complexity": "medium", "osm": [("amenity", "cafe")]},
    "bakery":       {"label": "Bakery / sweets", "gross_margin": 55, "competition": "medium", "growth": 8, "setup_low": 600000, "setup_high": 2000000, "fixed_share": 0.25, "complexity": "medium", "osm": [("shop", "bakery"), ("shop", "confectionery"), ("shop", "pastry")]},
    "food_retail":  {"label": "Specialty food retail (dates, dry fruits, spices…)", "gross_margin": 30, "competition": "medium", "growth": 9, "setup_low": 300000, "setup_high": 1500000, "fixed_share": 0.15, "complexity": "low", "osm": [("shop", "confectionery"), ("shop", "deli"), ("shop", "nuts"), ("shop", "greengrocer"), ("shop", "health_food")]},
    "grocery":      {"label": "Grocery / supermarket", "gross_margin": 22, "competition": "high", "growth": 7, "setup_low": 500000, "setup_high": 3000000, "fixed_share": 0.12, "complexity": "medium", "osm": [("shop", "supermarket"), ("shop", "convenience"), ("shop", "grocery")]},
    "clothing":     {"label": "Clothing / fashion retail", "gross_margin": 50, "competition": "high", "growth": 8, "setup_low": 500000, "setup_high": 2500000, "fixed_share": 0.22, "complexity": "medium", "osm": [("shop", "clothes"), ("shop", "boutique")]},
    "electronics":  {"label": "Electronics / mobile retail", "gross_margin": 18, "competition": "high", "growth": 7, "setup_low": 800000, "setup_high": 4000000, "fixed_share": 0.10, "complexity": "medium", "osm": [("shop", "electronics"), ("shop", "mobile_phone"), ("shop", "computer")]},
    "pharmacy":     {"label": "Pharmacy", "gross_margin": 22, "competition": "medium", "growth": 9, "setup_low": 600000, "setup_high": 2000000, "fixed_share": 0.12, "complexity": "medium", "osm": [("amenity", "pharmacy"), ("shop", "chemist")]},
    "salon":        {"label": "Salon / beauty services", "gross_margin": 65, "competition": "high", "growth": 10, "setup_low": 400000, "setup_high": 2000000, "fixed_share": 0.40, "complexity": "low", "osm": [("shop", "hairdresser"), ("shop", "beauty")]},
    "gym":          {"label": "Gym / fitness studio", "gross_margin": 70, "competition": "medium", "growth": 11, "setup_low": 1500000, "setup_high": 6000000, "fixed_share": 0.55, "complexity": "medium", "osm": [("leisure", "fitness_centre"), ("leisure", "sports_centre")]},
    "ecommerce":    {"label": "E-commerce / D2C brand", "gross_margin": 45, "competition": "high", "growth": 15, "setup_low": 200000, "setup_high": 1500000, "fixed_share": 0.20, "complexity": "medium", "osm": []},
    "saas":         {"label": "Software / SaaS", "gross_margin": 75, "competition": "high", "growth": 18, "setup_low": 500000, "setup_high": 5000000, "fixed_share": 0.60, "complexity": "high", "osm": []},
    "services":     {"label": "Professional services / consulting", "gross_margin": 60, "competition": "medium", "growth": 8, "setup_low": 100000, "setup_high": 800000, "fixed_share": 0.45, "complexity": "low", "osm": [("office", "consulting"), ("office", "company")]},
    "education":    {"label": "Coaching / education", "gross_margin": 60, "competition": "medium", "growth": 10, "setup_low": 200000, "setup_high": 1500000, "fixed_share": 0.45, "complexity": "low", "osm": [("amenity", "college"), ("office", "educational_institution"), ("amenity", "training")]},
    "manufacturing": {"label": "Small-scale manufacturing", "gross_margin": 28, "competition": "medium", "growth": 7, "setup_low": 2000000, "setup_high": 10000000, "fixed_share": 0.20, "complexity": "high", "osm": [("craft", "*"), ("industrial", "*")]},
    "other":        {"label": "Other", "gross_margin": 40, "competition": "medium", "growth": 8, "setup_low": 300000, "setup_high": 2000000, "fixed_share": 0.25, "complexity": "medium", "osm": []},
}
COMPETITION_SCORE = {"low": 80, "medium": 60, "high": 40}
COMPLEXITY_SCORE = {"low": 85, "medium": 65, "high": 45}

WB_INDICATORS = {
    "NY.GDP.MKTP.KD.ZG": ("GDP growth", "%"),
    "FP.CPI.TOTL.ZG": ("Inflation (consumer prices)", "%"),
    "SP.POP.TOTL": ("Population", ""),
    "NY.GDP.PCAP.CD": ("GDP per capita", "US$"),
    "IT.NET.USER.ZS": ("Internet users", "% of population"),
    "SP.URB.TOTL.IN.ZS": ("Urban population", "% of total"),
}
COUNTRY_ISO = {"india": "IND", "united states": "USA", "usa": "USA", "us": "USA", "united kingdom": "GBR", "uk": "GBR",
               "uae": "ARE", "united arab emirates": "ARE", "saudi arabia": "SAU", "pakistan": "PAK", "bangladesh": "BGD",
               "nepal": "NPL", "sri lanka": "LKA", "singapore": "SGP", "malaysia": "MYS", "indonesia": "IDN",
               "canada": "CAN", "australia": "AUS", "germany": "DEU", "france": "FRA", "qatar": "QAT", "oman": "OMN",
               "kuwait": "KWT", "egypt": "EGY", "nigeria": "NGA", "kenya": "KEN", "south africa": "ZAF"}


def _num(v, default=None):
    try:
        if v is None or v == "":
            return default
        x = float(str(v).replace(",", ""))
        return x if math.isfinite(x) else default
    except (TypeError, ValueError):
        return default


def _r(v, nd=0):
    return None if v is None or (isinstance(v, float) and not math.isfinite(v)) else round(float(v), nd)


def _get_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _offline() -> bool:
    return os.environ.get("QUANTORA_OFFLINE") == "1"


# ── Live data: World Bank ─────────────────────────────────────────────────────

def world_bank(country: str) -> dict:
    iso = COUNTRY_ISO.get((country or "").strip().lower())
    if not iso:
        return {"available": False, "reason": f"No World Bank mapping for '{country}'."}
    if _offline():
        return {"available": False, "reason": "Live data disabled (offline mode)."}

    def fetch(code):
        try:
            data = _get_json(f"https://api.worldbank.org/v2/country/{iso}/indicator/{code}?format=json&mrnev=1")
            rec = data[1][0] if isinstance(data, list) and len(data) > 1 and data[1] else None
            if rec and rec.get("value") is not None:
                name, unit = WB_INDICATORS[code]
                return {"indicator": name, "value": rec["value"], "unit": unit, "year": rec.get("date"), "code": code}
        except Exception:
            return None
        return None

    with ThreadPoolExecutor(max_workers=6) as ex:
        rows = [r for r in ex.map(fetch, WB_INDICATORS) if r]
    if not rows:
        return {"available": False, "reason": "World Bank API did not respond."}
    return {"available": True, "country": country, "iso": iso, "indicators": rows,
            "source": "World Bank Open Data (api.worldbank.org) — latest available year per indicator"}


# ── Live data: OpenStreetMap ──────────────────────────────────────────────────

def geocode(place: str):
    if _offline() or not place:
        return None
    try:
        q = urllib.parse.urlencode({"q": place, "format": "json", "limit": 1})
        res = _get_json(f"https://nominatim.openstreetmap.org/search?{q}")
        if res:
            return {"lat": float(res[0]["lat"]), "lon": float(res[0]["lon"]), "display_name": res[0].get("display_name")}
    except Exception:
        return None
    return None


def nearby_businesses(lat: float, lon: float, tags: list[tuple[str, str]], radius_m: int = 3000) -> dict:
    if _offline() or not tags:
        return {"available": False}
    parts = []
    for k, v in tags:
        sel = f'["{k}"]' if v == "*" else f'["{k}"="{v}"]'
        parts.append(f"nwr{sel}(around:{radius_m},{lat},{lon});")
    query = f"[out:json][timeout:8];({''.join(parts)});out center 200;"
    try:
        req = urllib.request.Request("https://overpass-api.de/api/interpreter",
                                     data=urllib.parse.urlencode({"data": query}).encode(),
                                     headers={"User-Agent": USER_AGENT})
        with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception:
        return _nominatim_nearby(lat, lon, tags, radius_m)
    items = []
    for el in data.get("elements", []):
        t = el.get("tags", {})
        la = el.get("lat") or el.get("center", {}).get("lat")
        lo = el.get("lon") or el.get("center", {}).get("lon")
        if la is None:
            continue
        d = _haversine(lat, lon, la, lo)
        items.append({"name": t.get("name") or "(unnamed)", "type": t.get("amenity") or t.get("shop") or t.get("leisure") or t.get("office"),
                      "distance_km": round(d, 2), "brand": t.get("brand"), "cuisine": t.get("cuisine"),
                      "opening_hours": t.get("opening_hours"), "website": t.get("website")})
    return _summarise(items, radius_m, "OpenStreetMap contributors via Overpass API (community data — coverage varies by area)")


def _summarise(items, radius_m, source):
    items.sort(key=lambda x: x["distance_km"])
    return {"available": True, "radius_km": radius_m / 1000, "count": len(items),
            "within_1km": sum(1 for x in items if x["distance_km"] <= 1),
            "nearest": items[:15], "brands": sorted({x["brand"] for x in items if x.get("brand")})[:10], "source": source}


def _nominatim_nearby(lat, lon, tags, radius_m):
    """Fallback when Overpass is unreachable: Nominatim 'special phrase near point'
    search (respects the 1 request/second usage policy)."""
    import time
    seen, items = set(), []
    phrases = [v.replace("_", " ") for _, v in tags if v != "*"][:3]
    for k, ph in enumerate(phrases):
        if k:
            time.sleep(1.05)
        try:
            vb = f"{lon - 0.04},{lat + 0.04},{lon + 0.04},{lat - 0.04}"
            q = urllib.parse.urlencode({"q": ph, "format": "json", "limit": 40, "viewbox": vb, "bounded": 1, "extratags": 1})
            res = _get_json(f"https://nominatim.openstreetmap.org/search?{q}")
        except Exception:
            continue
        for el in res or []:
            oid = el.get("osm_id")
            if oid in seen:
                continue
            seen.add(oid)
            d = _haversine(lat, lon, float(el["lat"]), float(el["lon"]))
            if d * 1000 > radius_m:
                continue
            et = el.get("extratags") or {}
            items.append({"name": el.get("name") or (el.get("display_name") or "").split(",")[0] or "(unnamed)",
                          "type": el.get("type"), "distance_km": round(d, 2), "brand": et.get("brand"),
                          "cuisine": et.get("cuisine"), "opening_hours": et.get("opening_hours"), "website": et.get("website")})
    if not phrases:
        return {"available": False, "reason": "No map category for this business type."}
    return _summarise(items, radius_m, "OpenStreetMap contributors via Nominatim search (community data — coverage varies by area)")


def _haversine(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def location_analysis(locations: list[str], country: str, bench: dict) -> dict:
    locs = [l for l in (locations or []) if l and l.strip()][:3]
    if not locs:
        return {"available": False, "reason": "No location provided."}
    if _offline():
        return {"available": False, "reason": "Live location data disabled (offline mode).", "locations": locs}
    results = []
    for loc in locs:
        place = f"{loc}, {country}" if country and country.lower() not in loc.lower() else loc
        g = geocode(place)
        if not g:
            results.append({"location": loc, "available": False, "reason": "Location could not be found on OpenStreetMap."})
            continue
        nb = nearby_businesses(g["lat"], g["lon"], bench.get("osm", []))
        entry = {"location": loc, "available": True, "lat": g["lat"], "lon": g["lon"], "resolved": g["display_name"], "competitors": nb}
        if nb.get("available"):
            c = nb["count"]
            entry["density_label"] = "Very crowded" if c >= 40 else "Crowded" if c >= 15 else "Moderate" if c >= 5 else "Few competitors"
            entry["density_score"] = int(np.interp(c, [0, 5, 15, 40, 80], [85, 75, 55, 35, 20]))
        results.append(entry)
    scored = [r for r in results if r.get("density_score") is not None]
    best = max(scored, key=lambda r: r["density_score"]) if scored else None
    return {"available": any(r.get("available") for r in results), "locations": results,
            "recommended": best["location"] if best and len(scored) > 1 else None,
            "note": ("Fewer same-type businesses nearby can mean under-served demand — or low demand. "
                     "Validate footfall in person before committing to a site.")}


# ── Core financial model ──────────────────────────────────────────────────────

def _scenarios(price, unit_cost, units_month, fixed_month, setup_cost, budget, ramp_months=6, months=36, growth_pct=8):
    scen = {"conservative": 0.6, "moderate": 1.0, "optimistic": 1.3}
    out = {}
    for name, mult in scen.items():
        monthly = []
        cash = budget - setup_cost
        cum_profit = -setup_cost
        be_month = payback = None
        min_cash = cash
        for m in range(1, months + 1):
            ramp = min(1.0, 0.35 + 0.65 * (m - 1) / max(ramp_months - 1, 1)) if ramp_months > 1 else 1.0
            yearly = (1 + growth_pct / 100 * (0.5 if name == "conservative" else 1.0 if name == "moderate" else 1.3)) ** ((m - 1) // 12)
            units = units_month * mult * ramp * yearly
            rev = units * price
            gp = units * (price - unit_cost)
            profit = gp - fixed_month
            cash += profit
            cum_profit += profit
            min_cash = min(min_cash, cash)
            if be_month is None and profit >= 0:
                be_month = m
            if payback is None and cum_profit >= 0:
                payback = m
            monthly.append({"month": m, "units": _r(units), "revenue": _r(rev), "gross_profit": _r(gp), "profit": _r(profit), "cash": _r(cash)})
        y1 = monthly[:12]
        rev1 = sum(x["revenue"] for x in y1)
        prof1 = sum(x["profit"] for x in y1)
        prof3 = sum(x["profit"] for x in monthly)
        out[name] = {
            "volume_multiplier": mult,
            "year1_revenue": _r(rev1), "year1_profit": _r(prof1),
            "year1_margin_pct": _r(prof1 / rev1 * 100, 1) if rev1 else None,
            "break_even_month": be_month, "payback_month": payback,
            "roi_year1_pct": _r(prof1 / setup_cost * 100, 1) if setup_cost else None,
            "roi_3y_pct": _r(prof3 / setup_cost * 100, 1) if setup_cost else None,
            "lowest_cash": _r(min_cash), "runs_out_of_cash": min_cash < 0,
            "monthly": monthly,
        }
    return out


def evaluate(inp: dict) -> dict:
    btype = (inp.get("business_type") or "other").lower()
    bench = BENCHMARKS.get(btype, BENCHMARKS["other"])
    sources = []

    budget = _num(inp.get("investment_budget"), 0) or 0
    setup = _num(inp.get("setup_cost"))
    setup_src = "your input"
    if setup is None:
        setup = min(budget * 0.7, (bench["setup_low"] + bench["setup_high"]) / 2) if budget else (bench["setup_low"] + bench["setup_high"]) / 2
        setup_src = "benchmark assumption (70% of budget, capped at industry mid-range)"
    rent = _num(inp.get("monthly_rent"), 0) or 0
    salaries = _num(inp.get("monthly_salaries"), 0) or 0
    other_fixed = _num(inp.get("monthly_other_costs"), 0) or 0
    marketing = _num(inp.get("monthly_marketing"), 0) or 0
    fixed = rent + salaries + other_fixed + marketing

    products = [p for p in (inp.get("products") or []) if p and (p.get("name") or "").strip()]
    price = _num(inp.get("avg_price"))
    unit_cost = _num(inp.get("avg_unit_cost"))
    units = _num(inp.get("expected_monthly_units"))
    product_rows = []
    if products:
        tot_units = 0
        tot_rev = tot_cost = 0.0
        for p in products:
            pp = _num(p.get("price"))
            pc = _num(p.get("unit_cost"))
            pu = _num(p.get("monthly_units"), 0) or 0
            if pp is None:
                continue
            pc_src = "your input"
            if pc is None:
                pc = pp * (1 - bench["gross_margin"] / 100)
                pc_src = f"benchmark assumption ({bench['gross_margin']}% gross margin)"
            margin = (pp - pc) / pp * 100 if pp else None
            product_rows.append({"name": p["name"].strip(), "price": _r(pp, 2), "unit_cost": _r(pc, 2), "unit_cost_source": pc_src,
                                 "margin_pct": _r(margin, 1), "markup_pct": _r((pp - pc) / pc * 100, 1) if pc else None,
                                 "monthly_units": _r(pu), "monthly_revenue": _r(pp * pu), "monthly_gross_profit": _r((pp - pc) * pu)})
            tot_units += pu
            tot_rev += pp * pu
            tot_cost += pc * pu
        if tot_units > 0:
            price, unit_cost, units = tot_rev / tot_units, tot_cost / tot_units, tot_units
    if price is None:
        raise ValueError("Enter an average selling price (or at least one product with a price).")
    cost_src = "your input"
    if unit_cost is None:
        unit_cost = price * (1 - bench["gross_margin"] / 100)
        cost_src = f"benchmark assumption ({bench['gross_margin']}% gross margin for {bench['label']})"
    units_src = "your input"
    if not units:
        # assume volume that makes revenue ≈ fixed costs / fixed_share
        units = (fixed / bench["fixed_share"] / price) if fixed else 300
        units_src = "assumption (volume at which fixed costs are a typical share of revenue)"
    if not fixed:
        fixed = units * price * bench["fixed_share"]
        sources.append("Monthly fixed costs not provided — assumed at the industry-typical share of revenue.")

    unit_margin = price - unit_cost
    gm_pct = unit_margin / price * 100 if price else 0
    be_units = fixed / unit_margin if unit_margin > 0 else None
    be_revenue = be_units * price if be_units else None
    scen = _scenarios(price, unit_cost, units, fixed, setup, budget or setup, growth_pct=bench["growth"])
    mod = scen["moderate"]

    # live data in parallel
    country = inp.get("country") or "India"
    locs = inp.get("locations") or ([inp["location"]] if inp.get("location") else [])
    with ThreadPoolExecutor(max_workers=2) as ex:
        f_wb = ex.submit(world_bank, country)
        f_loc = ex.submit(location_analysis, locs, country, bench)
        wb, loc = f_wb.result(), f_loc.result()

    # ── Scores ────────────────────────────────────────────────────────────────
    comps = []

    def add(key, label, score, weight, why, src):
        comps.append({"key": key, "label": label, "score": int(round(np.clip(score, 0, 100))), "weight": weight, "why": why, "source": src})

    gdp = next((x["value"] for x in (wb.get("indicators") or []) if x["code"] == "NY.GDP.MKTP.KD.ZG"), None)
    demand = 50 + (bench["growth"] - 8) * 3 + ((gdp - 4) * 2 if gdp is not None else 0)
    if (inp.get("target_customers") or "").strip():
        demand += 5
    add("demand", "Market demand", demand, 15,
        f"Industry growth assumption ~{bench['growth']}%/yr" + (f"; national GDP growth {gdp:.1f}% (World Bank)." if gdp is not None else "."),
        "benchmark assumption" + (" + live: World Bank" if gdp is not None else ""))
    comp_score = COMPETITION_SCORE[bench["competition"]]
    loc_scores = [l["density_score"] for l in (loc.get("locations") or []) if l.get("density_score") is not None]
    if loc_scores:
        comp_score = 0.4 * comp_score + 0.6 * max(loc_scores)
    n_comp = len([c for c in (inp.get("competitors") or []) if c])
    if (inp.get("differentiation") or "").strip():
        comp_score += 8
    add("competition", "Competitive position", comp_score, 15,
        f"Industry competition is {bench['competition']}" + (f"; {max((l['competitors']['count'] for l in loc['locations'] if l.get('competitors', {}).get('available')), default=0)} similar businesses found nearby (OpenStreetMap)." if loc_scores else ".")
        + (" Clear differentiation stated." if (inp.get("differentiation") or "").strip() else " No differentiation stated yet."),
        "benchmark + live: OpenStreetMap" if loc_scores else "benchmark assumption")
    need = setup + fixed * 6
    adequacy = (budget / need * 100) if need and budget else 50
    add("investment", "Investment adequacy", np.interp(adequacy, [40, 80, 100, 150], [10, 50, 75, 100]), 15,
        f"Budget covers {adequacy:.0f}% of setup cost + 6 months of fixed costs ({_fmt(need)}).", "calculated from your inputs")
    add("profit", "Profit potential", np.interp(mod["year1_margin_pct"] or -50, [-30, 0, 10, 20, 35], [5, 35, 60, 80, 100]), 20,
        f"Moderate scenario: year-1 profit margin {mod['year1_margin_pct']}%, gross margin {gm_pct:.1f}%.", "calculated")
    exp_years = _num(inp.get("experience_years"), 0) or 0
    ops = COMPLEXITY_SCORE[bench["complexity"]] + min(exp_years, 5) * 4
    add("operations", "Operational feasibility", ops, 10,
        f"{bench['label']} has {bench['complexity']} operational complexity; {exp_years:.0f} year(s) of relevant experience.", "benchmark + your input")
    risk_exposure = 100
    if mod["runs_out_of_cash"]:
        risk_exposure -= 45
    if scen["conservative"]["runs_out_of_cash"]:
        risk_exposure -= 20
    if mod["break_even_month"] is None or (mod["break_even_month"] or 99) > 12:
        risk_exposure -= 20
    if (scen["conservative"]["year1_profit"] or 0) < 0:
        risk_exposure -= 15
    add("risk", "Risk exposure", risk_exposure, 15,
        "Lower when the plan runs out of cash or takes over a year to break even.", "calculated")
    payback = mod["payback_month"]
    add("growth", "Growth & payback", np.interp(payback or 60, [6, 12, 24, 36, 60], [100, 85, 65, 40, 15]), 10,
        f"Moderate-case payback in {payback} months." if payback else "Investment not paid back within 3 years in the moderate case.", "calculated")
    tw = sum(c["weight"] for c in comps)
    score = int(round(sum(c["score"] * c["weight"] for c in comps) / tw))
    verdict = ("Strong opportunity" if score >= 75 else "Promising — address the gaps" if score >= 60
               else "Risky — rework the plan" if score >= 45 else "Not viable as planned")

    # ── Risks ─────────────────────────────────────────────────────────────────
    risks = []

    def risk(area, title, level, detail, mitigation):
        risks.append({"area": area, "title": title, "level": level, "detail": detail, "mitigation": mitigation})

    if mod["runs_out_of_cash"]:
        risk("Financial", "Cash runs out before profitability", "high",
             f"In the moderate scenario cash falls to {_fmt(mod['lowest_cash'])}.",
             "Raise more capital, cut setup cost, or start smaller and scale.")
    elif scen["conservative"]["runs_out_of_cash"]:
        pass
    if not mod["runs_out_of_cash"] and scen["conservative"]["runs_out_of_cash"]:
        risk("Financial", "Cash shortfall if sales are slow", "medium",
             f"If sales reach only 60% of plan, cash falls to {_fmt(scen['conservative']['lowest_cash'])}.",
             "Keep a reserve of at least 3 months of fixed costs.")
    if (scen["conservative"]["year1_profit"] or 0) < 0 and not mod["runs_out_of_cash"]:
        risk("Financial", "Losses if sales are slower than planned", "medium",
             f"At 60% of expected volume, year-1 result is {_fmt(scen['conservative']['year1_profit'])}.",
             "Validate demand with pre-orders or a pop-up before committing to full fixed costs.")
    if gm_pct < bench["gross_margin"] * 0.7:
        risk("Financial", "Thin product margins", "high" if gm_pct < 15 else "medium",
             f"Gross margin {gm_pct:.1f}% vs typical {bench['gross_margin']}% for {bench['label']}.",
             "Negotiate supplier prices, buy in bulk, or position at a higher price point.")
    if be_units and units and be_units > units:
        risk("Financial", "Break-even above expected sales", "high",
             f"You need {be_units:,.0f} units/month to break even but expect {units:,.0f}.",
             "Lower fixed costs (smaller premises, fewer staff at launch) or raise price.")
    if bench["competition"] == "high" or (loc_scores and min(loc_scores) < 40):
        risk("Competitive", "Crowded market", "medium",
             "Many similar businesses compete for the same customers.",
             "Differentiate on a niche, quality, convenience or experience — don't compete on price alone.")
    if not (inp.get("differentiation") or "").strip():
        risk("Competitive", "No clear differentiation", "medium",
             "You haven't described why customers would choose you over existing options.",
             "Define a one-line value proposition and test it with 20 target customers.")
    if bench["complexity"] == "high" and exp_years < 2:
        risk("Operational", "Complex operations, limited experience", "medium",
             f"{bench['label']} businesses are operationally demanding.",
             "Hire or partner with an experienced operator; start with a limited range.")
    if rent and units and rent > 0.15 * units * price:
        risk("Operational", "High rent burden", "medium",
             f"Rent is {rent / (units * price) * 100:.0f}% of expected monthly revenue (aim for under 10–15%).",
             "Negotiate rent-free fit-out months or choose a smaller/secondary location.")
    infl = next((x["value"] for x in (wb.get("indicators") or []) if x["code"] == "FP.CPI.TOTL.ZG"), None)
    if infl is not None and infl > 6:
        risk("Market", "High inflation", "medium", f"Consumer inflation {infl:.1f}% (World Bank, latest year) can squeeze margins.",
             "Build price-review clauses and avoid long fixed-price commitments.")
    lvl = {"high": 3, "medium": 2, "low": 1}
    risks.sort(key=lambda r: -lvl[r["level"]])
    risk_score = min(100, sum({"high": 25, "medium": 12, "low": 5}[r["level"]] for r in risks))

    # ── Pricing intelligence ─────────────────────────────────────────────────
    target_gm = bench["gross_margin"]
    rec_price = unit_cost / (1 - target_gm / 100) if target_gm < 100 else price
    strategy = ("Value-based / premium positioning — compete on quality and experience" if bench["competition"] == "high" and (inp.get("differentiation") or "").strip()
                else "Competitive pricing with bundles to lift basket size" if bench["competition"] == "high"
                else "Penetration pricing at launch, then step up once you have repeat customers")
    for p in product_rows:
        p["suggested_price_at_benchmark_margin"] = _r(p["unit_cost"] / (1 - target_gm / 100), 2)
        p["focus"] = "Lead product" if (p["margin_pct"] or 0) >= target_gm else "Review pricing" if (p["margin_pct"] or 0) < target_gm * 0.7 else "Supporting"
    product_rows.sort(key=lambda p: -(p["monthly_gross_profit"] or 0))

    # ── Recommendations ─────────────────────────────────────────────────────
    recs = []
    if product_rows:
        lead = [p["name"] for p in product_rows if p["focus"] == "Lead product"][:3]
        if lead:
            recs.append({"area": "Products", "text": f"Lead with your highest-margin items: {', '.join(lead)}."})
        weak = [p["name"] for p in product_rows if p["focus"] == "Review pricing"]
        if weak:
            recs.append({"area": "Pricing", "text": f"Re-price or re-source: {', '.join(weak[:3])} — margins are well below the {target_gm}% benchmark."})
    recs.append({"area": "Pricing", "text": f"{strategy}. At your unit cost a {target_gm}% margin implies a price of about {_fmt(rec_price)} (you plan {_fmt(price)})."})
    if mod["runs_out_of_cash"] or adequacy < 100:
        recs.append({"area": "Launch", "text": f"Start lean: you need about {_fmt(need)} for setup plus a 6-month cost buffer; your budget is {_fmt(budget)}. Consider a smaller format, shared space, online-first launch, or phased investment."})
    else:
        recs.append({"area": "Launch", "text": "Run a 4–8 week soft launch (pop-up, pre-orders, or limited range) to validate demand before full fit-out."})
    recs.append({"area": "Customers", "text": "Acquire the first 100 customers through local/online communities, referrals and a launch offer; collect contact details to drive repeat purchases."})
    if fixed and units * price and fixed / (units * price) > bench["fixed_share"] + 0.1:
        recs.append({"area": "Costs", "text": f"Fixed costs are {fixed / (units * price) * 100:.0f}% of expected revenue (typical ≈{bench['fixed_share'] * 100:.0f}%). Reduce rent or initial staffing."})
    recs.append({"area": "Differentiation", "text": (inp.get("differentiation") and f"Make your differentiator ('{inp['differentiation'][:80]}') visible in branding, packaging and every listing.") or "Pick one clear differentiator (quality, speed, niche, experience) and build the brand around it."})
    if loc.get("recommended"):
        recs.append({"area": "Location", "text": f"Of the locations compared, '{loc['recommended']}' has the fewest similar businesses nearby — verify footfall there first."})
    for r in risks[:2]:
        recs.append({"area": "Risk", "text": f"Before launch, address '{r['title']}': {r['mitigation']}"})

    strengths = [c for c in comps if c["score"] >= 70]
    improve = sorted([c for c in comps if c["score"] < 60], key=lambda c: c["score"])
    return {
        "inputs_echo": {k: inp.get(k) for k in ("business_name", "business_type", "idea", "country", "location", "investment_budget")},
        "industry": {"key": btype, **{k: v for k, v in bench.items() if k != "osm"},
                     "source": "Quantora indicative benchmarks compiled from public industry ranges — assumptions, verify locally."},
        "feasibility": {"score": score, "verdict": verdict, "components": comps,
                        "strengths": [f"{c['label']}: {c['why']}" for c in strengths],
                        "improve": [f"{c['label']} ({c['score']}/100): {c['why']}" for c in improve],
                        "method": "Weighted average of 7 components (weights shown). Each converts one input, benchmark or live metric into a 0–100 score."},
        "financials": {
            "avg_price": _r(price, 2), "avg_unit_cost": _r(unit_cost, 2), "unit_cost_source": cost_src,
            "gross_margin_pct": _r(gm_pct, 1), "expected_monthly_units": _r(units), "units_source": units_src,
            "monthly_fixed_costs": _r(fixed), "fixed_cost_breakdown": {"rent": rent, "salaries": salaries, "other": other_fixed, "marketing": marketing},
            "setup_cost": _r(setup), "setup_cost_source": setup_src, "investment_budget": _r(budget),
            "break_even_units_per_month": _r(be_units), "break_even_revenue_per_month": _r(be_revenue),
            "expected_monthly_revenue_at_full_ramp": _r(units * price),
            "cash_needed_incl_6m_buffer": _r(need),
            "scenarios": scen,
            "assumptions": [
                "Sales ramp from 35% to 100% of expected volume over the first 6 months.",
                "Conservative = 60% of expected volume, Optimistic = 130%.",
                f"Annual volume growth after year 1 ≈ {bench['growth']}% (industry assumption; halved in conservative case).",
                "Taxes, loan interest and owner salary are not included unless entered as costs.",
            ] + sources,
        },
        "products": product_rows,
        "pricing": {"strategy": strategy, "benchmark_gross_margin_pct": target_gm, "price_at_benchmark_margin": _r(rec_price, 2)},
        "market": {"world_bank": wb, "industry_growth_pct": bench["growth"], "competition_level": bench["competition"],
                   "target_customers": inp.get("target_customers"),
                   "trends_note": "Google Trends has no official public API; search-interest data is not fetched automatically. Check trends.google.com for your product keywords."},
        "location": loc,
        "competitors": {"named": [c for c in (inp.get("competitors") or []) if c],
                        "nearby": [l["competitors"] for l in (loc.get("locations") or []) if l.get("competitors", {}).get("available")],
                        "differentiation": inp.get("differentiation")},
        "risks": {"items": risks, "risk_score": risk_score, "level": "High" if risk_score >= 50 else "Moderate" if risk_score >= 25 else "Low"},
        "recommendations": recs,
        "data_sources": [
            {"name": "Your inputs", "used_for": "prices, costs, volumes, budget"},
            {"name": "Quantora industry benchmarks", "used_for": "default margins, competition, growth (assumptions)"},
        ] + ([{"name": "World Bank Open Data", "used_for": "country macro indicators", "url": "https://data.worldbank.org/"}] if wb.get("available") else [])
          + ([{"name": "OpenStreetMap (Overpass / Nominatim)", "used_for": "nearby businesses of the same type", "url": "https://www.openstreetmap.org/"}] if loc.get("available") else []),
    }


def _fmt(v):
    if v is None:
        return "—"
    a = abs(v)
    s = "-" if v < 0 else ""
    if a >= 1e7:
        return f"{s}{a / 1e7:.2f} Cr"
    if a >= 1e5:
        return f"{s}{a / 1e5:.2f} L"
    return f"{s}{a:,.0f}"
