import argparse
import json
import os
import random
import re
import sys
import tempfile
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from urllib.parse import quote, urljoin

import requests

try:
    import yfinance as yf
except ImportError:
    yf = None

try:
    from google import genai
    from google.genai import types
except ImportError:
    genai = None
    types = None

try:
    from pywebpush import WebPushException, webpush
except ImportError:
    webpush = None
    WebPushException = Exception

KST = timezone(timedelta(hours=9))
SUPABASE_URL = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
SUPABASE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = (os.environ.get("GEMINI_MODEL") or "gemini-4-hydrogen").strip()
GITHUB_TOKEN = os.environ.get("GITHUB_TOKEN", "")
GITHUB_REPO = os.environ.get("GITHUB_REPOSITORY", "busychronicler7800/busychronicler7800.github.io")

if SUPABASE_KEY and SUPABASE_KEY.startswith("sb_publishable_"):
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


def _require_live_env(need_gemini: bool = True, need_supabase: bool = True) -> None:
    if need_supabase and (not SUPABASE_URL or not SUPABASE_KEY):
        raise RuntimeError("SUPABASE_URL 및 SUPABASE_SERVICE_ROLE_KEY 환경변수가 필요합니다.")
    if need_gemini:
        if not GEMINI_API_KEY:
            raise RuntimeError("GEMINI_API_KEY 환경변수가 필요합니다.")
        if genai is None or types is None:
            raise RuntimeError("google-genai 패키지가 설치되어 있지 않습니다.")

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

SLOT_META = {
    "KR_CLOSE": {
        "label": "17:00 한국장 마감·프리마켓 프리뷰",
        "focus": "국내 중개형 ISA(나스닥100·S&P500 등) 정규장 마감 확정 손익 결산, 원/달러 환율 마감 흐름 체크 및 밤 23:30 미국장 개장 전 프리마켓 초기 동향·대응 시나리오 제시",
    },
    "OPEN": {
        "label": "23:30 미국장 개장",
        "focus": "프리마켓 등락과 당일 거시지표·실적 발표 반영 여부 확인, 장 초반 갭 과열·추격 매수 경계 및 핵심 지지·저항선 제시",
    },
    "MID": {
        "label": "00:30 장 초반 수급 점검",
        "focus": "개장 초반 변동성 소화 후 실제 수급 방향성 확인, 초반 반등/하락의 안착 여부와 분할 매수 대기 구간 점검",
    },
    "LATE": {
        "label": "03:00 장 중후반 점검",
        "focus": "미국 국채 10년물(US10Y)·VIX와 기술주(QLD·GOOGL) 동조화 점검, 장 후반 추세 지속 vs 되돌림 시나리오 및 비중 조절 판단",
    },
    "CLOSE": {
        "label": "07:00 장 마감·애프터장 확정",
        "focus": "정규장 마감 및 애프터장 변동 최종 확정, 실시간 키움 잔고 기준 손익 정리 및 당일 오전 한국장(ISA ETF) 대응 가이드 제시",
    },
    "WEEKEND": {
        "label": "주말 프리·애프터장 확정 스냅샷",
        "focus": "금요일 애프터장 최종 체결가 기준 주간 손익 결산, 다음 주 주요 거시 이벤트 대비 포트폴리오 리밸런싱·현금 운용 전략 제시",
    },
}

MORNING_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "headline": {"type": "STRING"},
        "dev_strategy": {"type": "STRING"},
        "news_brief": {"type": "STRING"},
        "weather_tip": {"type": "STRING"},
        "pipeline_status": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "name": {"type": "STRING"},
                    "status": {"type": "STRING"},
                    "progress_pct": {"type": "INTEGER"},
                    "note": {"type": "STRING"},
                },
                "required": ["name", "status", "progress_pct", "note"],
            },
        },
        "action_table": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "priority": {"type": "STRING"},
                    "project": {"type": "STRING"},
                    "task": {"type": "STRING"},
                    "impact": {"type": "STRING"},
                },
                "required": ["priority", "project", "task", "impact"],
            },
        },
    },
    "required": ["headline", "dev_strategy", "news_brief", "weather_tip", "pipeline_status", "action_table"],
}

STOCK_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "headline": {"type": "STRING"},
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
        "strategy_action": {"type": "STRING"},
        "daily_catalyst": {"type": "STRING"},
        "recommended_stocks": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "ticker": {"type": "STRING"},
                    "name": {"type": "STRING"},
                    "market": {"type": "STRING"},
                    "catalyst": {"type": "STRING"},
                    "reason": {"type": "STRING"},
                },
                "required": ["ticker", "name", "market", "catalyst", "reason"],
            },
        },
        "recommended_etfs": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "ticker": {"type": "STRING"},
                    "name": {"type": "STRING"},
                    "market": {"type": "STRING"},
                    "category": {"type": "STRING"},
                    "reason": {"type": "STRING"},
                },
                "required": ["ticker", "name", "market", "category", "reason"],
            },
        },
    },
    "required": [
        "headline",
        "macro_comment",
        "holding_comments",
        "strategy_action",
        "daily_catalyst",
        "recommended_stocks",
        "recommended_etfs",
    ],
}

STOCK_S1_OVERVIEW_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "headline": {"type": "STRING"},
        "macro_comment": {"type": "STRING"},
        "daily_catalyst": {"type": "STRING"},
    },
    "required": ["headline", "macro_comment", "daily_catalyst"],
}

STOCK_S2_HOLDINGS_SCHEMA = {
    "type": "OBJECT",
    "properties": {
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
    },
    "required": ["holding_comments"],
}

STOCK_S3_STRATEGY_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "strategy_action": {"type": "STRING"},
        "recommended_stocks": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "ticker": {"type": "STRING"},
                    "name": {"type": "STRING"},
                    "market": {"type": "STRING"},
                    "catalyst": {"type": "STRING"},
                    "reason": {"type": "STRING"},
                },
                "required": ["ticker", "name", "market", "catalyst", "reason"],
            },
        },
        "recommended_etfs": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "ticker": {"type": "STRING"},
                    "name": {"type": "STRING"},
                    "market": {"type": "STRING"},
                    "category": {"type": "STRING"},
                    "reason": {"type": "STRING"},
                },
                "required": ["ticker", "name", "market", "category", "reason"],
            },
        },
    },
    "required": ["strategy_action", "recommended_stocks", "recommended_etfs"],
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
                    "title", "venue", "region", "period", "category",
                    "artist_or_theme", "characteristics", "highlight",
                    "info_url", "youtube_query",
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
        "title", "tools", "completed_summary",
        "active_pipelines", "problem_analysis",
    ],
}

DEFAULT_ROADMAP_CONTEXT = """[프로젝트 현재 기반 및 예정 로드맵]
- 완료 기반: busychronicler7800.github.io 모듈 분리, Supabase DB 읽음 동기화, cron-job.org + GitHub Actions + Oracle Self-Hosted Runner 자동 리포트 및 키움증권 REST API 실시간 잔고 동기화.
- 궁극적 목표: 단일 리포트 자동 제작 → 웹 게시 → iOS/iPadOS 푸시 알림 통합 파이프라인 구축."""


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


def send_web_push(title: str, body: str, url: str = "/#report-stocks", tag: str = "bc7800-report", silent: bool = False) -> None:
    if webpush is None:
        print("[INFO] pywebpush not installed; skipping push.")
        return

    raw_priv = os.environ.get("VAPID_PRIVATE_KEY", "").strip()
    if not raw_priv:
        print("[INFO] VAPID_PRIVATE_KEY not set; skipping push.")
        return

    try:
        subs = sb_select("push_subscriptions", {"select": "endpoint,p256dh,auth,device_label"})
    except Exception as e:
        print(f"[WARN] push_subscriptions fetch failed: {e}")
        return

    if not subs:
        print("[INFO] No push subscriptions registered.")
        return

    pem_text = raw_priv.replace("\\n", "\n").replace("\r\n", "\n").strip() + "\n"
    tmp_path = None
    try:
        if "BEGIN" in pem_text:
            with tempfile.NamedTemporaryFile(mode="w", suffix=".pem", delete=False, encoding="utf-8") as tf:
                tf.write(pem_text)
                tmp_path = tf.name
            key_arg = tmp_path
        else:
            key_arg = raw_priv

        payload = json.dumps({"title": title, "body": body, "url": url, "tag": tag, "silent": bool(silent)}, ensure_ascii=False)
        sent = 0
        for s in subs:
            sub_info = {
                "endpoint": s["endpoint"],
                "keys": {"p256dh": s["p256dh"], "auth": s["auth"]},
            }
            try:
                webpush(
                    subscription_info=sub_info,
                    data=payload,
                    vapid_private_key=key_arg,
                    vapid_claims={"sub": "mailto:kangsihoo0530@gmail.com"},
                    ttl=3600,
                )
                sent += 1
            except WebPushException as ex:
                status = getattr(getattr(ex, "response", None), "status_code", None)
                print(f"[WARN] WebPush failed ({s.get('device_label')}, status={status}): {ex}")
                if status in (404, 410):
                    requests.delete(
                        f"{SUPABASE_URL}/rest/v1/push_subscriptions",
                        headers=SB_HEADERS,
                        params={"endpoint": f"eq.{s['endpoint']}"},
                        timeout=10,
                    )
            except Exception as ex:
                print(f"[WARN] WebPush error ({s.get('device_label')}): {ex}")
        print(f"[OK] WebPush sent to {sent}/{len(subs)} devices")
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass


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


def build_shortform_logs_context(limit: int = 10) -> str:
    try:
        rows = sb_select(
            "shortform_project_logs",
            {
                "select": "target_date,category,phase,title,details,status",
                "order": "target_date.desc,id.desc",
                "limit": limit,
            },
        )
        if not rows:
            return ""
        lines = []
        for r in rows:
            detail = re.sub(r"\s+", " ", (r.get("details") or "").strip())
            if len(detail) > 120:
                detail = detail[:120] + "..."
            lines.append(
                f"- [{r.get('target_date')}][{r.get('category')}/{r.get('phase')}] "
                f"{r.get('title')} ({r.get('status')}): {detail}"
            )
        return "[숏폼 프로젝트 최신 DB 현황 (shortform_project_logs)]\n" + "\n".join(lines)
    except Exception as e:
        print(f"[WARN] shortform_project_logs fetch failed: {e}")
        return ""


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

    sf_ctx = build_shortform_logs_context(limit=10)
    if sf_ctx:
        sections.append(sf_ctx)

    if include_commits:
        recent_commits = fetch_recent_github_commits(limit=6)
        if recent_commits:
            sections.append("[최근 GitHub 커밋]\n" + "\n".join(recent_commits))

    if sections:
        sections.append("[우선순위] 최근 작업 일지·커밋·shortform_project_logs의 최신 상태를 report_config보다 우선 반영하라.")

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


def build_portfolio_sync_status(holdings_rows: list, now_kst: datetime, just_synced: bool = False) -> dict:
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
            "notice": "※ 안내: 키움 동기화 시각 미확인 — 마지막 저장 잔고 × 최신 시세·환율 기준입니다.",
        }

    age_hours = (now_kst - latest_dt).total_seconds() / 3600.0
    ts_str = latest_dt.strftime("%Y-%m-%d %H:%M KST")

    if just_synced or age_hours <= 1.0:
        return {
            "is_fresh": True,
            "label": f"키움증권 실시간 직렬 동기화 완료 ({ts_str})",
            "notice": f"※ 기준: 리포트 발행 직전 키움증권 REST API 실시간 잔고({ts_str}) × 최신 체결가(프리·애프터장 포함)·환율 기준입니다.",
        }

    if age_hours <= 36:
        return {
            "is_fresh": True,
            "label": f"키움증권 최근 동기화 잔고 ({ts_str})",
            "notice": f"※ 기준: 키움증권 최근 동기화 잔고({ts_str}) × 최신 체결가·환율 기준입니다 (직전 API 점검 시 자동 폴백).",
        }

    return {
        "is_fresh": False,
        "label": f"키움증권 마지막 동기화 잔고 ({ts_str}, 약 {int(age_hours)}시간 전)",
        "notice": f"※ 안내: 키움증권 마지막 동기화({ts_str}) 이후 {int(age_hours)}시간 경과 — 마지막 저장 잔고 × 최신 시세·환율 기준입니다.",
    }


