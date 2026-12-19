import test from 'node:test';
import assert from 'node:assert/strict';
import {distanceKm, estimateMinutes, connectionSpan} from '../lounge/trip/estimate.mjs';
import {chinaStarter, withConnections, ensureConnections, setConnectionMode, unsetConnection, confirmConnection, reorderCity, remove, validate, change, isUnset, isConnection} from '../lounge/trip/model.mjs';

const slots = n => Math.round(n * 48);
const planned = () => withConnections(chinaStarter());
const conn = (s, a, b) => s.items.find(x => isConnection(x) && x.departure === a && x.arrival === b);
const city = (s, id) => s.items.find(x => x.id === id);

test('distance estimates are sensible and unknown cities get a half-day default', () => {
  assert.ok(Math.abs(distanceKm('Shanghai', 'Beijing') - 1068) < 40);
  assert.equal(distanceKm('Shanghai', 'Atlantis'), null);
  assert.equal(estimateMinutes('Shanghai', 'Atlantis'), 360);
  assert.ok(estimateMinutes('Shanghai', 'Suzhou') <= 120, 'a short hop is about an hour or two');
  assert.ok(estimateMinutes('Beijing', 'Chengdu', 'flight') < estimateMinutes('Beijing', 'Chengdu', 'rail'), 'long routes are faster by air');
  assert.equal(estimateMinutes('Beijing', 'Chengdu') % 30, 0);
});

test('a real service spans the half-hours that contain it', () => {
  assert.deepEqual(connectionSpan('2026-12-31T08:12', 51), {date: '2026-12-31T08:00', slots: 3});
  assert.deepEqual(connectionSpan('2026-12-31T08:00', 60), {date: '2026-12-31T08:00', slots: 2});
  assert.equal(connectionSpan('soon', 60), null);
});

test('every pair of neighbouring cities gets a dotted placeholder and every stay keeps its length', () => {
  const before = chinaStarter(), s = planned(), pairs = s.items.filter(isUnset);
  assert.equal(pairs.length, 6);
  for (const t of pairs) { assert.equal(t.status, 'unset'); assert.equal(t.kind, 'Transfer'); assert.ok(t.estimate.minutes >= 90); }
  for (const c of before.items.filter(x => x.type === 'city')) assert.equal(slots(city(s, c.id).days), slots(c.days), c.title + ' keeps its length');
  const cities = s.items.filter(x => x.type === 'city').sort((a, b) => a.start - b.start);
  for (let i = 0; i < cities.length - 1; i++) {
    const t = pairs.find(x => x.fromCityId === cities[i].id);
    assert.equal(slots(t.start), slots(cities[i].start) + slots(cities[i].days), 'the placeholder starts when the stay ends');
    assert.equal(slots(cities[i + 1].start), slots(t.start) + slots(t.days), 'the next stay starts when it ends');
  }
  assert.equal(withConnections(s).items.length, s.items.length, 'running it twice adds nothing');
  const fixed = id => [city(s, id).start, city(s, id).days];
  assert.deepEqual(fixed('mu716'), [city(before, 'mu716').start, city(before, 'mu716').days], 'booked flights do not move');
});

test('choosing a mode re-estimates; confirming resizes to the real duration and later stays move to match', () => {
  let s = planned();
  const id = conn(s, 'Shanghai', 'Suzhou').id, xiapuBefore = city(s, 'xiapu').start;
  s = setConnectionMode(s, id, 'rail');
  assert.equal(city(s, id).kind, 'Railway');
  s = confirmConnection(s, id, {mode: 'rail', number: 'g7001', departLocal: '2026-12-31T08:12', durationMin: 28, carrier: 'China Railway', fromName: 'Hongqiao', toName: 'Suzhou', price: {currency: 'CNY', low: 39, high: 40}});
  const t = city(s, id);
  assert.equal(t.status, 'confirmed');
  assert.equal(t.trainNo, 'G7001');
  assert.equal(slots(t.days), 2, '08:12 to 08:40 straddles two half-hours');
  assert.equal(t.fare.low, 39);
  assert.equal(t.estimate, undefined);
  assert.equal(slots(city(s, 'suzhou').start), slots(t.start) + slots(t.days), 'Suzhou starts when the train arrives');
  assert.ok(slots(city(s, 'xiapu').start) !== slots(xiapuBefore), 'later stays moved with it');
  assert.equal(slots(city(s, 'xiapu').days), slots(planned().items.find(x => x.id === 'xiapu').days), 'without changing their length');
  validate(s);
});

