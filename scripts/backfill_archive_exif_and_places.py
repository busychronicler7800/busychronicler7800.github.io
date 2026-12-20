#!/usr/bin/env python3
"""
Backfill utility for BUSYCHRONICLER7800:
  1) Inspects existing `archives` image URLs for JPEG EXIF GPS metadata (safe skip when stripped).
  2) Runs 120m high-frequency proximity clustering on Footprints visit coordinates and queries
     free OpenStreetMap Nominatim (`zoom=18`, `extratags=1`, Korean) for place names & features.

Zero external packages, zero hardcoded API keys. Outputs clean JSON summary.

Usage:
  python scripts/backfill_archive_exif_and_places.py --input live_export.json --output enriched_out.json
"""
from __future__ import annotations

import argparse
import json
import math
import struct
import time
import urllib.parse
import urllib.request
from pathlib import Path

USER_AGENT = "BUSYCHRONICLER7800-Backfill/1.0 (https://busychronicler7800.github.io)"


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1 - a)))


def parse_jpeg_exif_gps(data: bytes) -> dict | None:
    if len(data) < 12 or data[:2] != b"\xFF\xD8":
        return None
    pos = 2
    n = len(data)
    while pos + 4 <= n:
        marker = struct.unpack(">H", data[pos : pos + 2])[0]
        pos += 2
        if marker in (0xFFDA, 0xFFD9):
            break
        seg_len = struct.unpack(">H", data[pos : pos + 2])[0]
        if seg_len < 2 or pos + seg_len > n:
            break
        if marker == 0xFFE1 and seg_len >= 16 and data[pos + 2 : pos + 6] == b"Exif":
            ts = pos + 8
            if ts + 8 > n:
                return None
            endian = data[ts : ts + 2]
            if endian == b"II":
                ep = "<"
            elif endian == b"MM":
                ep = ">"
            else:
                return None
            if struct.unpack(ep + "H", data[ts + 2 : ts + 4])[0] != 42:
                return None

            def read_ifd(rel_off: int) -> dict[int, tuple[int, int, int, int]]:
                abs_off = ts + rel_off
                out = {}
                if abs_off + 2 > n:
                    return out
                cnt = struct.unpack(ep + "H", data[abs_off : abs_off + 2])[0]
                for i in range(cnt):
                    eo = abs_off + 2 + i * 12
                    if eo + 12 > n:
                        break
                    tag, typ, count, raw_val = struct.unpack(ep + "HHII", data[eo : eo + 12])
                    out[tag] = (typ, count, raw_val, eo)
                return out

            def read_ascii(rel_off: int, count: int) -> str:
                s = ts + rel_off
                if s + count > n:
                    return ""
                return data[s : s + count].split(b"\x00", 1)[0].decode("ascii", errors="ignore").strip()

            def read_rats(rel_off: int, count: int) -> list[float] | None:
                out = []
                s = ts + rel_off
                for i in range(count):
                    p = s + i * 8
                    if p + 8 > n:
                        return None
                    num, den = struct.unpack(ep + "II", data[p : p + 8])
                    out.append(num / den if den else 0.0)
                return out

            ifd0 = read_ifd(struct.unpack(ep + "I", data[ts + 4 : ts + 8])[0])
            taken_at = None
            if 0x8769 in ifd0:
                exif_ifd = read_ifd(ifd0[0x8769][2])
                dt_entry = exif_ifd.get(0x9003) or exif_ifd.get(0x9004)
                if dt_entry and dt_entry[1] >= 10:
                    raw_dt = read_ascii(dt_entry[2], min(dt_entry[1], 32))
                    if len(raw_dt) >= 19 and raw_dt[4] == ":":
                        taken_at = raw_dt[:10].replace(":", "-") + "T" + raw_dt[11:19]
            if 0x8825 not in ifd0:
                return None
            gps_ifd = read_ifd(ifd0[0x8825][2])
            if 0x0002 not in gps_ifd or 0x0004 not in gps_ifd:
                return None

            def read_ref(entry) -> str:
                if not entry:
                    return ""
                if entry[1] <= 4:
                    return chr(data[entry[3] + 8]).upper()
                return read_ascii(entry[2], entry[1]).upper()[:1]

            lat_ref = read_ref(gps_ifd.get(0x0001)) or "N"
            lng_ref = read_ref(gps_ifd.get(0x0003)) or "E"
            lat_dms = read_rats(gps_ifd[0x0002][2], 3)
            lng_dms = read_rats(gps_ifd[0x0004][2], 3)
            if not lat_dms or not lng_dms:
                return None
            lat = lat_dms[0] + lat_dms[1] / 60.0 + lat_dms[2] / 3600.0
            lng = lng_dms[0] + lng_dms[1] / 60.0 + lng_dms[2] / 3600.0
            if lat_ref == "S":
                lat = -lat
            if lng_ref == "W":
                lng = -lng
            if lat == 0 and lng == 0:
                return None
            return {"lat": round(lat, 5), "lng": round(lng, 5), "taken_at": taken_at}
        pos += seg_len
    return None


