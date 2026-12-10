import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { Job } from '../../lib/jobs';
import { sqVigente } from '../../lib/jdeSq';

interface Props {
  /** La cotización como está en la base (la mantiene al día el botón «Crear SQ en JDE»). */
  job: Job | null;
}

const pad = (n: number) => String(n).padStart(2, '0');

function fechaHora(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <span className="uppercase text-[#747474]" style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.08em' }}>{etiqueta}</span>
      <span className="mt-1 text-[#181818] inline-flex items-center gap-1.5" style={{ fontSize: 14, fontWeight: 700 }}>{children}</span>
    </div>
  );
}

/** Información de JD Edwards de la cotización: número de SQ y fecha de envío. La ven todos los usuarios. */
export default function InfoJdePanel({ job }: Props) {
  const [copiado, setCopiado] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const sq = sqVigente(job);
  const numeroGuardado = job?.jde_order_status === 'enviado' ? (job?.jde_order_number || null) : null;
  const simulada = job?.jde_order_ambiente === 'mock';

  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopiado(false), 1500);
    } catch {
      setCopiado(false);
    }
  };

  let nota: string | null = null;
  if (!job) nota = 'Consultando la cotización…';
  else if (job.jde_order_status === 'enviando') nota = 'La SQ se está creando en JD Edwards.';
  else if (job.jde_order_status === 'incierto') nota = 'El envío a JD Edwards quedó sin confirmar. Un administrador debe revisar en JD Edwards si la orden se creó.';
  else if (!sq && numeroGuardado) nota = `La cotización se editó después de crear la SQ ${numeroGuardado}. Esa SQ corresponde a la versión anterior; el número se actualizará al crear la SQ nueva.`;
  else if (!sq) nota = 'Esta cotización todavía no tiene SQ en JD Edwards.';

  return (
    <div className="bg-white border border-[#E5E5E5] rounded-lg p-4">
      <p className="text-[#032D60] mb-3" style={{ fontSize: 13, fontWeight: 700 }}>Información JD Edwards</p>
      <div className="flex flex-wrap items-start gap-x-10 gap-y-3">
        <Dato etiqueta="SQ">
          {sq ? (
            <>
              <span className="font-mono">{sq}</span>
              {simulada && <span className="text-[#B86C00]" style={{ fontSize: 12, fontWeight: 600 }}>(simulada)</span>}
              <button
                type="button"
                onClick={() => copiar(sq)}
                title="Copiar el número de SQ"
                className="text-[#747474] hover:text-[#0176D3]"
                aria-label="Copiar el número de SQ"
              >
                {copiado ? <Check className="w-3.5 h-3.5 text-[#2E844A]" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </>
          ) : '—'}
        </Dato>
        <Dato etiqueta="Fecha de envío">{sq ? fechaHora(job?.jde_order_sent_at) : '—'}</Dato>
      </div>
      {nota && <p className="text-[#747474] mt-3" style={{ fontSize: 12, lineHeight: 1.5 }}>{nota}</p>}
    </div>
  );
}