test('a flight confirmation fills the flight fields the card already knows how to show', () => {
  let s = planned();
  const id = conn(s, 'Shanghai', 'Suzhou').id;
  s = setConnectionMode(s, id, 'flight');
  s = confirmConnection(s, id, {mode: 'flight', number: 'mu5301', departLocal: '2026-12-31T09:10', arriveLocal: '2026-12-31T12:30', durationMin: 200, carrier: 'China Eastern Airlines', fromCode: 'SHA', toCode: 'CTU', verified: true});
  const t = city(s, id);
  assert.deepEqual([t.kind, t.flightNo, t.depAirport, t.arrAirport, t.depLocal, t.option.verified], ['Flight', 'MU5301', 'SHA', 'CTU', '2026-12-31T09:10', true]);
  assert.equal(slots(t.days), 7);
});

test('reset returns to a placeholder; bad input is refused', () => {
  let s = planned();
  const id = conn(s, 'Shanghai', 'Suzhou').id;
  s = confirmConnection(setConnectionMode(s, id, 'rail'), id, {mode: 'rail', number: 'G7001', departLocal: '2026-12-31T08:12', durationMin: 28});
  s = unsetConnection(s, id);
  assert.deepEqual([city(s, id).status, city(s, id).trainNo, city(s, id).option], ['unset', undefined, undefined]);
  assert.throws(() => confirmConnection(s, id, {mode: 'rail', number: 'G1', departLocal: 'later', durationMin: 5}), /usable times/);
  assert.throws(() => confirmConnection(s, id, {mode: 'rail', number: '', departLocal: '2026-12-31T08:12', durationMin: 28}), /number/);
  assert.throws(() => confirmConnection(s, 'nope', {}), /two city stays/);
});

test('reordering cities turns a confirmed service back into a placeholder for the new route', () => {
  let s = planned();
  const id = conn(s, 'Shanghai', 'Suzhou').id;
  s = confirmConnection(setConnectionMode(s, id, 'rail'), id, {mode: 'rail', number: 'G7001', departLocal: '2026-12-31T08:12', durationMin: 28});
  s = withConnections(reorderCity(s, 'suzhou', 'xian'));
  assert.ok(!s.items.some(x => x.trainNo === 'G7001'), 'the Shanghai→Suzhou train is gone');
  assert.ok(s.items.filter(isConnection).every(t => t.status === 'unset'));
  assert.equal(s.items.filter(isConnection).length, 6);
});

test('a removed placeholder stays removed for that pair (noLink)', () => {
  let s = planned();
  const t = conn(s, 'Shanghai', 'Suzhou');
  s = remove(s, t.id);
  city(s, t.fromCityId).noLink = t.toCityId;
  assert.equal(withConnections(s).items.filter(isConnection).length, 5);
});

test('growing a stay pushes its connection and every later stay down by the same amount', () => {
  const s = planned(), before = city(s, 'xian').start;
  const grown = withConnections(change(s, 'suzhou', {days: city(s, 'suzhou').days + 1}));
  assert.equal(slots(city(grown, 'xian').start) - slots(before), 48);
  assert.equal(slots(city(grown, conn(grown, 'Suzhou', 'Xiapu').id).start), slots(city(grown, 'suzhou').start) + slots(city(grown, 'suzhou').days));
});
