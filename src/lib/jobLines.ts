import { supabase } from './supabase';

export interface JobLine {
  id: string;
  job_id: string;
  line_index: number;
  codigo_original: string | null;
  descripcion_original: string | null;
  unidad_original: string | null;
  cantidad: number | null;
  producto_codigo: string | null;
  producto_descripcion: string | null;
  unidad_medida: string | null;
  precio_unitario: number | null;
  confianza: number | null;
  origen: 'auto' | 'manual' | 'producto_nuevo' | 'sin_match';
  estado: 'pendiente' | 'aprobada' | 'ignorada';
  requiere_revision: boolean;
  total_linea: number | null;
  notas: string | null;
  comentario?: string | null;
  precio_lista?: number | null;
  precio_grupo?: number | null;
  descuento_pct?: number | null;
  inventario_total?: number | null;
  inventario_almacenes?: { almacen_id: string; almacen_nombre: string; cantidad: number }[] | null;
  unidad_no_encontrada?: boolean | null;
  cantidad_original?: number | null;
  conv_factor?: number | null;
  conv_unidad_cliente?: string | null;
  created_at: string;
  updated_at: string;
}

export type JobLineInsert = Omit<JobLine, 'id' | 'created_at' | 'updated_at'>;
export type JobLineUpsertFields = Partial<Omit<JobLine, 'id' | 'job_id' | 'line_index' | 'created_at' | 'updated_at'>>;

const BATCH_SIZE = 200;

export async function createJobLines(jobId: string, lines: JobLineInsert[]): Promise<void> {
  for (let i = 0; i < lines.length; i += BATCH_SIZE) {
    const batch = lines.slice(i, i + BATCH_SIZE);
    const { error } = await supabase
      .from('job_lines')
      .insert(batch);
    if (error) {
      console.error('[jobLines] createJobLines batch error:', error);
    }
  }
}

/** Líneas iniciales (todavía sin producto) de una lectura recién extraída: una por renglón, en el mismo orden. */
export function lineasDesdeExtraccion(jobId: string, rows: Record<string, any>[]): JobLineInsert[] {
  return rows.map((row, i) => ({
    job_id: jobId,
    line_index: i,
    codigo_original: row.Codigo || row.codigo || null,
    descripcion_original: row.Descripcion || row.descripcion || row.original_text || null,
    unidad_original: row.Unid || row.unidad || null,
    cantidad: parseFloat(row.Cant || row.cantidad || '1') || 1,
    producto_codigo: null,
    producto_descripcion: null,
    unidad_medida: null,
    precio_unitario: null,
    confianza: null,
    origen: 'auto' as const,
    estado: 'pendiente' as const,
    requiere_revision: false,
    total_linea: null,
    notas: null,
  }));
}

/**
 * Reemplaza TODAS las líneas de una cotización por las de una lectura nueva.
 * Solo para cotizaciones que no han pasado por matching: quien la llama lo valida antes.
 */
export async function reemplazarJobLines(jobId: string, lines: JobLineInsert[]): Promise<boolean> {
  const { error } = await supabase
    .from('job_lines')
    .delete()
    .eq('job_id', jobId);
  if (error) {
    console.error('[jobLines] reemplazarJobLines delete error:', error);
    return false;
  }

  let ok = true;
  for (let i = 0; i < lines.length; i += BATCH_SIZE) {
    const batch = lines.slice(i, i + BATCH_SIZE);
    // upsert y no insert: si alguna línea anterior no se pudo borrar, se sobrescribe en lugar de fallar
    const { error: errorLote } = await supabase
      .from('job_lines')
      .upsert(batch, { onConflict: 'job_id,line_index' });
    if (errorLote) {
      console.error('[jobLines] reemplazarJobLines batch error:', errorLote);
      ok = false;
    }
  }
  return ok;
}

