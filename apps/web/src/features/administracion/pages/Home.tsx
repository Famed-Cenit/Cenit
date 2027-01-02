import { Link, useSearchParams } from 'react-router';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/csr/ArrowRight';
import { UploadSimpleIcon } from '@phosphor-icons/react/dist/csr/UploadSimple';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getPurchaseProject, getPurchaseSummary, listPurchaseProjects } from '../../compras/api/purchases.js';
import { Select } from '../../../shared/components/Select.js';
import { Skeleton } from '../../../shared/components/Skeleton.js';
import { GeneralOverview } from '../components/GeneralOverview.js';
import { ProjectOverview, projectPurchasesPath } from '../components/ProjectOverview.js';
import { ProjectPicker } from '../components/ProjectPicker.js';
import { HomePurchaseSheet } from '../components/HomePurchaseSheet.js';
import { BackTitle } from '../../../shared/components/BackTitle.js';
import { useEnterOnChange } from '../../../shared/lib/use-enter-on-change.js';
import { useHomeMonth, useMonthPurchases } from '../model/selection.js';
import '../home.css';

const santiagoMonth = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);

function DashboardSkeleton({ enter }: { enter: string }) {
  return <div className={`dashboard-purchases home-loading${enter}`} role="status">
    <span className="cenit-loading-label">Cargando resumen…</span>
    <div className="home-layout" aria-hidden="true">
      <div className="home-top">
        <div className="home-spend"><div className="home-figures"><div className="home-figure home-figure--main"><Skeleton width="8rem" height="20px" /><Skeleton width="16rem" height="44px" /></div><div className="home-figure"><Skeleton width="10rem" height="20px" /><Skeleton width="12rem" height="32px" /></div></div>
          <div className="home-loading__bars">{[30, 52, 40, 65, 49, 76, 61, 53, 68, 49, 36, 57].map((height, index) => <Skeleton key={index} height={`${height}%`} />)}</div></div>
        <div className="home-rail"><div className="home-rail__card"><div className="home-rail__section"><Skeleton width="8rem" height="22px" /><div className="home-loading-lines">{[84, 66, 72].map(width => <Skeleton key={width} width={`${width}%`} height="16px" />)}</div></div></div></div>
      </div>
      <div className="home-map"><Skeleton width="12rem" height="24px" /><div className="home-map__plot home-loading__map"><Skeleton width="100%" height="100%" /></div></div>
    </div>
  </div>;
}

function ProjectSkeleton({ enter }: { enter: string }) {
  return <div className={`dashboard-purchases home-loading${enter}`} role="status">
    <span className="cenit-loading-label">Cargando resumen…</span>
    <div className="home-project" aria-hidden="true">
      <div className="home-kpis">{[0, 1, 2, 3].map(index => <div key={index} className="home-figure home-card"><Skeleton width="8rem" height="18px" /><Skeleton width="10rem" height="30px" /><Skeleton width="9rem" height="18px" /></div>)}</div>
      {['chart', 'list'].map(row => <div key={row} className={`home-project__row home-project__row--${row}`}>{[0, 1].map(index => <div key={index} className="home-card"><Skeleton width="10rem" height="22px" />
        <div className="home-loading-lines">{[84, 66, 72, 58].map(width => <Skeleton key={width} width={`${width}%`} height="16px" />)}</div></div>)}</div>)}
    </div>
  </div>;
}

