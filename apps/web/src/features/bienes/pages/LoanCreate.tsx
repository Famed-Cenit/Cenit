import { rutasBienes, enlaceBienes } from '../model/routes.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { assetLoanEntries, assetLoanForm, type AssetListItem, type Person } from '@cenit/contracts/assets';
import { createLoan, getAsset } from '../api/assets.js';
import { today } from '../model/labels.js';
import { BackLink, DateBlock, TextField, focusFirstError, lengthError, missingMessage, nullable, useAssetFormOptions } from '../components/AssetsUi.js';
import { AssetPicker, PersonPicker } from '../components/Pickers.js';
import { FormPreview, ItemsTable, overflowMessage } from '../components/Documents.js';
import template from '../components/loan-template.png';
import { StatusNotice } from '../../../shared/components/StatusNotice.js';
import { HttpError } from '../../../shared/lib/http.js';
import { useProtectUnsavedChanges, useUnsavedChanges } from '../../../shared/components/UnsavedChanges.js';
import '../assets.css';
import { LoadingLabel, Skeleton } from '../../../shared/components/Skeleton.js';

const addDays = (value: string, days: number) => { const d = new Date(`${value}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

/** Préstamo transitorio: el bien no cambia de responsable; queda «en préstamo» hasta registrar su devolución. */
export function LoanCreate() {
  const [params] = useSearchParams(), navigate = useNavigate(), client = useQueryClient(), guard = useUnsavedChanges();
  const [borrower, setBorrower] = useState<Person | null>(null), [assets, setAssets] = useState<AssetListItem[]>([]);
  const [date, setDate] = useState(today()), [due, setDue] = useState(addDays(today(), 14)), [location, setLocation] = useState('');
  const [authorizer, setAuthorizer] = useState(''), [authorizerUnit, setAuthorizerUnit] = useState('Facultad de Medicina'), [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({}), [failure, setFailure] = useState(''), [busy, setBusy] = useState(false), [overflow, setOverflow] = useState<string[]>([]);
  const [borrowerPending, setBorrowerPending] = useState(false), [preloaded, setPreloaded] = useState(''), [saved, setSaved] = useState(false);
  const operation = useRef(crypto.randomUUID()), loaded = useRef(false), preset = params.get('bien');
  const options = useAssetFormOptions();
  const locations = options?.locations ?? [];
  const authorizers = options?.authorizers ?? [];
  const presetAsset = useQuery({ queryKey: ['assets', 'detail', preset], queryFn: ({ signal }) => getAsset(preset!, signal), enabled: !!preset });
  useEffect(() => { if (!loaded.current && presetAsset.data && !presetAsset.data.loan) { loaded.current = true; setAssets([presetAsset.data]); setPreloaded(presetAsset.data.id); } }, [presetAsset.data]);
  // El bien cargado desde su ficha no cuenta como cambio; quitarlo o elegir otro, sí.
  const fields = JSON.stringify([date, due, location, authorizer, authorizerUnit, notes]), [initial] = useState(fields);
  const dirty = !saved && (fields !== initial || !!borrower || borrowerPending || assets.map(asset => asset.id).join() !== preloaded);
  useProtectUnsavedChanges(dirty && !busy, busy, useCallback(() => {}, []));
  const items = assets.map(asset => ({ key: asset.id, assetId: asset.id, code: asset.code, quantity: asset.quantity, description: asset.description, brand: asset.brand, serialNumber: asset.serialNumber, kind: asset.kind,
    detail: asset.custodian ? `responsable: ${asset.custodian.name}` : 'sin responsable' }));
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

  async function submit() {
    const next: Record<string, string> = {};
    if (!borrower) next.borrower = 'Elige a la persona que recibe el préstamo.';
    if (!assets.length) next.assets = 'Agrega el bien que se presta.';
    if (!valid(date)) next.date = 'Indica la fecha del préstamo.';
    else if (date > today()) next.date = 'El préstamo no puede tener una fecha futura.';
    if (due && !valid(due)) next.due = 'Completa la fecha o déjala en blanco.';
    else if (due && due < date) next.due = 'La devolución no puede ser antes del préstamo.';
    if (!authorizer.trim()) next.authorizer = 'Escribe quién autoriza el préstamo.';
    for (const [key, value, max] of [['authorizer', authorizer, 200], ['location', location], ['authorizerUnit', authorizerUnit], ['notes', notes, 1000]] as [string, string, number?][]) {
      const problem = lengthError(value, max); if (problem) next[key] = problem;
    }
    setErrors(next); setFailure('');
    if (Object.keys(next).length) { setFailure(missingMessage(Object.keys(next).length)); focusFirstError(); return; }
    // El documento firmado no se puede corregir después: sólo se guarda si todo cabe en el formato.
    if (overflow.length) { setFailure(overflowMessage(overflow)); return; }
    setBusy(true);
    try {
      const loan = await createLoan({ operationId: operation.current, borrowerId: borrower!.id, loanedOn: date, dueOn: due || null, location: nullable(location),
        authorizerName: authorizer.trim(), authorizerUnit: nullable(authorizerUnit), notes: nullable(notes), assetIds: assets.map(asset => asset.id) });
      await client.invalidateQueries({ queryKey: ['assets'] });
      setSaved(true);
      toast.success(`Préstamo N° ${loan.number} guardado`, { description: 'Descarga el documento para imprimirlo y firmarlo.' });
      guard.leave(() => navigate(enlaceBienes('fichaPrestamo', loan.id), { replace: true }));
    } catch (cause) { setFailure(cause instanceof HttpError ? cause.message : 'No pudimos guardar el préstamo. Tus datos siguen en el formulario.'); } finally { setBusy(false); }
  }

  return <section className="assets-page assets-page--doc">
    {/* El título va en la columna del formulario: así el panel lateral queda arriba desde el inicio y fijo al desplazar. */}
    <div className="assets-form-layout">
      <div className="assets-form-main">
        <BackLink to={preset ? enlaceBienes('fichaBien', preset) : rutasBienes.prestamos.path}>{preset ? 'Volver a la ficha del bien' : 'Volver a Préstamos'}</BackLink>
        <header className="assets-heading"><div><h1>Nuevo préstamo</h1><p>Presta un bien por un tiempo. El responsable no cambia; cuando vuelva, registra la devolución.</p></div></header>
        {presetAsset.data?.loan && <div style={{ marginBottom: 18 }}><StatusNotice kind="warning" title="Este bien ya está prestado" message={`Está prestado a ${presetAsset.data.loan.borrowerName}. Registra su devolución antes de prestarlo otra vez.`} /></div>}
        <form className="assets-form" noValidate onSubmit={event => { event.preventDefault(); void submit(); }}>
          <fieldset><legend>1. ¿Qué bien se presta?</legend>
            <AssetPicker id="loan-asset" label="Buscar en el inventario" forLoan disabled={assets.length >= 1} exclude={assets.map(asset => asset.id)} error={errors.assets}
              onPick={asset => { setAssets([...assets, asset]); setErrors({ ...errors, assets: '' }); }} />
            <div style={{ marginTop: 12 }}><ItemsTable items={items} onRemove={key => setAssets(assets.filter(asset => asset.id !== key))}
              empty={preset && presetAsset.isPending ? <div style={{ display: 'grid', gap: 10 }}><LoadingLabel>Cargando los bienes elegidos…</LoadingLabel><Skeleton width="70%" /><Skeleton width="45%" /></div> : <p className="assets-sub" style={{ margin: 0 }}>Busca el bien arriba. Sólo aparecen los que no están prestados.</p>} /></div>
            {assets.length >= 1 && <p className="assets-sub" style={{ margin: '8px 0 0' }}>El formulario de préstamo es para un bien. Si va con accesorios (cargador, mouse), anótalos en Observaciones.</p>}
          </fieldset>
          <fieldset><legend>2. ¿Quién lo recibe?</legend>
            <PersonPicker id="loan-borrower" label="Persona que recibe el préstamo" value={borrower} onChange={person => { setBorrower(person); setErrors({ ...errors, borrower: '' }); }} error={errors.borrower} onPending={setBorrowerPending} />
          </fieldset>
          <fieldset><legend>3. Fechas y lugar</legend>
            <div className="assets-grid">
              <DateBlock id="loan-date" label="Fecha del préstamo" value={date} onChange={value => { setDate(value); setErrors({ ...errors, date: '' }); }} error={errors.date} />
              <DateBlock id="loan-due" label="Devolución esperada" optional value={due} onChange={value => { setDue(value); setErrors({ ...errors, due: '' }); }} error={errors.due}
                hint="Si pasa esta fecha, el préstamo aparecerá como vencido. Bórrala si no hay fecha." />
              <TextField id="loan-location" label="¿Dónde se usará?" optional value={location} onChange={setLocation} suggestions={locations} placeholder="Por ejemplo: Docencia, Sala 204" />
            </div>
          </fieldset>
          <fieldset><legend>4. Quién autoriza</legend>
            <div className="assets-grid">
              <TextField id="loan-authorizer" max={200} label="Nombre de quien autoriza" value={authorizer} onChange={value => { setAuthorizer(value); setErrors({ ...errors, authorizer: '' }); }} error={errors.authorizer} suggestions={[...new Set(authorizers.map(person => person.name))]} />
              <TextField id="loan-authorizer-unit" label="Unidad" optional value={authorizerUnit} onChange={setAuthorizerUnit}
                suggestions={[...new Set(authorizers.flatMap(person => person.unit && person.name === authorizer.trim() ? [person.unit] : []))]} />
              <TextField id="loan-notes" max={1000} label="Observaciones" optional textarea wide value={notes} onChange={setNotes} hint="Accesorios que se prestan junto al bien o su estado al salir. Se escriben en «MÁS DATOS» del documento." />
            </div>
          </fieldset>
          <div className="assets-footer">
            {failure && <StatusNotice kind="error" title="No se guardó" message={failure} />}
            <button type="submit" className="cenit-button cenit-button--primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar préstamo'}</button>
            <Link className="cenit-button cenit-button--quiet" to={rutasBienes.prestamos.path}>Cancelar</Link>
            <p>El número del documento se asigna al guardar.</p>
          </div>
        </form>
      </div>
      <aside className="assets-aside">
        <FormPreview caption="Así queda el documento, en el formato oficial. El número se asigna al guardar." overflow={overflow} onOverflow={setOverflow}
          label="Vista previa del préstamo" template={template} alt="Préstamo transitorio de bienes de la Facultad de Medicina, con los datos del formulario."
          layout={assetLoanForm} entries={assetLoanEntries({ number: null, loanedOn: date, dueOn: due && valid(due) ? due : null, borrower, location, items: assets, authorizerName: authorizer, authorizerUnit, notes })} />
      </aside>
    </div>
  </section>;
}
