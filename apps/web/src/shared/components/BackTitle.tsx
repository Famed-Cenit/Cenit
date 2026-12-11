import type { ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { ArrowLeftIcon } from '@phosphor-icons/react/dist/csr/ArrowLeft';

/** Título de página con la flecha de regreso. Con una línea debajo (children), la flecha toma el alto de las dos. */
export function BackTitle({ to, label, onClick, title, tooltip, children }: {
  to: LinkProps['to']; label: string; onClick?: LinkProps['onClick']; title: ReactNode; tooltip?: string; children?: ReactNode;
}) {
  return <div className={`cenit-back-title${children ? '' : ' cenit-back-title--single'}`}>
    <Link className="cenit-button cenit-button--icon cenit-back-title__back" to={to} onClick={onClick} aria-label={label} title={label}><ArrowLeftIcon size={22} aria-hidden="true" /></Link>
    <div className="cenit-back-title__text"><h1 title={tooltip}>{title}</h1>{children}</div>
  </div>;
}
