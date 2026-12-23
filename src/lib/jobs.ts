import { supabase } from './supabase';
import { lineasDesdeExtraccion, reemplazarJobLines } from './jobLines';

export type OrigenSolicitud = 'archivo' | 'texto_pegado' | 'imagen_pegada';

export type JobStatus =
  | 'nueva_solicitud' | 'extraccion' | 'extraccion_completada' | 'revision_datos'
  | 'matching' | 'matching_completado' | 'validacion' | 'generacion'
  | 'completado' | 'completada' | 'pdf_generado' | 'error'
  | 'procesando' | 'en_revision' | 'enviado_validacion';

export interface Job {
  id: string;
  referencia: string;
  cliente: string | null;
  status: JobStatus;
  total_lineas: number;
  progreso: number;
  payload: any;
  error: string | null;
  created_at: string;
  updated_at: string;
  sf_opportunity_id?: string | null;
  sf_quote_id?: string | null;
  sf_sent_at?: string | null;
  no_cliente?: string | null;
  grupo?: string | null;
  precio_seleccionado?: 'grupo' | 'lista';
  owner_id?: string | null;
  nombre_proyecto?: string | null;
  owner?: { id: string; full_name: string | null; email: string } | null;
  extraccion_original?: any[] | null;
  origen_solicitud?: OrigenSolicitud | null;
  texto_original?: string | null;
  sf_sync_pendiente?: boolean;
  /** Copia de la cuenta de Salesforce elegida al capturar la cotización (la usa el PDF). */
  cuenta_sf?: Record<string, unknown> | null;
  /** Transporte de la cotización (texto libre; sale en el PDF). */
  transporte?: string | null;
  /** Orden de compra del cliente (texto libre; sale en el PDF). */
  orden_compra?: string | null;
  /** Primera vez que se generó el PDF. Con valor, el cliente ya no se puede cambiar. */
  pdf_generado_at?: string | null;
  moneda?: string | null;
  tipo_cambio?: number | null;
  tc_fuente?: string | null;
  tc_fecha?: string | null;
  tc_fijado_at?: string | null;
  reabierta_at?: string | null;
  jde_order_status?: 'enviando' | 'enviado' | 'error' | 'incierto' | null;
  jde_order_number?: string | null;
  jde_order_ambiente?: 'mock' | 'pruebas' | 'produccion' | null;
  jde_order_sent_at?: string | null;
  jde_historial?: {
    fecha: string; ambiente: string; usuario: string | null; estado: string;
    numero: string | null; orden_anterior: string | null; partidas: number; total: number;
  }[] | null;
}

export async function reassignJobOwner(jobId: string, ownerId: string): Promise<boolean> {
  const { error } = await supabase
    .from('jobs')
    .update({ owner_id: ownerId, updated_at: new Date().toISOString() })
    .eq('id', jobId);
  if (error) {
    console.error('[jobs] reassignJobOwner error:', error);
    return false;
  }
  return true;
}

export async function createJob(referencia: string, cliente: string, nombreProyecto?: string): Promise<Job | null> {
  const { data, error } = await supabase
    .from('jobs')
    .insert({ referencia, cliente, status: 'nueva_solicitud', nombre_proyecto: nombreProyecto || null })
    .select()
    .single();

  if (error) {
    console.error('[jobs] createJob error:', error);
    return null;
  }
  return data as Job;
}

export async function updateJobPayload(
  referencia: string,
  payload: any,
  totalLineas: number
): Promise<void> {
  const { error } = await supabase
    .from('jobs')
    .update({
      payload,
      total_lineas: totalLineas,
      status: 'en_revision',
      updated_at: new Date().toISOString(),
    })
    .eq('referencia', referencia);

  if (error) console.error('[jobs] updateJobPayload error:', error);
}

export async function updateJobStatus(
  referencia: string,
  status: JobStatus,
  extra?: { error?: string; payload?: any }
): Promise<void> {
  const update: Record<string, any> = {
    status,
    updated_at: new Date().toISOString(),
  };
  if (extra?.error) update.error = extra.error;
  if (extra?.payload !== undefined) update.payload = extra.payload;

  const { error } = await supabase
    .from('jobs')
    .update(update)
    .eq('referencia', referencia);

  if (error) console.error('[jobs] updateJobStatus error:', error);
}

export async function updateJobPayloadDebounced(
  referencia: string,
  payload: any,
  totalLineas: number
): Promise<void> {
  const { error } = await supabase
    .from('jobs')
    .update({
      payload,
      total_lineas: totalLineas,
      updated_at: new Date().toISOString(),
    })
    .eq('referencia', referencia);

  if (error) console.error('[jobs] updateJobPayloadDebounced error:', error);
}

export async function fetchRecentJobs(limit = 10): Promise<Job[]> {
  const { data, error } = await supabase
    .from('jobs')
    .select('*, owner:user_profiles!jobs_owner_id_fkey(id, full_name, email)')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('[jobs] fetchRecentJobs error:', error);
    return [];
  }
  return (data as Job[]) || [];
}

export async function updateJobProgreso(referencia: string, progreso: number): Promise<void> {
  const { error } = await supabase
    .from('jobs')
    .update({ progreso, updated_at: new Date().toISOString() })
    .eq('referencia', referencia);
  if (error) console.error('[jobs] updateJobProgreso error:', error);
}

export async function getJobByReferencia(referencia: string): Promise<Job | null> {
  const { data, error } = await supabase
    .from('jobs')
    .select('*')
    .eq('referencia', referencia)
    .single();

  if (error) return null;
  return data as Job;
}

export async function countJobs(): Promise<number> {
  const { count } = await supabase
    .from('jobs')
    .select('id', { count: 'exact', head: true });
  return count ?? 0;
}

