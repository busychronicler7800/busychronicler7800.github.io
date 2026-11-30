import argparse
import json
import os
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from urllib.parse import quote, urljoin

import requests
import yfinance as yf
from google import genai
from google.genai import types

KST = timezone(timedelta(hours=9))
SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"].strip()
GEMINI_API_KEY = os.environ["GEMINI_API_KEY"].strip()
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-4-hydrogen")
GITHUB_TOKEN = os.environ.get("GITHUB_TOKEN", "")
GITHUB_REPO = os.environ.get("GITHUB_REPOSITORY", "busychronicler7800/busychronicler7800.github.io")

if SUPABASE_KEY.startswith("sb_publishable_"):
    raise RuntimeError(
        "SUPABASE_SERVICE_ROLE_KEY에 공개용 키(sb_publishable_...)가 들어가 있습니다. "
        "Supabase Project Settings > API Keys의 Secret key(sb_secret_... 또는 service_role JWT)로 교체해 주세요."
    )

SB_HEADERS = {
    "apikey": SUPABASE_KEY,
    "Content-Type": "application/json",
}
if SUPABASE_KEY.startswith("eyJ"):
    SB_HEADERS["Authorization"] = f"Bearer {SUPABASE_KEY}"

WEEKDAYS_KO = ["월", "화", "수", "목", "금", "토", "일"]

WMO_WEATHER_KO = {
    0: "맑음", 1: "대체로 맑음", 2: "구름 조금", 3: "흐림",
    45: "안개", 48: "서리 안개", 51: "약한 이슬비", 53: "이슬비", 55: "강한 이슬비",
    61: "약한 비", 63: "비", 65: "강한 비", 71: "약한 눈", 73: "눈", 75: "강한 눈",
    80: "약한 소나기", 81: "소나기", 82: "강한 소나기", 95: "뇌우",
}

METNO_SYMBOL_KO = {
    "clearsky": "맑음",
    "fair": "대체로 맑음",
    "partlycloudy": "구름 조금",
    "cloudy": "흐림",
    "fog": "안개",
    "lightrain": "약한 비",
    "rain": "비",
    "heavyrain": "강한 비",
    "lightrainshowers": "약한 소나기",
    "rainshowers": "소나기",
    "lightsnow": "약한 눈",
    "snow": "눈",
    "sleet": "진눈깨비",
}

BASE_MORNING_PROPERTIES = {
    "headline": {"type": "STRING"},
    "dev_strategy": {"type": "STRING"},
    "macro_comment": {"type": "STRING"},
    "holding_comments": {
        "type": "ARRAY",
        "items": {
            "type": "OBJECT",
            "properties": {
                "ticker": {"type": "STRING"},
                "comment": {"type": "STRING"},
            },
            "required": ["ticker", "comment"],
        },
    },
    "risk_checkpoints": {"type": "STRING"},
    "news_brief": {"type": "STRING"},
    "weather_tip": {"type": "STRING"},
}

MORNING_SCHEMA_REGULAR = {
    "type": "OBJECT",
    "properties": BASE_MORNING_PROPERTIES,
    "required": list(BASE_MORNING_PROPERTIES.keys()),
}

EXHIBITION_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "exhibitions": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "title": {"type": "STRING"},
                    "venue": {"type": "STRING"},
                    "region": {"type": "STRING"},
                    "period": {"type": "STRING"},
                    "category": {"type": "STRING"},
                    "artist_or_theme": {"type": "STRING"},
                    "characteristics": {"type": "STRING"},
                    "highlight": {"type": "STRING"},
                    "info_url": {"type": "STRING"},
                    "youtube_query": {"type": "STRING"},
                },
                "required": [
                    "title",
                    "venue",
                    "region",
                    "period",
                    "category",
                    "artist_or_theme",
                    "characteristics",
                    "highlight",
                    "info_url",
                    "youtube_query",
                ],
            },
        }
    },
    "required": ["exhibitions"],
}

REVIEW_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "headline": {"type": "STRING"},
        "achievements": {"type": "STRING"},
        "insights": {"type": "STRING"},
        "next_priorities": {"type": "STRING"},
    },
    "required": ["headline", "achievements", "insights", "next_priorities"],
}

WORKLOG_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "title": {"type": "STRING"},
        "tools": {"type": "ARRAY", "items": {"type": "STRING"}},
        "completed_summary": {"type": "STRING"},
        "active_pipelines": {"type": "STRING"},
        "problem_analysis": {"type": "STRING"},
    },
    "required": [
        "title",
        "tools",
        "completed_summary",
        "active_pipelines",
        "problem_analysis",
    ],
}

DEFAULT_ROADMAP_CONTEXT = """[프로젝트 현재 기반 및 예정 로드맵]
- 완료 기반: busychronicler7800.github.io(커스텀 도메인 미보유) 5개 모듈 분리, PC·모바일 간 Supabase DB 읽음 동기화(날짜 단일 키 YYYY-MM-DD)·점멸 알림 점, cron-job.org 정시 트리거 + GitHub Actions + Gemini 4 Hydrogen 무료 자동 적재 파이프라인(생성 모델 표시·3중 날씨 폴백·심야 작업 이월 반영), 키움증권 REST API 잔고 자동 동기화(오라클 클라우드 오사카 고정 IP Self-Hosted Runner로 국내 ISA·미국 위탁 계좌 매일 06:20 KST portfolio_holdings 자동 갱신).
- 다음 예정 작업:
  1) 06. FOOTPRINTS Google Places API (New) 연동 및 사진 EXIF 매칭.
  2) 공개 탭 UI/UX 고도화(로그인 모달 분리, 아카이브 검색·링크 공유).
- 궁극적 목표 (모든 리포트에서 지속 발전 방향 제시):
  동일한 리포트 1본을 [리포트 자동 제작 → 웹사이트 자동 게시(가독성 고도화) → 아이폰/아이패드 앱 푸시 알림(클릭 시 바로 리포트 열람)]으로 단일 통합하는 파이프라인 구축."""


def sb_select(table: str, params: dict) -> list:
    r = requests.get(f"{SUPABASE_URL}/rest/v1/{table}", headers=SB_HEADERS, params=params, timeout=20)
    if not r.ok:
        raise RuntimeError(f"Supabase SELECT failed [{table}] ({r.status_code}): {r.text}")
    return r.json()


def sb_upsert(table: str, conflict_col: str, payload: dict) -> None:
    headers = {**SB_HEADERS, "Prefer": "resolution=merge-duplicates,return=minimal"}
    r = requests.post(
        f"{SUPABASE_URL}/rest/v1/{table}",
        headers=headers,
        params={"on_conflict": conflict_col},
        json=payload,
        timeout=20,
    )
    if not r.ok:
        raise RuntimeError(f"Supabase UPSERT failed [{table}] ({r.status_code}): {r.text}")


def fetch_recent_github_commits(limit: int = 6) -> list:
    headers = {"Accept": "application/vnd.github+json"}
    if GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"
    try:
        r = requests.get(
            f"https://api.github.com/repos/{GITHUB_REPO}/commits",
            headers=headers,
            params={"per_page": limit},
            timeout=20,
        )
        if r.status_code != 200:
            return []
        entries = []
        for item in r.json():
            msg = item.get("commit", {}).get("message", "").splitlines()[0]
            ts_raw = item.get("commit", {}).get("author", {}).get("date", "")
            if not ts_raw:
                continue
            dt_kst = datetime.fromisoformat(ts_raw.replace("Z", "+00:00")).astimezone(KST)
            entries.append(f"- [{dt_kst.strftime('%m/%d %H:%M')}] {msg}")
        return entries
    except Exception as e:
        print(f"[WARN] recent github commits fetch failed: {e}")
        return []


