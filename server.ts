import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { ensureRecordDirectory, hasRecord, readRecord, requestRecords, writeJsonAtomically } from './server/atomicJson.ts';
import { openPostgresRecords } from './server/postgresRecords.ts';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { parseFrontmatterMarkdown } from './src/utils/markdown.ts';
import { SEED_POSTS } from './src/data/seedPosts.ts';
import type { BlogPost, PostCategory } from './src/types/blog.ts';
import {
  FrumChainEngine,
  deriveWalletAddress,
  verifyStripeWebhookSignature,
} from './server/chainEngine.ts';
import {
  FRUM_CREDIT_PACKS,
  canonicalStringify,
  computeMerkleRoot,
  sha256Hex,
  type ChainAccountRole,
  type GovernanceActionType,
  type SignedGovernanceProposal,
} from './src/theta0/blockchain.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const dogfoodSandbox = process.env.FRUM_DOGFOOD_SANDBOX === 'true';
if (dogfoodSandbox && process.env.STRIPE_SECRET_KEY?.trim()) throw new Error('Dogfood credits require a separate instance from live payments.');
const allowSandbox = !IS_PROD || dogfoodSandbox;
const DATA_DIR = path.resolve(process.env.DATA_DIR?.trim() || 'data');
const PUBLIC_ORIGIN = isSafeHttpUrl(process.env.APP_URL || '')
  ? new URL(process.env.APP_URL!).origin : 'https://frumscupper.io';
const POSTS_FILE = path.join(DATA_DIR, 'posts.json');
const SEED_EDITS_FILE = path.join(DATA_DIR, 'seed-edits.json');
const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const VALID_CATEGORIES = new Set<PostCategory>([
  'Distillation',
  'Architecture',
  'Release Notes',
]);

// Normal start and dev commands mount the published Markdown edition. A bare server can serve a frozen corpus for replay.
const editionIndex = process.argv.indexOf('--dispatch-edition');
function loadEdition(): BlogPost[] {
  if (editionIndex < 0) return SEED_POSTS;
  const directory = path.resolve(process.argv[editionIndex + 1]);
  const reserved = new Set(SEED_POSTS.flatMap(post => [post.slug, post.id]));
  const edition = fs.readdirSync(directory).filter(name => name.endsWith('.md')).sort().map(name => {
    const slug = name.slice(0, -3);
    const id = 'edition-' + slug;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || reserved.has(slug) || reserved.has(id)) throw new Error('Invalid or duplicate dispatch filename: ' + name);
    reserved.add(slug);
    reserved.add(id);
    const record = parseFrontmatterMarkdown(fs.readFileSync(path.join(directory, name), 'utf8'));
    return { ...record, id, slug };
  });
  return [...SEED_POSTS, ...edition];
}
const publishedSeeds = loadEdition();

interface AdminRecord {
  username: string;
  salt: string;
  hash: string;
}

interface AuthenticatedRequest extends Request {
  authUser?: string;
  authRole?: ChainAccountRole;
  authWallet?: string;
}

function ensureDataDir(): void {
  ensureRecordDirectory(DATA_DIR);
}

function getEnvCredentials(): { username: string; passcode: string } | null {
  const passcode = process.env.ADMIN_PASSCODE?.trim();
  if (
    !passcode ||
    passcode === 'MY_ADMIN_PASSCODE' ||
    passcode === 'CHANGE_ME_BEFORE_DEPLOY'
  ) {
    return null;
  }
  const username = process.env.ADMIN_USERNAME?.trim() || 'admin';
  return { username, passcode };
}

function getEnvBlueskyCredentials(): {
  identifier: string;
  appPassword: string;
  service: string;
} | null {
  const identifier = process.env.BSKY_IDENTIFIER?.trim();
  const appPassword = process.env.BSKY_APP_PASSWORD?.trim();
  const service = (process.env.BSKY_SERVICE?.trim() || 'https://bsky.social').replace(
    /\/+$/,
    ''
  );
  if (!identifier || !appPassword) return null;
  return { identifier, appPassword, service };
}

