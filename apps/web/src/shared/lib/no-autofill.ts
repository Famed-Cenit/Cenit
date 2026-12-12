/**
 * Atributos para un campo de texto de Cenit: que el navegador no ofrezca encima contactos, direcciones ni historial.
 * Safari no respeta `autocomplete="off"` y adivina por la etiqueta y el texto de ejemplo («nombre», «correo»…);
 * desiste cuando el atributo `name` contiene «search». No usar en el inicio de sesión, donde sirve el gestor de claves.
 */
export const noAutofill = (field: string) => ({ name: `cenit-${field}-search`, autoComplete: 'off', 'data-1p-ignore': true, 'data-lpignore': 'true' }) as const;
