import { execute } from './engine.mjs';

// This fixed what-if changes one edge in the browser's in-memory graph only.
export function rewireSouth(db, enabled) {
  const original = 'museum-panel';
  const alternate = 'harbor-feed';
  const { rows } = execute(db, `
    MATCH (lift:Asset {id:'lift-south'})-[old:DEPENDS_ON]->(:Asset {id:$from}),
          (target:Asset {id:$to})
    DELETE old
    CREATE (lift)-[:DEPENDS_ON]->(target)
    RETURN target.id AS connectedTo`, enabled ? { from: original, to: alternate } : { from: alternate, to: original });
  if (rows.length !== 1) throw new Error('South lift dependency could not be changed.');
}
