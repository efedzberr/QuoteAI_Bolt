import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, Send } from 'lucide-react';
import { getJobByReferencia, type Job } from '../../lib/jobs';
import type { QuoteData } from '../../types/quote';
import { revisarSqJde, sqJdeEnCurso, type RespuestaJde } from '../../lib/jdeSq';
import ProductosPendientesJdeModal from './ProductosPendientesJdeModal';
import ConfirmarSqJdeModal from './ConfirmarSqJdeModal';
import SqJdeExistenteModal from './SqJdeExistenteModal';
import AvisoSqJdeModal from './AvisoSqJdeModal';
import PrepararSqJdeModal from './PrepararSqJdeModal';
import type { CuentaSalesforce } from '../../lib/encabezadoCotizacion';
import { DATOS_PDF_VACIOS } from '../../lib/pdf/pdfDatos';
import { useAppSettings } from '../../hooks/useAppSettings';
import { actualizarPdfEnSalesforce } from '../../lib/envioSalesforce';

interface Props {
  referencia: string;
  /** La cotización que se está viendo en el PDF (sus partidas se usan si hay que enviarla a Salesforce desde aquí). */
  quoteData: QuoteData;
  /** El perfil del usuario tiene el permiso «Crear SQ en JD Edwards». Sin él, el botón se ve pero no se puede usar. */
  conPermiso: boolean;
  /** Los permisos todavía se están leyendo. */
  cargandoPermisos: boolean;
  compacto?: boolean;
  refresco?: number;
  onJobLeido?: (job: Job | null) => void;
}

type Modal =
  | { tipo: 'pendientes' | 'confirmar' | 'existente'; r: RespuestaJde }
  | { tipo: 'aviso'; r: RespuestaJde; tono: 'ambar' | 'rojo'; titulo: string }
  | { tipo: 'motivo'; titulo: string; mensaje: string }
  | { tipo: 'preparar' };

const INTENTOS_PDF = 4;
const ESPERA_PDF_MS = 1500;

function modalPara(r: RespuestaJde): Modal {
  switch (r.estado) {
    case 'productos_pendientes': return { tipo: 'pendientes', r };
    case 'vista_previa': return { tipo: 'confirmar', r };
    case 'ya_enviada': return { tipo: 'existente', r };
    case 'requisitos':
    case 'validacion': return { tipo: 'aviso', r, tono: 'ambar', titulo: 'La cotización todavía no se puede enviar' };
    case 'en_proceso':
    case 'incierto': return { tipo: 'aviso', r, tono: 'ambar', titulo: 'La SQ está pendiente de confirmar' };
    default: return { tipo: 'aviso', r, tono: 'rojo', titulo: 'No se pudo revisar la cotización' };
  }
}

