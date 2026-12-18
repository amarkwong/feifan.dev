import { safeRemoteUrl, safeFetch, errorResponse } from "./_guard.js";
export async function onRequestGet({ request }) {
  try {
    const target = safeRemoteUrl(new URL(request.url).searchParams.get("url") || "");
    const headers = new Headers({ accept: "audio/*, application/octet-stream;q=.8" }); const range = request.headers.get("range"); if (range) headers.set("range", range);
    const response = await safeFetch(target, { headers }); if (!response.ok && response.status !== 206) return errorResponse(`Audio source returned HTTP ${response.status}`, 502);
    const type = response.headers.get("content-type") || ""; if (type && !/^(audio\/|application\/(octet-stream|mp4))/i.test(type)) return errorResponse("Source did not return audio", 415);
    const out = new Headers(); for (const key of ["content-type","content-length","content-range","accept-ranges","etag","last-modified"]) { const value=response.headers.get(key); if(value) out.set(key,value); }
    out.set("cache-control","private, no-store"); return new Response(response.body,{status:response.status,headers:out});
  } catch (error) { return errorResponse(error.message); }
}
