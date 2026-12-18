import { BLOOD_FEED, sanitizeName, parseFeed, episodeFilename } from "./lib.js";

const $ = (id) => document.getElementById(id);
const state = { handle: null, feeds: loadFeeds(), syncing: false };
const ui = { warning: $("browser-warning"), choose: $("choose-device"), sync: $("sync-now"), device: $("device-name"), dot: $("status-dot"), note: $("permission-note"), feedList: $("feed-list"), addForm: $("add-feed"), feedUrl: $("feed-url"), progress: $("progress"), bar: $("progress-bar"), progressCopy: $("progress-copy"), report: $("report"), lastSync: $("last-sync"), wrongDialog: $("wrong-device-dialog"), wrongCopy: $("wrong-device-copy") };

init();
async function init() {
  const supported = "showDirectoryPicker" in window && "indexedDB" in window;
  ui.warning.hidden = supported;
  ui.choose.disabled = !supported;
  if (!supported) ui.note.textContent = "Chrome or Edge is required for safe folder access.";
  bindEvents(); renderFeeds(); renderLastReport();
  if (supported) {
    state.handle = await dbGet("device").catch(() => null);
    if (state.handle) {
      const permission = await state.handle.queryPermission({ mode: "readwrite" }).catch(() => "denied");
      if (permission === "granted") setConnected(state.handle);
      else { ui.device.textContent = `${state.handle.name} (permission needed)`; ui.choose.textContent = "Reconnect SWIM PRO"; }
    }
  }
}

function bindEvents() {
  $("show-add-feed").addEventListener("click", () => { ui.addForm.hidden = !ui.addForm.hidden; if (!ui.addForm.hidden) ui.feedUrl.focus(); });
  ui.choose.addEventListener("click", chooseDevice);
  ui.sync.addEventListener("click", syncAll);
  ui.addForm.addEventListener("submit", addFeed);
  ui.feedList.addEventListener("change", (event) => {
    const input = event.target.closest("input[data-feed]"); if (!input) return;
    const feed = state.feeds.find((item) => item.url === input.dataset.feed); if (!feed) return;
    feed.keep = Math.max(1, Math.min(100, Number(input.value) || 20)); saveFeeds(); renderFeeds();
  });
  ui.feedList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-remove]"); if (!button) return;
    state.feeds = state.feeds.filter((item) => item.url !== button.dataset.remove); saveFeeds(); renderFeeds();
  });
}

async function chooseDevice() {
  try {
    let handle = state.handle;
    if (handle) {
      const permission = await handle.requestPermission({ mode: "readwrite" });
      if (permission !== "granted") handle = null;
    }
    if (!handle) handle = await window.showDirectoryPicker({ id: "swim-pro", mode: "readwrite", startIn: "desktop" });
    if (!/swim\s*pro/i.test(handle.name)) {
      ui.wrongCopy.textContent = `You selected “${handle.name}”. Only continue if this is the OpenSwim drive.`;
      ui.wrongDialog.showModal();
      const result = await new Promise((resolve) => ui.wrongDialog.addEventListener("close", () => resolve(ui.wrongDialog.returnValue), { once: true }));
      if (result !== "confirm") { state.handle = null; return; }
    }
    state.handle = handle; await dbPut("device", handle); setConnected(handle);
  } catch (error) { if (error.name !== "AbortError") showReport([`Could not open the device: ${error.message}`], true); }
}

function setConnected(handle) { ui.device.textContent = handle.name; ui.dot.classList.add("ready"); ui.choose.textContent = "Change device"; ui.sync.disabled = false; ui.note.textContent = "Ready. Existing files will not be overwritten."; }

async function addFeed(event) {
  event.preventDefault(); const url = ui.feedUrl.value.trim();
  if (state.feeds.some((feed) => feed.url === url)) return showReport(["That podcast is already in your library."], true);
  const submit = ui.addForm.querySelector("button[type='submit']"); submit.disabled = true; submit.textContent = "Reading feed…";
  try { const data = await getFeed(url); state.feeds.push({ url, title: data.title, keep: 20 }); saveFeeds(); renderFeeds(); ui.addForm.reset(); ui.addForm.hidden = true; }
  catch (error) { showReport([error.message], true); }
  finally { submit.disabled = false; submit.textContent = "Add feed"; }
}

async function getFeed(url) {
  const response = await fetch(`/api/podcast/feed?url=${encodeURIComponent(url)}`);
  if (!response.ok) throw new Error((await response.text()) || "The podcast feed could not be read.");
  return parseFeed(await response.text(), url);
}

