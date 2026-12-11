import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { journey, scenarios } from '../data/scenarios.mjs';

export const shippedStore = fileURLToPath(new URL('../data/stepfree.rl', import.meta.url));
const seed = readFileSync(new URL('../data/seed.cypher', import.meta.url), 'utf8');
const query = readFileSync(new URL('../data/routes.cypher', import.meta.url), 'utf8');

function run(args, input) {
  const result = spawnSync(process.env.RELATE_CLI || 'relate', args, {
    encoding: 'utf8', input, timeout: 5000, env: { ...process.env, RELATE_TELEMETRY: '0' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim() || `Relate exited with status ${result.status}`);
  return result.stdout;
}

export function buildStore(path) {
  if (existsSync(path)) throw new Error(`Refusing to overwrite an existing store: ${path}`);
  run(['query', '--database', path, '--mode', 'envelope'], seed);
}

export function queryNative(path, params) {
  if (!existsSync(path)) throw new Error(`Relate store does not exist: ${path}`);
  const args = ['--database', path, '--read-only', '--mode', 'envelope'];
  for (const [key, value] of Object.entries(params)) args.push('--param', `${key}=${JSON.stringify(value)}`);
  return JSON.parse(run([...args, query]));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, value, path = shippedStore] = process.argv.slice(2);
  try {
    if (command === 'build' && value) {
      buildStore(value);
      console.log(`Created ${value}`);
    } else if (command === 'query') {
      const preset = scenarios.find(({ id }) => id === (value ?? 'shared'));
      if (!preset) throw new Error(`Unknown scenario: ${value}`);
      console.log(JSON.stringify(queryNative(path, { ...journey, failed: preset.failed }), null, 2));
    } else {
      throw new Error('Use: node scripts/native.mjs query [normal|lift|shared|both] [store.rl] or build <new-store.rl>');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
