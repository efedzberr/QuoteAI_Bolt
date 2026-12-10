import { pdf } from '@react-pdf/renderer';
import QuoteDocument from '../components/pdf/QuoteDocument';
import { supabase } from './supabase';
import { markJobSentToSalesforce } from './jobs';
import { registrarEnvioSf, enviosEnCurso, payloadParaLog, type OrigenEnvioSf, type RegistroEnvioSf } from './sfEnvios';
import { fetchCatalogoPdf, fetchDatosPdf } from './pdf/pdfCotizacion';
import { codigosCatalogo, usaCatalogo } from './pdf/pdfLinea';
import type { PdfConfig } from './pdf/pdfConfig';
import type { DatosPdf } from './pdf/pdfDatos';
import type { CuentaSalesforce } from './encabezadoCotizacion';

const RAILWAY_PRODUCTOS_SF_URL = 'https://quoteai-production.up.railway.app/products/create-in-salesforce';
const RAILWAY_ENVIO_SF_URL = 'https://quoteai-production.up.railway.app/quotes/send-to-salesforce';
const RAILWAY_PDF_SF_URL = 'https://quoteai-production.up.railway.app/quotes/upload-pdf';

export type FaseEnvioPantalla = 'products' | 'opportunity' | 'pdf';

/** Todo lo que necesita la cadena de envío. Lo arma la pantalla que la dispara (Validar productos o PDF). */
export interface ParametrosEnvioSf {
  origen: OrigenEnvioSf;
  /** Referencia de la cotización guardada. Sin ella no se marca el job ni se releen los datos del PDF. */
  jobReferencia?: string | null;
  /** Referencia de respaldo cuando la cotización aún no está guardada. */
  referenciaRespaldo?: string | null;
  jobId?: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  lines: any[];
  /** Base del PDF que se adjunta (se le sobreponen cliente, proyecto y partidas activas). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  quoteData: any;
  cliente: string;
  proyecto: string;
  noCliente: string | null;
  cuenta: CuentaSalesforce | null;
  /** Nombre de la cuenta cuando no hay cuenta de Salesforce guardada. */
  nombreCuentaRespaldo: string | null;
  subtotal: number;
  userEmail: string | null;
  moneda: string;
  tipoCambio: number | null;
  opportunityIdPrevio?: string | null;
  quoteIdPrevio?: string | null;
  pdfLogoUrl: string | null;
  pdfLogoWidthPx: number;
  pdfLogoHeightPx: number;
  pdfConfig: PdfConfig;
  /** Datos del PDF ya cargados; solo se usan si la cotización no está guardada. */
  datosPdfRespaldo: DatosPdf;
}

export interface AvisosEnvioSf {
  onFase?: (fase: FaseEnvioPantalla) => void;
  /** La oportunidad ya quedó en Salesforce (antes de adjuntar el PDF). */
  onEnviada?: (ids: { opportunityId: string; quoteId: string }) => void;
}

export interface ResultadoEnvioSfPantalla {
  ok: boolean;
  /** true cuando no se hizo nada porque ya había un envío en curso de esta cotización. */
  omitido?: boolean;
  message?: string;
  opportunityId?: string;
  quoteId?: string;
  pdfWarning?: string;
}