function readClaimedAdmin(): AdminRecord | null {
  try {
    if (!hasRecord(ADMIN_FILE)) return null;
    const parsed = readRecord<Partial<AdminRecord>>(ADMIN_FILE);
    if (parsed.username && parsed.salt && parsed.hash) {
      return {
        username: parsed.username,
        salt: parsed.salt,
        hash: parsed.hash,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function constantTimeMatch(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function verifyScryptPasscode(passcode: string, record: AdminRecord): boolean {
  const derived = crypto.scryptSync(passcode, record.salt, 64);
  const stored = Buffer.from(record.hash, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function signToken(
  username: string,
  role: ChainAccountRole,
  walletAddress: string
): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub: username,
      role,
      wallet: walletAddress,
      iat: Date.now(),
      exp: Date.now() + 1000 * 60 * 60 * 24,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(
  token: string
): { username: string; role: ChainAccountRole; walletAddress: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as {
      sub?: string;
      role?: ChainAccountRole;
      wallet?: string;
      exp?: number;
    };
    if (
      !decoded.sub ||
      (decoded.role !== 'admin' && decoded.role !== 'public') ||
      !decoded.wallet ||
      !decoded.exp ||
      decoded.exp <= Date.now()
    ) {
      return null;
    }
    return {
      username: decoded.sub,
      role: decoded.role,
      walletAddress: decoded.wallet,
    };
  } catch {
    return null;
  }
}

function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const verified = verifyToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  req.authUser = verified.username;
  req.authRole = verified.role;
  req.authWallet = verified.walletAddress;
  next();
}

function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  requireAuth(req, res, () => {
    if (req.authRole !== 'admin') {
      res.status(403).json({
        error:
          'Administrator privileges required. Public accounts cannot alter blockchain governance or dispatches.',
      });
      return;
    }
    next();
  });
}

function loadCustomPosts(): BlogPost[] {
  if (!hasRecord(POSTS_FILE)) return [];
  const posts = readRecord<BlogPost[]>(POSTS_FILE);
  if (!Array.isArray(posts)) throw new Error('Existing dispatch file is unreadable. Restore the backup.');
  return posts as BlogPost[];
}

function saveCustomPosts(posts: BlogPost[]): void {
  ensureDataDir();
  writeJsonAtomically(POSTS_FILE, posts);
}

function loadSeedEdits(): Record<string, BlogPost | null> {
  return hasRecord(SEED_EDITS_FILE) ? readRecord(SEED_EDITS_FILE) : {};
}

function getAllPostsSorted(custom = loadCustomPosts()): BlogPost[] {
  const edits = loadSeedEdits();
  const seeds = publishedSeeds.flatMap(seed => Object.hasOwn(edits, seed.id) ? edits[seed.id] ?? [] : seed);
  return [...custom, ...seeds].sort((a, b) => b.date.localeCompare(a.date));
}

function postRevision(post: BlogPost): string {
  return crypto.createHash('sha256').update(canonicalStringify(post)).digest('hex');
}

function versionedPost(post: BlogPost): BlogPost {
  return { ...post, revision: postRevision(post) };
}

function changeExistingPost(custom: BlogPost[], id: string, replacement: BlogPost | null) {
  if (publishedSeeds.some(seed => seed.id === id)) {
    ensureDataDir();
    writeJsonAtomically(SEED_EDITS_FILE, { ...loadSeedEdits(), [id]: replacement });
  } else {
    saveCustomPosts(custom.flatMap(post => post.id === id ? replacement ?? [] : post));
  }
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function isAllowedBlueskyService(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname.endsWith('bsky.social');
  } catch {
    return false;
  }
}

function slugify(title: string): string {
  return (
    title
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'untitled-dispatch'
  );
}

function reserveSlug(title: string, used: Set<string>): string {
  const base = slugify(title);
  let slug = base;
  for (let suffix = 2; used.has(slug); suffix++) slug = base + '-' + suffix;
  used.add(slug);
  return slug;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function createBlueskySession(
  service: string,
  identifier: string,
  appPassword: string
): Promise<{ accessJwt: string; did: string; handle: string }> {
  const res = await fetch(`${service}/xrpc/com.atproto.server.createSession`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password: appPassword }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Bluesky login failed (${res.status}): ${errText.slice(0, 120)}`);
  }
  return (await res.json()) as { accessJwt: string; did: string; handle: string };
}

async function startServer(): Promise<void> {
  const app = express();
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });
  const localEngine = new FrumChainEngine(DATA_DIR);
  function getChainEngine() {
    const records = requestRecords.getStore();
    if (!records) return localEngine;
    return (records.engine ??= new FrumChainEngine(DATA_DIR));
  }
  async function initializeRecords() {
    loadCustomPosts();
    await getChainEngine().init();
  }
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) app.use(await openPostgresRecords(databaseUrl, initializeRecords));
  else await initializeRecords();

  // Stripe Webhook MUST receive raw Buffer body before express.json()
  app.post(
    '/api/payments/stripe/webhook',
    express.raw({ type: 'application/json' }),
    async (req, res) => {
      const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
      if (!webhookSecret) {
        res.status(503).json({
          error: 'STRIPE_WEBHOOK_SECRET is not configured on the server.',
        });
        return;
      }
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(String(req.body || ''), 'utf8');
      const sigHeader = req.headers['stripe-signature'];
      const valid = verifyStripeWebhookSignature({
        rawBody,
        signatureHeader: Array.isArray(sigHeader) ? sigHeader[0] : sigHeader,
        webhookSecret,
      });
      if (!valid) {
        res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
        return;
      }

      try {
        const event = JSON.parse(rawBody.toString('utf8')) as {
          type?: string;
          data?: {
            object?: {
              id?: string;
              payment_status?: string;
              metadata?: { walletAddress?: string; packId?: string };
            };
          };
        };

        if (event.type === 'checkout.session.completed') {
          const session = event.data?.object;
          const sessionId = session?.id;
          const walletAddress = session?.metadata?.walletAddress;
          const packId = session?.metadata?.packId;
          if (
            sessionId &&
            walletAddress &&
            packId &&
            session?.payment_status === 'paid'
          ) {
            await getChainEngine().mintFromVerifiedStripe({
              sessionId,
              walletAddress,
              packId,
              source: 'stripe-webhook',
            });
          }
        }
        res.json({ received: true });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Unable to process Stripe webhook event.',
        });
      }
    }
  );

  app.use(express.json({ limit: '1mb' }));

  const publicRuntime = { ok: true, runtime: 'express-react', chain: 'frum-chain-v1',
    revision: process.env.RENDER_GIT_COMMIT || null, storage: databaseUrl ? 'postgres' : 'disk' };
  app.get('/api/health', (_req, res) => res.json(publicRuntime));
  app.get('/api/status', (_req, res) => {
    const posts = getAllPostsSorted();
    const latest = posts[0];
    res.json({ ...publicRuntime, dispatchCount: posts.length,
      latestDispatch: latest ? { title: latest.title, slug: latest.slug } : null,
      checkedAt: new Date().toISOString() });
  });

  app.get('/api/watchdog', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const secret = process.env.WATCHDOG_SECRET?.trim();
    if (secret && !constantTimeMatch(req.get('x-watchdog-secret') || '', secret)) {
      res.sendStatus(401);
      return;
    }
    try {
      const posts = getAllPostsSorted().sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      const leaves = await Promise.all(posts.map((post) => sha256Hex(canonicalStringify(post))));
      const dataWritable = Boolean(requestRecords.getStore()) || await fs.promises.access(DATA_DIR, fs.constants.W_OK).then(() => true, () => false);
      res.status(dataWritable ? 200 : 503).json({
        ok: dataWritable, dataWritable, postCount: posts.length, merkleRoot: await computeMerkleRoot(leaves),
        uptimeSec: Math.floor(process.uptime()), rssMb: Math.round(process.memoryUsage().rss / 1048576),
        blueskyConfigured: Boolean(getEnvBlueskyCredentials()), checkedAt: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({ ok: false, error: 'Unable to inspect the origin.' });
    }
  });

  // Machine-readable low-compute syndication endpoints
  app.get('/rss.xml', (_req, res) => {
    const posts = getAllPostsSorted();
    const items = posts
      .map(
        (p) => `    <item>
      <title>${escapeXml(p.title)}</title>
      <link>${escapeXml(PUBLIC_ORIGIN)}/#dispatch/${encodeURIComponent(p.slug)}</link>
      <guid isPermaLink="false">${escapeXml(p.id)}</guid>
      <pubDate>${new Date(`${p.date}T12:00:00Z`).toUTCString()}</pubDate>
      <category>${escapeXml(p.category)}</category>
      <description>${escapeXml(p.summary)}</description>
    </item>`
      )
      .join('\n');

    res.type('application/rss+xml; charset=utf-8').send(`<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
  <channel>
    <title>frumscupper.io — Central Distillation &amp; Notes</title>
    <link>${escapeXml(PUBLIC_ORIGIN)}</link>
    <description>Public technical distillations for www.frumscupper.com and Hugging Face notes.</description>
${items}
  </channel>
</rss>`);
  });

  app.get('/feed.json', (_req, res) => {
    const posts = getAllPostsSorted();
    res.type('application/feed+json; charset=utf-8').json({
      version: 'https://jsonfeed.org/version/1.1',
      title: 'frumscupper.io — Central Distillation & Notes',
      home_page_url: PUBLIC_ORIGIN,
      feed_url: `${PUBLIC_ORIGIN}/feed.json`,
      items: posts.map((p) => ({
        id: p.id,
        url: `${PUBLIC_ORIGIN}/#dispatch/${encodeURIComponent(p.slug)}`,
        title: p.title,
        summary: p.summary,
        content_text: p.body,
        date_published: `${p.date}T12:00:00Z`,
        tags: [p.category],
      })),
    });
  });

  app.get('/llms.txt', (_req, res) => {
    const posts = getAllPostsSorted();
    const lines = [
      '# frumscupper.io',
      '',
      '> Public technical distillation & release log for www.frumscupper.com (Telegram-authenticated AI platform) and Hugging Face organization.',
      '',
      '## Feeds',
      `- [RSS 2.0](${PUBLIC_ORIGIN}/rss.xml)`,
      `- [JSON Feed](${PUBLIC_ORIGIN}/feed.json)`,
      '',
      '## Dispatches',
      ...posts.map((p) => `- [${p.title}](${PUBLIC_ORIGIN}/#dispatch/${encodeURIComponent(p.slug)}) (${p.date} · ${p.category}): ${p.summary}`),
      '',
    ];
    res.type('text/plain; charset=utf-8').send(lines.join('\n'));
  });

  app.get('/api/auth/status', (req: AuthenticatedRequest, res) => {
    const envCreds = getEnvCredentials();
    const claimed = readClaimedAdmin();
    const requiresSetup = !IS_PROD && !envCreds && !claimed;
    const authHeader = req.headers.authorization;
    let authenticated = false;
    let username: string | null = null;
    let role: ChainAccountRole | null = null;
    let walletAddress: string | null = null;
    if (authHeader?.startsWith('Bearer ')) {
      const verified = verifyToken(authHeader.slice(7).trim());
      if (verified) {
        authenticated = true;
        username = verified.username;
        role = verified.role;
        walletAddress = verified.walletAddress;
      }
    }
    res.json({
      authenticated,
      username,
      role,
      walletAddress,
      requiresSetup,
      envConfigured: Boolean(envCreds),
    });
  });

  app.post('/api/auth/setup', async (req, res) => {
    if (IS_PROD) {
      res.status(403).json({ error: 'Configure the administrator on the host.' });
      return;
    }
    if (getEnvCredentials()) {
      res.status(409).json({
        error: 'Environment credentials are already configured.',
      });
      return;
    }

    const body = req.body as { username?: unknown; passcode?: unknown };
    const username =
      typeof body.username === 'string' && body.username.trim().length >= 2
        ? body.username.trim().slice(0, 40)
        : '';
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';

    if (!username) {
      res.status(400).json({ error: 'Username must be at least 2 characters.' });
      return;
    }
    if (passcode.length < 8) {
      res.status(400).json({ error: 'Passcode must be at least 8 characters.' });
      return;
    }

    ensureDataDir();
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
    const record: AdminRecord = { username, salt, hash };

    try {
      writeJsonAtomically(ADMIN_FILE, record, true);
    } catch {
      res.status(409).json({ error: 'Admin account has already been claimed.' });
      return;
    }

    const wallet = await getChainEngine().ensureWallet(username, 'admin');
    const token = signToken(username, 'admin', wallet.walletAddress);
    res.status(201).json({
      token,
      username,
      role: 'admin',
      walletAddress: wallet.walletAddress,
    });
  });

  app.post('/api/auth/login', async (req, res) => {
    const body = req.body as { username?: unknown; passcode?: unknown };
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';

    if (!username || !passcode) {
      res.status(400).json({ error: 'Username and passcode are required.' });
      return;
    }

    const envCreds = getEnvCredentials();
    if (envCreds) {
      const userOk = constantTimeMatch(username, envCreds.username);
      const passOk = constantTimeMatch(passcode, envCreds.passcode);
      if (!userOk || !passOk) {
        res.status(401).json({ error: 'Invalid credentials.' });
        return;
      }
      const wallet = await getChainEngine().ensureWallet(envCreds.username, 'admin');
      res.json({
        token: signToken(envCreds.username, 'admin', wallet.walletAddress),
        username: envCreds.username,
        role: 'admin',
        walletAddress: wallet.walletAddress,
      });
      return;
    }

    const claimed = readClaimedAdmin();
    if (!claimed) {
      res.status(409).json({ error: 'Admin setup has not been completed yet.' });
      return;
    }

    const userOk = constantTimeMatch(username, claimed.username);
    const passOk = verifyScryptPasscode(passcode, claimed);
    if (!userOk || !passOk) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const wallet = await getChainEngine().ensureWallet(claimed.username, 'admin');
    res.json({
      token: signToken(claimed.username, 'admin', wallet.walletAddress),
      username: claimed.username,
      role: 'admin',
      walletAddress: wallet.walletAddress,
    });
  });

  // Public Member Accounts (Wallet, Stripe Purchases, Ecosystem Utility Spend, Chain Explorer)
  app.post('/api/auth/public/register', async (req, res) => {
    const body = req.body as { username?: unknown; passcode?: unknown };
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';
    const reservedAdminName =
      getEnvCredentials()?.username || readClaimedAdmin()?.username || 'admin';

    try {
      const created = await getChainEngine().registerPublicUser(
        username,
        passcode,
        reservedAdminName
      );
      const token = signToken(created.username, 'public', created.walletAddress);
      res.status(201).json({
        token,
        username: created.username,
        role: 'public',
        walletAddress: created.walletAddress,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to create public account.',
      });
    }
  });

  app.post('/api/auth/public/login', async (req, res) => {
    const body = req.body as { username?: unknown; passcode?: unknown };
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const passcode = typeof body.passcode === 'string' ? body.passcode : '';
    if (!username || !passcode) {
      res.status(400).json({ error: 'Username and passcode are required.' });
      return;
    }

    const verified = await getChainEngine().verifyPublicUser(username, passcode);
    if (!verified) {
      res.status(401).json({ error: 'Invalid public account credentials.' });
      return;
    }
    const token = signToken(verified.username, 'public', verified.walletAddress);
    res.json({
      token,
      username: verified.username,
      role: 'public',
      walletAddress: verified.walletAddress,
    });
  });

  app.get('/api/posts', (_req, res) => {
    const custom = loadCustomPosts();
    const customIds = new Set(custom.map((p) => p.id));
    res.json({
      posts: getAllPostsSorted(custom).map(versionedPost),
      customIds: Array.from(customIds),
    });
  });

  function saveDispatch(req: Request, res: Response) {
    const existing = loadCustomPosts();
    const current = req.method === 'PUT' ? getAllPostsSorted(existing).find(p => p.id === req.params.id) : undefined;
    if (req.method === 'PUT' && !current) {
      res.status(404).json({ error: 'This dispatch no longer exists.' });
      return;
    }
    if (current && req.get('If-Match') !== '"' + postRevision(current) + '"') {
      res.status(412).json({ error: 'The published version changed. Your draft is still here. Reopen the article before saving again.' });
      return;
    }
    const body = req.body as {
      title?: unknown;
      category?: unknown;
      date?: unknown;
      summary?: unknown;
      body?: unknown;
      externalUrl?: unknown;
    };

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const markdownBody = typeof body.body === 'string' ? body.body.trim() : '';
    const categoryInput =
      typeof body.category === 'string' ? body.category.trim() : 'Distillation';
    const category: PostCategory = VALID_CATEGORIES.has(
      categoryInput as PostCategory
    )
      ? (categoryInput as PostCategory)
      : 'Distillation';

    const dateInput = typeof body.date === 'string' ? body.date.trim() : '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateInput)
      ? dateInput
      : new Date().toISOString().slice(0, 10);

    if (!title || title.length > 200) {
      res
        .status(400)
        .json({ error: 'Title is required and must be under 200 characters.' });
      return;
    }
    if (!markdownBody || markdownBody.length > 100000) {
      res
        .status(400)
        .json({ error: 'Markdown body is required and must be under 100k chars.' });
      return;
    }

    const summaryInput =
      typeof body.summary === 'string' ? body.summary.trim() : '';
    const summary =
      summaryInput ||
      markdownBody.replace(/[#>*`_\-]/g, '').slice(0, 160).trim();

    let externalRef: BlogPost['externalRef'];
    if (typeof body.externalUrl === 'string' && body.externalUrl.trim()) {
      let candidate = body.externalUrl.trim();
      if (!/^https?:\/\//i.test(candidate)) {
        candidate = `https://${candidate}`;
      }
      if (!isSafeHttpUrl(candidate)) {
        res.status(400).json({ error: 'External reference URL must be http(s).' });
        return;
      }
      externalRef = current?.externalRef?.url === candidate ? current.externalRef : { label: 'External Reference', url: candidate };
    }

    const taken = new Set([...publishedSeeds, ...existing].flatMap((post) => [post.slug, post.id]));
    const post: BlogPost = {
      ...current,
      id: current?.id ?? `custom-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      slug: current?.slug ?? reserveSlug(title, taken),
      title,
      date,
      category,
      summary: summary.slice(0, 320),
      body: markdownBody,
      externalRef,
    };

    if (current) changeExistingPost(existing, post.id, post);
    else saveCustomPosts([post, ...existing]);
    res.status(current ? 200 : 201).json({ post: versionedPost(post) });
  }
  app.post('/api/posts', requireAdmin, saveDispatch);
  app.put('/api/posts/:id', requireAdmin, saveDispatch);

  app.delete('/api/posts/:id', requireAdmin, (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) {
      res.status(400).json({ error: 'Post ID is required.' });
      return;
    }
    const existing = loadCustomPosts();
    const current = getAllPostsSorted(existing).find(p => p.id === id);
    if (!current) {
      res.status(404).json({ error: 'This dispatch no longer exists.' });
      return;
    }
    if (req.get('If-Match') && req.get('If-Match') !== '"' + postRevision(current) + '"') {
      res.status(412).json({ error: 'The dispatch changed. Reopen the article to review its current version before deleting.' });
      return;
    }
    changeExistingPost(existing, id, null);
    res.json({ ok: true, id });
  });

  // Native Bluesky AT Protocol Routes (Admin-only)
  app.get('/api/bluesky/status', requireAdmin, (_req, res) => {
    const envBsky = getEnvBlueskyCredentials();
    res.json({
      envConfigured: Boolean(envBsky),
      handle: envBsky?.identifier ?? null,
      service: envBsky?.service ?? 'https://bsky.social',
    });
  });

  app.post('/api/bluesky/publish', requireAdmin, async (req, res) => {
    const body = req.body as {
      title?: unknown;
      summary?: unknown;
      slug?: unknown;
      identifier?: unknown;
      appPassword?: unknown;
    };

    const envBsky = getEnvBlueskyCredentials();
    const identifier =
      envBsky?.identifier ||
      (typeof body.identifier === 'string' ? body.identifier.trim() : '');
    const appPassword =
      envBsky?.appPassword ||
      (typeof body.appPassword === 'string' ? body.appPassword.trim() : '');
    const service = envBsky?.service || 'https://bsky.social';

    if (!isAllowedBlueskyService(service)) {
      res.status(400).json({ error: 'Unsupported Bluesky service endpoint.' });
      return;
    }
    if (!identifier || !appPassword) {
      res.status(400).json({
        error:
          'Bluesky handle and App Password are required (set BSKY_IDENTIFIER and BSKY_APP_PASSWORD in .env or enter them for this session).',
      });
      return;
    }

    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const summary = typeof body.summary === 'string' ? body.summary.trim() : '';
    const slug = typeof body.slug === 'string' ? body.slug.trim() : '';
    if (!title) {
      res.status(400).json({ error: 'Post title is required for Bluesky publish.' });
      return;
    }

    const linkUrl = `${PUBLIC_ORIGIN}/#dispatch/${encodeURIComponent(slug || slugify(title))}`;
    const prefix = `${title}\n\n`;
    const suffix = `\n\n${linkUrl}`;
    const maxSummaryLen = Math.max(0, 290 - prefix.length - suffix.length);
    const trimmedSummary =
      summary.length > maxSummaryLen
        ? `${summary.slice(0, Math.max(0, maxSummaryLen - 1))}…`
        : summary;
    const postText = `${prefix}${trimmedSummary}${suffix}`;

    const encoder = new TextEncoder();
    const byteStart = encoder.encode(`${prefix}${trimmedSummary}\n\n`).length;
    const byteEnd = byteStart + encoder.encode(linkUrl).length;

    try {
      const session = await createBlueskySession(service, identifier, appPassword);
      const recordRes = await fetch(
        `${service}/xrpc/com.atproto.repo.createRecord`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.accessJwt}`,
          },
          body: JSON.stringify({
            repo: session.did,
            collection: 'app.bsky.feed.post',
            record: {
              $type: 'app.bsky.feed.post',
              text: postText,
              createdAt: new Date().toISOString(),
              facets: [
                {
                  index: { byteStart, byteEnd },
                  features: [{ $type: 'app.bsky.richtext.facet#link', uri: linkUrl }],
                },
              ],
            },
          }),
        }
      );
      if (!recordRes.ok) {
        const err = await recordRes.text();
        res.status(502).json({ error: `Bluesky publish error: ${err.slice(0, 140)}` });
        return;
      }
      const created = (await recordRes.json()) as { uri: string; cid: string };
      const rkey = created.uri.split('/').pop() || '';
      res.status(201).json({
        uri: created.uri,
        webUrl: `https://bsky.app/profile/${session.handle}/post/${rkey}`,
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Bluesky request failed.',
      });
    }
  });

  app.post('/api/bluesky/sync', requireAdmin, async (req, res) => {
    const body = req.body as { handle?: unknown };
    const envBsky = getEnvBlueskyCredentials();
    const actor =
      (typeof body.handle === 'string' ? body.handle.trim() : '') ||
      envBsky?.identifier ||
      '';

    if (!actor || !/^[a-zA-Z0-9._:-]{3,120}$/.test(actor)) {
      res.status(400).json({ error: 'Valid Bluesky handle (e.g. name.bsky.social) is required.' });
      return;
    }

    try {
      const feedUrl = `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(actor)}&limit=10`;
      const feedRes = await fetch(feedUrl);
      if (!feedRes.ok) {
        res.status(502).json({ error: `Unable to fetch Bluesky feed for ${actor}.` });
        return;
      }
      const data = (await feedRes.json()) as {
        feed?: Array<{
          post: {
            uri: string;
            record?: { text?: string; createdAt?: string };
          };
        }>;
      };

      const existing = loadCustomPosts();
      const existingRefs = new Set(
        existing.map((p) => p.externalRef?.url).filter(Boolean)
      );

      const imported: BlogPost[] = [];
      const taken = new Set([...publishedSeeds, ...existing].flatMap((post) => [post.slug, post.id]));
      for (const item of data.feed ?? []) {
        const text = item.post.record?.text?.trim();
        if (!text) continue;
        const rkey = item.post.uri.split('/').pop() || '';
        const webUrl = `https://bsky.app/profile/${actor}/post/${rkey}`;
        if (existingRefs.has(webUrl)) continue;

        const firstLine = text.split('\n')[0].trim();
        const title =
          firstLine.length > 72 ? `${firstLine.slice(0, 69)}…` : firstLine;
        const date = item.post.record?.createdAt
          ? item.post.record.createdAt.slice(0, 10)
          : new Date().toISOString().slice(0, 10);

        imported.push({
          id: `bsky-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
          slug: reserveSlug(title, taken),
          title,
          date,
          category: 'Distillation',
          summary: text.slice(0, 180),
          body: `${text}\n\n---\n\nImported from Bluesky handle **@${actor}**.`,
          externalRef: { label: `Bluesky (@${actor})`, url: webUrl },
        });
      }

      if (imported.length > 0) {
        saveCustomPosts([...imported, ...existing]);
      }

      res.json({ importedCount: imported.length, posts: imported.map(versionedPost) });
    } catch {
      res.status(502).json({ error: 'Bluesky feed sync failed.' });
    }
  });

  // =========================================================================
  // FRUM-CHAIN: Public Explorer, Wallet, Stripe Credits & Admin Governance
  // =========================================================================

  app.get('/api/chain/overview', async (_req, res) => {
    const overview = await getChainEngine().getOverview();
    const paymentMode = overview.stripeConfigured ? 'stripe' : allowSandbox ? 'preview-sandbox' : 'unavailable';
    res.json({ ...overview, paymentMode });
  });

  app.get('/api/chain/blocks', async (_req, res) => {
    res.json({ blocks: await getChainEngine().getAllBlocks() });
  });

  app.get('/api/chain/verify', async (_req, res) => {
    res.json(await getChainEngine().verifyIntegrity());
  });

  app.get('/api/chain/wallet', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!req.authUser || !req.authRole || !req.authWallet) {
      res.status(401).json({ error: 'Wallet session required.' });
      return;
    }
    await getChainEngine().ensureWallet(req.authUser, req.authRole);
    const summary = await getChainEngine().getWalletSummary(req.authWallet);
    res.json({
      ...summary,
      role: req.authRole,
      username: req.authUser,
    });
  });

  app.post('/api/chain/spend', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!req.authWallet) {
      res.status(401).json({ error: 'Wallet session required.' });
      return;
    }
    const body = req.body as { itemId?: unknown; note?: unknown; requestId?: unknown };
    const itemId = typeof body.itemId === 'string' ? body.itemId.trim() : '';
    const note = typeof body.note === 'string' ? body.note : undefined;
    try {
      const result = await getChainEngine().spendEcosystemCredits({
        walletAddress: req.authWallet,
        itemId,
        note,
        requestId: typeof body.requestId === 'string' ? body.requestId : undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Ecosystem spend failed.',
      });
    }
  });

  app.post('/api/chain/transfer', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!req.authWallet) {
      res.status(401).json({ error: 'Wallet session required.' });
      return;
    }
    const body = req.body as {
      toWallet?: unknown;
      amountFrum?: unknown;
      memo?: unknown;
    };
    const toWallet = typeof body.toWallet === 'string' ? body.toWallet.trim() : '';
    const amountFrum = Number(body.amountFrum);
    const memo = typeof body.memo === 'string' ? body.memo : undefined;
    try {
      const result = await getChainEngine().transferBetweenWallets({
        fromWallet: req.authWallet,
        toWallet,
        amountFrum,
        memo,
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Transfer failed.',
      });
    }
  });

  app.post(
    '/api/payments/stripe/checkout',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      if (!req.authUser || !req.authWallet) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const body = req.body as { packId?: unknown };
      const packId = typeof body.packId === 'string' ? body.packId.trim() : '';
      const pack = FRUM_CREDIT_PACKS.find((p) => p.id === packId);
      if (!pack) {
        res.status(400).json({ error: 'Unknown FRUM credit pack.' });
        return;
      }

      const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
      if (!stripeKey) {
        if (!allowSandbox) {
          res.status(503).json({
            error:
              'Stripe payments are not configured yet (set STRIPE_SECRET_KEY on server).',
          });
          return;
        }
        try {
          const sandbox = await getChainEngine().createSandboxCheckout({
            packId: pack.id,
            walletAddress: req.authWallet,
            username: req.authUser,
          });
          res.status(201).json({
            mode: 'preview-sandbox',
            sessionId: sandbox.sessionId,
            packId: pack.id,
            frumAmount: pack.frumAmount,
            usdCents: pack.usdCents,
          });
        } catch (err) {
          res.status(400).json({
            error:
              err instanceof Error ? err.message : 'Unable to start checkout.',
          });
        }
        return;
      }

      const configuredOrigin =
        process.env.APP_URL && isSafeHttpUrl(process.env.APP_URL)
          ? process.env.APP_URL.replace(/\/+$/, '')
          : `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

      const form = new URLSearchParams();
      form.set('mode', 'payment');
      form.set('line_items[0][price_data][currency]', 'usd');
      form.set(
        'line_items[0][price_data][product_data][name]',
        `Frumscupper ${pack.name} (${pack.frumAmount} FRUM Credits)`
      );
      form.set(
        'line_items[0][price_data][product_data][description]',
        'Closed-loop utility credits redeemable on www.frumscupper.com, frumscupper.io, and ecosystem apps.'
      );
      form.set('line_items[0][price_data][unit_amount]', String(pack.usdCents));
      form.set('line_items[0][quantity]', '1');
      form.set('metadata[packId]', pack.id);
      form.set('metadata[walletAddress]', req.authWallet);
      form.set('metadata[username]', req.authUser);
      form.set('metadata[frumAmount]', String(pack.frumAmount));
      form.set(
        'success_url',
        `${configuredOrigin}/?stripe_session_id={CHECKOUT_SESSION_ID}&pack_id=${encodeURIComponent(pack.id)}#chain`
      );
      form.set('cancel_url', `${configuredOrigin}/#chain`);

      try {
        const stripeRes = await fetch(
          'https://api.stripe.com/v1/checkout/sessions',
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${stripeKey}`,
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: form.toString(),
          }
        );
        const data = (await stripeRes.json()) as {
          id?: string;
          url?: string;
          error?: { message?: string };
        };
        if (!stripeRes.ok || !data.id || !data.url) {
          res.status(502).json({
            error: data.error?.message || 'Stripe Checkout session creation failed.',
          });
          return;
        }
        res.status(201).json({
          mode: 'stripe',
          sessionId: data.id,
          checkoutUrl: data.url,
          packId: pack.id,
        });
      } catch {
        res.status(502).json({ error: 'Unable to contact Stripe API.' });
      }
    }
  );

  app.post(
    '/api/payments/stripe/verify-session',
    requireAuth,
    async (req: AuthenticatedRequest, res) => {
      if (!req.authWallet) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const body = req.body as { sessionId?: unknown; packId?: unknown };
      const sessionId =
        typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
      const packId = typeof body.packId === 'string' ? body.packId.trim() : '';
      if (!sessionId) {
        res.status(400).json({ error: 'sessionId is required.' });
        return;
      }

      const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
      if (!stripeKey || sessionId.startsWith('preview_cs_')) {
        if (!allowSandbox && sessionId.startsWith('preview_cs_')) {
          res.status(403).json({
            error: 'Preview sandbox sessions are disabled in production.',
          });
          return;
        }
        try {
          const minted = await getChainEngine().mintFromVerifiedStripe({
            sessionId,
            walletAddress: req.authWallet,
            packId,
            source: 'preview-sandbox',
          });
          res.json(minted);
        } catch (err) {
          res.status(400).json({
            error:
              err instanceof Error
                ? err.message
                : 'Sandbox session verification failed.',
          });
        }
        return;
      }

      try {
        const stripeRes = await fetch(
          `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
          {
            headers: { Authorization: `Bearer ${stripeKey}` },
          }
        );
        const session = (await stripeRes.json()) as {
          id?: string;
          payment_status?: string;
          metadata?: { walletAddress?: string; packId?: string };
        };
        if (!stripeRes.ok || !session.id) {
          res.status(400).json({ error: 'Stripe session lookup failed.' });
          return;
        }
        if (session.payment_status !== 'paid') {
          res.status(402).json({ error: 'Stripe payment has not settled yet.' });
          return;
        }
        if (session.metadata?.walletAddress !== req.authWallet) {
          res.status(403).json({
            error: 'Stripe session belongs to a different wallet account.',
          });
          return;
        }
        const minted = await getChainEngine().mintFromVerifiedStripe({
          sessionId: session.id,
          walletAddress: req.authWallet,
          packId: session.metadata?.packId || packId,
          source: 'stripe-live',
        });
        res.json(minted);
      } catch (err) {
        res.status(502).json({
          error:
            err instanceof Error
              ? err.message
              : 'Unable to verify Stripe payment status.',
        });
      }
    }
  );

  // Admin-Only Chain Control Module Routes (Strict 403 for public role)
  app.get('/api/chain/admin/state', requireAdmin, async (_req, res) => {
    res.json(await getChainEngine().getAdminState());
  });

  app.post(
    '/api/chain/admin/governance/propose',
    requireAdmin,
    async (req: AuthenticatedRequest, res) => {
      const body = req.body as {
        actionType?: unknown;
        payload?: unknown;
      };
      const allowedTypes = new Set<GovernanceActionType>([
        'UPDATE_POLICY',
        'REGISTER_APP',
        'TOGGLE_APP',
        'TREASURY_GRANT',
        'SET_WALLET_FREEZE',
      ]);
      const actionType = body.actionType as GovernanceActionType;
      if (!allowedTypes.has(actionType)) {
        res.status(400).json({ error: 'Unsupported governance action type.' });
        return;
      }
      const payload =
        body.payload && typeof body.payload === 'object'
          ? (body.payload as Record<string, unknown>)
          : {};
      try {
        const proposal = await getChainEngine().createSignedGovernanceProposal({
          proposer: req.authUser || 'admin',
          actionType,
          payload,
        });
        res.status(201).json({ proposal });
      } catch (err) {
        res.status(400).json({
          error:
            err instanceof Error
              ? err.message
              : 'Unable to build governance proposal.',
        });
      }
    }
  );

  app.post(
    '/api/chain/admin/governance/commit',
    requireAdmin,
    async (req, res) => {
      const body = req.body as { proposal?: unknown };
      if (!body.proposal || typeof body.proposal !== 'object') {
        res.status(400).json({ error: 'Signed governance proposal object required.' });
        return;
      }
      try {
        const committed = await getChainEngine().commitGovernanceProposal(
          body.proposal as SignedGovernanceProposal
        );
        res.status(201).json(committed);
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Governance commit rejected.';
        const status = /stale/i.test(message) ? 409 : 400;
        res.status(status).json({ error: message });
      }
    }
  );

  app.post('/api/chain/admin/verify-tamper-probe', requireAdmin, async (_req, res) => {
    res.json(await getChainEngine().runTamperDetectionProbe());
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use('/assets', express.static(path.join(distDir, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(distDir, { maxAge: 0 }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const host = process.env.BIND_HOST || '0.0.0.0';
  app.listen(PORT, host, () => {
    console.log(`frumscupper.io listening on http://${host}:${PORT}`);
  });
}

void startServer();
