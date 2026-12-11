import init, { RelateDb } from '../vendor/relate/relate.js';

export async function openGraph(seed, bytes) {
  await init(bytes ? { module_or_path: bytes } : undefined);
  const db = new RelateDb();
  try {
    for (const result of db.executeScript(seed)) readEnvelope(result);
    return db;
  } catch (error) {
    db.free();
    throw error;
  }
}

export function execute(db, statement, parameters) {
  return readEnvelope(db.execute(statement, parameters === undefined ? null : JSON.stringify(parameters)));
}

function readEnvelope(text) {
  const result = JSON.parse(text);
  if (result.error) throw new Error(result.error);
  return result;
}
