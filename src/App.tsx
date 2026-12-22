import { useState, useCallback, useEffect, useRef, type ComponentProps } from 'react';
import HomeDashboard from './components/HomeDashboard';
import QuoteUploadScreen from './components/QuoteUploadScreen';
import PayloadPreviewScreen from './components/PayloadPreviewScreen';
import QuoteReviewScreen from './components/QuoteReviewScreen';
import PDFPreviewScreen from './components/PDFPreviewScreen';
import { guardarCuentaCotizacion } from './lib/pdf/pdfCotizacion';
import AdminScreen from './components/AdminScreen';
import ClientesScreen from './components/ClientesScreen';
import CatalogScreen from './components/CatalogScreen';
import AuthScreen from './components/AuthScreen';
import SetPasswordScreen from './components/SetPasswordScreen';
import CambiarPasswordTemporalScreen from './components/CambiarPasswordTemporalScreen';
import ConfirmLinkScreen from './components/ConfirmLinkScreen';
import JobProgressScreen from './components/JobProgressScreen';
import AppLayout from './components/layout/AppLayout';
import { useAuth } from './hooks/useAuth';
import { supabase, isPasswordSetupRedirect, confirmLinkParams } from './lib/supabase';
import MfaEnroll from './components/MfaEnroll';
import MfaVerify from './components/MfaVerify';
import { createJob, updateJobPayload, updateJobPayloadDebounced, updateJobStatus, reopenJobForEdit, saveExtraccionOriginal, getJobByReferencia, guardarOrigenSolicitud, reemplazarExtraccion, guardarClienteYProyecto, type OrigenSolicitud } from './lib/jobs';
import { createJobLines, fetchJobLines, lineasDesdeExtraccion, type JobLine } from './lib/jobLines';
import type { Job } from './lib/jobs';
import type { UnidadesResueltas } from './lib/unidadesMedida';
import { cambiarClienteCotizacion, type CuentaSalesforce } from './lib/encabezadoCotizacion';

const PROCESSING_RULES = [
  'If the row does not contain a clear product request with a quantity, it is likely a header, title, or section label. In that case return: { "original_text": "<the row text>", "quantity": null, "unit_of_measure": null, "product_code_hint": null, "description": null, "keywords": [], "attributes": { "material": null, "size": null, "color": null, "other": null }, "notes": "SKIP - this row is a header or label, not a product" }',
  'If the original_text looks like a JSON object or contains multiple products concatenated together, extract only the FIRST product mentioned and ignore the rest.',
  'A valid product row must have at least a description and ideally a quantity.',
];

type Screen = 'home' | 'upload' | 'preview' | 'review' | 'generate' | 'admin' | 'job_progress' | 'catalogo' | 'clientes' | 'mfa_enroll' | 'mfa_verify';

function parseLineItem(line: any): any {
  if (typeof line === 'string') {
    try {
      return JSON.parse(line);
    } catch (e) {
      console.warn('[Parse] Failed to parse line as JSON string:', line, e);
      return line;
    }
  }
  if (line && typeof line === 'object' && 'value' in line && typeof line.value === 'string') {
    try {
      return JSON.parse(line.value);
    } catch (e) {
      console.warn('[Parse] Failed to parse line.value as JSON string:', line.value, e);
      return line;
    }
  }
  return line;
}

function mapLineFields(line: any): any {
  let parsed = parseLineItem(line);

  if (typeof parsed !== 'object' || parsed === null) {
    console.warn('[MapLine] Line is not an object after parsing:', parsed);
    return parsed;
  }

  const mapped: any = { ...parsed };

  if ('codigo' in mapped && !('matched_product_code' in mapped)) {
    mapped.matched_product_code = mapped.codigo;
  }
  if ('nombre_catalogo' in mapped && !('matched_product_name' in mapped)) {
    mapped.matched_product_name = mapped.nombre_catalogo;
  }
  if ('precio' in mapped && !('matched_unit_price' in mapped)) {
    const price = typeof mapped.precio === 'string' ? parseFloat(mapped.precio) : mapped.precio;
    mapped.matched_unit_price = isNaN(price) ? null : price;
  }
  if ('confianza' in mapped && !('confidence' in mapped)) {
    mapped.confidence = mapped.confianza;
  }
  if ('requiere_revision' in mapped && !('needs_review' in mapped)) {
    mapped.needs_review = mapped.requiere_revision;
  }
  if ('descripcion_original' in mapped && !('original_text' in mapped)) {
    mapped.original_text = mapped.descripcion_original;
  }

  if (!('original_code' in mapped)) {
    const originalCode =
      mapped.codigo_original ??
      mapped.CodigoOriginal ??
      mapped.original_code ??
      mapped.Codigo ??
      mapped.codigo_cliente ??
      null;
    mapped.original_code = originalCode ? String(originalCode).trim() || null : null;
  }

  if (!('quantity' in mapped) || mapped.quantity === undefined) {
    const qty = mapped.cant || mapped.Cant || mapped.cantidad || mapped.qty;
    mapped.quantity = qty !== undefined ? (typeof qty === 'string' ? parseFloat(qty) : qty) : 1;
    if (isNaN(mapped.quantity)) mapped.quantity = 1;
  }
  if (!('matched_unit_of_measure' in mapped)) {
    mapped.matched_unit_of_measure = mapped.unid || mapped.Unid || mapped.unidad_medida || 'PZA';
  }
  if (!('needs_review' in mapped)) {
    mapped.needs_review = false;
  }

  return mapped;
}

