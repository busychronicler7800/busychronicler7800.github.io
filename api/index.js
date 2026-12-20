export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Expose-Headers", "content-range, preference-applied, content-profile");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  const path = req.url.replace(/^\/api\/index/, "") || "/";
  if (path === "/ping") {
    return res.status(200).send("VERCEL_ALIVE");
  }

  const targetUrl = "https://riapxjwtalqvaevsnpnb.supabase.co" + path;

  const headers = {
    "apikey": req.headers["apikey"] || "",
    "authorization": req.headers["authorization"] || "",
    "content-type": req.headers["content-type"] || "application/json",
    "accept": req.headers["accept"] || "*/*"
  };
  const forwardReqHeaders = [
    "prefer",
    "accept-profile",
    "content-profile",
    "range",
    "range-unit",
    "if-match",
    "if-none-match",
    "x-client-info",
    "x-upsert"
  ];
  for (const h of forwardReqHeaders) {
    if (req.headers[h] !== undefined && req.headers[h] !== "") {
      headers[h] = req.headers[h];
    }
  }

  let body;
  if (req.method !== "GET" && req.method !== "HEAD") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    if (chunks.length) body = Buffer.concat(chunks);
  }

  try {
    const response = await fetch(targetUrl, {
      method: req.method,
      headers,
      body
    });

    const data = await response.arrayBuffer();
    res.status(response.status);
    res.setHeader("Content-Type", response.headers.get("content-type") || "application/json");
    for (const h of ["content-range", "preference-applied", "content-profile"]) {
      const val = response.headers.get(h);
      if (val) res.setHeader(h, val);
    }
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Expose-Headers", "content-range, preference-applied, content-profile");
    return res.send(Buffer.from(data));
  } catch (e) {
    return res.status(502).json({
      error: "Proxy error",
      message: e.message,
      cause: e.cause ? String(e.cause) : "none",
      targetUrl
    });
  }
}
