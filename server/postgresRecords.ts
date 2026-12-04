import type { RequestHandler } from 'express';
import { Pool } from 'pg';
import { requestRecords, type RecordSnapshot } from './atomicJson';

// One row is the complete, transactionally consistent state of a small dogfood instance.
// The same transaction owns dispatches, validator, wallet balances, receipts and replay IDs.
export async function openPostgresRecords(url: string, initialize: () => Promise<void>): Promise<RequestHandler> {
  const pool = new Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 6000 });
  pool.on('error', () => console.error('Idle Postgres connection lost.'));
  await pool.query('CREATE TABLE IF NOT EXISTS frum_records (id integer PRIMARY KEY CHECK (id = 1), files jsonb NOT NULL)');
  await pool.query("INSERT INTO frum_records VALUES (1, '{}'::jsonb) ON CONFLICT (id) DO NOTHING");

  async function begin(write: boolean) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const query = 'SELECT files FROM frum_records WHERE id = 1' + (write ? ' FOR UPDATE' : '');
      const { rows } = await client.query(query);
      if (!rows[0]) throw new Error('Missing dogfood state.');
      const snapshot: RecordSnapshot = { files: rows[0].files, changed: false };
      let finished: Promise<void> | undefined;
      async function finish(commit: boolean) {
        try {
          if (commit && snapshot.changed) {
            if (!write) throw new Error('Write attempted outside a locked transaction.');
            await client.query('UPDATE frum_records SET files = $1 WHERE id = 1', [JSON.stringify(snapshot.files)]);
          }
          await client.query(commit ? 'COMMIT' : 'ROLLBACK');
          client.release();
        } catch (error) {
          client.release(true);
          throw error;
        }
      }
      return { snapshot, finish: (commit: boolean) => (finished ??= finish(commit)) };
    } catch (error) {
      client.release(true);
      throw error;
    }
  }

  const initial = await begin(true);
  try {
    await requestRecords.run(initial.snapshot, initialize);
    await initial.finish(true);
  } catch (error) {
    await initial.finish(false);
    throw error;
  }

  return async (req, res, next) => {
    if (req.path === '/api/health') {
      try { await pool.query('SELECT 1'); next(); }
      catch { res.status(503).json({ error: 'State store unavailable.' }); }
      return;
    }
    const readsState = req.path.startsWith('/api/') || ['/rss.xml', '/feed.json', '/llms.txt'].includes(req.path);
    if (!readsState) return next();
    try {
      const txn = await begin(!['GET', 'HEAD'].includes(req.method) || req.path === '/api/chain/wallet');
      const send = res.send.bind(res);
      if (res.destroyed) { await txn.finish(false); return; }
      res.once('close', () => { void txn.finish(false).catch(() => {}); });
      res.send = (body) => {
        void txn.finish(res.statusCode < 400).then(
          () => { if (!res.destroyed) send(body); },
          () => { if (!res.destroyed) sendFailure(); },
        );
        return res;
      };
      function sendFailure() {
        res.status(503).type('application/json');
        send(JSON.stringify({ error: 'The operation could not be committed.' }));
      }
      requestRecords.run(txn.snapshot, next);
    } catch {
      res.status(503).json({ error: 'State store unavailable.' });
    }
  };
}
