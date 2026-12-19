import { Link } from 'react-router-dom'

export function NotFoundScreen() {
  return (
    <main className="centered-screen route-enter">
      <p className="eyebrow">404</p>
      <h1>This page is not here.</h1>
      <Link className="button" to="/">Return home</Link>
    </main>
  )
}

