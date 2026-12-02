import { AlertTriangle, XCircle } from 'lucide-react';

interface Props {
  tono: 'ambar' | 'rojo';
  titulo: string;
  message?: string | null;
  errores?: string[];
  onClose: () => void;
}

export default function AvisoSqJdeModal({ tono, titulo, message, errores, onClose }: Props) {
  const ambar = tono === 'ambar';
  const Icono = ambar ? AlertTriangle : XCircle;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-xl shadow-2xl p-8 max-w-md w-full mx-4" role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-col items-center text-center">
          <div className={`w-14 h-14 rounded-full flex items-center justify-center mb-4 ${ambar ? 'bg-[#FEF1DC]' : 'bg-[#FEDED7]'}`}>
            <Icono className={`w-7 h-7 ${ambar ? 'text-[#B86C00]' : 'text-[#BA0517]'}`} />
          </div>
          <h3 className="text-[#181818]" style={{ fontSize: 18, fontWeight: 700 }}>{titulo}</h3>
          {message && <p className="text-[#444] mt-2" style={{ fontSize: 13, lineHeight: 1.5 }}>{message}</p>}
        </div>
        {errores && errores.length > 0 && (
          <ul className="list-disc pl-5 mt-4 space-y-1 text-[#444]" style={{ fontSize: 12 }}>
            {errores.map((e, i) => <li key={i}>{e}</li>)}
          </ul>
        )}
        <button
          onClick={onClose}
          className="w-full mt-6 py-3 rounded-lg bg-[#0176D3] text-white hover:bg-[#032D60] transition-colors"
          style={{ fontSize: 14, fontWeight: 600 }}
          autoFocus
        >
          OK
        </button>
      </div>
    </div>
  );
}