def scan_archive_exif(archives: list[dict]) -> dict:
    total = 0
    found = 0
    skipped = 0
    errors = 0
    by_post = []
    for post in archives:
        urls = post.get("image_urls") or []
        extracted = []
        for url in urls:
            total += 1
            try:
                req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Range": "bytes=0-131071"})
                with urllib.request.urlopen(req, timeout=12) as resp:
                    raw = resp.read()
                info = parse_jpeg_exif_gps(raw)
                if info:
                    found += 1
                    extracted.append({**info, "source": "exif"})
                else:
                    skipped += 1
            except Exception:
                errors += 1
                skipped += 1
        by_post.append({"id": post["id"], "title": post.get("title"), "found_count": len(extracted), "locations": extracted})
    return {"total_images": total, "exif_found": found, "skipped_no_exif": skipped, "fetch_errors": errors, "posts": by_post}


def cluster_points(points: list[dict], radius_m: float = 120.0, min_high_freq: int = 3) -> list[dict]:
    clusters: list[dict] = []
    for p in points:
        la, ln, w = float(p["lat"]), float(p["lng"]), int(p.get("cnt", 1))
        hit = None
        for c in clusters:
            if haversine_m(c["lat"], c["lng"], la, ln) <= radius_m:
                hit = c
                break
        if hit:
            nw = hit["weight"] + w
            hit["lat"] = (hit["lat"] * hit["weight"] + la * w) / nw
            hit["lng"] = (hit["lng"] * hit["weight"] + ln * w) / nw
            hit["weight"] = nw
            hit["raw_points"] += 1
        else:
            clusters.append({"lat": la, "lng": ln, "weight": w, "raw_points": 1})

    changed = True
    while changed:
        changed = False
        for i in range(len(clusters)):
            if clusters[i]["weight"] < min_high_freq:
                continue
            for j in range(i + 1, len(clusters)):
                if clusters[j]["weight"] < min_high_freq:
                    continue
                if haversine_m(clusters[i]["lat"], clusters[i]["lng"], clusters[j]["lat"], clusters[j]["lng"]) <= radius_m:
                    nw = clusters[i]["weight"] + clusters[j]["weight"]
                    clusters[i]["lat"] = (clusters[i]["lat"] * clusters[i]["weight"] + clusters[j]["lat"] * clusters[j]["weight"]) / nw
                    clusters[i]["lng"] = (clusters[i]["lng"] * clusters[i]["weight"] + clusters[j]["lng"] * clusters[j]["weight"]) / nw
                    clusters[i]["weight"] = nw
                    clusters[i]["raw_points"] += clusters[j]["raw_points"]
                    del clusters[j]
                    changed = True
                    break
            if changed:
                break
    clusters.sort(key=lambda c: c["weight"], reverse=True)
    for c in clusters:
        c["lat"] = round(c["lat"], 5)
        c["lng"] = round(c["lng"], 5)
    return clusters


def hits_to_lv10(cnt: int) -> int:
    if cnt <= 0:
        return 0
    for thresh, lv in [(1, 1), (2, 2), (4, 3), (7, 4), (12, 5), (20, 6), (35, 7), (60, 8), (100, 9)]:
        if cnt <= thresh:
            return lv
    return 10


