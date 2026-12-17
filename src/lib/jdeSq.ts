import { supabase } from './supabase';

const RAILWAY_JDE_SQ_URL = 'https://quoteai-production.up.railway.app/jde/sales-order';
const RAILWAY_JDE_CORREO_URL = 'https://quoteai-production.up.railway.app/jde/productos-pendientes/correo';

export type EstadoSqJde =
  | 'vista_previa' | 'enviado' | 'error' | 'incierto' | 'validacion' | 'requisitos'
  | 'productos_pendientes' | 'ya_enviada' | 'requiere_confirmacion' | 'en_proceso'
  | 'configuracion' | 'no_encontrada' | 'salesforce' | 'no_autenticado' | 'sin_permiso'
  | 'sin_pendientes' | 'error_interno' | 'sin_respuesta';

export interface ProductoPendienteJde {
  partida: number;
  codigo: string;
  descripcion: string;
  marca: string | null;
  unidad: string | null;
  cantidad: number | null;
  precioUnitario: number | null;
  importe: number | null;
  cargadoAMano: boolean;
  motivo: string;
}

export interface ResumenSqJde {
  cliente: string;
  noCliente: number | null;
  partidas: number;
  total: number;
  moneda: string;
  almacen: string | null;
  instrumentoPago: string | null;
  nuevaSq: boolean;
  ordenAnterior: string | null;
}

export interface UltimoCorreoCompras {
  fecha: string;
  usuario: string | null;
  para: string[];
  productos: number;
}

export interface RespuestaJde {
  success: boolean;
  estado: EstadoSqJde;
  httpStatus: number;
  message?: string | null;
  errores?: string[];
  advertencias?: string[];
  /** Campos del encabezado que el administrador fijó en Ajustes (pruebas): se mandan tal cual en todas las SQ. */
  valoresFijos?: string[];
  ambiente?: 'mock' | 'pruebas' | 'produccion';
  simulado?: boolean;
  resumen?: ResumenSqJde;
  productosPendientes?: ProductoPendienteJde[];
  correoCompras?: { sugerido?: string | null; ultimo?: UltimoCorreoCompras | null };
  jdeOrderNumber?: string | null;
  jdeOrderSentAt?: string | null;
  ordenAnterior?: string | null;
  para?: string[];
  productos?: number;
}

/**
 * Número de la SQ vigente de la cotización, o null si no tiene.
 * No cuenta la SQ de una versión anterior: si la cotización se reabrió para editar después de crear su SQ,
 * no hay SQ vigente hasta que se cree la nueva.
 */
export function sqVigente(job: {
  jde_order_status?: string | null; jde_order_number?: string | null;
  jde_order_sent_at?: string | null; reabierta_at?: string | null;
} | null | undefined): string | null {
  if (!job || job.jde_order_status !== 'enviado' || !job.jde_order_number) return null;
  if (job.reabierta_at && job.jde_order_sent_at && new Date(job.reabierta_at) > new Date(job.jde_order_sent_at)) return null;
  return String(job.jde_order_number);
}

/** Referencias con una SQ creándose en esta pestaña (evita doble clic aunque el componente se vuelva a montar). */
export const sqJdeEnCurso = new Set<string>();

/** Llama a Railway con la sesión del usuario. NUNCA lanza: los errores regresan como estado. */
async function llamarJde(url: string, body: Record<string, unknown>): Promise<RespuestaJde> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    return { success: false, estado: 'no_autenticado', httpStatus: 401, message: 'Tu sesión expiró. Vuelve a iniciar sesión.' };
  }
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify(body),
    });
    let data: Record<string, unknown> | null = null;
    try { data = await resp.json(); } catch { data = null; }
    if (!data || typeof data.estado !== 'string') {
      return { success: false, estado: 'sin_respuesta', httpStatus: resp.status, message: `El servicio respondió HTTP ${resp.status} sin el formato esperado.` };
    }
    return { ...(data as unknown as RespuestaJde), success: data.success === true, httpStatus: resp.status };
  } catch (e) {
    return { success: false, estado: 'sin_respuesta', httpStatus: 0, message: (e as Error)?.message || 'Sin conexión con el servicio.' };
  }
}

/** Revisa todo SIN enviar nada (requisitos, productos, datos de la orden). Es el primer paso de cada clic. */
export function revisarSqJde(referencia: string): Promise<RespuestaJde> {
  return llamarJde(RAILWAY_JDE_SQ_URL, { referencia, dryRun: true });
}

/** Crea la SQ en JD Edwards. confirmarNuevaSq = true solo cuando la revisión regresó resumen.nuevaSq. */
export function crearSqJde(referencia: string, confirmarNuevaSq: boolean): Promise<RespuestaJde> {
  return llamarJde(RAILWAY_JDE_SQ_URL, { referencia, confirmarNuevaSq });
}

/** Manda a Compras el correo con los productos que faltan dar de alta en JD Edwards. */
export function enviarCorreoComprasJde(referencia: string, para: string): Promise<RespuestaJde> {
  return llamarJde(RAILWAY_JDE_CORREO_URL, { referencia, para });
}
