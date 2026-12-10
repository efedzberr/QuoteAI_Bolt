import { useState } from 'react';
import { pdf } from '@react-pdf/renderer';
import { Download, Loader2 } from 'lucide-react';
import QuoteDocument from '../pdf/QuoteDocument';
import type { QuoteData } from '../../types/quote';
import { useAppSettings } from '../../hooks/useAppSettings';
import { normalizeLines } from '../../lib/normalizeLines';
import { fetchCatalogoPdf, fetchDatosPdf } from '../../lib/pdf/pdfCotizacion';
import { codigosCatalogo, usaCatalogo } from '../../lib/pdf/pdfLinea';
import { nombreArchivoPdf } from '../PDFPreviewScreen';

interface Props {
  quoteData: QuoteData;
  /** false mientras el PDF no se ha generado: el botón se ve en gris. */
  habilitado: boolean;
}

/** Descarga el PDF de la cotización. El documento se arma hasta que se da clic. */
export default function BotonDescargarPdf({ quoteData, habilitado }: Props) {
  const { pdfLogoUrl, pdfLogoWidthPx, pdfLogoHeightPx, pdfConfig, loading: cargandoAjustes } = useAppSettings();
  const [generando, setGenerando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activo = habilitado && !generando && !cargandoAjustes;
  const descargar = async () => {
    if (!activo) return;
    setGenerando(true);
    setError(null);
    try {
      const activeLines = normalizeLines(quoteData.lines).filter((l) => !l.ignored);
      const catalogo = usaCatalogo(pdfConfig) ? await fetchCatalogoPdf(codigosCatalogo(activeLines)) : {};
      const datos = await fetchDatosPdf(quoteData.quoteReference);
      const blob = await pdf(
        <QuoteDocument quoteData={{ ...quoteData, lines: activeLines }} pdfLogoUrl={pdfLogoUrl} pdfLogoWidthPx={pdfLogoWidthPx} pdfLogoHeightPx={pdfLogoHeightPx} config={pdfConfig} datos={{ ...datos, catalogo }} />
      ).toBlob();
      const url = URL.createObjectURL(blob);
      const liga = document.createElement('a');
      liga.href = url;
      liga.download = nombreArchivoPdf(quoteData);
      document.body.appendChild(liga);
      liga.click();
      liga.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      console.error('[BotonDescargarPdf]', e);
      setError('No se pudo generar el PDF. Intenta de nuevo.');
    } finally {
      setGenerando(false);
    }
  };
  return (
    <button
      onClick={descargar}
      disabled={!activo}
      title={error || (habilitado ? undefined : 'Genera primero el PDF con el botón «Generar PDF».')}
      className={`px-4 py-2 rounded-lg flex items-center gap-2 transition-all ${
        generando ? 'bg-[#E8521A] text-white cursor-wait opacity-80'
          : activo ? 'bg-[#E8521A] text-white hover:bg-[#d14815]'
            : 'bg-[#D1D5DB] text-[#747474] cursor-not-allowed'
      }`}
      style={{ fontSize: 13, fontWeight: 600 }}
    >
      {generando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
      {generando ? 'Generando…' : 'Descargar PDF'}
    </button>
  );
}
