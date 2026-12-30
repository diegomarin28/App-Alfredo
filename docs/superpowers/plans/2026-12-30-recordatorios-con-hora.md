# Recordatorios con hora Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Alfredo can set a reminder for a day and time in a few taps and get the push at that time.

**Architecture:** Each timed reminder stores the next instant to notify (`avisarEn`) and the occurrence it refers to (`ocurrencia`). A minute clock in Supabase calls an authenticated route only when something is due; the route leases, sends and advances each row. Untimed reminders keep the existing daily path.

**Tech Stack:** Next.js 15, React 19, Supabase Postgres (`pg_cron`, `pg_net`, Vault), web-push, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-30-recordatorios-con-hora-design.md`

## Global Constraints

- Never touch Supabase or Vercel. Migrations stay unapplied files. Commit on `plan-app`; do not push or merge.
- Existing rows (no `hora`) keep their notification days and the 11:00 path.
- Without the new columns the app must behave as today: no time field, no new column in any write.
- Montevideo time, fixed `-03:00`. "Now" comes only from `ahora()`/`hoy()` in `src/domain/fechas.ts`.
- Rioplatense Spanish copy, text >= 16 px, touch targets >= 44 px. No new dependencies.
- Roles: `owner` and `familia` for reminders; push subscription `owner` only.

## Review Focus

- Two clock runs overlap: one push (Task 3).
- He postpones or edits while a send is in progress: his change wins (Task 3).
- Reminder for 00:15, or monthly on the 31st: correct local day (Task 1).
- "1 hora antes" for something 30 minutes away: notify now, not never (Task 1).
- Editing only the title of an old, past or undated reminder: still saves, schedule unchanged (Task 4).

---

### Task 1: When to notify

**Files:** Create `src/domain/avisoHora.ts`, `tests/unit/avisoHora.test.ts`. Modify `src/domain/tipos.ts`, `src/domain/fechas.ts`, `src/app/api/test/[accion]/route.ts`.

**Interfaces — Produces:**
- `Recordatorio` gains optional `hora` (HH:MM), `avisoMinutos: number`, and ISO instants `avisarEn`, `ocurrencia`, `avisadoDe`.
- `ahora(): Date`; `setAhoraDePrueba(iso: string | null)`. If only the test day is set, `ahora()` is that day at 10:00 -03:00. If the test instant is set, `hoy()` derives from it. The test reset route accepts `ahora`.
- `type Agenda = { avisarEn: string; ocurrencia: string }`
- `instante(fecha: string, hora: string): Date`; accepts `HH:MM` and `HH:MM:SS`
- `proximoAviso(r: Recordatorio, ahora: Date, despuesDe?: string): Agenda | null`; `despuesDe` skips occurrences at or before that instant
- `agendaInicial(r: Recordatorio, ahora: Date): Agenda | null`; like `proximoAviso`, but if the lead time already passed and the event is still ahead, `avisarEn` is now
- `posponerHora(r: Recordatorio, cuanto: '10min' | '1hora' | 'manana', ahora: Date): Partial<Recordatorio>`
- `listoHora(r: Recordatorio, ahora: Date): Cambio<Recordatorio>`
- `textoCuando(ocurrencia: string, ahora: Date): string`

**Rules:** notice moments are `[avisoMinutos]`, plus `0` when `avisoMinutos >= 1440`. For each moment L, look for the first occurrence day from the local day of `ahora + L`; if its notice is not after `ahora`, search from the following day. Return the earliest candidate.

- [ ] **Step 1: Failing tests.** Local times below; compare as instants.

| Case | now | expected |
|---|---|---|
| once 31/12/2026 09:00, 0 min | 30/12 10:00 | notify 31/12 09:00 |
| same | 31/12 09:00 | `null` |
| once 31/12 09:00, 1440 | 29/12 10:00 | notify 30/12 09:00, occurrence 31/12 09:00 |
| same | 30/12 09:00 | notify 31/12 09:00 |
| once 30/12 10:30, 60, `agendaInicial` | 30/12 10:00 | notify now, occurrence 10:30 |
| daily 00:15 | 30/12 23:50 | 31/12 00:15 |
| monthly from 31/01/2026 09:00 | 01/02/2027 10:00 | 28/02/2027 09:00 |
| weekly [2,4] 09:00 | Thu 31/12 09:01 | Tue 05/01/2027 09:00 |
| `posponerHora` 10min, `avisadoDe` today 09:00 | 09:03 | `avisarEn` 09:13, `ocurrencia` today 09:00, `avisadoDe` null |
| `posponerHora` manana, hora 09:00 | 30/12 09:03 | `avisarEn` 31/12 09:00 |
| `listoHora`, daily, `avisadoDe` today, `ocurrencia` tomorrow | 09:05 | clears `avisadoDe`; tomorrow stays scheduled |
| `listoHora`, daily, not yet notified, occurrence today | 08:00 | next is tomorrow |
| `listoHora`, once | any | `resueltoAnio` of the occurrence; three instants null |

`textoCuando`: "Hoy a las 9:00", "Mañana a las 9:00", "Jueves 31/12 a las 9:00"; past days use the dated form.

- [ ] **Step 2:** `pnpm exec vitest run tests/unit/avisoHora.test.ts`; expect missing-module failure.
- [ ] **Step 3:** Implement, reusing `proximaDeRecordatorio`. **Step 4:** Same command passes; run `pnpm test`.
- [ ] **Step 5:** Commit `feat: compute reminder notification times`.

### Task 2: Storage that works before and after the migration

**Files:** Create `supabase/migrations/0011_recordatorios_hora.sql`. Modify `src/data/repo.ts`, `src/data/memoryRepo.ts`, `src/data/supabaseRepo.ts`. Test: `tests/unit/repo.contract.ts`, `tests/unit/supabaseHora.test.ts`.

**Interfaces — Produces** on `Repo`:
- `soportaHoras(): Promise<boolean>`; only a missing-column error (`42703` or `PGRST204`) means false, other errors throw. Cache `true` only, so the app notices the migration without a restart.
- `recordatoriosPorAvisar(ahoraIso: string): Promise<Recordatorio[]>`
- `cambiarSiAvisa(id: string, esperado: string, cambio: Cambio<Recordatorio>): Promise<boolean>`; atomic update only while `avisarEn` equals `esperado`

- [ ] **Step 1: Migration**, following 0010's header comment:

```sql
alter table recordatorios add column if not exists hora time;
alter table recordatorios add column if not exists aviso_minutos int check (aviso_minutos between 0 and 525600);
alter table recordatorios add column if not exists avisar_en timestamptz;
alter table recordatorios add column if not exists ocurrencia timestamptz;
alter table recordatorios add column if not exists avisado_de timestamptz;
create index if not exists recordatorios_avisar_en_idx on recordatorios (avisar_en) where avisar_en is not null;
```

- [ ] **Step 2: Failing tests.** Contract: due rows include `avisarEn` equal to now and exclude future and null; `cambiarSiAvisa` returns true once, then false for the same expected value; `+00:00` and `Z` forms match. Fake Supabase client: 42703 gives false, a network error throws, and false is not cached.
- [ ] **Step 3:** Run, implement, rerun, then `pnpm test`. **Step 4:** Commit `feat: store reminder times (migration 0011, unapplied)`.

### Task 3: Send on time

**Files:** Create `src/avisos/porHora.ts`, `src/app/api/cron/recordatorios/route.ts`, `supabase/manual/reloj_recordatorios.sql`, `tests/unit/porHora.test.ts`. Modify `src/avisos/cron.ts`, `src/avisos/calcular.ts`, `src/avisos/push.ts`, `docs/deploy.md`, `tests/unit/avisos.test.ts`.

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces: `enviarPorHora(deps: { repo: Repo; push: PushSender; ahora: Date }): Promise<{ vencidos: number; enviados: number }>`; `Aviso` gains `urgente?: boolean`; `enviarATodos(repo, push, subs, aviso): Promise<{ enviados: number; borradas: number; fallidos: number }>` extracted from `manejarCron`.

**Flow per row:** lease with `cambiarSiAvisa(id, avisarEn, { avisarEn: ahora + 2 min })`; skip if false. Send title, `textoCuando`, URL `/recordatorios?id=<id>`. If nothing was sent and a transient failure occurred, leave the lease for retry. Otherwise finish with `cambiarSiAvisa(id, lease, { avisadoDe: ocurrencia, avisarEn/ocurrencia: next or null })`. No subscriptions also counts as finished, so the card appears.

- [ ] **Step 1: Failing tests:** due sends once with exact payload; two concurrent calls send once; status 500 retries after 2 minutes; 410 removes the subscription; one good and one failing device counts as sent; a postpone made inside `push.enviar` survives; one row throwing does not stop the rest; `avisosDelDia` skips rows with `hora`; `manejarCron` also sends overdue timed rows; an unsupported database returns zeros; missing or wrong secret gives 401.
- [ ] **Step 2:** Implement. The route is `GET`, uses `autorizado`, and `urgente` maps to web-push `urgency: 'high'`.
- [ ] **Step 3: Clock SQL**, run by hand. First check the current Supabase docs for `pg_cron`, `pg_net` and Vault signatures (public docs only). Placeholders `<URL>` and `<CRON_SECRET>`, never real values:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('<CRON_SECRET>', 'alfredo_cron_secret');
select cron.schedule('alfredo-recordatorios', '* * * * *', $$
  select net.http_get(
    url := '<URL>/api/cron/recordatorios',
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'alfredo_cron_secret')),
    timeout_milliseconds := 20000)
  where exists (select 1 from public.recordatorios where avisar_en <= now());
$$);
select cron.schedule('alfredo-limpiar-reloj', '0 6 * * 0',
  $$ delete from cron.job_run_details where end_time < now() - interval '7 days' $$);
```

