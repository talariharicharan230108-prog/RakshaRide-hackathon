import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Intentionally silent: never ship rider telemetry or stack traces off-device.
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <main className="app-shell" style={{ justifyContent: 'center', padding: 20 }}>
        <section className="rr-card rr-empty" role="alert">
          <h1 className="rr-card-title" style={{ fontSize: '1.2rem' }}>
            Something unexpected happened
          </h1>
          <p className="muted small">
            Your local ride data stays safely on this device. Reload to return to the cockpit.
          </p>
          <button
            type="button"
            className="rr-btn rr-btn--primary rr-btn--lg rr-btn--block"
            style={{ maxWidth: 260, marginTop: 8 }}
            onClick={() => window.location.reload()}
          >
            Reload RakshaRide
          </button>
        </section>
      </main>
    );
  }
}
