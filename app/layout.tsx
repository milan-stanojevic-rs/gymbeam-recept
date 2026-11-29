import type { Metadata } from 'next'
import Link from 'next/link'
import { Geist, Geist_Mono } from 'next/font/google'
import { Icon } from './icons'

const sans = Geist({ subsets: ['latin', 'latin-ext'], variable: '--font-sans', display: 'swap' })
const mono = Geist_Mono({ subsets: ['latin', 'latin-ext'], variable: '--font-mono', display: 'swap' })
import './globals.css'

export const metadata: Metadata = {
  title: 'Recept Studio — od brenda do tri objave',
  description: 'AI recept za analizu Instagram brenda i izradu tri gotove objave',
}

const STEPS = [
  ['brief', 'Brif i ulazi'],
  ['research', 'Analiza brenda'],
  ['plan', 'Plan sadržaja'],
  ['produce', 'Izrada objava'],
  ['qa', 'Provjera kvalitete'],
  ['export', 'Isporuka'],
]

const MODELS = [
  ['Claude Sonnet 5.5', 'analiza, plan, tekstovi i provjera'],
  ['Nano Banana 2', 'fotografije s pravim proizvodom'],
  ['Veo 3.1 Fast', 'video za reel'],
]

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="hr" className={`${sans.variable} ${mono.variable}`}>
      <body>
        <div className="shell">
          <aside className="sidebar">
            <Link href="/" className="logo">
              <span className="logo-mark">
                <Icon name="produce" size={18} />
              </span>
              <span>
                Recept <em>Studio</em>
              </span>
            </Link>
            <Link href="/" className="nav active">
              <Icon name="runs" />
              Izvođenja i novi brif
            </Link>

            <div className="side-section">
              <div className="side-label">Faze recepta</div>
              <ol className="side-steps">
                {STEPS.map(([icon, label], i) => (
                  <li key={icon}>
                    <span className="side-num">{i + 1}</span>
                    {label}
                  </li>
                ))}
              </ol>
            </div>

            <div className="side-section">
              <div className="side-label">Modeli</div>
              {MODELS.map(([name, use]) => (
                <div key={name} className="side-model">
                  <b>{name}</b>
                  <span>{use}</span>
                </div>
              ))}
            </div>
          </aside>
          <header className="mobile-bar">
            <Link href="/" className="logo">
              <span className="logo-mark">
                <Icon name="produce" size={16} />
              </span>
              <span>
                Recept <em>Studio</em>
              </span>
            </Link>
            <Link href="/" className="mobile-link">
              <Icon name="runs" size={16} /> Izvođenja
            </Link>
          </header>
          <main className="main">{children}</main>
        </div>
      </body>
    </html>
  )
}
