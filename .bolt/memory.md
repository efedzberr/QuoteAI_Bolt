# Project memory

## Product intent & audience

- B2B quoting app (vite-react, JSX + Tailwind, lucide-react only): executives create quotes ("cotizaciones"), validate them, sync to Salesforce, generate PDFs, and create SQ orders in JD Edwards (JDE) via a Railway backend.
- Secondary audiences: Compras team (receives email about products missing in JDE catalog) and admins (configure settings, resolve uncertain SQ states).
- "Crear SQ en JDE" flow lives on the PDF preview screen; the JDE permission governs usability only — the button is always visible to all users, gray + explanatory modal when unusable.
- PDF distinguishes QuoteAI number (COTIZACION field, never prefixed "SQ") from the JDE SQ (REFERENCIA `SQ {número}`, barcode `SQ{número}`, PEDIDO # blank until SQ exists).
- Quote header (review screen) now has a JD Edwards info panel showing SQ number (copyable), "(simulada)" for mocks, and sent date.

## Brand personality & voice

- UI copy in Spanish, formal but approachable ("Correo enviado a Compras", "Esta acción no se puede deshacer").
- Explains blockers constructively: permission-denied states guide users to request access from admins; unmet prerequisites list concrete missing steps.
- Uses «» guillemets in UI copy and permission hints; "motivo" modals explain why an action is unavailable.

## Visual design & UX direction

- Salesforce design tokens in header controls: blue `#0176D3`, chip backgrounds `#EAF5FE`, borders `#E5E5E5`, text `#444444`; pill-style buttons/labels (12px, 600 weight) with toggle behavior (Plus/Minus icon, `aria-expanded`, active state = blue chip).
- Header row pattern: three inline controls (Mostrar inventario checkbox-label, Información Salesforce, Información JD Edwards) grouped in `ml-auto flex gap-2` container on the second header row, identical styling.
- Independent collapsible panels under the header — Salesforce and JDE panels can be open simultaneously, each wrapped in `max-w-[1480px] mx-auto px-7 pb-4`.
- Modals: `max-w-md`, white cards, gray info boxes (`#F8F9FA`) with label/value rows, tone-coded icons/strips: verde `Check`/`#DEF5E5`/`#2E844A`; ámbar `AlertTriangle` warning strips; rojo `XCircle`/`#FEDED7`/`#BA0517`; inline red field errors.
- Disabled-but-clickable pattern: gray buttons (`bg-gray-300 text-gray-500`) use `disabled={ocupado}` + `aria-disabled={!activo}` with `cursor-pointer hover:bg-gray-400 hover:text-gray-700` when merely unusable; `cursor-not-allowed` when busy; tooltip `title` invites clicking.
- Busy state: `Loader2` spinner, all buttons disabled; multi-step modal flows (aviso → pendientes/correo → confirmación → enviado). Toasts for saved settings; settings cards `bg-white rounded-xl shadow-sm border border-gray-200 p-8`.
- Reused patterns: `YaEnSalesforceModal` structure; `RenglonId` copy-to-clipboard row; `AvisoSqJdeModal` for both `aviso` and `motivo` types; `RefreshCw` spinner for background inventory loading.

## Decisions, constraints & rationale

- JDE integration via two service calls only: `revisarSqJde(referencia)` (required pre-check) then `crearSqJde(referencia, nuevaSq)`; never call Railway when the user lacks permission or the quote isn't ready — only open the explanatory modal. Never pass `forzar`.
- Permission model: buttons always rendered; `conPermiso` gates usability, not visibility. "Información JD Edwards" intentionally has NO permission requirement — visible to all when quote is saved.
- Concurrency guard: module-level `Set` of referencias in flight (add on confirm, remove in `finally`).
- Readiness checklist ("faltantes") computed in the button: PDF generated, sent to Salesforce, no pending sync.
- App uses its own state machine — no React Router. SQ button stays left of "Descargar PDF" on the PDF screen only.
- Admin setting `jde_compras_email` (nullable, comma-separated) in `app_settings` via `useAppSettings`; pre-fills but doesn't lock the recipient field.
- SQ confirmation triggers "Actualizando PDF…" state, then automatic Salesforce PDF attachment update logged in Monitor Salesforce (operación actualizar, fase pdf) with retry on failure.
- PDF preview refreshes SQ reactively: `PDFPreviewScreen key={sqActual || 'sin-sq'}` with `jobVigente` state synced via `sincronizarConJob`; `sqVigente(job)` helper. Without SQ, REFERENCIA shows plain "SQ" and PEDIDO # is blank.
- Non-goals: no SQL/RLS/Edge Function changes, no migrations, no new dependencies, no Railway endpoint edits, no touching `usePermissions.ts`, `jdeSq.ts`, SQ modals, Salesforce chain steps/messages, `App.tsx`, `PDFPreviewScreen.tsx`, `BotonDescargarPdf.tsx`, `PrepararSqJdeModal.tsx`, `QuoteDocument.tsx`, `pdfConfig.ts`, dropzone/`mapN8nToReviewData()`, or `products` table; never write `jobs.jde_*`/`sf_sync_pendiente` from the frontend; COTIZACION always shows QuoteAI number, never labeled "SQ".

## Open questions & assumptions

- End-to-end flow not yet verified in browser against real JDE service; visual verification and real/mock Salesforce attachment check still pending.
- `npm run build` passes (exit 0); `typecheck` retains 10 pre-existing errors unrelated to this feature — "typecheck clean" criterion not met, origin unclear.
- Permission and `jde_*` columns assumed to already exist in the database.
- `jde_historial` entries missing `numero` fall back to `estado` — assumed acceptable display.
- Whether admins need a UI to resolve "incierto/sin_respuesta/en_proceso" SQ states (currently manual in JDE) is unresolved.