async function syncAll() {
  if (!state.handle || state.syncing) return;
  state.syncing = true; ui.sync.disabled = true; ui.choose.disabled = true; ui.progress.hidden = false; ui.bar.style.width = "0%";
  const results = []; let complete = 0; let total = 0;
  try {
    const plans = [];
    for (const feed of state.feeds) { const parsed = await getFeed(feed.url); feed.title = parsed.title; const episodes = parsed.episodes.slice(0, feed.keep || 20); total += episodes.length; plans.push({ feed, episodes }); }
    saveFeeds(); renderFeeds();
    const podcastRoot = await state.handle.getDirectoryHandle("Podcasts", { create: true });
    for (const plan of plans) {
      const folder = await podcastRoot.getDirectoryHandle(sanitizeName(plan.feed.title), { create: true });
      for (const episode of plan.episodes) {
        const filename = episodeFilename(episode); ui.progressCopy.textContent = `Checking ${plan.feed.title}: ${episode.title}`;
        if (await exists(folder, filename)) { results.push(`Skipped existing: ${episode.title}`); }
        else { await downloadEpisode(folder, filename, episode.url, (bytes) => ui.progressCopy.textContent = `Copying ${episode.title} · ${formatBytes(bytes)}`); results.push(`Added: ${episode.title}`); }
        complete += 1; ui.bar.style.width = `${total ? complete / total * 100 : 100}%`;
      }
    }
    const report = { at: new Date().toISOString(), results }; localStorage.setItem("swim-sync-report", JSON.stringify(report)); renderLastReport(); showReport(results.length ? results : ["Everything is already up to date."]);
  } catch (error) { results.push(`Sync stopped: ${friendlyError(error)}`); showReport(results, true); }
  finally { state.syncing = false; ui.sync.disabled = false; ui.choose.disabled = false; ui.progress.hidden = true; }
}

async function downloadEpisode(folder, filename, url, onProgress) {
  let response;
  try { response = await fetch(url); if (!response.ok) throw new Error(`HTTP ${response.status}`); }
  catch { response = await fetch(`/api/podcast/audio?url=${encodeURIComponent(url)}`); }
  if (!response.ok || !response.body) throw new Error(`Audio download failed (${response.status}).`);
  const file = await folder.getFileHandle(filename, { create: true }); const writable = await file.createWritable(); let bytes = 0;
  try { const reader = response.body.getReader(); while (true) { const { done, value } = await reader.read(); if (done) break; await writable.write(value); bytes += value.byteLength; onProgress(bytes); } await writable.close(); }
  catch (error) { try { await writable.abort(); await folder.removeEntry(filename); } catch {} throw error; }
}

async function exists(folder, name) { try { await folder.getFileHandle(name); return true; } catch (error) { if (error.name === "NotFoundError") return false; throw error; } }
function friendlyError(error) { if (error.name === "NotAllowedError") return "Folder permission was not granted."; if (error.name === "NotFoundError") return "The device was disconnected. Reconnect it and try again."; if (error.name === "QuotaExceededError") return "The device may be out of free space."; return error.message || "Unexpected error."; }
function renderFeeds() { ui.feedList.innerHTML = state.feeds.map((feed) => `<article class="feed-card"><div><h3>${escapeHtml(feed.title)}</h3><p>${escapeHtml(feed.url)}</p></div><div class="feed-actions"><label>Newest <input data-feed="${escapeHtml(feed.url)}" type="number" min="1" max="100" value="${feed.keep || 20}" aria-label="Number of newest episodes to sync for ${escapeHtml(feed.title)}" /></label>${feed.url === BLOOD_FEED ? "" : `<button class="remove-feed" data-remove="${escapeHtml(feed.url)}" type="button">Remove</button>`}</div></article>`).join(""); }
function renderLastReport() { const saved = JSON.parse(localStorage.getItem("swim-sync-report") || "null"); if (!saved) return; ui.lastSync.textContent = `Last synced ${new Date(saved.at).toLocaleString()}`; showReport(saved.results); }
function showReport(messages, isError = false) { ui.report.className = "empty-report"; ui.report.innerHTML = `<ul class="report-list">${messages.slice(-12).map((message) => `<li class="${isError ? "error" : ""}">${escapeHtml(message)}</li>`).join("")}</ul>`; }
function loadFeeds() { try { const saved = JSON.parse(localStorage.getItem("swim-sync-feeds") || "[]"); if (saved.length) return saved; } catch {} return [{ url: BLOOD_FEED, title: "Blood Podcast", keep: 20 }]; }
function saveFeeds() { localStorage.setItem("swim-sync-feeds", JSON.stringify(state.feeds)); }
function escapeHtml(value) { return String(value).replace(/[&<>"]/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[char])); }
function formatBytes(bytes) { return bytes > 1048576 ? `${(bytes/1048576).toFixed(1)} MB` : `${Math.round(bytes/1024)} KB`; }

function openDb() { return new Promise((resolve,reject) => { const request = indexedDB.open("swim-sync",1); request.onupgradeneeded=()=>request.result.createObjectStore("settings"); request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error); }); }
async function dbGet(key) { const db=await openDb(); return new Promise((resolve,reject)=>{ const req=db.transaction("settings").objectStore("settings").get(key); req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error); }); }
async function dbPut(key,value) { const db=await openDb(); return new Promise((resolve,reject)=>{ const tx=db.transaction("settings","readwrite"); tx.objectStore("settings").put(value,key); tx.oncomplete=resolve; tx.onerror=()=>reject(tx.error); }); }
