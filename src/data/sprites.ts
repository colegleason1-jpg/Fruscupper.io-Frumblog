export type SpriteKind =
  | 'core-octahedron' | 'edge-prism' | 'theta0-gyro' | 'atproto-beacon' | 'telegram-vault'
  | 'markdown-scroll' | 'drive-folder' | 'simhash-glyph' | 'bm25-crystal' | 'hf-cube'
  | 'rss-antenna' | 'haptic-coil' | 'proposal-stamp' | 'edge-node' | 'field-notebook';

export type SpriteMotion = 'hover' | 'press' | 'relay' | 'pulse' | 'sweep' | 'unfold' | 'snap' | 'orbit';

export interface SpriteAnimation {
  id: string;
  label: string;
  tags: string[];
  motion: SpriteMotion;
  durationMs: number;
}

export interface SpriteDefinition {
  id: SpriteKind;
  kind: SpriteKind;
  name: string;
  siteElement: string;
  tags: string[];
  has360StillShots: boolean;
  stillAngles: number[];
  animations: SpriteAnimation[];
}

const angles = Array.from({ length: 12 }, (_, index) => index * 30);
const orbit: SpriteAnimation = {
  id: 'turntable-orbit', label: '360° Orbit', tags: ['360', 'inspect'], motion: 'orbit', durationMs: 3840,
};

function action(label: string, motion: SpriteMotion, durationMs: number, ...tags: string[]): SpriteAnimation {
  return { id: label.toLowerCase().replaceAll(' ', '-'), label, motion, durationMs, tags };
}

function sprite(kind: SpriteKind, name: string, siteElement: string, tags: string[], actions: SpriteAnimation[]): SpriteDefinition {
  const has360StillShots = tags.includes('360-turntable');
  return {
    id: kind, kind, name, siteElement, tags, has360StillShots,
    stillAngles: has360StillShots ? angles : [0],
    animations: has360StillShots ? [...actions, orbit] : actions,
  };
}

export const SITE_SPRITES: SpriteDefinition[] = [
  sprite('core-octahedron', 'Distillation Core', 'Hero Masthead & Distillation Index',
    ['360-turntable', 'hero', 'distillation', 'core'], [
      action('Idle Hover', 'hover', 1200, 'idle', 'ambient'),
      action('Distill Compress', 'press', 560, 'distill', 'cpu'),
    ]),
  sprite('edge-prism', 'Edge Router Prism', 'Cloudflare Proxy & Deploy Guide',
    ['360-turntable', 'cloudflare', 'routing', 'edge'], [
      action('Packet Relay', 'relay', 620, 'packet', 'routing'),
      action('SSL Lock', 'snap', 480, 'tls', 'lock'),
    ]),
  sprite('theta0-gyro', 'Theta-0 Gyro Ring', 'Theta-0 PINN Engine & Fuzzy Header',
    ['360-turntable', 'theta-0', 'pinn', 'search'], [
      action('Listen Ring', 'pulse', 900, 'listen', 'signal'),
      action('PINN Sweep', 'sweep', 800, 'pinn', 'scan'),
    ]),
  sprite('atproto-beacon', 'ATProto Beacon', 'Bluesky Federation & Cross-Post',
    ['360-turntable', 'bluesky', 'atproto', 'sync'], [
      action('Broadcast Ping', 'pulse', 780, 'broadcast', 'signal'),
      action('Feed Ingest', 'press', 600, 'feed', 'receive'),
    ]),
  sprite('telegram-vault', 'Telegram Gate Prism', 'frumscupper.com OAuth Handoff',
    ['360-turntable', 'frumscupper-com', 'telegram', 'oauth'], [
      action('Gate Verify', 'snap', 500, 'gate', 'verify'),
      action('Vault Idle', 'hover', 1250, 'idle', 'vault'),
    ]),
  sprite('markdown-scroll', 'Markdown Scroll', 'Post Composer & Frontmatter Parser',
    ['composer', 'markdown', 'export'], [
      action('Unroll Draft', 'unfold', 680, 'draft', 'open'),
      action('Export Tick', 'snap', 460, 'export', 'confirm'),
    ]),
  sprite('drive-folder', 'Drive Connector Vault', 'Admin Google Drive Loader',
    ['google-drive', 'admin', 'import'], [
      action('Fetch Doc', 'relay', 660, 'fetch', 'document'),
      action('Idle Rest', 'hover', 1100, 'idle', 'rest'),
    ]),
  sprite('simhash-glyph', 'SimHash 64-Bit Glyph', 'Related Dispatches & Dedup Bar',
    ['simhash', 'fingerprint', 'low-compute'], [
      action('XOR Compare', 'sweep', 580, 'compare', 'bits'),
      action('Bit Settle', 'snap', 500, 'settle', 'bits'),
    ]),
  sprite('bm25-crystal', 'BM25 Typo Crystal', 'Fuzzy Search Input',
    ['fuzzy-search', 'levenshtein', 'trigram'], [
      action('Typo Snap', 'snap', 450, 'correct', 'query'),
      action('Rank Pulse', 'pulse', 750, 'rank', 'score'),
    ]),
  sprite('hf-cube', 'HF Private Weight Cube', 'Platform Hugging Face Card',
    ['huggingface', 'weights', 'private-org'], [
      action('Seal Checkpoint', 'press', 570, 'seal', 'checkpoint'),
      action('Emit Delta', 'pulse', 760, 'update', 'weights'),
    ]),
  sprite('rss-antenna', 'Syndication Antenna', 'RSS & JSON Feeds',
    ['rss', 'feed', 'syndication'], [
      action('Publish Wave', 'pulse', 780, 'publish', 'feed'),
      action('Relay Item', 'relay', 550, 'relay', 'item'),
    ]),
  sprite('haptic-coil', 'Haptic Coil', 'Turntable Detent Feedback',
    ['haptics', 'orientation', 'feedback'], [
      action('Detent Tick', 'snap', 450, 'detent', 'angle'),
      action('Confirm Pulse', 'pulse', 660, 'confirm', 'touch'),
    ]),
  sprite('proposal-stamp', 'Proposal Stamp', 'Theta-0 Review & Apply',
    ['theta-0', 'review', 'state'], [
      action('Review Lift', 'hover', 800, 'review', 'proposal'),
      action('Apply Stamp', 'press', 520, 'apply', 'state'),
    ]),
  sprite('edge-node', 'Edge Node Map', 'Platform Topology',
    ['edge', 'routing', 'topology'], [
      action('Trace Route', 'sweep', 780, 'trace', 'route'),
      action('Relay Signal', 'relay', 680, 'relay', 'signal'),
    ]),
  sprite('field-notebook', 'Dispatch Fieldbook', 'Field Notes & Article Index',
    ['dispatches', 'index', 'reading'], [
      action('Open Spread', 'unfold', 680, 'open', 'read'),
      action('Mark Page', 'press', 500, 'mark', 'page'),
    ]),
];
