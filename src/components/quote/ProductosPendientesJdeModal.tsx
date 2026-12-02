import { useState } from 'react';
import { AlertTriangle, Check, Loader2, Mail } from 'lucide-react';
import { enviarCorreoComprasJde, type RespuestaJde } from '../../lib/jdeSq';
import { formatoImporte } from '../../lib/monedas';
import { fechaHoraCorta } from '../../lib/auditFormat';
import { separarCorreos } from '../../lib/correos';

interface Props {
  referencia: string;
  respuesta: RespuestaJde;
  onClose: () => void;
}

const MENSAJE_DEFAULT = 'Esta SQ contiene productos cargados a mano que aún no han sido creados en JD Edwards. Favor de asegurarse de la creación.';

const BTN_PRIMARIO = 'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#0176D3] text-white hover:bg-[#032D60] transition-colors disabled:opacity-60 disabled:cursor-not-allowed';
const BTN_SECUNDARIO = 'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg border border-[#0176D3] text-[#0176D3] bg-white hover:bg-[#EEF4FF] transition-colors disabled:opacity-60 disabled:cursor-not-allowed';

export default function ProductosPendientesJdeModal({ referencia, respuesta, onClose }: Props) {
  const [paso, setPaso] = useState<'aviso' | 'correo' | 'enviado'>('aviso');
  const [para, setPara] = useState(respuesta.correoCompras?.sugerido || '');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [mensajeEnviado, setMensajeEnviado] = useState<string | null>(null);

  const productos = respuesta.productosPendientes || [];
  const ultimo = respuesta.correoCompras?.ultimo;

  const enviar = async () => {
    const correos = separarCorreos(para);
    if (!correos || correos.length === 0) {
      setError('Escribe al menos un correo válido (algo@dominio.ext). Separa varios con coma.');
      return;
    }
    setError(null);
    setEnviando(true);
    const r = await enviarCorreoComprasJde(referencia, correos.join(', '));
    setEnviando(false);
    if (r.success) {
      setMensajeEnviado(r.message || null);
      setPaso('enviado');
    } else {
      setError(r.message || 'No se pudo enviar el correo.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-xl shadow-2xl p-8 max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto" role="dialog" aria-modal="true">
        {paso === 'aviso' && (
          <>
            <div className="flex items-start gap-4 mb-5">
              <div className="w-12 h-12 rounded-full bg-[#FEF1DC] flex items-center justify-center flex-shrink-0">
                <AlertTriangle className="w-6 h-6 text-[#B86C00]" />
              </div>
              <div>
                <h3 className="text-[#181818]" style={{ fontSize: 18, fontWeight: 700 }}>Productos pendientes de alta en JD Edwards</h3>
                <p className="text-[#444] mt-1" style={{ fontSize: 13, lineHeight: 1.5 }}>{respuesta.message || MENSAJE_DEFAULT}</p>
              </div>
            </div>

            {productos.length > 0 && (
              <div className="border border-gray-200 rounded-lg overflow-auto mb-4" style={{ maxHeight: 240 }}>
                <table className="w-full text-left" style={{ fontSize: 12 }}>
                  <thead className="bg-[#F8F9FA] text-[#747474] sticky top-0">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Código</th>
                      <th className="px-3 py-2 font-semibold">Descripción</th>
                      <th className="px-3 py-2 font-semibold">Marca</th>
                      <th className="px-3 py-2 font-semibold text-right">Cantidad</th>
                      <th className="px-3 py-2 font-semibold text-right">Precio</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-[#181818]">
                    {productos.map((p, i) => (
                      <tr key={`${p.partida}-${p.codigo}-${i}`}>
                        <td className="px-3 py-2 font-mono whitespace-nowrap">{p.codigo}</td>
                        <td className="px-3 py-2">{p.descripcion}</td>
                        <td className="px-3 py-2">{p.marca || '—'}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{p.cantidad ?? '—'}{p.unidad ? ` ${p.unidad}` : ''}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">{p.precioUnitario != null ? formatoImporte(p.precioUnitario, 'MXN') : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {ultimo && (
              <p className="text-[#747474] mb-4" style={{ fontSize: 12 }}>
                Ya se envió a Compras el {fechaHoraCorta(ultimo.fecha) || ultimo.fecha} a {(ultimo.para || []).join(', ')}.
              </p>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 mt-2" style={{ fontSize: 14, fontWeight: 600 }}>
              <button onClick={() => { setError(null); setPaso('correo'); }} className={BTN_SECUNDARIO}>
                <Mail className="w-4 h-4" />
                Enviar a Compras por correo
              </button>
              <button onClick={onClose} className={`${BTN_PRIMARIO} sm:min-w-[96px]`} autoFocus>OK</button>
            </div>
          </>
        )}

        {paso === 'correo' && (
          <>
            <h3 className="text-[#181818] mb-2" style={{ fontSize: 18, fontWeight: 700 }}>Enviar a Compras por correo</h3>
            <p className="text-[#444] mb-5" style={{ fontSize: 13, lineHeight: 1.5 }}>
              Se enviará la lista de {productos.length} producto(s) con todos sus datos y un Excel adjunto. Las respuestas llegarán a tu correo.
            </p>
            <label className="block text-[#181818] mb-1" style={{ fontSize: 12, fontWeight: 600 }} htmlFor="jde-correo-para">Para</label>
            <input
              id="jde-correo-para"
              type="text"
              value={para}
              onChange={(e) => { setPara(e.target.value); setError(null); }}
              disabled={enviando}
              autoFocus
              className={`w-full px-3 py-2.5 rounded-lg border text-sm text-[#181818] focus:outline-none focus:ring-2 focus:ring-[#0176D3]/30 ${error ? 'border-[#BA0517]' : 'border-gray-300 focus:border-[#0176D3]'}`}
              placeholder="compras@empresa.com"
            />
            <p className="text-[#747474] mt-1" style={{ fontSize: 12 }}>Varios correos separados por coma.</p>
            {error && <p className="text-[#BA0517] mt-2" style={{ fontSize: 12 }}>{error}</p>}

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 mt-6" style={{ fontSize: 14, fontWeight: 600 }}>
              <button onClick={() => { setError(null); setPaso('aviso'); }} disabled={enviando} className="px-5 py-2.5 rounded-lg bg-[#E5E7EB] text-[#181818] hover:bg-[#D1D5DB] transition-colors disabled:opacity-60 disabled:cursor-not-allowed">
                Regresar
              </button>
              <button onClick={enviar} disabled={enviando} className={BTN_PRIMARIO}>
                {enviando && <Loader2 className="w-4 h-4 animate-spin" />}
                Enviar correo
              </button>
            </div>
          </>
        )}

        {paso === 'enviado' && (
          <div className="flex flex-col items-center text-center">
            <div className="w-14 h-14 rounded-full bg-[#DEF5E5] flex items-center justify-center mb-4">
              <Check className="w-7 h-7 text-[#2E844A]" />
            </div>
            <h3 className="text-[#181818]" style={{ fontSize: 18, fontWeight: 700 }}>Correo enviado a Compras</h3>
            {mensajeEnviado && <p className="text-[#444] mt-2" style={{ fontSize: 13 }}>{mensajeEnviado}</p>}
            <p className="text-[#747474] mt-3 mb-6" style={{ fontSize: 12, lineHeight: 1.5 }}>
              La SQ no se creó. Cuando Compras confirme el alta de los productos, vuelve a esta pantalla y usa «Crear SQ en JDE».
            </p>
            <button onClick={onClose} className={`${BTN_PRIMARIO} w-full`} style={{ fontSize: 14, fontWeight: 600 }} autoFocus>OK</button>
          </div>
        )}
      </div>
    </div>
  );
}
