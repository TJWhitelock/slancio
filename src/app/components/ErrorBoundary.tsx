import { Component, type ErrorInfo, type ReactNode } from 'react';
import { pushAll } from '../lib/sync.ts';

/** If a screen crashes, show a way out instead of a blank page. Every change is already kept on this phone
 *  as it is made, so reloading loses nothing. Nothing about the error is sent anywhere. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('Slancio screen error', error, info.componentStack);
    void pushAll(); // try to save anything not yet on the account
  }
  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    const reload = (): void => {
      try {
        history.replaceState(null, '', location.pathname); // start from Today, in case one screen is the problem
      } catch {
        /* ignore */
      }
      location.reload();
    };
    return (
      <main className="boot" role="alert">
        <h1>Something went wrong on this screen</h1>
        <p>Your changes are kept on this phone. Reload to carry on.</p>
        <button type="button" className="btn" onClick={reload}>
          Reload Slancio
        </button>
      </main>
    );
  }
}