Include commented queries to inspect runs and to unschedule both jobs.

- [ ] **Step 4:** Document in `docs/deploy.md`: apply 0011, deploy, run the clock SQL, test one reminder, how to stop it. **Step 5:** `pnpm test`; commit `feat: send timed reminders every minute`.

### Task 4: Save, validate and delete

**Files:** Modify `src/domain/recordatorios.ts`, `src/app/(app)/recordatorios/actions.ts`. Test: `tests/unit/recordatorios.test.ts`, `tests/unit/accionesRecordatorio.test.ts`.

**Interfaces — Produces:**
- `EntradaRecordatorio` and `ValorRecordatorio` gain `hora?: string | null` and `avisoMinutos?: number`.
- `validarMomento(v: ValorRecordatorio, actual: Recordatorio | null, ahora: Date): { ok: true } | { ok: false; error: string }`
- `borrarRecordatorio(id: string): Promise<Res>`
- `guardarRecordatorio` also stores `agendaInicial` and clears `avisadoDe` when the schedule changed. It rejects `hora` with "Todavía no se puede elegir la hora." if `soportaHoras()` is false.

- [ ] **Step 1: Failing tests:** one-time yesterday gives "Esa fecha ya pasó."; today at an earlier time gives "Esa hora ya pasó."; 29/02/2027 one-time gives "Febrero de 2027 no tiene 29 días."; bad hour gives "Revisá la hora."; same-day lead (0) is valid without time; retitling a past, undated or already scheduled reminder keeps its schedule; removing the time nulls all five new fields; with an unsupported database, an untimed save writes none of them; delete works for both roles and fails without a session.
- [ ] **Step 2:** Run, implement, rerun, `pnpm test`. **Step 3:** Commit `feat: validate, save and delete timed reminders`.

