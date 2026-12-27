import { useEffect, useState, type CSSProperties } from 'react'
import { useProgress } from '@react-three/drei'

// Hero handwritten notes. Two marker annotations around the 3D character,
// separate from the large name so their layout can be tuned on its own.
// They "write on" line by line shortly after the loading screen fades out.
const WRITE_START_DELAY_MS = 800 // loading screen starts fading 400ms after 100%

function WriteLine({ text, dur, delay }: { text: string; dur: number; delay: number }) {
  const style = { '--write-dur': `${dur}s`, '--write-delay': `${delay}s` } as CSSProperties
  return (
    <span className="hero-note-line">
      <span className="hero-note-ink" style={style}>
        {text}
      </span>
    </span>
  )
}

export default function HeroHandwriting() {
  const { progress } = useProgress()
  const [started, setStarted] = useState(false)

  useEffect(() => {
    if (progress < 100) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setStarted(true)
      return
    }
    let cancelled = false
    const t = setTimeout(() => {
      Promise.resolve(document.fonts?.ready)
        .catch(() => undefined)
        .then(() => {
          if (!cancelled) setStarted(true)
        })
    }, WRITE_START_DELAY_MS)
    return () => {
      cancelled = true
      clearTimeout(t)
    }
  }, [progress])

  return (
    <div className={started ? 'hero-notes-inner is-writing' : 'hero-notes-inner'}>
      <p className="hero-note hero-note-intro">
        <WriteLine text="Hi, I'm" dur={0.4} delay={0} />
      </p>
      <p className="hero-note hero-note-desc">
        <WriteLine text="I build at the convergence of production ready" dur={0.6} delay={0.45} />
        <br />
        <WriteLine text="software, artificial intelligence and tasteful design." dur={0.6} delay={1.1} />
      </p>
    </div>
  )
}