def build_recent_work_context(include_commits: bool = True) -> str:
    sections = []

    try:
        logs = sb_select(
            "work_logs",
            {
                "select": "log_date,title,status_type,completed_summary",
                "order": "log_date.desc",
                "limit": 2,
            },
        )
        if logs:
            lines = []
            for log in logs:
                summary = (log.get("completed_summary") or "").strip().replace("\r\n", " ").replace("\n", " ")
                summary = re.sub(r"\s+", " ", summary)
                if len(summary) > 150:
                    summary = summary[:150] + "..."
                lines.append(f"- [{log.get('log_date')}] {log.get('title')} ({log.get('status_type')}): {summary}")
            sections.append("[최근 작업 일지 (최우선 최신 사실)]\n" + "\n".join(lines))
    except Exception as e:
        print(f"[WARN] recent work_logs fetch failed: {e}")

    if include_commits:
        recent_commits = fetch_recent_github_commits(limit=6)
        if recent_commits:
            sections.append("[최근 GitHub 커밋]\n" + "\n".join(recent_commits))

    if sections:
        sections.append("[우선순위] 최근 작업 일지·커밋에 완료된 기능은 report_config보다 우선해 완료 상태로 서술하라.")

    return "\n\n".join(sections)


def build_dynamic_context(include_recent_activity: bool = True) -> str:
    base_context = DEFAULT_ROADMAP_CONTEXT
    try:
        rows = sb_select(
            "report_config",
            {"select": "roadmap_context,extra_instructions", "id": "eq.1", "limit": 1},
        )
        if rows:
            roadmap = (rows[0].get("roadmap_context") or "").strip() or DEFAULT_ROADMAP_CONTEXT
            extra = (rows[0].get("extra_instructions") or "").strip()
            print("[OK] Loaded report_config from Supabase")
            base_context = f"{roadmap}\n\n[추가 지침]\n{extra}" if extra else roadmap
    except Exception as e:
        print(f"[WARN] report_config fetch failed, using default: {e}")

    recent_work = build_recent_work_context(include_commits=include_recent_activity)
    return f"{base_context}\n\n{recent_work}" if recent_work else base_context


def build_portfolio_sync_status(holdings_rows: list, now_kst: datetime) -> dict:
    latest_dt = None
    for row in holdings_rows:
        ts_raw = row.get("updated_at")
        if not ts_raw:
            continue
        try:
            dt = datetime.fromisoformat(str(ts_raw).replace("Z", "+00:00")).astimezone(KST)
            if latest_dt is None or dt > latest_dt:
                latest_dt = dt
        except Exception:
            continue

    if latest_dt is None:
        return {
            "is_fresh": False,
            "label": "Supabase 저장 잔고(동기화 시각 미확인)",
            "notice": "※ 안내: 포트폴리오 동기화 시각이 확인되지 않아 마지막 저장 잔고 × 최신 종가·환율 기준으로 산출되었습니다.",
        }

    age_hours = (now_kst - latest_dt).total_seconds() / 3600.0
    ts_str = latest_dt.strftime("%Y-%m-%d %H:%M KST")

    if age_hours <= 36:
        return {
            "is_fresh": True,
            "label": f"키움증권 REST API 자동 동기화 실계좌 잔고 ({ts_str})",
            "notice": f"※ 기준: 키움증권 REST API 자동 동기화 실계좌 잔고({ts_str}) × 최신 종가·환율 자동 산출 기준입니다.",
        }

    return {
        "is_fresh": False,
        "label": f"키움증권 마지막 동기화 잔고 ({ts_str}, 약 {int(age_hours)}시간 전)",
        "notice": f"※ 안내: 키움증권 API 마지막 동기화({ts_str}) 이후 {int(age_hours)}시간 경과 — 마지막 동기화 잔고 × 최신 종가·환율 기준입니다.",
    }


def fetch_quote(symbol: str) -> dict:
    try:
        hist = yf.Ticker(symbol).history(period="5d")
        closes = hist["Close"].dropna()
        if len(closes) == 0:
            return {"price": None, "change_pct": 0.0, "date": ""}
        last_price = float(closes.iloc[-1])
        prev_price = float(closes.iloc[-2]) if len(closes) >= 2 else last_price
        change_pct = ((last_price - prev_price) / prev_price * 100.0) if prev_price else 0.0
        last_date = str(closes.index[-1])[:10]
        return {"price": round(last_price, 2), "change_pct": round(change_pct, 2), "date": last_date}
    except Exception as e:
        print(f"[WARN] quote fetch failed for {symbol}: {e}")
        return {"price": None, "change_pct": 0.0, "date": ""}


def fetch_pyeongtaek_weather() -> dict:
    today_str = datetime.now(KST).strftime("%Y-%m-%d")

    for attempt in range(1, 3):
        try:
            r = requests.get(
                "https://api.open-meteo.com/v1/forecast",
                params={
                    "latitude": 36.9921,
                    "longitude": 127.1129,
                    "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
                    "timezone": "Asia/Seoul",
                    "forecast_days": 1,
                },
                headers={"User-Agent": "busychronicler7800.github.io/1.0"},
                timeout=15,
            )
            r.raise_for_status()
            daily = r.json().get("daily", {})
            min_c = daily.get("temperature_2m_min", [None])[0]
            max_c = daily.get("temperature_2m_max", [None])[0]
            if min_c is not None and max_c is not None:
                code = int(daily.get("weather_code", [0])[0])
                rain_pct = daily.get("precipitation_probability_max", [0])[0]
                print(f"[OK] Weather fetched from Open-Meteo: {min_c}C ~ {max_c}C")
                return {
                    "source": "Open-Meteo",
                    "desc": WMO_WEATHER_KO.get(code, f"날씨코드 {code}"),
                    "min_c": round(float(min_c), 1),
                    "max_c": round(float(max_c), 1),
                    "diurnal_range_c": round(float(max_c) - float(min_c), 1),
                    "rain_pct": rain_pct,
                }
        except Exception as e:
            print(f"[WARN] Open-Meteo attempt {attempt} failed: {e}")
            if attempt == 1:
                time.sleep(2)

    try:
        r = requests.get(
            "https://api.met.no/weatherapi/locationforecast/2.0/compact",
            params={"lat": 36.9921, "lon": 127.1129},
            headers={"User-Agent": "busychronicler7800.github.io/1.0 (https://busychronicler7800.github.io)"},
            timeout=15,
        )
        r.raise_for_status()
        series = r.json().get("properties", {}).get("timeseries", [])
        temps = []
        max_precip_mm = 0.0
        symbol_code = ""
        for entry in series[:30]:
            ts = entry.get("time", "")
            dt_kst = datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone(KST)
            if dt_kst.strftime("%Y-%m-%d") != today_str and len(temps) >= 6:
                continue
            inst = entry.get("data", {}).get("instant", {}).get("details", {})
            if "air_temperature" in inst:
                temps.append(float(inst["air_temperature"]))
            next_block = entry.get("data", {}).get("next_6_hours") or entry.get("data", {}).get("next_1_hours") or {}
            precip = next_block.get("details", {}).get("precipitation_amount")
            if precip is not None:
                max_precip_mm = max(max_precip_mm, float(precip))
            if not symbol_code:
                symbol_code = next_block.get("summary", {}).get("symbol_code", "")
        if temps:
            min_c, max_c = round(min(temps), 1), round(max(temps), 1)
            base_sym = symbol_code.split("_")[0]
            desc = METNO_SYMBOL_KO.get(base_sym, "구름 조금")
            rain_pct = 70 if max_precip_mm >= 1.0 else (30 if max_precip_mm > 0 else 10)
            print(f"[OK] Weather fetched from MET Norway: {min_c}C ~ {max_c}C")
            return {
                "source": "MET Norway",
                "desc": desc,
                "min_c": min_c,
                "max_c": max_c,
                "diurnal_range_c": round(max_c - min_c, 1),
                "rain_pct": rain_pct,
            }
    except Exception as e:
        print(f"[WARN] MET Norway failed: {e}")

    try:
        r = requests.get(
            "https://wttr.in/Pyeongtaek",
            params={"format": "j1"},
            headers={"User-Agent": "curl/8.0"},
            timeout=15,
        )
        r.raise_for_status()
        day = r.json().get("weather", [{}])[0]
        min_c = float(day["mintempC"])
        max_c = float(day["maxtempC"])
        hourly = day.get("hourly", [])
        rain_pct = max([int(h.get("chanceofrain", 0)) for h in hourly], default=0)
        desc_en = (hourly[4].get("weatherDesc", [{}])[0].get("value", "") if len(hourly) > 4 else "")
        print(f"[OK] Weather fetched from wttr.in: {min_c}C ~ {max_c}C")
        return {
            "source": "wttr.in",
            "desc": desc_en or "예보 수신 완료",
            "min_c": round(min_c, 1),
            "max_c": round(max_c, 1),
            "diurnal_range_c": round(max_c - min_c, 1),
            "rain_pct": rain_pct,
        }
    except Exception as e:
        print(f"[WARN] wttr.in failed: {e}")

    return {"source": "NONE", "desc": "조회 실패", "min_c": None, "max_c": None, "diurnal_range_c": None, "rain_pct": None}


