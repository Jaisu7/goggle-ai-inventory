import {Component, type ReactNode} from 'react';

/* One broken screen shows a card with a way back instead of a blank white page. */
export default class ErrorBoundary extends Component<{children: ReactNode}, {failed: boolean}> {
 state = {failed: false};
 static getDerivedStateFromError() { return {failed: true}; }
 componentDidCatch(e: unknown) { console.error(e); }
 render() {
  if (!this.state.failed) return this.props.children;
  return <section className="panel" role="alert"><h2>This screen hit a problem</h2>
   <p>Nothing was lost: saved work is on the server. Reload the screen to carry on.</p>
   <button className="primary" onClick={() => location.reload()}>Reload screen</button></section>;
 }
}
