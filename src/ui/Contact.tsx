import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { siGithub, siGmail } from 'simple-icons'
import { SITE_NAV_SCROLL_EVENT } from '../components/ui/SiteNav'
import StaggerFlipText from '../components/ui/StaggerFlipText'

// Contact links and artwork.
const CONTACT_EMAIL = 'niharika.aaswani01@gmail.com'
const LINKEDIN_URL = 'https://www.linkedin.com/in/niharika-aaswani/'
const GITHUB_URL = 'https://github.com/niharika-278'
const RESUME_URL = `${import.meta.env.BASE_URL}resume.pdf`

// Simple Icons paths. LinkedIn is no longer in the simple-icons package, so
// its Simple Icons path is kept here; the other icons come from the package.
const SOCIAL_LINKS = [
  { key: 'email', label: 'Email me', href: `mailto:${CONTACT_EMAIL}`, path: siGmail.path, external: false },
  { key: 'linkedin', label: 'LinkedIn', href: LINKEDIN_URL, path: '', external: true },
  { key: 'github', label: 'GitHub', href: GITHUB_URL, path: siGithub.path, external: true },
] as const

const DESK_IMAGE = `${import.meta.env.BASE_URL}contact-desk.jpg`

// Lowercase pixel words, as in the reference. The editor box resizes to fit
// the current word.
const WORDS = ['cool', 'useful', 'creative',  'original', 'unexpected', 'weird'] as const
const ROLL_LOCK_MS = 420

const LINKEDIN_PATH =
  'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zM7.119 20.452H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z'

export default function Contact() {
  const sectionRef = useRef<HTMLElement>(null)
  const sizerRef = useRef<HTMLSpanElement>(null)
  const lastRollRef = useRef(0)
  const [wordIndex, setWordIndex] = useState(0)
  const [wordWidth, setWordWidth] = useState<number | null>(null)
  const [topHidden, setTopHidden] = useState(true)

  // Measure the current word so the editor box can resize to fit it (and
  // re-measure when the font loads or the heading size changes).
  useLayoutEffect(() => {
    const sizer = sizerRef.current
    if (!sizer) return
    // Use the layout width (not the box rect), because the heading is scaled
    // on the X axis with a CSS transform.
    const measure = (width?: number) =>
      setWordWidth(
        width ?? (parseFloat(getComputedStyle(sizer).width) || null),
      )
    measure()
    const observer = new ResizeObserver((entries) => {
      measure(entries[0]?.contentRect.width)
    })
    observer.observe(sizer)
    return () => observer.disconnect()
  }, [])

  // The fixed navbar hides while the Contact section is on screen (CSS uses
  // .is-contact). That is when the section reaches the top of the viewport,
  // or when the page is scrolled to the bottom and the section is shorter
  // than the viewport (mobile), so it can never reach the top.
  useEffect(() => {
    const root = document.documentElement
    let raf = 0
    const apply = () => {
      raf = 0
      const section = sectionRef.current
      if (!section) return
      const top = section.getBoundingClientRect().top
      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 2
      const active = top <= 72 || (atBottom && top < window.innerHeight)
      root.classList.toggle('is-contact', active)
      // The back-to-top button shows only while Contact is the active page.
      setTopHidden(!active)
    }
    const schedule = () => {
      if (raf === 0) raf = requestAnimationFrame(apply)
    }
    apply()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      root.classList.remove('is-contact')
    }
  }, [])

  const rollWord = () => {
    const now = Date.now()
    if (now - lastRollRef.current < ROLL_LOCK_MS) return
    lastRollRef.current = now
    setWordIndex((current) => (current + 1) % WORDS.length)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      rollWord()
    }
  }

  // Jump straight to the hero, like the navbar links do: the nav event lets
  // the scene cut to the hero shot and keeps the idle stop-snap out of the way.
  const handleBackToTop = () => {
    window.dispatchEvent(new Event(SITE_NAV_SCROLL_EVENT))
    window.scrollTo({ top: 0, behavior: 'instant' })
    window.history.replaceState(null, '', '#home')
  }

  return (
    <section
      ref={sectionRef}
      id="contact"
      className="contact"
      aria-labelledby="contact-heading"
    >
      <div className="contact-panel">
        <div className="contact-copy">
          <p className="contact-eyebrow">say hello.</p>
          <h2 id="contact-heading" className="contact-heading">
            <span className="contact-heading-line">let's build</span>
            <span className="contact-heading-line contact-heading-line-word">
              <span className="contact-something">something</span>
              <button
                type="button"
                className="contact-word"
                aria-label={`Change the word. Current word: ${WORDS[wordIndex]}`}
                onPointerEnter={rollWord}
                onClick={rollWord}
                onKeyDown={handleKeyDown}
              >
                <span
                  className="contact-word-slot"
                  aria-hidden="true"
                  style={wordWidth === null ? undefined : { width: wordWidth }}
                >
                  <span ref={sizerRef} className="contact-word-sizer">
                    {WORDS[wordIndex]}.
                  </span>
                  <span
                    className="contact-word-track"
                    style={{ '--word-index': wordIndex } as CSSProperties}
                  >
                    {WORDS.map((word) => (
                      <span className="contact-word-item" key={word}>
                        {word}.
                      </span>
                    ))}
                  </span>
                </span>
              </button>
              <span className="sr-only" aria-live="polite">
                {WORDS[wordIndex]}
              </span>
            </span>
          </h2>

          <ul className="contact-socials" aria-label="Social links">
            {SOCIAL_LINKS.map((link, i) => {
              const path = link.key === 'linkedin' ? LINKEDIN_PATH : link.path
              return (
                <li key={link.key}>
                  <a
                    className="contact-social"
                    href={link.href}
                    aria-label={link.label}
                    style={{ '--i': i } as CSSProperties}
                    {...(link.external
                      ? { target: '_blank', rel: 'noopener noreferrer' }
                      : {})}
                  >
                    <span className="contact-social-roll" aria-hidden="true">
                      <span className="contact-social-glyph">
                        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                          <path d={path} fill="currentColor" />
                        </svg>
                      </span>
                      <span className="contact-social-glyph contact-social-glyph-next">
                        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                          <path d={path} fill="currentColor" />
                        </svg>
                      </span>
                    </span>
                  </a>
                </li>
              )
            })}
            <li className="contact-socials-divider" aria-hidden="true" />
            <li>
              <a
                className="contact-resume"
                href={RESUME_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Resume (PDF)"
                style={{ '--i': SOCIAL_LINKS.length } as CSSProperties}
              >
                <span className="contact-resume-text">
                  <StaggerFlipText text="resume" />
                </span>
                <svg
                  className="contact-resume-arrow"
                  viewBox="0 0 12 12"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path
                    d="M2.5 9.5 9.5 2.5M4.4 2.5h5.1v5.1"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </a>
            </li>
          </ul>
        </div>

        <figure className="contact-art">
          <img
            src={DESK_IMAGE}
            width={540}
            height={523}
            alt="A Renaissance woman in a blue dress sits at a modern desk with several computer monitors."
            loading="lazy"
            decoding="async"
          />
        </figure>
      </div>

      <button
        type="button"
        className={`contact-top${topHidden ? ' is-hidden' : ''}`}
        aria-label="Back to top"
        onClick={handleBackToTop}
      >
        <svg
          className="contact-top-arrow"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M12 4l-8 8h5v8h6v-8h5z" fill="currentColor" />
        </svg>
        <span className="contact-top-text">
          <StaggerFlipText text="Back to top" />
        </span>
      </button>
    </section>
  )
}
