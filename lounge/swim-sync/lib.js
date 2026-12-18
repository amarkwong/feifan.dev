export const BLOOD_FEED = "https://feeds.transistor.fm/blood-podcast";

export function sanitizeName(value, fallback = "Podcast") {
  const clean = String(value || "").normalize("NFKC").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").replace(/^\.+|\.+$/g, "").trim();
  return (clean || fallback).slice(0, 120);
}

export function parseFeed(xml, sourceUrl) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("This address did not return a valid podcast feed.");
  const channel = doc.querySelector("channel");
  const root = channel || doc.documentElement;
  const title = directText(root, "title") || new URL(sourceUrl).hostname;
  const nodes = [...doc.querySelectorAll("item, entry")];
  const episodes = nodes.map((node) => {
    const enclosure = node.querySelector("enclosure[url], link[rel='enclosure'][href], link[type^='audio'][href], content[url]");
    const audioUrl = enclosure?.getAttribute("url") || enclosure?.getAttribute("href") || "";
    const dateText = directText(node, "pubDate") || directText(node, "published") || directText(node, "updated");
    const date = new Date(dateText);
    return { title: directText(node, "title") || "Untitled episode", url: audioUrl, published: Number.isNaN(date.getTime()) ? null : date.toISOString(), id: directText(node, "guid") || directText(node, "id") || audioUrl };
  }).filter((episode) => /^https:\/\//i.test(episode.url));
  episodes.sort((a,b) => new Date(b.published || 0) - new Date(a.published || 0));
  if (!episodes.length) throw new Error("No downloadable audio episodes were found in this feed.");
  return { title: title.trim(), episodes };
}

function directText(node, tag) {
  const child = [...node.children].find((el) => el.localName === tag);
  return child?.textContent?.trim() || "";
}

export function episodeFilename(episode) {
  const day = episode.published ? episode.published.slice(0,10) : "Undated";
  return `${day} - ${sanitizeName(episode.title, "Episode")}.mp3`;
}
