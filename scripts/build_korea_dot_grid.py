#!/usr/bin/env python3
"""
Generate a uniform ~3.5 km South Korea land dot-matrix grid (`js/korea_dot_grid.js`).
Uses accurate multi-polygon coastline approximations for the Korean mainland
(south of the DMZ) and major islands (Jeju, Geoje, Ganghwa, Jindo, Namhae,
Wando, Anmyeondo, Yeongjongdo, Ulleungdo, Dokdo).

Usage:
  python scripts/build_korea_dot_grid.py
"""
from __future__ import annotations

import json
from pathlib import Path

# Grid resolution (~4.9 km x ~4.9 km at 36 deg N latitude -> ~4,100 land dots)
LAT_MIN = 33.05
LAT_MAX = 38.68
LNG_MIN = 124.55
LNG_MAX = 131.95
D_LAT = 0.0445
D_LNG = 0.0555

# (lat, lng) vertices in counter-clockwise / closed order
POLYGONS: dict[str, list[tuple[float, float]]] = {
    # South Korea Mainland (starting at Ganghwa/Gimpo border, going south along west coast,
    # east along south coast, north along east coast, west along DMZ)
    "mainland": [
        # DMZ West (Gimpo / Ganghwa strait)
        (37.76, 126.55), (37.70, 126.54), (37.62, 126.56), (37.56, 126.62),
        # Incheon / Siheung / Hwaseong / Asan Bay
        (37.48, 126.61), (37.42, 126.64), (37.34, 126.69), (37.25, 126.68),
        (37.16, 126.62), (37.07, 126.68), (37.01, 126.78), (36.94, 126.82),
        (36.93, 126.70), (36.97, 126.55), (36.95, 126.42),
        # Taean Peninsula (Seosan / Taean)
        (36.88, 126.27), (36.80, 126.14), (36.70, 126.12), (36.60, 126.21),
        (36.53, 126.32), (36.61, 126.38), (36.54, 126.46), (36.44, 126.47),
        # Boryeong / Seocheon / Gunsan (Geum River)
        (36.32, 126.49), (36.18, 126.54), (36.05, 126.66), (35.99, 126.62),
        # Saemangeum / Byeonsan Peninsula / Gochang
        (35.84, 126.52), (35.70, 126.44), (35.61, 126.47), (35.53, 126.44),
        (35.42, 126.38), (35.29, 126.32),
        # Yeonggwang / Muan / Mokpo
        (35.18, 126.32), (35.07, 126.33), (34.96, 126.35), (34.86, 126.36),
        (34.77, 126.39), (34.81, 126.46), (34.70, 126.42),
        # Haenam Peninsula (Ttangkkeut) / Gangjin / Jangheung
        (34.62, 126.32), (34.48, 126.31), (34.36, 126.44), (34.30, 126.53),
        (34.38, 126.62), (34.50, 126.68), (34.56, 126.78), (34.48, 126.86),
        (34.42, 126.94), (34.52, 127.03), (34.62, 127.08),
        # Goheung Peninsula
        (34.52, 127.14), (34.44, 127.25), (34.46, 127.38), (34.58, 127.46),
        (34.72, 127.42), (34.80, 127.48),
        # Suncheon / Yeosu Peninsula / Gwangyang
        (34.74, 127.58), (34.62, 127.66), (34.58, 127.77), (34.72, 127.78),
        (34.86, 127.72), (34.94, 127.66), (34.95, 127.78), (34.88, 127.86),
        # Hadong / Sacheon / Goseong / Tongyeong / Jinhae
        (34.94, 127.98), (35.02, 128.07), (34.94, 128.18), (34.86, 128.26),
        (34.82, 128.40), (34.92, 128.45), (35.05, 128.48), (35.15, 128.58),
        (35.11, 128.72), (35.08, 128.86),
        # Busan (Nakdong / Haeundae / Gijang)
        (35.06, 128.98), (35.10, 129.06), (35.16, 129.18), (35.28, 129.26),
        # Ulsan / Ganjeolgot / Gyeongju
        (35.37, 129.36), (35.50, 129.43), (35.64, 129.47), (35.78, 129.49),
        # Pohang / Yeongil Bay / Homigot
        (35.93, 129.51), (36.06, 129.58), (36.08, 129.46), (36.03, 129.38),
        (36.14, 129.40),
        # Yeongdeok / Uljin / Samcheok
        (36.32, 129.40), (36.50, 129.45), (36.68, 129.47), (36.86, 129.44),
        (37.04, 129.42), (37.22, 129.38), (37.36, 129.26),
        # Donghae / Gangneung / Yangyang / Sokcho / Goseong (DMZ East)
        (37.50, 129.14), (37.65, 129.05), (37.80, 128.92), (37.95, 128.79),
        (38.12, 128.65), (38.28, 128.57), (38.44, 128.48), (38.58, 128.41),
        (38.61, 128.35),
        # DMZ Northern Border (East -> West)
        (38.52, 128.18), (38.40, 128.00), (38.30, 127.85), (38.28, 127.64),
        (38.31, 127.42), (38.30, 127.20), (38.24, 127.02), (38.13, 126.86),
        (38.01, 126.74), (37.91, 126.64), (37.82, 126.59),
    ],
    # Jeju-do
    "jeju": [
        (33.24, 126.25), (33.22, 126.44), (33.23, 126.62), (33.27, 126.80),
        (33.34, 126.92), (33.44, 126.95), (33.52, 126.84), (33.56, 126.64),
        (33.54, 126.46), (33.48, 126.28), (33.38, 126.17), (33.29, 126.18),
    ],
    # Geoje-do
    "geoje": [
        (34.72, 128.56), (34.74, 128.68), (34.84, 128.74), (34.96, 128.71),
        (35.01, 128.63), (34.94, 128.53), (34.82, 128.50),
    ],
    # Namhae-do
    "namhae": [
        (34.72, 127.88), (34.73, 128.00), (34.82, 128.04), (34.91, 127.96),
        (34.89, 127.85), (34.80, 127.83),
    ],
    # Ganghwa-do
    "ganghwa": [
        (37.60, 126.36), (37.61, 126.49), (37.71, 126.52), (37.79, 126.44),
        (37.77, 126.34), (37.68, 126.31),
    ],
    # Yeongjong-do (Incheon Airport)
    "yeongjong": [
        (37.43, 126.38), (37.44, 126.54), (37.50, 126.56), (37.52, 126.42),
    ],
    # Jin-do
    "jindo": [
        (34.37, 126.12), (34.38, 126.26), (34.48, 126.32), (34.55, 126.23),
        (34.51, 126.11),
    ],
    # Wan-do
    "wando": [
        (34.28, 126.64), (34.29, 126.76), (34.38, 126.78), (34.39, 126.66),
    ],
    # Anmyeon-do
    "anmyeon": [
        (36.39, 126.31), (36.40, 126.39), (36.56, 126.37), (36.56, 126.29),
    ],
    # Ulleung-do
    "ulleung": [
        (37.44, 130.82), (37.44, 130.94), (37.54, 130.94), (37.54, 130.82),
    ],
    # Dokdo (single representative dot cluster)
    "dokdo": [
        (37.21, 131.83), (37.21, 131.90), (37.27, 131.90), (37.27, 131.83),
    ],
}


