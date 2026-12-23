import type { ReactNode } from 'react';
import topographyLaptop from '../../../assets/coquimbo-acceso-16x10-1600.webp';
import topographyLaptopLarge from '../../../assets/coquimbo-acceso-16x10-3600.webp';
import topographyDesktop from '../../../assets/coquimbo-acceso-16x9-1920.webp';
import topographyDesktopLarge from '../../../assets/coquimbo-acceso-16x9-3840.webp';
import topographyWide from '../../../assets/coquimbo-acceso-21x9-2562.webp';
import topographyWideLarge from '../../../assets/coquimbo-acceso-21x9-4200.webp';
import famedLogo from '../../../assets/logo-famed.webp';
import eicLogo from '../../../assets/logo-eic.webp';
import '../access.css';

export function AccessLayout({ children }: { children: ReactNode }) {
  return <main className="cenit-access">
    <div className="cenit-access__shell">
      <picture className="cenit-access__landscape" aria-hidden="true">
        <source media="(min-aspect-ratio: 21/10)" srcSet={`${topographyWide} 2562w, ${topographyWideLarge} 4200w`} sizes="100vw" />
        <source media="(max-aspect-ratio: 5/3)" srcSet={`${topographyLaptop} 1600w, ${topographyLaptopLarge} 3600w`} sizes="100vw" />
        <img
          className="cenit-access__topography"
          src={topographyDesktop}
          srcSet={`${topographyDesktop} 1920w, ${topographyDesktopLarge} 3840w`}
          sizes="100vw"
          alt=""
          draggable="false"
        />
      </picture>
      <span className="cenit-access__location">Coquimbo, Chile</span>
      <section className="cenit-access__access" aria-labelledby="access-title">
        <div className="cenit-access__content cenit-page-enter">
          <p className="cenit-access__brand">Cenit</p>
          {children}
          <footer className="cenit-access__institution" aria-label="Instituciones">
            <img src={famedLogo} alt="Facultad de Medicina de la Universidad Católica del Norte" width={64} height={64} />
            <img src={eicLogo} alt="Escuela de Ingeniería UCN Coquimbo" width={131} height={56} />
          </footer>
        </div>
      </section>
    </div>
  </main>;
}
