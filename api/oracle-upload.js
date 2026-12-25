const ADMIN_EMAIL = "kangsihoo0530@gmail.com";
const SUPABASE_PROXY_URL = "https://busychronicler7800-github-io-delta.vercel.app";
const SUPABASE_ANON_KEY = "sb_publishable_A3BcYO4bYJZGBbKmFivEaw_vTQqYIae";

const ALLOWED_ORIGINS = [
  "https://busychronicler7800.github.io",
  "https://busychronicler7800.com",
  "https://www.busychronicler7800.com",
  "https://bc-assistant-alpha.vercel.app",
  "http://localhost:3000",
  "http://localhost:5173",
  "http://127.0.0.1:5500"
];

function setCorsHeaders(req, res) {
  const origin = req.headers.origin || "";
  const allowOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : "https://busychronicler7800.github.io";
  res.setHeader("Access-Control-Allow-Origin", allowOrigin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-File-Name");
}

async function readRawBody(req) {
  if (Buffer.isBuffer(req.body)) return req.body;
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

async function handler(req, res) {
  setCorsHeaders(req, res);

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  const parBase = (process.env.ORACLE_PAR_URL || "").trim();
  const publicBase = (process.env.ORACLE_PUBLIC_BASE_URL || "").trim();
  if (!parBase || !publicBase) {
    return res.status(500).json({ error: "Vercel 환경변수(ORACLE_PAR_URL / ORACLE_PUBLIC_BASE_URL)가 설정되지 않았습니다." });
  }

  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "관리자 인증 토큰이 필요합니다." });
  }

  try {
    // 1) 관리자 계정 토큰 검증
    const userRes = await fetch(`${SUPABASE_PROXY_URL}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: authHeader
      }
    });

    if (!userRes.ok) {
      return res.status(401).json({ error: "로그인 세션이 유효하지 않습니다. 다시 로그인해 주세요." });
    }

    const userData = await userRes.json();
    if (!userData || String(userData.email || "").toLowerCase() !== ADMIN_EMAIL) {
      return res.status(403).json({ error: "관리자 계정만 업로드할 수 있습니다." });
    }

    // 2) 바이너리 파일 읽기
    const buffer = await readRawBody(req);
    if (!buffer || buffer.length === 0) {
      return res.status(400).json({ error: "빈 파일은 업로드할 수 없습니다." });
    }

    const rawName = String(req.headers["x-file-name"] || `img_${Date.now()}.webp`);
    const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
    const contentType = String(req.headers["content-type"] || "image/webp").split(";")[0].trim();

    const normalizedPar = parBase.endsWith("/") ? parBase : `${parBase}/`;
    const normalizedPub = publicBase.endsWith("/") ? publicBase : `${publicBase}/`;
    const encodedName = encodeURIComponent(safeName);

    // 3) Oracle Cloud Object Storage PUT 업로드
    const putRes = await fetch(`${normalizedPar}${encodedName}`, {
      method: "PUT",
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buffer.length)
      },
      body: buffer
    });

    if (!putRes.ok) {
      const errText = await putRes.text().catch(() => "");
      return res.status(502).json({
        error: `Oracle 업로드 실패 (${putRes.status}): ${errText.slice(0, 200)}`
      });
    }

    return res.status(200).json({
      url: `${normalizedPub}${encodedName}`,
      fileName: safeName,
      size: buffer.length
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "서버 업로드 중 오류가 발생했습니다." });
  }
}

module.exports = handler;
module.exports.config = {
  api: {
    bodyParser: false
  }
};
