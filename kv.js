// Client minimale per Upstash Redis via REST (nessuna dipendenza da installare).
// Vercel Storage / Upstash imposta KV_REST_API_URL e KV_REST_API_TOKEN
// (oppure UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN).

const base = () => (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const token = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';

export async function pipeline(cmds) {
  if (!cmds.length) return [];
  const url = base();
  if (!url) throw new Error('Database non configurato: mancano KV_REST_API_URL e KV_REST_API_TOKEN.');
  const r = await fetch(url + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds),
  });
  if (!r.ok) throw new Error('Database: errore ' + r.status);
  const out = await r.json();
  return out.map((o) => {
    if (o && o.error) throw new Error('Database: ' + o.error);
    return o ? o.result : null;
  });
}

export async function cmd(...c) {
  return (await pipeline([c]))[0];
}

const parse = (v) => {
  try { return JSON.parse(v); } catch { return v; }
};

// HGETALL -> oggetto {campo: valore già convertito da JSON}
export function pairs(r) {
  const o = {};
  if (!r) return o;
  if (Array.isArray(r)) {
    for (let i = 0; i < r.length; i += 2) o[r[i]] = parse(r[i + 1]);
  } else {
    for (const k of Object.keys(r)) o[k] = parse(r[k]);
  }
  return o;
}
