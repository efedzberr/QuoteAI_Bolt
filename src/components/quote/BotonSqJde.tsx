import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Loader2, Send } from 'lucide-react';
import { getJobByReferencia, type Job } from '../../lib/jobs';
import { revisarSqJde, sqJdeEnCurso, type RespuestaJde } from '../../lib/jdeSq';
import ProductosPendientesJdeModal from './ProductosPendientesJdeModal';
import ConfirmarSqJdeModal from './ConfirmarSqJdeModal';
import SqJdeExistenteModal from './SqJdeExistenteModal';
import AvisoSqJdeModal from './AvisoSqJdeModal';

interface Props {
  referencia: string;
}

type Modal =
  | { tipo: 'pendientes' | 'confirmar' | 'existente'; r: RespuestaJde }
  | { tipo: 'aviso'; r: RespuestaJde; tono: 'ambar' | 'rojo'; titulo: string };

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

export default function BotonSqJde({ referencia }: Props) {
  const [job, setJob] = useState<Job | null>(null);
  const [cargando, setCargando] = useState(true);
  const [revisando, setRevisando] = useState(false);
  const [modal, setModal] = useState<Modal | null>(null);
  const montado = useRef(true);

  const recargarJob = useCallback(async () => {
    const j = await getJobByReferencia(referencia);
    if (!montado.current) return j;
    setJob(j);
    setCargando(false);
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

  const listo = job?.status === 'pdf_generado' && !!job?.sf_opportunity_id && !job?.sf_sync_pendiente;
  const tieneSq = job?.jde_order_status === 'enviado' && !!job?.jde_order_number;
  const editadaDespues = tieneSq && !!job?.reabierta_at && !!job?.jde_order_sent_at
    && new Date(job.reabierta_at) > new Date(job.jde_order_sent_at);
  const enviandoServidor = job?.jde_order_status === 'enviando';
  const creandoAqui = sqJdeEnCurso.has(referencia);
  const incierto = job?.jde_order_status === 'incierto';

  const activo = !cargando && listo && !enviandoServidor && !revisando && !creandoAqui;

  const clic = async () => {
    if (!activo) return;
    setRevisando(true);
    const r = await revisarSqJde(referencia);
    if (!montado.current) return;
    setRevisando(false);
    setModal(modalPara(r));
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

  const titulo = !cargando && !listo
    ? (job?.sf_sync_pendiente
      ? 'La cotización tiene cambios que todavía no se actualizan en Salesforce.'
      : 'La cotización debe estar validada, enviada a Salesforce y con su PDF generado.')
    : undefined;

  const deshabilitadoVisual = !activo && !girando;

  return (
    <>
      <button
        onClick={clic}
        disabled={!activo}
        title={titulo}
        className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-lg font-semibold text-sm transition-all ${
          deshabilitadoVisual
            ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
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
        <ConfirmarSqJdeModal referencia={referencia} respuesta={modal.r} onClose={cerrar} onTerminado={() => recargarJob()} />
      )}
      {modal?.tipo === 'existente' && (
        <SqJdeExistenteModal respuesta={modal.r} historial={job?.jde_historial} onClose={cerrar} />
      )}
      {modal?.tipo === 'aviso' && (
        <AvisoSqJdeModal tono={modal.tono} titulo={modal.titulo} message={modal.r.message} errores={modal.r.errores} onClose={cerrar} />
      )}
    </>
  );
}
