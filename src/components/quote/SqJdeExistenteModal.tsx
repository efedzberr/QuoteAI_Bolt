import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { RespuestaJde } from '../../lib/jdeSq';
import type { Job } from '../../lib/jobs';
import { fechaHoraCorta } from '../../lib/auditFormat';

interface Props {
  respuesta: RespuestaJde;
  historial?: Job['jde_historial'];
  onClose: () => void;
}

function RenglonSq({ valor }: { valor?: string | null }) {
  const [copiado, setCopiado] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const copiar = async () => {
    if (!valor) return;
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopiado(false), 1500);
    } catch {
      setCopiado(false);
    }
  };

  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[#747474] flex-shrink-0" style={{ fontSize: 12, fontWeight: 600 }}>SQ</span>
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="font-mono text-sm text-[#181818] truncate">{valor || '\u2014'}</span>
        {valor && (
          <button
            onClick={copiar}
            className="p-1 rounded text-[#747474] hover:text-[#0176D3] hover:bg-white transition-colors"
            title={copiado ? 'Copiado' : 'Copiar'}
            aria-label="Copiar SQ"
          >
            {copiado ? <Check className="w-3.5 h-3.5 text-[#2E844A]" /> : <Copy className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>
    </div>
  );
}

export default function SqJdeExistenteModal({ respuesta, historial, onClose }: Props) {
  const fecha = fechaHoraCorta(respuesta.jdeOrderSentAt);
  const entradas = (historial || [])
    .slice()
    .sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
    .slice(0, 5);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl p-8 max-w-md w-full mx-4" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-col items-center text-center mb-5">
          <div className="w-14 h-14 rounded-full bg-[#DEF5E5] flex items-center justify-center mb-4">
            <Check className="w-7 h-7 text-[#2E844A]" />
          </div>
          <h3 className="text-[#181818]" style={{ fontSize: 18, fontWeight: 700 }}>
            Esta cotización ya tiene SQ en JD Edwards
          </h3>
          {fecha && <p className="text-[#747474] mt-1" style={{ fontSize: 13 }}>Creada el {fecha}</p>}
        </div>

        <div className="bg-[#F8F9FA] rounded-lg p-4 mb-4">
          <RenglonSq valor={respuesta.jdeOrderNumber} />
        </div>

        {(historial?.length ?? 0) > 1 && (
          <div className="mb-4">
            <p className="text-[#181818] mb-1.5" style={{ fontSize: 12, fontWeight: 600 }}>Historial</p>
            <ul className="space-y-1 text-[#444]" style={{ fontSize: 12 }}>
              {entradas.map((h, i) => (
                <li key={`${h.fecha}-${i}`}>
                  {fechaHoraCorta(h.fecha) || h.fecha} · {h.numero || h.estado} · {h.usuario || '—'}
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-[#747474] mb-6" style={{ fontSize: 12, lineHeight: 1.5 }}>
          No se volvió a enviar. Para crear otra SQ, edita la cotización, valídala de nuevo y genera su PDF.
        </p>

        <button
          onClick={onClose}
          className="w-full py-3 rounded-lg bg-[#E5E7EB] text-[#181818] hover:bg-[#D1D5DB] transition-colors"
          style={{ fontSize: 14, fontWeight: 600 }}
          autoFocus
        >
          Cerrar
        </button>
      </div>
    </div>
  );
}