def enrich_cluster_nominatim(cluster: dict) -> dict:
    params = urllib.parse.urlencode({
        "format": "jsonv2",
        "lat": cluster["lat"],
        "lon": cluster["lng"],
        "accept-language": "ko",
        "zoom": 18,
        "extratags": 1,
    })
    url = f"https://nominatim.openstreetmap.org/reverse?{params}"
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        addr = data.get("address") or {}
        cat = str(data.get("category") or "").strip()
        typ = str(data.get("type") or "").strip()
        name = (
            data.get("name")
            or addr.get("amenity")
            or addr.get("building")
            or addr.get("neighbourhood")
            or addr.get("suburb")
            or addr.get("town")
            or addr.get("village")
            or addr.get("road")
            or "주요 방문 지점"
        )
        summary = " ".join(
            [p for p in [addr.get("province") or addr.get("city"), addr.get("county") or addr.get("borough") or addr.get("district"), addr.get("town") or addr.get("suburb") or addr.get("village"), addr.get("road")] if p]
        )
        feat_map = {
            "apartments": "주거 · 아파트 단지",
            "residential": "주거 지역",
            "park": "도시공원 · 산책",
            "university": "대학교 · 캠퍼스",
            "college": "대학 · 교육시설",
            "hospital": "병원 · 의료시설",
            "station": "대중교통 · 역",
            "bus_station": "버스터미널",
            "cafe": "카페 · 휴식",
            "restaurant": "음식점 · 상권",
            "commercial": "상업 · 업무지구",
            "retail": "상권 · 리테일",
            "military": "군 관련 · 제한구역",
            "barracks": "군 시설",
            "yes": "건물 · 실내 거점",
        }
        features = feat_map.get(typ) or (f"{cat} · {typ}" if cat and typ else "주요 방문 거점")
        return {
            "place_name": str(name)[:80],
            "place_features": str(features)[:60],
            "address_summary": str(summary or data.get("display_name") or "")[:140],
            "visit_count": cluster["weight"],
            "visit_level": hits_to_lv10(cluster["weight"]),
            "rep_lat": cluster["lat"],
            "rep_lng": cluster["lng"],
            "merged_points": cluster["raw_points"],
            "source": "nominatim",
        }
    except Exception as exc:
        return {
            "place_name": f"주요 거점 ({cluster['lat']:.3f}, {cluster['lng']:.3f})",
            "place_features": "고빈도 방문 거점",
            "address_summary": f"조회 폴백: {type(exc).__name__}",
            "visit_count": cluster["weight"],
            "visit_level": hits_to_lv10(cluster["weight"]),
            "rep_lat": cluster["lat"],
            "rep_lng": cluster["lng"],
            "merged_points": cluster["raw_points"],
            "source": "fallback",
        }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--output", required=True)
    ap.add_argument("--top-n", type=int, default=12)
    args = ap.parse_args()

    payload = json.loads(Path(args.input).read_text(encoding="utf-8"))
    exif_report = scan_archive_exif(payload.get("archives") or [])
    clusters = cluster_points(payload.get("hotspots") or [], radius_m=120.0, min_high_freq=3)

    enriched = []
    for c in clusters[: args.top_n]:
        enriched.append(enrich_cluster_nominatim(c))
        time.sleep(1.1)

    result = {
        "exif_report": exif_report,
        "raw_hotspot_rows": len(payload.get("hotspots") or []),
        "merged_clusters": len(clusters),
        "enriched_places": enriched,
    }
    Path(args.output).write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"EXIF: total={exif_report['total_images']}, found={exif_report['exif_found']}, skipped={exif_report['skipped_no_exif']}")
    print(f"CLUSTERS: raw={result['raw_hotspot_rows']} -> merged_120m={result['merged_clusters']} (enriched top {len(enriched)})")
    for p in enriched:
        print(f"  LV.{p['visit_level']:2d} ({p['visit_count']:3d}회, {p['merged_points']}pts merged) | {p['place_name']} [{p['place_features']}] | {p['address_summary']}")


if __name__ == "__main__":
    main()