export async function upsertJobLine(
  jobId: string,
  lineIndex: number,
  fields: JobLineUpsertFields
): Promise<void> {
  const { error } = await supabase
    .from('job_lines')
    .upsert(
      {
        job_id: jobId,
        line_index: lineIndex,
        ...fields,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'job_id,line_index' }
    );
  if (error) console.error('[jobLines] upsertJobLine error:', error);
}

export async function bulkUpsertJobLines(jobId: string, lines: Array<{ line_index: number } & JobLineUpsertFields>): Promise<void> {
  const rows = lines.map((l) => ({
    job_id: jobId,
    ...l,
    updated_at: new Date().toISOString(),
  }));

  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);
    const { error } = await supabase
      .from('job_lines')
      .upsert(batch, { onConflict: 'job_id,line_index' });
    if (error) {
      console.error('[jobLines] bulkUpsertJobLines batch error:', error);
    }
  }
}

export async function deleteJobLine(jobId: string, lineIndex: number): Promise<void> {
  const { error } = await supabase
    .from('job_lines')
    .delete()
    .eq('job_id', jobId)
    .eq('line_index', lineIndex);
  if (error) console.error('[jobLines] deleteJobLine error:', error);
}

export async function fetchJobLines(jobId: string): Promise<JobLine[]> {
  const { data, error } = await supabase
    .from('job_lines')
    .select('*')
    .eq('job_id', jobId)
    .order('line_index', { ascending: true });

  if (error) {
    console.error('[jobLines] fetchJobLines error:', error);
    return [];
  }
  return (data as JobLine[]) || [];
}

export interface JobLineVersionMeta {
  line_index: number;
  codigo_original: string | null;
  descripcion_original: string | null;
  unidad_original: string | null;
  cantidad: number | null;
  ia_producto_codigo: string | null;
  ia_producto_descripcion: string | null;
  ia_unidad_medida: string | null;
  ia_precio_unitario: number | null;
  ia_confianza: number | null;
  ia_metodo: string | null;
  ia_capturado_at: string | null;
  unidad_medida: string | null;
  unidad_no_encontrada: boolean | null;
  cantidad_original: number | null;
  conv_factor: number | null;
  conv_unidad_cliente: string | null;
  unidad_cliente_codigo: string | null;
  motivo_eliminacion_id: number | null;
  comentario_eliminacion: string | null;
  eliminada_at: string | null;
}

export async function fetchJobLineVersionMeta(jobId: string): Promise<JobLineVersionMeta[]> {
  const { data, error } = await supabase
    .from('job_lines')
    .select('line_index, codigo_original, descripcion_original, unidad_original, cantidad, ia_producto_codigo, ia_producto_descripcion, ia_unidad_medida, ia_precio_unitario, ia_confianza, ia_metodo, ia_capturado_at, unidad_medida, unidad_no_encontrada, cantidad_original, conv_factor, conv_unidad_cliente, unidad_cliente_codigo, motivo_eliminacion_id, comentario_eliminacion, eliminada_at')
    .eq('job_id', jobId)
    .order('line_index', { ascending: true });
  if (error) {
    console.error('[jobLines] fetchJobLineVersionMeta error:', error);
    return [];
  }
  return (data as JobLineVersionMeta[]) || [];
}

export interface MotivoEliminacion { id: number; codigo: string; nombre: string; descripcion: string | null; }

export async function fetchMotivosEliminacion(): Promise<MotivoEliminacion[]> {
  const { data, error } = await supabase
    .from('motivos_eliminacion')
    .select('id, codigo, nombre, descripcion')
    .eq('activo', true)
    .order('orden', { ascending: true });
  if (error) { console.error('[jobLines] fetchMotivosEliminacion error:', error); return []; }
  return (data as MotivoEliminacion[]) || [];
}

export async function getMaxLineIndex(jobId: string): Promise<number> {
  const { data, error } = await supabase
    .from('job_lines')
    .select('line_index')
    .eq('job_id', jobId)
    .order('line_index', { ascending: false })
    .limit(1);

  if (error || !data || data.length === 0) return -1;
  return data[0].line_index;
}

