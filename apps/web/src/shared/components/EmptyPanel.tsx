import type { ComponentPropsWithoutRef, ReactNode } from 'react';

/** Pantalla sin datos que llena el alto disponible: mensaje y acciones al centro y, abajo, un grupo de tarjetas. */
export function EmptyPanel({ icon, title, text, actions, footer, className, ...props }: Omit<ComponentPropsWithoutRef<'div'>, 'title'> & {
  icon: ReactNode; title: ReactNode; text: ReactNode; actions: ReactNode; footer?: ReactNode;
}) {
  return <div {...props} className={`cenit-panel${className ? ` ${className}` : ''}`}>
    <div className="cenit-empty cenit-panel__message">
      <span className="cenit-empty__icon">{icon}</span>
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="cenit-empty__actions">{actions}</div>
    </div>
    {footer}
  </div>;
}
