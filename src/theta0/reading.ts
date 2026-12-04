import type { BlogPost } from '../types/blog';
import { parseInlineFormatting, renderMarkdownToBlocks } from '../utils/markdown';

type ReadingSource = { post: BlogPost; passages: string[]; next: number };
export type Reading = { kind: 'reading'; sources: ReadingSource[] };

function plainText(text: string): string {
  return parseInlineFormatting(text).map(token => token.type === 'link' ? token.label : token.value)
    .join('').replace(/\s+/g, ' ').trim();
}

export function startReading(matches: { post: BlogPost; snippet: string }[]): Reading {
  const sources = matches.map(({ post, snippet }) => {
    const text = renderMarkdownToBlocks(post.body).flatMap(block => {
      if (block.type === 'p' || block.type === 'blockquote') return [block.text];
      return block.type === 'ol' || block.type === 'ul' ? block.items : [];
    });
    const passages = [...new Set(text.flatMap(paragraph => plainText(paragraph).split(/(?<=[.!?])\s+/u)).filter(Boolean))];
    const excerpt = plainText(snippet.split(/\n\s*\n/).at(-1) ?? snippet);
    const anchor = excerpt ? passages.findIndex(p => p.includes(excerpt) || excerpt.includes(p)) : -1;
    const unread = anchor < 0 ? passages : [...passages.slice(anchor + 1), ...passages.slice(0, anchor)];
    return { post, passages: unread, next: 0 };
  });
  return { kind: 'reading', sources };
}

export function nextPassage(reading: Reading, posts: BlogPost[]): { text: string; post?: BlogPost; focus: Reading } {
  let changed = false;
  for (const [index, source] of reading.sources.entries()) {
    const current = posts.find(p => p.id === source.post.id);
    if (!current || current.body !== source.post.body || current.revision !== source.post.revision) {
      changed = true;
      continue;
    }
    if (source.next >= source.passages.length) continue;
    const sources = [{ ...source, next: source.next + 1 }, ...reading.sources.slice(index + 1)];
    return { text: source.passages[source.next], post: current, focus: { kind: 'reading', sources } };
  }
  const text = changed
    ? 'The cited dispatches changed or were removed. Ask for a fresh summary to use the current edition.'
    : 'You’ve reached the end of the cited passages. Which point would you like to explore?';
  return { text, focus: { kind: 'reading', sources: [] } };
}
