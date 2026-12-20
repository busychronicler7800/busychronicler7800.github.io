#!/usr/bin/env python3
"""
Build real South Korea 3-level administrative dot-matrix engine from official KOSTAT 2018 TopoJSON:
  - Output 1: data/korea_admin/municipalities.json  (250 real Sigungu polygons grouped by 17 Sido)
  - Output 2: data/korea_admin/emd_<sidoCode>.json  (3,504 real Eup/Myeon/Dong polygons grouped by Sigungu)
  - Output 3: js/korea_dot_grid.js                  (Level 1 real-polygon nation grid + 3-level async engine)

Usage:
  python scripts/build_korea_dot_grid.py --src <topo_dir> [--mois <mois_codes.json>]
"""
from __future__ import annotations

import argparse
import json
import math
import pathlib
from typing import Any

KOSTAT_TO_SIDO = {
    "11": ("11", "서울특별시", "서울"),
    "21": ("26", "부산광역시", "부산"),
    "22": ("27", "대구광역시", "대구"),
    "23": ("28", "인천광역시", "인천"),
    "24": ("29", "광주광역시", "광주"),
    "25": ("30", "대전광역시", "대전"),
    "26": ("31", "울산광역시", "울산"),
    "29": ("36", "세종특별자치시", "세종"),
    "31": ("41", "경기도", "경기"),
    "32": ("51", "강원특별자치도", "강원"),
    "33": ("43", "충청북도", "충북"),
    "34": ("44", "충청남도", "충남"),
    "35": ("52", "전북특별자치도", "전북"),
    "36": ("46", "전라남도", "전남"),
    "37": ("47", "경상북도", "경북"),
    "38": ("48", "경상남도", "경남"),
    "39": ("50", "제주특별자치도", "제주"),
}

SIDO_ORDER = [
    "11", "26", "27", "28", "29", "30", "31", "36",
    "41", "51", "43", "44", "52", "46", "47", "48", "50",
]


def decode_arcs(topo: dict[str, Any]) -> list[list[tuple[float, float]]]:
    tf = topo.get("transform")
    sx, sy = tf["scale"] if tf else (1.0, 1.0)
    tx, ty = tf["translate"] if tf else (0.0, 0.0)
    arcs_out: list[list[tuple[float, float]]] = []
    for arc in topo["arcs"]:
        pts: list[tuple[float, float]] = []
        x = y = 0.0
        for p in arc:
            if tf:
                x += p[0]
                y += p[1]
                lng = x * sx + tx
                lat = y * sy + ty
            else:
                lng, lat = float(p[0]), float(p[1])
            pts.append((lat, lng))
        arcs_out.append(pts)
    return arcs_out


def stitch_ring(arc_indices: list[int], arcs: list[list[tuple[float, float]]]) -> list[tuple[float, float]]:
    ring: list[tuple[float, float]] = []
    for idx in arc_indices:
        pts = arcs[idx] if idx >= 0 else list(reversed(arcs[~idx]))
        if not ring:
            ring.extend(pts)
        else:
            ring.extend(pts[1:])
    return ring


def _perp_dist(pt: tuple[float, float], a: tuple[float, float], b: tuple[float, float]) -> float:
    dx = b[1] - a[1]
    dy = b[0] - a[0]
    if dx == 0.0 and dy == 0.0:
        return math.hypot(pt[1] - a[1], pt[0] - a[0])
    t = ((pt[1] - a[1]) * dx + (pt[0] - a[0]) * dy) / (dx * dx + dy * dy)
    t = 0.0 if t < 0.0 else (1.0 if t > 1.0 else t)
    px = a[1] + t * dx
    py = a[0] + t * dy
    return math.hypot(pt[1] - px, pt[0] - py)


