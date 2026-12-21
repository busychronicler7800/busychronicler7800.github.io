// =========================================================
// PWA WEB PUSH & URL HASH ROUTING
// =========================================================
const VAPID_PUBLIC_KEY = "BBHL98doAqg7LZVXAwRXc59EidVwkKrO7a-EWCU4TLyGptAhI_IT_X5P774Bg3FZtUSWIxBqEl2Nk--fClb8Tzk";

const HASH_REPORT_MAP = {
  "#report-morning": "morningbrief",
  "#report-review": "dailyreview",
  "#report-worklog": "worklog",
  "#report-stocks": "stocks",
  "#report-livepulse": "livepulse"
};

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function detectDeviceLabel() {
  const ua = navigator.userAgent || "";
  if (/iPad/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iPadOS";
  if (/iPhone/i.test(ua)) return "iOS";
  if (/Android/i.test(ua)) return "Android";
  if (/Windows/i.test(ua)) return "Windows";
  if (/Mac/i.test(ua)) return "macOS";
  return "Web";
}

function updatePushButtonUI(isSubscribed, statusText = "") {
  const btn = document.getElementById("btn-toggle-push");
  if (!btn) return;
  if (statusText) {
    btn.querySelector("span").innerText = statusText;
    return;
  }
  btn.classList.toggle("active", isSubscribed);
  btn.querySelector("span").innerText = isSubscribed ? "푸시 알림 ON" : "푸시 알림 켜기";
}

async function initPushFeature() {
  if (!("serviceWorker" in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.register("/sw.js");
    if ("PushManager" in window) {
      const sub = await reg.pushManager.getSubscription();
      updatePushButtonUI(Boolean(sub));
    }
  } catch (err) {
    console.warn("[PUSH] SW registration failed:", err);
  }
}

async function togglePushSubscription() {
  if (!currentUser || currentUser.email !== ADMIN_EMAIL) {
    alert("관리자 로그인 후 푸시 알림을 설정할 수 있습니다.");
    return;
  }

  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    alert("이 브라우저는 웹 푸시를 지원하지 않습니다.\niPhone/iPad에서는 Safari 하단 공유 버튼 → '홈 화면에 추가' 후 홈 화면 앱에서 실행해 주세요.");
    return;
  }

  const reg = await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();

  // 이미 구독 중이면 해제
  if (existing) {
    updatePushButtonUI(true, "해제 중...");
    const endpoint = existing.endpoint;
    await existing.unsubscribe();
    await sb.from("push_subscriptions").delete().eq("endpoint", endpoint);
    updatePushButtonUI(false);
    alert("이 기기의 푸시 알림을 해제했습니다.");
    return;
  }

  // 신규 구독
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    alert("알림 권한이 거부되었습니다. 기기 설정에서 알림을 허용해 주세요.");
    return;
  }

  try {
    updatePushButtonUI(false, "등록 중...");
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
    });

    const p256dh = arrayBufferToBase64Url(sub.getKey("p256dh"));
    const auth = arrayBufferToBase64Url(sub.getKey("auth"));

    const { error } = await sb.from("push_subscriptions").upsert({
      user_id: currentUser.id,
      endpoint: sub.endpoint,
      p256dh,
      auth,
      device_label: detectDeviceLabel(),
      updated_at: new Date().toISOString()
    }, { onConflict: "endpoint" });

    if (error) throw error;
    updatePushButtonUI(true);
    alert(`푸시 알림이 활성화되었습니다. (${detectDeviceLabel()})`);
  } catch (err) {
    updatePushButtonUI(false);
    alert("푸시 구독 실패: " + err.message);
  }
}

// =========================================================
// URL HASH ROUTING (#report-stocks 등 알림 클릭 직행)
// =========================================================
function applyHashRoute() {
  const hash = window.location.hash;
  if (hash === "#guestbook") {
    if (typeof switchTab === "function") switchTab("guestbook");
    if (typeof loadGuestbook === "function") loadGuestbook();
    return true;
  }
  const targetSub = HASH_REPORT_MAP[hash];
  if (!targetSub) return false;

  if (typeof currentUser === "undefined" || !currentUser || currentUser.email !== ADMIN_EMAIL) {
    return false;
  }

  if (typeof switchTab === "function") {
    switchTab("report");
  } else {
    const navBtn = document.getElementById("nav-report");
    if (navBtn) navBtn.click();
  }

  if (typeof switchReportSubTab === "function") {
    switchReportSubTab(targetSub);
  }
  return true;
}

window.addEventListener("hashchange", applyHashRoute);

window.addEventListener("load", () => {
  initPushFeature();

  // 로그인 세션 복원 직후 해시 라우팅 적용 (최대 5초 대기)
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    if (applyHashRoute() || tries >= 20) {
      clearInterval(timer);
    }
  }, 250);
});
