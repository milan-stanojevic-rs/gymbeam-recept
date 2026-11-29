import Link from 'next/link'
import { Icon } from './icons'

export default function NotFound() {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon name="research" size={26} />
      </span>
      <h1>Stranica nije pronađena</h1>
      <p className="muted">Adresa ne postoji ili je sadržaj premješten.</p>
      <Link href="/" className="btn accent">
        Natrag na početnu
      </Link>
    </div>
  )
}
