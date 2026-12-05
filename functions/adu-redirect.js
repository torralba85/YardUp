/**
 * Next normalizes trailing slashes before its configured redirects, causing a
 * two-hop redirect (/adu/ -> /adu -> /adu/ca). Return the direct /adu/ca
 * redirect target for exact /adu/ requests while preserving only the raw query
 * string (so percent-encoded paths like /%61du/?x=1 never corrupt Location).
 */
function aduIndexRedirectLocation(req) {
  if (!req || req.path !== "/adu/") return null;
  const rawUrl = typeof req.url === "string" ? req.url : "";
  const queryIndex = rawUrl.indexOf("?");
  const search = queryIndex >= 0 ? rawUrl.slice(queryIndex) : "";
  return `/adu/ca${search}`;
}

module.exports = { aduIndexRedirectLocation };