def fetch_quote(symbol: str, prepost: bool = False) -> dict:
    try:
        ticker_obj = yf.Ticker(symbol)
        daily_hist = ticker_obj.history(period="5d")
        daily_closes = daily_hist["Close"].dropna()
        if len(daily_closes) == 0:
            return {"price": None, "change_pct": 0.0, "date": "", "session_tag": ""}

        reg_last = float(daily_closes.iloc[-1])
        reg_prev = float(daily_closes.iloc[-2]) if len(daily_closes) >= 2 else reg_last
        last_date = str(daily_closes.index[-1])[:10]

        if prepost:
            try:
                intra = ticker_obj.history(period="5d", interval="15m", prepost=True)
                intra_closes = intra["Close"].dropna()
                if len(intra_closes) > 0:
                    live_price = float(intra_closes.iloc[-1])
                    live_ts = intra_closes.index[-1]
                    live_date_str = str(live_ts)[:10]
                    base_price = reg_prev if live_date_str == last_date else reg_last
                    change_pct = ((live_price - base_price) / base_price * 100.0) if base_price else 0.0
                    is_ext = abs(live_price - reg_last) > 1e-6
                    return {
                        "price": round(live_price, 2),
                        "change_pct": round(change_pct, 2),
                        "date": live_date_str,
                        "session_tag": "프리·애프터장" if is_ext else "정규장",
                    }
            except Exception as ie:
                print(f"[WARN] prepost fetch failed for {symbol}, using daily close: {ie}")

        change_pct = ((reg_last - reg_prev) / reg_prev * 100.0) if reg_prev else 0.0
        return {
            "price": round(reg_last, 2),
            "change_pct": round(change_pct, 2),
            "date": last_date,
            "session_tag": "종가",
        }
    except Exception as e:
        print(f"[WARN] quote fetch failed for {symbol}: {e}")
        return {"price": None, "change_pct": 0.0, "date": "", "session_tag": ""}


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
    if not url or not url.startswith("http") or "news.google.com" in url:
        return ""
    try:
        r = requests.get(
            url,
            timeout=8,
            allow_redirects=True,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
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
                resolved = urljoin(r.url, m.group(1).strip())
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
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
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
        client = genai.Client(api_key=GEMINI_API_KEY, http_options=types.HttpOptions(timeout=90_000))
    except Exception:
        client = genai.Client(api_key=GEMINI_API_KEY)

    search_prompt = (
        f"오늘 날짜({today_str}) 기준으로 현재 서울 및 수도권에서 실제 진행 중이거나 최근 개막한 "
        f"주목할 만한 미술관·갤러리 기획전 5개를 조사해줘. "
        f"(현대미술, 미디어아트, 설치미술, 사진전, 건축·디자인, 미니멀리즘 전시 우대). "
        f"반드시 실제 전시명, 참여 작가/주제, 정확한 전시 기간, 장소, 시각적·큐레이션 특성, 공식 안내 링크를 정리해줘."
    )

    candidates = []
    for m in [GEMINI_MODEL, "gemini-3.8-flash", "gemini-3.6-flash"]:
        if m and m not in candidates:
            candidates.append(m)

    for model_name in candidates:
        try:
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
                    for ch in getattr(gm, "grounding_chunks", None) or []:
                        web = getattr(ch, "web", None)
                        uri = getattr(web, "uri", None) if web else None
                        title = getattr(web, "title", None) if web else ""
                        if uri and uri.startswith("http"):
                            urls.append(f"- {title}: {uri}")
            except Exception:
                pass
            if text:
                source_block = "\n\n[검색 출처 URL]\n" + "\n".join(urls[:12]) if urls else ""
                return text + source_block
        except Exception as e:
            print(f"[WARN] Live exhibition search failed on {model_name}: {e}")

    rss_lines = []
    rss_lines.extend(fetch_google_news_rss("서울 미술관 기획전 개막 전시회 when:14d", limit=5))
    rss_lines.extend(fetch_google_news_rss("서울 미디어아트 현대미술 사진전 전시 추천 when:21d", limit=5))
    return "\n".join(rss_lines) if rss_lines else "(수집된 전시 소식 없음)"


def generate_exhibition_picks(today_str: str, weekday_ko: str) -> str:
    raw_research = fetch_live_exhibitions_with_search(today_str)

    prompt = f"""너는 현대미술·미디어아트·미니멀리즘에 조예가 깊은 서울 전시 큐레이터다.
기준 날짜: {today_str} ({weekday_ko})

아래 실시간 전시 조사 자료를 바탕으로, 현재 서울·수도권에서 관람할 가치가 높은 실제 전시 4편을 엄선해 JSON으로 정리하라.

[실시간 전시 조사 자료]
{raw_research}

[작성 규칙]
1. 단순 미술관 공간 소개는 금지하며 반드시 구체적인 전시명 중심으로 선정하라.
2. 마크다운 기호(**, ##)는 절대 사용하지 마라.
"""

    parsed, _ = call_gemini_json(prompt, response_schema=EXHIBITION_SCHEMA)
    exhibitions = parsed.get("exhibitions") or []

    if not exhibitions:
        return f"[주간 서울·수도권 추천 전시 ({today_str} {weekday_ko} 기준)]\n• 이번 주 전시 데이터를 구성하지 못했습니다."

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
        meta_parts = [p for p in [f"기간: {period}" if period else "", f"장르: {category}" if category else ""] if p]
        if meta_parts:
            lines.append(f"- {' | '.join(meta_parts)}")
        if artist_or_theme:
            lines.append(f"- 작가·주제: {artist_or_theme}")
        if characteristics:
            lines.append(f"- 전시 특성: {characteristics}")
        if highlight:
            lines.append(f"→ 관람 포인트: {highlight}")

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


def estimate_tokens(text: str) -> int:
    """한글/영문 혼합 프롬프트의 보수적 토큰 추정치 (API usage_metadata 없을 때 보조용)."""
    if not text:
        return 0
    ko_chars = len(re.findall(r"[가-힣ㄱ-ㅎㅏ-ㅣ]", text))
    other_chars = max(0, len(text) - ko_chars)
    return max(1, round(ko_chars * 0.72 + other_chars * 0.30))


def _is_transient_gemini_error(err: Exception) -> bool:
    msg = str(err or "").upper()
    return any(
        key in msg
        for key in ("429", "RESOURCE_EXHAUSTED", "RATE LIMIT", "QUOTA", "503", "UNAVAILABLE", "500", "INTERNAL", "TIMEOUT", "DEADLINE")
    )


def _extract_usage_tokens(resp, prompt_text: str, out_text: str) -> dict:
    um = getattr(resp, "usage_metadata", None)
    if um is not None:
        in_tok = int(getattr(um, "prompt_token_count", 0) or 0)
        out_tok = int(getattr(um, "candidates_token_count", 0) or 0)
        thk_tok = int(getattr(um, "thoughts_token_count", 0) or 0)
        tot_tok = int(getattr(um, "total_token_count", 0) or (in_tok + out_tok + thk_tok))
        if in_tok > 0 or out_tok > 0:
            return {
                "in_tokens": in_tok,
                "out_tokens": out_tok,
                "think_tokens": thk_tok,
                "total_tokens": tot_tok,
                "estimated": False,
            }
    in_est = estimate_tokens(prompt_text)
    out_est = estimate_tokens(out_text)
    return {
        "in_tokens": in_est,
        "out_tokens": out_est,
        "think_tokens": 0,
        "total_tokens": in_est + out_est,
        "estimated": True,
    }


def build_generation_config(
    model_name: str,
    response_schema: dict = None,
    max_output_tokens: int = 8192,
) -> types.GenerateContentConfig:
    kwargs = {"response_mime_type": "application/json", "max_output_tokens": max_output_tokens}
    if response_schema:
        kwargs["response_schema"] = response_schema
    if model_name.startswith("gemini-4-"):
        try:
            kwargs["thinking_config"] = types.ThinkingConfig(thinking_level="LOW")
        except Exception:
            pass
    return types.GenerateContentConfig(**kwargs)


def call_gemini_json_with_meta(
    prompt: str,
    response_schema: dict = None,
    section_name: str = "DEFAULT",
    max_output_tokens: int = 8192,
    allow_fallback: bool = True,
    client_override=None,
    sleep_fn=time.sleep,
    primary_max_attempts: int = 5,
    primary_backoffs: list = None,
    request_timeout_ms: int = 120_000,
) -> tuple:
    if client_override is not None:
        client = client_override
    else:
        _require_live_env(need_gemini=True, need_supabase=False)
        try:
            client = genai.Client(api_key=GEMINI_API_KEY, http_options=types.HttpOptions(timeout=request_timeout_ms))
        except Exception:
            client = genai.Client(api_key=GEMINI_API_KEY)

    primary_model = GEMINI_MODEL
    candidates = [primary_model]
    if allow_fallback:
        for m in ("gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"):
            if m and m not in candidates:
                candidates.append(m)

    last_err = None
    for idx, model_name in enumerate(candidates):
        if idx == 0:
            # 1순위(Gemini 4 Hydrogen) 고정 + 일시적 제한(429 등) 시 지수 백오프 재시도 (호출부 오버라이드 가능)
            max_attempts = max(1, int(primary_max_attempts))
            base_backoffs = list(primary_backoffs) if primary_backoffs is not None else [4, 8, 16, 32]
        else:
            max_attempts = 1 if model_name == "gemini-3.5-flash-lite" else 2
            base_backoffs = [5] if max_attempts == 2 else []

        for attempt in range(1, max_attempts + 1):
            try:
                print(f"[INFO][{section_name}] Trying Gemini model: {model_name} (attempt {attempt}/{max_attempts})")
                cfg = build_generation_config(model_name, response_schema, max_output_tokens=max_output_tokens) if client_override is None else None
                resp = client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=cfg,
                )
                text = (resp.text or "").strip()
                cleaned = re.sub(r"^```(?:json)?\s*", "", text)
                cleaned = re.sub(r"\s*```$", "", cleaned)
                start, end = cleaned.find("{"), cleaned.rfind("}")
                if start == -1 or end == -1:
                    raise ValueError(f"Invalid JSON from {model_name}:\n{text[:400]}")
                parsed = json.loads(cleaned[start : end + 1], strict=False)
                usage = _extract_usage_tokens(resp, prompt, text)
                is_fallback = model_name != primary_model
                meta = {
                    "section": section_name,
                    "model": model_name,
                    "primary_model": primary_model,
                    "fallback": is_fallback,
                    "attempts": attempt,
                    **usage,
                }
                est_tag = "~" if usage["estimated"] else ""
                print(
                    f"[GEMINI][{section_name}] model={model_name} | primary={primary_model} | "
                    f"fallback={'YES' if is_fallback else 'NO'} | attempts={attempt} | "
                    f"in_tokens={est_tag}{usage['in_tokens']} | out_tokens={est_tag}{usage['out_tokens']} | "
                    f"think_tokens={usage['think_tokens']} | total_tokens={est_tag}{usage['total_tokens']}"
                )
                return parsed, meta
            except Exception as e:
                print(f"[WARN][{section_name}] Model {model_name} attempt {attempt} failed: {e}")
                last_err = e
                if attempt < max_attempts:
                    base_wait = base_backoffs[min(attempt - 1, len(base_backoffs) - 1)]
                    wait_sec = base_wait + (0.0 if client_override is not None else random.uniform(0.2, 1.2))
                    if _is_transient_gemini_error(e):
                        print(f"[RETRY][{section_name}] Transient limit detected; backing off {wait_sec:.1f}s before retry on {model_name}")
                    sleep_fn(wait_sec)

    raise RuntimeError(f"[{section_name}] All Gemini models failed. Last error: {last_err}")


def call_gemini_json(
    prompt: str,
    response_schema: dict = None,
    section_name: str = "DEFAULT",
    max_output_tokens: int = 12288,
    primary_max_attempts: int = 5,
    primary_backoffs: list = None,
    request_timeout_ms: int = 120_000,
) -> tuple:
    parsed, meta = call_gemini_json_with_meta(
        prompt=prompt,
        response_schema=response_schema,
        section_name=section_name,
        max_output_tokens=max_output_tokens,
        primary_max_attempts=primary_max_attempts,
        primary_backoffs=primary_backoffs,
        request_timeout_ms=request_timeout_ms,
    )
    return parsed, meta["model"]


def format_macro_item(name: str, q: dict, suffix: str = "") -> str:
    if q["price"] is None:
        return f"{name}: 조회 실패"
    return f"{name}: {q['price']:,.2f}{suffix} ({q['change_pct']:+.2f}%)"


def format_qty(qty: float) -> str:
    return str(int(qty)) if float(qty).is_integer() else f"{qty:g}"


def format_signed_qty(delta: float) -> str:
    sign = "+" if delta > 0 else ("-" if delta < 0 else "")
    return f"{sign}{format_qty(abs(delta))}주"


SLOT_PRIORITY = {
    "CLOSE": 6,
    "WEEKEND": 5,
    "LATE": 4,
    "MID": 3,
    "OPEN": 2,
    "KR_CLOSE": 1,
}


def select_previous_trading_snapshot(prev_reports: list, today_str: str):
    """오늘(today_str) 이전 가장 최근 거래일의 대표 스냅샷을 선택한다.
    동일 날짜에 여러 세션 슬롯이 있으면 마감(CLOSE) > 주말(WEEKEND) > 최신 updated_at 순으로 우선한다.
    """
    candidates = []
    for rep in prev_reports or []:
        r_date = str(rep.get("report_date") or "")[:10]
        snap = rep.get("portfolio_snapshot")
        if not r_date or r_date >= today_str or not isinstance(snap, dict):
            continue
        if snap.get("total_eval_krw") is None and not snap.get("holdings"):
            continue
        candidates.append(rep)

    if not candidates:
        return None

    latest_prev_date = max(str(r.get("report_date") or "")[:10] for r in candidates)
    same_day = [r for r in candidates if str(r.get("report_date") or "")[:10] == latest_prev_date]
    same_day.sort(
        key=lambda r: (
            SLOT_PRIORITY.get(str(r.get("session_slot") or "").upper(), 0),
            str(r.get("updated_at") or ""),
        ),
        reverse=True,
    )
    return same_day[0]


def _holding_match_keys(item: dict) -> list:
    keys = []
    raw_t = str(item.get("raw_ticker") or "").strip().upper()
    disp_t = str(item.get("ticker") or "").strip().upper()
    if raw_t:
        keys.append(raw_t)
    if disp_t and disp_t not in keys:
        keys.append(disp_t)
    return keys


