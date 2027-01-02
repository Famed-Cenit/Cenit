import { Component, type ErrorInfo, type ReactNode } from 'react';

/** Aviso en lenguaje simple cuando una pantalla falla al dibujarse. No muestra detalles técnicos. */
export function CrashNotice() {
  return <div className="cenit-empty" role="alert" style={{ minHeight: '60vh' }}>
    <h2>Esta pantalla tuvo un problema</h2>
    <p>Lo que ya habías guardado está a salvo. Vuelve a cargar la página; si se repite, avisa al administrador.</p>
    <div className="cenit-empty__actions">
      <button type="button" className="cenit-button cenit-button--primary" onClick={() => window.location.reload()}>Volver a cargar</button>
      <a className="cenit-button" href="/">Ir al inicio</a>
    </div>
  </div>;
}

/** Contiene el fallo de una pantalla para que el menú siga disponible; se recupera al cambiar de ruta. */
export class ErrorBoundary extends Component<{ resetKey: string; children: ReactNode }, { failedAt: string | null }> {
  override state = { failedAt: null as string | null };
  static getDerivedStateFromProps(props: { resetKey: string }, state: { failedAt: string | null }) {
    return state.failedAt !== null && state.failedAt !== '' && state.failedAt !== props.resetKey ? { failedAt: null } : null;
  }
  static getDerivedStateFromError() { return { failedAt: '' }; }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Falló una pantalla de Cenit', error, info.componentStack);
    this.setState({ failedAt: this.props.resetKey });
  }
  override render() { return this.state.failedAt === null ? this.props.children : <CrashNotice />; }
}
