import { Component, type ReactNode } from 'react';

export class AppLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="tb-page">
      <section className="tb-page-head" role="alert">
        <h1 className="tb-title">Trycord couldn’t load this screen</h1>
        <p className="tb-lede">Check your connection or reload to get the latest version.</p>
        <button type="button" className="ui-button" onClick={() => window.location.reload()}>Reload Trycord</button>
      </section>
    </main>;
  }
}