export async function updateJobLinesCampos(
  jobId: string,
  lineIndexes: number[],
  fields: Record<string, any> // incluye motivo_eliminacion_id / comentario_eliminacion, que no están en el tipo JobLine
): Promise<boolean> {
  let ok = true;
  for (let i = 0; i < lineIndexes.length; i += 200) {
    const lote = lineIndexes.slice(i, i + 200);
    const { error } = await supabase
      .from('job_lines')
      .update({ ...fields, updated_at: new Date().toISOString() })
      .eq('job_id', jobId)
      .in('line_index', lote);
    if (error) {
      console.error('[jobLines] updateJobLinesCampos error:', error);
      ok = false;
    }
  }
  return ok;
}

export interface JobLineStat {
  productos: number;
  reconocidos: number;
  total: number;
  confianza: number;
}

export interface GlobalLineStats {
  totalLineas: number;
  totalValor: number;
  reconocidos: number;
  confianzaAlta: number;
  confianzaMedia: number;
  confianzaBaja: number;
  confianzaPromedio: number;
}

export interface JobLineStatsResult {
  perJob: Record<string, JobLineStat>;
  global: GlobalLineStats;
}

async function fetchSingleJobStats(jobId: string): Promise<JobLineStat> {
  const { data, error } = await supabase
    .from('job_lines')
    .select('producto_codigo, total_linea, confianza')
    .eq('job_id', jobId);

  if (error) {
    console.error('[jobLines] fetchSingleJobStats error:', error);
    return { productos: 0, reconocidos: 0, total: 0, confianza: 0 };
  }

  const rows = data || [];
  const productos = rows.length;
  let reconocidos = 0;
  let total = 0;
  let confianzaSum = 0;
  let confianzaCount = 0;

  for (const row of rows) {
    if (row.producto_codigo !== null && row.producto_codigo !== undefined) reconocidos++;
    total += row.total_linea || 0;
    if (row.confianza !== null && row.confianza !== undefined) {
      confianzaSum += row.confianza;
      confianzaCount++;
    }
  }

  reconocidos = Math.min(reconocidos, productos);

  return {
    productos,
    reconocidos,
    total,
    confianza: confianzaCount > 0 ? Math.round((confianzaSum / confianzaCount) * 100) : 0,
  };
}

export async function fetchJobLineStats(jobIds: string[]): Promise<JobLineStatsResult> {
  const empty: JobLineStatsResult = {
    perJob: {},
    global: { totalLineas: 0, totalValor: 0, reconocidos: 0, confianzaAlta: 0, confianzaMedia: 0, confianzaBaja: 0, confianzaPromedio: 0 },
  };
  if (jobIds.length === 0) return empty;

  const results = await Promise.all(jobIds.map((id) => fetchSingleJobStats(id).then((stat) => ({ id, stat }))));

  const grouped: Record<string, JobLineStat> = {};
  let totalLineas = 0;
  let totalValor = 0;
  let reconocidos = 0;
  let confianzaAlta = 0;
  let confianzaMedia = 0;
  let confianzaBaja = 0;
  let confianzaWeightedSum = 0;

  for (const { id, stat } of results) {
    grouped[id] = stat;
    totalLineas += stat.productos;
    totalValor += stat.total;
    reconocidos += stat.reconocidos;
    confianzaWeightedSum += stat.confianza * stat.productos;

    if (stat.confianza >= 90) confianzaAlta += stat.productos;
    else if (stat.confianza >= 70) confianzaMedia += stat.productos;
    else if (stat.productos > 0) confianzaBaja += stat.productos;
  }

  return {
    perJob: grouped,
    global: {
      totalLineas,
      totalValor,
      reconocidos,
      confianzaAlta,
      confianzaMedia,
      confianzaBaja,
      confianzaPromedio: totalLineas > 0 ? Math.round((confianzaWeightedSum / totalLineas) * 10) / 10 : 0,
    },
  };
}
