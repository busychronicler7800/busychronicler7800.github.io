import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

KIWOOM_HOST = "https://api.kiwoom.com"
KIWOOM_HEADERS = {
    "Content-Type": "application/json;charset=UTF-8",
    "User-Agent": "Mozilla/5.0",
}

SUPABASE_URL = os.environ["SUPABASE_URL"].rstrip("/")
SUPABASE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]


def http_json(url, method="GET", headers=None, payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as res:
            body = res.read().decode("utf-8")
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"HTTP {e.code} {url}: {err_body}") from e


def get_kiwoom_token(appkey, secretkey):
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
    return token


def fetch_kr_isa():
    token = get_kiwoom_token(
        os.environ["KIWOOM_ISA_APP_KEY"],
        os.environ["KIWOOM_ISA_SECRET_KEY"],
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
        qty = int(float(item.get("rmnd_qty", "0") or 0))
        if qty <= 0:
            continue
        raw_code = item.get("stk_cd", "").strip().lstrip("A")
        rows.append(
            {
                "ticker": f"{raw_code}.KS",
                "display_name": item.get("stk_nm", "").strip(),
                "account_type": "KR_ISA",
                "currency": "KRW",
                "quantity": qty,
                "total_buy_krw": int(float(item.get("pur_amt", "0") or 0)),
                "updated_at": now_iso,
            }
        )
    return rows


def fetch_us_holdings():
    token = get_kiwoom_token(
        os.environ["KIWOOM_US_APP_KEY"],
        os.environ["KIWOOM_US_SECRET_KEY"],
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
    for item in res.get("result_list", []):
        qty = int(float(item.get("poss_qty") or item.get("qty") or 0))
        if qty <= 0:
            continue
        ticker = item.get("stk_cd", "").strip().upper()
        rows.append(
            {
                "ticker": ticker,
                "display_name": ticker,
                "account_type": "US",
                "currency": item.get("crnc_code", "USD").strip() or "USD",
                "quantity": qty,
                "total_buy_krw": int(float(item.get("frgn_stk_book_amt_krw", "0") or 0)),
                "updated_at": now_iso,
            }
        )
    return rows


def sync_account_to_supabase(account_type, rows):
    sb_headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": "application/json",
    }

    # 1) 현재 보유 종목 Upsert
    if rows:
        http_json(
            f"{SUPABASE_URL}/rest/v1/portfolio_holdings?on_conflict=ticker",
            method="POST",
            headers={**sb_headers, "Prefer": "resolution=merge-duplicates"},
            payload=rows,
        )

    # 2) 해당 계좌에서 전량 매도되어 사라진 종목 정리
    existing = http_json(
        f"{SUPABASE_URL}/rest/v1/portfolio_holdings?select=ticker&account_type=eq.{urllib.parse.quote(account_type)}",
        method="GET",
        headers=sb_headers,
    )
    current_tickers = {r["ticker"] for r in rows}
    stale_tickers = [r["ticker"] for r in existing if r["ticker"] not in current_tickers]

    for ticker in stale_tickers:
        http_json(
            f"{SUPABASE_URL}/rest/v1/portfolio_holdings?ticker=eq.{urllib.parse.quote(ticker)}&account_type=eq.{urllib.parse.quote(account_type)}",
            method="DELETE",
            headers=sb_headers,
        )
        print(f"[{account_type}] 매도 완료 종목 삭제: {ticker}")

    print(f"[{account_type}] 동기화 완료: {len(rows)}개 종목 반영")


def main():
    has_error = False

    try:
        kr_rows = fetch_kr_isa()
        sync_account_to_supabase("KR_ISA", kr_rows)
    except Exception as e:
        print(f"[KR_ISA] 동기화 오류: {e}", file=sys.stderr)
        has_error = True

    try:
        us_rows = fetch_us_holdings()
        sync_account_to_supabase("US", us_rows)
    except Exception as e:
        print(f"[US] 동기화 오류: {e}", file=sys.stderr)
        has_error = True

    if has_error:
        sys.exit(1)


if __name__ == "__main__":
    main()
