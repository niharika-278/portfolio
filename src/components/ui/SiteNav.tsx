import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react'
import StaggerFlipText from './StaggerFlipText'
import { HERO_VH, LAST_SECTION_BOTTOM_VH, SECTION_VH } from '@/data/scrollTimeline'

export type SiteNavItem = {
  /** Accessible name, also shown uppercase through the per-letter flip. */
  label: string
  /** Link target: an in-page anchor like "#home", or a file URL. */
  href: string
  /** True for links that leave the page (opens in a new tab). */
  external?: boolean
}

// The five homepage destinations. RESUME opens the PDF file in public/.
// PROJECTS targets the #selected-work anchor on the Projects heading.
// CONTACT lands on the closing area at the end of the page (#contact).
// Window event fired right before a nav-initiated smooth scroll starts. The
// idle stop-snap in App.tsx listens for it so it cannot mistake a paused
// smooth jump for idle scrolling and pull the page onto a camera rest.
export const SITE_NAV_SCROLL_EVENT = 'site-nav:scroll'

export const SITE_NAV_ITEMS: readonly SiteNavItem[] = [
  { label: 'Home', href: '#home' },
  { label: 'Tech Stack', href: '#tech-stack' },
  { label: 'Projects', href: '#selected-work' },
  { label: 'Resume', href: `${import.meta.env.BASE_URL}resume.pdf`, external: true },
  { label: 'Contact', href: '#contact' },
]

// Scroll thresholds (in viewport heights). Two values give hysteresis so the
// navbar cannot flicker at the boundary: collapse past the hero typography
// fade, restore only once the top of the hero is clearly back.
const COLLAPSE_AT_VH = 0.55
const EXPAND_AT_VH = 0.45
// Must match --nav-morph in styles.css plus the longest word delay (4 x 45ms).
const MORPH_MS = 860
// Toggle (hamburger) box geometry, matching the CSS variables.
const TOGGLE_W = 28
const LINE_H = 1.6
// Vertical centres of the three toggle lines inside the 18px toggle box.
const SLOT_Y = [1.2, 9, 16.8] as const
// Which of the five words lands on which of the three lines.
const ITEM_SLOT = [0, 0, 1, 2, 2] as const

// A section counts as active once its top passes this line (% of viewport
// height from the top), the same rule the camera rests are built around.
const ACTIVE_LINE_VH = 45
// Page top (in vh) of the Tech Stack section, from the scroll timeline: the
// 4th section (hero, stop 1, stop 2, stop 3, then Tech Stack).
const TECH_STACK_TOP_VH = HERO_VH + 3 * SECTION_VH

type Phase = 'expanded' | 'collapsing' | 'collapsed' | 'expanding'

type SiteNavProps = {
  items?: readonly SiteNavItem[]
}

