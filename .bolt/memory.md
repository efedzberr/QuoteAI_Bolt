# Project memory

## Product intent & audience

- B2B quoting app (vite-react, JSX + Tailwind, lucide-react only): executives create quotes ("cotizaciones"), validate them, sync to Salesforce, generate PDFs, and create SQ orders in JD Edwards (JDE) via a Railway backend.
- Secondary audiences: Compras team (receives email about products missing in JDE catalog) and admins (configure settings, resolve uncertain SQ states).
- "Crear SQ en JDE" flow lives on the PDF preview screen; the JDE permission now governs usability only — the button is always visible to all users, gray + explanatory modal when unusable.

## Brand personality & voice

- UI copy in Spanish, formal but approachable ("Correo enviado a Compras", "Esta acción no se puede deshacer").
- Explains blockers constructively: permission-denied states guide users to request access from admins ("Solicítalo a tu administrador"); unmet prerequisites list concrete missing steps.
- Uses «» guillemets in UI copy and permission hints; uses "motivo" modals to explain why an action is unavailable.

## Visual design & UX direction

- Modals: `max-w-md`, white cards, gray info boxes (`#F8F9FA`) with label/value rows, tone-coded icons and strips:
  - Verde: `Check`, circle `#DEF5E5`, text `#2E844A`.
  - Ámbar: `AlertTriangle`, warning strips (simulation mode, uncertain results, motive modals).
  - Rojo: `XCircle`, strips `#FEDED7` / text `#BA0517`.
  - Inline field errors in red under the input.
- Disabled-but-clickable pattern: gray buttons (`bg-gray-300 text-gray-500`) use `disabled={ocupado}` + `aria-disabled={!activo}` with `cursor-pointer hover:bg-gray-400 hover:text-gray-700` when merely unusable (vs `cursor-not-allowed` when busy); tooltip `title` invites clicking for detail.
- Buttons: busy state shows `Loader2` spinner and disables all buttons; multi-step modal flows (aviso → pendientes/correo → confirmación → enviado).
- Toasts for saved settings; card style for settings sections (`bg-white rounded-xl shadow-sm border border-gray-200 p-8`).
- Reused patterns: `YaEnSalesforceModal.tsx` structure for "already has SQ" modal; `RenglonId` copy-to-clipboard row; `AvisoSqJdeModal` reused for both `aviso` and `motivo` modal types.

## Decisions, constraints & rationale

- JDE integration via two service calls only: `revisarSqJde(referencia)` (required pre-check) then `crearSqJde(referencia, nuevaSq)`; never call Railway when the user lacks permission or the quote isn't ready — only open the explanatory modal. Never pass `forzar`.
- Permission model: button always rendered; `conPermiso` flag gates usability, not visibility. Concurrency guard: module-level `Set` of referencias in flight (add on confirm, remove in `finally`).
- Readiness checklist ("faltantes") computed in the button: PDF generated, sent to Salesforce, no pending Salesforce sync.
- App uses its own state machine — no React Router. Button stays left of "Descargar PDF" on the PDF screen only (not Validar productos, not Tablero).
- Admin setting `jde_compras_email` (nullable, comma-separated) in `app_settings` via `useAppSettings`; pre-fills but doesn't lock the recipient field.
- Non-goals: no SQL/RLS/Edge Function changes, no migrations, no new dependencies, no edits to Railway endpoints, `usePermissions.ts`, `jdeSq.ts`, JDE modals, Salesforce flow, `QuoteReviewScreen.tsx`, `QuoteDocument.tsx`, `src/lib/pdf/*`, dropzone/`mapN8nToReviewData()`, or `products` table structure; never write `jobs.jde_*` columns from the frontend.
- Key feature files touched: `PDFPreviewScreen.tsx`, `quote/BotonSqJde.tsx`, `lib/seguridad.ts` (permission hint strings describe visibility, not gating).

## Open questions & assumptions

- End-to-end flow not yet verified in browser against real JDE service; spec checklist (including new permission-visible scenarios) pending execution.
- Code review reports 10 pre-existing errors unrelated to this feature; "typecheck clean" criterion not yet met — origin unclear.
- Permission and `jde_*` columns assumed to already exist in the database.
- Behavior for `jde_historial` entries missing `numero` falls back to `estado` — assumed acceptable display.
- Whether admins need a UI to resolve "incierto/sin_respuesta/en_proceso" SQ states (currently manual in JDE) is unresolved.