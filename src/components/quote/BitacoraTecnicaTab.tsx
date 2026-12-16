import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Braces, Check, Copy, Loader2, RefreshCw, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { getJobByReferencia } from '../../lib/jobs';

interface Props {
  referencia: string;
}

type Resultado = 'exito' | 'aviso' | 'rechazo' | 'error' | 'incierto';

interface BloqueJson {
  titulo: string;
  data: unknown;
}

interface Renglon {
  clave: string;
  fecha: string;
  sistema: 'Salesforce' | 'JD Edwards';
  accion: string;
  usuario: string;
  resultado: Resultado;
  identificador: string;
  http: number | null;
  mensaje: string;
  /** Vacío = ese registro no guardó JSON (envíos anteriores a la bitácora). */
  bloques: BloqueJson[];
}

const ETIQUETA_RESULTADO: Record<Resultado, { texto: string; clase: string }> = {
  exito: { texto: 'Éxito', clase: 'bg-[#DEF5E5] text-[#2E844A]' },
  aviso: { texto: 'Éxito con aviso', clase: 'bg-[#FEF1DC] text-[#8C4B02]' },
  rechazo: { texto: 'Rechazado', clase: 'bg-[#FEF1DC] text-[#8C4B02]' },
  incierto: { texto: 'Sin confirmar', clase: 'bg-[#FEF1DC] text-[#8C4B02]' },
  error: { texto: 'Error', clase: 'bg-[#FEDED7] text-[#BA0517]' },
};

const pad = (n: number) => String(n).padStart(2, '0');

function fechaHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso || '—';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const tieneDato = (v: unknown) => v !== null && v !== undefined && !(typeof v === 'object' && Object.keys(v as object).length === 0);