def compute_portfolio_delta(current_totals: dict, holding_details: list, prev_report: dict | None) -> dict:
    """현재 잔고·평가와 직전 거래일 스냅샷을 비교해 계좌·종목별 변동을 계산한다.
    기존(레거시) 스냅샷에 quantity/buy_krw가 없는 경우에도 안전하게 폴백한다.
    """
    if not prev_report or not isinstance(prev_report.get("portfolio_snapshot"), dict):
        for h in holding_details:
            h.update({
                "status": "UNCHANGED",
                "prev_quantity": None,
                "qty_delta": None,
                "prev_avg_price_krw": None,
                "avg_price_delta_krw": None,
                "prev_return_pct": None,
                "return_delta_pp": None,
                "prev_pnl_krw": None,
                "pnl_delta_krw": None,
                "prev_eval_krw": None,
                "eval_delta_krw": None,
            })
        return {
            "has_prev": False,
            "prev_report_key": None,
            "prev_report_date": None,
            "prev_session_slot": None,
            "total_eval_delta_krw": None,
            "total_buy_delta_krw": None,
            "total_pnl_delta_krw": None,
            "total_return_delta_pp": None,
            "us_eval_delta_krw": None,
            "us_return_delta_pp": None,
            "kr_eval_delta_krw": None,
            "kr_return_delta_pp": None,
            "new_holdings": [],
            "sold_holdings": [],
            "qty_changed_holdings": [],
        }

    prev_snap = prev_report["portfolio_snapshot"]
    prev_total_eval = float(prev_snap.get("total_eval_krw") or 0.0)
    prev_total_buy = float(prev_snap.get("total_buy_krw") or 0.0)
    prev_total_pnl = (
        float(prev_snap["total_pnl_krw"])
        if prev_snap.get("total_pnl_krw") is not None
        else (prev_total_eval - prev_total_buy)
    )
    prev_total_ret = float(prev_snap.get("total_return_pct") or 0.0)
    prev_us_eval = float(prev_snap.get("us_eval_krw") or 0.0)
    prev_us_ret = float(prev_snap.get("us_return_pct") or 0.0)
    prev_kr_eval = float(prev_snap.get("kr_eval_krw") or 0.0)
    prev_kr_ret = float(prev_snap.get("kr_return_pct") or 0.0)

    prev_holdings_raw = prev_snap.get("holdings") if isinstance(prev_snap.get("holdings"), list) else []
    prev_by_key = {}
    for idx, ph in enumerate(prev_holdings_raw):
        if not isinstance(ph, dict):
            continue
        for k in _holding_match_keys(ph):
            if k not in prev_by_key:
                prev_by_key[k] = (idx, ph)

    matched_prev_indices = set()
    new_holdings = []
    qty_changed_holdings = []

    for h in holding_details:
        prev_match = None
        for k in _holding_match_keys(h):
            if k in prev_by_key:
                prev_match = prev_by_key[k]
                break

        if prev_match is None:
            h.update({
                "status": "NEW",
                "prev_quantity": 0.0,
                "qty_delta": round(float(h["quantity"]), 4),
                "prev_avg_price_krw": None,
                "avg_price_delta_krw": None,
                "prev_return_pct": None,
                "return_delta_pp": None,
                "prev_pnl_krw": 0,
                "pnl_delta_krw": h["pnl_krw"],
                "prev_eval_krw": 0,
                "eval_delta_krw": h["eval_krw"],
            })
            new_holdings.append({
                "ticker": h["ticker"],
                "raw_ticker": h["raw_ticker"],
                "account_type": h["account_type"],
                "quantity": h["quantity"],
                "avg_price_krw": h["avg_price_krw"],
                "eval_krw": h["eval_krw"],
                "return_pct": h["return_pct"],
            })
            continue

        p_idx, ph = prev_match
        matched_prev_indices.add(p_idx)

        prev_qty = float(ph["quantity"]) if ph.get("quantity") is not None else None
        qty_delta = round(float(h["quantity"]) - prev_qty, 4) if prev_qty is not None else None

        prev_buy_krw = float(ph["buy_krw"]) if ph.get("buy_krw") is not None else None
        if ph.get("avg_price_krw") is not None:
            prev_avg = round(float(ph["avg_price_krw"]))
        elif prev_buy_krw is not None and prev_qty and prev_qty > 0:
            prev_avg = round(prev_buy_krw / prev_qty)
        else:
            prev_avg = None

        avg_delta = (h["avg_price_krw"] - prev_avg) if (prev_avg is not None and h.get("avg_price_krw") is not None) else None

        prev_ret = float(ph["return_pct"]) if ph.get("return_pct") is not None else None
        ret_delta_pp = round(float(h["return_pct"]) - prev_ret, 2) if prev_ret is not None else None

        if ph.get("eval_krw") is not None:
            prev_eval = round(float(ph["eval_krw"]))
        elif ph.get("eval_man") is not None:
            prev_eval = round(float(ph["eval_man"]) * 10000)
        else:
            prev_eval = None
        eval_delta = (h["eval_krw"] - prev_eval) if prev_eval is not None else None

        if ph.get("pnl_krw") is not None:
            prev_pnl = round(float(ph["pnl_krw"]))
        elif prev_eval is not None and prev_buy_krw is not None:
            prev_pnl = round(prev_eval - prev_buy_krw)
        else:
            prev_pnl = None
        pnl_delta = (h["pnl_krw"] - prev_pnl) if prev_pnl is not None else None

        if qty_delta is not None and abs(qty_delta) > 1e-6:
            status = "INCREASED" if qty_delta > 0 else "DECREASED"
            qty_changed_holdings.append({
                "ticker": h["ticker"],
                "raw_ticker": h["raw_ticker"],
                "account_type": h["account_type"],
                "status": status,
                "prev_quantity": prev_qty,
                "quantity": h["quantity"],
                "qty_delta": qty_delta,
                "prev_avg_price_krw": prev_avg,
                "avg_price_krw": h["avg_price_krw"],
                "avg_price_delta_krw": avg_delta,
            })
        else:
            status = "UNCHANGED"

        h.update({
            "status": status,
            "prev_quantity": prev_qty,
            "qty_delta": qty_delta,
            "prev_avg_price_krw": prev_avg,
            "avg_price_delta_krw": avg_delta,
            "prev_return_pct": prev_ret,
            "return_delta_pp": ret_delta_pp,
            "prev_pnl_krw": prev_pnl,
            "pnl_delta_krw": pnl_delta,
            "prev_eval_krw": prev_eval,
            "eval_delta_krw": eval_delta,
        })

    sold_holdings = []
    for idx, ph in enumerate(prev_holdings_raw):
        if idx in matched_prev_indices or not isinstance(ph, dict):
            continue
        prev_eval = (
            round(float(ph["eval_krw"]))
            if ph.get("eval_krw") is not None
            else (round(float(ph["eval_man"]) * 10000) if ph.get("eval_man") is not None else 0)
        )
        sold_holdings.append({
            "ticker": ph.get("ticker") or ph.get("raw_ticker") or "UNKNOWN",
            "raw_ticker": ph.get("raw_ticker") or ph.get("ticker") or "",
            "account_type": ph.get("account_type") or "",
            "status": "SOLD",
            "prev_quantity": float(ph["quantity"]) if ph.get("quantity") is not None else None,
            "prev_avg_price_krw": round(float(ph["avg_price_krw"])) if ph.get("avg_price_krw") is not None else None,
            "prev_eval_krw": prev_eval,
            "prev_pnl_krw": round(float(ph["pnl_krw"])) if ph.get("pnl_krw") is not None else None,
            "prev_return_pct": float(ph["return_pct"]) if ph.get("return_pct") is not None else None,
        })

    return {
        "has_prev": True,
        "prev_report_key": prev_report.get("report_key"),
        "prev_report_date": str(prev_report.get("report_date") or "")[:10],
        "prev_session_slot": prev_report.get("session_slot"),
        "total_eval_delta_krw": round(current_totals["total_eval"] - prev_total_eval),
        "total_buy_delta_krw": round(current_totals["total_buy"] - prev_total_buy),
        "total_pnl_delta_krw": round(current_totals["total_pnl"] - prev_total_pnl),
        "total_return_delta_pp": round(current_totals["total_ret"] - prev_total_ret, 2),
        "us_eval_delta_krw": round(current_totals["us_eval"] - prev_us_eval),
        "us_return_delta_pp": round(current_totals["us_ret"] - prev_us_ret, 2),
        "kr_eval_delta_krw": round(current_totals["kr_eval"] - prev_kr_eval),
        "kr_return_delta_pp": round(current_totals["kr_ret"] - prev_kr_ret, 2),
        "new_holdings": new_holdings,
        "sold_holdings": sold_holdings,
        "qty_changed_holdings": qty_changed_holdings,
    }


def normalize_comment_line(text: str) -> str:
    cleaned = re.sub(r"^\s*(?:→|->|•|-)\s*", "", (text or "").strip())
    return re.sub(r"\s*\n+\s*", " ", cleaned)


def detect_stock_slot(now_kst: datetime, requested_slot: str) -> str:
    req = (requested_slot or "AUTO").strip().upper()
    if req in SLOT_META:
        return req

    wd = now_kst.weekday()  # 0=Mon .. 4=Fri, 5=Sat, 6=Sun
    hr = now_kst.hour

    # 주말 휴장 구간: 토 10:00 ~ 월 14:59 KST (월요일 16:59 KR_CLOSE는 정상 실행)
    if (wd == 5 and hr >= 10) or wd == 6 or (wd == 0 and hr < 15):
        return "WEEKEND"
    if 15 <= hr <= 21:
        return "KR_CLOSE"
    if hr >= 22:
        return "OPEN"
    if 0 <= hr <= 1:
        return "MID"
    if 2 <= hr <= 4:
        return "LATE"
    return "CLOSE"


