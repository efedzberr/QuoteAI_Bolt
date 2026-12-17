# Project memory

## Product intent & audience

- B2B quoting app (vite-react, JSX + Tailwind, lucide-react only): executives create quotes ("cotizaciones"), validate them, sync to Salesforce, generate PDFs, and create SQ orders in JD Edwards (JDE) via a Railway backend.
- Secondary audiences: Compras team (receives email about products missing in JDE catalog) and admins (configure settings, resolve uncertain SQ states, manage fixed JDE values).
- "Crear SQ en JDE" flow lives on the PDF preview screen; the JDE permission governs usability only — the button is always visible, gray + explanatory modal when unusable.
- PDF distinguishes QuoteAI number (COTIZACION field, never prefixed "SQ") from the JDE SQ (REFERENCIA `SQ {número}`, barcode `SQ{número}`, PEDIDO # blank until SQ exists).
- Quote header (review screen) has a JD Edwards info panel showing SQ number (copyable), "(simulada)" for mocks, and sent date.

## Brand personality & voice

- UI copy in Spanish, formal but approachable ("Correo enviado a Compras", "Esta acción no se puede deshacer").
- Explains blockers constructively: permission-denied states guide users to request access; unmet prerequisites list concrete missing steps (e.g., "Falta ejecutar la migración…" banner).
- Uses «» guillemets in UI copy and hints; "motivo" modals explain why an action is unavailable.

## Visual design & UX direction

- Salesforce tokens in header controls: blue `#0176D3`, chip backgrounds `#EAF5FE`, borders `#E5E5E5`, text `#444444`; pill buttons/labels (12px, 600 weight), toggle behavior (Plus/Minus, `aria-expanded`).
- Header row: three inline controls grouped in `ml-auto flex gap-2`; independent collapsible panels (Salesforce + JDE open simultaneously) wrapped in `max-w-[1480px] mx-auto px-7 pb-4`.
- Modals: `max-w-md`, white cards, gray info boxes (`#F8F9FA`); tone-coded: verde `Check`/`#DEF5E5`/`#2E844A`; ámbar `AlertTriangle`/`#FEF1DC`/`#8C4B02` (also used for "valores fijos" warning strips with `role="alert"`); rojo `XCircle`/`#FEDED7`/`#BA0517`.
- Disabled-but-clickable pattern: gray buttons (`bg-gray-300 text-gray-500`) with `aria-disabled`, hover to `bg-gray-400` when merely unusable; `cursor-not-allowed` when busy; tooltip `title` invites clicking.
- Busy state: `Loader2` spinner, buttons disabled; multi-step modal flows; toasts for saved settings; settings cards `bg-white rounded-xl shadow-sm border border-gray-200 p-8`.
- Admin table pattern (new: `JdeValoresFijosTab`): `border-rule` rounded card table, uppercase small header, monospace keys, warn-highlighted inputs (`border-warn bg-warn-soft`) for set values, inline char-count/space warnings, X clear buttons with `aria-label`, action row with Save/Discard/Quitar-todos using shared `botonPrimario`/`botonSecundario` classes.
- Reused patterns: `YaEnSalesforceModal` structure; `RenglonId` copy row; `AvisoSqJdeModal`; `RefreshCw` spinner for background inventory loading.

## Decisions, constraints & rationale

- JDE integration via two service calls only: `revisarSqJde(referencia)` (required pre-check) then `crearSqJde`; never call Railway when lacking permission or quote not ready; never pass `forzar`.
- Permission model: buttons always rendered; `conPermiso` gates usability, not visibility. "Información JD Edwards" has NO permission requirement.
- Concurrency guard: module-level `Set` of referencias in flight (add on confirm, remove in `finally`).
- Readiness checklist ("faltantes"): PDF generated, sent to Salesforce, no pending sync. Own state machine — no React Router. SQ button left of "Descargar PDF" on PDF screen only.
- New admin feature: "JD Edwards · Valores fijos" tab (`jde_fijos`, `adminOnly`) with 15 header fields; fixed values apply to ALL SQ regardless of client, sent as-is (preserving whitespace, with explicit char/space warnings). Values read by Railway on each SQ review/create — no restart needed; DB migration `20261217120000_jde_sq_valores_fijos.sql` expected, with graceful "falta ejecutar migración" notice otherwise.
- `respuesta.valoresFijos` added to JDE service response interface; `ConfirmarSqJdeModal` shows ámbar warning listing fixed fields with provenance explanation (Ajustes › JD Edwards · Valores fijos).
- Admin setting `jde_compras_email` (nullable, comma-separated) via `useAppSettings`; pre-fills but doesn't lock recipient.
- SQ confirmation triggers "Actualizando PDF…", then automatic Salesforce PDF attachment update logged in Monitor Salesforce with retry.
- PDF preview refreshes SQ reactively: `PDFPreviewScreen key={sqActual || 'sin-sq'}`, `jobVigente` synced via `sincronizarConJob`; `sqVigente(job)` helper.
- Non-goals: no Supabase/Railway edits, no new dependencies, no touching `usePermissions.ts`, `jdeSq.ts` service logic, SQ modals, Salesforce chain, `App.tsx`, `PDFPreviewScreen.tsx`, `QuoteDocument.tsx`, `pdfConfig.ts`, dropzone/`mapN8nToReviewData()`, or `products` table; never write `jobs.jde_*`/`sf_sync_pendiente` from frontend; COTIZACION always shows QuoteAI number.

## Open questions & assumptions

- End-to-end flow not yet verified in browser against real JDE service; new valores-fijos save-persistence and modal warning with a real quote still pending verification.
- `npm run build` passes; `typecheck` retains 10 pre-existing errors unrelated to features — "typecheck clean" criterion unmet, origin unclear.
- Permission and `jde_*` columns assumed to exist in DB; valores-fijos migration assumed pending or applied per environment.
- `jde_historial` entries missing `numero` fall back to `estado` — assumed acceptable.
- Whether admins need a UI to resolve "incierto/sin_respuesta/en_proceso" SQ states remains unresolved.