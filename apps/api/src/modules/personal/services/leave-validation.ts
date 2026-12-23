import { validLeaveDays, validLeaveHours, validLeaveMinutes, validLeaveRut, validLeaveTime, type LeaveRequest } from '@cenit/contracts/personnel';
import { controlCharErrors, isCalendarDate } from './validation.js';

// Reglas provisionales de la propuesta (ver preguntas PER-02 y PER-03); no constituyen validación institucional.
export function validateLeave(draft: LeaveRequest): Record<string, string> {
  const errors = controlCharErrors(draft);
  const required = (key: 'name' | 'rut' | 'unit' | 'type') => { if (!draft[key].trim()) errors[key] = 'Este campo es obligatorio.'; };
  for (const key of ['name', 'rut', 'unit', 'type'] as const) required(key);
  if (draft.rut.trim() && !validLeaveRut(draft.rut)) errors.rut = 'Ingresa un RUT válido.';
  for (const key of ['requestDate', 'from', 'to'] as const) if (!isCalendarDate(draft[key])) errors[key] = 'Ingresa una fecha válida.';
  if (!errors.from && !errors.to && draft.to < draft.from) errors.to = 'Debe ser igual o posterior al inicio.';
  if (draft.totalDays.trim() && !validLeaveDays(draft.totalDays)) errors.totalDays = 'Ingresa un número de días válido.';
  if (draft.type === 'por_hora') {
    if (!validLeaveHours(draft.hours)) errors.hours = 'Ingresa las horas.';
    if (!validLeaveMinutes(draft.minutes)) errors.minutes = 'Ingresa minutos entre 0 y 59.';
    for (const key of ['startTime', 'endTime'] as const) if (!validLeaveTime(draft[key])) errors[key] = 'Ingresa una hora válida.';
    if (!errors.startTime && !errors.endTime && draft.endTime <= draft.startTime) errors.endTime = 'Debe ser posterior a la hora de inicio.';
    if (!isCalendarDate(draft.recoveryDate)) errors.recoveryDate = 'Ingresa una fecha válida.';
  }
  return errors;
}
