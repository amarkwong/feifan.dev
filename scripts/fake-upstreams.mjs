// Offline stand-ins for the services the trip Worker calls, so tests and the local dev
// server never use real quota. The flight shapes follow AeroDataBox's documented schema but
// are SYNTHETIC: replace with a recorded real response once an AeroDataBox key exists.
const json = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'content-type': 'application/json'}});
const addDay = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export const calls = {flight: 0, wikipedia: 0, commons: 0, llm: 0};

// number -> [from, to, local dep, utc offset hours, local arr, offset, airline]
const FLIGHTS = {
  SQ246: [['BNE', 'Brisbane', 'Australia/Brisbane'], ['SIN', 'Singapore Changi', 'Asia/Singapore'], '09:35', 10, '15:20', 8, ['Singapore Airlines', 'SQ']],
  CZ306: [['BNE', 'Brisbane', 'Australia/Brisbane'], ['CAN', 'Guangzhou Baiyun', 'Asia/Shanghai'], '11:00', 10, '18:30', 8, ['China Southern Airlines', 'CZ']],
  MU5301: [['SHA', 'Shanghai Hongqiao', 'Asia/Shanghai'], ['CTU', 'Chengdu Tianfu', 'Asia/Shanghai'], '09:10', 8, '12:30', 8, ['China Eastern Airlines', 'MU']],
  CA4501: [['SHA', 'Shanghai Hongqiao', 'Asia/Shanghai'], ['CTU', 'Chengdu Tianfu', 'Asia/Shanghai'], '14:25', 8, '17:50', 8, ['Air China', 'CA']],
};
const hm = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
function stamp(date, local, offset) { // -> {local: '2026-12-26 09:35+10:00', utc: '2026-12-25 23:35Z'}
  const minutes = hm(local) - offset * 60, shift = Math.floor(minutes / 1440), mm = ((minutes % 1440) + 1440) % 1440;
  const utcDay = addDay(date, shift), z = `${String(Math.floor(mm / 60)).padStart(2, '0')}:${String(mm % 60).padStart(2, '0')}`;
  const sign = offset < 0 ? '-' : '+', o = String(Math.abs(offset)).padStart(2, '0');
  return {local: `${date} ${local}${sign}${o}:00`, utc: `${utcDay} ${z}Z`};
}
export function flightBody(no, date) {
  const f = FLIGHTS[no];
  if (!f) return null;
  const [from, to, dep, depOff, arr, arrOff, [name, iata]] = f;
  const d = stamp(date, dep, depOff);
  // The arrival is on the same local date for these routes.
  const a = stamp(date, arr, arrOff);
  return [{
    number: `${iata} ${no.slice(2)}`, status: 'Expected', aircraft: {model: 'Airbus A350-900'}, airline: {name, iata},
    departure: {airport: {iata: from[0], name: from[1], municipalityName: from[1].split(' ')[0], timeZone: from[2]}, scheduledTime: {local: d.local, utc: d.utc}},
    arrival: {airport: {iata: to[0], name: to[1], municipalityName: to[1].split(' ')[0], timeZone: to[2]}, scheduledTime: {local: a.local, utc: a.utc}},
  }];
}

