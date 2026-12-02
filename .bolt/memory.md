# Project memory

## Product intent & audience

- B2B quoting app (vite-react, JSX + Tailwind, lucide-react only): executives create quotes ("cotizaciones"), validate them, sync to Salesforce, generate PDFs, and create SQ orders in JD Edwards (JDE) via a Railway backend.
- New feature area: "Crear SQ en JDE" flow on the PDF preview screen, gated by a profile permission ("Crear SQ en JD Edwards") managed in Ajustes › Usuarios y permisos › Perfiles.
- Secondary audiences: Compras team (receives email about products missing in JDE catalog) and admins (configure settings, resolve uncertain SQ states).

## Brand personality & voice

- UI copy in Spanish, formal but approachable ("Correo enviado a Compras", "Esta acción no se puede deshacer").
- Messaging emphasizes safety/irreversibility of ERP actions; explicit guidance when operations fail ("No vuelvas a enviar. Un administrador debe revisar…").

## Visual design & UX direction

- Modals: `max-w-md`, white cards, gray info boxes (`#F8F9FA`) with label/value rows, tone-coded icons and strips:
  - Verde: `Check` icon, circle `#DEF5E5`, text `#2E844A`.
  - Ámbar: `AlertTriangle`, warning strips (simulation mode, uncertain results).
  - Rojo: `XCircle`, strips `#FEDED7` / text `#BA0517` (e.g. duplicate SQ warning).
  - Inline field errors in red under the input.
- Buttons: primary + secondary; busy state shows `Loader2` spinner and disables all buttons; multi-step modal flows (aviso → pendientes/correo → confirmación → enviado).
- Status colors carry through to the trigger button on the PDF screen (green `SQ {número}`, gray/disabled with tooltip explanations).
- Toasts for saved settings; card style for settings sections (`bg-white rounded-xl shadow-sm border border-gray-200 p-8`).
- Existing patterns reused: `YaEnSalesforceModal.tsx` structure for "already has SQ" modal; `RenglonId` copy-to-clipboard row (no external link).

## Decisions, constraints & rationale

- JDE integration is via two service calls only: `revisarSqJde(referencia)` (pre-check, required) and `crearSqJde(referencia, nuevaSq)`; never call JDE directly, never pass `forzar`. `crearSqJde` must always be preceded by `revisarSqJde` + confirmation modal.
- Concurrency guard: module-level `Set` of referencias in flight (add on confirm, remove in `finally`) to prevent double submissions.
- The app uses its own state machine — no React Router. Permission gating controls button visibility; button sits left of "Descargar PDF" only on the PDF preview screen (not Validar productos, not Tablero).
- Admin setting `jde_compras_email` (nullable, comma-separated list) stored in `app_settings` via `useAppSettings`; it pre-fills but doesn't lock the recipient field in the send-email modal.
- Email step: validates `algo@dominio.ext` per address before calling `enviarCorreoComprasJde`; failure keeps user on the step.
- Non-goals (explicit prohibitions): no SQL/RLS/Edge Function changes, no new dependencies, no edits to Railway endpoints, Salesforce flow, `QuoteReviewScreen.tsx`, `QuoteDocument.tsx`, `src/lib/pdf/*`, dropzone/`mapN8nToReviewData()`, or `products` table structure; never write `jobs.jde_*` columns from the frontend.

## Open questions & assumptions

- End-to-end flow not yet verified in browser against real JDE service; verification checklist from the spec is pending execution.
- Code review currently reports 10 pre-existing errors unrelated to this feature; the "typecheck clean" criterion isn't met yet — origin of those errors unclear.
- Permission and `jde_*` columns assumed to already exist in the database (not created in this work).
- Behavior for `jde_historial` entries missing `numero` falls back to `estado` — assumed acceptable display.
- Whether admins need a UI to resolve "incierto/sin_respuesta/en_proceso" SQ states (currently manual in JDE) is unresolved.