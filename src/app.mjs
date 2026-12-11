import { execute, openGraph } from './engine.mjs';
import { journey, scenarios } from '../data/scenarios.mjs';
import { rewireSouth } from './wiring.mjs';

const $ = (id) => document.getElementById(id);
const node = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
};

const statusNames = { clear: 'Clear in model', blocked: 'Blocked', unknown: 'Needs verification', excluded: 'Stairs · excluded' };
const incidentButtons = new Map();
const assetInputs = new Map();
let graph, query, catalog;
let base, current, selected;
let activeFailures;
let activeJourney = journey;
const routeName = ({ places }) => places.slice(2, -1).join(' / ') || places.at(-1);

try {
  const [seed, routesQuery, catalogQuery] = await Promise.all(['seed', 'routes', 'catalog'].map(async (name) => {
    const response = await fetch(new URL(`../data/${name}.cypher`, import.meta.url));
    if (!response.ok) throw new Error(`Could not load ${name}.cypher (HTTP ${response.status})`);
    return response.text();
  }));
  graph = await openGraph(seed);
  catalog = execute(graph, catalogQuery).rows[0];
  query = routesQuery;
  base = execute(graph, query, { ...journey, failed: [] }).rows;
  // A browser can restore form state independently of the fresh graph.
  $('rewire').checked = false;
  registerControls();
  if (apply(scenarios.find(({ id }) => id === 'shared').failed)) {
    $('startup').hidden = true;
    $('workspace').hidden = false;
  }
} catch (error) {
  showFailure(error);
}

function registerControls() {
  for (const preset of scenarios) {
    const button = node('button', undefined, 'preset');
    button.type = 'button';
    button.append(node('strong', preset.name), node('small', preset.detail));
    button.addEventListener('click', () => apply(preset.failed));
    incidentButtons.set(preset.id, button);
    $('presets').append(button);
  }
  for (const asset of catalog.assets) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    const label = node('label', undefined, 'asset');
    label.append(input, node('span', asset.name));
    assetInputs.set(asset.id, input);
    $('assets').append(label);
    input.addEventListener('change', () => apply([...assetInputs].filter(([, el]) => el.checked).map(([id]) => id)));
  }
  $('rewire').addEventListener('change', ({ currentTarget }) => {
    try {
      rewireSouth(graph, currentTarget.checked);
      apply(activeFailures);
    } catch (error) {
      showFailure(error);
    }
  });
  $('reverse').addEventListener('click', ({ currentTarget }) => {
    const reverse = activeJourney === journey;
    activeJourney = reverse ? { from: journey.to, to: journey.from } : journey;
    currentTarget.setAttribute('aria-pressed', String(reverse));
    $('journey-from').textContent = reverse ? 'Harbor platform' : 'Museum street entrance';
    $('journey-to').textContent = reverse ? 'Museum street entrance' : 'Harbor platform';
    apply(activeFailures);
  });
  const version = execute(graph, `CALL dbms.components() YIELD name, versions WHERE name = 'Relate' RETURN versions[0] AS version`).rows[0].version;
  $('graph-facts').textContent = `Relate ${version} WASM · in memory · ${catalog.locations.length} checkpoints · ${catalog.assets.length} assets`;
}

function showFailure(error) {
  const status = $('startup');
  status.replaceChildren(node('strong', 'Relate could not complete the query.'), node('p', error.message));
  status.hidden = false;
  $('workspace').hidden = true;
}