def assemble_market_summary(
    sync_notice: str,
    macro: dict,
    totals: dict,
    holding_details: list,
    macro_comment: str,
    holding_comments_list: list,
    delta_summary: dict | None = None,
) -> str:
    us_date = macro["S&P 500"].get("date") or macro["NASDAQ"].get("date") or ""
    kr_date = macro["KOSPI"].get("date") or ""
    fx_date = macro["USD/KRW"].get("date") or ""

    lines = [
        sync_notice,
        "",
        "[1. 한·미 주요 지수 및 거시 환경]",
        f"• 미국 증시 ({us_date} 기준)" if us_date else "• 미국 증시",
        f"- {format_macro_item('S&P 500', macro['S&P 500'])} / {format_macro_item('NASDAQ', macro['NASDAQ'])} / {format_macro_item('DOW 30', macro['DOW 30'])}",
        f"- {format_macro_item('US 10Y', macro['US 10Y'], '%')} / {format_macro_item('VIX', macro['VIX'])}",
        f"• 국내 증시 및 환율 (증시 {kr_date} / 환율 {fx_date} 기준)" if kr_date else "• 국내 증시 및 환율",
        f"- {format_macro_item('KOSPI', macro['KOSPI'])} / {format_macro_item('KOSDAQ', macro['KOSDAQ'])} / {format_macro_item('USD/KRW', macro['USD/KRW'], '원')}",
    ]

    mc = normalize_comment_line(macro_comment)
    if mc:
        lines.append(f"→ {mc}")

    has_prev = bool(delta_summary and delta_summary.get("has_prev"))
    us_pp_str = f", 전일비 {delta_summary['us_return_delta_pp']:+.2f}%p" if has_prev and delta_summary.get("us_return_delta_pp") is not None else ""
    kr_pp_str = f", 전일비 {delta_summary['kr_return_delta_pp']:+.2f}%p" if has_prev and delta_summary.get("kr_return_delta_pp") is not None else ""

    lines.extend([
        "",
        f"[2. 보유 {len(holding_details)}종목별 실시간 분석]",
        (
            f"• 전체 포트폴리오: 평가 {round(totals['total_eval']):,}원 / 매입 {round(totals['total_buy']):,}원 / "
            f"손익 {round(totals['total_pnl']):+,}원 ({totals['total_ret']:+.2f}%)"
        ),
    ])

    if has_prev:
        prev_label = f"{delta_summary['prev_report_date']} {delta_summary.get('prev_session_slot') or ''}".strip()
        lines.append(
            f"- 직전 스냅샷({prev_label}) 대비: "
            f"평가 {delta_summary['total_eval_delta_krw']:+,}원 / "
            f"손익 {delta_summary['total_pnl_delta_krw']:+,}원 / "
            f"수익률 {delta_summary['total_return_delta_pp']:+.2f}%p"
        )

    lines.append(
        f"- 계좌별: 해외 위탁 {round(totals['us_eval']):,}원 ({totals['us_ret']:+.2f}%{us_pp_str}) / "
        f"국내 ISA {round(totals['kr_eval']):,}원 ({totals['kr_ret']:+.2f}%{kr_pp_str})"
    )

    if has_prev:
        new_h = delta_summary.get("new_holdings") or []
        sold_h = delta_summary.get("sold_holdings") or []
        qty_h = delta_summary.get("qty_changed_holdings") or []
        if new_h or sold_h or qty_h:
            lines.append("• 직전 거래일 대비 포지션 변동:")
            for item in new_h:
                lines.append(
                    f"- [신규 편입] {item['ticker']}: {format_qty(item['quantity'])}주 매수 "
                    f"(평단 {item['avg_price_krw']:,}원 · 평가 {item['eval_krw']:,}원)"
                )
            for item in sold_h:
                qty_note = f"직전 {format_qty(item['prev_quantity'])}주" if item.get("prev_quantity") is not None else "직전 보유분"
                ret_note = f" · 직전 수익률 {item['prev_return_pct']:+.2f}%" if item.get("prev_return_pct") is not None else ""
                lines.append(f"- [전량 매도] {item['ticker']}: {qty_note} 전량 청산{ret_note}")
            for item in qty_h:
                act = "추가 매수" if item["status"] == "INCREASED" else "부분 매도"
                avg_part = ""
                if item.get("avg_price_delta_krw") is not None:
                    avg_part = f" · 평단 {item['avg_price_krw']:,}원 ({item['avg_price_delta_krw']:+,}원)"
                lines.append(
                    f"- [{act}] {item['ticker']}: {format_qty(item['prev_quantity'])}주 → {format_qty(item['quantity'])}주 "
                    f"({format_signed_qty(item['qty_delta'])}){avg_part}"
                )
        else:
            lines.append("- 포지션 변동: 신규 편입·전량 매도·수량 변동 없음")

    comment_map = {}
    for entry in holding_comments_list or []:
        if isinstance(entry, dict):
            key = str(entry.get("ticker") or "").strip().lower()
            val = normalize_comment_line(entry.get("comment") or "")
            if key and val:
                comment_map[key] = val

    for h in holding_details:
        acct_label = "해외 위탁" if h["account_type"] == "US" else "국내 ISA"
        tag_str = f" [{h['session_tag']}]" if h.get("session_tag") else ""
        unit_krw = h.get("unit_price_krw")
        if h["close_price"] is None:
            price_str = "시세 미수신"
        elif h["currency"] == "USD" or h["account_type"] == "US":
            krw_part = f"{unit_krw:,}원 " if unit_krw is not None else ""
            price_str = f"{krw_part}(${h['close_price']:,.2f}, {h['daily_change_pct']:+.2f}%){tag_str}"
        else:
            unit_disp = unit_krw if unit_krw is not None else round(h["close_price"])
            price_str = f"{unit_disp:,}원 ({h['daily_change_pct']:+.2f}%)"

        status_badge = ""
        if h.get("status") == "NEW":
            status_badge = " [신규 편입]"
        elif h.get("status") == "INCREASED" and h.get("qty_delta") is not None:
            status_badge = f" [추가 매수 {format_signed_qty(h['qty_delta'])}]"
        elif h.get("status") == "DECREASED" and h.get("qty_delta") is not None:
            status_badge = f" [부분 매도 {format_signed_qty(h['qty_delta'])}]"

        lines.append(
            f"• {h['ticker']}{status_badge} ({acct_label} · 비중 {h['weight_pct']}%): "
            f"{format_qty(h['quantity'])}주 | 1주당 현재가 {price_str}"
        )

        delta_bits = []
        if h.get("avg_price_krw"):
            if h.get("avg_price_delta_krw") is not None and h["avg_price_delta_krw"] != 0:
                delta_bits.append(f"1주당 평단 {h['avg_price_krw']:,}원 ({h['avg_price_delta_krw']:+,}원)")
            else:
                delta_bits.append(f"1주당 평단 {h['avg_price_krw']:,}원")
        pnl_delta_str = f", 전일비 {h['pnl_delta_krw']:+,}원" if h.get("pnl_delta_krw") is not None else ""
        ret_delta_str = f", 전일비 {h['return_delta_pp']:+.2f}%p" if h.get("return_delta_pp") is not None else ""
        avg_prefix = f"{' | '.join(delta_bits)} | " if delta_bits else ""
        buy_part = f" / 총 매입 {h['buy_krw']:,}원" if h.get("buy_krw") is not None else ""

        lines.append(
            f"- {avg_prefix}총 평가 {h['eval_krw']:,}원{buy_part} "
            f"(손익 {h['pnl_krw']:+,}원{pnl_delta_str} · 수익률 {h['return_pct']:+.2f}%{ret_delta_str})"
        )

        matched = comment_map.get(h["ticker"].lower()) or comment_map.get(h["raw_ticker"].lower())
        if not matched:
            t_norm = h["ticker"].lower().replace(" ", "")
            for ck, cv in comment_map.items():
                ck_norm = ck.replace(" ", "")
                if t_norm in ck_norm or ck_norm in t_norm:
                    matched = cv
                    break
        if matched:
            lines.append(f"→ {matched}")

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


# =========================================================
# MODE 1: STOCK LIVE REPORT (04. STOCKS — 5x/DAY + WEEKEND)
# =========================================================
def compute_holding_valuation(
    qty: float,
    buy_krw: float,
    close_price: float | None,
    is_us: bool,
    usdkrw: float,
) -> dict:
    """1주당 현재가·평단가와 종목 총 평가/매입/손익을 일관되게 분리 계산한다."""
    qty_val = float(qty or 0.0)
    buy_krw_int = round(float(buy_krw or 0.0))
    avg_price_krw = round(float(buy_krw) / qty_val) if qty_val > 0 else 0

    if close_price is None:
        unit_price_krw = avg_price_krw
        eval_krw_int = buy_krw_int
    elif is_us:
        unit_price_krw_raw = float(close_price) * float(usdkrw)
        unit_price_krw = round(unit_price_krw_raw)
        eval_krw_int = round(unit_price_krw_raw * qty_val)
    else:
        unit_price_krw = round(float(close_price))
        eval_krw_int = round(float(close_price) * qty_val)

    pnl_krw_int = eval_krw_int - buy_krw_int
    return_pct = round((pnl_krw_int / buy_krw_int * 100.0), 2) if buy_krw_int > 0 else 0.0
    eval_man = round(eval_krw_int / 10000)

    return {
        "unit_price_krw": unit_price_krw,
        "avg_price_krw": avg_price_krw,
        "buy_krw": buy_krw_int,
        "eval_krw": eval_krw_int,
        "pnl_krw": pnl_krw_int,
        "eval_man": eval_man,
        "return_pct": return_pct,
    }


def _enrich_pick_quote(item: dict) -> dict:
    """추천 종목의 전일 종가 및 일간 변동률을 yfinance로 조회해 덧붙인다."""
    raw_ticker = str(item.get("ticker") or "").strip().upper()
    market = str(item.get("market") or "US").strip().upper()
    if not raw_ticker:
        return item

    candidates = []
    if market == "KR" or re.fullmatch(r"\d{6}", raw_ticker):
        code = re.sub(r"\.(KS|KQ)$", "", raw_ticker)
        candidates = [f"{code}.KS", f"{code}.KQ"]
        currency = "KRW"
    else:
        candidates = [raw_ticker]
        currency = "USD"

    quote = None
    for sym in candidates:
        q = fetch_quote(sym, prepost=False)
        if q and q.get("price") is not None:
            quote = q
            break

    if quote:
        price = float(quote["price"])
        chg = quote.get("change_pct")
        chg_f = round(float(chg), 2) if chg is not None else None
        prev_c = quote.get("prev_close")
        if prev_c is None and chg_f is not None and (100.0 + chg_f) != 0:
            prev_c = price / (1.0 + chg_f / 100.0)
        item["last_price"] = round(price, 0 if currency == "KRW" else 2)
        item["prev_close"] = round(float(prev_c), 0 if currency == "KRW" else 2) if prev_c is not None else item["last_price"]
        item["change_pct"] = chg_f
        item["currency"] = currency
    return item


def normalize_daily_picks(result: dict) -> dict:
    """당일 특이점 기반 추천 단일주 5종 및 ETF 3종 응답을 정규화한다."""
    catalyst = normalize_comment_line(str(result.get("daily_catalyst") or ""))
    stocks_out = []
    for entry in (result.get("recommended_stocks") or [])[:5]:
        if not isinstance(entry, dict):
            continue
        ticker = str(entry.get("ticker") or "").strip()
        name = str(entry.get("name") or "").strip()
        market = str(entry.get("market") or "").strip().upper()
        cat = normalize_comment_line(str(entry.get("catalyst") or ""))
        reason = normalize_comment_line(str(entry.get("reason") or ""))
        if ticker or name:
            stocks_out.append({
                "ticker": ticker or name,
                "name": name or ticker,
                "market": market or "US",
                "catalyst": cat,
                "reason": reason,
            })

    etfs_out = []
    for entry in (result.get("recommended_etfs") or [])[:3]:
        if not isinstance(entry, dict):
            continue
        ticker = str(entry.get("ticker") or "").strip()
        name = str(entry.get("name") or "").strip()
        market = str(entry.get("market") or "").strip().upper()
        category = normalize_comment_line(str(entry.get("category") or ""))
        reason = normalize_comment_line(str(entry.get("reason") or ""))
        if ticker or name:
            etfs_out.append({
                "ticker": ticker or name,
                "name": name or ticker,
                "market": market or "US",
                "category": category,
                "reason": reason,
            })

    return {
        "daily_catalyst": catalyst,
        "recommended_stocks": [_enrich_pick_quote(x) for x in stocks_out],
        "recommended_etfs": [_enrich_pick_quote(x) for x in etfs_out],
    }


