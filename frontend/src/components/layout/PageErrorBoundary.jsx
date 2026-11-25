import { Component } from 'react';
import { Alert, Button } from '../ui';

/**
 * Catches an error thrown while a page renders, so the sidebar stays and the page says what went wrong instead of
 * the whole app turning into a blank screen. `resetKey` (the location key) clears the error when you go elsewhere,
 * so choosing another request or page works again.
 */
export default class PageErrorBoundary extends Component {
  state = { error: null, stack: '' };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('This page crashed:', error, info?.componentStack);
    this.setState({ stack: info?.componentStack ?? '' });
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null, stack: '' });
  }

  render() {
    const { error, stack } = this.state;
    if (!error) return this.props.children;
    const message = error?.message ?? String(error);
    return (
      <div className="ot-col" style={{ gap: 'var(--space-3)', padding: 'var(--space-4)' }}>
        <Alert tone="danger" title="This page hit an error">
          Something went wrong while showing this page. Nothing was changed. Reload, or choose another page from the menu.
        </Alert>
        <details open>
          <summary style={{ cursor: 'pointer', font: '600 13px var(--font-sans)' }}>Details (send this to the team)</summary>
          <pre style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap', font: '12px/1.5 var(--font-mono)', color: 'var(--danger)' }}>
            {message}
            {stack ? `\n${stack.split('\n').slice(0, 8).join('\n')}` : ''}
          </pre>
        </details>
        <div>
          <Button onClick={() => window.location.reload()}>Reload</Button>
        </div>
      </div>
    );
  }
}
