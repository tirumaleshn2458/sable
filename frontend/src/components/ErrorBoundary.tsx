import { Component, type ReactNode } from 'react'

interface Props { children: ReactNode }
interface State { failed: boolean }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch() {
    // Intentionally omit error payloads: future user text must never reach reporting.
  }

  render() {
    if (this.state.failed) {
      return (
        <main className="centered-screen" role="alert">
          <p className="eyebrow">Sable</p>
          <h1>Something stopped.</h1>
          <p className="lede">Reload the page. Nothing from the vault was sent.</p>
          <button className="button" onClick={() => window.location.assign('/')} type="button">
            Return home
          </button>
        </main>
      )
    }
    return this.props.children
  }
}
