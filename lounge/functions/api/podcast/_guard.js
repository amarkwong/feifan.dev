export function safeRemoteUrl(raw) {
  let url; try { url = new URL(raw); } catch { throw new Error("Invalid URL"); }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) throw new Error("Only public HTTPS addresses are allowed");
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host === "0.0.0.0" || host === "::1" || /^(10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) throw new Error("Private network addresses are not allowed");
  return url;
}

export const errorResponse = (message, status=400) => new Response(message, { status, headers: { "content-type":"text/plain; charset=utf-8", "cache-control":"no-store" } });

export async function safeFetch(initialUrl, init = {}, maxRedirects = 4) {
  let target = safeRemoteUrl(initialUrl);
  for (let count = 0; count <= maxRedirects; count += 1) {
    const response = await fetch(target, { ...init, redirect: "manual" });
    if (![301,302,303,307,308].includes(response.status)) return response;
    const location = response.headers.get("location");
    if (!location || count === maxRedirects) throw new Error("Too many redirects");
    target = safeRemoteUrl(new URL(location, target).href);
  }
  throw new Error("Too many redirects");
}