export default function BotonSqJde({ referencia, quoteData, conPermiso, cargandoPermisos, compacto, refresco, onJobLeido }: Props) {
  const [job, setJob] = useState<Job | null>(null);
  const [cargando, setCargando] = useState(true);
  const [revisando, setRevisando] = useState(false);
  const [modal, setModal] = useState<Modal | null>(null);
  // El PDF de Salesforce se vuelve a adjuntar cuando la cotización ya tiene su SQ
  const { pdfLogoUrl, pdfLogoWidthPx, pdfLogoHeightPx, pdfConfig } = useAppSettings();
  const [actualizandoPdf, setActualizandoPdf] = useState(false);
  const [avisoPdf, setAvisoPdf] = useState<string | null>(null);
  const montado = useRef(true);
  const onJobLeidoRef = useRef(onJobLeido);
  onJobLeidoRef.current = onJobLeido;

  const recargarJob = useCallback(async () => {
    const j = await getJobByReferencia(referencia);
    if (!montado.current) return j;
    setJob(j);
    setCargando(false);
    onJobLeidoRef.current?.(j);
    return j;
  }, [referencia]);

  useEffect(() => {
    montado.current = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let intentos = 0;
    // El estatus pdf_generado se guarda sin esperar al entrar: se relee unas veces hasta verlo
    const leer = async () => {
      const j = await recargarJob();
      if (!montado.current) return;
      if (j?.status !== 'pdf_generado' && intentos < INTENTOS_PDF) {
        intentos += 1;
        timer = setTimeout(leer, ESPERA_PDF_MS);
      }
    };
    leer();
    return () => { montado.current = false; if (timer) clearTimeout(timer); };
  }, [recargarJob]);

  useEffect(() => {
    if (refresco) void recargarJob();
  }, [refresco, recargarJob]);

  // La SQ ya existe: el PDF que está en Salesforce se sustituye por uno con el número de SQ
  const actualizarPdfConSq = useCallback(async (numeroSq?: string | null) => {
    const vigente = await recargarJob();
    if (!vigente?.sf_quote_id) return;
    if (montado.current) setActualizandoPdf(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const lines = (quoteData.lines || []) as any[];
    const cuenta = (vigente.cuenta_sf as CuentaSalesforce | null | undefined) ?? null;
    const r = await actualizarPdfEnSalesforce({
      quoteId: vigente.sf_quote_id,
      jobReferencia: vigente.referencia,
      jobId: vigente.id,
      opportunityId: vigente.sf_opportunity_id || null,
      lines,
      quoteData,
      cliente: vigente.cliente || quoteData.customerName,
      proyecto: vigente.nombre_proyecto || '',
      noCliente: vigente.no_cliente ?? null,
      cuentaId: cuenta?.id || null,
      subtotal: lines.reduce((s, l) => (l.ignored ? s : s + (l.quantity || 0) * (l.matched_unit_price || 0)), 0),
      pdfLogoUrl,
      pdfLogoWidthPx,
      pdfLogoHeightPx,
      pdfConfig,
      datosPdfRespaldo: DATOS_PDF_VACIOS,
      motivo: (numeroSq || vigente.jde_order_number)
        ? `SQ ${numeroSq || vigente.jde_order_number} creada en JD Edwards`
        : 'SQ creada en JD Edwards',
    });
    if (!montado.current) return;
    setActualizandoPdf(false);
    if (!r.ok) setAvisoPdf(r.message);
  }, [recargarJob, quoteData, pdfLogoUrl, pdfLogoWidthPx, pdfLogoHeightPx, pdfConfig]);

  const listo = job?.status === 'pdf_generado' && !!job?.sf_opportunity_id && !job?.sf_sync_pendiente;
  const tieneSq = job?.jde_order_status === 'enviado' && !!job?.jde_order_number;
  const editadaDespues = tieneSq && !!job?.reabierta_at && !!job?.jde_order_sent_at
    && new Date(job.reabierta_at) > new Date(job.jde_order_sent_at);
  const enviandoServidor = job?.jde_order_status === 'enviando';
  const creandoAqui = sqJdeEnCurso.has(referencia);
  const incierto = job?.jde_order_status === 'incierto';

  // Ocupado: no admite clic. Fuera de eso el botón SIEMPRE admite clic; si no se puede usar, explica por qué o ayuda a resolverlo.
  const ocupado = cargando || cargandoPermisos || enviandoServidor || revisando || creandoAqui || actualizandoPdf;
  const activo = !ocupado && conPermiso && listo;

  // Revisión en Railway (no envía nada): productos, datos de la orden y duplicados
  const revisar = async () => {
    setRevisando(true);
    const r = await revisarSqJde(referencia);
    if (!montado.current) return;
    setRevisando(false);
    setModal(modalPara(r));
  };

  const clic = async () => {
    if (ocupado) return;
    if (!conPermiso) {
      setModal({
        tipo: 'motivo',
        titulo: 'No tienes permiso para crear la SQ',
        mensaje: 'Tu perfil no incluye el permiso «Crear SQ en JD Edwards». Solicítalo a tu administrador.',
      });
      return;
    }
    const vigente = await recargarJob();
    if (!montado.current) return;
    if (!vigente) {
      setModal({
        tipo: 'motivo',
        titulo: 'No se pudo leer la cotización',
        mensaje: 'Cierra este aviso y vuelve a intentar.',
      });
      return;
    }
    // Con permiso y algo pendiente: se resuelve aquí mismo, sin salir de la pantalla del PDF
    const vigenteListo = vigente.status === 'pdf_generado' && !!vigente.sf_opportunity_id && !vigente.sf_sync_pendiente;
    if (!vigenteListo) {
      setModal({ tipo: 'preparar' });
      return;
    }
    await revisar();
  };

  const continuarTrasPreparar = () => {
    setModal(null);
    void revisar();
  };

  const cerrar = () => { setModal(null); recargarJob(); };

  let texto = 'Crear SQ en JDE';
  let Icono = Send;
  let girando = false;
  let colores = 'bg-[#0176D3] text-white hover:bg-[#032D60]';
  if (revisando) {
    texto = 'Revisando…'; Icono = Loader2; girando = true;
  } else if (creandoAqui || enviandoServidor) {
    texto = 'Creando SQ…'; Icono = Loader2; girando = true;
  } else if (actualizandoPdf) {
    texto = 'Actualizando PDF…'; Icono = Loader2; girando = true;
  } else if (incierto) {
    texto = 'SQ por confirmar';
    colores = 'bg-[#FEF1DC] text-[#B86C00] hover:bg-[#FCE3BA]';
  } else if (tieneSq && editadaDespues) {
    texto = 'Crear nueva SQ';
  } else if (tieneSq) {
    texto = `SQ ${job?.jde_order_number}${job?.jde_order_ambiente === 'mock' ? ' (simulada)' : ''}`;
    Icono = Check;
    colores = 'bg-[#DEF5E5] text-[#2E844A] hover:bg-[#CBEFD6]';
  }

  const titulo = ocupado
    ? undefined
    : !conPermiso
      ? 'Tu perfil no tiene el permiso «Crear SQ en JD Edwards». Haz clic para ver el detalle.'
      : !listo
        ? (job?.sf_sync_pendiente
          ? 'La cotización tiene cambios que todavía no se actualizan en Salesforce. Haz clic para resolverlo aquí.'
          : 'A la cotización le falta algo para crear la SQ. Haz clic para ver qué falta y resolverlo aquí.')
        : undefined;

  const deshabilitadoVisual = !activo && !girando;

  return (
    <>
      <button
        onClick={clic}
        disabled={ocupado}
        aria-disabled={!activo}
        title={titulo}
        className={`inline-flex items-center gap-2 rounded-lg font-semibold transition-all ${compacto ? 'px-4 py-2 text-[13px]' : 'px-6 py-2.5 text-sm'} ${
          deshabilitadoVisual
            ? `bg-gray-300 text-gray-500 ${ocupado ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-gray-400 hover:text-gray-700'}`
            : girando
              ? 'bg-[#0176D3] text-white cursor-wait opacity-80'
              : `${colores} hover:shadow-lg active:scale-[0.98]`
        }`}
      >
        <Icono className={`w-4 h-4 ${girando ? 'animate-spin' : ''}`} />
        {texto}
      </button>

      {modal?.tipo === 'pendientes' && (
        <ProductosPendientesJdeModal referencia={referencia} respuesta={modal.r} onClose={cerrar} />
      )}
      {modal?.tipo === 'confirmar' && (
        <ConfirmarSqJdeModal referencia={referencia} respuesta={modal.r} onClose={cerrar} onTerminado={() => recargarJob()} onSqCreada={(r) => { void actualizarPdfConSq(r.jdeOrderNumber); }} />
      )}
      {modal?.tipo === 'existente' && (
        <SqJdeExistenteModal respuesta={modal.r} historial={job?.jde_historial} onClose={cerrar} />
      )}
      {modal?.tipo === 'motivo' && (
        <AvisoSqJdeModal tono="ambar" titulo={modal.titulo} message={modal.mensaje} onClose={cerrar} />
      )}
      {modal?.tipo === 'preparar' && job && (
        <PrepararSqJdeModal job={job} quoteData={quoteData} onRecargar={recargarJob} onClose={cerrar} onContinuar={continuarTrasPreparar} />
      )}
      {avisoPdf && modal === null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-2xl p-8 max-w-md w-full mx-4" role="alertdialog" aria-modal="true">
            <h3 className="text-[#181818] text-center" style={{ fontSize: 18, fontWeight: 700 }}>
              La SQ se creó, pero el PDF de Salesforce no se actualizó
            </h3>
            <p className="text-[#444] mt-2 text-center" style={{ fontSize: 13, lineHeight: 1.5 }}>
              {avisoPdf} El PDF que está en Salesforce todavía no trae el número de SQ.
            </p>
            <div className="flex items-center justify-center gap-3 mt-6">
              <button
                onClick={() => setAvisoPdf(null)}
                className="px-5 py-2.5 rounded-lg bg-[#E5E7EB] text-[#181818] hover:bg-[#D1D5DB] transition-colors"
                style={{ fontSize: 14, fontWeight: 600 }}
              >
                Cerrar
              </button>
              <button
                onClick={() => { setAvisoPdf(null); void actualizarPdfConSq(); }}
                className="px-5 py-2.5 rounded-lg bg-[#0176D3] text-white hover:bg-[#032D60] transition-colors"
                style={{ fontSize: 14, fontWeight: 600 }}
              >
                Reintentar
              </button>
            </div>
          </div>
        </div>
      )}
      {modal?.tipo === 'aviso' && (
        <AvisoSqJdeModal tono={modal.tono} titulo={modal.titulo} message={modal.r.message} errores={modal.r.errores} onClose={cerrar} />
      )}
    </>
  );
}