def clean_rss_title(title: str) -> str:
    return re.sub(r"\s+-\s+[^-]+$", "", title).strip()


def fetch_google_news_rss(query: str, limit: int = 4) -> list:
    url = f"https://news.google.com/rss/search?q={quote(query)}&hl=ko&gl=KR&ceid=KR:ko"
    try:
        r = requests.get(url, timeout=15, headers={"User-Agent": "Mozilla/5.0"})
        r.raise_for_status()
        root = ET.fromstring(r.content)
        items = []
        for item in root.findall(".//item")[:limit]:
            raw_title = (item.findtext("title") or "").strip()
            title = clean_rss_title(raw_title)
            if title:
                items.append(f"- {title}")
        return items
    except Exception as e:
        print(f"[WARN] RSS fetch failed for '{query}': {e}")
        return []


# =========================================================
# EXHIBITION CURATION & MEDIA ENRICHMENT (OG IMAGE + YOUTUBE)
# =========================================================
def fetch_og_image_from_url(url: str) -> str:
    if not url or not url.startswith("http"):
        return ""
    if "news.google.com" in url:
        return ""
    try:
        r = requests.get(
            url,
            timeout=8,
            allow_redirects=True,
            headers={
                "User-Agent": (
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
                ),
                "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8",
            },
        )
        if not r.ok or "text/html" not in (r.headers.get("Content-Type") or "").lower():
            return ""
        html_head = r.text[:40000]
        patterns = [
            r'<meta[^>]+property=["\']og:image(?::secure_url)?["\'][^>]+content=["\']([^"\']+)["\']',
            r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image(?::secure_url)?["\']',
            r'<meta[^>]+name=["\']twitter:image["\'][^>]+content=["\']([^"\']+)["\']',
            r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+name=["\']twitter:image["\']',
        ]
        for pat in patterns:
            m = re.search(pat, html_head, re.IGNORECASE)
            if m:
                raw_img = m.group(1).strip()
                resolved = urljoin(r.url, raw_img)
                low = resolved.lower()
                if resolved.startswith("https://") and not any(
                    bad in low for bad in ("favicon", "logo_default", "noimage", "blank.", "spacer.")
                ):
                    return resolved
    except Exception as e:
        print(f"[WARN] og:image fetch failed for {url}: {e}")
    return ""


def fetch_youtube_video_for_query(query: str) -> dict:
    if not query or not query.strip():
        return {}
    try:
        r = requests.get(
            f"https://www.youtube.com/results?search_query={quote(query.strip())}",
            timeout=10,
            headers={
                "User-Agent": (
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
                ),
                "Accept-Language": "ko-KR,ko;q=0.9",
            },
        )
        if not r.ok:
            return {}
        m = re.search(r'"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"', r.text)
        if not m:
            m = re.search(r'"videoId":"([A-Za-z0-9_-]{11})"', r.text)
        if m:
            vid = m.group(1)
            return {
                "url": f"https://www.youtube.com/watch?v={vid}",
                "thumb": f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg",
            }
    except Exception as e:
        print(f"[WARN] YouTube search failed for '{query}': {e}")
    return {}


def fetch_live_exhibitions_with_search(today_str: str) -> str:
    try:
        client = genai.Client(
            api_key=GEMINI_API_KEY,
            http_options=types.HttpOptions(timeout=90_000),
        )
    except Exception:
        client = genai.Client(api_key=GEMINI_API_KEY)

    search_prompt = (
        f"오늘 날짜({today_str}) 기준으로 현재 서울 및 수도권에서 실제 진행 중이거나 최근 개막한 "
        f"주목할 만한 미술관·갤러리 기획전 5개를 조사해줘. "
        f"(현대미술, 미디어아트, 설치미술, 사진전, 건축·디자인, 미니멀리즘 전시 우대 — "
        f"국립현대미술관, 리움미술관, 서울시립미술관, 일민미술관, 피크닉, DDP, 예술의전당, 호암미술관, 그라운드시소 등 포함). "
        f"단순 미술관 소개가 아니라 반드시 실제 전시명, 참여 작가/주제, 정확한 전시 기간, 장소, 전시의 시각적·큐레이션 특성, 공식 안내 링크를 정리해줘."
    )

    candidates = []
    for m in [GEMINI_MODEL, "gemini-3.8-flash", "gemini-3.6-flash"]:
        if m and m not in candidates:
            candidates.append(m)

    for model_name in candidates:
        try:
            print(f"[INFO] Searching live exhibitions with Google Search grounding ({model_name})...")
            resp = client.models.generate_content(
                model=model_name,
                contents=search_prompt,
                config=types.GenerateContentConfig(
                    tools=[types.Tool(google_search=types.GoogleSearch())],
                    max_output_tokens=4096,
                ),
            )
            text = (resp.text or "").strip()
            urls = []
            try:
                cands = getattr(resp, "candidates", None) or []
                if cands:
                    gm = getattr(cands[0], "grounding_metadata", None)
                    chunks = getattr(gm, "grounding_chunks", None) or []
                    for ch in chunks:
                        web = getattr(ch, "web", None)
                        uri = getattr(web, "uri", None) if web else None
                        title = getattr(web, "title", None) if web else ""
                        if uri and uri.startswith("http"):
                            urls.append(f"- {title}: {uri}")
            except Exception:
                pass

            if text:
                print(f"[OK] Live exhibition search succeeded ({model_name}, {len(urls)} sources)")
                source_block = "\n\n[검색 출처 URL]\n" + "\n".join(urls[:12]) if urls else ""
                return text + source_block
        except Exception as e:
            print(f"[WARN] Live exhibition search failed on {model_name}: {e}")

    # Fallback: multi-query Google News RSS
    print("[INFO] Falling back to multi-query exhibition RSS...")
    rss_lines = []
    rss_lines.extend(fetch_google_news_rss("서울 미술관 기획전 개막 전시회 when:14d", limit=5))
    rss_lines.extend(fetch_google_news_rss("서울 미디어아트 현대미술 사진전 전시 추천 when:21d", limit=5))
    rss_lines.extend(fetch_google_news_rss("국립현대미술관 리움미술관 서울시립미술관 예술의전당 전시 when:21d", limit=5))
    return "\n".join(rss_lines) if rss_lines else "(수집된 전시 소식 없음)"


def generate_exhibition_picks(today_str: str, weekday_ko: str) -> str:
    raw_research = fetch_live_exhibitions_with_search(today_str)

    prompt = f"""너는 현대미술·미디어아트·미니멀리즘에 조예가 깊은 서울 전시 큐레이터다.
기준 날짜: {today_str} ({weekday_ko})

아래 실시간 전시 조사 자료를 바탕으로, 현재 서울·수도권에서 관람할 가치가 높은 **실제 전시 4편**을 엄선해 JSON으로 정리하라.

[실시간 전시 조사 자료]
{raw_research}

[작성 규칙]
1. 단순 미술관 상설/공간 소개("리움미술관 상설전", "서울시립미술관 기획전" 같은 추상적 표현)는 절대 금지한다. 반드시 **구체적인 전시명** 중심으로 선정하라.
2. 각 전시는 아래 필드를 충실하고 구체적으로 채워라:
   - title: 정확한 전시 제목
   - venue: 전시장 이름 (예: 국립현대미술관 서울관)
   - region: 세부 지역 (예: 서울 종로구 삼청동)
   - period: 전시 기간 (자료에 명시된 기간, 불확실하면 "진행 중 (방문 전 일정 확인)")
   - category: 장르 (예: 미디어아트·설치 / 현대미술 / 사진·아카이브 / 건축·디자인)
   - artist_or_theme: 주요 참여 작가 및 전시의 핵심 주제 1~2문장
   - characteristics: 작품 매체, 공간 연출 방식, 시각적·사운드적 특성 등 전시만의 고유한 매력 2문장
   - highlight: 관람 동선·포인트 및 디지털 아카이브/미니멀 아트 관점에서 눈여겨볼 점 1~2문장
   - info_url: 자료에 있는 공식 미술관/전시 안내 또는 기사 URL (없으면 빈 문자열 "")
   - youtube_query: 유튜브에서 이 전시의 현장 스케치·티저·리뷰 영상을 찾기 위한 가장 정확한 한국어 검색어 (예: "전시명 미술관 전시")
3. 마크다운 기호(**, ##)는 절대 사용하지 마라.
"""

    parsed, _ = call_gemini_json(prompt, response_schema=EXHIBITION_SCHEMA)
    exhibitions = parsed.get("exhibitions") or []

    if not exhibitions:
        return (
            f"[주간 서울·수도권 추천 전시 ({today_str} {weekday_ko} 기준)]\n"
            "• 이번 주 전시 데이터를 정상적으로 구성하지 못했습니다."
        )

    lines = [f"[주간 서울·수도권 추천 전시 ({today_str} {weekday_ko} 기준 · 매주 월요일 07:00 정기 갱신)]"]

    for idx, ex in enumerate(exhibitions[:4], start=1):
        title = (ex.get("title") or "").strip()
        venue = (ex.get("venue") or "").strip()
        region = (ex.get("region") or "").strip()
        period = (ex.get("period") or "").strip()
        category = (ex.get("category") or "").strip()
        artist_or_theme = normalize_comment_line(ex.get("artist_or_theme") or "")
        characteristics = normalize_comment_line(ex.get("characteristics") or "")
        highlight = normalize_comment_line(ex.get("highlight") or "")
        info_url = (ex.get("info_url") or "").strip()
        yt_query = (ex.get("youtube_query") or f"{title} {venue} 전시").strip()

        loc_suffix = f" ({region})" if region else ""
        lines.append("")
        lines.append(f"• {idx}. {title} — {venue}{loc_suffix}")
        meta_parts = []
        if period:
            meta_parts.append(f"기간: {period}")
        if category:
            meta_parts.append(f"장르: {category}")
        if meta_parts:
            lines.append(f"- {' | '.join(meta_parts)}")
        if artist_or_theme:
            lines.append(f"- 작가·주제: {artist_or_theme}")
        if characteristics:
            lines.append(f"- 전시 특성: {characteristics}")
        if highlight:
            lines.append(f"→ 관람 포인트: {highlight}")

        # Auto-attach exhibition photo (og:image) and YouTube tour/teaser video
        og_img = fetch_og_image_from_url(info_url)
        yt_info = fetch_youtube_video_for_query(yt_query)

        if og_img:
            lines.append(f"[IMG: {og_img}]")
        if yt_info.get("url"):
            lines.append(f"[YT: {yt_info['url']}]")
        if info_url and info_url.startswith("http") and "vertexaisearch.cloud.google.com" not in info_url:
            lines.append(f"[LINK: {venue or title} 상세 정보 보기 | {info_url}]")

    return "\n".join(lines).strip()


def fetch_github_commits_window(target_dt: datetime, cutoff_hour: int) -> dict:
    now_kst = datetime.now(KST)
    window_start = target_dt.replace(hour=cutoff_hour, minute=0, second=0, microsecond=0)
    spillover_end = target_dt.replace(hour=6, minute=0, second=0, microsecond=0)
    midnight_next = (target_dt + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    max_window_end = (target_dt + timedelta(days=1)).replace(hour=cutoff_hour, minute=59, second=59, microsecond=0)
    window_end = min(now_kst, max_window_end)
    if window_end < window_start:
        window_end = now_kst

    headers = {"Accept": "application/vnd.github+json"}
    if GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"
    params = {
        "since": window_start.astimezone(timezone.utc).isoformat(),
        "until": window_end.astimezone(timezone.utc).isoformat(),
        "per_page": 50,
    }

    result = {
        "window_label": f"{window_start.strftime('%Y-%m-%d %H:%M')} ~ {window_end.strftime('%Y-%m-%d %H:%M')} KST",
        "spillover_prev": [],
        "main_day": [],
        "late_night": [],
        "total_count": 0,
    }

    try:
        r = requests.get(f"https://api.github.com/repos/{GITHUB_REPO}/commits", headers=headers, params=params, timeout=20)
        if r.status_code != 200:
            return result
        for item in r.json():
            msg = item.get("commit", {}).get("message", "").splitlines()[0]
            ts_raw = item.get("commit", {}).get("author", {}).get("date", "")
            if not ts_raw:
                continue
            dt_kst = datetime.fromisoformat(ts_raw.replace("Z", "+00:00")).astimezone(KST)
            entry = f"- [{dt_kst.strftime('%m/%d %H:%M')}] {msg}"
            if window_start <= dt_kst < spillover_end:
                result["spillover_prev"].append(entry)
            elif spillover_end <= dt_kst < midnight_next:
                result["main_day"].append(entry)
            else:
                result["late_night"].append(entry)
            result["total_count"] += 1
        return result
    except Exception as e:
        print(f"[WARN] github commits fetch failed: {e}")
        return result


def build_generation_config(model_name: str, response_schema: dict = None) -> types.GenerateContentConfig:
    kwargs = {
        "response_mime_type": "application/json",
        "max_output_tokens": 16384,
    }
    if response_schema:
        kwargs["response_schema"] = response_schema
    if model_name.startswith("gemini-4-"):
        try:
            kwargs["thinking_config"] = types.ThinkingConfig(thinking_level="LOW")
        except Exception:
            pass
    return types.GenerateContentConfig(**kwargs)


def call_gemini_json(prompt: str, response_schema: dict = None) -> tuple:
    try:
        client = genai.Client(
            api_key=GEMINI_API_KEY,
            http_options=types.HttpOptions(timeout=120_000),
        )
    except Exception:
        client = genai.Client(api_key=GEMINI_API_KEY)

    candidates = []
    for m in [GEMINI_MODEL, "gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"]:
        if m and m not in candidates:
            candidates.append(m)

    last_err = None
    for idx, model_name in enumerate(candidates):
        if idx == 0:
            max_attempts = 3
            backoffs = [5, 12]
        elif model_name == "gemini-3.5-flash-lite":
            max_attempts = 1
            backoffs = []
        else:
            max_attempts = 2
            backoffs = [4]

        for attempt in range(1, max_attempts + 1):
            try:
                print(f"[INFO] Trying Gemini model: {model_name} (attempt {attempt}/{max_attempts})")
                resp = client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=build_generation_config(model_name, response_schema),
                )
                text = (resp.text or "").strip()
                cleaned = re.sub(r"^```(?:json)?\s*", "", text)
                cleaned = re.sub(r"\s*```$", "", cleaned)
                start = cleaned.find("{")
                end = cleaned.rfind("}")
                if start == -1 or end == -1:
                    raise ValueError(f"Invalid JSON from {model_name}:\n{text[:400]}")
                parsed = json.loads(cleaned[start : end + 1], strict=False)
                print(f"[OK] Gemini succeeded with model: {model_name}")
                return parsed, model_name
            except Exception as e:
                print(f"[WARN] Model {model_name} attempt {attempt} failed: {e}")
                last_err = e
                if attempt < max_attempts:
                    wait_sec = backoffs[min(attempt - 1, len(backoffs) - 1)]
                    print(f"[INFO] Retrying {model_name} in {wait_sec}s...")
                    time.sleep(wait_sec)

    raise RuntimeError(f"All Gemini models failed. Last error: {last_err}")


def format_macro_item(name: str, q: dict, suffix: str = "") -> str:
    if q["price"] is None:
        return f"{name}: 조회 실패"
    val_str = f"{q['price']:,.2f}{suffix}"
    return f"{name}: {val_str} ({q['change_pct']:+.2f}%)"


def format_qty(qty: float) -> str:
    return str(int(qty)) if float(qty).is_integer() else f"{qty:g}"


def normalize_comment_line(text: str) -> str:
    cleaned = re.sub(r"^\s*(?:→|->|•|-)\s*", "", (text or "").strip())
    return re.sub(r"\s*\n+\s*", " ", cleaned)


def assemble_market_summary(
    sync_notice: str,
    macro: dict,
    totals: dict,
    holding_details: list,
    macro_comment: str,
    holding_comments_list: list,
    risk_checkpoints: str,
) -> str:
    us_date = macro["S&P 500"].get("date") or macro["NASDAQ"].get("date") or ""
    kr_date = macro["KOSPI"].get("date") or ""
    fx_date = macro["USD/KRW"].get("date") or ""

    lines = [
        sync_notice,
        "",
        "[1. 한·미 주요 지수 및 거시 환경]",
        f"• 미국 증시 ({us_date} 종가 기준)" if us_date else "• 미국 증시",
        f"- {format_macro_item('S&P 500', macro['S&P 500'])} / {format_macro_item('NASDAQ', macro['NASDAQ'])} / {format_macro_item('DOW 30', macro['DOW 30'])}",
        f"- {format_macro_item('US 10Y', macro['US 10Y'], '%')} / {format_macro_item('VIX', macro['VIX'])}",
        f"• 국내 증시 및 환율 (증시 {kr_date} / 환율 {fx_date} 기준)" if kr_date else "• 국내 증시 및 환율",
        f"- {format_macro_item('KOSPI', macro['KOSPI'])} / {format_macro_item('KOSDAQ', macro['KOSDAQ'])} / {format_macro_item('USD/KRW', macro['USD/KRW'], '원')}",
    ]

    mc = normalize_comment_line(macro_comment)
    if mc:
        lines.append(f"→ {mc}")

    lines.extend([
        "",
        f"[2. 보유 {len(holding_details)}종목별 정밀 분석]",
        (
            f"• 전체 포트폴리오: 평가 {round(totals['total_eval']):,}원 / 매입 {round(totals['total_buy']):,}원 / "
            f"손익 {round(totals['total_pnl']):+,}원 ({totals['total_ret']:+.2f}%)"
        ),
        (
            f"- 계좌별: 해외 위탁 {round(totals['us_eval']):,}원 ({totals['us_ret']:+.2f}%) / "
            f"국내 ISA {round(totals['kr_eval']):,}원 ({totals['kr_ret']:+.2f}%)"
        ),
    ])

    comment_map = {}
    for entry in holding_comments_list or []:
        if not isinstance(entry, dict):
            continue
        key = str(entry.get("ticker") or "").strip().lower()
        val = normalize_comment_line(entry.get("comment") or "")
        if key and val:
            comment_map[key] = val

    for h in holding_details:
        acct_label = "해외 위탁" if h["account_type"] == "US" else "국내 ISA"
        if h["close_price"] is None:
            price_str = "종가 미수신"
        elif h["currency"] == "USD":
            price_str = f"${h['close_price']:,.2f} ({h['daily_change_pct']:+.2f}%)"
        else:
            price_str = f"{round(h['close_price']):,}원 ({h['daily_change_pct']:+.2f}%)"

        lines.append(
            f"• {h['ticker']} ({acct_label} · 비중 {h['weight_pct']}%): "
            f"{format_qty(h['quantity'])}주 | 종가 {price_str}"
        )
        lines.append(
            f"- 평가 {h['eval_krw']:,}원 (손익 {h['pnl_krw']:+,}원 · 수익률 {h['return_pct']:+.2f}%)"
        )

        matched_comment = (
            comment_map.get(h["ticker"].lower())
            or comment_map.get(h["raw_ticker"].lower())
        )
        if not matched_comment:
            t_norm = h["ticker"].lower().replace(" ", "")
            for ck, cv in comment_map.items():
                ck_norm = ck.replace(" ", "")
                if t_norm in ck_norm or ck_norm in t_norm:
                    matched_comment = cv
                    break
        if matched_comment:
            lines.append(f"→ {matched_comment}")

    lines.extend(["", "[3. 포트폴리오 리스크 및 운용 체크포인트]"])
    rc_lines = [ln.strip() for ln in (risk_checkpoints or "").replace("\r\n", "\n").split("\n") if ln.strip()]
    for ln in rc_lines:
        if ln.startswith("[") and ln.endswith("]"):
            continue
        lines.append(ln)

    return "\n".join(lines).strip()


def assemble_news_weather(news_brief: str, weather: dict, weather_tip: str, today_str: str, weekday_ko: str) -> str:
    lines = ["[지난 24시간 주요 뉴스 (경제·IT·정치·세계)]"]
    raw_lines = [ln.strip() for ln in (news_brief or "").replace("\r\n", "\n").split("\n") if ln.strip()]
    for ln in raw_lines:
        if ln.startswith("[") and ln.endswith("]") and "뉴스" in ln:
            continue
        lines.append(ln)

    lines.extend(["", f"[경기도 평택시 오늘의 날씨 예보 ({today_str} {weekday_ko})]"])
    if weather.get("min_c") is not None and weather.get("max_c") is not None:
        lines.append(
            f"• 기온: 최저 {weather['min_c']}°C / 최고 {weather['max_c']}°C "
            f"(일교차 {weather['diurnal_range_c']}°C)"
        )
        lines.append(
            f"- 상태: {weather['desc']} | 강수확률: {weather['rain_pct']}% (출처: {weather['source']})"
        )
    else:
        lines.append("• 날씨 데이터를 일시적으로 수신하지 못했습니다.")

    tip = normalize_comment_line(weather_tip)
    if tip:
        lines.append(f"→ {tip}")

    return "\n".join(lines).strip()


def run_morning_brief(force_exhibition: bool = False):
    now_kst = datetime.now(KST)
    today_str = now_kst.strftime("%Y-%m-%d")
    weekday_ko = WEEKDAYS_KO[now_kst.weekday()]
    should_update_exhibition = (now_kst.weekday() == 0) or force_exhibition
    dynamic_context = build_dynamic_context(include_recent_activity=True)

    macro_tickers = {
        "S&P 500": "^GSPC",
        "NASDAQ": "^IXIC",
        "DOW 30": "^DJI",
        "US 10Y": "^TNX",
        "VIX": "^VIX",
        "KOSPI": "^KS11",
        "KOSDAQ": "^KQ11",
        "USD/KRW": "KRW=X",
    }
    macro = {name: fetch_quote(sym) for name, sym in macro_tickers.items()}
    usdkrw = macro["USD/KRW"]["price"] or 1350.0

    holdings_rows = sb_select("portfolio_holdings", {"select": "*"})
    sync_status = build_portfolio_sync_status(holdings_rows, now_kst)

    total_buy, total_eval = 0.0, 0.0
    us_buy, us_eval = 0.0, 0.0
    kr_buy, kr_eval = 0.0, 0.0
    holding_details = []

    for row in holdings_rows:
        q = fetch_quote(row["ticker"])
        qty = float(row["quantity"])
        buy_krw = float(row["total_buy_krw"])
        price = q["price"]
        if price is None:
            eval_krw = buy_krw
        elif row["currency"] == "USD":
            eval_krw = price * qty * usdkrw
        else:
            eval_krw = price * qty

        pnl_krw = eval_krw - buy_krw
        ret_pct = (pnl_krw / buy_krw * 100.0) if buy_krw > 0 else 0.0
        total_buy += buy_krw
        total_eval += eval_krw
        if row["account_type"] == "US":
            us_buy += buy_krw
            us_eval += eval_krw
        else:
            kr_buy += buy_krw
            kr_eval += eval_krw

        holding_details.append({
            "ticker": row["display_name"],
            "raw_ticker": row["ticker"],
            "account_type": row["account_type"],
            "currency": row["currency"],
            "quantity": qty,
            "close_price": price,
            "daily_change_pct": q["change_pct"],
            "quote_date": q["date"],
            "buy_krw": round(buy_krw),
            "eval_krw": round(eval_krw),
            "pnl_krw": round(pnl_krw),
            "eval_man": round(eval_krw / 10000),
            "return_pct": round(ret_pct, 2),
        })

    for h in holding_details:
        h["weight_pct"] = round((h["eval_krw"] / total_eval * 100.0), 1) if total_eval > 0 else 0.0

    holding_details.sort(key=lambda x: x["eval_krw"], reverse=True)

    total_pnl = total_eval - total_buy
    total_ret = (total_pnl / total_buy * 100.0) if total_buy else 0.0
    us_ret = ((us_eval - us_buy) / us_buy * 100.0) if us_buy else 0.0
    kr_ret = ((kr_eval - kr_buy) / kr_buy * 100.0) if kr_buy else 0.0

    prev_briefs = sb_select(
        "morning_briefings",
        {"select": "brief_date,portfolio_snapshot,exhibition_picks", "order": "brief_date.asc", "limit": 30},
    )
    history_map = {}
    last_exhibition = "[주간 서울·수도권 추천 전시 (매주 월요일 07:00 정기 갱신)]\n• 매주 월요일 오전 7시 정기 스케줄에 맞춰 업데이트됩니다."
    for b in prev_briefs:
        if b.get("exhibition_picks"):
            last_exhibition = b["exhibition_picks"]
        snap = b.get("portfolio_snapshot") or {}
        if snap.get("total_buy_krw") and snap.get("total_eval_krw"):
            mmdd = b["brief_date"][5:10]
            history_map[mmdd] = {
                "date": mmdd,
                "buy": round(float(snap["total_buy_krw"]) / 10000),
                "eval": round(float(snap["total_eval_krw"]) / 10000),
            }

    today_mmdd = today_str[5:10]
    history_map[today_mmdd] = {"date": today_mmdd, "buy": round(total_buy / 10000), "eval": round(total_eval / 10000)}
    history_list = list(history_map.values())[-14:]

    portfolio_snapshot = {
        "total_buy_krw": round(total_buy),
        "total_eval_krw": round(total_eval),
        "total_return_pct": round(total_ret, 2),
        "us_eval_krw": round(us_eval),
        "us_return_pct": round(us_ret, 2),
        "kr_eval_krw": round(kr_eval),
        "kr_return_pct": round(kr_ret, 2),
        "history": history_list,
        "holdings": [
            {"ticker": h["ticker"], "eval_man": h["eval_man"], "return_pct": h["return_pct"]}
            for h in holding_details
        ],
    }

    weather = fetch_pyeongtaek_weather()
    econ_news = fetch_google_news_rss("미국 증시 코스피 금리 환율 경제 when:1d", limit=4)
    tech_news = fetch_google_news_rss("AI 반도체 엔비디아 구글 빅테크 IT when:1d", limit=4)
    politics_news = fetch_google_news_rss("한국 정치 국회 대통령 정부 정책 when:1d", limit=4)
    world_news = fetch_google_news_rss("국제 외교 미국 중국 유럽 중동 세계 뉴스 when:1d", limit=4)

    macro_compact = " | ".join([
        format_macro_item("S&P500", macro["S&P 500"]),
        format_macro_item("NASDAQ", macro["NASDAQ"]),
        format_macro_item("DOW", macro["DOW 30"]),
        format_macro_item("US10Y", macro["US 10Y"], "%"),
        format_macro_item("VIX", macro["VIX"]),
        format_macro_item("KOSPI", macro["KOSPI"]),
        format_macro_item("KOSDAQ", macro["KOSDAQ"]),
        format_macro_item("USD/KRW", macro["USD/KRW"], "원"),
    ])

    holdings_compact = "\n".join([
        f"- {h['ticker']}|{h['account_type']}|{format_qty(h['quantity'])}주|비중{h['weight_pct']}%|일간{h['daily_change_pct']:+.2f}%|평가{h['eval_man']}만|누적{h['return_pct']:+.2f}%"
        for h in holding_details
    ])

    weather_compact = (
        f"최저 {weather['min_c']}°C / 최고 {weather['max_c']}°C / 일교차 {weather['diurnal_range_c']}°C / 강수 {weather['rain_pct']}% / {weather['desc']}"
        if weather.get("min_c") is not None
        else "조회 실패"
    )

    prompt = f"""너는 개인 웹 허브(busychronicler7800.github.io)의 수석 애널리스트 겸 아키텍트다.
기준 시각: {today_str} ({weekday_ko}) 07:00 KST. 한국어로 고밀도·핵심 위주 브리핑을 작성하라. 제공 데이터 외 수치·사실 창작 금지. 마크다운 기호(**, ##) 절대 금지.
모든 불릿(•), 하위항목(-), 시사점(→)은 반드시 실제 줄바꿈(\\n)으로 구분해 작성하라. 한 줄에 여러 항목을 이어 붙이지 마라.

{dynamic_context}

[거시 지표]
{macro_compact}

[포트폴리오 ({sync_status["label"]})]
총 평가 {round(total_eval):,}원 (손익 {round(total_pnl):+,}원, {total_ret:+.2f}%) | 해외 {us_ret:+.2f}% | 국내ISA {kr_ret:+.2f}%
{holdings_compact}

[뉴스 헤드라인 — 경제]
{chr(10).join(econ_news) if econ_news else "(없음)"}

[뉴스 헤드라인 — IT]
{chr(10).join(tech_news) if tech_news else "(없음)"}

[뉴스 헤드라인 — 정치]
{chr(10).join(politics_news) if politics_news else "(없음)"}

[뉴스 헤드라인 — 세계]
{chr(10).join(world_news) if world_news else "(없음)"}

[평택 날씨]
{weather_compact}

[필드별 작성 규칙 — 수치 표시는 시스템이 자동 조립하므로 해설·전략에 집중]
1. headline: "{today_str} ({weekday_ko}) 07:00 모닝 브리핑 — 핵심 시장·프로젝트 테마 한 줄 요약"
2. dev_strategy (10~12줄):
   [A. 현재 운영 인프라 및 다음 실행 계획]
   [B. 단일 리포트 → 웹 게시 → iOS 푸시 로드맵]
   두 소제목 아래 • 항목 / - 세부 / → 핵심 제안 형식으로 각각 줄바꿈해 작성. 최근 작업 일지·커밋 기준 완료된 기능은 완료 기반으로 반영.
3. macro_comment: 위 8개 거시 지표와 뉴스를 연결한 시장 배경 해석 2~3문장(단일 문단).
4. holding_comments: 위 보유 종목 {len(holding_details)}개 전체에 대해 ticker(위 이름 그대로)와 comment(종목 특성·흐름 기반 1~2문장 분석)를 빠짐없이 반환.
5. risk_checkpoints: 현재 비중·환율·VIX 기반 오늘 장 운용 원칙 3건을 각각 새 줄에 `• 원칙명: 내용` 형식으로 작성.
6. news_brief: 경제·IT·정치·세계 4영역에서 균형 있게 총 6건(각 영역 최소 1건)을 선정해 반드시 아래와 같이 줄바꿈하여 작성 (소제목 중복 금지):
   • [영역] 간결한 뉴스 제목
   - 핵심 사건 요약 1줄
   → 시장·정세·생활 시사점 1줄
7. weather_tip: 위 평택 날씨 수치에 맞는 옷차림·외출 팁 1문장.
"""

    result, used_model = call_gemini_json(prompt, response_schema=MORNING_SCHEMA_REGULAR)

    market_summary = assemble_market_summary(
        sync_notice=sync_status["notice"],
        macro=macro,
        totals={
            "total_buy": total_buy,
            "total_eval": total_eval,
            "total_pnl": total_pnl,
            "total_ret": total_ret,
            "us_eval": us_eval,
            "us_ret": us_ret,
            "kr_eval": kr_eval,
            "kr_ret": kr_ret,
        },
        holding_details=holding_details,
        macro_comment=result.get("macro_comment", ""),
        holding_comments_list=result.get("holding_comments", []),
        risk_checkpoints=result.get("risk_checkpoints", ""),
    )

    news_weather = assemble_news_weather(
        news_brief=result.get("news_brief", ""),
        weather=weather,
        weather_tip=result.get("weather_tip", ""),
        today_str=today_str,
        weekday_ko=weekday_ko,
    )

    exhibition_picks = last_exhibition
    if should_update_exhibition:
        try:
            exhibition_picks = generate_exhibition_picks(today_str, weekday_ko)
        except Exception as e:
            print(f"[WARN] Exhibition curation failed, keeping previous picks: {e}")

    sb_upsert(
        "morning_briefings",
        "brief_date",
        {
            "brief_date": today_str,
            "headline": result.get("headline", f"{today_str} ({weekday_ko}) 07:00 모닝 브리핑"),
            "dev_strategy": result.get("dev_strategy", ""),
            "market_summary": market_summary,
            "news_weather": news_weather,
            "exhibition_picks": exhibition_picks,
            "portfolio_snapshot": portfolio_snapshot,
            "generated_model": used_model,
        },
    )
    print(f"[OK] morning_briefings upserted for {today_str} (model={used_model})")


def run_daily_review():
    now_kst = datetime.now(KST)
    target_dt = now_kst - timedelta(days=1)
    prev_dt = target_dt - timedelta(days=1)
    target_str = target_dt.strftime("%Y-%m-%d")
    prev_str = prev_dt.strftime("%Y-%m-%d")
    weekday_ko = WEEKDAYS_KO[target_dt.weekday()]
    dynamic_context = build_dynamic_context(include_recent_activity=False)

    commit_data = fetch_github_commits_window(target_dt, cutoff_hour=2)
    recent_reviews = sb_select("daily_reviews", {"select": "review_date,headline,next_priorities", "order": "review_date.desc", "limit": 2})

    spillover_block = ""
    if commit_data["spillover_prev"]:
        spillover_block = (
            f"직전 날({prev_str}) 분석 리포트 마감(02:00)을 넘겨 새벽에 이어진 커밋이 {len(commit_data['spillover_prev'])}건 감지되었다.\n"
            f"따라서 achievements 맨 아래에 별도 항목으로 반드시 다음 문구를 그대로 포함해 추가 첨부하라:\n"
            f"\"※ 이 날은 늦게까지 작업하여 다음 날 리포트에 반영했습니다. 실제 작업은 {prev_str}에서 {target_str}로 넘어가는 새벽에 작업한 내용들입니다.\"\n"
            + "\n".join(commit_data["spillover_prev"])
        )
    else:
        spillover_block = "(직전 날 리포트 발행 시각 이후 새벽 연장 커밋 없음)"

    prompt = f"""
너는 busychronicler7800 개인 프로젝트의 일일 작업 분석가다.
기준 날짜(작업 대상일)는 반드시 어제인 {target_str} ({weekday_ko})이다.
수집 구간은 자정(00:00)이 아닌 직전 리포트 마감 이후부터 리포트 작성 직전까지({commit_data['window_label']})이다.

{dynamic_context}

[1. {target_str} 주간·야간 커밋 (06:00~23:59 KST)]
{chr(10).join(commit_data['main_day']) if commit_data['main_day'] else "(해당 구간 커밋 없음)"}

[2. {target_str} 심야 연장 커밋 (자정 이후 ~ 리포트 작성 직전, 모두 {target_str} 작업분에 포함)]
{chr(10).join(commit_data['late_night']) if commit_data['late_night'] else "(심야 연장 커밋 없음)"}

[3. 직전 날({prev_str}→{target_str}) 새벽 이월 커밋 처리 규칙]
{spillover_block}

[직전 분석 리포트 맥락]
{json.dumps(recent_reviews, ensure_ascii=False)}

[작성 규칙]
1. 반드시 지정된 JSON 스키마(headline, achievements, insights, next_priorities)에 맞춰 반환하라.
2. 마크다운 기호(**, ##)를 쓰지 말고 • 불릿과 번호(1., 2.)를 사용한 고밀도 한국어 평문으로 작성하라.
3. headline은 "{target_str} ({weekday_ko}) 작업 분석 리포트: 핵심 성과 한 줄 요약" 형식으로 작성하라.
4. 커밋 총 건수가 0건이면 작업을 지어내지 말고, 휴무·점검일 기준으로 시스템 안정성과 다음 단계 준비사항 중심으로 작성하라.
5. 심야 연장 커밋(섹션 2)이 있으면 자정 넘긴 새벽 작업까지 {target_str} 성과에 빠짐없이 통합 기록하라.
6. 직전 날 새벽 이월 커밋(섹션 3)이 있으면 지정된 안내 문구와 함께 별도 항목으로 반드시 첨부하라.
7. next_priorities에는 이미 완료된 커밋·작업 일지 항목을 제외하고, 남은 예정 작업과 사전 준비 체크리스트, 그리고 궁극적 목표 실행 단계를 구체적으로 반영하라.
"""

    result, used_model = call_gemini_json(prompt, response_schema=REVIEW_SCHEMA)
    sb_upsert(
        "daily_reviews",
        "review_date",
        {
            "review_date": target_str,
            "headline": result.get("headline", f"{target_str} ({weekday_ko}) 작업 분석 리포트"),
            "achievements": result.get("achievements", ""),
            "insights": result.get("insights", ""),
            "next_priorities": result.get("next_priorities", ""),
            "generated_model": used_model,
        },
    )
    print(f"[OK] daily_reviews upserted for {target_str} (model={used_model})")


def run_work_log():
    now_kst = datetime.now(KST)
    target_dt = now_kst - timedelta(days=1)
    prev_dt = target_dt - timedelta(days=1)
    target_str = target_dt.strftime("%Y-%m-%d")
    prev_str = prev_dt.strftime("%Y-%m-%d")
    weekday_ko = WEEKDAYS_KO[target_dt.weekday()]
    dynamic_context = build_dynamic_context(include_recent_activity=False)

    commit_data = fetch_github_commits_window(target_dt, cutoff_hour=3)
    status_type = "ACTIVE" if commit_data["total_count"] > 0 else "REST"
    recent_logs = sb_select("work_logs", {"select": "log_date,title,active_pipelines", "order": "log_date.desc", "limit": 2})
    latest_brief = sb_select("morning_briefings", {"select": "brief_date,portfolio_snapshot", "order": "brief_date.desc", "limit": 1})

    spillover_block = ""
    if commit_data["spillover_prev"]:
        spillover_block = (
            f"직전 날({prev_str}) 작업 일지 마감(03:00)을 넘겨 새벽에 이어진 커밋이 {len(commit_data['spillover_prev'])}건 감지되었다.\n"
            f"따라서 completed_summary 맨 아래에 별도 항목으로 반드시 다음 문구를 그대로 포함해 추가 첨부하라:\n"
            f"\"※ 이 날은 늦게까지 작업하여 다음 날 작업 일지에 반영했습니다. 실제 작업은 {prev_str}에서 {target_str}로 넘어가는 새벽에 작업한 내용들입니다.\"\n"
            + "\n".join(commit_data["spillover_prev"])
        )
    else:
        spillover_block = "(직전 날 작업 일지 발행 시각 이후 새벽 연장 커밋 없음)"

    prompt = f"""
너는 busychronicler7800의 일일 작업 일지 기록관이다.
기준 날짜(작업 대상일)는 반드시 어제인 {target_str} ({weekday_ko})이다.
상태 타입은 "{status_type}"이며, 커밋 수집 구간은 {commit_data['window_label']}이다.

{dynamic_context}

[1. {target_str} 주간·야간 커밋 (06:00~23:59 KST)]
{chr(10).join(commit_data['main_day']) if commit_data['main_day'] else "(해당 구간 커밋 없음)"}

[2. {target_str} 심야 연장 커밋 (자정 이후 ~ 작업 일지 작성 직전, 모두 {target_str} 작업분에 포함)]
{chr(10).join(commit_data['late_night']) if commit_data['late_night'] else "(심야 연장 커밋 없음)"}

[3. 직전 날({prev_str}→{target_str}) 새벽 이월 커밋 처리 규칙]
{spillover_block}

[직전 작업 일지]
{json.dumps(recent_logs, ensure_ascii=False)}

[최근 포트폴리오 스냅샷]
{json.dumps(latest_brief, ensure_ascii=False)}

[작성 규칙]
1. 반드시 지정된 JSON 스키마(title, tools, completed_summary, active_pipelines, problem_analysis)에 맞춰 반환하라.
2. 마크다운 기호(**, ##)를 쓰지 말고 • 불릿과 번호(1., 2.)로 정리하라.
3. title은 1줄 핵심 제목(날짜 제외), tools는 문자열 배열(예: ["GitHub Actions", "Supabase", "Gemini API"])로 반환하라.
4. completed_summary는 "• {target_str} ({weekday_ko}) 완료 작업 요약"으로 시작하고, 심야 연장 커밋까지 빠짐없이 포함하라. 커밋이 0건이면 휴무일 점검 내용으로 솔직하게 작성하라. 직전 날 새벽 이월 커밋이 있으면 지정 문구와 함께 반드시 별도 첨부하라.
5. active_pipelines는 현재 가동 중인 모든 파이프라인(busychronicler7800.github.io, Supabase, cron-job.org + GitHub Actions 자동 리포트, 오라클 Self-Hosted Runner 키움증권 잔고 자동 동기화 등 최신 커밋 반영)과 최근 포트폴리오 평가 현황을 정리하라.
6. problem_analysis는 문제점 진단·해결책, 물리치료학 전공/개발 학습 포인트, 그리고 위 로드맵의 궁극적 목표 및 다음 단계 준비 포인트를 기록하라.
"""

    result, used_model = call_gemini_json(prompt, response_schema=WORKLOG_SCHEMA)
    tools = result.get("tools", ["GitHub Actions", "Supabase", "Gemini API"])
    if not isinstance(tools, list):
        tools = ["GitHub Actions", "Supabase"]

    sb_upsert(
        "work_logs",
        "log_date",
        {
            "log_date": target_str,
            "title": result.get("title", f"{target_str} 작업 일지"),
            "status_type": status_type,
            "tools": [str(t) for t in tools],
            "completed_summary": result.get("completed_summary", ""),
            "active_pipelines": result.get("active_pipelines", ""),
            "problem_analysis": result.get("problem_analysis", ""),
            "generated_model": used_model,
        },
    )
    print(f"[OK] work_logs upserted for {target_str} (model={used_model})")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", required=True, choices=["morning", "review", "worklog"])
    parser.add_argument("--force-exhibition", action="store_true", help="월요일이 아니어도 전시 추천을 강제 갱신")
    args = parser.parse_args()

    if args.mode == "morning":
        run_morning_brief(force_exhibition=args.force_exhibition)
    elif args.mode == "review":
        run_daily_review()
    elif args.mode == "worklog":
        run_work_log()