function useReducedMotion() {
  const [reduce, setReduce] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduce(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return reduce
}

// Editorial navigation. Over the hero it is the five quiet words fixed to the
// top-right (black at rest, burgundy on hover/focus, per-letter rollers). Once
// the hero is left behind the same five words travel to the top-right corner
// and dissolve into burgundy ink strokes: styles.css clips each word with an
// organic ribbon polygon that tightens from a full box to a tapered wavy
// stroke while the word turns burgundy and compresses onto one toggle line.
// SiteNav.tsx writes the per-word travel/scale from the measured layout; the
// three-line toggle takes over in the same spot. The toggle turns into an X
// and opens a burgundy side panel with the five links in cream. Scrolling back
// to the top reverses the ink transformation.
export default function SiteNav({ items = SITE_NAV_ITEMS }: SiteNavProps) {
  const listRef = useRef<HTMLUListElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const reduceMotion = useReducedMotion()
  const reduceRef = useRef(reduceMotion)
  reduceRef.current = reduceMotion

  const [phase, setPhase] = useState<Phase>(() => {
    if (typeof window === 'undefined') return 'expanded'
    return window.scrollY > (window.innerHeight || 1) * COLLAPSE_AT_VH
      ? 'collapsed'
      : 'expanded'
  })
  const [menuOpen, setMenuOpen] = useState(false)
  const [active, setActive] = useState('#home')

  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const menuOpenRef = useRef(menuOpen)
  menuOpenRef.current = menuOpen

  const timerRef = useRef<number | null>(null)
  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const collapse = useCallback(() => {
    clearTimer()
    if (reduceRef.current) {
      setPhase('collapsed')
      return
    }
    setPhase('collapsing')
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      setPhase('collapsed')
    }, MORPH_MS)
  }, [clearTimer])

  const expand = useCallback(() => {
    clearTimer()
    if (reduceRef.current) {
      setPhase('expanded')
      return
    }
    setPhase('expanding')
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      setPhase('expanded')
    }, MORPH_MS)
  }, [clearTimer])

  useEffect(() => clearTimer, [clearTimer])

  const handleClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>, href: string) => {
      // Leave modified / non-primary clicks (new tab, copy link, etc.) native.
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return
      }
      if (!href.startsWith('#')) return
      const id = decodeURIComponent(href.slice(1))
      const target = document.getElementById(id)
      if (!target) return

      event.preventDefault()
      window.dispatchEvent(new Event(SITE_NAV_SCROLL_EVENT))

      // Per-destination offsets (in px) that the design calls for. Using an
      // explicit layout position avoids scrollIntoView's "minimum scroll"
      // behaviour, which lands inconsistently when the target is already
      // partially in view.
      const offsets: Record<string, number> = {
        'tech-stack': 125,
        'selected-work': 30,
      }
      const offset = offsets[id]
      if (offset !== undefined) {
        let top = 0
        let node: HTMLElement | null = target
        while (node) {
          top += node.offsetTop
          node = node.offsetParent as HTMLElement | null
        }
        window.scrollTo({ top: Math.max(0, top - offset), behavior: 'instant' })
      } else {
        target.scrollIntoView({
          behavior: 'instant',
          block: 'start',
        })
      }
      // Keep the URL shareable without stacking a history entry per click.
      window.history.replaceState(null, '', href)
    },
    [],
  )

  // Morph layout: place each word's box onto its toggle-line slot. Runs only
  // on state changes and resize (no per-frame work). All values are derived
  // from layout offsets and the list's own rect, so they stay valid while the
  // words are transformed.
  const compact = phase === 'collapsing' || phase === 'collapsed'

  const measureMorph = useCallback(() => {
    const list = listRef.current
    const toggle = toggleRef.current
    if (!list || !toggle) return
    const lr = list.getBoundingClientRect()
    const tr = toggle.getBoundingClientRect()
    if (!lr.width || !tr.width) return
    const items = list.children
    for (let i = 0; i < items.length; i++) {
      const el = items[i] as HTMLElement
      const w = el.offsetWidth
      const h = el.offsetHeight
      if (!w || !h) continue
      const slot = SLOT_Y[ITEM_SLOT[i] ?? 1]
      const targetCx = tr.left + tr.width / 2 - lr.left
      const targetCy = tr.top + slot - lr.top
      const cx = el.offsetLeft + w / 2
      const cy = el.offsetTop + h / 2
      el.style.setProperty('--ntx', `${targetCx - cx}px`)
      el.style.setProperty('--nty', `${targetCy - cy}px`)
      el.style.setProperty('--nsx', `${TOGGLE_W / w}`)
      el.style.setProperty('--nsy', `${LINE_H / h}`)
    }
  }, [])

  useLayoutEffect(() => {
    if (!compact) return
    measureMorph()
  }, [compact, measureMorph])

  useEffect(() => {
    if (!compact) return
    const onResize = () => measureMorph()
    let cancelled = false
    window.addEventListener('resize', onResize)
    document.fonts?.ready.then(() => {
      if (!cancelled) measureMorph()
    })
    return () => {
      cancelled = true
      window.removeEventListener('resize', onResize)
    }
  }, [compact, measureMorph])

  // The panel links are unreachable while the panel is closed.
  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return
    if (menuOpen) panel.removeAttribute('inert')
    else panel.setAttribute('inert', '')
  }, [menuOpen])

  // Escape closes the panel and returns focus to the toggle.
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        toggleRef.current?.focus({ preventScroll: true })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  // One rAF-throttled scroll/resize pass drives the collapse state and the
  // active section.
  useEffect(() => {
    let frame = 0
    let activeNow = '#home'

    const update = () => {
      frame = 0
      const vh = window.innerHeight || 1
      const y = window.scrollY
      const sVh = (y / vh) * 100

      const p = phaseRef.current
      if (p === 'expanded') {
        if (y > vh * COLLAPSE_AT_VH) collapse()
      } else if (p === 'collapsed') {
        if (y < vh * EXPAND_AT_VH) {
          if (menuOpenRef.current) setMenuOpen(false)
          expand()
        }
      } else if (p === 'collapsing') {
        if (y < vh * EXPAND_AT_VH) expand()
      } else if (p === 'expanding') {
        if (y > vh * COLLAPSE_AT_VH) collapse()
      }

      // Active section: Contact uses the same rule as Contact.tsx (which hides
      // the nav there); the rest follow the scroll timeline in page order.
      let next = '#home'
      const contact = document.getElementById('contact')
      if (contact) {
        const top = contact.getBoundingClientRect().top
        const atBottom =
          window.innerHeight + y >= document.documentElement.scrollHeight - 2
        if (top <= 72 || (atBottom && top < window.innerHeight)) next = '#contact'
      }
      if (next === '#home') {
        const line = sVh + ACTIVE_LINE_VH
        if (line >= LAST_SECTION_BOTTOM_VH) next = '#selected-work'
        else if (line >= TECH_STACK_TOP_VH) next = '#tech-stack'
        else if (line >= HERO_VH) next = '#about'
      }

      if (next !== activeNow) {
        activeNow = next
        setActive(next)
        if (next === '#contact' && menuOpenRef.current) setMenuOpen(false)
      }
    }

    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(update)
    }

    update()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)

    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [collapse, expand])

  const minimized = phase === 'collapsed'

  const navClass = [
    'site-nav',
    compact ? 'is-compact' : '',
    minimized ? 'is-minimized' : '',
    phase === 'expanding' ? 'is-expanding' : '',
    menuOpen ? 'is-open' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <nav className={navClass} aria-label="Primary">
      <ul ref={listRef} className="site-nav-list">
        {items.map((item, i) => (
          <li key={item.href} className="site-nav-item">
            <span
              className="site-nav-item-ink"
              style={
                {
                  // Contact (rightmost) leads on the way out; Home leads back.
                  '--ink-delay-out': `${(items.length - 1 - i) * 45}ms`,
                  '--ink-delay-back': `${i * 45}ms`,
                } as CSSProperties
              }
            >
              <a
                className="site-nav-link"
                href={item.href}
                aria-label={item.label}
                aria-current={active === item.href ? 'location' : undefined}
                {...(item.external
                  ? { target: '_blank', rel: 'noopener noreferrer' }
                  : {})}
                onClick={(event) => handleClick(event, item.href)}
              >
                <StaggerFlipText text={item.label.toUpperCase()} />
              </a>
            </span>
          </li>
        ))}
      </ul>

      <div
        className="site-nav-scrim"
        aria-hidden="true"
        onClick={() => setMenuOpen(false)}
      />

      <div
        ref={panelRef}
        id="site-nav-panel"
        className="site-nav-panel"
        aria-label="Site menu"
      >
        <ul className="site-nav-panel-list">
          {items.map((item, i) => (
            <li key={item.href} className="site-nav-panel-item">
              <a
                className="site-nav-panel-link"
                href={item.href}
                style={{ '--i': i } as CSSProperties}
                aria-current={active === item.href ? 'location' : undefined}
                {...(item.external
                  ? { target: '_blank', rel: 'noopener noreferrer' }
                  : {})}
                onClick={(event) => {
                  handleClick(event, item.href)
                  setMenuOpen(false)
                }}
              >
                <StaggerFlipText text={item.label.toUpperCase()} />
              </a>
            </li>
          ))}
        </ul>
      </div>

      <button
        ref={toggleRef}
        type="button"
        className="site-nav-toggle"
        aria-label={menuOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={menuOpen}
        aria-controls="site-nav-panel"
        aria-hidden={!minimized}
        tabIndex={minimized ? 0 : -1}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <span className="site-nav-toggle-line" />
        <span className="site-nav-toggle-line" />
        <span className="site-nav-toggle-line" />
      </button>
    </nav>
  )
}
