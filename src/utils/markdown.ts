import type { BlogPost, InlineToken, MarkdownBlock, PostCategory } from '../types/blog';

const VALID_CATEGORIES: PostCategory[] = ['Distillation', 'Architecture', 'Release Notes'];

export function slugifyTitle(title: string): string {
  const normalized = title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return normalized || 'untitled-dispatch';
}

export function estimateReadingTime(markdown: string): number {
  const stripped = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*`_\-\[\]()]/g, ' ')
    .trim();
  if (!stripped) return 1;
  const words = stripped.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 220));
}

export function normalizeCategory(input?: string): PostCategory {
  if (!input) return 'Distillation';
  const found = VALID_CATEGORIES.find(
    (cat) => cat.toLowerCase() === input.trim().toLowerCase()
  );
  return found ?? 'Distillation';
}

export function parseFrontmatterMarkdown(
  raw: string,
  fallbackDate = new Date().toISOString().slice(0, 10)
): {
  title: string;
  date: string;
  category: PostCategory;
  summary: string;
  body: string;
} {
  const normalized = raw.replace(/\r\n/g, '\n');
  let title = '';
  let date = fallbackDate;
  let category: PostCategory = 'Distillation';
  let summary = '';
  let body = normalized;

  if (normalized.startsWith('---\n')) {
    const endIdx = normalized.indexOf('\n---\n', 4);
    if (endIdx !== -1) {
      const fmBlock = normalized.slice(4, endIdx);
      body = normalized.slice(endIdx + 5).trim();
      for (const line of fmBlock.split('\n')) {
        const colonIdx = line.indexOf(':');
        if (colonIdx === -1) continue;
        const key = line.slice(0, colonIdx).trim().toLowerCase();
        const val = line
          .slice(colonIdx + 1)
          .trim()
          .replace(/^["']|["']$/g, '');
        if (key === 'title' && val) title = val;
        if (key === 'date' && val) date = val;
        if (key === 'category' && val) category = normalizeCategory(val);
        if (key === 'summary' && val) summary = val;
      }
    }
  }

  if (!title) {
    const h1Match = body.match(/^#\s+(.+)$/m);
    if (h1Match) {
      title = h1Match[1].trim();
      body = body.replace(/^#\s+.+\n?/, '').trim();
    } else {
      title = 'Untitled Dispatch';
    }
  }

  if (!summary) {
    const firstPara = body
      .split(/\n\s*\n/)
      .map((chunk) => chunk.trim())
      .find((chunk) => chunk && !chunk.startsWith('#') && !chunk.startsWith('```'));
    summary = firstPara
      ? firstPara.replace(/[*_`>#]/g, '').slice(0, 180).trim()
      : 'Technical distillation note from frumscupper.io.';
  }

  return { title, date, category, summary, body: body.trim() };
}

export function serializePostToMarkdown(post: BlogPost): string {
  const safeTitle = post.title.replace(/"/g, '\\"');
  const safeSummary = post.summary.replace(/"/g, '\\"');
  return [
    '---',
    `title: "${safeTitle}"`,
    `date: "${post.date}"`,
    `category: "${post.category}"`,
    `summary: "${safeSummary}"`,
    '---',
    '',
    post.body.trim(),
    '',
  ].join('\n');
}

export function filterPosts(
  posts: BlogPost[],
  category: string,
  query: string
): BlogPost[] {
  const q = query.trim().toLowerCase();
  return posts.filter((post) => {
    const matchesCategory = category === 'All' || post.category === category;
    if (!matchesCategory) return false;
    if (!q) return true;
    return (
      post.title.toLowerCase().includes(q) ||
      post.summary.toLowerCase().includes(q) ||
      post.body.toLowerCase().includes(q) ||
      post.category.toLowerCase().includes(q)
    );
  });
}

export function renderMarkdownToBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim() || 'text';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push({ type: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    if (trimmed === '---' || trimmed === '***') {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    if (/^#{3,6} /.test(trimmed)) {
      blocks.push({ type: 'h3', text: trimmed.replace(/^#{3,6} /, '').trim() });
      i++;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      blocks.push({ type: 'h2', text: trimmed.slice(3).trim() });
      i++;
      continue;
    }

    if (trimmed.startsWith('# ')) {
      blocks.push({ type: 'h1', text: trimmed.slice(2).trim() });
      i++;
      continue;
    }

    if (trimmed.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join(' ') });
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^#{1,6} /.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('> ') &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      lines[i].trim() !== '---'
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'p', text: paraLines.join(' ') });
  }

  return blocks;
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return url.startsWith('/');
  }
}

export function parseInlineFormatting(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  const pattern = /(\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: text.slice(lastIndex, match.index) });
    }
    if (match[2] && match[3]) {
      if (isSafeHttpUrl(match[3].trim())) {
        tokens.push({ type: 'link', label: match[2], href: match[3].trim() });
      } else {
        tokens.push({ type: 'text', value: match[2] });
      }
    } else if (match[4]) {
      tokens.push({ type: 'code', value: match[4] });
    } else if (match[5]) {
      tokens.push({ type: 'strong', value: match[5] });
    } else if (match[6]) {
      tokens.push({ type: 'em', value: match[6] });
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push({ type: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}