export async function countJobsByStatus(statuses: string[]): Promise<number> {
  const { count } = await supabase
    .from('jobs')
    .select('id', { count: 'exact', head: true })
    .in('status', statuses);
  return count ?? 0;
}

export async function markJobSentToSalesforce(
  referencia: string,
  sfOpportunityId: string,
  sfQuoteId?: string
): Promise<void> {
  const { error } = await supabase
    .from('jobs')
    .update({
      sf_opportunity_id: sfOpportunityId,
      sf_quote_id: sfQuoteId || null,
      sf_sent_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('referencia', referencia);
  if (error) console.error('[jobs] markJobSentToSalesforce error:', error);
}

export async function reopenJobForEdit(referencia: string): Promise<void> {
  const { data: job } = await supabase
    .from('jobs')
    .select('veces_editada')
    .eq('referencia', referencia)
    .single();

  const currentCount = (job as any)?.veces_editada ?? 0;

  const { error } = await supabase
    .from('jobs')
    .update({
      status: 'validacion',
      reabierta_at: new Date().toISOString(),
      veces_editada: currentCount + 1,
      updated_at: new Date().toISOString(),
    })
    .eq('referencia', referencia);
  if (error) console.error('[jobs] reopenJobForEdit error:', error);
}

export async function saveExtraccionOriginal(jobId: string, rows: Record<string, any>[]): Promise<void> {
  const clean = rows.map((r) => {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(r || {})) {
      if (!k.startsWith('_')) out[k] = v;
    }
    return out;
  });
  const { error } = await supabase
    .from('jobs')
    .update({ extraccion_original: clean })
    .eq('id', jobId);
  if (error) console.error('[jobs] saveExtraccionOriginal error:', error);
}

export async function guardarOrigenSolicitud(filtro: { id: string } | { referencia: string }, origen: OrigenSolicitud, textoOriginal?: string | null): Promise<void> {
  const columna = 'id' in filtro ? 'id' : 'referencia';
  const valor = 'id' in filtro ? filtro.id : filtro.referencia;
  const { error } = await supabase.from('jobs')
    .update({ origen_solicitud: origen, texto_original: textoOriginal ?? null })
    .eq(columna, valor);
  if (error) console.error('[jobs] guardarOrigenSolicitud error:', error);
}

/** Etapas en las que la cotización todavía no pasa por matching: su lectura se puede reemplazar. */
const ETAPAS_ANTES_DE_MATCHING: JobStatus[] = ['nueva_solicitud', 'extraccion', 'extraccion_completada', 'revision_datos'];

/**
 * El ejecutivo quitó el archivo (o el texto) y procesó otro en la misma cotización:
 * la lectura nueva reemplaza a la anterior (líneas, renglones guardados, solicitud original y origen).
 * No hace nada si la cotización ya pasó por matching. Devuelve true solo si todo se guardó.
 */
export async function reemplazarExtraccion(
  jobId: string,
  rows: Record<string, any>[],
  origen?: { origen: OrigenSolicitud; textoOriginal: string | null }
): Promise<boolean> {
  const { data: job, error: errorJob } = await supabase
    .from('jobs')
    .select('status')
    .eq('id', jobId)
    .maybeSingle();
  if (errorJob || !job) {
    console.error('[jobs] reemplazarExtraccion: no se pudo leer la cotización:', errorJob);
    return false;
  }
  if (!ETAPAS_ANTES_DE_MATCHING.includes(job.status as JobStatus)) {
    console.warn('[jobs] reemplazarExtraccion: la cotización ya pasó por matching, no se reemplaza. Estatus:', job.status);
    return false;
  }

  const lineasOk = await reemplazarJobLines(jobId, lineasDesdeExtraccion(jobId, rows));

  // Mismo formato que al crear la cotización: los renglones tal como se leyeron
  const { error: errorPayload } = await supabase
    .from('jobs')
    .update({ payload: rows, total_lineas: rows.length, updated_at: new Date().toISOString() })
    .eq('id', jobId);
  if (errorPayload) console.error('[jobs] reemplazarExtraccion payload error:', errorPayload);

  await saveExtraccionOriginal(jobId, rows);
  if (origen) await guardarOrigenSolicitud({ id: jobId }, origen.origen, origen.textoOriginal);

  return lineasOk && !errorPayload;
}

/**
 * Cliente y proyecto definitivos al dar clic en «Revisar Extracción».
 * La cotización se crea en cuanto hay lectura, cliente y proyecto; si el ejecutivo cargó primero
 * el archivo y escribió después, quedó guardada con la primera letra que tecleó.
 */
export async function guardarClienteYProyecto(referencia: string, cliente: string, nombreProyecto: string): Promise<void> {
  const cambios: Record<string, any> = { updated_at: new Date().toISOString() };
  if (cliente.trim()) cambios.cliente = cliente.trim();
  if (nombreProyecto.trim()) cambios.nombre_proyecto = nombreProyecto.trim();
  if (!cambios.cliente && !cambios.nombre_proyecto) return;
  const { error } = await supabase
    .from('jobs')
    .update(cambios)
    .eq('referencia', referencia);
  if (error) console.error('[jobs] guardarClienteYProyecto error:', error);
}

export async function deleteJobCascade(jobId: string): Promise<boolean> {
  const { error: linesErr } = await supabase
    .from('job_lines')
    .delete()
    .eq('job_id', jobId);
  if (linesErr) {
    console.error('[jobs] deleteJobCascade job_lines error:', linesErr);
    return false;
  }

  const { error: jobErr } = await supabase
    .from('jobs')
    .delete()
    .eq('id', jobId);
  if (jobErr) {
    console.error('[jobs] deleteJobCascade jobs error:', jobErr);
    return false;
  }

  return true;
}
