import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { journey, scenarios } from '../data/scenarios.mjs';
import { execute, openGraph } from '../src/engine.mjs';
import { buildStore, queryNative, shippedStore } from './native.mjs';
import { rewireSouth } from '../src/wiring.mjs';

const read = (relative) => readFileSync(new URL(relative, import.meta.url), 'utf8');
const seed = read('../data/seed.cypher');
const routes = read('../data/routes.cypher');
const catalog = read('../data/catalog.cypher');
const bytes = readFileSync(new URL('../vendor/relate/relate_bg.wasm', import.meta.url));
const db = await openGraph(seed, bytes);
after(() => db.free());

const expected = {
  normal: ['excluded', 'clear', 'clear', 'unknown', 'clear'],
  lift: ['excluded', 'blocked', 'clear', 'unknown', 'clear'],
  shared: ['excluded', 'blocked', 'blocked', 'unknown', 'clear'],
  both: ['excluded', 'blocked', 'blocked', 'unknown', 'blocked'],
};
const identities = ['stairs', 'north-lift', 'south-lift', 'arcade-crossing', 'river-lift'];
const run = (failed, endpoints = journey) => execute(db, routes, { ...endpoints, failed }).rows;

function verifyScenarios() {
  for (const { id, failed } of scenarios) {
    const rows = run(failed);
    assert.deepEqual(rows.map((r) => r.segments[1]), identities);
    assert.deepEqual(rows.map((r) => r.minutes), [4, 6, 8, 9, 11]);
    assert.deepEqual(rows.map((r) => r.state), expected[id]);
    assert.deepEqual(rows.map((r) => r.listed), [false, true, true, true, true]);
  }
}

test('every incident changes the decision as specified by independent route expectations', () => {
  verifyScenarios();
  const [, north, south, arcade] = run(['museum-feed']);
  assert.deepEqual(north.reasons, [{ segment: 'north-lift', cause: 'museum-feed', kind: 'outage', chain: ['North lift', 'Museum panel M1', 'Museum power feed'] }]);
  assert.deepEqual(south.reasons, [{ segment: 'south-lift', cause: 'museum-feed', kind: 'outage', chain: ['South lift', 'Museum panel M1', 'Museum power feed'] }]);
  assert.deepEqual(arcade.reasons, [{ segment: 'arcade-crossing', cause: null, kind: 'segment-evidence', chain: [] }]);
  assert.deepEqual(run([], { from: journey.to, to: journey.from }), []);
});

test('directed walking graph and asset DAG fit the query bounds without dropping routes', () => {
  const graph = execute(db, catalog).rows[0];
  assert.equal(graph.locations.length - 1, 7);
  assert.equal(graph.assets.length - 1, 5);
  assert.deepEqual(graph.edges.map(({ id }) => id).sort(), [...graph.segments].sort());
  assert.equal(new Set(graph.segments).size, graph.segments.length);
  assert.ok(graph.edges.every(({ minutes }) => Number.isInteger(minutes) && minutes > 0));
  function walk(edges, position, visited) {
    if (position === journey.to) return [[]];
    return edges.filter((e) => e.from === position && !visited.has(e.to)).flatMap((e) =>
      walk(edges, e.to, new Set([...visited, e.to])).map((suffix) => [e.id, ...suffix]));
  }
  function checkAcyclic(id, visited) {
    assert.ok(!visited.has(id), `cyclic dependency at ${id}`);
    for (const e of graph.dependencies.filter((e) => e.from === id)) checkAcyclic(e.to, new Set([...visited, id]));
  }
  graph.assets.forEach(({ id }) => checkAcyclic(id, new Set()));
  const actual = run([]).map(({ segments }) => segments.join('|')).sort();
  assert.deepEqual(actual, walk(graph.edges, journey.from, new Set([journey.from])).map((ids) => ids.join('|')).sort());
});

test('all custom outage choices respect fixed facility dependencies', () => {
  const ids = ['lift-north', 'lift-south', 'lift-river', 'museum-panel', 'museum-feed', 'harbor-feed'];
  const shared = ['museum-panel', 'museum-feed'];
  for (let bitset = 0; bitset < (1 << ids.length); bitset++) {
    const failed = ids.filter((_, index) => bitset & (1 << index));
    const state = (dependencies) => dependencies.some((id) => failed.includes(id)) ? 'blocked' : 'clear';
    assert.deepEqual(run(failed).map((route) => route.state), [
      'excluded', state(['lift-north', ...shared]), state(['lift-south', ...shared]), 'unknown',
      state(['lift-river', 'harbor-feed']),
    ], failed.join(','));
  }
});

test('the live graph rewire changes only one route and can be undone', async () => {
  const alternate = await openGraph(seed, bytes);
  const query = (failed) => execute(alternate, routes, { ...journey, failed }).rows;
  try {
    const initial = query(['museum-feed']);
    rewireSouth(alternate, true);
    assert.deepEqual(query(['museum-feed']).map(({ state }) => state), ['excluded', 'blocked', 'clear', 'unknown', 'clear']);
    const south = query(['harbor-feed']).find(({ segments }) => segments[1] === 'south-lift');
    assert.deepEqual(south.reasons[0].chain, ['South lift', 'Harbor power feed']);
    rewireSouth(alternate, false);
    assert.deepEqual(query(['museum-feed']), initial);
  } finally {
    alternate.free();
  }
});

test('new evidence propagates and a missing dependency never silently clears a lift', async () => {
  const alternate = await openGraph(seed, bytes);
  const current = () => execute(alternate, routes, { ...journey, failed: ['museum-feed'] }).rows.find((r) => r.segments[1] === 'south-lift');
  try {
    assert.equal(current().state, 'blocked');
    execute(alternate, `MATCH (:Asset {id:'lift-south'})-[d:DEPENDS_ON]->(:Asset {id:'museum-panel'}) DELETE d`);
    assert.equal(current().state, 'unknown');
    execute(alternate, `MATCH (l:Asset {id:'lift-south'}),(f:Asset {id:'harbor-feed'}) CREATE (l)-[:DEPENDS_ON]->(f)`);
    assert.equal(current().state, 'clear');
    execute(alternate, `MATCH (a:Asset {id:'harbor-feed'}) SET a.evidence='undocumented'`);
    assert.equal(current().state, 'unknown');
    const blocked = execute(alternate, routes, { ...journey, failed: ['harbor-feed'] }).rows.find((r) => r.segments[1] === 'south-lift');
    assert.equal(blocked.state, 'blocked');
    execute(alternate, `MATCH (:Segment {id:'south-lift'})-[r:REQUIRES]->(:Asset) DELETE r`);
    assert.deepEqual(current().reasons, [{ segment:'south-lift', cause:null, kind:'missing-inventory', chain:[] }]);
  } finally {
    alternate.free();
  }
});

test('shipped and freshly generated Relate stores produce the same decisions as Wasm', () => {
  const directory = mkdtempSync(join(tmpdir(), 'stepfree-'));
  try {
    const fresh = join(directory, 'fresh.rl');
    buildStore(fresh);
    for (const path of [shippedStore, fresh]) {
      for (const { failed } of scenarios) {
        const params = { ...journey, failed };
        assert.deepEqual(queryNative(path, params).rows, run(failed));
      }
    }
  } finally {
    rmSync(directory, { recursive: true });
  }
});
