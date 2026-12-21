import argparse
import json
import os
import re
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import requests

try:
    from pywebpush import WebPushException, webpush
except ImportError:
    webpush = None
    WebPushException = Exception

ADMIN_EMAIL = os.environ.get("ADMIN_EMAIL", "kangsihoo0530@gmail.com").strip().lower()
STATE_FILE = Path.home() / ".bc7800_visitor_watch_state.json"


def _get_sb_env() -> tuple[str, str]:
    url = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    url = re.sub(r"/rest/v1$", "", url)
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not url or not key:
        raise RuntimeError("SUPABASE_URL 또는 SUPABASE_SERVICE_ROLE_KEY가 필요합니다.")
    return url, key


def _sb_headers(key: str) -> dict:
    h = {"apikey": key, "Content-Type": "application/json"}
    if key.startswith("eyJ"):
        h["Authorization"] = f"Bearer {key}"
    return h


def sb_select(table: str, params: dict) -> list:
    url, key = _get_sb_env()
    r = requests.get(f"{url}/rest/v1/{table}", headers=_sb_headers(key), params=params, timeout=20)
    if not r.ok:
        raise RuntimeError(f"Supabase SELECT failed [{table}] ({r.status_code}): {r.text}")
    data = r.json()
    return data if isinstance(data, list) else []


def send_web_push(title: str, body: str, url: str = "/#guestbook", tag: str = "bc7800-visitor") -> int:
    if webpush is None:
        print("[WARN] pywebpush not installed; skipping push.")
        return 0

    raw_priv = os.environ.get("VAPID_PRIVATE_KEY", "").strip()
    if not raw_priv:
        print("[WARN] VAPID_PRIVATE_KEY not set; skipping push.")
        return 0

    subs = sb_select("push_subscriptions", {"select": "endpoint,p256dh,auth,device_label"})
    if not subs:
        print("[INFO] No push subscriptions registered.")
        return 0

    pem_text = raw_priv.replace("\\n", "\n").replace("\r\n", "\n").strip() + "\n"
    tmp_path = None
    sent = 0
    try:
        if "BEGIN" in pem_text:
            with tempfile.NamedTemporaryFile(mode="w", suffix=".pem", delete=False, encoding="utf-8") as tf:
                tf.write(pem_text)
                tmp_path = tf.name
            key_arg = tmp_path
        else:
            key_arg = raw_priv

        payload = json.dumps(
            {"title": title, "body": body, "url": url, "tag": tag, "silent": False},
            ensure_ascii=False,
        )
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
                    vapid_claims={"sub": f"mailto:{ADMIN_EMAIL}"},
                )
                sent += 1
            except WebPushException as e:
                print(f"[WARN] Push failed ({s.get('device_label', 'unknown')}): {e}")
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass

    print(f"[OK] Push sent to {sent}/{len(subs)} device(s): {title}")
    return sent


def load_state() -> dict:
    if STATE_FILE.exists():
        try:
            data = json.loads(STATE_FILE.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                return data
        except Exception:
            pass
    return {}


def save_state(state: dict) -> None:
    state["updated_at"] = datetime.now(timezone.utc).isoformat()
    STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser(description="Notify admin via Web Push on new visitor activity")
    parser.add_argument("--test", action="store_true", help="Send a test push notification immediately")
    parser.add_argument("--include-admin", action="store_true", help="Include admin-authored entries")
    args = parser.parse_args()

    if args.test:
        send_web_push(
            title="[방문자 알림 테스트] BUSYCHRONICLER7800",
            body="방명록 및 신규 가입 Web Push 알림 파이프라인이 정상 연동되었습니다.",
            url="/#guestbook",
            tag="bc7800-visitor-test",
        )
        return 0

    state = load_state()
    initialized = bool(state.get("initialized"))

    # 1) 방명록 최신 항목 조회
    gb_rows = sb_select(
        "guestbook",
        {"select": "id,author_name,author_email,badge_label,message,created_at", "order": "id.desc", "limit": "20"},
    )
    max_gb_id = max((int(r.get("id") or 0) for r in gb_rows), default=0)

    # 2) 신규 가입 프로필 조회 (테이블/컬럼 없는 경우 안전 무시)
    prof_rows = []
    try:
        prof_rows = sb_select(
            "user_profiles",
            {"select": "user_id,email,created_at", "order": "created_at.desc", "limit": "15"},
        )
    except Exception as e:
        print(f"[INFO] user_profiles check skipped: {e}")
    latest_prof_ts = str(prof_rows[0].get("created_at") or "") if prof_rows else ""

    # 첫 실행 시 기존 데이터로 워터마크만 초기화 (과거 글 폭탄 방지)
    if not initialized:
        state = {
            "initialized": True,
            "last_guestbook_id": max_gb_id,
            "last_profile_ts": latest_prof_ts,
        }
        save_state(state)
        print(f"[INIT] Baseline saved (guestbook_id={max_gb_id}, profile_ts={latest_prof_ts})")
        return 0

    last_gb_id = int(state.get("last_guestbook_id") or 0)
    last_prof_ts = str(state.get("last_profile_ts") or "")

    # 새 방명록 필터링
    new_gb = []
    for r in reversed(gb_rows):
        rid = int(r.get("id") or 0)
        email = str(r.get("author_email") or "").strip().lower()
        if rid > last_gb_id and (args.include_admin or email != ADMIN_EMAIL):
            new_gb.append(r)

    if len(new_gb) == 1:
        r = new_gb[0]
        who = str(r.get("author_name") or r.get("author_email") or "익명 방문자").strip()
        badge = f" [{r['badge_label']}]" if r.get("badge_label") else ""
        msg = str(r.get("message") or "").strip().replace("\n", " ")
        if len(msg) > 90:
            msg = msg[:87] + "..."
        send_web_push(
            title=f"[새 방명록] {who}{badge}",
            body=msg or "(내용 없음)",
            url="/#guestbook",
            tag=f"bc7800-gb-{r.get('id')}",
        )
    elif len(new_gb) > 1:
        names = ", ".join(str(r.get("author_name") or "방문자").strip() for r in new_gb[:3])
        last_msg = str(new_gb[-1].get("message") or "").strip().replace("\n", " ")[:60]
        send_web_push(
            title=f"[새 방명록 {len(new_gb)}건] {names}",
            body=f"최근: {last_msg}",
            url="/#guestbook",
            tag="bc7800-gb-batch",
        )

    # 신규 가입자 필터링
    new_profs = []
    for p in reversed(prof_rows):
        ts = str(p.get("created_at") or "")
        email = str(p.get("email") or "").strip().lower()
        if ts and ts > last_prof_ts and (args.include_admin or email != ADMIN_EMAIL):
            new_profs.append(p)

    if new_profs:
        emails = ", ".join(str(p.get("email") or "신규 계정") for p in new_profs[:2])
        extra = f" 외 {len(new_profs) - 2}명" if len(new_profs) > 2 else ""
        send_web_push(
            title=f"[신규 방문자 가입] {emails}{extra}",
            body="busychronicler7800.github.io에 새 계정이 등록되었습니다.",
            url="/#guestbook",
            tag="bc7800-new-user",
        )

    state["last_guestbook_id"] = max(last_gb_id, max_gb_id)
    if latest_prof_ts > last_prof_ts:
        state["last_profile_ts"] = latest_prof_ts
    save_state(state)

    if not new_gb and not new_profs:
        print(f"[IDLE] No new visitor activity (last_gb_id={state['last_guestbook_id']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
