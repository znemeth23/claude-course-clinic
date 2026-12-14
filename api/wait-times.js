const CLINIC_API_URL = 'https://api.thepittclinic.example/v1/reception/wait-time';
const EDGE_CACHE_SECONDS = 300;
const FALLBACK_CACHE_SECONDS = 30;
const MAX_MOCK_MINUTES = 180;
const MOCK_STEP_MINUTES = 5;

let lastKnown = null;

async function fetchClinicWaitTime() {
  // const apiKey = process.env.CLINIC_API_KEY;
  // const response = await fetch(CLINIC_API_URL, {
  //   headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
  //   signal: AbortSignal.timeout(5000)
  // });
  // if (!response.ok) {
  //   throw new Error(`Clinic API responded with ${response.status}`);
  // }
  // const body = await response.json();
  // return body.waitMinutes;

  const steps = MAX_MOCK_MINUTES / MOCK_STEP_MINUTES;
  return Math.floor(Math.random() * (steps + 1)) * MOCK_STEP_MINUTES;
}

function isValidMinutes(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function sendJson(req, res, statusCode, payload, cacheControl) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
  res.end(req.method === 'HEAD' ? undefined : JSON.stringify(payload));
}

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    res.end();
    return;
  }

  try {
    const waitMinutes = await fetchClinicWaitTime();
    if (!isValidMinutes(waitMinutes)) {
      throw new Error(`Clinic API (${CLINIC_API_URL}) returned no valid wait time`);
    }
    lastKnown = { waitMinutes, timestamp: new Date().toISOString() };
    sendJson(
      req,
      res,
      200,
      { ...lastKnown, stale: false },
      `public, max-age=0, s-maxage=${EDGE_CACHE_SECONDS}, stale-while-revalidate=60, stale-if-error=86400`
    );
  } catch (err) {
    console.error('Failed to get wait time from clinic API', err);
    const payload = lastKnown
      ? { ...lastKnown, stale: true }
      : { waitMinutes: null, timestamp: null, stale: true };
    sendJson(req, res, 200, payload, `public, max-age=0, s-maxage=${FALLBACK_CACHE_SECONDS}`);
  }
}
