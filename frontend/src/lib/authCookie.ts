/*
@cypher schema=1 source_sha256=97da2e46425c24fc853d305b0babbab8f194d8b3fe8882b76b0a92eb191b8f6e
MERGE (self:File {path:"frontend/src/lib/authCookie.ts"})
MERGE (pub:Symbol {id:"frontend/src/lib/authCookie.ts::isPublicAuthPath",kind:"function"})
MERGE (exp:Symbol {id:"frontend/src/lib/authCookie.ts::hasValidSessionExp",kind:"function"})
MERGE (self)-[:DEFINES]->(pub)
MERGE (self)-[:DEFINES]->(exp)
@endcypher
*/

export const SESSION_EXP_COOKIE = "star_auth_exp";

const PUBLIC_PREFIXES = ["/login", "/invitations", "/offline", "/.well-known", "/downloads"] as const;

export function isPublicAuthPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return PUBLIC_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

const MAX_SESSION_RETENTION_MS = 31 * 24 * 60 * 60 * 1000;

export function hasValidSessionExp(
  rawExp: string | undefined | null,
  nowMs = Date.now(),
): boolean {
  if (!rawExp) return false;
  const expMs = Number(rawExp);
  return (
    Number.isFinite(expMs) &&
    expMs > nowMs &&
    expMs <= nowMs + MAX_SESSION_RETENTION_MS
  );
}
