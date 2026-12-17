import { useState } from 'react';
import { AlertTriangle, Check, Loader2, XCircle } from 'lucide-react';
import { crearSqJde, sqJdeEnCurso, type RespuestaJde } from '../../lib/jdeSq';
import { formatoImporte } from '../../lib/monedas';

interface Props {
  referencia: string;
  respuesta: RespuestaJde;
  onClose: () => void;
  onTerminado: (r: RespuestaJde) => void;
  /** Se llama en cuanto JD Edwards confirma la SQ (sin esperar a que el usuario dé OK). */
  onSqCreada?: (r: RespuestaJde) => void;
}

const BTN_PRIMARIO = 'inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#0176D3] text-white hover:bg-[#032D60] transition-colors disabled:opacity-60 disabled:cursor-not-allowed';
const BTN_GRIS = 'px-5 py-2.5 rounded-lg bg-[#E5E7EB] text-[#181818] hover:bg-[#D1D5DB] transition-colors disabled:opacity-60 disabled:cursor-not-allowed';

function Renglon({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-[#747474] flex-shrink-0" style={{ fontSize: 12, fontWeight: 600 }}>{etiqueta}</span>
      <span className="text-[#181818] text-right break-words" style={{ fontSize: 13 }}>{valor}</span>
    </div>
  );
}

function Resultado({ r, onOk }: { r: RespuestaJde; onOk: () => void }) {
  const incierto = r.estado === 'incierto' || r.estado === 'sin_respuesta' || r.estado === 'en_proceso';
  const exito = r.estado === 'enviado';
  const tono = exito
    ? { fondo: '#DEF5E5', color: '#2E844A', Icono: Check, titulo: 'SQ creada en JD Edwards' }
    : incierto
      ? { fondo: '#FEF1DC', color: '#B86C00', Icono: AlertTriangle, titulo: 'No se pudo confirmar la SQ' }
      : { fondo: '#FEDED7', color: '#BA0517', Icono: XCircle, titulo: 'No se creó la SQ' };
  const { Icono } = tono;

  return (
    <div className="flex flex-col items-center text-center">
      <div className="w-14 h-14 rounded-full flex items-center justify-center mb-4" style={{ background: tono.fondo }}>
        <Icono className="w-7 h-7" style={{ color: tono.color }} />
      </div>
      <h3 className="text-[#181818]" style={{ fontSize: 18, fontWeight: 700 }}>{tono.titulo}</h3>

      {exito ? (
        <>
          <p className="font-mono text-[#181818] mt-3" style={{ fontSize: 28, fontWeight: 700 }}>{r.jdeOrderNumber || '—'}</p>
          {r.simulado && <p className="text-[#B86C00] mt-1" style={{ fontSize: 12 }}>(simulada, no existe en JD Edwards)</p>}
          {r.ordenAnterior && (
            <p className="text-[#BA0517] mt-3" style={{ fontSize: 12, lineHeight: 1.5 }}>
              SQ anterior: {r.ordenAnterior} — recuerda cancelarla en JD Edwards.
            </p>
          )}
        </>
      ) : (
        <>
          {r.message && <p className="text-[#444] mt-2" style={{ fontSize: 13, lineHeight: 1.5 }}>{r.message}</p>}
          {incierto ? (
            <p className="text-[#747474] mt-3" style={{ fontSize: 12, lineHeight: 1.5 }}>
              No vuelvas a enviar. Un administrador debe revisar en JD Edwards si la orden se creó.
            </p>
          ) : r.errores && r.errores.length > 0 && (
            <ul className="text-left list-disc pl-5 mt-3 space-y-1 text-[#444] w-full" style={{ fontSize: 12 }}>
              {r.errores.map((e, i) => <li key={i}>{e}</li>)}
            </ul>
          )}
        </>
      )}

      <button onClick={onOk} className={`${BTN_PRIMARIO} w-full mt-6`} style={{ fontSize: 14, fontWeight: 600 }} autoFocus>OK</button>
    </div>
  );
}

export default function ConfirmarSqJdeModal({ referencia, respuesta, onClose, onTerminado, onSqCreada }: Props) {
  const [creando, setCreando] = useState(false);
  const [resultado, setResultado] = useState<RespuestaJde | null>(null);
  const resumen = respuesta.resumen;
  const nuevaSq = resumen?.nuevaSq === true;

  const confirmar = async () => {
    if (sqJdeEnCurso.has(referencia)) return;
    sqJdeEnCurso.add(referencia);
    setCreando(true);
    try {
      const r = await crearSqJde(referencia, nuevaSq);
      setResultado(r);
      if (r.estado === 'enviado') onSqCreada?.(r);
    } finally {
      sqJdeEnCurso.delete(referencia);
      setCreando(false);
    }
  };

  const cerrarFuera = () => { if (!creando && !resultado) onClose(); };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={cerrarFuera}>
      <div className="bg-white rounded-xl shadow-2xl p-8 max-w-md w-full mx-4 max-h-[90vh] overflow-y-auto" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        {resultado ? (
          <Resultado r={resultado} onOk={() => { onTerminado(resultado); onClose(); }} />
        ) : (
          <>
            <h3 className="text-[#181818] mb-4" style={{ fontSize: 18, fontWeight: 700 }}>
              {nuevaSq ? 'Crear una SQ nueva en JD Edwards' : 'Crear SQ en JD Edwards'}
            </h3>

            <div className="bg-[#F8F9FA] rounded-lg p-4 space-y-2.5 mb-4">
              <Renglon etiqueta="Cotización" valor={referencia} />
              <Renglon etiqueta="Cliente" valor={`${resumen?.cliente || '—'}${resumen?.noCliente != null ? ` (No. ${resumen.noCliente})` : ''}`} />
              <Renglon etiqueta="Partidas" valor={String(resumen?.partidas ?? '—')} />
              <Renglon etiqueta="Total sin IVA" valor={resumen ? formatoImporte(resumen.total, 'MXN') : '—'} />
              <Renglon etiqueta="Almacén" valor={resumen?.almacen || '—'} />
              <Renglon etiqueta="Forma de pago" valor={resumen?.instrumentoPago || '—'} />
            </div>

            {respuesta.simulado === true && (
              <div className="rounded-lg px-4 py-3 mb-3 bg-[#FEF1DC] text-[#B86C00]" style={{ fontSize: 12, lineHeight: 1.5 }}>
                Modo simulación: no se creará nada en JD Edwards. El número de orden será ficticio.
              </div>
            )}

            {respuesta.valoresFijos && respuesta.valoresFijos.length > 0 && (
              <div className="rounded-lg px-4 py-3 mb-3 bg-[#FEF1DC] text-[#8C4B02]" style={{ fontSize: 12, lineHeight: 1.5 }} role="alert">
                <strong>Valores fijos de prueba:</strong> {respuesta.valoresFijos.join(', ')}. Estos campos no salen de la cotización ni de Salesforce: se mandan con el valor configurado en Ajustes › JD Edwards · Valores fijos.
              </div>
            )}

            {nuevaSq && (
              <div className="rounded-lg px-4 py-3 mb-3 bg-[#FEDED7] text-[#BA0517]" style={{ fontSize: 12, lineHeight: 1.5 }}>
                Esta cotización ya tiene la SQ {resumen?.ordenAnterior}. JD Edwards no cancela ni actualiza órdenes: la SQ anterior seguirá activa y debe cancelarse manualmente en JD Edwards.
              </div>
            )}

            {respuesta.advertencias && respuesta.advertencias.length > 0 && (
              <ul className="list-disc pl-5 mb-3 space-y-1 text-[#747474]" style={{ fontSize: 12 }}>
                {respuesta.advertencias.map((a, i) => <li key={i}>{a}</li>)}
              </ul>
            )}

            {creando ? (
              <div className="flex items-start gap-2 text-[#0176D3] mb-2" style={{ fontSize: 13 }}>
                <Loader2 className="w-4 h-4 animate-spin flex-shrink-0 mt-0.5" />
                <span>Creando la SQ en JD Edwards… puede tardar hasta un minuto. No cierres esta ventana.</span>
              </div>
            ) : (
              <p className="text-[#444] mb-2" style={{ fontSize: 13, fontWeight: 600 }}>Esta acción no se puede deshacer.</p>
            )}

            <div className="flex justify-end gap-3 mt-5" style={{ fontSize: 14, fontWeight: 600 }}>
              <button onClick={onClose} disabled={creando} className={BTN_GRIS}>Cancelar</button>
              <button onClick={confirmar} disabled={creando} className={BTN_PRIMARIO}>
                {creando && <Loader2 className="w-4 h-4 animate-spin" />}
                {nuevaSq ? 'Crear SQ nueva' : 'Crear SQ'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
