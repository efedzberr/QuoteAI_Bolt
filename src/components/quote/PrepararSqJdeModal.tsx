import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Circle, Loader2, Send } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Job } from '../../lib/jobs';
import type { QuoteData } from '../../types/quote';
import type { CuentaSalesforce } from '../../lib/encabezadoCotizacion';
import { DATOS_PDF_VACIOS } from '../../lib/pdf/pdfDatos';
import { useAppSettings } from '../../hooks/useAppSettings';
import { enviarCotizacionASalesforce, type FaseEnvioPantalla } from '../../lib/envioSalesforce';

interface Props {
  job: Job;
  quoteData: QuoteData;
  /** Vuelve a leer la cotización de la base (el botón se actualiza con ella). */
  onRecargar: () => Promise<unknown>;
  onClose: () => void;
  /** Todo lo que se resuelve aquí ya está listo: sigue la revisión normal de la SQ. */
  onContinuar: () => void;
}

type Estado = 'listo' | 'falta' | 'despues';

function Requisito({ estado, titulo, detalle, children }: { estado: Estado; titulo: string; detalle: string; children?: React.ReactNode }) {
  const Icono = estado === 'listo' ? Check : estado === 'falta' ? AlertTriangle : Circle;
  const fondo = estado === 'listo' ? 'bg-[#DEF5E5]' : estado === 'falta' ? 'bg-[#FEF1DC]' : 'bg-[#F3F3F3]';
  const color = estado === 'listo' ? 'text-[#2E844A]' : estado === 'falta' ? 'text-[#B86C00]' : 'text-[#747474]';
  return (
    <div className="flex items-start gap-3 py-3">
      <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${fondo}`}>
        <Icono className={`w-4 h-4 ${color}`} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[#181818]" style={{ fontSize: 14, fontWeight: 600 }}>{titulo}</p>
        <p className="text-[#747474] mt-0.5" style={{ fontSize: 12, lineHeight: 1.5 }}>{detalle}</p>
        {children}
      </div>
    </div>
  );
}

export default function PrepararSqJdeModal({ job, quoteData, onRecargar, onClose, onContinuar }: Props) {
  const { pdfLogoUrl, pdfLogoWidthPx, pdfLogoHeightPx, pdfConfig, loading: cargandoAjustes } = useAppSettings();
  const [enviando, setEnviando] = useState(false);
  const [fase, setFase] = useState<FaseEnvioPantalla | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const montado = useRef(true);
  useEffect(() => { montado.current = true; return () => { montado.current = false; }; }, []);

  const pdfOk = job.status === 'pdf_generado';
  const sfEnviada = !!job.sf_opportunity_id;
  const sfPendiente = !!job.sf_sync_pendiente;
  const sfOk = sfEnviada && !sfPendiente;
  const todoListo = pdfOk && sfOk;

  const enviar = async () => {
    if (enviando || cargandoAjustes) return;
    setEnviando(true);
    setError(null);
    setAviso(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const lines = (quoteData.lines || []) as any[];
      const subtotal = lines.reduce((s, l) => (l.ignored ? s : s + (l.quantity || 0) * (l.matched_unit_price || 0)), 0);
      const tc = job.tipo_cambio === null || job.tipo_cambio === undefined ? null : Number(job.tipo_cambio);
      const moneda = job.moneda && job.moneda !== 'MXN' && tc && tc > 0 ? job.moneda : 'MXN';
      const cuenta = (job.cuenta_sf as CuentaSalesforce | null | undefined) ?? null;

      const r = await enviarCotizacionASalesforce({
        origen: 'manual',
        jobReferencia: job.referencia,
        referenciaRespaldo: quoteData.quoteReference || null,
        jobId: job.id,
        lines,
        quoteData,
        cliente: job.cliente || quoteData.customerName,
        proyecto: job.nombre_proyecto || '',
        noCliente: job.no_cliente ?? null,
        cuenta,
        nombreCuentaRespaldo: job.cliente || quoteData.customerName || null,
        subtotal,
        userEmail: session?.user?.email || null,
        moneda,
        tipoCambio: moneda === 'MXN' ? null : tc,
        opportunityIdPrevio: job.sf_opportunity_id || null,
        quoteIdPrevio: job.sf_quote_id || null,
        pdfLogoUrl,
        pdfLogoWidthPx,
        pdfLogoHeightPx,
        pdfConfig,
        datosPdfRespaldo: DATOS_PDF_VACIOS,
      }, {
        onFase: (f) => { if (montado.current) setFase(f); },
      });

      await onRecargar();
      if (!montado.current) return;
      if (r.omitido) setError('Ya hay un envío a Salesforce en curso para esta cotización. Espera a que termine e intenta de nuevo.');
      else if (!r.ok) setError(r.message || 'Error al enviar a Salesforce');
      else if (r.pdfWarning) setAviso(r.pdfWarning);
    } catch (e) {
      if (montado.current) setError((e as Error)?.message || 'No se pudo enviar a Salesforce.');
    } finally {
      if (montado.current) { setEnviando(false); setFase(null); }
    }
  };

  const textoEnvio = fase === 'products' ? 'Creando productos…'
    : fase === 'pdf' ? 'Adjuntando PDF…'
    : 'Enviando a Salesforce…';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-2xl p-8 max-w-lg w-full mx-4" role="dialog" aria-modal="true">
        <h3 className="text-[#181818]" style={{ fontSize: 18, fontWeight: 700 }}>Preparar SQ en JD Edwards</h3>
        <p className="text-[#747474] mt-1 mb-3" style={{ fontSize: 13, lineHeight: 1.5 }}>
          Cotización {job.referencia}. Antes de crear la SQ debe cumplirse lo siguiente:
        </p>

        <div className="divide-y divide-[#E5E5E5] border-y border-[#E5E5E5]">
          <Requisito
            estado={pdfOk ? 'listo' : 'falta'}
            titulo="PDF generado"
            detalle={pdfOk
              ? 'La cotización está validada y con su PDF generado.'
              : 'El PDF todavía no se ha generado. Cierra esta ventana y oprime «Generar PDF» en los botones de acción (la cotización debe estar validada).'}
          />

          <Requisito
            estado={sfOk ? 'listo' : 'falta'}
            titulo={sfPendiente && sfEnviada ? 'Actualizada en Salesforce' : 'Enviada a Salesforce'}
            detalle={sfOk
              ? `Oportunidad ${job.sf_opportunity_id}.`
              : sfEnviada
                ? 'La cotización tiene cambios que todavía no se actualizan en Salesforce.'
                : 'La cotización todavía no se ha enviado a Salesforce.'}
          >
            {!sfOk && (
              <button
                onClick={enviar}
                disabled={enviando || cargandoAjustes}
                className={`mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-lg transition-colors ${
                  enviando || cargandoAjustes
                    ? 'bg-[#D1D5DB] text-[#747474] cursor-wait'
                    : 'bg-[#00A1E0] text-white hover:bg-[#0082B4]'
                }`}
                style={{ fontSize: 13, fontWeight: 600 }}
              >
                {enviando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                {enviando ? textoEnvio : error ? 'Reintentar' : sfEnviada ? 'Actualizar en Salesforce' : 'Enviar a Salesforce'}
              </button>
            )}
            {error && (
              <p className="mt-2 rounded-lg bg-[#FEDED7] text-[#BA0517] p-2.5" style={{ fontSize: 12, lineHeight: 1.5 }} role="alert">{error}</p>
            )}
            {aviso && (
              <p className="mt-2 rounded-lg bg-[#FEF1DC] text-[#8C4B02] p-2.5" style={{ fontSize: 12, lineHeight: 1.5 }}>{aviso}</p>
            )}
          </Requisito>

          <Requisito
            estado="despues"
            titulo="Productos y datos de la orden en JD Edwards"
            detalle="Se revisan al dar Continuar: que todos los productos existan en JD Edwards y que la orden esté completa."
          />
        </div>

        <div className="flex items-center justify-end gap-3 mt-6">
          <button
            onClick={onClose}
            disabled={enviando}
            className={`px-5 py-2.5 rounded-lg bg-[#E5E7EB] text-[#181818] transition-colors ${enviando ? 'opacity-60 cursor-not-allowed' : 'hover:bg-[#D1D5DB]'}`}
            style={{ fontSize: 14, fontWeight: 600 }}
          >
            Cerrar
          </button>
          <button
            onClick={onContinuar}
            disabled={!todoListo || enviando}
            title={todoListo ? undefined : 'Resuelve primero lo que falta.'}
            className={`px-5 py-2.5 rounded-lg transition-colors ${
              !todoListo || enviando ? 'bg-gray-300 text-gray-500 cursor-not-allowed' : 'bg-[#0176D3] text-white hover:bg-[#032D60]'
            }`}
            style={{ fontSize: 14, fontWeight: 600 }}
          >
            Continuar
          </button>
        </div>
      </div>
    </div>
  );
}
