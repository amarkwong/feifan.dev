import { safeRemoteUrl, safeFetch, errorResponse } from "./_guard.js";
export async function onRequestGet({ request }) {
  try {
    const target = safeRemoteUrl(new URL(request.url).searchParams.get("url") || "");
    const response = await safeFetch(target, { headers: { accept: "application/rss+xml, application/atom+xml, application/xml, text/xml;q=.9" } });
    if (!response.ok) return errorResponse(`Feed returned HTTP ${response.status}`, 502);
    const length = Number(response.headers.get("content-length") || 0); if (length > 5_000_000) return errorResponse("Feed is too large", 413);
    const text = await response.text(); if (text.length > 5_000_000) return errorResponse("Feed is too large", 413);
    return new Response(text, { headers: { "content-type":"application/xml; charset=utf-8", "cache-control":"public, max-age=300" } });
  } catch (error) { return errorResponse(error.message); }
}