function bloques(...pares: [string, unknown][]): BloqueJson[] {
  return pares.filter(([, data]) => tieneDato(data)).map(([titulo, data]) => ({ titulo, data }));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fila = Record<string, any>;

function renglonSalesforce(f: Fila): Renglon {
  const soloPdf = f.fase === 'pdf' && !tieneDato(f.payload_enviado) && !tieneDato(f.respuesta_sf);
  const accion = soloPdf
    ? 'Actualizar PDF'
    : `${f.operacion === 'actualizar' ? 'Actualizar oportunidad' : 'Crear oportunidad'} (${f.origen === 'automatico' ? 'automático' : 'manual'})`;
  const resultado: Resultado = f.resultado === 'exito' ? 'exito' : f.resultado === 'exito_con_aviso' ? 'aviso' : 'error';
  const ids = [f.sf_opportunity_id ? `Opp ${f.sf_opportunity_id}` : '', f.sf_quote_id ? `Quote ${f.sf_quote_id}` : ''].filter(Boolean);
  return {
    clave: `sf-${f.id}`,
    fecha: f.created_at,
    sistema: 'Salesforce',
    accion,
    usuario: f.usuario_email || '—',
    resultado,
    identificador: ids.join(' · '),
    http: f.http_status ?? null,
    mensaje: f.mensaje || (f.fase && resultado === 'error' ? `Falló en la fase «${f.fase}».` : ''),
    bloques: bloques(['Enviado a Salesforce', f.payload_enviado], ['Respuesta de Salesforce', f.respuesta_sf]),
  };
}

const ACCION_JDE: Record<string, string> = {
  crear_sq: 'Crear SQ',
  revision: 'Revisión previa',
  correo_compras: 'Correo a Compras',
};

function renglonJde(f: Fila): Renglon {
  const resultado: Resultado = (['exito', 'rechazo', 'error', 'incierto'] as const).includes(f.resultado) ? f.resultado : 'error';
  const simulada = f.ambiente === 'mock' && f.accion !== 'correo_compras';
  return {
    clave: `jde-${f.id}`,
    fecha: f.created_at,
    sistema: 'JD Edwards',
    accion: `${ACCION_JDE[f.accion] || f.accion}${simulada ? ' (simulada)' : ''}`,
    usuario: f.usuario_email || '—',
    resultado,
    identificador: f.jde_order_number ? `SQ ${f.jde_order_number}` : '',
    http: f.http_status ?? null,
    mensaje: f.mensaje || (f.estado ? `Estado: ${f.estado}` : ''),
    bloques: bloques(
      [f.accion === 'correo_compras' ? 'Enviado al servicio de correo' : 'Enviado a JD Edwards', f.payload_enviado],
      [f.accion === 'correo_compras' ? 'Respuesta del servicio de correo' : 'Respuesta de JD Edwards', f.respuesta_jde],
      ['Detalle del servicio (Railway)', f.detalle],
    ),
  };
}

/** Envíos a JD Edwards anteriores a la bitácora: solo existe el resumen guardado en la cotización. */
function renglonHistorial(h: Fila, i: number): Renglon {
  const resultado: Resultado = h.estado === 'enviado' ? 'exito' : h.estado === 'incierto' ? 'incierto' : 'error';
  return {
    clave: `hist-${i}-${h.fecha}`,
    fecha: h.fecha,
    sistema: 'JD Edwards',
    accion: `Crear SQ${h.ambiente === 'mock' ? ' (simulada)' : ''}`,
    usuario: h.usuario || '—',
    resultado,
    identificador: h.numero ? `SQ ${h.numero}` : '',
    http: typeof h.http_status === 'number' ? h.http_status : null,
    mensaje: h.mensaje || '',
    bloques: [],
  };
}

function ModalJson({ renglon, onClose }: { renglon: Renglon; onClose: () => void }) {
  const [copiado, setCopiado] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const copiar = async (titulo: string, data: unknown) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setCopiado(titulo);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopiado(null), 1500);
    } catch {
      setCopiado(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl mx-4 max-h-[88vh] flex flex-col" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#E5E5E5]">
          <div className="min-w-0">
            <h3 className="text-[#181818]" style={{ fontSize: 16, fontWeight: 700 }}>{renglon.sistema} · {renglon.accion}</h3>
            <p className="text-[#747474] mt-0.5" style={{ fontSize: 12 }}>
              {fechaHora(renglon.fecha)} · {renglon.usuario} · {ETIQUETA_RESULTADO[renglon.resultado].texto}{renglon.http ? ` · HTTP ${renglon.http}` : ''}
            </p>
            {renglon.mensaje && <p className="text-[#444] mt-2" style={{ fontSize: 13, lineHeight: 1.5 }}>{renglon.mensaje}</p>}
          </div>
          <button onClick={onClose} className="text-[#747474] hover:text-[#181818] flex-shrink-0" aria-label="Cerrar"><X className="w-5 h-5" /></button>
        </div>
        <div className="px-6 py-4 overflow-y-auto space-y-4">
          {renglon.bloques.map((b) => (
            <section key={b.titulo}>
              <div className="flex items-center justify-between mb-1.5">
                <p className="uppercase text-[#747474]" style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.08em' }}>{b.titulo}</p>
                <button
                  onClick={() => copiar(b.titulo, b.data)}
                  className="inline-flex items-center gap-1.5 text-[#0176D3] hover:text-[#032D60]"
                  style={{ fontSize: 12, fontWeight: 600 }}
                >
                  {copiado === b.titulo ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiado === b.titulo ? 'Copiado' : 'Copiar'}
                </button>
              </div>
              <pre className="bg-[#0B1F33] text-[#E6EDF3] rounded-lg p-4 overflow-auto max-h-[46vh] font-mono" style={{ fontSize: 12, lineHeight: 1.5 }}>
                {JSON.stringify(b.data, null, 2)}
              </pre>
            </section>
          ))}
        </div>
        <div className="px-6 py-3 border-t border-[#E5E5E5] flex justify-end">
          <button onClick={onClose} className="px-5 py-2 rounded-lg bg-[#0176D3] text-white hover:bg-[#032D60] transition-colors" style={{ fontSize: 13, fontWeight: 600 }}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}

/** Bitácora técnica de la cotización (solo administradores): cada envío a Salesforce y a JD Edwards, con su JSON. */
export default function BitacoraTecnicaTab({ referencia }: Props) {
  const [renglones, setRenglones] = useState<Renglon[]>([]);
  const [cargando, setCargando] = useState(true);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [abierto, setAbierto] = useState<Renglon | null>(null);
  const montado = useRef(true);
  useEffect(() => { montado.current = true; return () => { montado.current = false; }; }, []);

  const cargar = useCallback(async () => {
    setCargando(true);
    const problemas: string[] = [];
    const [sf, jde, job] = await Promise.all([
      supabase.from('sf_envios_log').select('*').eq('referencia', referencia).order('created_at', { ascending: false }).limit(300),
      supabase.from('jde_envios_log').select('*').eq('referencia', referencia).order('created_at', { ascending: false }).limit(300),
      getJobByReferencia(referencia),
    ]);
    if (!montado.current) return;
    if (sf.error) problemas.push(`No se pudo leer el Monitor Salesforce: ${sf.error.message}`);
    if (jde.error) problemas.push(`No se pudo leer la bitácora de JD Edwards: ${jde.error.message}`);

    const filasJde = (jde.data || []) as Fila[];
    const lista: Renglon[] = [
      ...((sf.data || []) as Fila[]).map(renglonSalesforce),
      ...filasJde.map(renglonJde),
    ];
    // Envíos a JD Edwards anteriores a la bitácora: se muestran con el resumen del historial, sin JSON.
    const primeraSq = filasJde.filter((f) => f.accion === 'crear_sq').map((f) => new Date(f.created_at).getTime()).sort((a, b) => a - b)[0];
    const historial = Array.isArray(job?.jde_historial) ? (job?.jde_historial as Fila[]) : [];
    historial.forEach((h, i) => {
      const t = new Date(h.fecha).getTime();
      if (Number.isNaN(t)) return;
      if (primeraSq === undefined || t < primeraSq - 60000) lista.push(renglonHistorial(h, i));
    });

    lista.sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
    setRenglones(lista);
    setAvisos(problemas);
    setCargando(false);
  }, [referencia]);

  useEffect(() => { void cargar(); }, [cargar]);

  const th = 'text-left uppercase text-[#747474] px-3 py-2.5 whitespace-nowrap';
  const td = 'px-3 py-2.5 align-top text-[#181818]';

  return (
    <div className="flex-1 pt-5 bg-[#F3F3F3] pb-8">
      <div className="max-w-[1480px] mx-auto px-7">
        <div className="flex items-center justify-between gap-4 mb-3">
          <div>
            <h2 className="text-[#181818]" style={{ fontSize: 16, fontWeight: 700 }}>Bitácora técnica</h2>
            <p className="text-[#747474]" style={{ fontSize: 12 }}>
              Cada envío de esta cotización a Salesforce y a JD Edwards, del más reciente al más antiguo. Solo la ven los administradores.
            </p>
          </div>
          <button
            onClick={() => void cargar()}
            disabled={cargando}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E5E5E5] bg-white text-[#444444] hover:border-[#0176D3] hover:text-[#0176D3] transition-colors disabled:opacity-60"
            style={{ fontSize: 12, fontWeight: 600 }}
          >
            {cargando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            Actualizar
          </button>
        </div>

        {avisos.map((a) => (
          <div key={a} className="mb-3 flex items-start gap-2 rounded-lg bg-[#FEF1DC] text-[#8C4B02] px-3 py-2" style={{ fontSize: 12 }} role="alert">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{a}</span>
          </div>
        ))}

        <div className="bg-white border border-[#E5E5E5] rounded-lg overflow-x-auto">
          <table className="w-full" style={{ fontSize: 13 }}>
            <thead className="bg-[#FAFAFA] border-b border-[#E5E5E5]" style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.06em' }}>
              <tr>
                <th className={th}>Fecha y hora</th>
                <th className={th}>Sistema</th>
                <th className={th}>Acción</th>
                <th className={th}>Usuario</th>
                <th className={th}>Resultado</th>
                <th className={th}>ID / SQ</th>
                <th className={th}>Respuesta</th>
                <th className={th}>JSON</th>
              </tr>
            </thead>
            <tbody>
              {cargando && renglones.length === 0 && (
                <tr><td colSpan={8} className="px-3 py-8 text-center text-[#747474]">Consultando la bitácora…</td></tr>
              )}
              {!cargando && renglones.length === 0 && (
                <tr><td colSpan={8} className="px-3 py-8 text-center text-[#747474]">Esta cotización todavía no tiene envíos registrados.</td></tr>
              )}
              {renglones.map((r) => {
                const etiqueta = ETIQUETA_RESULTADO[r.resultado];
                return (
                  <tr key={r.clave} className="border-b border-[#F0F0F0] last:border-b-0">
                    <td className={`${td} whitespace-nowrap font-mono`} style={{ fontSize: 12 }}>{fechaHora(r.fecha)}</td>
                    <td className={`${td} whitespace-nowrap`} style={{ fontWeight: 600 }}>{r.sistema}</td>
                    <td className={`${td} whitespace-nowrap`}>{r.accion}</td>
                    <td className={`${td} whitespace-nowrap text-[#444]`}>{r.usuario}</td>
                    <td className={`${td} whitespace-nowrap`}>
                      <span className={`inline-block rounded-full px-2.5 py-0.5 ${etiqueta.clase}`} style={{ fontSize: 11, fontWeight: 700 }}>{etiqueta.texto}</span>
                      {r.http ? <span className="ml-2 text-[#747474]" style={{ fontSize: 11 }}>HTTP {r.http}</span> : null}
                    </td>
                    <td className={`${td} font-mono`} style={{ fontSize: 12 }}>{r.identificador || '—'}</td>
                    <td className={`${td} text-[#444]`} style={{ minWidth: 260, lineHeight: 1.45 }}>{r.mensaje || '—'}</td>
                    <td className={`${td} whitespace-nowrap`}>
                      {r.bloques.length > 0 ? (
                        <button
                          onClick={() => setAbierto(r)}
                          className="inline-flex items-center gap-1.5 text-[#0176D3] hover:text-[#032D60]"
                          style={{ fontSize: 12, fontWeight: 600 }}
                        >
                          <Braces className="w-3.5 h-3.5" />
                          Ver JSON
                        </button>
                      ) : (
                        <span className="text-[#A0A0A0]" style={{ fontSize: 12 }} title="Este envío es anterior a la bitácora: solo se conserva el resumen.">Sin JSON</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {abierto && <ModalJson renglon={abierto} onClose={() => setAbierto(null)} />}
    </div>
  );
}
