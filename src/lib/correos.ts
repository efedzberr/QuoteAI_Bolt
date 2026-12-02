const FORMATO_CORREO = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;

/** Separa una lista de correos por coma; regresa null si alguno no tiene formato algo@dominio.ext. */
export function separarCorreos(texto: string): string[] | null {
  const correos = texto.split(',').map(c => c.trim()).filter(Boolean);
  return correos.every(c => FORMATO_CORREO.test(c)) ? correos : null;
}