### Task 5: The form

**Files:** Create `src/domain/formRecordatorio.ts`, `src/components/CuandoCampo.tsx`, `tests/unit/formRecordatorio.test.ts`. Modify `FormRecordatorio.tsx` and `page.tsx` in `src/app/(app)/recordatorios/`, `src/domain/avisoDias.ts`, `tests/e2e/recordatorios.spec.ts`; update older specs that use the replaced fields.

**Interfaces — Produces:**
- `valoresIniciales(ahora: Date): { cuando: 'hoy' | 'manana'; fecha: string; hora: string }`
- `resumenAviso(v: { fecha: string; hora: string | null; avisoMinutos: number; repeticion: Repeticion; diasSemana?: number[] }, ahora: Date): string`
- `CuandoCampo({ fecha, setFecha, hoy })`; `AVISOS_HORA: readonly (readonly [number, string])[]` with minutes 0, 60, 1440, 4320, 10080, 43200, 86400

- [ ] **Step 1: Failing unit tests:** 10:20 gives today 11:00; 23:05 gives tomorrow 09:00; summaries "Te aviso mañana, jueves 31, a las 9:00", "Te aviso todos los días a las 9:00", "Te aviso mañana, jueves 31, a las 8:00 (1 hora antes)".
- [ ] **Step 2: Failing e2e**, server time 30/12/2026 10:20: open, title, Mañana, Guardar stores 31/12/2026 09:00, no repeat; defaults are Hoy, 11:00, "A esa hora", "No se repite"; Otro día uses a date input with `min` today; weekly shows day chips plus time; Sin hora stores no `hora`; editing an old yearly reminder's title leaves every other field equal; delete then Deshacer keeps it; unsupported database shows no time field; no horizontal scroll at 375 px.
- [ ] **Step 3:** Implement with `Segmentado`, `CampoSelect`, `clasesFechaHora`, `BotonBorrar`. `page.tsx` passes `soportaHoras`; rows show "mañana · 9:00".
- [ ] **Step 4:** Run the reminder specs in chromium and webkit 390x844; view screenshots at 375 and 440 px. **Step 5:** Commit `feat: simpler reminder form with day and time`.

