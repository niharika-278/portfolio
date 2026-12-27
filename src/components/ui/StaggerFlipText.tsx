import type { CSSProperties } from 'react'

type StaggerFlipTextProps = {
  /** Text to split into per-letter rollers. Rendered as-is (no casing change). */
  text: string
  className?: string
}

// Presentational split text: each character gets a clipped slot holding two
// identical glyphs — the resting one and a clone parked just below it. A parent
// that reacts to :hover / :focus-visible (see .site-nav-link in styles.css)
// rolls the resting glyph up and out while the clone rises in behind it, each
// letter delayed by its index (--i) so the word flips as a staggered wave.
//
// CSS transitions drive everything: an interrupted flip reverses smoothly,
// repeated hovers restart cleanly, and because the clone is absolutely
// positioned inside the fixed-height slot the word's width never changes.
//
// Decorative: the consumer supplies the accessible name (e.g. aria-label).
export default function StaggerFlipText({ text, className }: StaggerFlipTextProps) {
  const chars = Array.from(text)

  return (
    <span className={className ? `flip-text ${className}` : 'flip-text'} aria-hidden="true">
      {chars.map((char, i) =>
        char === ' ' ? (
          <span key={i} className="flip-text-space" />
        ) : (
          <span key={i} className="flip-text-letter" style={{ '--i': i } as CSSProperties}>
            <span className="flip-text-glyph">{char}</span>
            <span className="flip-text-glyph flip-text-glyph-next">{char}</span>
          </span>
        ),
      )}
    </span>
  )
}
