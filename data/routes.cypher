MATCH journey = (:Location {id:$from})-[:WALK*1..7]->(:Location {id:$to})
WHERE all(n IN nodes(journey) WHERE single(other IN nodes(journey) WHERE other = n))
WITH relationships(journey) AS edges, [n IN nodes(journey) | n.name] AS places
WITH places, [e IN edges | e.id] AS segments,
     reduce(total = 0, e IN edges | total + e.minutes) AS minutes,
     COLLECT {
       UNWIND edges AS edge
       OPTIONAL MATCH (s:Segment {id:edge.id})
       RETURN {id:edge.id, kind:coalesce(s.kind,'unknown'),
               documented:coalesce(s.evidence = 'documented',false),
               listed:coalesce(s.listed,false)} AS step
     } AS inventory,
     COLLECT {
       UNWIND edges AS edge
       OPTIONAL MATCH (s:Segment {id:edge.id})
       OPTIONAL MATCH path = (local:Asset)-[:DEPENDS_ON*0..5]->(cause:Asset)
       WHERE EXISTS { MATCH (s)-[:REQUIRES]->(local) }
       WITH edge, s, local, cause, path,
            cause IS NOT NULL AND cause.id IN $failed AS blocked,
            cause IS NOT NULL AND (
              coalesce(cause.evidence,'unknown') <> 'documented' OR
              (coalesce(cause.kind,'unknown') <> 'source' AND
               NOT EXISTS { MATCH (cause)-[:DEPENDS_ON]->(:Asset) })
            ) AS assetUnknown
       WHERE blocked OR assetUnknown OR (local IS NULL AND s.kind = 'lift')
       WITH edge.id AS segment, local.id AS localId, cause.id AS causeId,
            CASE WHEN blocked THEN 'outage' WHEN assetUnknown THEN 'asset-evidence' ELSE 'missing-inventory' END AS kind,
            [n IN nodes(path) | n.name] AS chain,
            [n IN nodes(path) | n.id] AS chainIds
       ORDER BY size(chainIds), chainIds
       WITH segment, localId, causeId, kind, collect(chain)[0] AS representative
       RETURN {segment:segment, cause:causeId, kind:kind, chain:coalesce(representative,[])} AS reason
       ORDER BY reason.segment, reason.kind, reason.cause, reason.chain
     } AS assetReasons
WITH places, segments, minutes, inventory,
     assetReasons + [step IN inventory WHERE NOT step.documented OR step.kind = 'unknown' |
       {segment:step.id, cause:null, kind:'segment-evidence', chain:[]}] AS reasons
RETURN places, segments, minutes, all(step IN inventory WHERE step.listed) AS listed,
       CASE WHEN any(step IN inventory WHERE step.kind = 'stairs') THEN 'excluded'
            WHEN any(reason IN reasons WHERE reason.kind = 'outage') THEN 'blocked'
            WHEN size(reasons) > 0 THEN 'unknown'
            ELSE 'clear' END AS state,
       reasons
ORDER BY minutes, size(segments), segments