def run_stock_report(requested_slot: str = "AUTO"):
    now_kst = datetime.now(KST)
    today_str = now_kst.strftime("%Y-%m-%d")
    time_hm = now_kst.strftime("%H:%M")
    weekday_ko = WEEKDAYS_KO[now_kst.weekday()]
    slot = detect_stock_slot(now_kst, requested_slot)
    slot_info = SLOT_META[slot]
    report_key = f"{today_str}_{slot}"
    kiwoom_synced = os.environ.get("KIWOOM_SYNCED", "").lower() == "true"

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
    macro = {name: fetch_quote(sym, prepost=False) for name, sym in macro_tickers.items()}
    usdkrw = macro["USD/KRW"]["price"] or 1350.0

    holdings_rows = sb_select("portfolio_holdings", {"select": "*"})
    sync_status = build_portfolio_sync_status(holdings_rows, now_kst, just_synced=kiwoom_synced)

    total_buy, total_eval = 0, 0
    us_buy, us_eval = 0, 0
    kr_buy, kr_eval = 0, 0
    holding_details = []

    for row in holdings_rows:
        is_us = row["account_type"] == "US" or row["currency"] == "USD"
        q = fetch_quote(row["ticker"], prepost=is_us)
        qty = float(row["quantity"])
        buy_krw_raw = float(row["total_buy_krw"])
        price = q["price"]
        val = compute_holding_valuation(qty, buy_krw_raw, price, is_us=is_us, usdkrw=usdkrw)

        total_buy += val["buy_krw"]
        total_eval += val["eval_krw"]
        if row["account_type"] == "US":
            us_buy += val["buy_krw"]
            us_eval += val["eval_krw"]
        else:
            kr_buy += val["buy_krw"]
            kr_eval += val["eval_krw"]

        holding_details.append({
            "ticker": row["display_name"],
            "raw_ticker": row["ticker"],
            "account_type": row["account_type"],
            "currency": row["currency"],
            "quantity": qty,
            "unit_price_krw": val["unit_price_krw"],
            "avg_price_krw": val["avg_price_krw"],
            "close_price": price,
            "daily_change_pct": q["change_pct"],
            "session_tag": q.get("session_tag", ""),
            "quote_date": q["date"],
            "buy_krw": val["buy_krw"],
            "eval_krw": val["eval_krw"],
            "pnl_krw": val["pnl_krw"],
            "eval_man": val["eval_man"],
            "return_pct": val["return_pct"],
        })

    for h in holding_details:
        h["weight_pct"] = round((h["eval_krw"] / total_eval * 100.0), 1) if total_eval > 0 else 0.0
    holding_details.sort(key=lambda x: x["eval_krw"], reverse=True)

    total_pnl = total_eval - total_buy
    total_ret = (total_pnl / total_buy * 100.0) if total_buy else 0.0
    us_pnl = us_eval - us_buy
    us_ret = (us_pnl / us_buy * 100.0) if us_buy else 0.0
    kr_pnl = kr_eval - kr_buy
    kr_ret = (kr_pnl / kr_buy * 100.0) if kr_buy else 0.0

    current_totals = {
        "total_buy": total_buy,
        "total_eval": total_eval,
        "total_pnl": total_pnl,
        "total_ret": total_ret,
        "us_buy": us_buy,
        "us_eval": us_eval,
        "us_pnl": us_pnl,
        "us_ret": us_ret,
        "kr_buy": kr_buy,
        "kr_eval": kr_eval,
        "kr_pnl": kr_pnl,
        "kr_ret": kr_ret,
    }

    prev_report = None
    try:
        recent_prev_rows = sb_select(
            "stock_reports",
            {
                "select": "report_key,report_date,session_slot,updated_at,portfolio_snapshot",
                "report_date": f"lt.{today_str}",
                "order": "report_date.desc,updated_at.desc",
                "limit": 15,
            },
        )
        prev_report = select_previous_trading_snapshot(recent_prev_rows, today_str)
    except Exception as e:
        print(f"[WARN] previous trading snapshot fetch failed: {e}")

    delta_summary = compute_portfolio_delta(current_totals, holding_details, prev_report)

    history_map = {}
    try:
        old_briefs = sb_select("morning_briefings", {"select": "brief_date,portfolio_snapshot", "order": "brief_date.asc", "limit": 20})
        for b in old_briefs:
            snap = b.get("portfolio_snapshot") or {}
            if snap.get("total_buy_krw") and snap.get("total_eval_krw"):
                mmdd = b["brief_date"][5:10]
                history_map[mmdd] = {
                    "date": mmdd,
                    "buy": round(float(snap["total_buy_krw"]) / 10000),
                    "eval": round(float(snap["total_eval_krw"]) / 10000),
                }
    except Exception:
        pass

    try:
        prev_stocks = sb_select("stock_reports", {"select": "report_date,portfolio_snapshot", "order": "report_date.asc", "limit": 30})
        for s in prev_stocks:
            snap = s.get("portfolio_snapshot") or {}
            if snap.get("total_buy_krw") and snap.get("total_eval_krw"):
                mmdd = s["report_date"][5:10]
                history_map[mmdd] = {
                    "date": mmdd,
                    "buy": round(float(snap["total_buy_krw"]) / 10000),
                    "eval": round(float(snap["total_eval_krw"]) / 10000),
                }
    except Exception as e:
        print(f"[WARN] stock_reports history fetch failed: {e}")

    today_mmdd = today_str[5:10]
    for k, v in list(history_map.items()):
        if isinstance(v, dict) and not v.get("full_date") and len(k) == 5 and "-" in k:
            v["full_date"] = f"{today_str[:4]}-{k}"
    history_map[today_mmdd] = {
        "date": today_mmdd,
        "full_date": today_str,
        "buy": round(total_buy / 10000),
        "eval": round(total_eval / 10000),
    }
    history_list = sorted(history_map.values(), key=lambda x: x.get("full_date") or x.get("date") or "")[-30:]

    portfolio_snapshot = {
        "usdkrw": round(float(usdkrw), 2),
        "total_buy_krw": round(total_buy),
        "total_eval_krw": round(total_eval),
        "total_pnl_krw": round(total_pnl),
        "total_return_pct": round(total_ret, 2),
        "us_buy_krw": round(us_buy),
        "us_eval_krw": round(us_eval),
        "us_pnl_krw": round(us_pnl),
        "us_return_pct": round(us_ret, 2),
        "kr_buy_krw": round(kr_buy),
        "kr_eval_krw": round(kr_eval),
        "kr_pnl_krw": round(kr_pnl),
        "kr_return_pct": round(kr_ret, 2),
        "prev_comparison": delta_summary,
        "history": history_list,
        "holdings": [
            {
                "ticker": h["ticker"],
                "raw_ticker": h["raw_ticker"],
                "account_type": h["account_type"],
                "currency": h["currency"],
                "quantity": h["quantity"],
                "unit_price_krw": h["unit_price_krw"],
                "avg_price_krw": h["avg_price_krw"],
                "buy_krw": h["buy_krw"],
                "eval_krw": h["eval_krw"],
                "pnl_krw": h["pnl_krw"],
                "eval_man": h["eval_man"],
                "return_pct": h["return_pct"],
                "daily_change_pct": h["daily_change_pct"],
                "weight_pct": h["weight_pct"],
                "close_price": h["close_price"],
                "session_tag": h["session_tag"],
                "status": h["status"],
                "prev_quantity": h["prev_quantity"],
                "qty_delta": h["qty_delta"],
                "prev_avg_price_krw": h["prev_avg_price_krw"],
                "avg_price_delta_krw": h["avg_price_delta_krw"],
                "prev_return_pct": h["prev_return_pct"],
                "return_delta_pp": h["return_delta_pp"],
                "prev_pnl_krw": h["prev_pnl_krw"],
                "pnl_delta_krw": h["pnl_delta_krw"],
                "prev_eval_krw": h["prev_eval_krw"],
                "eval_delta_krw": h["eval_delta_krw"],
            }
            for h in holding_details
        ],
    }

    if slot == "KR_CLOSE":
        market_news = fetch_google_news_rss("코스피 코스닥 원달러 환율 마감 미국 선물 프리마켓 when:1d", limit=6)
    else:
        market_news = fetch_google_news_rss("미국 증시 나스닥 연준 엔비디아 구글 빅테크 when:1d", limit=6)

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
    holdings_compact_lines = []
    for h in holding_details:
        qty_delta_txt = f"({format_signed_qty(h['qty_delta'])})" if h.get("qty_delta") else ""
        ret_delta_txt = f"(전일비{h['return_delta_pp']:+.2f}%p)" if h.get("return_delta_pp") is not None else ""
        holdings_compact_lines.append(
            f"- {h['ticker']}|{h['account_type']}|{h['status']}|{format_qty(h['quantity'])}주{qty_delta_txt}"
            f"|현재가{h['unit_price_krw']:,}원|평단{h['avg_price_krw']:,}원|총평가{h['eval_krw']:,}원"
            f"|비중{h['weight_pct']}%|일간{h['daily_change_pct']:+.2f}%"
            f"|누적{h['return_pct']:+.2f}%{ret_delta_txt}|{h['session_tag']}"
        )
    holdings_compact = "\n".join(holdings_compact_lines)

    if delta_summary["has_prev"]:
        delta_lines = [
            f"기준 스냅샷: {delta_summary['prev_report_date']} ({delta_summary.get('prev_session_slot') or '-'})",
            (
                f"전체 변동: 평가 {delta_summary['total_eval_delta_krw']:+,}원 / "
                f"손익 {delta_summary['total_pnl_delta_krw']:+,}원 / "
                f"수익률 {delta_summary['total_return_delta_pp']:+.2f}%p "
                f"(해외 {delta_summary['us_return_delta_pp']:+.2f}%p, 국내ISA {delta_summary['kr_return_delta_pp']:+.2f}%p)"
            ),
        ]
        if delta_summary["new_holdings"]:
            delta_lines.append("신규 편입: " + ", ".join(f"{x['ticker']}({format_qty(x['quantity'])}주)" for x in delta_summary["new_holdings"]))
        if delta_summary["sold_holdings"]:
            delta_lines.append("전량 매도: " + ", ".join(x["ticker"] for x in delta_summary["sold_holdings"]))
        if delta_summary["qty_changed_holdings"]:
            delta_lines.append(
                "수량 변동: " + ", ".join(
                    f"{x['ticker']}({format_signed_qty(x['qty_delta'])})"
                    for x in delta_summary["qty_changed_holdings"]
                )
            )
        delta_compact = "\n".join(delta_lines)
    else:
        delta_compact = "(비교 가능한 직전 거래일 스냅샷 없음)"

    legacy_prompt = build_stock_legacy_monolithic_prompt(
        today_str=today_str,
        weekday_ko=weekday_ko,
        time_hm=time_hm,
        slot=slot,
        slot_info=slot_info,
        sync_label=sync_status["label"],
        macro_compact=macro_compact,
        current_totals=current_totals,
        holding_details=holding_details,
        holdings_compact=holdings_compact,
        delta_compact=delta_compact,
        market_news=market_news,
    )
    print(f"[TOKEN_COMPARE] Legacy monolithic input ≈ {estimate_tokens(legacy_prompt)} tokens ({len(legacy_prompt)} chars)")

    result, used_model, section_metas = generate_stock_report_chunked(
        today_str=today_str,
        weekday_ko=weekday_ko,
        time_hm=time_hm,
        slot=slot,
        slot_info=slot_info,
        sync_label=sync_status["label"],
        macro_compact=macro_compact,
        current_totals=current_totals,
        holding_details=holding_details,
        holdings_compact=holdings_compact,
        delta_compact=delta_compact,
        market_news=market_news,
    )
    portfolio_snapshot["daily_picks"] = normalize_daily_picks(result)
    portfolio_snapshot["generation_meta"] = {
        "mode": "chunked_3sections",
        "primary_model": GEMINI_MODEL,
        "legacy_est_in_tokens": estimate_tokens(legacy_prompt),
        "sections": section_metas,
    }

    market_summary = assemble_market_summary(
        sync_notice=sync_status["notice"],
        macro=macro,
        totals=current_totals,
        holding_details=holding_details,
        macro_comment=result.get("macro_comment", ""),
        holding_comments_list=result.get("holding_comments", []),
        delta_summary=delta_summary,
    )

    sb_upsert(
        "stock_reports",
        "report_key",
        {
            "report_key": report_key,
            "report_date": today_str,
            "session_slot": slot,
            "headline": result.get("headline", f"{today_str} ({weekday_ko}) {slot_info['label']} 주식 리포트"),
            "market_summary": market_summary,
            "strategy_action": result.get("strategy_action", ""),
            "portfolio_snapshot": portfolio_snapshot,
            "kiwoom_synced": kiwoom_synced,
            "generated_model": used_model,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    print(f"[OK] stock_reports upserted for {report_key} (kiwoom_synced={kiwoom_synced}, model={used_model})")
    send_web_push(
        title=f"[주식] {slot_info['label']}",
        body=result.get("headline", "실시간 주식 리포트가 발행되었습니다."),
        url="/#report-stocks",
        tag="bc7800-stock",
    )


def build_stock_legacy_monolithic_prompt(
    today_str: str,
    weekday_ko: str,
    time_hm: str,
    slot: str,
    slot_info: dict,
    sync_label: str,
    macro_compact: str,
    current_totals: dict,
    holding_details: list,
    holdings_compact: str,
    delta_compact: str,
    market_news: list,
) -> str:
    return f"""너는 미국 주식·국내 ISA ETF 개인 투자자의 실시간 포트폴리오 전략가다.
기준 시각: {today_str} ({weekday_ko}) {time_hm} KST
현재 세션: [{slot}] {slot_info['label']}
세션 분석 초점: {slot_info['focus']}
투자자 운용 원칙: 해외 위탁종합 + 중개형 ISA 병행, 장기 우상향 ETF 적립식 + 대형 단일주 매수, 단일 종목 비중 40% 이하 유지.
규칙: 한국어 고밀도 평문 작성. 보유 계좌 수치는 제공 데이터 외 창작 금지. 마크다운 기호(**, ##) 절대 금지. 모든 불릿(•), 하위항목(-), 시사점(→)은 반드시 실제 줄바꿈(\\n)으로 구분하라.

[거시 지표]
{macro_compact}

[실시간 포트폴리오 ({sync_label})]
총 평가 {round(current_totals['total_eval']):,}원 (손익 {round(current_totals['total_pnl']):+,}원, {current_totals['total_ret']:+.2f}%) | 해외 {current_totals['us_ret']:+.2f}% | 국내ISA {current_totals['kr_ret']:+.2f}%
{holdings_compact}

[직전 거래일 스냅샷 대비 변동]
{delta_compact}

[최근 증시 헤드라인]
{chr(10).join(market_news) if market_news else "(없음)"}

[필드별 작성 규칙]
1. headline: "{today_str} ({weekday_ko}) {slot_info['label']} — 핵심 장세 및 계좌 대응 한 줄 요약"
2. macro_comment: 현재 세션({slot_info['label']}) 기준 한·미 증시·금리(US10Y)·VIX·환율 흐름 핵심 해석 2~3문장.
3. holding_comments: 보유 종목 {len(holding_details)}개 전체에 대해 ticker(위 이름 그대로)와 comment(현재가 흐름·비중·직전 거래일 대비 수량/수익률 변동 기준 1~2문장 전략 코멘트)를 빠짐없이 반환.
4. strategy_action: 아래 2개 소제목 형식으로 지금 시점의 구체적 대응 방향 작성:
   [A. {slot_info['label']} 핵심 대응 전략]
   • 비중·매매 포지션: ...
   • 레버리지·변동성 관리 (QLD·나스닥100 등): ...
   • 핵심 관찰 지표 및 트리거: ...
   [B. 다음 업데이트 전 체크포인트]
   • 체크 항목 1~2건
   → 최종 실행 한 줄 결론
5. daily_catalyst: 오늘 장 특이점(거시 지표·섹터 로테이션·수급·단일주 급등락/실적 이슈) 핵심 요약 2~3문장.
6. recommended_stocks: 오늘 장 특이점과 실적·모멘텀 분석을 바탕으로 주목할 단일주 정확히 5종목 (빅테크·초대형주에만 편중하지 말고, 당일 특이사항·실적·수급 모멘텀이 있는 중소형 성장주를 최소 2종 이상 혼합, 현재 보유 종목과 중복 최소화). 각 항목에 ticker, name, market("US" 또는 "KR"), catalyst(당일 핵심 이슈 1구절), reason(선정 근거 및 리스크·체크포인트 1~2문장) 작성.
7. recommended_etfs: 오늘 장세 대응 및 기존 포트폴리오(해외 위탁 + 중개형 ISA) 보완에 적합한 ETF 정확히 3종목 (지수·배당·섹터·채권/헤지 등 역할 분산). 각 항목에 ticker, name, market("US" 또는 "KR"), category(역할 분류), reason(장세 기반 추천 근거 및 보완 역할 1~2문장) 작성.
"""


def build_stock_s1_prompt(
    today_str: str,
    weekday_ko: str,
    time_hm: str,
    slot: str,
    slot_info: dict,
    macro_compact: str,
    current_totals: dict,
    delta_one_line: str,
    market_news: list,
) -> str:
    headlines = "\n".join(market_news[:5]) if market_news else "(없음)"
    return f"""[섹션 ① 시장·포트폴리오 총평] 마크다운(**, ##) 금지. 수치 창작 금지. 한국어 간결 JSON.
시각:{today_str}({weekday_ko}) {time_hm} KST | 세션:[{slot}] {slot_info['label']}
초점:{slot_info['focus']}
[거시]{macro_compact}
[계좌요약]평가 {round(current_totals['total_eval']):,}원 / 손익 {round(current_totals['total_pnl']):+,}원 ({current_totals['total_ret']:+.2f}%) | US {current_totals['us_ret']:+.2f}% | ISA {current_totals['kr_ret']:+.2f}%
[변동]{delta_one_line}
[헤드라인]
{headlines}
출력:
- headline: "{today_str} ({weekday_ko}) {slot_info['label']} — 한 줄 요약"
- macro_comment: 한·미 지수·금리·VIX·환율 핵심 해석 2문장
- daily_catalyst: 오늘 장 특이점(수급·섹터·이슈) 2문장"""


def build_stock_s2_prompt(
    slot_info: dict,
    holdings_compact: str,
    position_changes_line: str,
    holding_count: int,
) -> str:
    return f"""[섹션 ② 보유 종목별 핵심 변동 분석] 마크다운(**, ##) 금지. 수치 창작 금지. 한국어 간결 JSON.
세션:{slot_info['label']} | 종목수:{holding_count}
[포지션변동]{position_changes_line}
[보유종목]
{holdings_compact}
출력:
- holding_comments: 위 {holding_count}개 종목 전체에 대해 ticker(원문 그대로)와 comment(흐름·비중·전일비 기반 1~2문장)를 누락 없이 반환."""


def build_stock_s3_prompt(
    slot_info: dict,
    macro_compact: str,
    risk_summary: str,
    daily_catalyst: str,
    held_tickers_csv: str,
) -> str:
    return f"""[섹션 ③ 리스크 점검 및 액션 가이드] 마크다운(**, ##) 금지. 한국어 간결 JSON.
세션:{slot_info['label']} | 원칙:해외위탁+ISA 병행, ETF 적립식+대형 단일주, 단일비중 40% 이하
[거시요약]{macro_compact}
[리스크요약]{risk_summary}
[당일특이점]{daily_catalyst}
[보유티커(중복피함)]{held_tickers_csv}
출력:
- strategy_action: 실제 줄바꿈(\\n)으로 구분:
[A. {slot_info['label']} 핵심 대응 전략]
• 비중·매매 포지션: ...
• 레버리지·변동성 관리: ...
• 관찰 지표·트리거: ...
[B. 다음 업데이트 전 체크포인트]
• 체크 1~2건
→ 최종 실행 한 줄 결론
- recommended_stocks: 단일주 정확히 5종(빅테크·대형주 편중 금지, 당일 특이사항·모멘텀 있는 중소형 성장주 최소 2종 이상 혼합, 보유티커 중복 회피; ticker,name,market[US/KR],catalyst,reason 1문장)
- recommended_etfs: 보완 ETF 정확히 3종(ticker,name,market[US/KR],category,reason 1문장)"""


def generate_stock_report_chunked(
    today_str: str,
    weekday_ko: str,
    time_hm: str,
    slot: str,
    slot_info: dict,
    sync_label: str,
    macro_compact: str,
    current_totals: dict,
    holding_details: list,
    holdings_compact: str,
    delta_compact: str,
    market_news: list,
    client_override=None,
    sleep_fn=time.sleep,
) -> tuple:
    # S1: 최소 슬라이스(거시 + 계좌합계 + 헤드라인 5건)
    delta_lines = [ln.strip() for ln in delta_compact.splitlines() if ln.strip()]
    delta_one_line = " / ".join(delta_lines[:2]) if delta_lines else "(변동 없음)"
    s1_prompt = build_stock_s1_prompt(
        today_str, weekday_ko, time_hm, slot, slot_info, macro_compact, current_totals, delta_one_line, market_news
    )
    s1_res, s1_meta = call_gemini_json_with_meta(
        s1_prompt,
        response_schema=STOCK_S1_OVERVIEW_SCHEMA,
        section_name="S1_OVERVIEW",
        max_output_tokens=2048,
        client_override=client_override,
        sleep_fn=sleep_fn,
    )

    sleep_fn(1.5 if client_override is None else 0.0)

    # S2: 최소 슬라이스(보유종목 컴팩트 + 포지션 변동만)
    pos_changes = [ln.strip() for ln in delta_lines[2:] if ln.strip()]
    pos_changes_line = " / ".join(pos_changes) if pos_changes else "신규/매도/수량변동 없음"
    s2_prompt = build_stock_s2_prompt(slot_info, holdings_compact, pos_changes_line, len(holding_details))
    s2_res, s2_meta = call_gemini_json_with_meta(
        s2_prompt,
        response_schema=STOCK_S2_HOLDINGS_SCHEMA,
        section_name="S2_HOLDINGS",
        max_output_tokens=3072,
        client_override=client_override,
        sleep_fn=sleep_fn,
    )

    sleep_fn(1.5 if client_override is None else 0.0)

    # S3: 최소 슬라이스(리스크/비중 요약 + S1 특이점 + 보유 티커)
    top_weight = max((h.get("weight_pct", 0) for h in holding_details), default=0)
    top_name = holding_details[0]["ticker"] if holding_details else "-"
    risk_summary = (
        f"총평가 {round(current_totals['total_eval']):,}원({current_totals['total_ret']:+.2f}%), "
        f"최대비중 {top_name} {top_weight}%(한도40%), US {current_totals['us_ret']:+.2f}% / ISA {current_totals['kr_ret']:+.2f}%"
    )
    held_tickers_csv = ", ".join(h["ticker"] for h in holding_details)
    daily_catalyst = normalize_comment_line(str(s1_res.get("daily_catalyst") or ""))
    s3_prompt = build_stock_s3_prompt(slot_info, macro_compact, risk_summary, daily_catalyst, held_tickers_csv)
    s3_res, s3_meta = call_gemini_json_with_meta(
        s3_prompt,
        response_schema=STOCK_S3_STRATEGY_SCHEMA,
        section_name="S3_STRATEGY",
        max_output_tokens=4096,
        client_override=client_override,
        sleep_fn=sleep_fn,
    )

    metas = [s1_meta, s2_meta, s3_meta]
    primary_hits = sum(1 for m in metas if not m["fallback"])
    fallback_hits = sum(1 for m in metas if m["fallback"])
    total_in = sum(m["in_tokens"] for m in metas)
    total_out = sum(m["out_tokens"] for m in metas)
    max_single_in = max(m["in_tokens"] for m in metas)
    used_model = GEMINI_MODEL if fallback_hits == 0 else f"{s1_meta['model']} (partial-fallback)"

    print(
        f"[GEMINI][STOCK_SUMMARY] sections_on_primary={primary_hits}/{len(metas)} | "
        f"fallback_count={fallback_hits} | total_in={total_in} | total_out={total_out} | max_single_in={max_single_in}"
    )

    merged = {
        "headline": s1_res.get("headline") or f"{today_str} ({weekday_ko}) {slot_info['label']} 주식 리포트",
        "macro_comment": s1_res.get("macro_comment") or "",
        "daily_catalyst": daily_catalyst,
        "holding_comments": s2_res.get("holding_comments") or [],
        "strategy_action": s3_res.get("strategy_action") or "",
        "recommended_stocks": s3_res.get("recommended_stocks") or [],
        "recommended_etfs": s3_res.get("recommended_etfs") or [],
    }
    return merged, used_model, metas


def run_dry_run_stock_test() -> None:
    """오프라인으로 분할 생성 전/후 토큰 추정치, 429 지수 백오프 재시도, 섹션 조립을 검증한다."""
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    now_kst = datetime.now(KST)
    today_str = now_kst.strftime("%Y-%m-%d")
    time_hm = now_kst.strftime("%H:%M")
    weekday_ko = WEEKDAYS_KO[now_kst.weekday()]
    slot = "KR_CLOSE"
    slot_info = SLOT_META[slot]

    macro = {
        "S&P 500": {"price": 5980.12, "change_pct": 0.42, "date": today_str},
        "NASDAQ": {"price": 19420.55, "change_pct": 0.68, "date": today_str},
        "DOW 30": {"price": 43810.0, "change_pct": 0.15, "date": today_str},
        "US 10Y": {"price": 4.21, "change_pct": -0.04, "date": today_str},
        "VIX": {"price": 14.3, "change_pct": -3.1, "date": today_str},
        "KOSPI": {"price": 2518.4, "change_pct": 0.54, "date": today_str},
        "KOSDAQ": {"price": 712.8, "change_pct": 0.31, "date": today_str},
        "USD/KRW": {"price": 1384.5, "change_pct": -0.18, "date": today_str},
    }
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
    holding_details = [
        {"ticker": "QLD", "raw_ticker": "QLD", "account_type": "US", "currency": "USD", "quantity": 50, "unit_price_krw": 158000, "avg_price_krw": 128000, "close_price": 114.12, "daily_change_pct": 1.35, "session_tag": "정규장", "buy_krw": 6400000, "eval_krw": 7900000, "pnl_krw": 1500000, "return_pct": 23.44, "weight_pct": 36.1, "status": "UNCHANGED", "qty_delta": 0, "return_delta_pp": 1.12, "pnl_delta_krw": 75000, "avg_price_delta_krw": 0},
        {"ticker": "GOOGL", "raw_ticker": "GOOGL", "account_type": "US", "currency": "USD", "quantity": 16, "unit_price_krw": 268000, "avg_price_krw": 222000, "close_price": 193.57, "daily_change_pct": 0.92, "session_tag": "정규장", "buy_krw": 3552000, "eval_krw": 4288000, "pnl_krw": 736000, "return_pct": 20.72, "weight_pct": 19.6, "status": "UNCHANGED", "qty_delta": 0, "return_delta_pp": 0.65, "pnl_delta_krw": 28000, "avg_price_delta_krw": 0},
        {"ticker": "JEPQ", "raw_ticker": "JEPQ", "account_type": "US", "currency": "USD", "quantity": 32, "unit_price_krw": 77250, "avg_price_krw": 70000, "close_price": 55.80, "daily_change_pct": 0.25, "session_tag": "정규장", "buy_krw": 2240000, "eval_krw": 2472000, "pnl_krw": 232000, "return_pct": 10.36, "weight_pct": 11.3, "status": "INCREASED", "qty_delta": 2, "return_delta_pp": -0.15, "pnl_delta_krw": 6000, "avg_price_delta_krw": 450},
        {"ticker": "TIGER 미국나스닥100", "raw_ticker": "133690.KS", "account_type": "KR_ISA", "currency": "KRW", "quantity": 50, "unit_price_krw": 144400, "avg_price_krw": 126160, "close_price": 144400, "daily_change_pct": 0.62, "session_tag": "종가", "buy_krw": 6308000, "eval_krw": 7220000, "pnl_krw": 912000, "return_pct": 14.46, "weight_pct": 33.0, "status": "UNCHANGED", "qty_delta": 0, "return_delta_pp": 0.42, "pnl_delta_krw": 30000, "avg_price_delta_krw": 0},
    ]
    current_totals = {
        "total_buy": 18500000, "total_eval": 21880000, "total_pnl": 3380000, "total_ret": 18.27,
        "us_buy": 12192000, "us_eval": 14660000, "us_pnl": 2468000, "us_ret": 20.24,
        "kr_buy": 6308000, "kr_eval": 7220000, "kr_pnl": 912000, "kr_ret": 14.46,
    }
    holdings_compact = "\n".join(
        f"- {h['ticker']}|{h['account_type']}|{h['status']}|{format_qty(h['quantity'])}주|현재가{h['unit_price_krw']:,}원|평단{h['avg_price_krw']:,}원|총평가{h['eval_krw']:,}원|비중{h['weight_pct']}%|일간{h['daily_change_pct']:+.2f}%|누적{h['return_pct']:+.2f}%"
        for h in holding_details
    )
    delta_compact = "기준 스냅샷: 2026-12-18 (CLOSE)\n전체 변동: 평가 +139,000원 / 손익 +139,000원 / 수익률 +0.75%p\n수량 변동: JEPQ(+2주)"
    market_news = [
        "- 나스닥, AI 반도체 강세 속 상승 마감",
        "- 미 10년물 국채금리 4.21%로 소폭 하락 안정",
        "- 원/달러 환율 1,384원대 마감, 외국인 코스피 순매수",
        "- 빅테크 실적 모멘텀 재부각",
        "- 배당 성장 ETF 자금 유입 확대",
        "- 다음 주 연준 위원 발언 및 물가 지표 대기",
    ]

    legacy_prompt = build_stock_legacy_monolithic_prompt(
        today_str, weekday_ko, time_hm, slot, slot_info, "DRY-RUN MOCK", macro_compact,
        current_totals, holding_details, holdings_compact, delta_compact, market_news,
    )
    legacy_est_in = estimate_tokens(legacy_prompt)
    s1_p = build_stock_s1_prompt(today_str, weekday_ko, time_hm, slot, slot_info, macro_compact, current_totals, "기준 2026-12-18 / 전체 +139,000원 (+0.75%p)", market_news)
    s2_p = build_stock_s2_prompt(slot_info, holdings_compact, "수량 변동: JEPQ(+2주)", len(holding_details))
    s3_p = build_stock_s3_prompt(slot_info, macro_compact, "총평가 21,880,000원(+18.27%), 최대비중 QLD 36.1%", "AI 반도체 및 국채금리 안정으로 성장주 우위", "QLD, GOOGL, JEPQ, TIGER 미국나스닥100")

    print("=" * 72)
    print(f"[DRY-RUN] Primary Model Locked: {GEMINI_MODEL}")
    print(f"[BEFORE] Legacy monolithic prompt : {len(legacy_prompt):4d} chars | ~{legacy_est_in} in_tokens (single big call)")
    print(f"[AFTER ] S1_OVERVIEW prompt       : {len(s1_p):4d} chars | ~{estimate_tokens(s1_p)} in_tokens ({round((1 - estimate_tokens(s1_p)/legacy_est_in)*100)}% smaller)")
    print(f"[AFTER ] S2_HOLDINGS prompt       : {len(s2_p):4d} chars | ~{estimate_tokens(s2_p)} in_tokens ({round((1 - estimate_tokens(s2_p)/legacy_est_in)*100)}% smaller)")
    print(f"[AFTER ] S3_STRATEGY prompt       : {len(s3_p):4d} chars | ~{estimate_tokens(s3_p)} in_tokens ({round((1 - estimate_tokens(s3_p)/legacy_est_in)*100)}% smaller)")
    max_chunk = max(estimate_tokens(s1_p), estimate_tokens(s2_p), estimate_tokens(s3_p))
    print(f"[SAVING] Peak single-call input reduction: {legacy_est_in} -> {max_chunk} tokens ({round((1 - max_chunk/legacy_est_in)*100)}% reduction)")
    print("=" * 72)

    class FakeResp:
        def __init__(self, text, in_t, out_t):
            self.text = text
            self.usage_metadata = type("UM", (), {
                "prompt_token_count": in_t,
                "candidates_token_count": out_t,
                "thoughts_token_count": 0,
                "total_token_count": in_t + out_t,
            })()

    call_log = {"s1_calls": 0}
    sleep_waits = []

    class FakeModels:
        def generate_content(self, model, contents, config=None):
            if "[섹션 ①" in contents:
                call_log["s1_calls"] += 1
                if call_log["s1_calls"] <= 2:
                    raise RuntimeError("429 RESOURCE_EXHAUSTED: transient per-minute quota")
                return FakeResp(json.dumps({
                    "headline": f"{today_str} ({weekday_ko}) {slot_info['label']} — 금리 안정·기술주 견조",
                    "macro_comment": "미 10년물 금리 안정과 VIX 하락 속 나스닥 중심 강세가 이어졌습니다.",
                    "daily_catalyst": "AI 반도체 수급 개선 및 외국인 코스피 순매수 유입이 특징적입니다.",
                }, ensure_ascii=False), estimate_tokens(contents), 145)
            if "[섹션 ②" in contents:
                return FakeResp(json.dumps({
                    "holding_comments": [
                        {"ticker": h["ticker"], "comment": f"{h['ticker']} 비중 {h['weight_pct']}% 유지, 누적 {h['return_pct']:+.2f}% 흐름 안정적."}
                        for h in holding_details
                    ]
                }, ensure_ascii=False), estimate_tokens(contents), 210)
            return FakeResp(json.dumps({
                "strategy_action": f"[A. {slot_info['label']} 핵심 대응 전략]\n• 비중·매매 포지션: 단일 40% 이하 원칙 유지\n→ 적립식 유지",
                "recommended_stocks": [
                    {"ticker": "MSFT", "name": "Microsoft", "market": "US", "catalyst": "클라우드", "reason": "AI 인프라 수요 견조."},
                    {"ticker": "AVGO", "name": "Broadcom", "market": "US", "catalyst": "커스텀칩", "reason": "네트워크/ASIC 모멘텀."},
                    {"ticker": "RKLB", "name": "Rocket Lab", "market": "US", "catalyst": "발사체 수주", "reason": "중소형 우주항공 성장주 수주 잔고 확대."},
                    {"ticker": "ALAB", "name": "Astera Labs", "market": "US", "catalyst": "AI 인터커넥트", "reason": "데이터센터 고속 연결칩 실적 모멘텀."},
                    {"ticker": "277810", "name": "레인보우로보틱스", "market": "KR", "catalyst": "로봇 수급", "reason": "협동로봇·휴머노이드 테마 수급 유입."},
                ],
                "recommended_etfs": [
                    {"ticker": "SCHD", "name": "Schwab US Dividend", "market": "US", "category": "배당성장", "reason": "변동성 방어."},
                    {"ticker": "TLT", "name": "iShares 20+ Treasury", "market": "US", "category": "채권헤지", "reason": "금리 하락기 방어."},
                    {"ticker": "360750", "name": "TIGER 미국S&P500", "market": "KR", "category": "코어지수", "reason": "ISA 분산 강화."},
                ],
            }, ensure_ascii=False), estimate_tokens(contents), 280)

    fake_client = type("FakeClient", (), {"models": FakeModels()})()
    merged, used_model, metas = generate_stock_report_chunked(
        today_str, weekday_ko, time_hm, slot, slot_info, "DRY-RUN MOCK", macro_compact,
        current_totals, holding_details, holdings_compact, delta_compact, market_news,
        client_override=fake_client,
        sleep_fn=lambda s: sleep_waits.append(s),
    )
    summary_text = assemble_market_summary(
        sync_notice="※ [DRY-RUN] 모의 검증",
        macro=macro,
        totals=current_totals,
        holding_details=holding_details,
        macro_comment=merged["macro_comment"],
        holding_comments_list=merged["holding_comments"],
        delta_summary={"has_prev": True, "prev_report_date": "2026-12-18", "prev_session_slot": "CLOSE", "total_eval_delta_krw": 139000, "total_pnl_delta_krw": 139000, "total_return_delta_pp": 0.75, "us_return_delta_pp": 0.85, "kr_return_delta_pp": 0.42},
    )
    picks = normalize_daily_picks(merged)
    print(f"[RETRY_CHECK] S1 transient 429 simulated -> backoff sleeps={sleep_waits}s | stayed_on={metas[0]['model']} | fallback={metas[0]['fallback']}")
    print(f"[ASSEMBLY_CHECK] used_model={used_model} | summary_chars={len(summary_text)} | stocks={len(picks['recommended_stocks'])} | etfs={len(picks['recommended_etfs'])}")


# =========================================================
# MODE 2: MORNING BRIEF (NON-STOCK: PROJECT + NEWS/WEATHER + EXHIBITIONS)
# =========================================================
def fetch_github_7day_activity() -> dict:
    """최근 7일간 KST 기준 일별 GitHub 커밋 수를 집계한다."""
    now_kst = datetime.now(KST)
    days = [(now_kst - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(6, -1, -1)]
    counts = {d: 0 for d in days}
    last_24h = 0
    since_iso = (now_kst - timedelta(days=7)).astimezone(timezone.utc).isoformat()
    headers = {"Accept": "application/vnd.github+json"}
    if GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"
    try:
        r = requests.get(
            "https://api.github.com/repos/busychronicler7800/busychronicler7800.github.io/commits",
            headers=headers,
            params={"since": since_iso, "per_page": 100},
            timeout=15,
        )
        if r.ok:
            cutoff_24h = now_kst - timedelta(hours=24)
            for c in r.json():
                dt_str = ((c.get("commit") or {}).get("author") or {}).get("date")
                if not dt_str:
                    continue
                dt_kst = datetime.fromisoformat(dt_str.replace("Z", "+00:00")).astimezone(KST)
                d_key = dt_kst.strftime("%Y-%m-%d")
                if d_key in counts:
                    counts[d_key] += 1
                if dt_kst >= cutoff_24h:
                    last_24h += 1
    except Exception as e:
        print(f"[WARN] fetch_github_7day_activity failed: {e}")
    return {
        "labels": [d[5:] for d in days],
        "counts": [counts[d] for d in days],
        "total_7d": sum(counts.values()),
        "last_24h": last_24h,
    }


def run_morning_brief(force_exhibition: bool = False):
    now_kst = datetime.now(KST)
    today_str = now_kst.strftime("%Y-%m-%d")
    weekday_ko = WEEKDAYS_KO[now_kst.weekday()]
    should_update_exhibition = (now_kst.weekday() == 0) or force_exhibition
    dynamic_context = build_dynamic_context(include_recent_activity=True)

    prev_briefs = sb_select(
        "morning_briefings",
        {"select": "brief_date,exhibition_picks", "order": "brief_date.desc", "limit": 5},
    )
    last_exhibition = "[주간 서울·수도권 추천 전시 (매주 월요일 07:00 정기 갱신)]\n• 매주 월요일 오전 7시 정기 스케줄에 맞춰 업데이트됩니다."
    for b in prev_briefs:
        if b.get("exhibition_picks"):
            last_exhibition = b["exhibition_picks"]
            break

    weather = fetch_pyeongtaek_weather()
    econ_news = fetch_google_news_rss("미국 증시 코스피 금리 환율 경제 when:1d", limit=4)
    tech_news = fetch_google_news_rss("AI 반도체 엔비디아 구글 빅테크 IT when:1d", limit=4)
    politics_news = fetch_google_news_rss("한국 정치 국회 대통령 정부 정책 when:1d", limit=4)
    world_news = fetch_google_news_rss("국제 외교 미국 중국 유럽 중동 세계 뉴스 when:1d", limit=4)

    weather_compact = (
        f"최저 {weather['min_c']}°C / 최고 {weather['max_c']}°C / 일교차 {weather['diurnal_range_c']}°C / 강수 {weather['rain_pct']}% / {weather['desc']}"
        if weather.get("min_c") is not None
        else "조회 실패"
    )

    prompt = f"""너는 개인 웹 허브(busychronicler7800.github.io)의 수석 아키텍트 겸 뉴스 큐레이터다.
기준 시각: {today_str} ({weekday_ko}) 07:00 KST.
주식·포트폴리오는 별도 탭(01. STOCKS)으로 분리되었으므로, 모닝 브리핑은 프로젝트 전략·글로벌 뉴스·날씨에만 집중하라.
마크다운 기호(**, ##) 절대 금지. 모든 불릿(•), 하위항목(-), 시사점(→)은 반드시 실제 줄바꿈(\\n)으로 구분하라.

{dynamic_context}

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

[필드별 작성 규칙]
1. headline: 반드시 실제 커밋과 오늘의 핵심 이슈를 담은 구체적 제목 1줄로 작성 (예시 문구 복사 절대 금지, 형식: "{today_str} ({weekday_ko}) 07:00 브리핑 — 구체적 핵심 성과·이슈").
2. dev_strategy (20~26줄, 기존 새벽 분석 리포트·작업 일지·모닝 전략을 중복 없이 깊이 있게 통합):
   [A. 전일 완료 핵심 및 커밋 성과] (구체적 파일명·기능·수치 기반 3~4개 항목)
   [B. 활성 파이프라인 및 시스템 현황] (웹 허브·3D 뷰어·주식 자동화·숏폼 등 현재 가동 상태)
   [C. 발견된 이슈·병목 및 개선 인사이트] (구조적 한계·버그·한도 관리 등 핵심 분석)
   [D. 오늘 최우선 실행 전략] (우선순위별 구체적 다음 액션)
   위 4개 소제목 아래 • 항목 / - 세부 / → 핵심 제안 형식으로 각각 줄바꿈해 충실히 작성.
3. news_brief: 경제·IT·정치·세계 4영역에서 균형 있게 총 6건(각 영역 최소 1건)을 선정해 반드시 아래와 같이 줄바꿈하여 작성 (소제목 중복 금지):
   • [영역] 간결한 뉴스 제목
   - 핵심 사건 요약 1줄
   → 시장·정세·생활 시사점 1줄
4. weather_tip: → 평택 날씨 수치에 맞는 옷차림·외출 팁 1문장.
5. pipeline_status: 현재 진행 중인 핵심 프로젝트 4~5개의 배열 (name: 짧은 영문/한글명, status: ACTIVE/DONE/HOLD 중 택1, progress_pct: 0~100 정수, note: 15자 이내 핵심 현황).
6. action_table: 오늘 실행할 최우선 작업 4~5개의 배열 (priority: P0/P1/P2, project: 프로젝트명, task: 구체적 실행 과제, impact: 기대 효과 1줄).
"""

    result, used_model = call_gemini_json(prompt, response_schema=MORNING_SCHEMA)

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

    gh_7d = fetch_github_7day_activity()
    visual_payload = {
        "v": 2,
        "github_7d": gh_7d,
        "weather": weather,
        "news_counts": {
            "경제": len(econ_news),
            "IT": len(tech_news),
            "정치": len(politics_news),
            "세계": len(world_news),
        },
        "pipeline_status": (result.get("pipeline_status") or [])[:6],
        "action_table": (result.get("action_table") or [])[:6],
    }

    sb_upsert(
        "morning_briefings",
        "brief_date",
        {
            "brief_date": today_str,
            "headline": result.get("headline", f"{today_str} ({weekday_ko}) 07:00 데일리 통합 브리핑"),
            "dev_strategy": result.get("dev_strategy", ""),
            "market_summary": json.dumps(visual_payload, ensure_ascii=False),
            "news_weather": news_weather,
            "exhibition_picks": exhibition_picks,
            "generated_model": used_model,
        },
    )
    print(f"[OK] morning_briefings upserted for {today_str} (model={used_model})")
    send_web_push(
        title="[데일리 통합 브리핑] 07:00 발행",
        body=result.get("headline", "오늘의 모닝 브리핑이 발행되었습니다."),
        url="/#report-morning",
        tag="bc7800-morning",
    )


# =========================================================
# MODE 3: DAILY REVIEW (02:00)
# =========================================================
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
수집 구간은 {commit_data['window_label']}이다.

{dynamic_context}

[1. {target_str} 주간·야간 커밋 (06:00~23:59 KST)]
{chr(10).join(commit_data['main_day']) if commit_data['main_day'] else "(해당 구간 커밋 없음)"}

[2. {target_str} 심야 연장 커밋 (자정 이후 ~ 리포트 작성 직전)]
{chr(10).join(commit_data['late_night']) if commit_data['late_night'] else "(심야 연장 커밋 없음)"}

[3. 직전 날({prev_str}→{target_str}) 새벽 이월 커밋 처리 규칙]
{spillover_block}

[직전 분석 리포트 맥락]
{json.dumps(recent_reviews, ensure_ascii=False)}

[작성 규칙]
1. 지정된 JSON 스키마(headline, achievements, insights, next_priorities)에 맞춰 반환하라.
2. 마크다운 기호(**, ##)를 쓰지 말고 • 불릿과 번호(1., 2.)를 사용한 고밀도 한국어 평문으로 작성하라.
3. headline은 "{target_str} ({weekday_ko}) 작업 분석 리포트: 핵심 성과 한 줄 요약" 형식으로 작성하라.
4. shortform_project_logs의 최신 진행 내역과 웹 커밋을 함께 종합해 기록하라.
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
    send_web_push(
        title="[분석 리포트] 02:00 발행",
        body=result.get("headline", "일일 작업 분석 리포트가 발행되었습니다."),
        url="/#report-review",
        tag="bc7800-review",
    )


# =========================================================
# MODE 4: WORK LOG (03:00)
# =========================================================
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

[2. {target_str} 심야 연장 커밋 (자정 이후 ~ 작업 일지 작성 직전)]
{chr(10).join(commit_data['late_night']) if commit_data['late_night'] else "(심야 연장 커밋 없음)"}

[3. 직전 날({prev_str}→{target_str}) 새벽 이월 커밋 처리 규칙]
{spillover_block}

[직전 작업 일지]
{json.dumps(recent_logs, ensure_ascii=False)}

[작성 규칙]
1. 지정된 JSON 스키마(title, tools, completed_summary, active_pipelines, problem_analysis)에 맞춰 반환하라.
2. 마크다운 기호(**, ##)를 쓰지 말고 • 불릿과 번호(1., 2.)로 정리하라.
3. completed_summary는 "• {target_str} ({weekday_ko}) 완료 작업 요약"으로 시작하고 웹 커밋과 shortform_project_logs 진행 사항을 함께 정리하라.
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
    send_web_push(
        title="[작업 일지] 03:00 발행",
        body=result.get("title", "일일 작업 일지가 발행되었습니다."),
        url="/#report-worklog",
        tag="bc7800-worklog",
    )



STOCK_PULSE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "headline": {"type": "STRING"},
        "market_flow": {"type": "STRING"},
        "holdings_impact": {"type": "STRING"},
        "next_checkpoint": {"type": "STRING"},
        "focus_ticker": {"type": "STRING"},
        "signal": {"type": "STRING"},
    },
    "required": ["headline", "market_flow", "holdings_impact", "next_checkpoint", "focus_ticker", "signal"],
}


def run_stock_pulse():
    """매시간 장중 실시간 스냅샷 기반 1-Call 초경량 시황 펄스 생성 및 무음 푸시 발송."""
    now_kst = datetime.now(KST)
    today_str = now_kst.strftime("%Y-%m-%d")
    hm_str = now_kst.strftime("%H:%M")

    try:
        snaps = sb_select(
            "stock_intraday_snapshots",
            {
                "select": "*",
                "snapshot_date": f"eq.{today_str}",
                "order": "snapshot_at.asc",
            },
        )
    except Exception as e:
        print(f"[WARN] stock_intraday_snapshots fetch failed: {e}")
        snaps = []

    latest = snaps[-1] if snaps else None
    prev = snaps[-2] if len(snaps) >= 2 else None

    need_fallback = True
    if latest and latest.get("snapshot_at"):
        try:
            last_dt = datetime.fromisoformat(str(latest["snapshot_at"]).replace("Z", "+00:00"))
            if (datetime.now(timezone.utc) - last_dt).total_seconds() <= 900:
                need_fallback = False
        except Exception:
            pass

    print(f"[INFO] stock_pulse start: {today_str} {hm_str} KST, snaps={len(snaps)}, need_fallback={need_fallback}")

    def _safe_fetch_quote(sym, **kw):
        try:
            return fetch_quote(sym, **kw) or {}
        except Exception as _fq_err:
            print(f"[WARN] fetch_quote failed for {sym}: {_fq_err}")
            return {}

    fx_q = _safe_fetch_quote("KRW=X")
    nasdaq_q = _safe_fetch_quote("^IXIC")
    sp500_q = _safe_fetch_quote("^GSPC")
    kospi_q = _safe_fetch_quote("^KS11")
    usdkrw = float(fx_q["price"]) if fx_q.get("price") else float((latest or {}).get("usdkrw") or 1400.0)

    if need_fallback:
        holdings_rows = sb_select("portfolio_holdings", {"select": "*"})
        vals = []
        us_buy = us_eval = kr_buy = kr_eval = 0
        for row in holdings_rows:
            qty = float(row.get("quantity") or 0)
            if qty <= 0:
                continue
            is_us = row.get("account_type") == "US" or row.get("currency") == "USD"
            q = _safe_fetch_quote(row["ticker"], prepost=is_us)
            buy_krw = int(round(float(row.get("total_buy_krw") or 0)))
            if q.get("price"):
                unit_krw = int(round(float(q["price"]) * (usdkrw if is_us else 1.0)))
                eval_krw = int(round(unit_krw * qty))
            else:
                eval_krw = buy_krw
                unit_krw = int(round(buy_krw / qty)) if qty > 0 else 0
            pnl_krw = eval_krw - buy_krw
            ret_pct = round((pnl_krw / buy_krw) * 100.0, 2) if buy_krw > 0 else 0.0
            if is_us:
                us_buy += buy_krw
                us_eval += eval_krw
            else:
                kr_buy += buy_krw
                kr_eval += eval_krw
            vals.append({
                "ticker": row.get("display_name") or row["ticker"],
                "raw_ticker": row["ticker"],
                "account_type": row.get("account_type") or ("US" if is_us else "KR_ISA"),
                "quantity": qty,
                "unit_price_krw": unit_krw,
                "avg_price_krw": int(round(buy_krw / qty)) if qty > 0 else 0,
                "buy_krw": buy_krw,
                "eval_krw": eval_krw,
                "pnl_krw": pnl_krw,
                "return_pct": ret_pct,
            })
        total_buy = us_buy + kr_buy
        total_eval = us_eval + kr_eval
        total_pnl = total_eval - total_buy
        hr = now_kst.hour
        session = "KR_REGULAR" if 9 <= hr <= 15 else ("US_REGULAR" if (hr >= 22 or hr <= 6) else "EXTENDED")
        prev = latest
        latest = {
            "snapshot_date": today_str,
            "snapshot_at": now_kst.astimezone(timezone.utc).isoformat(),
            "snapshot_hm": hm_str,
            "market_session": session,
            "total_buy_krw": int(total_buy),
            "total_eval_krw": int(total_eval),
            "total_pnl_krw": int(total_pnl),
            "total_return_pct": round((total_pnl / total_buy) * 100.0, 2) if total_buy > 0 else 0.0,
            "us_buy_krw": int(us_buy),
            "us_eval_krw": int(us_eval),
            "us_return_pct": round(((us_eval - us_buy) / us_buy) * 100.0, 2) if us_buy > 0 else 0.0,
            "kr_buy_krw": int(kr_buy),
            "kr_eval_krw": int(kr_eval),
            "kr_return_pct": round(((kr_eval - kr_buy) / kr_buy) * 100.0, 2) if kr_buy > 0 else 0.0,
            "usdkrw": round(usdkrw, 2),
            "holdings_json": vals,
            "source": "yfinance_hourly_pulse",
        }
        sb_upsert("stock_intraday_snapshots", "snapshot_date,snapshot_hm", latest)

    if not latest:
        print("[WARN] No snapshot available for stock_pulse.")
        return

    cur_eval = int(latest.get("total_eval_krw") or 0)
    cur_ret = float(latest.get("total_return_pct") or 0.0)
    cur_pnl = int(latest.get("total_pnl_krw") or 0)
    delta_txt = "직전 스냅샷 없음(오늘 첫 집계)"
    if prev and prev.get("total_eval_krw") is not None:
        d_eval = cur_eval - int(prev.get("total_eval_krw") or 0)
        d_ret = cur_ret - float(prev.get("total_return_pct") or 0.0)
        delta_txt = f"직전({prev.get('snapshot_hm')}) 대비 {d_eval:+,}원 ({d_ret:+.2f}%p)"

    raw_holdings = latest.get("holdings_json") if isinstance(latest.get("holdings_json"), list) else []
    clean_holdings = [h for h in raw_holdings if isinstance(h, dict) and not h.get("_pulse")]
    holdings_brief = "\n".join(
        f"- {h.get('ticker')}({h.get('account_type')}): 평가 {int(h.get('eval_krw') or 0):,}원 / 수익 {float(h.get('return_pct') or 0):+.2f}% ({int(h.get('pnl_krw') or 0):+,}원)"
        for h in clean_holdings[:10]
    )

    macro_line = " | ".join([
        format_macro_item("NASDAQ", nasdaq_q),
        format_macro_item("S&P500", sp500_q),
        format_macro_item("KOSPI", kospi_q),
        format_macro_item("USD/KRW", fx_q, "원"),
    ])

    prompt = f"""너는 개인 투자자 전용 실시간 주식 펄스 어시스턴트다. 마크다운 기호(**, ##) 금지.
기준 시각: {today_str} {latest.get('snapshot_hm') or hm_str} KST ({latest.get('market_session')})
[계좌 현황] 총평가 {cur_eval:,}원 / 누적손익 {cur_pnl:+,}원 ({cur_ret:+.2f}%) / {delta_txt}
[거시 지수] {macro_line}
[보유 종목]
{holdings_brief or "(없음)"}

[출력 규칙 — 심층 실시간 리포트]
1. headline: 45자 이내 핵심 한 줄 요약 (푸시 알림 본문).
2. market_flow: 3~4문장으로 현재 한국장·미국장 지수 흐름, 원/달러 환율 방향성, 매크로 분위기를 구체적 수치와 함께 분석.
3. holdings_impact: 3~4문장으로 내 계좌 평가액·직전 대비 변동 원인 및 핵심 보유 종목(수익·손실 기여 상위)의 실시간 움직임 진단.
4. next_checkpoint: 2~3문장으로 향후 1~2시간 동안 주시해야 할 가격대·환율·리스크 요인과 대응 가이드 제시.
5. focus_ticker: 현재 가장 주목할 보유 종목 티커/이름 1개.
6. signal: BULL, BEAR, NEUTRAL 중 하나만 출력.
"""

    res, used_model = call_gemini_json(
        prompt,
        response_schema=STOCK_PULSE_SCHEMA,
        section_name="STOCK_PULSE",
        max_output_tokens=4096,
        primary_max_attempts=2,
        primary_backoffs=[3],
        request_timeout_ms=45_000,
    )
    market_flow = str(res.get("market_flow") or "").strip()
    holdings_impact = str(res.get("holdings_impact") or "").strip()
    next_checkpoint = str(res.get("next_checkpoint") or "").strip()
    pulse_entry = {
        "_pulse": True,
        "hm": latest.get("snapshot_hm") or hm_str,
        "session": latest.get("market_session") or "",
        "headline": str(res.get("headline") or "").strip(),
        "summary": market_flow,
        "market_flow": market_flow,
        "holdings_impact": holdings_impact,
        "next_checkpoint": next_checkpoint,
        "focus_ticker": str(res.get("focus_ticker") or "").strip(),
        "signal": str(res.get("signal") or "NEUTRAL").strip().upper(),
        "delta_txt": delta_txt,
        "macro_line": macro_line,
        "model": used_model,
    }
    upsert_payload = {k: v for k, v in latest.items() if k not in ("id", "created_at")}
    if not upsert_payload.get("usdkrw") or float(upsert_payload.get("usdkrw") or 0) < 500:
        upsert_payload["usdkrw"] = round(usdkrw, 2)
    upsert_payload["holdings_json"] = clean_holdings + [pulse_entry]
    sb_upsert("stock_intraday_snapshots", "snapshot_date,snapshot_hm", upsert_payload)
    print(f"[OK] stock_pulse saved for {today_str} {pulse_entry['hm']} (model={used_model})")

    send_web_push(
        title=f"[실시간 분석 {pulse_entry['hm']}] {cur_eval/10000:,.0f}만 ({cur_ret:+.2f}%)",
        body=pulse_entry["headline"] or delta_txt,
        url="/#report-livepulse",
        tag="bc7800-stock-pulse",
        silent=True,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", required=True, choices=["morning", "stock", "stock_pulse", "review", "worklog"])
    parser.add_argument("--slot", default="AUTO", help="주식 리포트 세션 슬롯 (AUTO/KR_CLOSE/OPEN/MID/LATE/CLOSE/WEEKEND)")
    parser.add_argument("--force-exhibition", action="store_true", help="월요일이 아니어도 전시 추천 강제 갱신")
    parser.add_argument("--dry-run-stock", action="store_true", help="오프라인으로 주식 분할 생성 토큰 절감 및 429 재시도 로직 검증")
    args = parser.parse_args()

    if args.dry_run_stock:
        run_dry_run_stock_test()
    elif args.mode == "morning":
        _require_live_env(need_gemini=True, need_supabase=True)
        run_morning_brief(force_exhibition=args.force_exhibition)
    elif args.mode == "stock":
        _require_live_env(need_gemini=True, need_supabase=True)
        run_stock_report(requested_slot=args.slot)
    elif args.mode == "stock_pulse":
        _require_live_env(need_gemini=True, need_supabase=True)
        run_stock_pulse()
    elif args.mode in ("review", "worklog"):
        print(f"[SKIP] '{args.mode}' 모드는 07:00 데일리 통합 브리핑(morning)으로 통합되어 실행을 건너뜁니다.")