### Task 6: Listo, posponer y deshacer

**Files:** Modify `src/domain/fechas.ts`, `src/domain/posponer.ts`, `src/app/api/recordatorios/[id]/route.ts`, `Activo.tsx` and `page.tsx` in `src/app/(app)/recordatorios/`. Test: `tests/unit/posponer.test.ts`, `tests/e2e/recordatorios.spec.ts`.

**Interfaces — Produces:**
- `posponerMarcado(posponerDias: number, dias: number): number`
- API: `{ accion: 'posponer', cuanto: '10min' | '1hora' | 'manana' }` for timed rows; resolve and postpone responses add `antes`; `{ accion: 'restaurar', antes }` accepts only `resueltoAnio`, `pospuestoHasta`, `avisarEn`, `ocurrencia`, `avisadoDe`, each type-checked or null.
- `recordatoriosActivos`: timed rows are active when `avisadoDe` is set or `ocurrencia` is today. An untimed row past its date is active only if it was postponed beyond that date, the postponement has arrived and that occurrence is unresolved; its `dias` is negative.

- [ ] **Step 1: Failing unit tests:** once 31/12 postponed to 14/01 is active on 14/01 and 20/01 until resolved; yearly 05/01 postponed to 14/01/2027 is active then, and resolving it does not hide 2028; an old past reminder never postponed stays hidden; `posponerMarcado(15, 1)` is 1, `(15, 10)` is 7, `(15, 60)` is 15.
- [ ] **Step 2: Failing e2e:** `/recordatorios?id=<id>` opens that reminder's sheet with Listo, 10 minutos, 1 hora, Mañana; an unknown id shows the normal list; each choice stores the right instant; Listo then Deshacer restores the row; restoring an invalid date gives 400.
- [ ] **Step 3:** Implement. Listo saves immediately (he may close the app); Deshacer calls `restaurar`. Overdue copy: "Era el 31 de diciembre". Fix the daily push body for negative `dias` with the same copy.
- [ ] **Step 4:** Unit and reminder e2e pass. **Step 5:** Commit `feat: postponed reminders always return; Listo can be undone`.

