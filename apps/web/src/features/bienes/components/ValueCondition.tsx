import { SealCheckIcon } from '@phosphor-icons/react/dist/csr/SealCheck';
import { MinusCircleIcon } from '@phosphor-icons/react/dist/csr/MinusCircle';
import { QuestionIcon } from '@phosphor-icons/react/dist/csr/Question';
import { isInventariable } from '@cenit/contracts/assets';

/** Condición de un bien según su valor unitario y la UF de su fecha; sin UF queda por determinar. */
export type Condition = 'yes' | 'no' | 'unknown';
export const conditionOf = (unitValue: string, uf: { value: string } | null): Condition => !uf ? 'unknown' : isInventariable(unitValue, uf.value) ? 'yes' : 'no';

const conditions = { yes: ['Inventariable', SealCheckIcon], no: ['No inventariable', MinusCircleIcon], unknown: ['Por determinar', QuestionIcon] } as const;

export function ConditionChip({ condition }: { condition: Condition }) {
  const [label, Icon] = conditions[condition];
  return <span className={`assets-condition assets-condition--${condition}`}><Icon size={16} weight="fill" aria-hidden="true" />{label}</span>;
}