export interface ParametrosPdfSf {
  quoteId: string;
  jobReferencia?: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  lines: any[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  quoteData: any;
  cliente: string;
  proyecto: string;
  pdfLogoUrl: string | null;
  pdfLogoWidthPx: number;
  pdfLogoHeightPx: number;
  pdfConfig: PdfConfig;
  datosPdfRespaldo: DatosPdf;
}

/**
 * Arma el PDF de la cotización con los datos vigentes y lo sube a la cotización (Quote) de Salesforce.
 * Devuelve undefined si se adjuntó, o el aviso de por qué no. NUNCA lanza.
 * `inicioAviso` es como empieza el aviso ("La oportunidad se creo correctamente, pero el PDF").
 */
export async function adjuntarPdfEnSalesforce(p: ParametrosPdfSf, inicioAviso: string): Promise<string | undefined> {
  try {
    const activeLines = p.lines.filter((l) => !l.ignored);
    const pdfQuoteData = { ...p.quoteData, customerName: p.cliente, projectName: p.proyecto, lines: activeLines, totalLines: activeLines.length };
    // Marca, garantía y demás datos del catálogo, solo si alguna columna los usa
    const catalogo = usaCatalogo(p.pdfConfig) ? await fetchCatalogoPdf(codigosCatalogo(activeLines)) : {};
    // Se vuelven a leer: el ejecutivo pudo cambiar el encabezado después de abrir la pantalla
    const datosVigentes = p.jobReferencia ? await fetchDatosPdf(p.jobReferencia) : p.datosPdfRespaldo;
    const blob = await pdf(
      <QuoteDocument quoteData={pdfQuoteData} pdfLogoUrl={p.pdfLogoUrl} pdfLogoWidthPx={p.pdfLogoWidthPx} pdfLogoHeightPx={p.pdfLogoHeightPx} config={p.pdfConfig} datos={{ ...datosVigentes, catalogo }} />
    ).toBlob();

    const MAX_PDF_BYTES = 4 * 1024 * 1024;
    if (blob.size > MAX_PDF_BYTES) {
      const sizeMB = (blob.size / (1024 * 1024)).toFixed(1);
      return `${inicioAviso} pesa ${sizeMB} MB y supera el limite de 4 MB, por lo que no se adjunto.`;
    }
    const arrayBuffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const pdfBase64 = btoa(binary);

    const uploadResp = await fetch(RAILWAY_PDF_SF_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quoteId: p.quoteId, pdfBase64 }),
    });
    const uploadData = await uploadResp.json();

    if (!uploadData.success) {
      if (uploadData.tooLarge) {
        return `${inicioAviso} supera el limite de tamano permitido por Salesforce y no se adjunto.`;
      }
      return `${inicioAviso} no se pudo subir: ${uploadData.message || 'error desconocido'}.`;
    }
    return undefined;
  } catch (pdfErr) {
    return `${inicioAviso} no se pudo subir: ${(pdfErr as Error)?.message || 'error de conexion'}.`;
  }
}

export interface ParametrosActualizarPdfSf extends ParametrosPdfSf {
  jobId?: string | null;
  opportunityId?: string | null;
  noCliente: string | null;
  cuentaId?: string | null;
  subtotal: number;
  /** Por qué se vuelve a adjuntar (queda en el Monitor Salesforce). */
  motivo: string;
}

/**
 * Vuelve a adjuntar el PDF en Salesforce cuando cambió después del envío (p. ej. ya tiene su SQ de JD Edwards).
 * Queda registrado en el Monitor Salesforce. NUNCA lanza.
 */
export async function actualizarPdfEnSalesforce(p: ParametrosActualizarPdfSf): Promise<{ ok: boolean; message: string }> {
  const inicio = Date.now();
  const aviso = await adjuntarPdfEnSalesforce(p, 'El PDF');
  const mensaje = aviso ? `${p.motivo}: ${aviso}` : `${p.motivo}: PDF actualizado en Salesforce.`;
  await registrarEnvioSf({
    job_id: p.jobId ?? null,
    referencia: p.jobReferencia || '',
    nombre_proyecto: p.proyecto || null,
    cliente: p.cliente || null,
    no_cliente: p.noCliente,
    sf_account_id: p.cuentaId || null,
    origen: 'automatico',
    operacion: 'actualizar',
    resultado: aviso ? 'error' : 'exito',
    fase: 'pdf',
    lineas: p.lines.filter((l) => !l.ignored && l.matched_product_code).length,
    total: p.subtotal,
    productos_nuevos: 0,
    intentos: 1,
    mensaje,
    sf_opportunity_id: p.opportunityId || null,
    sf_quote_id: p.quoteId,
    pdf_adjuntado: !aviso,
    duracion_ms: Date.now() - inicio,
  });
  return { ok: !aviso, message: aviso || mensaje };
}

/**
 * Cadena completa de envío a Salesforce: productos nuevos → oportunidad/cotización → PDF adjunto.
 * Registra cada intento en el monitor (sf_envios_log). NUNCA lanza: el resultado regresa en el objeto.
 */
