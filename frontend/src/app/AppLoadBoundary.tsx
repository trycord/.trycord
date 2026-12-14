import { Component, type ReactNode } from 'react';
import { routeHref } from '../platform/router';
import './app-load-boundary.css';

export class AppLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="tc-load-failure">
      <section className="tc-load-failure-inner" aria-labelledby="tc-load-failure-title">
        <div role="alert">
          <p className="tc-load-failure-label">Screen unavailable</p>
          <h1 id="tc-load-failure-title">Trycord couldn’t load this screen</h1>
          <p className="tc-load-failure-summary">Reload this page to try again, or go back to Home.</p>
        </div>
        <div className="tc-load-failure-actions">
          <button type="button" className="ui-button" onClick={() => window.location.reload()}>Reload Trycord</button>
          {/* These intentionally reload the document, rather than routing inside a failed tree. */}
          <a className="ui-button ui-button--quiet" href={routeHref('/')}>Go home</a>
          <a className="ui-button ui-button--quiet" href={routeHref('/status')}>Service status</a>
        </div>
      </section>
    </main>;
  }
}
