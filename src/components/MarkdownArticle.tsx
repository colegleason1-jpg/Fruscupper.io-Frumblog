import React from 'react';
import { parseInlineFormatting, renderMarkdownToBlocks } from '../utils/markdown';
import type { InlineToken } from '../types/blog';

interface MarkdownArticleProps {
  markdown: string;
}

function renderInlineTokens(tokens: InlineToken[]): React.ReactNode[] {
  return tokens.map((token, idx) => {
    switch (token.type) {
      case 'strong':
        return (
          <strong key={idx} className="font-semibold text-zinc-950">
            {token.value}
          </strong>
        );
      case 'em':
        return (
          <em key={idx} className="italic">
            {token.value}
          </em>
        );
      case 'code':
        return (
          <code
            key={idx}
            className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[0.875em] text-zinc-900"
          >
            {token.value}
          </code>
        );
      case 'link':
        return (
          <a
            key={idx}
            href={token.href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#1E3A8A] underline decoration-[#1E3A8A]/40 underline-offset-4 transition-colors hover:decoration-[#1E3A8A]"
          >
            {token.label}
          </a>
        );
      default:
        return <React.Fragment key={idx}>{token.value}</React.Fragment>;
    }
  });
}

export const MarkdownArticle: React.FC<MarkdownArticleProps> = ({ markdown }) => {
  const blocks = renderMarkdownToBlocks(markdown);

  return (
    <div className="space-y-6 text-[17px] leading-[1.75] text-zinc-800">
      {blocks.map((block, index) => {
        switch (block.type) {
          case 'h1':
            return (
              <h2
                key={index}
                className="pt-4 font-serif text-3xl font-semibold tracking-tight text-zinc-950"
              >
                {renderInlineTokens(parseInlineFormatting(block.text))}
              </h2>
            );
          case 'h2':
            return (
              <h2
                key={index}
                className="pt-4 font-serif text-2xl font-semibold tracking-tight text-zinc-950"
              >
                {renderInlineTokens(parseInlineFormatting(block.text))}
              </h2>
            );
          case 'h3':
            return (
              <h3
                key={index}
                className="pt-2 font-serif text-xl font-semibold text-zinc-950"
              >
                {renderInlineTokens(parseInlineFormatting(block.text))}
              </h3>
            );
          case 'blockquote':
            return (
              <blockquote
                key={index}
                className="my-8 border-y border-zinc-200 py-6 text-center font-serif text-xl italic leading-relaxed text-zinc-800"
              >
                {renderInlineTokens(parseInlineFormatting(block.text))}
              </blockquote>
            );
          case 'code':
            return (
              <div
                key={index}
                className="overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-950 px-5 py-4 text-sm leading-relaxed text-zinc-100"
              >
                <div className="mb-2 font-mono text-xs text-zinc-400">
                  {block.language}
                </div>
                <pre className="font-mono text-[13px]">
                  <code>{block.code}</code>
                </pre>
              </div>
            );
          case 'ul':
            return (
              <ul key={index} className="list-disc space-y-2.5 pl-6 text-zinc-800">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx}>{renderInlineTokens(parseInlineFormatting(item))}</li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={index} className="list-decimal space-y-2.5 pl-6 text-zinc-800">
                {block.items.map((item, itemIdx) => (
                  <li key={itemIdx}>{renderInlineTokens(parseInlineFormatting(item))}</li>
                ))}
              </ol>
            );
          case 'hr':
            return <hr key={index} className="my-8 border-zinc-200" />;
          default:
            return (
              <p key={index}>
                {renderInlineTokens(parseInlineFormatting(block.text))}
              </p>
            );
        }
      })}
    </div>
  );
};
