/**
 * Zero-cost Cloudflare Cron Watchdog for frumscupper.io
 * Runs every 10 minutes (Cloudflare Free Workers tier: 100k reqs/day) to:
 *  1. Prevent Render's 15-minute idle spin-down cold starts.
 *  2. Verify origin health, memory RSS, and SHA-256 corpus Merkle root continuity.
 *  3. Trigger an optional Telegram/Webhook alert ONLY when the origin fails or degrades.
 *
 * Deploy: npx wrangler deploy --config workers/wrangler.toml
 */

export interface WatchdogEnv {
  ORIGIN_WATCHDOG_URL: string; // e.g. https://frumscupper.io/api/watchdog
  WATCHDOG_SECRET?: string;
  ALERT_WEBHOOK_URL?: string;
  WATCHDOG_KV?: KVNamespace;
}

interface WatchdogResponse {
  ok: boolean;
  uptimeSec: number;
  rssMb: number;
  postCount: number;
  merkleRoot: string;
  dataWritable: boolean;
  blueskyConfigured: boolean;
  checkedAt: string;
}

interface KVNamespace {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}

interface ScheduledEvent {
  cron: string;
  scheduledTime: number;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

async function runWatchdogCheck(env: WatchdogEnv): Promise<WatchdogResponse & { latencyMs: number; merkleChanged: boolean }> {
  const started = Date.now();
  const url = env.ORIGIN_WATCHDOG_URL || 'https://frumscupper.io/api/watchdog';
  const headers: Record<string, string> = {
    'User-Agent': 'frumscupper-cf-watchdog/1.0',
  };
  if (env.WATCHDOG_SECRET) {
    headers['x-watchdog-secret'] = env.WATCHDOG_SECRET;
  }

  const res = await fetch(url, { method: 'GET', headers });
  const latencyMs = Date.now() - started;

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Origin watchdog failed (${res.status}) in ${latencyMs}ms: ${body.slice(0, 140)}`);
  }

  const payload = (await res.json()) as WatchdogResponse;
  if (!payload.ok || !payload.dataWritable) {
    throw new Error(`Origin degraded: ok=${payload.ok}, writable=${payload.dataWritable}, rss=${payload.rssMb}MB`);
  }

  let merkleChanged = false;
  if (env.WATCHDOG_KV) {
    const prevRoot = await env.WATCHDOG_KV.get('last_merkle_root');
    if (prevRoot && prevRoot !== payload.merkleRoot) {
      merkleChanged = true;
    }
    await env.WATCHDOG_KV.put('last_merkle_root', payload.merkleRoot);
    await env.WATCHDOG_KV.put('last_check', JSON.stringify({ ...payload, latencyMs }));
  }

  return { ...payload, latencyMs, merkleChanged };
}

export default {
  async scheduled(_event: ScheduledEvent, env: WatchdogEnv, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      runWatchdogCheck(env).catch(async (err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Unknown watchdog failure';
        console.error('[frumscupper-watchdog]', msg);
        if (env.ALERT_WEBHOOK_URL) {
          await fetch(env.ALERT_WEBHOOK_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: `frumscupper.io watchdog alert: ${msg}`,
            }),
          }).catch(() => undefined);
        }
      })
    );
  },

  async fetch(_request: Request, env: WatchdogEnv): Promise<Response> {
    try {
      const report = await runWatchdogCheck(env);
      return new Response(JSON.stringify(report, null, 2), {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Watchdog error';
      return new Response(JSON.stringify({ ok: false, error: msg }), {
        status: 502,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }
  },
};
