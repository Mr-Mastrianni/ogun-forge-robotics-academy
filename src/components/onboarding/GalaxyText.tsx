import type { ElementType } from 'react';

/**
 * Headline text that assembles letter by letter out of a blur of starlight,
 * then keeps a slow river of galactic color flowing through every letter.
 */
export function GalaxyText({ text, as: Tag = 'h1', className = '', delay = 0 }: { text: string; as?: ElementType; className?: string; delay?: number }) {
  let i = 0;
  return (
    <Tag className={`gx ${className}`} aria-label={text}>
      {text.split(' ').map((word, w) => (
        <span className="gx-word" aria-hidden="true" key={w}>
          {Array.from(word).map((ch) => {
            const n = i++;
            return (
              <span className="gx-l" key={n} style={{ ['--i' as string]: n, ['--d' as string]: `${delay}s` }}>
                {ch}
              </span>
            );
          })}
        </span>
      ))}
    </Tag>
  );
}