function normalizeResponse(data: any, customerName: string): any {
  if (!data || typeof data !== 'object') return data;

  if (!Array.isArray(data.lines) && typeof data.lines === 'object' && data.lines !== null) {
    console.log('[Normalize] Detected Make format with lines as object. Converting to array.');
    const linesArray = Object.values(data.lines);
    console.log('[Normalize] Converted lines object to array:', linesArray.length, 'items');
    data.lines = linesArray;
  }

  if (Array.isArray(data.lines)) {
    console.log('[Normalize] Processing lines array, first element:', data.lines[0]);

    const firstLine = data.lines[0];
    if (firstLine && typeof firstLine === 'object' && 'key' in firstLine && 'value' in firstLine) {
      console.log('[Normalize] Detected Make format with {key, value} objects. Extracting values.');
      data.lines = data.lines.map((item: any) => mapLineFields(item.value || item));
    } else {
      data.lines = data.lines.map(mapLineFields);
    }
  }

  if (!data.quoteReference) {
    data.quoteReference = `QAI-${Date.now()}`;
  }
  if (!data.customerName) {
    data.customerName = customerName;
  }
  if (!data.generatedDate) {
    data.generatedDate = new Date().toLocaleDateString('es-MX');
  }
  if (!data.totalLines && data.lines) {
    data.totalLines = data.total || data.lines.length;
  }
  if (!data.currency) {
    data.currency = 'MXN';
  }
  if (data.subtotal === undefined) {
    data.subtotal = data.lines
      ? data.lines.reduce((sum: number, l: any) => {
          if (l.ignored) return sum;
          return sum + (l.quantity || 0) * (l.matched_unit_price || 0);
        }, 0)
      : 0;
  }

  return data;
}

interface UploadData {
  origenSolicitud?: OrigenSolicitud;
  textoOriginal?: string | null;
  customerName: string;
  projectName: string;
  rows: Record<string, any>[];
  rawDoclingResponse?: any;
  mappingNotice?: string;
  salesforceAccount?: {
    id: string;
    noCliente: string;
    name: string;
    estado: string;
    calle: string;
    ownerId: string;
  };
}

