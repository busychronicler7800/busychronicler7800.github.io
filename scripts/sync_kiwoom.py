import argparse
import hashlib
import json
import os
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))
KIWOOM_HOST = "https://api.kiwoom.com"
KIWOOM_HEADERS = {
    "Content-Type": "application/json;charset=UTF-8",
    "User-Agent": "Mozilla/5.0",
}
TOKEN_CACHE_PATH = os.path.join(tempfile.gettempdir(), "bc7800_kiwoom_token_cache.json")
TOKEN_DEFAULT_TTL_SEC = 20 * 3600  # 재발급 빈도 최소화 (키움 OAuth 토큰 24h 기준 여유 20h)


def _to_float(val, default: float = 0.0) -> float:
    if val is None or val == "":
        return default
    try:
        return float(str(val).replace(",", "").strip())
    except (TypeError, ValueError):
        return default


def _to_int(val, default: int = 0) -> int:
    return int(round(_to_float(val, float(default))))


def _require_supabase_env() -> tuple[str, str]:
    url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        raise RuntimeError("SUPABASE_URL 또는 SUPABASE_SERVICE_ROLE_KEY 환경변수가 필요합니다.")
    return url, key


def _sb_headers(supabase_key: str) -> dict:
    headers = {
        "apikey": supabase_key,
        "Content-Type": "application/json",
    }
    if supabase_key.startswith("eyJ"):
        headers["Authorization"] = f"Bearer {supabase_key}"
    return headers


def http_json(url, method="GET", headers=None, payload=None, timeout=15):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            body = res.read().decode("utf-8")
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"HTTP {e.code} {url}: {err_body}") from e


def _token_cache_key(appkey: str) -> str:
    return hashlib.sha256(appkey.encode("utf-8")).hexdigest()[:16]