/** Inicio administrativo. Sin filtro muestra el resumen general; con `?project=` se transforma en el resumen de ese proyecto. */
export function Home({ title = 'Inicio' }: { title?: string }) {
  const [params, setParams] = useSearchParams();
  const project = params.get('project')?.trim() ?? '';
  const enter = useEnterOnChange(project);
  const requestedYear = /^\d{4}$/.test(params.get('year') ?? '') ? params.get('year')! : undefined;
  const summary = useQuery({ queryKey: ['purchases', 'summary', requestedYear ?? 'current'], queryFn: ({ signal }) => getPurchaseSummary(signal, requestedYear),
    refetchOnMount: 'always', placeholderData: keepPreviousData, enabled: !project });
  const detail = useQuery({ queryKey: ['purchases', 'project', project, requestedYear ?? 'current'], queryFn: ({ signal }) => getPurchaseProject(project, signal, requestedYear),
    refetchOnMount: 'always', placeholderData: keepPreviousData, enabled: !!project });
  const active = project ? detail : summary;
  // While another project loads, its previous neighbour is never shown under the new title.
  const overview = summary.isError ? undefined : summary.data?.data.overview, projectData = !detail.isError && detail.data?.data.code === project ? detail.data.data : undefined;
  const loading = project ? !projectData && !detail.isError : summary.isPending;
  const arrived = useEnterOnChange(loading ? '' : `listo ${project}`);
  const currentMonth = overview?.registrationMonth ?? santiagoMonth();
  const year = requestedYear ?? (project ? projectData?.year : overview?.year ?? overview?.registrationMonth.slice(0, 4)) ?? currentMonth.slice(0, 4);
  const projects = useQuery({ queryKey: ['purchases', 'projects', year], queryFn: ({ signal }) => listPurchaseProjects(signal, year), placeholderData: keepPreviousData });
  const years = [...new Set([Number(year), Number(currentMonth.slice(0, 4)), ...(project ? projectData?.availableYears ?? [] : overview?.availableYears ?? [])])].filter(Boolean).sort((a, b) => b - a);
  const navigate = (next: { project?: string; year?: string }) => setParams(previous => {
    const values = new URLSearchParams(previous);
    for (const [key, value] of Object.entries(next)) if (value) values.set(key, value); else values.delete(key);
    // El mes y lo abierto pertenecen al año y la vista que se dejan.
    for (const key of ['mes', 'cuenta', 'compra']) values.delete(key);
    return values;
  });
  const projectName = projectData?.name ?? projects.data?.data.projects.find(option => option.code === project)?.name ?? null;
  const empty = projectData?.count === 0;
  const projectHref = (code: string) => { const values = new URLSearchParams(params); values.set('project', code); return `/administracion?${values}`; };
  // Otros proyectos con gasto, para salir de uno vacío; sólo si el listado corresponde al año que se está viendo.
  const suggestions = projects.data && projects.data.data.year === projectData?.year
    ? projects.data.data.projects.filter(option => option.count > 0 && option.code !== project) : [];
  // La ficha entra por el lado opuesto a la lista que la abrió, y recorre las compras de esa lista.
  const { month } = useHomeMonth(), monthPurchases = useMonthPurchases(year, project ? null : month);
  const listed = (project ? projectData?.purchases : month ? monthPurchases.data?.data : overview?.recentRecords)?.map(purchase => purchase.id) ?? [];
  return <><section className={`admin-home${project ? ' admin-home--project' : ''}`}>
    <header className="admin-home-heading">
      <div key={project} className={`admin-home-title${enter}`}>{project ? <>
        <BackTitle to={requestedYear ? `/administracion?year=${requestedYear}` : '/administracion'} label={`Volver a ${title}`}
          title={projectName ?? (detail.isPending ? <Skeleton width="22rem" height="30px" /> : `Proyecto ${project}`)}>
          <div className="admin-home-subtitle"><span>Proyecto <b>{project}</b></span>
            {!!projectData?.units.length && <ul aria-label="Unidades del proyecto">
              {projectData.units.map(unit => { const name = unit.name ?? 'Unidad sin nombre en el catálogo';
                return <li key={unit.code ?? 'none'}>{unit.code ?? 'Sin código'} {name}</li>; })}</ul>}
          </div>
        </BackTitle>
      </> : <h1>{title}</h1>}</div>
      <div className="admin-home-actions">
        <div className="admin-home-year"><Select className="cenit-button admin-home-select" label="Año" value={year} onValueChange={value => navigate({ year: value })}
          options={years.map(value => ({ value: String(value).padStart(4, '0'), label: String(value) }))} /></div>
        <ProjectPicker value={project} year={year} projects={projects.data?.data.projects} loading={projects.isPending} error={projects.isError} onChange={code => navigate({ project: code })} />
        {project ? !empty && !detail.isError && <Link className="cenit-button cenit-button--primary" to={projectPurchasesPath(project, year)}>Ver compras<ArrowRightIcon size={17} aria-hidden="true" /></Link>
          : <Link className="cenit-button cenit-button--primary" to="/administracion/compras/captura"><UploadSimpleIcon size={18} aria-hidden="true" />Registrar capturas</Link>}
      </div>
    </header>
    {loading ? project ? <ProjectSkeleton key={project} enter={enter} /> : <DashboardSkeleton enter={enter} /> : <div key={project} className={`dashboard-purchases${arrived}`} aria-busy={active.isFetching}>
      {active.isError ? <div className="purchase-state" role="alert"><p>{active.error.message}</p><div className="purchase-state__actions"><button className="cenit-button" onClick={() => { void active.refetch(); }}>Reintentar</button>
        {project && <button className="cenit-button" onClick={() => navigate({ project: '' })}>Ver todos los proyectos</button>}</div></div>
        : project ? projectData && <ProjectOverview key={project} data={projectData} currentMonth={currentMonth} suggestions={suggestions} projectHref={projectHref} onYear={value => navigate({ year: value })} />
        : summary.data && <GeneralOverview data={summary.data.data} onYear={value => navigate({ year: value })} />}
    </div>}
  </section>
    <HomePurchaseSheet neighbours={listed} side={project ? 'right' : 'left'} headingId={project ? 'ppurchases-title' : 'recent-title'} />
  </>;
}