function App() {
  const auth = useAuth();
  const [currentScreen, setCurrentScreen] = useState<Screen>('home');
  const [uploadData, setUploadData] = useState<UploadData | null>(null);
  const [webhookResponse, setWebhookResponse] = useState<any>(null);
  const [rawResponse, setRawResponse] = useState<string>('');
  const [webhookError, setWebhookError] = useState<string | null>(null);
  const [approvedData, setApprovedData] = useState<{ lines: any[]; quoteData: any } | null>(null);
  const [editedQuoteData, setEditedQuoteData] = useState<any>(null);
  const [manualQuoteData, setManualQuoteData] = useState<any>(null);
  const [manualAccount, setManualAccount] = useState<CuentaSalesforce | null>(null);
  const creandoManualRef = useRef(false);
  const [reexecJob, setReexecJob] = useState<any>(null);
  const [resumeExtraction, setResumeExtraction] = useState<{ rows: any[]; customerName: string } | null>(null);
  const [jobReferencia, setJobReferencia] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [progressJob, setProgressJob] = useState<Job | null>(null);
  const [projectName, setProjectName] = useState('');
  const [reviewReadOnly, setReviewReadOnly] = useState(false);
  const [reviewPestana, setReviewPestana] = useState<'final' | 'pdf'>('final');
  const [reviewKey, setReviewKey] = useState(0);
  const [needsPasswordSet, setNeedsPasswordSet] = useState(isPasswordSetupRedirect);
  const [confirmLink, setConfirmLink] = useState(confirmLinkParams);
  // Evita que el evento PASSWORD_RECOVERY vuelva a pedir la contrasena despues de definirla
  const passwordDoneRef = useRef(false);
  const [mfaStatus, setMfaStatus] = useState<'loading' | 'aal2' | 'needs_enroll' | 'needs_verify' | 'exento'>('loading');
  const [pwdTemporal, setPwdTemporal] = useState<'loading' | 'si' | 'no'>('loading');
  const [pwdUsuario, setPwdUsuario] = useState<string | null>(null);
  const [mfaExentoHasta, setMfaExentoHasta] = useState<string | null>(null);
  const [mfaNextLevel, setMfaNextLevel] = useState<'aal1' | 'aal2' | null>(null);

  const checkMfaLevel = useCallback(async () => {
    setMfaStatus('loading');
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data) { setMfaStatus('needs_enroll'); return; }
    setMfaNextLevel((data.nextLevel as 'aal1' | 'aal2') ?? null);
    if (data.currentLevel === 'aal2') {
      setMfaExentoHasta(null);
      setMfaStatus('aal2');
      supabase.rpc('terminar_mi_exencion_mfa').then(({ error: e }) => {
        if (e) console.warn('[mfa] terminar_mi_exencion_mfa', e);
      });
      return;
    }
    const { data: hasta } = await supabase.rpc('mi_exencion_mfa');
    if (hasta) { setMfaExentoHasta(hasta as string); setMfaStatus('exento'); return; }
    setMfaExentoHasta(null);
    if (data.nextLevel === 'aal2') { setMfaStatus('needs_verify'); return; }
    setMfaStatus('needs_enroll');
  }, []);

  useEffect(() => {
    if (auth.session && !auth.loading && !needsPasswordSet) {
      checkMfaLevel();
    } else if (!auth.session && !auth.loading) {
      setMfaStatus('loading');
    }
  }, [auth.session, auth.loading, needsPasswordSet, checkMfaLevel]);

  useEffect(() => {
    if (mfaStatus !== 'exento' || !mfaExentoHasta) return;
    const ms = Math.max(0, new Date(mfaExentoHasta).getTime() - Date.now()) + 1000;
    const timer = setTimeout(checkMfaLevel, ms);
    return () => clearTimeout(timer);
  }, [mfaStatus, mfaExentoHasta, checkMfaLevel]);

  useEffect(() => {
    const handler = () => {
      setMfaStatus(mfaNextLevel === 'aal2' ? 'needs_verify' : 'needs_enroll');
    };
    window.addEventListener('mfa:configurar', handler);
    return () => window.removeEventListener('mfa:configurar', handler);
  }, [mfaNextLevel]);

  useEffect(() => {
    const usuarioId = auth.user?.id;
    if (!usuarioId) { setPwdUsuario(null); setPwdTemporal('loading'); return; }
    if (needsPasswordSet || (mfaStatus !== 'aal2' && mfaStatus !== 'exento') || pwdUsuario === usuarioId) return;
    let vigente = true;
    setPwdTemporal('loading');
    const revisar = async () => {
      let resultado: 'si' | 'no' = 'no';
      try {
        const { data: vista } = await supabase.rpc('vista_actual');
        if (!vista) {
          const { data, error } = await supabase.rpc('debo_cambiar_password');
          if (error) console.warn('[password] No se pudo revisar la contraseña temporal.', error);
          else if (data === true) resultado = 'si';
        }
      } catch (cause) { console.warn('[password] No se pudo revisar la contraseña temporal.', cause); }
      if (vigente) { setPwdUsuario(usuarioId); setPwdTemporal(resultado); }
    };
    void revisar();
    return () => { vigente = false; };
  }, [auth.user?.id, mfaStatus, needsPasswordSet, pwdUsuario]);

  // Detect invite/recovery flow from URL hash or query params
  useEffect(() => {
    if (confirmLinkParams) return;
    const hash = window.location.hash;
    const search = window.location.search;
    if (hash.includes('type=invite') || hash.includes('type=recovery') ||
        search.includes('type=invite') || search.includes('type=recovery')) {
      setNeedsPasswordSet(true);
    }
  }, []);

  // Listen for PASSWORD_RECOVERY event from Supabase auth
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY' && !passwordDoneRef.current) {
        setNeedsPasswordSet(true);
      }
    });
    return () => { sub.subscription.unsubscribe(); };
  }, []);

  const handleExtractionComplete = useCallback((rows: any[], customerName: string, projectNameArg: string, captura?: { origenSolicitud: OrigenSolicitud; textoOriginal?: string | null }) => {
    const origen = { origen: captura?.origenSolicitud || 'archivo' as const, textoOriginal: captura?.textoOriginal ?? null };
    // La cotización ya existe: el ejecutivo quitó el archivo (o el texto) y procesó otro.
    // La lectura nueva reemplaza a la anterior en la MISMA cotización; no se crea otra.
    if (jobId) {
      reemplazarExtraccion(jobId, rows, origen);
      return;
    }

    const upperCustomer = customerName.toLocaleUpperCase('es-MX');
    const ref = `QAI-${Date.now()}`;
    const proyecto = (projectNameArg || projectName || '').trim();
    setProjectName(proyecto);
    setJobReferencia(ref);
    createJob(ref, upperCustomer, proyecto || undefined).then((job) => {
      if (job) {
        setJobId(job.id);
        updateJobStatus(ref, 'extraccion');
        updateJobPayloadDebounced(ref, rows, rows.length);
        createJobLines(job.id, lineasDesdeExtraccion(job.id, rows));
        saveExtraccionOriginal(job.id, rows);
        guardarOrigenSolicitud({ id: job.id }, captura?.origenSolicitud || 'archivo', captura?.textoOriginal);
      }
    });
  }, [jobId, projectName]);

  const handleFileReady = useCallback((data: UploadData) => {
    const upperCustomer = data.customerName.toLocaleUpperCase('es-MX');
    const normalizedData = { ...data, customerName: upperCustomer };
    setUploadData(normalizedData);
    setProjectName(data.projectName || '');
    setWebhookResponse(null);
    setRawResponse('');
    setWebhookError(null);
    setCurrentScreen('preview');

    if (jobReferencia) {
      updateJobStatus(jobReferencia, 'revision_datos');
      // Cliente y proyecto definitivos: la cotización pudo crearse cuando el ejecutivo apenas iba en la primera letra
      guardarClienteYProyecto(jobReferencia, upperCustomer, data.projectName || '');
      // Copia de la cuenta de Salesforce elegida: de ahí toma el PDF los datos del cliente
      if (data.salesforceAccount) guardarCuentaCotizacion(jobReferencia, data.salesforceAccount);
      guardarOrigenSolicitud({ referencia: jobReferencia }, data.origenSolicitud || 'archivo', data.textoOriginal);
    }
  }, [jobReferencia]);

  const handleCreateManualQuote = useCallback(async (customerName: string, projectNameArg: string, cuentaElegida?: object) => {
    if (creandoManualRef.current) return; // evita dos cotizaciones por doble clic
    creandoManualRef.current = true;
    try {
      const cuenta = (cuentaElegida as CuentaSalesforce | undefined) ?? null;
      const upperCustomer = customerName.toLocaleUpperCase('es-MX');
      const ref = `QAI-MANUAL-${Date.now()}`;

      // 1) La cotización manual se guarda como cualquier otra: sin job no se puede validar ni guardar líneas
      const job = await createJob(ref, upperCustomer, projectNameArg || undefined);
      if (!job) {
        window.alert('No se pudo crear la cotización manual. Revisa tu conexión e inténtalo de nuevo.');
        return;
      }

      // 2) Cliente, número de cliente, grupo de precios y cuenta de Salesforce (misma función que "Cambiar cliente")
      const { error: errorCliente } = await cambiarClienteCotizacion(ref, upperCustomer, cuenta, true);
      if (errorCliente) {
        console.error('[manual] no se pudo asignar el cliente a la cotización manual:', errorCliente);
        if (cuenta) await guardarCuentaCotizacion(ref, cuenta);
      }

      // 3) La cotización manual entra directo a la etapa de validación
      await updateJobStatus(ref, 'validacion');

      setProjectName(projectNameArg);
      setJobReferencia(ref);
      setJobId(job.id);
      setManualAccount(cuenta);
      setManualQuoteData({
        status: 'manual',
        quoteReference: ref,
        customerName: upperCustomer,
        projectName: projectNameArg,
        generatedDate: new Date().toLocaleDateString('es-MX'),
        totalLines: 0,
        flaggedLines: 0,
        subtotal: 0,
        currency: 'MXN',
        lines: [],
      });
      setCurrentScreen('review');
    } finally {
      creandoManualRef.current = false;
    }
  }, []);

  const handleConfirmSend = useCallback((editedRows: Record<string, any>[], unidadesResueltas?: UnidadesResueltas) => {
    if (!uploadData) return;

    if (jobReferencia) {
      updateJobStatus(jobReferencia, 'matching');
    }

    const sanitizedRows = editedRows.map((row: any) => {
      const cantInt = Math.max(1, Math.round(parseFloat(row?.Cant) || 1));
      return { ...row, Cant: String(cantInt) };
    });

    fetch('https://quoteai-production.up.railway.app/match/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        referencia: jobReferencia,
        customerName: uploadData.customerName,
        projectName: projectName || '',
        noCliente: uploadData.salesforceAccount?.noCliente || null,
        rows: sanitizedRows,
        unidadesResueltas: unidadesResueltas || {},
      }),
    }).catch((err) => {
      console.error('[match/start] Error:', err);
    });

    const jobForProgress: Job = {
      id: jobId || '',
      referencia: jobReferencia || '',
      cliente: uploadData.customerName,
      status: 'matching',
      total_lineas: sanitizedRows.length,
      progreso: 0,
      payload: null,
      error: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    setProgressJob(jobForProgress);
    setCurrentScreen('job_progress');
    setUploadData(null);
    setWebhookResponse(null);
    setRawResponse('');
    setWebhookError(null);
  }, [uploadData, jobReferencia, jobId]);




  const handleBackToUpload = useCallback(() => {
    setCurrentScreen('upload');
    setUploadData(null);
    setWebhookResponse(null);
    setRawResponse('');
    setWebhookError(null);
    setApprovedData(null);
    setEditedQuoteData(null);
    setManualQuoteData(null);
    setJobReferencia(null);
    setJobId(null);
    setResumeExtraction(null);
    setReviewReadOnly(false);
    setProjectName('');
  }, []);

  // Deja la app lista para una cotización nueva: ningún dato de la cotización anterior se reutiliza
  const iniciarCotizacionNueva = useCallback(() => {
    setUploadData(null);
    setWebhookResponse(null);
    setRawResponse('');
    setWebhookError(null);
    setApprovedData(null);
    setEditedQuoteData(null);
    setManualQuoteData(null);
    setReexecJob(null);
    setProgressJob(null);
    setJobReferencia(null);
    setJobId(null);
    setResumeExtraction(null);
    setReviewReadOnly(false);
    setProjectName('');
    setCurrentScreen('upload');
  }, []);

  const handleBackToPreview = useCallback(() => {
    if (uploadData) {
      setWebhookResponse(null);
      setRawResponse('');
      setWebhookError(null);
      setCurrentScreen('preview');
      if (jobReferencia) {
        updateJobStatus(jobReferencia, 'revision_datos');
      }
    } else {
      setCurrentScreen('home');
    }
  }, [uploadData, jobReferencia]);

  const abrirRevisionSoloLectura = useCallback(async (idJob: string, referencia: string, cliente: string, pestana: 'final' | 'pdf', proyecto?: string): Promise<boolean> => {
      const jobLines = await fetchJobLines(idJob);
      if (!jobLines.length) return false;
      {
          const editedLines = jobLines.map((jl: JobLine) => ({
            original_text: jl.descripcion_original || '',
            original_code: jl.codigo_original || null,
            quantity: jl.cantidad || 1,
            matched_product_code: jl.producto_codigo || null,
            matched_product_name: jl.producto_descripcion || null,
            matched_unit_price: jl.precio_unitario ?? null,
            matched_unit_of_measure: jl.unidad_medida || jl.unidad_original || 'PZA',
            confidence: jl.confianza ?? 0,
            needs_review: jl.requiere_revision,
            ignored: jl.estado === 'ignorada',
            approved: jl.estado === 'aprobada',
            badgeType: jl.origen === 'manual' ? 'manual' : jl.origen === 'producto_nuevo' ? 'producto_nuevo' : undefined,
            comentario: jl.comentario || null,
            precio_lista: jl.precio_lista ?? null,
            precio_grupo: jl.precio_grupo ?? null,
            descuento_pct: jl.descuento_pct ?? null,
            inventario_total: jl.inventario_total ?? null,
            inventario_almacenes: jl.inventario_almacenes ?? null,
            cantidad_original: jl.cantidad_original ?? null,
            conv_factor: jl.conv_factor ?? null,
            conv_unidad_cliente: jl.conv_unidad_cliente ?? null,
            _lineIndex: jl.line_index,
          }));
          const originalLines = jobLines.map((jl: JobLine) => ({
            original_text: jl.descripcion_original || '',
            original_code: jl.codigo_original || null,
            quantity: jl.cantidad || 1,
            matched_product_code: jl.codigo_original || null,
            matched_product_name: jl.descripcion_original || null,
            matched_unit_price: null,
            matched_unit_of_measure: jl.unidad_original || jl.unidad_medida || 'PZA',
            confidence: 0,
            needs_review: false,
            ignored: false,
            approved: false,
            _lineIndex: jl.line_index,
          }));
          const customerName = cliente;
          const originalQuoteData = {
            status: 'completada',
            quoteReference: referencia,
            customerName,
            projectName: proyecto ?? (projectName || ''),
            generatedDate: new Date().toLocaleDateString('es-MX'),
            totalLines: originalLines.length,
            currency: 'MXN',
            subtotal: 0,
            lines: originalLines,
          };
          const editedQuote = {
            status: 'completada',
            quoteReference: referencia,
            customerName,
            projectName: proyecto ?? (projectName || ''),
            generatedDate: new Date().toLocaleDateString('es-MX'),
            totalLines: editedLines.length,
            currency: 'MXN',
            subtotal: editedLines.reduce((sum: number, l: any) => {
              if (l.ignored) return sum;
              return sum + (l.quantity || 0) * (l.matched_unit_price || 0);
            }, 0),
            lines: editedLines,
          };
          setWebhookResponse(originalQuoteData);
          setEditedQuoteData(editedQuote);
          setRawResponse(JSON.stringify(editedQuote));
          setApprovedData(null);
          setManualQuoteData(null);
          setReviewReadOnly(true);
          setReviewPestana(pestana);
          setReviewKey((key) => key + 1);
          setCurrentScreen('review');
          return true;
      }
  }, [projectName]);

  const handleBackFromPdfToReview = useCallback(async () => {
    if (jobId && jobReferencia && await abrirRevisionSoloLectura(jobId, jobReferencia, approvedData?.quoteData?.customerName || '', 'final')) return;
    setCurrentScreen('review');
  }, [jobId, jobReferencia, approvedData, abrirRevisionSoloLectura]);

  const handleApproved = useCallback(async (approvedLines: any[], quoteData: any) => {
    const edited = { ...quoteData, lines: approvedLines };
    if (jobReferencia) {
      await updateJobStatus(jobReferencia, 'pdf_generado', { payload: edited });
      if (jobId && await abrirRevisionSoloLectura(jobId, jobReferencia, quoteData.customerName, 'pdf', quoteData.projectName || undefined)) return;
    }
    setApprovedData({ lines: approvedLines, quoteData: edited });
    setEditedQuoteData(edited);
    setCurrentScreen('generate');
  }, [jobReferencia, jobId, abrirRevisionSoloLectura]);

  const handleReexecNewQuote = useCallback(() => {
    if (!reexecJob) return;
    const newRef = `QAI-${Date.now()}`;
    const cliente = reexecJob.cliente || '';
    setReexecJob(null);
    setJobReferencia(newRef);
    createJob(newRef, cliente).then((job) => {
      if (job) {
        setJobId(job.id);
        // La cotización nueva conserva la cuenta de la original
        if (reexecJob.cuenta_sf) guardarCuentaCotizacion(newRef, reexecJob.cuenta_sf);
        guardarOrigenSolicitud({ id: job.id }, reexecJob.origen_solicitud || 'archivo', reexecJob.texto_original);
        if (reexecJob.extraccion_original) {
          saveExtraccionOriginal(job.id, reexecJob.extraccion_original);
        }
        if (reexecJob.payload) {
          updateJobPayload(newRef, reexecJob.payload, reexecJob.total_lineas || 0);
          updateJobStatus(newRef, 'revision_datos');
          const rows = reexecJob.payload.rows || reexecJob.payload.lines || [];
          setUploadData({ customerName: cliente, projectName: reexecJob.nombre_proyecto || '', rows });
          setCurrentScreen('preview');
        }
      }
    });
  }, [reexecJob]);

  const handleReexecSameJob = useCallback(() => {
    if (!reexecJob) return;
    const ref = reexecJob.referencia;
    setJobReferencia(ref);
    setJobId(reexecJob.id);
    setReexecJob(null);
    updateJobStatus(ref, 'validacion');
    fetchJobLines(reexecJob.id).then((jobLines) => {
      if (jobLines.length > 0) {
        const reconstructedLines = jobLines.map((jl: JobLine) => ({
          original_text: jl.descripcion_original || '',
          original_code: jl.codigo_original || null,
          quantity: jl.cantidad || 1,
          matched_product_code: jl.producto_codigo || null,
          matched_product_name: jl.producto_descripcion || null,
          matched_unit_price: jl.precio_unitario ?? null,
          matched_unit_of_measure: jl.unidad_medida || jl.unidad_original || 'PZA',
          confidence: jl.confianza ?? 0,
          needs_review: jl.requiere_revision,
          ignored: jl.estado === 'ignorada',
          approved: jl.estado === 'aprobada',
          badgeType: jl.origen === 'manual' ? 'manual' : jl.origen === 'producto_nuevo' ? 'producto_nuevo' : undefined,
          comentario: jl.comentario || null,
          precio_lista: jl.precio_lista ?? null,
          precio_grupo: jl.precio_grupo ?? null,
          descuento_pct: jl.descuento_pct ?? null,
          inventario_total: jl.inventario_total ?? null,
          inventario_almacenes: jl.inventario_almacenes ?? null,
          cantidad_original: jl.cantidad_original ?? null,
          conv_factor: jl.conv_factor ?? null,
          conv_unidad_cliente: jl.conv_unidad_cliente ?? null,
          _lineIndex: jl.line_index,
        }));
        const quoteData = {
          quoteReference: ref,
          customerName: reexecJob.cliente || '',
          projectName: reexecJob.nombre_proyecto || '',
          generatedDate: new Date(reexecJob.created_at).toLocaleDateString('es-MX'),
          totalLines: reconstructedLines.length,
          currency: 'MXN',
          subtotal: reconstructedLines.reduce((sum: number, l: any) => {
            if (l.ignored) return sum;
            return sum + (l.quantity || 0) * (l.matched_unit_price || 0);
          }, 0),
          lines: reconstructedLines,
        };
        setWebhookResponse(quoteData);
        setRawResponse(JSON.stringify(quoteData));
        setReviewReadOnly(false);
        setCurrentScreen('review');
      }
    });
  }, [reexecJob]);

  const openJobResults = useCallback((job: Job) => {
    setJobReferencia(job.referencia);
    setJobId(job.id);
    fetchJobLines(job.id).then((jobLines) => {
      if (jobLines.length > 0) {
        const editedLines = jobLines.map((jl: JobLine) => ({
          original_text: jl.descripcion_original || '',
          original_code: jl.codigo_original || null,
          quantity: jl.cantidad || 1,
          matched_product_code: jl.producto_codigo || null,
          matched_product_name: jl.producto_descripcion || null,
          matched_unit_price: jl.precio_unitario ?? null,
          matched_unit_of_measure: jl.unidad_medida || jl.unidad_original || 'PZA',
          confidence: jl.confianza ?? 0,
          needs_review: jl.requiere_revision,
          ignored: jl.estado === 'ignorada',
          approved: jl.estado === 'aprobada',
          badgeType: jl.origen === 'manual' ? 'manual' : jl.origen === 'producto_nuevo' ? 'producto_nuevo' : undefined,
          comentario: jl.comentario || null,
          precio_lista: jl.precio_lista ?? null,
          precio_grupo: jl.precio_grupo ?? null,
          descuento_pct: jl.descuento_pct ?? null,
          inventario_total: jl.inventario_total ?? null,
          inventario_almacenes: jl.inventario_almacenes ?? null,
          cantidad_original: jl.cantidad_original ?? null,
          conv_factor: jl.conv_factor ?? null,
          conv_unidad_cliente: jl.conv_unidad_cliente ?? null,
          _lineIndex: jl.line_index,
        }));

        const originalLines = jobLines.map((jl: JobLine) => ({
          original_text: jl.descripcion_original || '',
          original_code: jl.codigo_original || null,
          quantity: jl.cantidad || 1,
          matched_product_code: jl.codigo_original || null,
          matched_product_name: jl.descripcion_original || null,
          matched_unit_price: null,
          matched_unit_of_measure: jl.unidad_original || jl.unidad_medida || 'PZA',
          confidence: 0,
          needs_review: false,
          ignored: false,
          approved: false,
          _lineIndex: jl.line_index,
        }));

        const originalQuoteData = {
          status: job.status,
          quoteReference: job.referencia,
          customerName: job.cliente || '',
          projectName: job.nombre_proyecto || '',
          generatedDate: new Date(job.created_at).toLocaleDateString('es-MX'),
          totalLines: originalLines.length,
          currency: 'MXN',
          subtotal: 0,
          lines: originalLines,
        };

        const editedQuote = {
          status: job.status,
          quoteReference: job.referencia,
          customerName: job.cliente || '',
          projectName: job.nombre_proyecto || '',
          generatedDate: new Date(job.created_at).toLocaleDateString('es-MX'),
          totalLines: editedLines.length,
          currency: 'MXN',
          subtotal: editedLines.reduce((sum: number, l: any) => {
            if (l.ignored) return sum;
            return sum + (l.quantity || 0) * (l.matched_unit_price || 0);
          }, 0),
          lines: editedLines,
        };

        setWebhookResponse(originalQuoteData);
        setEditedQuoteData(editedQuote);
        setRawResponse(JSON.stringify(editedQuote));
        setProgressJob(null);
        setReviewReadOnly(false);
        setCurrentScreen('review');
      } else {
        alert('Esta cotizacion quedo incompleta durante el procesamiento y no tiene lineas guardadas. Puedes eliminarla con el boton de basura en su fila del Tablero.');
      }
    });
  }, []);

  const openJobPdf = useCallback((job: Job) => {
    setJobReferencia(job.referencia);
    setJobId(job.id);
    abrirRevisionSoloLectura(job.id, job.referencia, job.cliente || '', 'pdf', job.nombre_proyecto || '').then((abierta) => {
      if (abierta) return;
      if (job.payload) {
        const normalized = normalizeResponse(job.payload, job.cliente || '');
        setApprovedData({ lines: normalized.lines || [], quoteData: normalized });
        setEditedQuoteData(normalized);
        setCurrentScreen('generate');
      } else {
        alert('Esta cotizacion no tiene datos para mostrar. Puedes eliminarla con el boton de basura en su fila del Tablero.');
      }
    });
  }, [abrirRevisionSoloLectura]);

  const handleEditQuote = useCallback(async () => {
    if (!jobReferencia || !jobId) return;
    await reopenJobForEdit(jobReferencia);
    fetchJobLines(jobId).then((jobLines) => {
      if (jobLines.length > 0) {
        const editedLines = jobLines.map((jl: JobLine) => ({
          original_text: jl.descripcion_original || '',
          original_code: jl.codigo_original || null,
          quantity: jl.cantidad || 1,
          matched_product_code: jl.producto_codigo || null,
          matched_product_name: jl.producto_descripcion || null,
          matched_unit_price: jl.precio_unitario ?? null,
          matched_unit_of_measure: jl.unidad_medida || jl.unidad_original || 'PZA',
          confidence: jl.confianza ?? 0,
          needs_review: false,
          ignored: jl.estado === 'ignorada',
          approved: jl.estado === 'aprobada',
          badgeType: jl.origen === 'manual' ? 'manual' : jl.origen === 'producto_nuevo' ? 'producto_nuevo' : undefined,
          comentario: jl.comentario || null,
          precio_lista: jl.precio_lista ?? null,
          precio_grupo: jl.precio_grupo ?? null,
          descuento_pct: jl.descuento_pct ?? null,
          inventario_total: jl.inventario_total ?? null,
          inventario_almacenes: jl.inventario_almacenes ?? null,
          cantidad_original: jl.cantidad_original ?? null,
          conv_factor: jl.conv_factor ?? null,
          conv_unidad_cliente: jl.conv_unidad_cliente ?? null,
          _lineIndex: jl.line_index,
        }));

        const editedQuote = {
          status: 'validacion',
          quoteReference: jobReferencia,
          customerName: editedQuoteData?.customerName || webhookResponse?.customerName || '',
          projectName: projectName || '',
          generatedDate: new Date().toLocaleDateString('es-MX'),
          totalLines: editedLines.length,
          currency: 'MXN',
          subtotal: editedLines.reduce((sum: number, l: any) => {
            if (l.ignored) return sum;
            return sum + (l.quantity || 0) * (l.matched_unit_price || 0);
          }, 0),
          lines: editedLines,
        };

        setWebhookResponse(editedQuote);
        setEditedQuoteData(editedQuote);
        setRawResponse(JSON.stringify(editedQuote));
        setReviewReadOnly(false);
        setApprovedData(null);
        setCurrentScreen('review');
      }
    });
  }, [jobReferencia, jobId, editedQuoteData, webhookResponse]);

  // El ejecutivo cambió un dato del encabezado en Validar productos.
  // recargarLineas = true cuando cambió el cliente: los precios se recalcularon y hay que volver a leer las líneas.
  const handleEncabezadoGuardado = useCallback(async (recargarLineas: boolean) => {
    if (!jobReferencia) return;
    const job = await getJobByReferencia(jobReferencia);
    if (!job) return;
    setProjectName(job.nombre_proyecto || '');
    // Proyecto, transporte y orden de compra no tocan las líneas: no se vuelven a leer
    if (recargarLineas) openJobResults(job);
  }, [jobReferencia, openJobResults]);

  const navigateToJobScreen = useCallback((job: Job) => {
    const s = job.status;
    setJobReferencia(job.referencia);
    setJobId(job.id);

    if (s === 'extraccion_completada' || s === 'extraccion') {
      const rows = job.payload?.rows || (Array.isArray(job.payload) ? job.payload : []);
      setResumeExtraction({ rows, customerName: job.cliente || '' });
      setCurrentScreen('upload');
    } else if (s === 'revision_datos') {
      if (job.payload) {
        const rows = job.payload.rows || (Array.isArray(job.payload) ? job.payload : []);
        setUploadData({ customerName: job.cliente || '', projectName: job.nombre_proyecto || '', rows });
        setCurrentScreen('preview');
      }
    } else if (s === 'matching' || s === 'procesando') {
      setProgressJob(job);
      setCurrentScreen('job_progress');
    } else if (s === 'matching_completado' || s === 'validacion' || s === 'en_revision' || s === 'enviado_validacion' || s === 'completada' || s === 'completado') {
      openJobResults(job);
    } else if (s === 'pdf_generado') {
      openJobPdf(job);
    } else if (s === 'error') {
      setProgressJob(job);
      setCurrentScreen('job_progress');
    } else {
      setProgressJob(job);
      setCurrentScreen('job_progress');
    }
  }, [openJobResults, openJobPdf]);

  const handleJobClick = useCallback((job: Job) => {
    navigateToJobScreen(job);
  }, [navigateToJobScreen]);

  // Enlace de acceso a prueba de escaneres: el token se verifica al presionar el boton
  if (confirmLink) {
    return (
      <ConfirmLinkScreen
        tokenHash={confirmLink.tokenHash}
        type={confirmLink.type}
        onVerified={() => {
          passwordDoneRef.current = false;
          setNeedsPasswordSet(true);
          setConfirmLink(null);
          window.history.replaceState(null, '', window.location.pathname);
        }}
        onCancel={() => {
          setConfirmLink(null);
          window.history.replaceState(null, '', window.location.pathname);
        }}
      />
    );
  }

  if (auth.loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3F3F3]">
        <div className="text-gray-500 font-medium">Cargando...</div>
      </div>
    );
  }

  // Flujo de invitacion/recuperacion: mostrar SetPasswordScreen en cuanto la
  // sesion del enlace este lista (sin rebotar a AuthScreen mientras llega).
  if (needsPasswordSet) {
    if (!auth.session) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F3F3F3]">
          <div className="text-gray-500 font-medium">Cargando...</div>
        </div>
      );
    }
    return (
      <SetPasswordScreen
        onDone={() => {
          passwordDoneRef.current = true;
          setNeedsPasswordSet(false);
          window.history.replaceState(null, '', window.location.pathname);
        }}
      />
    );
  }

  if (!auth.session) {
    return <AuthScreen />;
  }

  if (mfaStatus === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3F3F3]">
        <div className="text-gray-500 font-medium">Cargando...</div>
      </div>
    );
  }

  if (mfaStatus === 'needs_enroll') {
    return (
      <MfaEnroll
        onComplete={checkMfaLevel}
        onSignOut={async () => { await supabase.auth.signOut(); }}
        onSkip={mfaExentoHasta ? () => setMfaStatus('exento') : undefined}
      />
    );
  }

  if (mfaStatus === 'needs_verify') {
    return (
      <MfaVerify
        onComplete={checkMfaLevel}
        onSignOut={async () => { await supabase.auth.signOut(); }}
        onSkip={mfaExentoHasta ? () => setMfaStatus('exento') : undefined}
      />
    );
  }

  if (pwdTemporal === 'loading' || pwdUsuario !== auth.user?.id) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F3F3F3]">
        <div className="text-gray-500 font-medium">Cargando...</div>
      </div>
    );
  }

  if (pwdTemporal === 'si') {
    return <CambiarPasswordTemporalScreen onDone={() => setPwdTemporal('no')} />;
  }

  const handleLayoutNavigate = (section: string) => {
    if (section === 'home') setCurrentScreen('home');
    else if (section === 'cotizar') iniciarCotizacionNueva();
    else if (section === 'catalogo') setCurrentScreen('catalogo');
    else if (section === 'clientes') setCurrentScreen('clientes');
    else if (section === 'ajustes') setCurrentScreen('admin');
  };

  if (currentScreen === 'home') {
    return (
    <>
      <HomeDashboard
        onNewQuote={iniciarCotizacionNueva}
        onOpenAdmin={() => setCurrentScreen('admin')}
        onOpenCatalog={() => setCurrentScreen('catalogo')}
        onReexecuteJob={(job) => setReexecJob(job)}
        onJobClick={handleJobClick}
        onResumeJob={(job) => navigateToJobScreen(job)}
      />
      {reexecJob && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-7 max-w-md w-full mx-4 border border-[#E5E5E5]" style={{ boxShadow: '0 12px 24px rgba(0,0,0,.15)' }}>
            <h3 className="text-[#181818] mb-2" style={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em' }}>
              Reejecutar cotizacion
            </h3>
            <p className="text-[#444444] mb-1" style={{ fontSize: 13, lineHeight: 1.5 }}>
              Esta cotizacion ya fue completada. ¿Que deseas hacer?
            </p>
            <p className="text-[#747474] mb-6" style={{ fontSize: 12 }}>
              Ref: {reexecJob.referencia} — {reexecJob.cliente}
            </p>
            <div className="flex flex-col gap-2">
              <button
                onClick={handleReexecNewQuote}
                className="w-full px-4 py-3 text-white bg-[#0176D3] rounded-lg hover:bg-[#014486] transition-colors text-left"
                style={{ fontSize: 13, fontWeight: 600 }}
              >
                Crear nueva cotizacion
                <span className="block text-white/70 mt-0.5" style={{ fontSize: 11, fontWeight: 400 }}>
                  Genera un job nuevo con los datos como punto de partida
                </span>
              </button>
              <button
                onClick={handleReexecSameJob}
                className="w-full px-4 py-3 text-[#0176D3] bg-[#EAF5FE] border border-[#0176D3]/20 rounded-lg hover:bg-[#D6EDFB] transition-colors text-left"
                style={{ fontSize: 13, fontWeight: 600 }}
              >
                Regenerar sobre la misma
                <span className="block text-[#747474] mt-0.5" style={{ fontSize: 11, fontWeight: 400 }}>
                  Reutiliza la misma referencia y sobreescribe el resultado
                </span>
              </button>
              <button
                onClick={() => setReexecJob(null)}
                className="w-full px-4 py-2.5 text-[#444444] bg-[#F0F0F0] rounded-lg hover:bg-[#E5E5E5] transition-colors"
                style={{ fontSize: 13, fontWeight: 600 }}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </>
    );
  }

  if (currentScreen === 'job_progress' && progressJob) {
    return (
      <AppLayout
        active="home"
        breadcrumbs={[
          { label: 'Inicio', onClick: () => setCurrentScreen('home') },
          { label: 'Progreso' },
        ]}
        onNavigate={handleLayoutNavigate}
      >
        <JobProgressScreen
          job={progressJob}
          onViewResults={(completedJob) => openJobResults(completedJob)}
          onBack={() => { setProgressJob(null); setCurrentScreen('home'); }}
        />
      </AppLayout>
    );
  }

  if (currentScreen === 'preview' && uploadData) {
    return (
      <AppLayout
        active="cotizar"
        breadcrumbs={[
          { label: 'Inicio', onClick: () => setCurrentScreen('home') },
          { label: 'Cotizar', onClick: iniciarCotizacionNueva },
          { label: 'Revisar archivo' },
        ]}
        onNavigate={handleLayoutNavigate}
        contentPadding={false}
      >
        <PayloadPreviewScreen
          customerName={uploadData.customerName}
          rows={uploadData.rows}
          processingRules={PROCESSING_RULES}
          rawDoclingResponse={uploadData.rawDoclingResponse}
          notice={uploadData.mappingNotice}
          jobReferencia={jobReferencia || undefined}
          jobId={jobId || undefined}
          onConfirmSend={handleConfirmSend}
          onBack={handleBackToUpload}
        />
      </AppLayout>
    );
  }

  if (currentScreen === 'generate' && approvedData) {
    return (
      <AppLayout
        active="cotizar"
        breadcrumbs={[
          { label: 'Inicio', onClick: () => setCurrentScreen('home') },
          { label: 'Validar productos', onClick: handleBackFromPdfToReview },
          { label: 'PDF' },
        ]}
        onNavigate={handleLayoutNavigate}
        contentPadding={false}
      >
        <PDFPreviewScreen
          quoteData={approvedData.quoteData}
          onBack={handleBackFromPdfToReview}
        />
      </AppLayout>
    );
  }

  if (currentScreen === 'review' && manualQuoteData) {
    return (
      <AppLayout
        active="cotizar"
        breadcrumbs={[
          { label: 'Inicio', onClick: () => setCurrentScreen('home') },
          { label: 'Cotizar', onClick: iniciarCotizacionNueva },
          { label: 'Cotización manual' },
        ]}
        onNavigate={handleLayoutNavigate}
        contentPadding={false}
      >
        <QuoteReviewScreen
          quoteData={manualQuoteData}
          rawResponse=""
          onApproved={handleApproved}
          onBack={handleBackToUpload}
          jobId={jobId || undefined}
          jobReferencia={jobReferencia || undefined}
          userEmail={auth.user?.email || ''}
          salesforceAccount={(manualAccount || undefined) as ComponentProps<typeof QuoteReviewScreen>['salesforceAccount']}
        />
      </AppLayout>
    );
  }

  if (currentScreen === 'review' && webhookResponse) {
    return (
      <AppLayout
        active="cotizar"
        breadcrumbs={[
          { label: 'Inicio', onClick: () => setCurrentScreen('home') },
          { label: 'Validar productos' },
        ]}
        onNavigate={handleLayoutNavigate}
        contentPadding={false}
      >
        <QuoteReviewScreen
          quoteData={webhookResponse}
          editedQuoteData={editedQuoteData}
          rawResponse={rawResponse}
          onApproved={handleApproved}
          onBack={() => setCurrentScreen('home')}
          onBackToPreview={uploadData ? handleBackToPreview : undefined}
          key={reviewKey}
          pestanaInicial={reviewReadOnly ? reviewPestana : 'final'}
          onEditQuote={jobId ? handleEditQuote : undefined}
          jobId={jobId || undefined}
          jobReferencia={jobReferencia || undefined}
          readOnly={reviewReadOnly}
          userEmail={auth.user?.email || ''}
          salesforceAccount={uploadData?.salesforceAccount}
          onEncabezadoGuardado={handleEncabezadoGuardado}
        />
      </AppLayout>
    );
  }

  if (currentScreen === 'catalogo') {
    return (
      <AppLayout
        active="catalogo"
        breadcrumbs={[
          { label: 'Inicio', onClick: () => setCurrentScreen('home') },
          { label: 'Catalogo' },
        ]}
        onNavigate={handleLayoutNavigate}
      >
        <CatalogScreen />
      </AppLayout>
    );
  }

  if (currentScreen === 'clientes') {
    return (
      <AppLayout
        active="clientes"
        breadcrumbs={[
          { label: 'Inicio', onClick: () => setCurrentScreen('home') },
          { label: 'Clientes' },
        ]}
        onNavigate={handleLayoutNavigate}
      >
        <ClientesScreen />
      </AppLayout>
    );
  }

  if (currentScreen === 'admin') {
    return (
      <AppLayout
        active="ajustes"
        breadcrumbs={[
          { label: 'Inicio', onClick: () => setCurrentScreen('home') },
          { label: 'Ajustes' },
        ]}
        onNavigate={handleLayoutNavigate}
        contentPadding={false}
      >
        <AdminScreen onBack={() => setCurrentScreen('home')} />
      </AppLayout>
    );
  }

  return (
    <AppLayout
      active="cotizar"
      breadcrumbs={[
        { label: 'Inicio', onClick: () => setCurrentScreen('home') },
        { label: 'Cotizar' },
        { label: 'Nueva' },
      ]}
      onNavigate={handleLayoutNavigate}
      contentPadding={false}
    >
      <QuoteUploadScreen
        onFileReady={handleFileReady}
        onExtractionComplete={handleExtractionComplete}
        onCreateManualQuote={handleCreateManualQuote}
        onOpenAdmin={() => setCurrentScreen('admin')}
        onBackToHome={() => setCurrentScreen('home')}
        initialRows={resumeExtraction?.rows}
        initialCustomerName={resumeExtraction?.customerName}
      />
    </AppLayout>
  );
}

export default App;