def simplify_ring(ring: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(ring) <= 6 or eps <= 0.0:
        return ring
    closed = ring[0] == ring[-1]
    pts = ring[:-1] if closed else ring[:]
    if len(pts) <= 4:
        return ring

    # Iterative Douglas-Peucker
    keep = [False] * len(pts)
    keep[0] = True
    keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        lo, hi = stack.pop()
        if hi <= lo + 1:
            continue
        max_d = -1.0
        max_i = lo
        a, b = pts[lo], pts[hi]
        for i in range(lo + 1, hi):
            d = _perp_dist(pts[i], a, b)
            if d > max_d:
                max_d = d
                max_i = i
        if max_d > eps:
            keep[max_i] = True
            stack.append((lo, max_i))
            stack.append((max_i, hi))
    out = [p for p, k in zip(pts, keep) if k]
    if len(out) < 3:
        return ring[:4]
    if closed:
        out.append(out[0])
    return out


def round_ring(ring: list[tuple[float, float]], digits: int = 4) -> list[list[float]]:
    out: list[list[float]] = []
    for lat, lng in ring:
        pt = [round(lat, digits), round(lng, digits)]
        if not out or out[-1] != pt:
            out.append(pt)
    if len(out) > 2 and out[0] == out[-1]:
        out.pop()
    return out


def ring_bbox_area(ring: list[list[float]]) -> float:
    if len(ring) < 3:
        return 0.0
    lats = [p[0] for p in ring]
    lngs = [p[1] for p in ring]
    return (max(lats) - min(lats)) * (max(lngs) - min(lngs))


def ring_centroid(ring: list[list[float]]) -> tuple[float, float]:
    if not ring:
        return (0.0, 0.0)
    return (
        sum(p[0] for p in ring) / len(ring),
        sum(p[1] for p in ring) / len(ring),
    )


def poly_area_abs(ring: list[list[float]]) -> float:
    n = len(ring)
    if n < 3:
        return 0.0
    s = 0.0
    for i in range(n):
        j = (i + 1) % n
        s += ring[i][1] * ring[j][0] - ring[j][1] * ring[i][0]
    return abs(s) * 0.5


def extract_polygons(geom: dict[str, Any], arcs: list[list[tuple[float, float]]], eps: float, digits: int = 4, min_area: float = 0.0, max_parts: int = 0) -> list[list[list[list[float]]]]:
    """
    Returns list of polygons, each polygon = [outer_ring, hole1, ...], each ring = [[lat, lng], ...].
    """
    gtype = geom.get("type")
    raw_polys: list[list[list[int]]] = []
    if gtype == "Polygon":
        raw_polys = [geom["arcs"]]
    elif gtype == "MultiPolygon":
        raw_polys = geom["arcs"]
    else:
        return []

    parsed: list[tuple[float, list[list[list[float]]]]] = []
    for poly_arcs in raw_polys:
        rings: list[list[list[float]]] = []
        for r_idx, arc_idxs in enumerate(poly_arcs):
            stitched = stitch_ring(arc_idxs, arcs)
            simp = simplify_ring(stitched, eps)
            rr = round_ring(simp, digits)
            if len(rr) >= 3:
                if r_idx > 0 and poly_area_abs(rr) < 1e-6:
                    continue
                rings.append(rr)
        if not rings:
            continue
        area = poly_area_abs(rings[0])
        if min_area > 0.0 and area < min_area and ring_bbox_area(rings[0]) < min_area * 2.5:
            continue
        parsed.append((area, rings))

    if not parsed:
        # Always keep the single largest ring so no tiny island/region vanishes
        best_area = -1.0
        best_rings = None
        for poly_arcs in raw_polys:
            rr = round_ring(stitch_ring(poly_arcs[0], arcs), digits)
            if len(rr) >= 3:
                a = poly_area_abs(rr)
                if a > best_area:
                    best_area = a
                    best_rings = [rr]
        if best_rings:
            parsed.append((best_area, best_rings))

    parsed.sort(key=lambda x: x[0], reverse=True)
    if max_parts > 0 and len(parsed) > max_parts:
        parsed = parsed[:max_parts]
    return [r for _, r in parsed]


def point_in_ring(lat: float, lng: float, ring: list[list[float]]) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        yi, xi = ring[i]
        yj, xj = ring[j]
        if ((yi > lat) != (yj > lat)) and (lng < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def point_in_polygon(lat: float, lng: float, poly: list[list[list[float]]]) -> bool:
    if not poly or not point_in_ring(lat, lng, poly[0]):
        return False
    for hole in poly[1:]:
        if point_in_ring(lat, lng, hole):
            return False
    return True


def compute_polys_bbox(polys: list[list[list[list[float]]]]) -> list[float]:
    la0 = 999.0
    la1 = -999.0
    ln0 = 999.0
    ln1 = -999.0
    for poly in polys:
        for lat, lng in poly[0]:
            if lat < la0: la0 = lat
            if lat > la1: la1 = lat
            if lng < ln0: ln0 = lng
            if lng > ln1: ln1 = lng
    return [round(la0, 4), round(la1, 4), round(ln0, 4), round(ln1, 4)]


def compute_polys_center(polys: list[list[list[list[float]]]]) -> tuple[float, float]:
    best = max(polys, key=lambda p: poly_area_abs(p[0]))
    la, ln = ring_centroid(best[0])
    return (round(la, 4), round(ln, 4))


def normalize_sgg_name(name: str) -> str:
    return name.strip()


def build_all(src_dir: pathlib.Path, repo_dir: pathlib.Path, mois_path: pathlib.Path | None) -> None:
    mois_map: dict[str, str] = {}
    if mois_path and mois_path.exists():
        mois_map = json.loads(mois_path.read_text(encoding="utf-8"))

    # 1) Provinces (for accurate Level 1 real-polygon dot grid)
    prov_topo = json.loads((src_dir / "provinces.json").read_text(encoding="utf-8"))
    prov_arcs = decode_arcs(prov_topo)
    prov_obj = next(iter(prov_topo["objects"].values()))

    sido_polys: dict[str, list[list[list[list[float]]]]] = {}
    sido_bboxes: dict[str, list[float]] = {}
    for g in prov_obj["geometries"]:
        kcode = str(g["properties"]["code"])
        if kcode not in KOSTAT_TO_SIDO:
            continue
        scode, sname, sshort = KOSTAT_TO_SIDO[kcode]
        polys = extract_polygons(g, prov_arcs, eps=0.0025, digits=4, min_area=0.00005, max_parts=24)
        sido_polys[scode] = polys
        sido_bboxes[scode] = compute_polys_bbox(polys)

    # 2) Municipalities (Level 2 real Sigungu polygons)
    mun_topo = json.loads((src_dir / "municipalities.json").read_text(encoding="utf-8"))
    mun_arcs = decode_arcs(mun_topo)
    mun_obj = next(iter(mun_topo["objects"].values()))

    kostat_to_out_sg: dict[str, str] = {}
    used_out_codes: set[str] = set()
    mun_by_sido: dict[str, list[dict[str, Any]]] = {sc: [] for sc in SIDO_ORDER}
    sigungus_catalog: dict[str, list[list[Any]]] = {sc: [] for sc in SIDO_ORDER}

    for g in mun_obj["geometries"]:
        props = g["properties"]
        kcode = str(props["code"])
        kprov = kcode[:2]
        if kprov not in KOSTAT_TO_SIDO:
            continue
        scode = KOSTAT_TO_SIDO[kprov][0]
        name = normalize_sgg_name(str(props["name"]))

        # Preserve existing MOIS code when (sidoCode, name) matches
        cand = mois_map.get(f"{scode}:{name}")
        if cand and cand not in used_out_codes:
            out_code = cand
        else:
            out_code = f"{scode}{kcode[2:]}"
            if out_code in used_out_codes:
                out_code = f"K{kcode}"
        used_out_codes.add(out_code)
        kostat_to_out_sg[kcode] = out_code

        # Keep extra island detail for Ulleungdo/Dokdo/Sinan/Jeju/Geoje/etc.
        eps = 0.0012 if name in ("울릉군", "옹진군") else 0.0032
        max_p = 18 if name in ("신안군", "여수시", "완도군", "진도군", "통영시", "옹진군", "태안군", "인천광역시") else 12
        polys = extract_polygons(g, mun_arcs, eps=eps, digits=4, min_area=0.00004, max_parts=max_p)
        bbox = compute_polys_bbox(polys)
        clat, clng = compute_polys_center(polys)

        mun_by_sido[scode].append({
            "c": out_code,
            "n": name,
            "b": bbox,
            "ct": [clat, clng],
            "p": polys,
        })
        sigungus_catalog[scode].append([out_code, name, clat, clng])

    for sc in SIDO_ORDER:
        mun_by_sido[sc].sort(key=lambda x: x["c"])
        sigungus_catalog[sc].sort(key=lambda x: x[1])

    out_admin_dir = repo_dir / "data" / "korea_admin"
    out_admin_dir.mkdir(parents=True, exist_ok=True)
    mun_path = out_admin_dir / "municipalities.json"
    mun_payload = {"v": "kostat-2018", "sidos": mun_by_sido}
    mun_path.write_text(json.dumps(mun_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # 3) Submunicipalities / Eup-Myeon-Dong (Level 3 real polygons split per Sido)
    emd_topo = json.loads((src_dir / "submunicipalities.json").read_text(encoding="utf-8"))
    emd_arcs = decode_arcs(emd_topo)
    emd_obj = next(iter(emd_topo["objects"].values()))

    emd_by_sido: dict[str, dict[str, list[dict[str, Any]]]] = {sc: {} for sc in SIDO_ORDER}
    emd_total = 0
    for g in emd_obj["geometries"]:
        props = g["properties"]
        kcode = str(props["code"])
        ksg = kcode[:5]
        kprov = kcode[:2]
        if kprov not in KOSTAT_TO_SIDO or ksg not in kostat_to_out_sg:
            continue
        scode = KOSTAT_TO_SIDO[kprov][0]
        sg_code = kostat_to_out_sg[ksg]
        ename = str(props["name"]).strip()
        polys = extract_polygons(g, emd_arcs, eps=0.0014, digits=4, min_area=0.000015, max_parts=8)
        bbox = compute_polys_bbox(polys)
        clat, clng = compute_polys_center(polys)
        emd_by_sido[scode].setdefault(sg_code, []).append({
            "c": f"{sg_code}_{kcode[5:]}",
            "n": ename,
            "b": bbox,
            "ct": [clat, clng],
            "p": polys,
        })
        emd_total += 1

    emd_sizes = {}
    for sc in SIDO_ORDER:
        epath = out_admin_dir / f"emd_{sc}.json"
        epayload = {"v": "kostat-2018", "sido": sc, "sg": emd_by_sido[sc]}
        raw = json.dumps(epayload, ensure_ascii=False, separators=(",", ":"))
        epath.write_text(raw, encoding="utf-8")
        emd_sizes[sc] = len(raw.encode("utf-8"))

    # 4) Build Level 1 isotropic real-polygon nation dot grid
    lat_min, lat_max = 33.08, 38.64
    lng_min, lng_max = 124.55, 131.95
    d_lat = 0.082
    d_lng = 0.101  # isotropic at ~36°N (0.082 / cos(36°) ≈ 0.10136)
    num_rows = int(math.ceil((lat_max - lat_min) / d_lat)) + 1
    num_cols = int(math.ceil((lng_max - lng_min) / d_lng)) + 1

    def find_real_sido(lat: float, lng: float) -> str | None:
        # Check metros/smaller regions first to carve cleanly
        check_order = ["11", "26", "27", "28", "29", "30", "31", "36", "50", "41", "51", "43", "44", "52", "46", "47", "48"]
        for sc in check_order:
            b = sido_bboxes.get(sc)
            if not b or lat < b[0] or lat > b[1] or lng < b[2] or lng > b[3]:
                continue
            for poly in sido_polys[sc]:
                if point_in_polygon(lat, lng, poly):
                    return sc
        return None

    l1_dots: list[list[Any]] = []
    occupied: dict[tuple[int, int], str] = {}
    for r in range(num_rows):
        lat = round(lat_min + r * d_lat, 4)
        for c in range(num_cols):
            lng = round(lng_min + c * d_lng, 4)
            sc = find_real_sido(lat, lng)
            if sc:
                l1_dots.append([r, c, lat, lng, sc])
                occupied[(r, c)] = sc

    # Ensure key small islands (Ulleungdo, Dokdo) are always visible in Level 1
    def ensure_dot(lat_t: float, lng_t: float, sc: str) -> None:
        r = int(round((lat_t - lat_min) / d_lat))
        c = int(round((lng_t - lng_min) / d_lng))
        if (r, c) not in occupied:
            lat_g = round(lat_min + r * d_lat, 4)
            lng_g = round(lng_min + c * d_lng, 4)
            l1_dots.append([r, c, lat_g, lng_g, sc])
            occupied[(r, c)] = sc

    ensure_dot(37.484, 130.905, "47")  # 울릉도
    ensure_dot(37.242, 131.867, "47")  # 독도

    sidos_meta = [
        {"code": KOSTAT_TO_SIDO[k][0], "name": KOSTAT_TO_SIDO[k][1], "short": KOSTAT_TO_SIDO[k][2]}
        for k in ["11", "21", "22", "23", "24", "25", "26", "29", "31", "32", "33", "34", "35", "36", "37", "38", "39"]
    ]

    # Pre-check Level 1 dot count per Sido
    sido_counts: dict[str, int] = {}
    for row in l1_dots:
        sido_counts[row[4]] = sido_counts.get(row[4], 0) + 1

    js_data = {
        "source": "KOSTAT 2018 (southkorea-maps)",
        "latMin": lat_min,
        "latMax": lat_max,
        "lngMin": lng_min,
        "lngMax": lng_max,
        "dLatL1": d_lat,
        "dLngL1": d_lng,
        "numRowsL1": num_rows,
        "numColsL1": num_cols,
        "sidos": sidos_meta,
        "sidoBboxes": sido_bboxes,
        "sigungus": sigungus_catalog,
        "level1Dots": l1_dots,
    }

    js_code = render_korea_dot_grid_js(js_data)
    js_path = repo_dir / "js" / "korea_dot_grid.js"
    js_path.write_text(js_code, encoding="utf-8")

    print(f"Level 1 dots: {len(l1_dots)} | numRows={num_rows}, numCols={num_cols}")
    print(f"Sido counts: {sido_counts}")
    print(f"municipalities.json: {mun_path.stat().st_size / 1024:.1f} KB (250 Sigungu)")
    print(f"emd_*.json total: {sum(emd_sizes.values()) / 1024:.1f} KB ({emd_total} EMD across 17 files)")
    print(f"  max emd file: {max(emd_sizes.items(), key=lambda kv: kv[1])} bytes")
    print(f"js/korea_dot_grid.js: {js_path.stat().st_size / 1024:.1f} KB")


def render_korea_dot_grid_js(data: dict[str, Any]) -> str:
    data_json = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    return f"""// Auto-generated by scripts/build_korea_dot_grid.py
// Real KOSTAT 2018 3-Level Hierarchical South Korea Dot-Matrix Engine (Nation / Sido / Sigungu-EMD)
(function (root) {{
  "use strict";
  const DATA = {data_json};
  const DATA_BASE_URL = "data/korea_admin";

  const SIDO_MAP = new Map(DATA.sidos.map(s => [s.code, s]));
  const SIGUNGU_MAP = new Map();
  Object.keys(DATA.sigungus).forEach(sc => {{
    DATA.sigungus[sc].forEach(([code, name, lat, lng]) => {{
      SIGUNGU_MAP.set(code, {{ code, name, lat, lng, sidoCode: sc }});
    }});
  }});

  // Lazy-loaded real KOSTAT 2018 polygon caches
  let munData = null;        // {{ [sidoCode]: [ {{ c, n, b, ct, p }} ] }}
  let munPromise = null;
  const emdDataBySido = new Map();    // sidoCode -> {{ [sigunguCode]: [ {{ c, n, b, ct, p }} ] }}
  const emdPromiseBySido = new Map();

  // Grid caches
  let l1Cache = null;
  const l2Cache = new Map();
  const l3Cache = new Map();

  function pointInRing(lat, lng, ring) {{
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {{
      const yi = ring[i][0], xi = ring[i][1];
      const yj = ring[j][0], xj = ring[j][1];
      if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi)) {{
        inside = !inside;
      }}
    }}
    return inside;
  }}

  function pointInPolygon(lat, lng, poly) {{
    if (!poly || !poly.length || !pointInRing(lat, lng, poly[0])) return false;
    for (let h = 1; h < poly.length; h++) {{
      if (pointInRing(lat, lng, poly[h])) return false;
    }}
    return true;
  }}

  function inBbox(lat, lng, b, pad) {{
    const p = pad || 0;
    return lat >= b[0] - p && lat <= b[1] + p && lng >= b[2] - p && lng <= b[3] + p;
  }}

  function pointInFeature(lat, lng, feat) {{
    if (!inBbox(lat, lng, feat.b, 0)) return false;
    const polys = feat.p;
    for (let i = 0; i < polys.length; i++) {{
      if (pointInPolygon(lat, lng, polys[i])) return true;
    }}
    return false;
  }}

  function ensureSidoGeometry() {{
    if (munData) return Promise.resolve(munData);
    if (munPromise) return munPromise;
    if (typeof fetch !== "function") return Promise.resolve(null);
    munPromise = fetch(DATA_BASE_URL + "/municipalities.json?v=kostat18")
      .then(r => (r.ok ? r.json() : null))
      .then(j => {{
        if (j && j.sidos) {{
          munData = j.sidos;
          l2Cache.clear();
        }}
        return munData;
      }})
      .catch(() => null)
      .finally(() => {{ munPromise = null; }});
    return munPromise;
  }}

  function ensureEmdGeometry(sidoCode) {{
    if (!sidoCode) return Promise.resolve(null);
    if (emdDataBySido.has(sidoCode)) return Promise.resolve(emdDataBySido.get(sidoCode));
    if (emdPromiseBySido.has(sidoCode)) return emdPromiseBySido.get(sidoCode);
    if (typeof fetch !== "function") return Promise.resolve(null);
    const p = fetch(DATA_BASE_URL + "/emd_" + sidoCode + ".json?v=kostat18")
      .then(r => (r.ok ? r.json() : null))
      .then(j => {{
        if (j && j.sg) {{
          emdDataBySido.set(sidoCode, j.sg);
          // Clear any cached L3 grids for this sido so they rebuild with real EMD polygons
          for (const k of [...l3Cache.keys()]) {{
            if (k.startsWith(sidoCode + "_")) l3Cache.delete(k);
          }}
        }}
        return emdDataBySido.get(sidoCode) || null;
      }})
      .catch(() => null)
      .finally(() => {{ emdPromiseBySido.delete(sidoCode); }});
    emdPromiseBySido.set(sidoCode, p);
    return p;
  }}

  function buildBorders(dots, dotRCMap) {{
    const borders = [];
    const seen = new Set();
    const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    for (let i = 0; i < dots.length; i++) {{
      const d = dots[i];
      for (let k = 0; k < dirs.length; k++) {{
        const nr = d.r + dirs[k][0];
        const nc = d.c + dirs[k][1];
        const nb = dotRCMap.get(nr + "," + nc);
        if (!nb || nb.groupKey === d.groupKey) continue;
        // Boundary segment perpendicular to (nr-d.r, nc-d.c)
        let r1, c1, r2, c2;
        if (dirs[k][0] === 0) {{
          const mc = (d.c + nc) * 0.5;
          r1 = d.r - 0.5; c1 = mc;
          r2 = d.r + 0.5; c2 = mc;
        }} else {{
          const mr = (d.r + nr) * 0.5;
          r1 = mr; c1 = d.c - 0.5;
          r2 = mr; c2 = d.c + 0.5;
        }}
        const key = r1 + "," + c1 + ":" + r2 + "," + c2;
        if (!seen.has(key)) {{
          seen.add(key);
          borders.push([r1, c1, r2, c2]);
        }}
      }}
    }}
    return borders;
  }}

  function nearestInList(lat, lng, list) {{
    let best = null, bestD = Infinity;
    for (let i = 0; i < list.length; i++) {{
      const it = list[i];
      const dLat = lat - it[2];
      const dLng = (lng - it[3]) * 0.809;
      const d = dLat * dLat + dLng * dLng;
      if (d < bestD) {{ bestD = d; best = it; }}
    }}
    return best;
  }}

  function findMunicipality(lat, lng, preferredSido) {{
    if (!munData) return null;
    if (preferredSido && munData[preferredSido]) {{
      const feats = munData[preferredSido];
      for (let i = 0; i < feats.length; i++) {{
        if (pointInFeature(lat, lng, feats[i])) return {{ sidoCode: preferredSido, feat: feats[i] }};
      }}
    }}
    const keys = Object.keys(munData);
    for (let s = 0; s < keys.length; s++) {{
      const sc = keys[s];
      if (sc === preferredSido) continue;
      const b = DATA.sidoBboxes[sc];
      if (b && !inBbox(lat, lng, b, 0.002)) continue;
      const feats = munData[sc];
      for (let i = 0; i < feats.length; i++) {{
        if (pointInFeature(lat, lng, feats[i])) return {{ sidoCode: sc, feat: feats[i] }};
      }}
    }}
    return null;
  }}

  function findEmd(sidoCode, sigunguCode, lat, lng) {{
    const sgMap = emdDataBySido.get(sidoCode);
    if (!sgMap) return null;
    const list = sgMap[sigunguCode];
    if (!list) return null;
    for (let i = 0; i < list.length; i++) {{
      if (pointInFeature(lat, lng, list[i])) return list[i];
    }}
    return null;
  }}

  function getLevel1Grid() {{
    if (l1Cache) return l1Cache;
    const dots = [];
    const dotMap = new Map();
    const dotRCMap = new Map();
    for (let i = 0; i < DATA.level1Dots.length; i++) {{
      const [r, c, lat, lng, sc] = DATA.level1Dots[i];
      const sInfo = SIDO_MAP.get(sc) || {{ name: sc, short: sc }};
      const id = "N_" + r + "_" + c;
      const dot = {{
        id,
        r,
        c,
        lat,
        lng,
        sidoCode: sc,
        sidoName: sInfo.name,
        sidoShort: sInfo.short,
        sigunguCode: "",
        sigunguName: "",
        subzoneName: "",
        groupKey: sc,
        groupLabel: sInfo.name
      }};
      dots.push(dot);
      dotMap.set(id, dot);
      dotRCMap.set(r + "," + c, dot);
    }}
    l1Cache = {{
      level: "nation",
      numRows: DATA.numRowsL1,
      numCols: DATA.numColsL1,
      latMin: DATA.latMin,
      lngMin: DATA.lngMin,
      dLat: DATA.dLatL1,
      dLng: DATA.dLngL1,
      dots,
      dotMap,
      rcMap: dotRCMap,
      borders: buildBorders(dots, dotRCMap),
      isRealGeometry: true
    }};
    return l1Cache;
  }}

  function getLevel2Grid(sidoCode) {{
    if (!sidoCode || !SIDO_MAP.has(sidoCode)) return getLevel1Grid();
    const cacheKey = sidoCode + (munData ? "_real" : "_fb");
    if (l2Cache.has(cacheKey)) return l2Cache.get(cacheKey);
    const sInfo = SIDO_MAP.get(sidoCode);

    // If real municipality polygons are loaded, rasterize exact KOSTAT 2018 boundaries
    if (munData && munData[sidoCode] && munData[sidoCode].length > 0) {{
      const feats = munData[sidoCode];
      let la0 = 999, la1 = -999, ln0 = 999, ln1 = -999;
      for (let i = 0; i < feats.length; i++) {{
        const b = feats[i].b;
        if (b[0] < la0) la0 = b[0];
        if (b[1] > la1) la1 = b[1];
        if (b[2] < ln0) ln0 = b[2];
        if (b[3] > ln1) ln1 = b[3];
      }}
      const spanLat = Math.max(0.12, la1 - la0);
      const spanLng = Math.max(0.14, ln1 - ln0);
      const cosLat = Math.cos(((la0 + la1) * 0.5) * Math.PI / 180);
      // Target ~800-1,100 visible dots with true geographic aspect ratio
      const targetSteps = Math.max(32, Math.min(54, sidoCode === "11" || sidoCode === "29" || sidoCode === "30" ? 36 : 52));
      const physRatio = (spanLng * cosLat) / spanLat;
      let dLat, dLng;
      if (physRatio >= 1.0) {{
        dLng = spanLng / targetSteps;
        dLat = dLng * cosLat;
      }} else {{
        dLat = spanLat / targetSteps;
        dLng = dLat / Math.max(0.5, cosLat);
      }}
      const padLat = dLat * 0.6;
      const padLng = dLng * 0.6;
      const latMin = la0 - padLat;
      const lngMin = ln0 - padLng;
      const numRows = Math.max(8, Math.ceil((la1 + padLat - latMin) / dLat));
      const numCols = Math.max(8, Math.ceil((ln1 + padLng - lngMin) / dLng));

      const dots = [];
      const dotMap = new Map();
      const dotRCMap = new Map();
      const seenSg = new Set();

      for (let r = 0; r < numRows; r++) {{
        const lat = latMin + r * dLat;
        for (let c = 0; c < numCols; c++) {{
          const lng = lngMin + c * dLng;
          let hit = null;
          for (let f = 0; f < feats.length; f++) {{
            if (pointInFeature(lat, lng, feats[f])) {{ hit = feats[f]; break; }}
          }}
          if (!hit) continue;
          const id = "S_" + sidoCode + "_" + r + "_" + c;
          const dot = {{
            id,
            r,
            c,
            lat: Number(lat.toFixed(5)),
            lng: Number(lng.toFixed(5)),
            sidoCode,
            sidoName: sInfo.name,
            sidoShort: sInfo.short,
            sigunguCode: hit.c,
            sigunguName: hit.n,
            subzoneName: "",
            groupKey: hit.c,
            groupLabel: hit.n
          }};
          dots.push(dot);
          dotMap.set(id, dot);
          dotRCMap.set(r + "," + c, dot);
          seenSg.add(hit.c);
        }}
      }}

      // Ensure every Sigungu (including small island counties like 울릉군) gets at least its centroid dot
      for (let f = 0; f < feats.length; f++) {{
        const ft = feats[f];
        if (seenSg.has(ft.c)) continue;
        const r = Math.max(0, Math.min(numRows - 1, Math.round((ft.ct[0] - latMin) / dLat)));
        const c = Math.max(0, Math.min(numCols - 1, Math.round((ft.ct[1] - lngMin) / dLng)));
        const id = "S_" + sidoCode + "_" + r + "_" + c;
        if (!dotMap.has(id)) {{
          const dot = {{
            id, r, c,
            lat: ft.ct[0], lng: ft.ct[1],
            sidoCode, sidoName: sInfo.name, sidoShort: sInfo.short,
            sigunguCode: ft.c, sigunguName: ft.n, subzoneName: "",
            groupKey: ft.c, groupLabel: ft.n
          }};
          dots.push(dot);
          dotMap.set(id, dot);
          dotRCMap.set(r + "," + c, dot);
        }}
      }}

      const gridObj = {{
        level: "sido",
        sidoCode,
        numRows,
        numCols,
        latMin,
        lngMin,
        dLat,
        dLng,
        dots,
        dotMap,
        rcMap: dotRCMap,
        borders: buildBorders(dots, dotRCMap),
        isRealGeometry: true
      }};
      l2Cache.set(cacheKey, gridObj);
      return gridObj;
    }}

    // Lightweight synchronous fallback before municipalities.json finishes loading
    const l1 = getLevel1Grid();
    const l1Dots = l1.dots.filter(d => d.sidoCode === sidoCode);
    const list = DATA.sigungus[sidoCode] || [];
    const rMin = l1Dots.length ? Math.min(...l1Dots.map(d => d.r)) : 0;
    const cMin = l1Dots.length ? Math.min(...l1Dots.map(d => d.c)) : 0;
    const numRows = l1Dots.length ? Math.max(...l1Dots.map(d => d.r)) - rMin + 1 : 10;
    const numCols = l1Dots.length ? Math.max(...l1Dots.map(d => d.c)) - cMin + 1 : 10;
    const dots = [];
    const dotMap = new Map();
    const dotRCMap = new Map();
    for (let i = 0; i < l1Dots.length; i++) {{
      const d = l1Dots[i];
      const near = list.length ? nearestInList(d.lat, d.lng, list) : null;
      const sgCode = near ? near[0] : sidoCode + "000";
      const sgName = near ? near[1] : sInfo.short;
      const dot = {{
        id: "S_" + sidoCode + "_" + (d.r - rMin) + "_" + (d.c - cMin),
        r: d.r - rMin, c: d.c - cMin,
        lat: d.lat, lng: d.lng,
        sidoCode, sidoName: sInfo.name, sidoShort: sInfo.short,
        sigunguCode: sgCode, sigunguName: sgName, subzoneName: "",
        groupKey: sgCode, groupLabel: sgName
      }};
      dots.push(dot);
      dotMap.set(dot.id, dot);
      dotRCMap.set(dot.r + "," + dot.c, dot);
    }}
    const fbGrid = {{
      level: "sido", sidoCode,
      numRows, numCols,
      latMin: DATA.latMin + rMin * DATA.dLatL1,
      lngMin: DATA.lngMin + cMin * DATA.dLngL1,
      dLat: DATA.dLatL1, dLng: DATA.dLngL1,
      dots, dotMap, rcMap: dotRCMap, borders: buildBorders(dots, dotRCMap),
      isRealGeometry: false
    }};
    l2Cache.set(cacheKey, fbGrid);
    return fbGrid;
  }}

  function getLevel3Grid(sidoCode, sigunguCode) {{
    const sgInfo = SIGUNGU_MAP.get(sigunguCode);
    if (!sgInfo) return getLevel2Grid(sidoCode);
    const sc = sidoCode || sgInfo.sidoCode;
    const sInfo = SIDO_MAP.get(sc) || {{ name: sc, short: sc }};
    const emdSgMap = emdDataBySido.get(sc);
    const emdFeats = emdSgMap && emdSgMap[sigunguCode] ? emdSgMap[sigunguCode] : null;
    const munFeat = munData && munData[sc] ? munData[sc].find(f => f.c === sigunguCode) : null;
    const key = sc + "_" + sigunguCode + (emdFeats ? "_real" : (munFeat ? "_mun" : "_fb"));
    if (l3Cache.has(key)) return l3Cache.get(key);

    if ((emdFeats && emdFeats.length > 0) || munFeat) {{
      const srcFeats = (emdFeats && emdFeats.length > 0) ? emdFeats : [munFeat];
      let la0 = 999, la1 = -999, ln0 = 999, ln1 = -999;
      for (let i = 0; i < srcFeats.length; i++) {{
        const b = srcFeats[i].b;
        if (b[0] < la0) la0 = b[0];
        if (b[1] > la1) la1 = b[1];
        if (b[2] < ln0) ln0 = b[2];
        if (b[3] > ln1) ln1 = b[3];
      }}
      const spanLat = Math.max(0.03, la1 - la0);
      const spanLng = Math.max(0.035, ln1 - ln0);
      const cosLat = Math.cos(((la0 + la1) * 0.5) * Math.PI / 180);
      const targetSteps = 38;
      const physRatio = (spanLng * cosLat) / spanLat;
      let dLat, dLng;
      if (physRatio >= 1.0) {{
        dLng = spanLng / targetSteps;
        dLat = dLng * cosLat;
      }} else {{
        dLat = spanLat / targetSteps;
        dLng = dLat / Math.max(0.5, cosLat);
      }}
      const padLat = dLat * 0.65;
      const padLng = dLng * 0.65;
      const latMin = la0 - padLat;
      const lngMin = ln0 - padLng;
      const numRows = Math.max(8, Math.ceil((la1 + padLat - latMin) / dLat));
      const numCols = Math.max(8, Math.ceil((ln1 + padLng - lngMin) / dLng));

      const dots = [];
      const dotMap = new Map();
      const dotRCMap = new Map();
      const seenEmd = new Set();

      for (let r = 0; r < numRows; r++) {{
        const lat = latMin + r * dLat;
        for (let c = 0; c < numCols; c++) {{
          const lng = lngMin + c * dLng;
          let hit = null;
          for (let f = 0; f < srcFeats.length; f++) {{
            if (pointInFeature(lat, lng, srcFeats[f])) {{ hit = srcFeats[f]; break; }}
          }}
          if (!hit) continue;
          const isEmd = Boolean(emdFeats && emdFeats.length > 0);
          const subName = isEmd ? hit.n : "";
          const groupKey = isEmd ? hit.c : sigunguCode;
          const groupLabel = isEmd ? (sgInfo.name + " · " + hit.n) : sgInfo.name;
          const id = "G_" + sigunguCode + "_" + r + "_" + c;
          const dot = {{
            id,
            r,
            c,
            lat: Number(lat.toFixed(5)),
            lng: Number(lng.toFixed(5)),
            sidoCode: sc,
            sidoName: sInfo.name,
            sidoShort: sInfo.short,
            sigunguCode,
            sigunguName: sgInfo.name,
            subzoneName: subName,
            emdCode: isEmd ? hit.c : "",
            groupKey,
            groupLabel
          }};
          dots.push(dot);
          dotMap.set(id, dot);
          dotRCMap.set(r + "," + c, dot);
          seenEmd.add(hit.c);
        }}
      }}

      // Ensure small urban dong polygons always receive at least one centroid dot
      if (emdFeats && emdFeats.length > 0) {{
        for (let f = 0; f < emdFeats.length; f++) {{
          const ft = emdFeats[f];
          if (seenEmd.has(ft.c)) continue;
          const r = Math.max(0, Math.min(numRows - 1, Math.round((ft.ct[0] - latMin) / dLat)));
          const c = Math.max(0, Math.min(numCols - 1, Math.round((ft.ct[1] - lngMin) / dLng)));
          const id = "G_" + sigunguCode + "_" + r + "_" + c;
          if (!dotMap.has(id)) {{
            const dot = {{
              id, r, c,
              lat: ft.ct[0], lng: ft.ct[1],
              sidoCode: sc, sidoName: sInfo.name, sidoShort: sInfo.short,
              sigunguCode, sigunguName: sgInfo.name,
              subzoneName: ft.n, emdCode: ft.c,
              groupKey: ft.c, groupLabel: sgInfo.name + " · " + ft.n
            }};
            dots.push(dot);
            dotMap.set(id, dot);
            dotRCMap.set(r + "," + c, dot);
          }}
        }}
      }}

      const gridObj = {{
        level: "sigungu",
        sidoCode: sc,
        sigunguCode,
        numRows,
        numCols,
        latMin,
        lngMin,
        dLat,
        dLng,
        dots,
        dotMap,
        rcMap: dotRCMap,
        borders: buildBorders(dots, dotRCMap),
        isRealGeometry: Boolean(emdFeats && emdFeats.length > 0)
      }};
      l3Cache.set(key, gridObj);
      return gridObj;
    }}

    // Fallback single-center grid while async EMD fetch is still in flight
    const fbDot = {{
      id: "G_" + sigunguCode + "_0_0",
      r: 0, c: 0,
      lat: sgInfo.lat, lng: sgInfo.lng,
      sidoCode: sc, sidoName: sInfo.name, sidoShort: sInfo.short,
      sigunguCode, sigunguName: sgInfo.name,
      subzoneName: "", groupKey: sigunguCode, groupLabel: sgInfo.name
    }};
    const fbGrid = {{
      level: "sigungu", sidoCode: sc, sigunguCode,
      numRows: 3, numCols: 3,
      latMin: sgInfo.lat - 0.05, lngMin: sgInfo.lng - 0.05, dLat: 0.05, dLng: 0.05,
      dots: [fbDot], dotMap: new Map([[fbDot.id, fbDot]]), rcMap: new Map([["0,0", fbDot]]), borders: [], isRealGeometry: false
    }};
    l3Cache.set(key, fbGrid);
    return fbGrid;
  }}

  function coordToRegion(lat, lng) {{
    const la = Number(lat), ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
    if (la < DATA.latMin - 0.25 || la > DATA.latMax + 0.25 || ln < DATA.lngMin - 0.25 || ln > DATA.lngMax + 0.25) return null;

    // 1) Exact real KOSTAT polygon hit when municipalities.json is loaded
    if (munData) {{
      const hit = findMunicipality(la, ln, null);
      if (hit) {{
        const sInfo = SIDO_MAP.get(hit.sidoCode) || {{ name: hit.sidoCode, short: hit.sidoCode }};
        const emd = findEmd(hit.sidoCode, hit.feat.c, la, ln);
        return {{
          sidoCode: hit.sidoCode,
          sidoName: sInfo.name,
          sidoShort: sInfo.short,
          sigunguCode: hit.feat.c,
          sigunguName: hit.feat.n,
          subzoneName: emd ? emd.n : ""
        }};
      }}
    }}

    // 2) Fallback: nearest Level 1 dot -> nearest Sigungu centroid
    const l1 = getLevel1Grid();
    let bestD = Infinity, bestDot = null;
    for (let i = 0; i < l1.dots.length; i++) {{
      const d = l1.dots[i];
      const dl = la - d.lat;
      const dn = (ln - d.lng) * 0.809;
      const dist = dl * dl + dn * dn;
      if (dist < bestD) {{ bestD = dist; bestDot = d; }}
    }}
    if (!bestDot || bestD > 0.16) return null;
    const list = DATA.sigungus[bestDot.sidoCode] || [];
    const near = list.length ? nearestInList(la, ln, list) : null;
    return {{
      sidoCode: bestDot.sidoCode,
      sidoName: bestDot.sidoName,
      sidoShort: bestDot.sidoShort,
      sigunguCode: near ? near[0] : "",
      sigunguName: near ? near[1] : "",
      subzoneName: ""
    }};
  }}

  function snapPointToGrid(gridObj, lat, lng) {{
    const la = Number(lat), ln = Number(lng);
    if (!gridObj || !Number.isFinite(la) || !Number.isFinite(ln) || gridObj.dots.length === 0) return null;
    const r = Math.round((la - gridObj.latMin) / gridObj.dLat);
    const c = Math.round((ln - gridObj.lngMin) / gridObj.dLng);
    const prefix = gridObj.level === "nation" ? "N_" : (gridObj.level === "sido" ? "S_" + gridObj.sidoCode + "_" : "G_" + gridObj.sigunguCode + "_");
    const exactId = prefix + r + "_" + c;
    if (gridObj.dotMap.has(exactId)) return exactId;

    // Nearest dot within tolerance so coastal/island points always attach cleanly
    let best = null, bestD = Infinity;
    const maxDistSq = Math.pow(Math.max(gridObj.dLat, gridObj.dLng) * 1.9, 2);
    for (let i = 0; i < gridObj.dots.length; i++) {{
      const d = gridObj.dots[i];
      const dl = la - d.lat;
      const dn = (ln - d.lng) * 0.809;
      const dist = dl * dl + dn * dn;
      if (dist < bestD) {{ bestD = dist; best = d; }}
    }}
    return (best && bestD <= maxDistSq) ? best.id : null;
  }}

  function snapToLevelCell(level, lat, lng, sidoCode, sigunguCode) {{
    if (level === "nation") return snapPointToGrid(getLevel1Grid(), lat, lng);
    if (level === "sido") return snapPointToGrid(getLevel2Grid(sidoCode), lat, lng);
    return snapPointToGrid(getLevel3Grid(sidoCode, sigunguCode), lat, lng);
  }}

  function hitsToLevel10(count) {{
    const n = Number(count) || 0;
    if (n <= 0) return 0;
    if (n === 1) return 1;
    if (n === 2) return 2;
    if (n <= 4) return 3;
    if (n <= 7) return 4;
    if (n <= 12) return 5;
    if (n <= 20) return 6;
    if (n <= 35) return 7;
    if (n <= 60) return 8;
    if (n <= 100) return 9;
    return 10;
  }}

  // Legacy KR_r_c compatibility (previous grid used in public_footprint_dots & archives)
  const LEGACY = {{ latMin: 33.05, lngMin: 124.55, dLat: 0.0445, dLng: 0.0555 }};
  function legacyCellIdToCoord(cellId) {{
    const m = /^KR_(\\d+)_(\\d+)$/.exec(String(cellId || ""));
    if (!m) return null;
    const r = Number(m[1]), c = Number(m[2]);
    return {{
      r, c,
      lat: Number((LEGACY.latMin + r * LEGACY.dLat).toFixed(5)),
      lng: Number((LEGACY.lngMin + c * LEGACY.dLng).toFixed(5))
    }};
  }}

  function cellIdToCoord(cellId) {{
    const s = String(cellId || "");
    if (s.startsWith("KR_")) return legacyCellIdToCoord(s);
    const l1 = getLevel1Grid();
    if (l1.dotMap.has(s)) return l1.dotMap.get(s);
    const nm = /^N_(\\d+)_(\\d+)$/.exec(s);
    if (nm) {{
      const r = Number(nm[1]), c = Number(nm[2]);
      return {{ r, c, lat: DATA.latMin + r * DATA.dLatL1, lng: DATA.lngMin + c * DATA.dLngL1 }};
    }}
    return null;
  }}

  function snapToLandCell(lat, lng) {{
    const la = Number(lat), ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
    return snapPointToGrid(getLevel1Grid(), la, ln);
  }}

  function getRegionLabel(lat, lng) {{
    const reg = coordToRegion(lat, lng);
    if (!reg) return "대한민국";
    return reg.subzoneName
      ? (reg.sidoShort + " · " + reg.sigunguName + " · " + reg.subzoneName)
      : (reg.sidoShort + " · " + reg.sigunguName);
  }}

  const _l1 = getLevel1Grid();

  root.KOREA_DOT_GRID = {{
    source: DATA.source,
    sidos: DATA.sidos,
    sigungus: DATA.sigungus,
    sidoMap: SIDO_MAP,
    sigunguMap: SIGUNGU_MAP,
    numRows: _l1.numRows,
    numCols: _l1.numCols,
    dots: _l1.dots,
    landSet: new Set(_l1.dots.map(d => d.id)),
    totalDots: _l1.dots.length,
    ensureSidoGeometry,
    ensureEmdGeometry,
    isSidoGeometryLoaded: () => Boolean(munData),
    isEmdGeometryLoaded: (sc) => emdDataBySido.has(sc),
    getLevel1Grid,
    getLevel2Grid,
    getLevel3Grid,
    coordToRegion,
    snapToLevelCell,
    snapPointToGrid,
    snapToLandCell,
    cellIdToCoord,
    legacyCellIdToCoord,
    getRegionLabel,
    hitsToLevel10
  }};
}})(typeof window !== "undefined" ? window : globalThis);
"""


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", required=True, help="Directory with provinces.json, municipalities.json, submunicipalities.json")
    parser.add_argument("--mois", default=None, help="Optional JSON map of 'sidoCode:name' -> MOIS code")
    parser.add_argument("--repo", default=str(pathlib.Path(__file__).resolve().parent.parent))
    args = parser.parse_args()
    build_all(pathlib.Path(args.src), pathlib.Path(args.repo), pathlib.Path(args.mois) if args.mois else None)


if __name__ == "__main__":
    main()
