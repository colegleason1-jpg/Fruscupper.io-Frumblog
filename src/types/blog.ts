export type PostCategory = 'Distillation' | 'Architecture' | 'Release Notes';

export interface BlogPost {
  revision?: string;
  id: string;
  slug: string;
  title: string;
  date: string;
  category: PostCategory;
  summary: string;
  body: string;
  featured?: boolean;
  externalRef?: {
    label: string;
    url: string;
  };
}

export type MarkdownBlock =
  | { type: 'h1'; text: string }
  | { type: 'h2'; text: string }
  | { type: 'h3'; text: string }
  | { type: 'blockquote'; text: string }
  | { type: 'code'; language: string; code: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'hr' }
  | { type: 'p'; text: string };

export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'strong'; value: string }
  | { type: 'em'; value: string }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; href: string };