def _load_token_cache() -> dict:
    try:
        if os.path.exists(TOKEN_CACHE_PATH):
            with open(TOKEN_CACHE_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
                return data if isinstance(data, dict) else {}
    except Exception:
        pass
    return {}


def _save_token_cache(cache: dict) -> None:
    try:
        with open(TOKEN_CACHE_PATH, "w", encoding="utf-8") as f:
            json.dump(cache, f)
    except Exception:
        pass


def get_kiwoom_token(appkey: str, secretkey: str, use_cache: bool = True) -> str:
    cache_key = _token_cache_key(appkey)
    now_ts = time.time()

    if use_cache:
        cache = _load_token_cache()
        entry = cache.get(cache_key)
        if isinstance(entry, dict) and entry.get("token") and float(entry.get("expires_at", 0)) > now_ts + 300:
            return entry["token"]

    res = http_json(
        f"{KIWOOM_HOST}/oauth2/token",
        method="POST",
        headers=KIWOOM_HEADERS,
        payload={
            "grant_type": "client_credentials",
            "appkey": appkey,
            "secretkey": secretkey,
        },
    )
    token = res.get("token") or res.get("access_token")
    if not token:
        raise RuntimeError(f"키움 토큰 발급 실패: {res}")

    expires_at = now_ts + TOKEN_DEFAULT_TTL_SEC
    raw_exp = str(res.get("expires_dt") or "").strip()
    if len(raw_exp) >= 14 and raw_exp[:14].isdigit():
        try:
            exp_dt = datetime.strptime(raw_exp[:14], "%Y%m%d%H%M%S").replace(tzinfo=KST)
            expires_at = min(expires_at, exp_dt.timestamp() - 600)
        except ValueError:
            pass

    if use_cache:
        cache = _load_token_cache()
        cache[cache_key] = {"token": token, "expires_at": expires_at}
        _save_token_cache(cache)

    return token


def detect_intraday_session(now_kst: datetime) -> tuple[bool, str]:
    """장중 수집 허용 시간대(KST) 및 세션 코드 판정.
    - KR_REGULAR: 평일(월~금) 08:55 ~ 15:40
    - US_PRE: 평일 17:00 ~ 23:29 (서머타임 고려)
    - US_REGULAR: 월~금 22:30 ~ 익일 06:10 (화~토 새벽 포함)
    - US_AFTER: 화~토 06:11 ~ 07:30
    """
    wd = now_kst.weekday()  # 0=Mon .. 5=Sat, 6=Sun
    hm = now_kst.hour * 60 + now_kst.minute

    if wd == 6:  # 일요일 휴장
        return False, "EXTENDED"
    if wd == 5:  # 토요일 새벽 미국장 마감/애프터장까지만 허용
        if hm <= 6 * 60 + 10:
            return True, "US_REGULAR"
        if hm <= 7 * 60 + 30:
            return True, "US_AFTER"
        return False, "EXTENDED"

    # 월~금
    if 8 * 60 + 55 <= hm <= 15 * 60 + 40:
        return True, "KR_REGULAR"
    if 17 * 60 <= hm < 22 * 60 + 30:
        return True, "US_PRE"
    if hm >= 22 * 60 + 30:
        return True, "US_REGULAR"
    if hm <= 6 * 60 + 10:
        return (wd != 0), "US_REGULAR"
    if hm <= 7 * 60 + 30:
        return (wd != 0), "US_AFTER"
    return False, "EXTENDED"


def fetch_kr_isa(use_token_cache: bool = True, include_valuation: bool = False):
    token = get_kiwoom_token(
        os.environ["KIWOOM_ISA_APP_KEY"],
        os.environ["KIWOOM_ISA_SECRET_KEY"],
        use_cache=use_token_cache,
    )
    res = http_json(
        f"{KIWOOM_HOST}/api/dostk/acnt",
        method="POST",
        headers={
            **KIWOOM_HEADERS,
            "authorization": f"Bearer {token}",
            "api-id": "kt00018",
        },
        payload={"qry_tp": "1", "dmst_stex_tp": "KRX"},
    )
    now_iso = datetime.now(timezone.utc).isoformat()
    rows = []
    for item in res.get("acnt_evlt_remn_indv_tot", []):
        qty = _to_int(item.get("rmnd_qty", "0"))
        if qty <= 0:
            continue
        raw_code = item.get("stk_cd", "").strip().lstrip("A")
        buy_krw = _to_int(item.get("pur_amt", "0"))
        row = {
            "ticker": f"{raw_code}.KS",
            "display_name": item.get("stk_nm", "").strip(),
            "account_type": "KR_ISA",
            "currency": "KRW",
            "quantity": qty,
            "total_buy_krw": buy_krw,
            "updated_at": now_iso,
        }
        if include_valuation:
            cur_prc = abs(_to_float(item.get("cur_prc") or item.get("prpr"), 0.0))
            evlt_amt = _to_int(item.get("evlt_amt"), 0)
            if evlt_amt <= 0 and cur_prc > 0:
                evlt_amt = int(round(cur_prc * qty))
            if evlt_amt <= 0:
                evlt_amt = buy_krw
            avg_prc = int(round(buy_krw / qty)) if qty > 0 else 0
            unit_prc = int(round(cur_prc)) if cur_prc > 0 else (int(round(evlt_amt / qty)) if qty > 0 else avg_prc)
            pnl_krw = evlt_amt - buy_krw
            row["valuation"] = {
                "ticker": row["display_name"] or row["ticker"],
                "raw_ticker": row["ticker"],
                "account_type": "KR_ISA",
                "quantity": qty,
                "unit_price_krw": unit_prc,
                "avg_price_krw": avg_prc,
                "buy_krw": buy_krw,
                "eval_krw": evlt_amt,
                "pnl_krw": pnl_krw,
                "return_pct": round((pnl_krw / buy_krw) * 100.0, 2) if buy_krw > 0 else 0.0,
            }
        rows.append(row)
    return rows


def fetch_us_holdings(use_token_cache: bool = True, include_valuation: bool = False):
    token = get_kiwoom_token(
        os.environ["KIWOOM_US_APP_KEY"],
        os.environ["KIWOOM_US_SECRET_KEY"],
        use_cache=use_token_cache,
    )
    res = http_json(
        f"{KIWOOM_HOST}/api/us/acnt",
        method="POST",
        headers={
            **KIWOOM_HEADERS,
            "authorization": f"Bearer {token}",
            "api-id": "ust21070",
        },
        payload={},
    )
    now_iso = datetime.now(timezone.utc).isoformat()
    rows = []
    detected_fx = None
    for item in res.get("result_list", []):
        qty = _to_int(item.get("poss_qty") or item.get("qty") or 0)
        if qty <= 0:
            continue
        ticker = item.get("stk_cd", "").strip().upper()
        buy_krw = _to_int(item.get("frgn_stk_book_amt_krw", "0"))
        row = {
            "ticker": ticker,
            "display_name": ticker,
            "account_type": "US",
            "currency": item.get("crnc_code", "USD").strip() or "USD",
            "quantity": qty,
            "total_buy_krw": buy_krw,
            "updated_at": now_iso,
        }
        if include_valuation:
            fx_item = _to_float(item.get("exrt") or item.get("aplc_exrt") or item.get("base_exrt"), 0.0)
            if fx_item > 500:
                detected_fx = round(fx_item, 2)
            now_prc_usd = abs(_to_float(item.get("now_prc") or item.get("cur_prc") or item.get("last_prc"), 0.0))
            evlt_krw = _to_int(
                item.get("frgn_stk_evlt_amt_krw")
                or item.get("evlt_amt_krw")
                or item.get("krw_evlt_amt")
                or item.get("evlt_amt"),
                0,
            )
            if evlt_krw <= 0 and now_prc_usd > 0 and detected_fx:
                evlt_krw = int(round(now_prc_usd * detected_fx * qty))
            if evlt_krw <= 0:
                evlt_krw = buy_krw
            avg_prc = int(round(buy_krw / qty)) if qty > 0 else 0
            unit_prc = int(round(evlt_krw / qty)) if qty > 0 else avg_prc
            pnl_krw = evlt_krw - buy_krw
            row["valuation"] = {
                "ticker": ticker,
                "raw_ticker": ticker,
                "account_type": "US",
                "quantity": qty,
                "unit_price_krw": unit_prc,
                "avg_price_krw": avg_prc,
                "buy_krw": buy_krw,
                "eval_krw": evlt_krw,
                "pnl_krw": pnl_krw,
                "return_pct": round((pnl_krw / buy_krw) * 100.0, 2) if buy_krw > 0 else 0.0,
            }
        rows.append(row)
    return (rows, detected_fx) if include_valuation else rows


def _strip_valuation_fields(rows: list[dict]) -> list[dict]:
    return [{k: v for k, v in r.items() if k != "valuation"} for r in rows]


def sync_account_to_supabase(account_type: str, rows: list[dict]):
    supabase_url, supabase_key = _require_supabase_env()
    sb_headers = _sb_headers(supabase_key)
    clean_rows = _strip_valuation_fields(rows)

    # 1) 현재 보유 종목 Upsert
    if clean_rows:
        http_json(
            f"{supabase_url}/rest/v1/portfolio_holdings?on_conflict=ticker",
            method="POST",
            headers={**sb_headers, "Prefer": "resolution=merge-duplicates"},
            payload=clean_rows,
        )

    # 2) 해당 계좌에서 전량 매도되어 사라진 종목 정리
    existing = http_json(
        f"{supabase_url}/rest/v1/portfolio_holdings?select=ticker&account_type=eq.{urllib.parse.quote(account_type)}",
        method="GET",
        headers=sb_headers,
    )
    current_tickers = {r["ticker"] for r in clean_rows}
    stale_tickers = [r["ticker"] for r in existing if r["ticker"] not in current_tickers]

    for ticker in stale_tickers:
        http_json(
            f"{supabase_url}/rest/v1/portfolio_holdings?ticker=eq.{urllib.parse.quote(ticker)}&account_type=eq.{urllib.parse.quote(account_type)}",
            method="DELETE",
            headers=sb_headers,
        )
        print(f"[{account_type}] 매도 완료 종목 삭제: {ticker}")

    print(f"[{account_type}] 동기화 완료: {len(clean_rows)}개 종목 반영")


def build_intraday_snapshot_payload(
    kr_rows: list[dict],
    us_rows: list[dict],
    now_kst: datetime,
    market_session: str,
    usdkrw: float | None = None,
    source: str = "kiwoom_intraday",
) -> dict:
    kr_vals = [r["valuation"] for r in kr_rows if isinstance(r.get("valuation"), dict)]
    us_vals = [r["valuation"] for r in us_rows if isinstance(r.get("valuation"), dict)]
    all_vals = us_vals + kr_vals

    kr_buy = sum(v["buy_krw"] for v in kr_vals)
    kr_eval = sum(v["eval_krw"] for v in kr_vals)
    us_buy = sum(v["buy_krw"] for v in us_vals)
    us_eval = sum(v["eval_krw"] for v in us_vals)

    total_buy = kr_buy + us_buy
    total_eval = kr_eval + us_eval
    total_pnl = total_eval - total_buy
    total_ret = round((total_pnl / total_buy) * 100.0, 2) if total_buy > 0 else 0.0
    us_ret = round(((us_eval - us_buy) / us_buy) * 100.0, 2) if us_buy > 0 else 0.0
    kr_ret = round(((kr_eval - kr_buy) / kr_buy) * 100.0, 2) if kr_buy > 0 else 0.0

    # 스냅샷 시각을 5분 단위로 정렬해도 idempotent 하고, 실제 시각(HH:MM) 그대로도 upsert 안전
    return {
        "snapshot_date": now_kst.strftime("%Y-%m-%d"),
        "snapshot_at": now_kst.astimezone(timezone.utc).isoformat(),
        "snapshot_hm": now_kst.strftime("%H:%M"),
        "market_session": market_session,
        "total_buy_krw": int(total_buy),
        "total_eval_krw": int(total_eval),
        "total_pnl_krw": int(total_pnl),
        "total_return_pct": total_ret,
        "us_buy_krw": int(us_buy),
        "us_eval_krw": int(us_eval),
        "us_return_pct": us_ret,
        "kr_buy_krw": int(kr_buy),
        "kr_eval_krw": int(kr_eval),
        "kr_return_pct": kr_ret,
        "usdkrw": round(float(usdkrw), 2) if usdkrw else None,
        "holdings_json": all_vals,
        "source": source,
    }


def upsert_intraday_snapshot(payload: dict) -> None:
    supabase_url, supabase_key = _require_supabase_env()
    sb_headers = _sb_headers(supabase_key)
    http_json(
        f"{supabase_url}/rest/v1/stock_intraday_snapshots?on_conflict=snapshot_date,snapshot_hm",
        method="POST",
        headers={**sb_headers, "Prefer": "resolution=merge-duplicates,return=minimal"},
        payload=payload,
    )
    print(
        f"[INTRADAY] 저장 완료: {payload['snapshot_date']} {payload['snapshot_hm']} "
        f"[{payload['market_session']}] 평가 {payload['total_eval_krw']:,}원 ({payload['total_return_pct']:+.2f}%)"
    )


def build_mock_intraday_rows() -> tuple[list[dict], list[dict], float]:
    kr_rows = [
        {
            "ticker": "379810.KS",
            "display_name": "KODEX 미국나스닥100",
            "account_type": "KR_ISA",
            "currency": "KRW",
            "quantity": 50,
            "total_buy_krw": 6_308_000,
            "valuation": {
                "ticker": "KODEX 미국나스닥100",
                "raw_ticker": "379810.KS",
                "account_type": "KR_ISA",
                "quantity": 50,
                "unit_price_krw": 144_800,
                "avg_price_krw": 126_160,
                "buy_krw": 6_308_000,
                "eval_krw": 7_240_000,
                "pnl_krw": 932_000,
                "return_pct": 14.77,
            },
        }
    ]
    us_rows = [
        {
            "ticker": "QLD",
            "display_name": "QLD",
            "account_type": "US",
            "currency": "USD",
            "quantity": 50,
            "total_buy_krw": 6_400_000,
            "valuation": {
                "ticker": "QLD",
                "raw_ticker": "QLD",
                "account_type": "US",
                "quantity": 50,
                "unit_price_krw": 158_400,
                "avg_price_krw": 128_000,
                "buy_krw": 6_400_000,
                "eval_krw": 7_920_000,
                "pnl_krw": 1_520_000,
                "return_pct": 23.75,
            },
        },
        {
            "ticker": "GOOGL",
            "display_name": "GOOGL",
            "account_type": "US",
            "currency": "USD",
            "quantity": 16,
            "total_buy_krw": 3_552_000,
            "valuation": {
                "ticker": "GOOGL",
                "raw_ticker": "GOOGL",
                "account_type": "US",
                "quantity": 16,
                "unit_price_krw": 268_500,
                "avg_price_krw": 222_000,
                "buy_krw": 3_552_000,
                "eval_krw": 4_296_000,
                "pnl_krw": 744_000,
                "return_pct": 20.95,
            },
        },
    ]
    return kr_rows, us_rows, 1384.5


def run_intraday_mode(args: argparse.Namespace) -> int:
    now_kst = datetime.now(KST)
    in_session, session = detect_intraday_session(now_kst)
    if not in_session and not args.force:
        print(f"[INTRADAY][SKIP] 현재 KST {now_kst.strftime('%Y-%m-%d %H:%M')} ({session})는 장중 수집 구간 외입니다. (--force로 강제 실행)")
        return 0

    delay = max(0.0, float(args.interval_delay))
    if args.mock:
        print(f"[INTRADAY][MOCK] 모의 TR 호출 시뮬레이션 (TR 간 sleep={delay:.2f}s, 총 2 TR: kt00018 + ust21070)")
        kr_rows, us_rows, usdkrw = build_mock_intraday_rows()
        if delay > 0:
            time.sleep(min(delay, 0.3))
        source = "kiwoom_intraday_mock"
    else:
        kr_rows = []
        us_rows = []
        usdkrw = None
        has_err = False
        try:
            kr_rows = fetch_kr_isa(use_token_cache=True, include_valuation=True)
            print(f"[INTRADAY][KR_ISA] kt00018 조회 완료 ({len(kr_rows)}종목)")
        except Exception as e:
            print(f"[INTRADAY][KR_ISA] 조회 오류: {e}", file=sys.stderr)
            has_err = True

        # 키움 TR 초당/시간당 호출 제한 준수 대기
        if delay > 0:
            time.sleep(delay)

        try:
            us_rows, usdkrw = fetch_us_holdings(use_token_cache=True, include_valuation=True)
            print(f"[INTRADAY][US] ust21070 조회 완료 ({len(us_rows)}종목, FX={usdkrw})")
        except Exception as e:
            print(f"[INTRADAY][US] 조회 오류: {e}", file=sys.stderr)
            has_err = True

        if has_err and not kr_rows and not us_rows:
            return 1
        source = "kiwoom_intraday"

    payload = build_intraday_snapshot_payload(
        kr_rows=kr_rows,
        us_rows=us_rows,
        now_kst=now_kst,
        market_session=session,
        usdkrw=usdkrw,
        source=source,
    )

    if args.dry_run:
        print("[INTRADAY][DRY-RUN] Supabase 쓰기 생략 — 생성된 페이로드:")
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0

    upsert_intraday_snapshot(payload)

    if args.sync_holdings and not args.mock:
        if kr_rows:
            sync_account_to_supabase("KR_ISA", kr_rows)
        if us_rows:
            sync_account_to_supabase("US", us_rows)

    return 0


def run_default_sync_mode() -> int:
    has_error = False

    try:
        kr_rows = fetch_kr_isa(use_token_cache=True, include_valuation=False)
        sync_account_to_supabase("KR_ISA", kr_rows)
    except Exception as e:
        print(f"[KR_ISA] 동기화 오류: {e}", file=sys.stderr)
        has_error = True

    time.sleep(1.0)

    try:
        us_rows = fetch_us_holdings(use_token_cache=True, include_valuation=False)
        sync_account_to_supabase("US", us_rows)
    except Exception as e:
        print(f"[US] 동기화 오류: {e}", file=sys.stderr)
        has_error = True

    return 1 if has_error else 0


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser(description="Kiwoom REST API portfolio sync & intraday snapshot collector")
    parser.add_argument("--intraday", action="store_true", help="장중 경량 스냅샷 수집 모드 (stock_intraday_snapshots)")
    parser.add_argument("--sync-holdings", action="store_true", help="--intraday 실행 시 portfolio_holdings도 함께 갱신")
    parser.add_argument("--interval-delay", type=float, default=1.2, help="TR 호출 간 대기 시간(초, 기본 1.2)")
    parser.add_argument("--force", action="store_true", help="장중 시간 외(주말/야간)에도 강제 수집")
    parser.add_argument("--dry-run", action="store_true", help="Supabase 저장 없이 JSON 페이로드만 출력")
    parser.add_argument("--mock", action="store_true", help="네트워크/API 키 없이 모의 데이터로 동작 검증")
    args = parser.parse_args()

    if args.intraday:
        code = run_intraday_mode(args)
    else:
        code = run_default_sync_mode()
    if code != 0:
        sys.exit(code)


if __name__ == "__main__":
    main()