export async function fakeFetcher(input, init) {
  const url = new URL(typeof input === 'string' ? input : input.url);
  if (url.hostname === 'prod.api.market' || url.hostname === 'aerodatabox.p.rapidapi.com') {
    calls.flight++;
    const m = url.pathname.match(/\/flights\/number\/([A-Z0-9]+)\/(\d{4}-\d{2}-\d{2})$/);
    const body = m && flightBody(m[1], m[2]);
    return body ? json(body) : new Response(null, {status: 204});
  }
  if (url.hostname === 'generativelanguage.googleapis.com') {
    calls.llm++;
    const body = JSON.parse(init?.body ?? '{}'), prompt = body.contents?.[0]?.parts?.[0]?.text || '';
    if (prompt.includes('Wikimedia Commons')) {
      const files = prompt.includes('Wuyishan') ? ['File:Ghost invented file.jpg', 'File:Fair use pic.jpg', 'File:Wuyishan view.jpg'] : ['File:Ghost invented file.jpg'];
      return json({candidates: [{content: {parts: [{text: 'Found these.\n```json\n' + JSON.stringify({files}) + '\n```'}]}, groundingMetadata: {groundingChunks: [{web: {uri: 'https://example.org/x', title: 'commons'}}]}}]});
    }
    const date = (prompt.match(/on (\d{4}-\d{2}-\d{2})/) || [])[1] || '2026-12-30', flight = /flights/.test(prompt.split('\n')[0]);
    const options = flight
      ? [{number: 'MU5301', carrier: 'China Eastern', fromCode: 'SHA', toCode: 'CTU', departLocal: `${date}T09:10`, arriveLocal: `${date}T12:30`, priceLow: 700, priceHigh: 1100},
         {number: 'HU0000', carrier: 'Invented Air', fromCode: 'SHA', toCode: 'CTU', departLocal: `${date}T11:00`, arriveLocal: `${date}T14:10`, priceLow: 600, priceHigh: 900},
         {number: 'CA4501', carrier: 'Air China', fromCode: 'SHA', toCode: 'CTU', departLocal: `${date}T14:25`, arriveLocal: `${date}T17:50`, priceLow: 650, priceHigh: 1000}]
      : [{number: 'G7001', carrier: 'China Railway', fromName: 'Hongqiao', toName: 'Destination', departLocal: `${date}T08:12`, arriveLocal: `${date}T09:03`, priceLow: 54, priceHigh: 55},
         {number: 'D3125', carrier: 'China Railway', fromName: 'Hongqiao', toName: 'Destination', departLocal: `${date}T13:40`, arriveLocal: `${date}T15:02`, priceLow: 49, priceHigh: 52},
         {number: 'BAD!', departLocal: 'tomorrow', arriveLocal: 'later'}];
    return json({candidates: [{content: {parts: [{text: 'I searched the timetable.\n\n```json\n' + JSON.stringify({options}) + '\n```'}]}, groundingMetadata: prompt.includes('NO-SEARCH') ? undefined : {groundingChunks: [{web: {uri: 'https://vertexaisearch.example/redirect/1', title: 'trip.com'}}, {web: {uri: 'https://vertexaisearch.example/redirect/2', title: 'trip.com'}}, {web: {uri: 'http://insecure.example/x', title: 'bad'}}]}}]});
  }
  if (url.hostname === 'en.wikipedia.org') {
    calls.wikipedia++;
    const q = (url.searchParams.get('gsrsearch') || '').toLowerCase();
    const thumb = name => ({source: `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/${name}/480px-${name}`, width: 480, height: 320});
    const lead = n => ({pageid: 9, title: n, index: 1, thumbnail: thumb(n.replace(/ /g, '_') + '.jpg'), pageimage: n.replace(/ /g, '_') + '.jpg'});
    const pages = q.includes('yangshuo') ? [lead('Yangshuo skyline')] : q.includes('wuyishan') ? [lead('Wuyishan map')] : !q.includes('hyatt') ? [] : [
      {pageid: 1, title: 'Park Hyatt Tokyo', index: 1, thumbnail: thumb('Park_Hyatt_Tokyo.jpg'), pageimage: 'Park_Hyatt_Tokyo.jpg'},
      {pageid: 2, title: 'Hyatt', index: 2, thumbnail: thumb('Hyatt_logo.svg.png'), pageimage: 'Hyatt_logo.svg'}, // non-free on Wikipedia, absent from Commons
      {pageid: 3, title: 'Grand Hyatt', index: 3, thumbnail: {source: 'https://example.com/evil.jpg', width: 1, height: 1}, pageimage: 'Evil.jpg'}, // wrong host: dropped
    ];
    return json({query: {pages}});
  }
  if (url.hostname === 'commons.wikimedia.org') {
    calls.commons++;
    const titles = (url.searchParams.get('titles') || '').split('|');
    const photo = (title, over = {}) => ({title, imageinfo: [{url: 'x', thumburl: `https://upload.wikimedia.org/wikipedia/commons/thumb/c/c1/${title.slice(5).replace(/ /g, '_')}/900px-${title.slice(5).replace(/ /g, '_')}`, width: 3000, height: 1800, mime: 'image/jpeg', descriptionurl: `https://commons.wikimedia.org/wiki/${title.replace(/ /g, '_')}`, extmetadata: {LicenseShortName: {value: 'CC BY-SA 4.0'}, Artist: {value: '<a href="//x">Li <b>Wei</b></a>'}}, ...over}]});
    const pages = titles.map(title => title === 'File:Yangshuo skyline.jpg' || title === 'File:Wuyishan view.jpg' ? photo(title)
      : title === 'File:Wuyishan map.jpg' ? photo(title, {width: 600, height: 900})
      : title === 'File:Fair use pic.jpg' ? photo(title, {extmetadata: {LicenseShortName: {value: 'Fair use'}}})
      : title.includes('Park Hyatt')
      ? {title, imageinfo: [{descriptionurl: `https://commons.wikimedia.org/wiki/${title.replace(/ /g, '_')}`, extmetadata: {LicenseShortName: {value: 'CC BY-SA 4.0'}, Artist: {value: '<a href="//x">Jane <b>Doe</b></a> &amp; Co'}}}]}
      : {title, missing: true});
    return json({query: {pages}});
  }
  return new Response('Unexpected upstream in test: ' + url.hostname, {status: 599});
}
