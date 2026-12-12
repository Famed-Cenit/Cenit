import { useId, useMemo, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { noAutofill } from '../lib/no-autofill.js';

export type ComboOption = { value: string; label?: string; group?: string; icon?: ReactNode; id?: string };
/** Texto sin tildes ni mayúsculas, para comparar lo escrito con las sugerencias. */
export const plain = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('es');

/**
 * Campo de texto con sugerencias: se puede escribir cualquier valor (los catálogos nombran códigos, no los restringen)
 * o elegir uno de la lista con el teclado. El foco se queda en el campo, como pide el patrón combobox.
 */
// `filter={false}`: las opciones ya vienen filtradas (por sinónimos, por ejemplo) y la lista sólo se abre cuando hay algo que sugerir.
export function Combobox({ value, onValueChange, options, emptyText = 'Sin coincidencias. Puedes dejar lo escrito.', limit = 60, filter = true, onPick, menuClassName, format, ...input }:
  Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'role'> & { value: string; onValueChange: (value: string) => void; options: ComboOption[]; emptyText?: string; limit?: number;
    filter?: boolean; onPick?: (option: ComboOption) => void; menuClassName?: string;
    /** Cómo se lee un valor guardado mientras no se está escribiendo en el campo. */
    format?: (value: string) => string }) {
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false), [active, setActive] = useState(-1), [typed, setTyped] = useState(false);
  const list = useId(), field = useRef<HTMLInputElement>(null);
  // Al abrir con un valor ya elegido se muestra la lista completa; al escribir, sólo lo que coincide.
  const shown = useMemo(() => {
    const text = typed && filter ? plain(value.trim()) : '';
    return (text ? options.filter(option => plain(`${option.value} ${option.label ?? ''}`).includes(text)) : options).slice(0, limit);
  }, [options, value, typed, limit, filter]);
  const choose = (option: ComboOption) => { onValueChange(option.value); onPick?.(option); setOpen(false); setTyped(false); setActive(-1); field.current?.focus(); };
  const optionId = (index: number) => `${list}-${index}`;
  const visible = open && !input.disabled && (filter || shown.length > 0);
  // Dentro de un <dialog> modal (una ficha lateral) la lista se monta en el mismo diálogo; afuera quedaría tapada e inerte.
  const host = useRef<HTMLDialogElement | null>(null);
  if (visible) host.current = field.current?.closest('dialog') ?? null;
  return <Popover.Root open={visible} onOpenChange={next => { if (!next) setOpen(false); }}>
    <Popover.Anchor asChild>
      <input {...noAutofill(input.id ?? list)} {...input} ref={field} value={format && !focused ? format(value) : value} role="combobox" aria-autocomplete="list" aria-expanded={visible} aria-controls={visible ? list : undefined}
        aria-activedescendant={visible && active >= 0 ? optionId(active) : undefined}
        onChange={event => { onValueChange(event.target.value); setTyped(true); setOpen(true); setActive(-1); }}
        onFocus={event => { setFocused(true); input.onFocus?.(event); }}
        onClick={() => setOpen(true)}
        onBlur={event => { setFocused(false); input.onBlur?.(event); }}
        onKeyDown={event => {
          input.onKeyDown?.(event);
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault(); setOpen(true);
            if (shown.length) setActive(current => event.key === 'ArrowDown' ? (current + 1) % shown.length : (current - 1 + shown.length) % shown.length);
          } else if (event.key === 'Enter' && visible && active >= 0 && shown[active]) { event.preventDefault(); choose(shown[active]); }
          else if (event.key === 'Escape' && visible) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
          else if (event.key === 'Tab') setOpen(false);
        }} />
    </Popover.Anchor>
    <Popover.Portal container={host.current ?? undefined}><Popover.Content id={list} role="listbox" aria-label={typeof input['aria-label'] === 'string' ? `Opciones: ${input['aria-label']}` : 'Sugerencias'} className={`cenit-popover cenit-select-menu cenit-combobox${menuClassName ? ` ${menuClassName}` : ''}`}
      align="start" sideOffset={6} collisionPadding={16} onOpenAutoFocus={event => event.preventDefault()} onCloseAutoFocus={event => event.preventDefault()}
      onInteractOutside={event => { if (event.target === field.current) event.preventDefault(); }}>
      {shown.length ? shown.map((option, index) => <div key={`${option.group ?? ''}${option.id ?? option.value}`}>
        {option.group && option.group !== shown[index - 1]?.group && <p className="cenit-combobox__group">{option.group}</p>}
        <div id={optionId(index)} role="option" aria-selected={option.value === value} data-active={index === active}
          onMouseDown={event => event.preventDefault()} onClick={() => choose(option)} onMouseMove={() => setActive(index)}>
          {option.icon}<span className="cenit-combobox__value">{format ? format(option.value) : option.value}</span>{option.label && <span className="cenit-combobox__label">{option.label}</span>}
        </div>
      </div>) : <p className="cenit-combobox__empty">{emptyText}</p>}
    </Popover.Content></Popover.Portal>
  </Popover.Root>;
}
