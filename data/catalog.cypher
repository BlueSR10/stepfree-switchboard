RETURN COLLECT {
  MATCH (a:Location)-[e:WALK]->(b:Location)
  OPTIONAL MATCH (s:Segment {id:e.id})
  RETURN {id:e.id, from:a.id, to:b.id, name:b.name, minutes:e.minutes,
          kind:coalesce(s.kind,'unknown')} AS step ORDER BY step.id
} AS edges,
COLLECT { MATCH (n:Location) RETURN n.id AS id ORDER BY id } AS locations,
COLLECT {
  MATCH (a:Asset)
  RETURN {id:a.id, name:a.name, kind:a.kind} AS asset ORDER BY asset.id
} AS assets,
COLLECT {
  MATCH (a:Asset)-[:DEPENDS_ON]->(b:Asset)
  RETURN {from:a.id,to:b.id} AS dependency ORDER BY dependency.from, dependency.to
} AS dependencies,
COLLECT { MATCH (s:Segment) RETURN s.id AS id ORDER BY id } AS segments
