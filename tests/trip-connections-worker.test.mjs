import test from 'node:test';
import assert from 'node:assert/strict';
import {handle, cleanOption, parseSuggestions} from '../infra/trip-worker.js';
import {fakeFetcher, calls} from '../scripts/fake-upstreams.mjs';
import {sqliteD1} from '../scripts/d1-sqlite.mjs';

const NOW = Date.parse('2026-11-28T03:00:00Z');
const env = (extra = {}) => ({DB: sqliteD1(), TRIP_EDITORS: 'me@example.test', LLM_API_KEY: 'secret-llm-key', FLIGHT_API_KEY: 'secret-flight-key', ...extra});
const ask = (e, query, {user = 'me@example.test', fetcher = fakeFetcher} = {}) =>
  handle(new Request(`https://lounge.test/api/trip/connections?${new URLSearchParams(query)}`), e, {verify: async () => user, fetcher, now: NOW});
const rail = {from: 'Shanghai', to: 'Suzhou', date: '2026-12-30', mode: 'rail'};
const air = {from: 'Shanghai', to: 'Chengdu', date: '2026-12-30', mode: 'flight'};

test('rail suggestions are validated: bad numbers and times are dropped, sources must be https', async () => {
  const res = await ask(env(), rail), body = await res.json();
  assert.equal(res.status, 200);
  assert.deepEqual(body.options.map(o => o.number), ['G7001', 'D3125']);
  assert.equal(body.options[0].durationMin, 51);
  assert.deepEqual(body.options[0].price, {currency: 'CNY', low: 54, high: 55});
  assert.deepEqual(body.sources, ['https://www.12306.cn/en/']);
  assert.ok(body.options.every(o => o.verified === false), 'rail is never marked verified');
});

test('flights are re-checked against the schedule: an invented flight is dropped, real ones take the provider times', async () => {
  const body = await (await ask(env(), air)).json();
  assert.deepEqual(body.options.map(o => o.number), ['MU5301', 'CA4501']);
  assert.ok(body.options.every(o => o.verified));
  assert.equal(body.options[0].fromCode, 'SHA');
  assert.equal(body.options[0].durationMin, 200);
});

test('without a flight provider key, flights are kept but stay unverified', async () => {
  const body = await (await ask(env({FLIGHT_API_KEY: undefined}), air)).json();
  assert.equal(body.options.length, 3);
  assert.ok(body.options.every(o => !o.verified));
});

test('a repeat is served from the cache and does not call the model or spend quota', async () => {
  const e = env();
  await ask(e, rail);
  const before = calls.llm, again = await (await ask(e, rail)).json();
  assert.equal(again.source, 'cache');
  assert.equal(calls.llm, before);
});

test('daily cap stops the model call and a failed model call refunds the quota', async () => {
  const e = env({LLM_DAILY_CAP: '1'});
  assert.equal((await ask(e, rail)).status, 200);
  const before = calls.llm, blocked = await ask(e, {...rail, to: 'Hangzhou'});
  assert.equal(blocked.status, 429);
  assert.equal(calls.llm, before);
  const e2 = env({LLM_DAILY_CAP: '1'}), down = async () => new Response('{}', {status: 500});
  assert.equal((await ask(e2, rail, {fetcher: down})).status, 502);
  assert.equal((await ask(e2, rail)).status, 200, 'the failed call did not use the cap');
});

test('the key goes to the model only in a header and never appears in an error', async () => {
  let seen;
  const spy = async (url, init) => { seen = {url: String(url), headers: init.headers}; throw new Error('boom secret-llm-key'); };
  const res = await ask(env(), rail, {fetcher: spy});
  assert.equal(res.status, 502);
  assert.doesNotMatch(await res.text(), /secret-llm-key/);
  assert.doesNotMatch(seen.url, /secret-llm-key|key=/);
  assert.equal(seen.headers['x-goog-api-key'], 'secret-llm-key');
});

test('input is validated, non-editors are refused and a missing key says so', async () => {
  const e = env();
  for (const bad of [{...rail, mode: 'boat'}, {...rail, date: 'soon'}, {...rail, to: 'shanghai'}, {...rail, from: ''}, {...rail, date: '2031-01-01'}]) assert.equal((await ask(e, bad)).status, 400, JSON.stringify(bad));
  assert.equal((await ask(e, rail, {user: 'friend@example.test'})).status, 403);
  assert.equal((await ask(env({LLM_API_KEY: undefined}), rail)).status, 503);
});

test('cleanOption and parseSuggestions reject anything outside the schema', () => {
  const good = {number: 'g1234', departLocal: '2026-12-30T08:12', arriveLocal: '2026-12-30T09:00', priceLow: 10, priceHigh: 20, carrier: 'CR<script>'};
  const o = cleanOption(good, 'rail', '2026-12-30');
  assert.equal(o.number, 'G1234');
  assert.doesNotMatch(o.carrier, /[<>]/);
  assert.equal(cleanOption({...good, departLocal: '2026-12-31T08:12', arriveLocal: '2026-12-31T09:00'}, 'rail', '2026-12-30'), null, 'wrong day');
  assert.equal(cleanOption({...good, arriveLocal: '2026-12-30T08:00'}, 'rail', '2026-12-30'), null, 'arrives before departing');
  assert.equal(cleanOption({...good, priceLow: 50, priceHigh: 10}, 'rail', '2026-12-30').price, null);
  assert.equal(cleanOption({...good, number: 'XYZ'}, 'flight', '2026-12-30'), null, 'not a flight number');
  assert.equal(cleanOption({...good, number: 'XYZ'}, 'rail', '2026-12-30'), null, 'not a train number');
  assert.deepEqual(parseSuggestions('no json here', 'rail', '2026-12-30'), []);
  assert.deepEqual(parseSuggestions('{"options":"x"}', 'rail', '2026-12-30'), []);
  assert.equal(parseSuggestions('```json\n' + JSON.stringify({options: [good, good]}) + '\n```', 'rail', '2026-12-30').length, 1, 'duplicates collapse');
});

test('a refused search (free Gemini key) explains why, refunds the quota and never leaks the key', async () => {
  const e = env({LLM_DAILY_CAP: '1'}), refuse = async () => new Response('{"error":{"status":"RESOURCE_EXHAUSTED","message":"secret-llm-key"}}', {status: 429});
  const res = await ask(e, rail, {fetcher: refuse}), text = await res.text();
  assert.equal(res.status, 502);
  assert.match(text, /billing/);
  assert.doesNotMatch(text, /secret-llm-key/);
  assert.equal((await ask(e, rail)).status, 200, 'the refused call did not use the cap');
});