def point_in_poly(lat: float, lng: float, poly: list[tuple[float, float]]) -> bool:
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        yi, xi = poly[i]
        yj, xj = poly[j]
        if ((yi > lat) != (yj > lat)) and (
            lng < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi
        ):
            inside = not inside
        j = i
    return inside


def is_land(lat: float, lng: float) -> bool:
    return any(point_in_poly(lat, lng, poly) for poly in POLYGONS.values())


def main() -> None:
    num_rows = int(round((LAT_MAX - LAT_MIN) / D_LAT)) + 1
    num_cols = int(round((LNG_MAX - LNG_MIN) / D_LNG)) + 1

    rows_rle: list[list] = []
    total_dots = 0

    for r in range(num_rows):
        lat = LAT_MIN + r * D_LAT
        active_cols: list[int] = []
        for c in range(num_cols):
            lng = LNG_MIN + c * D_LNG
            if is_land(lat, lng):
                active_cols.append(c)
        if not active_cols:
            continue
        # Compress contiguous column indices as [start, end] inclusive
        ranges: list[list[int]] = []
        start = prev = active_cols[0]
        for c in active_cols[1:]:
            if c == prev + 1:
                prev = c
            else:
                ranges.append([start, prev])
                start = prev = c
        ranges.append([start, prev])
        rows_rle.append([r, ranges])
        total_dots += len(active_cols)

    # Sanity check key South Korean cities
    land_set: set[tuple[int, int]] = set()
    for r, ranges in rows_rle:
        for s, e in ranges:
            for c in range(s, e + 1):
                land_set.add((r, c))

    test_cities = {
        "Seoul": (37.5665, 126.9780),
        "Incheon": (37.4563, 126.7052),
        "Busan": (35.1796, 129.0756),
        "Jeju": (33.4996, 126.5312),
        "Gangneung": (37.7519, 128.8761),
        "Mokpo": (34.8118, 126.3922),
        "Ulleungdo": (37.4844, 130.9057),
        "Dokdo": (37.2422, 131.8644),
        "Daegu": (35.8714, 128.6014),
        "Gwangju": (35.1595, 126.8526),
        "Daejeon": (36.3504, 127.3845),
    }
    print(f"GRID: rows={num_rows}, cols={num_cols}, total_dots={total_dots}")
    for name, (lat, lng) in test_cities.items():
        r = int(round((lat - LAT_MIN) / D_LAT))
        c = int(round((lng - LNG_MIN) / D_LNG))
        ok = (r, c) in land_set
        if not ok:
            # Check +-1 snap
            snapped = any((r + dr, c + dc) in land_set for dr in (-1, 0, 1) for dc in (-1, 0, 1))
            print(f"  CITY {name:10s}: exact=False snap={snapped} ({r},{c})")
        else:
            print(f"  CITY {name:10s}: exact=True ({r},{c})")

    out_path = Path(__file__).resolve().parent.parent / "js" / "korea_dot_grid.js"
    rows_json = json.dumps(rows_rle, separators=(",", ":"))
    js_content = f"""// Auto-generated by scripts/build_korea_dot_grid.py
// Uniform ~3.5 km South Korea land dot-matrix grid ({total_dots} dots)
(function (root) {{
  "use strict";
  const LAT_MIN = {LAT_MIN};
  const LNG_MIN = {LNG_MIN};
  const D_LAT = {D_LAT};
  const D_LNG = {D_LNG};
  const NUM_ROWS = {num_rows};
  const NUM_COLS = {num_cols};
  const ROWS = {rows_json};

  const LAND_SET = new Set();
  const DOTS = [];
  for (let i = 0; i < ROWS.length; i++) {{
    const r = ROWS[i][0];
    const ranges = ROWS[i][1];
    const lat = Number((LAT_MIN + r * D_LAT).toFixed(5));
    for (let j = 0; j < ranges.length; j++) {{
      const s = ranges[j][0];
      const e = ranges[j][1];
      for (let c = s; c <= e; c++) {{
        const id = "KR_" + r + "_" + c;
        LAND_SET.add(id);
        DOTS.push({{ id, r, c, lat, lng: Number((LNG_MIN + c * D_LNG).toFixed(5)) }});
      }}
    }}
  }}

  function coordToCellId(lat, lng) {{
    const la = Number(lat);
    const ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
    const r = Math.round((la - LAT_MIN) / D_LAT);
    const c = Math.round((ln - LNG_MIN) / D_LNG);
    if (r < 0 || r >= NUM_ROWS || c < 0 || c >= NUM_COLS) return null;
    return "KR_" + r + "_" + c;
  }}

  function cellIdToCoord(cellId) {{
    const m = /^KR_(\\d+)_(\\d+)$/.exec(String(cellId || ""));
    if (!m) return null;
    const r = Number(m[1]);
    const c = Number(m[2]);
    return {{
      r,
      c,
      lat: Number((LAT_MIN + r * D_LAT).toFixed(5)),
      lng: Number((LNG_MIN + c * D_LNG).toFixed(5))
    }};
  }}

  function snapToLandCell(lat, lng) {{
    const la = Number(lat);
    const ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
    if (la < LAT_MIN - D_LAT || la > LAT_MIN + (NUM_ROWS + 1) * D_LAT) return null;
    if (ln < LNG_MIN - D_LNG || ln > LNG_MIN + (NUM_COLS + 1) * D_LNG) return null;
    const r0 = Math.round((la - LAT_MIN) / D_LAT);
    const c0 = Math.round((ln - LNG_MIN) / D_LNG);
    const exactId = "KR_" + r0 + "_" + c0;
    if (LAND_SET.has(exactId)) return exactId;
    let bestId = null;
    let bestDist = Infinity;
    for (let dr = -1; dr <= 1; dr++) {{
      for (let dc = -1; dc <= 1; dc++) {{
        if (dr === 0 && dc === 0) continue;
        const id = "KR_" + (r0 + dr) + "_" + (c0 + dc);
        if (!LAND_SET.has(id)) continue;
        const clat = LAT_MIN + (r0 + dr) * D_LAT;
        const clng = LNG_MIN + (c0 + dc) * D_LNG;
        const d = (la - clat) * (la - clat) + (ln - clng) * (ln - clng);
        if (d < bestDist) {{
          bestDist = d;
          bestId = id;
        }}
      }}
    }}
    return bestId;
  }}

  function getRegionLabel(lat, lng) {{
    const la = Number(lat);
    const ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln)) return "대한민국";
    if (ln >= 130.6) return "울릉·독도";
    if (la <= 33.75) return "제주";
    if (la >= 37.42 && la <= 37.72 && ln >= 126.75 && ln <= 127.20) return "서울·수도권";
    if (la >= 37.25 && ln >= 126.20 && ln <= 127.45) return "인천·경기";
    if (la >= 36.85 && ln >= 126.75 && ln <= 127.85) return "경기";
    if (la >= 36.95 && ln >= 127.60) return "강원";
    if (la >= 35.95 && ln < 127.70) return "충청";
    if (la >= 35.00 && la < 35.65 && ln >= 128.80) return "부산·울산";
    if (ln >= 127.65) return "경상";
    return "전라";
  }}

  root.KOREA_DOT_GRID = {{
    latMin: LAT_MIN,
    lngMin: LNG_MIN,
    dLat: D_LAT,
    dLng: D_LNG,
    numRows: NUM_ROWS,
    numCols: NUM_COLS,
    rows: ROWS,
    dots: DOTS,
    landSet: LAND_SET,
    totalDots: DOTS.length,
    coordToCellId,
    cellIdToCoord,
    snapToLandCell,
    getRegionLabel
  }};
}})(typeof window !== "undefined" ? window : globalThis);
"""
    out_path.write_text(js_content, encoding="utf-8")
    print(f"WROTE {out_path} ({out_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