function apply(failed) {
  try {
    const params = { ...activeJourney, failed: failed.slice().sort() };
    activeFailures = params.failed;
    current = execute(graph, query, params).rows;
    const sameIncident = (preset) => preset.failed.length === params.failed.length && preset.failed.every((id) => params.failed.includes(id));
    for (const preset of scenarios) incidentButtons.get(preset.id).setAttribute('aria-pressed', String(sameIncident(preset)));
    for (const [id, input] of assetInputs) input.checked = params.failed.includes(id);
    const best = current.find(({ state }) => state === 'clear');
    const previousBest = activeJourney === journey ? base.find(({ state }) => state === 'clear') : null;
    // The local check sees stairs and missing local evidence, but not upstream causes.
    const direct = current.filter((route) => route.state !== 'excluded' && route.reasons.every(({ chain }) => chain.length > 1));
    const unsupported = direct.filter(({ state }) => state !== 'clear').map(routeName);
    const unknown = current.filter(({ state }) => state === 'unknown').length;
    const fasterUnknown = current.find(({ state, minutes }) => state === 'unknown' && best && minutes < best.minutes);
    const title = best ? `${routeName(best)} · ${best.minutes} min` : current.length === 0 ? 'No route in the model' : 'No confirmed route in this scenario';
    const unresolved = current.find(({ state }) => state === 'unknown')?.reasons[0]?.segment.replaceAll('-', ' ');
    const next = best ? 'This is the fastest route supported by the modeled facts.'
      : current.length === 0 ? 'The directed fixture contains no route for these endpoints.'
      : unknown ? `Ask station accessibility staff to verify ${unresolved ?? 'the unresolved segment'} before suggesting a detour.`
      : 'Do not propose a modeled detour. Escalate the affected equipment for review.';
    const baseline = previousBest ? `Baseline: ${routeName(previousBest)} · ${previousBest.minutes} min` : 'Baseline: no confirmed route';
    $('verdict').dataset.state = best ? 'clear' : current.length === 0 ? 'empty' : unknown ? 'unknown' : 'blocked';
    $('verdict').replaceChildren(node('p', baseline, 'baseline'), node('p', title, 'headline'), node('p', next, 'next'));
    if ($('rewire').checked) $('verdict').append(node('p', 'What-if active: South lift now depends on Harbor power. Nothing is saved.', 'next'));
    if (fasterUnknown) $('verdict').append(node('p', `${routeName(fasterUnknown)} is ${best.minutes - fasterUnknown.minutes} min shorter in this model, but still needs verification.`, 'next'));
    $('comparison').textContent = `Checking only directly required equipment clears ${direct.length} route(s). Checking upstream dependencies clears ${current.filter(({ state }) => state === 'clear').length}. ${unsupported.length ? `The direct check misses upstream evidence on ${unsupported.join(', ')}.` : 'The checks agree for this input.'}`;
    $('query').textContent = `${JSON.stringify(params, null, 2)}\n\n${query}`;
    $('query-result').textContent = JSON.stringify(current, null, 2);
    renderSharedCauses();
    const interesting = current.find(({ state }) => state === 'blocked') ?? current.find(({ state }) => state === 'unknown');
    renderRoutes((params.failed.length ? interesting ?? best : best) ?? current[0]);
    return true;
  } catch (error) {
    showFailure(error);
    return false;
  }
}

function renderSharedCauses() {
  const causes = new Map();
  for (const route of current) {
    if (route.state !== 'blocked') continue;
    for (const reason of route.reasons) {
      if (reason.kind !== 'outage') continue;
      let impact = causes.get(reason.cause);
      if (!impact) {
        impact = { name: reason.chain.at(-1), routes: new Set() };
        causes.set(reason.cause, impact);
      }
      impact.routes.add(routeName(route));
    }
  }
  const messages = [...causes.values()].filter(({ routes }) => routes.size > 1)
    .map(({ name, routes }) => `${name} blocks ${[...routes].join(' and ')}.`);
  const panel = $('shared-cause');
  panel.hidden = !messages.length;
  panel.textContent = messages.join(' ');
}

function renderRoutes(initial) {
  const list = $('route-list');
  list.replaceChildren();
  selected = null;
  for (const route of current) {
    const button = node('button', undefined, 'route');
    button.type = 'button';
    button.dataset.state = route.state;
    button.setAttribute('aria-pressed', String(route === initial));
    button.append(node('strong', routeName(route)), node('span', statusNames[route.state], 'state-label'), node('span', `${route.minutes} min`, 'route-time'));
    button.addEventListener('click', () => {
      selected?.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      selected = button;
      renderEvidence(route);
    });
    list.append(button);
    if (route === initial) selected = button;
  }
  renderEvidence(initial);
}

function renderEvidence(route) {
  const panel = $('evidence');
  panel.replaceChildren();
  if (!route) return;
  panel.append(node('h4', `${routeName(route)} evidence`), node('p', route.places.join(' → '), 'path'));
  if (route.state === 'excluded') {
    panel.append(node('p', 'This walking route contains stairs. It is not a step-free alternative.'));
    return;
  }
  if (!route.reasons.length) {
    panel.append(node('p', 'No outage or missing evidence affects this route under the selected facts.'));
    return;
  }
  const list = node('ul', undefined, 'reasons');
  for (const reason of route.reasons) {
    const item = node('li');
    const message = {
      outage: 'Unavailable equipment', 'asset-evidence': 'Unverified equipment dependency',
      'missing-inventory': 'Lift inventory missing', 'segment-evidence': 'Step-free status not documented',
    }[reason.kind];
    item.append(node('strong', message));
    const trace = reason.chain.length ? reason.chain.join(' → ') : reason.segment.replaceAll('-', ' ');
    item.append(node('span', trace));
    list.append(item);
  }
  panel.append(list);
}
