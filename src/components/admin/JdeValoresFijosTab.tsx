import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Database, Eraser, Loader2, RotateCcw, Save, SlidersHorizontal, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface Props {
  onToast: (message: string, type: 'success' | 'error') => void;
}

interface CampoFijable {
  /** Llave del JSON que recibe JD Edwards. No cambiar: Railway la busca con este nombre. */
  clave: string;
  etiqueta: string;
  /** De dónde sale el valor cuando NO está fijado. */
  origen: string;
  ejemplo?: string;
  nota?: string;
}

/** Campos del ENCABEZADO de la orden (las partidas nunca se fijan). Mismo orden que CAMPOS_FIJABLES en Railway. */
const CAMPOS: CampoFijable[] = [
  { clave: 'Long_Address_Number_Sold_To', etiqueta: 'Número de cliente JDE', origen: 'Número de cliente de la cotización (o de la cuenta de Salesforce)', ejemplo: '1800199' },
  { clave: 'HdrBusinessUnit', etiqueta: 'Almacén', origen: 'Almacén configurado en Railway; si no hay, va vacío', ejemplo: ' 1080', nota: 'El ejemplo de Impulsora lo manda con un espacio al inicio.' },
  { clave: 'CustomerPO', etiqueta: 'Orden de compra del cliente', origen: 'Referencia de la cotización en QuoteAI', ejemplo: 'QAI-1797454390611' },
  { clave: 'Payment_Instrument', etiqueta: 'Instrumento de pago', origen: '03-Transferencia Electrónica de Fondos', ejemplo: '31- Intermediario de Pagos', nota: 'JD Edwards compara el texto letra por letra.' },
  { clave: 'Mailing_Name', etiqueta: 'Nombre del cliente', origen: 'Nombre de la cuenta en Salesforce' },
  { clave: 'Address_Line_1', etiqueta: 'Dirección, línea 1 (calle y número)', origen: 'Calle de facturación de la cuenta en Salesforce' },
  { clave: 'Address_Line_2', etiqueta: 'Dirección, línea 2 (no. exterior)', origen: 'Va vacía' },
  { clave: 'Address_Line_3', etiqueta: 'Dirección, línea 3 (no. interior)', origen: 'Va vacía' },
  { clave: 'Address_Line_4', etiqueta: 'Dirección, línea 4 (colonia)', origen: 'Colonia de la cuenta en Salesforce' },
  { clave: 'Postal_Code', etiqueta: 'Código postal', origen: 'Código postal de facturación de la cuenta en Salesforce' },
  { clave: 'City', etiqueta: 'Ciudad', origen: 'Ciudad de facturación de la cuenta en Salesforce' },
  { clave: 'State', etiqueta: 'Estado', origen: 'Estado de la cuenta en Salesforce, traducido con el diccionario de estados', ejemplo: 'NL' },
  { clave: 'Country', etiqueta: 'País', origen: 'País de la cuenta en Salesforce, traducido (México → MX)', ejemplo: 'MX' },
  { clave: 'County', etiqueta: 'Municipio', origen: 'Colonia de la cuenta en Salesforce (Salesforce no tiene municipio)' },
  { clave: 'P42101_Version', etiqueta: 'Versión del programa P42101', origen: 'SV9VTA75I', ejemplo: 'SV9VTA75I' },
];

type Valores = Record<string, string>;

const botonPrimario =
  'inline-flex items-center justify-center gap-2 h-9 px-3 bg-brand text-white font-semibold text-sm rounded-lg hover:bg-brand-deep disabled:opacity-60 disabled:cursor-not-allowed transition-colors';
const botonSecundario =
  'inline-flex items-center justify-center gap-2 h-9 px-3 bg-white text-ink-soft font-semibold text-sm rounded-lg border border-rule hover:bg-rule-soft disabled:opacity-60 disabled:cursor-not-allowed transition-colors';

const mensajeDe = (e: unknown) => (e as { message?: string })?.message || String(e);

/** Un campo cuenta como fijado solo si trae algo más que espacios. */
const estaFijado = (v: string | undefined) => typeof v === 'string' && v.trim() !== '';