### Task 7: Notifications that do not die silently

**Files:** Create `src/avisos/suscripcion.ts` (browser), `src/components/EstadoAvisos.tsx`, `tests/unit/suscripcion.test.ts`. Modify `src/app/(app)/ajustes/Avisos.tsx`, `src/app/(app)/page.tsx`, `tests/e2e/ajustes.spec.ts`, `tests/e2e/inicio.spec.ts`.

**Interfaces — Produces:** `revisarAvisos(vapidPublica: string): Promise<'no-instalada' | 'apagados' | 'sin-permiso' | 'activados'>`, which never prompts; `activarAvisos(vapidPublica: string)` with the same result, called from a tap.

- [ ] **Step 1: Failing tests:** granted with subscription posts it again; granted without one subscribes and posts; a different server key unsubscribes first; default permission gives `apagados` with no prompt; denied gives `sin-permiso`; a failed POST is not `activados`. e2e: Inicio shows "Los avisos están apagados" only when installed, owner and off; Ajustes shows "Activados" on load; `avisarEn` 11 minutes old shows "Hay un aviso atrasado. Avisale a Diego.", 9 minutes does not.
- [ ] **Step 2:** Implement, moving the logic out of `Avisos.tsx`. **Step 3:** Tests pass; commit `feat: check and renew notifications when the app opens`.

### Task 8: Contame

**Files:** Modify `src/ai/contamePrompt.ts`, `src/ai/acciones.ts`, `src/ai/contame.ts`, `src/app/(app)/contame/Revision.tsx`, `scripts/probar-haiku.ts`. Test: `tests/unit/contame.test.ts`, `tests/e2e/contame.spec.ts`.

**Interfaces — Produces:** `Accion` recordatorio gains `repeticion?`, `anio?`, `hora?`, `avisoMinutos?`; `ContextoContame` gains `hora: string`; section `recordatorioUna` ("Recordatorios · una vez") beside `recordatorio` ("Recordatorios · todos los años").

- [ ] **Step 1: Failing tests:** tool input `{ tipo: 'recordatorioUna', titulo: 'Llamar al médico', fecha: '2026-12-31', hora: '09:00' }` is reviewed as "Recordatorios: Llamar al médico (jueves 31/12, 9:00)" and saved with `avisarEn`; missing hour becomes 09:00; past time is not saved and shows "Esa hora ya pasó."; moving a task to "una vez" defaults to today; undo removes it; unsupported database saves it as a one-time Calendario entry, preserving the hour; the prompt contains the current time.
- [ ] **Step 2:** Add the `recordatorioUna` tool variant and replace rule 13's routing: "recordame / avisame / haceme acordar", or a task with an hour, is `recordatorioUna`; a meeting, trip or appointment without those words is `evento`; a task with only a day is `pendiente`.
- [ ] **Step 3:** Unit and Contame e2e pass. Leave the real-model check for Diego: `pnpm probar-haiku "Recordame mañana a las 9 llamar al médico"`. **Step 4:** Commit `feat: Contame creates reminders with a time`.

### Task 9: Whole-app check

- [ ] **Step 1:** `pnpm test`, `pnpm exec tsc --noEmit`, `pnpm build`; all exit 0.
- [ ] **Step 2:** `pnpm e2e`; all pass. Do not run it alongside another server on port 3100.
- [ ] **Step 3:** With an in-memory server, create a reminder one minute ahead, call the cron route with a test secret and confirm exactly one fake push, then Listo.
- [ ] **Step 4:** Add to `docs/deploy.md`'s iPhone checklist: push at the chosen minute, tap opens the sheet, reinstalling shows the Inicio warning.
- [ ] **Step 5:** Commit `docs: timed reminders rollout`. Report as pending: migration 0011, clock SQL, deploy, real iPhone and real-model checks.