export async function enviarCotizacionASalesforce(p: ParametrosEnvioSf, avisos: AvisosEnvioSf = {}): Promise<ResultadoEnvioSfPantalla> {
  const inicio = Date.now();
  const { origen, lines, cuenta, userEmail } = p;
  const jobReferencia = p.jobReferencia || null;
  const ref = jobReferencia || p.referenciaRespaldo || '';
  if (enviosEnCurso.has(ref)) return { ok: false, omitido: true };
  enviosEnCurso.add(ref);

  const base: Omit<RegistroEnvioSf, 'resultado' | 'operacion'> = {
    job_id: p.jobId ?? null,
    referencia: ref,
    nombre_proyecto: p.proyecto || null,
    cliente: p.cliente || null,
    no_cliente: p.noCliente ?? cuenta?.noCliente ?? null,
    sf_account_id: cuenta?.id || null,
    origen,
    lineas: 0,
    total: p.subtotal,
    productos_nuevos: 0,
    intentos: 0,
  };
  const opportunityIdPrevio = p.opportunityIdPrevio || undefined;
  const quoteIdPrevio = p.quoteIdPrevio || undefined;
  const operacionPrevista: 'crear' | 'actualizar' = opportunityIdPrevio ? 'actualizar' : 'crear';

  let productosNuevosCreados = 0;
  let intentos = 0;
  let httpStatus: number | null = null;
  let respuestaCruda: unknown = null;
  let bodyEnviado: Record<string, unknown> | null = null;
  let productosEnviados: unknown[] | null = null;

  const registrar = (r: Pick<RegistroEnvioSf, 'resultado' | 'operacion'> & Partial<RegistroEnvioSf>) =>
    registrarEnvioSf({
      ...base,
      duracion_ms: Date.now() - inicio,
      productos_nuevos: productosNuevosCreados,
      intentos,
      http_status: httpStatus,
      payload_enviado: payloadParaLog(bodyEnviado) ?? (productosEnviados ? { productos: productosEnviados } : null),
      respuesta_sf: respuestaCruda ?? null,
      sf_opportunity_id: null,
      sf_quote_id: null,
      pdf_adjuntado: null,
      ...r,
    });

  try {
    let hadNewProducts = false;

    // --- PASO 1: productos nuevos en Salesforce ---
    avisos.onFase?.('products');
    try {
      const newProductLines = lines.filter(
        (l) => !l.ignored && l.badgeType === 'producto_nuevo' && l.matched_product_name
      );

      if (newProductLines.length > 0) {
        const uniqueDescs = [...new Set(newProductLines.map((l) => l.matched_product_name as string))];
        const { data: pendingProducts } = await supabase
          .from('productos_nuevos')
          .select('id, descripcion_corta, codigo, marca, categoria, unidad_medida, precio_unitario')
          .in('descripcion_corta', uniqueDescs)
          .eq('sincronizado_sf', false);

        if (pendingProducts && pendingProducts.length > 0) {
          const seenIds = new Set<string>();
          const productos = pendingProducts.filter((prod) => {
            if (seenIds.has(prod.id)) return false;
            seenIds.add(prod.id);
            return true;
          }).map((prod) => ({
            id: prod.id,
            descripcion_corta: prod.descripcion_corta,
            codigo: prod.codigo || '',
            marca: prod.marca || '',
            categoria: prod.categoria || '',
            unidad_medida: prod.unidad_medida,
            precio_unitario: Number(prod.precio_unitario),
          }));
          productosEnviados = productos;

          const createResp = await fetch(RAILWAY_PRODUCTOS_SF_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userEmail: userEmail || null, productos }),
          });
          const createData = await createResp.json();

          if (!createData.success) {
            const mensaje = `No se pudieron crear los productos nuevos en Salesforce: ${createData.message || 'error desconocido'}. No se creo la oportunidad.`;
            respuestaCruda = createData;
            await registrar({ resultado: 'error', fase: 'productos', operacion: operacionPrevista, mensaje });
            return { ok: false, message: mensaje };
          }

          hadNewProducts = true;
          productosNuevosCreados = productos.length;
          if (createData.idsEnviados && createData.idsEnviados.length > 0) {
            await supabase.from('productos_nuevos').update({ sincronizado_sf: true }).in('id', createData.idsEnviados);
          }
        }
      }
    } catch (err) {
      const mensaje = `No se pudieron crear los productos nuevos en Salesforce: ${(err as Error)?.message || 'error de conexion'}. No se creo la oportunidad.`;
      await registrar({ resultado: 'error', fase: 'productos', operacion: operacionPrevista, mensaje });
      return { ok: false, message: mensaje };
    }

    // --- PASO 2: oportunidad y cotización ---
    avisos.onFase?.('opportunity');
    if (hadNewProducts) {
      await new Promise((r) => setTimeout(r, 3000));
    }

    const validLines = lines
      .filter((l) => !l.ignored && l.matched_product_code)
      .map((l) => ({
        producto_codigo: l.matched_product_code,
        producto_descripcion: l.matched_product_name,
        unidad_medida: l.matched_unit_of_measure,
        cantidad: l.quantity,
        precio_unitario: l.matched_unit_price,
        total_linea: (l.quantity || 0) * (l.matched_unit_price || 0),
      }));
    base.lineas = validLines.length;

    const body: Record<string, unknown> = {
      userEmail: userEmail || null,
      referencia: ref || null,
      salesforceAccountId: cuenta?.id || null,
      noCliente: cuenta?.noCliente || null,
      ownerId: cuenta?.ownerId || null,
      accountName: cuenta?.name || p.nombreCuentaRespaldo || null,
      lineas: validLines,
      pdfBase64: null,
      opportunityId: opportunityIdPrevio || null,
      quoteId: quoteIdPrevio || null,
      monedaPropuesta: p.moneda,
      tipoCambioPropuesta: p.tipoCambio,
    };
    bodyEnviado = body;

    try {
      const MAX_ATTEMPTS = 3;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let lastData: any = null;
      let succeeded = false;

      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        intentos = attempt;
        const resp = await fetch(RAILWAY_ENVIO_SF_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        httpStatus = resp.status;
        lastData = await resp.json();
        respuestaCruda = lastData;
        if (lastData.success && lastData.salesforce?.success) {
          succeeded = true;
          break;
        }
        const errMsg = (lastData.salesforce?.message || lastData.message || '').toLowerCase();
        const isProductsNotFound = errMsg.includes('product') && errMsg.includes('not found');
        if (!isProductsNotFound || attempt === MAX_ATTEMPTS) break;
        await new Promise((r) => setTimeout(r, 3000));
      }

      if (succeeded) {
        const data = lastData;
        const operacion: string = data.salesforce.operacion || 'creada';
        const operacionLog: 'crear' | 'actualizar' = data.salesforce.operacion === 'actualizar' ? 'actualizar' : 'crear';
        const oppId: string = data.salesforce.opportunityId || '';
        const qId: string = data.salesforce.quoteId || '';
        if (jobReferencia && oppId) await markJobSentToSalesforce(jobReferencia, oppId, qId);
        avisos.onEnviada?.({ opportunityId: oppId, quoteId: qId });

        // --- PASO 3: PDF adjunto ---
        if (qId) {
          avisos.onFase?.('pdf');
          const pdfWarning = await adjuntarPdfEnSalesforce({
            quoteId: qId,
            jobReferencia,
            lines,
            quoteData: p.quoteData,
            cliente: p.cliente,
            proyecto: p.proyecto,
            pdfLogoUrl: p.pdfLogoUrl,
            pdfLogoWidthPx: p.pdfLogoWidthPx,
            pdfLogoHeightPx: p.pdfLogoHeightPx,
            pdfConfig: p.pdfConfig,
            datosPdfRespaldo: p.datosPdfRespaldo,
          }, 'La oportunidad se creo correctamente, pero el PDF');
          const successMsg = pdfWarning ? pdfWarning : hadNewProducts
            ? `Productos creados, oportunidad ${operacion} y PDF adjuntado correctamente.`
            : `Oportunidad ${operacion} y PDF adjuntado correctamente.`;
          await registrar({
            resultado: pdfWarning ? 'exito_con_aviso' : 'exito', fase: 'pdf', operacion: operacionLog,
            mensaje: successMsg, sf_opportunity_id: oppId || null, sf_quote_id: qId, pdf_adjuntado: !pdfWarning,
          });
          return { ok: true, message: successMsg, opportunityId: oppId, quoteId: qId, pdfWarning };
        }
        const mensaje = hadNewProducts
          ? `Productos creados y oportunidad ${operacion} en Salesforce.`
          : (data.salesforce.message || `Oportunidad ${operacion} en Salesforce`);
        await registrar({ resultado: 'exito', fase: 'oportunidad', operacion: operacionLog, mensaje,
          sf_opportunity_id: oppId || null, sf_quote_id: null, pdf_adjuntado: null });
        return { ok: true, message: mensaje, opportunityId: oppId, quoteId: qId || undefined };
      }
      const errMsg = lastData?.salesforce?.message || lastData?.message || 'Error al enviar a Salesforce';
      await registrar({ resultado: 'error', fase: 'oportunidad', operacion: operacionPrevista, mensaje: errMsg,
        sf_opportunity_id: lastData?.salesforce?.opportunityId || null, sf_quote_id: lastData?.salesforce?.quoteId || null });
      return { ok: false, message: errMsg };
    } catch (err) {
      await registrar({ resultado: 'error', fase: 'oportunidad', operacion: operacionPrevista,
        mensaje: 'No se pudo conectar al servidor: ' + ((err as Error)?.message || 'error de conexión') });
      return { ok: false, message: 'No se pudo conectar al servidor. Intenta de nuevo.' };
    }
  } finally {
    enviosEnCurso.delete(ref);
  }
}