/** Lo que se guarda: solo los campos fijados, con el texto EXACTO que se escribió (sin recortar). */
function paraGuardar(v: Valores): Valores {
  const out: Valores = {};
  for (const c of CAMPOS) if (estaFijado(v[c.clave])) out[c.clave] = v[c.clave];
  return out;
}

function deLaBase(crudo: unknown): Valores {
  const out: Valores = {};
  if (!crudo || typeof crudo !== 'object' || Array.isArray(crudo)) return out;
  const obj = crudo as Record<string, unknown>;
  for (const c of CAMPOS) {
    const v = obj[c.clave];
    if (typeof v === 'string' && estaFijado(v)) out[c.clave] = v;
    else if (typeof v === 'number') out[c.clave] = String(v);
  }
  return out;
}

export default function JdeValoresFijosTab({ onToast }: Props) {
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [guardados, setGuardados] = useState<Valores>({});
  const [borrador, setBorrador] = useState<Valores>({});
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const { data, error } = await supabase.from('app_settings').select('jde_sq_valores_fijos').eq('id', 1).maybeSingle();
        if (error) throw error;
        if (!vivo) return;
        const v = deLaBase(data?.jde_sq_valores_fijos);
        setGuardados(v);
        setBorrador(v);
      } catch (e) {
        if (vivo) setErrorCarga(mensajeDe(e));
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => { vivo = false; };
  }, []);

  const activos = useMemo(() => CAMPOS.filter((c) => estaFijado(guardados[c.clave])), [guardados]);
  const hayCambios = useMemo(() => JSON.stringify(paraGuardar(borrador)) !== JSON.stringify(paraGuardar(guardados)), [borrador, guardados]);
  const fijadosEnBorrador = CAMPOS.filter((c) => estaFijado(borrador[c.clave])).length;

  const guardar = async (valores: Valores) => {
    const limpio = paraGuardar(valores);
    setGuardando(true);
    try {
      const { data, error } = await supabase.from('app_settings').update({ jde_sq_valores_fijos: limpio }).eq('id', 1).select('id');
      if (error) throw error;
      if (!data || data.length === 0) throw new Error('No se encontró la configuración o no tienes permiso para modificarla.');
      setGuardados(limpio);
      setBorrador(limpio);
      const n = Object.keys(limpio).length;
      onToast(n === 0 ? 'Sin valores fijos: la SQ sale con los datos de Salesforce' : `${n} valor(es) fijo(s) guardado(s)`, 'success');
    } catch (e) {
      onToast(`Error al guardar: ${mensajeDe(e)}`, 'error');
    } finally {
      setGuardando(false);
    }
  };

  const encabezado = (
    <div className="mb-5">
      <h2 className="flex items-center gap-2 text-xl font-bold text-ink">
        <SlidersHorizontal className="w-5 h-5 text-brand" /> JD Edwards · Valores fijos de la SQ
      </h2>
      <p className="text-sm text-ink-faint mt-1 max-w-3xl">
        Para pruebas de la integración. Un campo <strong>vacío</strong> sale como siempre (de Salesforce o de la cotización).
        Un campo <strong>con valor</strong> se manda a JD Edwards exactamente como está escrito, en todas las SQ, sin validarlo.
        Las partidas (artículo, cantidad, precio y unidad) nunca se fijan.
      </p>
    </div>
  );

  if (cargando) {
    return (
      <div>
        {encabezado}
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-ink-faint">
          <Loader2 className="w-4 h-4 animate-spin" /> Cargando la configuración…
        </div>
      </div>
    );
  }

  if (errorCarga) {
    return (
      <div>
        {encabezado}
        <div className="flex items-start gap-3 p-4 rounded-card border border-warn/30 bg-warn-soft">
          <Database className="w-5 h-5 text-warn flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-warn">Falta ejecutar la migración 20261217120000_jde_sq_valores_fijos.sql</p>
            <p className="text-xs text-ink-soft mt-1 break-words">Detalle: {errorCarga}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {encabezado}

      {activos.length > 0 && (
        <div className="flex items-start gap-3 p-4 mb-5 rounded-card border border-warn/30 bg-warn-soft" role="alert">
          <AlertTriangle className="w-5 h-5 text-warn flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-warn">
              {activos.length === 1 ? 'Hay 1 valor fijo activo' : `Hay ${activos.length} valores fijos activos`}: aplican a TODAS las SQ, sin importar el cliente.
            </p>
            <p className="text-xs text-ink-soft mt-1">{activos.map((c) => c.etiqueta).join(' · ')}</p>
          </div>
        </div>
      )}

      <div className="border border-rule rounded-card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-rule-soft text-ink-faint text-xs uppercase tracking-wide">
            <tr>
              <th className="text-left font-semibold px-4 py-2.5 w-[30%]">Campo</th>
              <th className="text-left font-semibold px-4 py-2.5 w-[32%]">Sin fijar, sale de</th>
              <th className="text-left font-semibold px-4 py-2.5">Valor fijo</th>
            </tr>
          </thead>
          <tbody>
            {CAMPOS.map((c) => {
              const valor = borrador[c.clave] ?? '';
              const fijado = estaFijado(valor);
              const conEspacios = fijado && valor !== valor.trim();
              return (
                <tr key={c.clave} className="border-t border-rule align-top">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-ink">{c.etiqueta}</p>
                    <p className="font-mono text-[11px] text-ink-faint mt-0.5">{c.clave}</p>
                  </td>
                  <td className="px-4 py-3 text-ink-soft">
                    {c.origen}
                    {c.nota && <p className="text-xs text-ink-faint mt-1">{c.nota}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={valor}
                        onChange={(e) => setBorrador((b) => ({ ...b, [c.clave]: e.target.value }))}
                        placeholder={c.ejemplo ? `Vacío = sin fijar. Ej. «${c.ejemplo}»` : 'Vacío = sin fijar'}
                        aria-label={`Valor fijo de ${c.etiqueta}`}
                        className={`w-full h-9 px-3 rounded-lg border text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand/30 ${
                          fijado ? 'border-warn bg-warn-soft text-ink' : 'border-rule bg-white text-ink'
                        }`}
                        style={{ whiteSpace: 'pre' }}
                      />
                      {valor !== '' && (
                        <button
                          type="button"
                          onClick={() => setBorrador((b) => ({ ...b, [c.clave]: '' }))}
                          className="text-ink-faint hover:text-ink flex-shrink-0"
                          title="Quitar el valor fijo de este campo"
                          aria-label={`Quitar el valor fijo de ${c.etiqueta}`}
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {conEspacios && (
                      <p className="text-xs text-warn mt-1">Tiene espacios al inicio o al final: se mandan tal cual ({valor.length} caracteres).</p>
                    )}
                    {fijado && !conEspacios && (
                      <p className="text-xs text-ink-faint mt-1">{valor.length} caracteres</p>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-4">
        <button onClick={() => guardar(borrador)} disabled={guardando || !hayCambios} className={botonPrimario}>
          {guardando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Guardar
        </button>
        <button onClick={() => setBorrador(guardados)} disabled={guardando || !hayCambios} className={botonSecundario}>
          <RotateCcw className="w-4 h-4" /> Descartar cambios
        </button>
        <button
          onClick={() => guardar({})}
          disabled={guardando || (activos.length === 0 && fijadosEnBorrador === 0)}
          className={botonSecundario}
          title="Borra todos los valores fijos: la SQ vuelve a salir con los datos de Salesforce"
        >
          <Eraser className="w-4 h-4" /> Quitar todos los valores fijos
        </button>
        {hayCambios && <span className="text-xs text-warn">Hay cambios sin guardar.</span>}
      </div>

      <p className="text-xs text-ink-faint mt-4 max-w-3xl">
        Railway lee estos valores cada vez que se revisa o se crea una SQ: el cambio aplica de inmediato, sin reiniciar nada.
        En la Bitácora de la cotización, «Ver JSON» → «Detalle del servicio» muestra qué campos salieron de aquí.
      </p>
    </div>
  );
}
