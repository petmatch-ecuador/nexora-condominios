# Nexoraec Condominios — Paquete de Correcciones Técnicas (Puntos 1–6 + Acceso Mi Cuenta)

## 1. Por qué no le llega el correo a la persona autorizada en "Personas con acceso"
En la captura de **Mi Cuenta**, el botón **Autorizar** solo registra el correo en la lista de acceso del condominio, pero **no dispara ningún correo de Supabase Auth**. Además:
- Si el correo (ej. `palmenac@gmail.com`) no tiene cuenta creada en `auth.users`, un simple `resetPasswordForEmail` no envía invitación.
- Si **SMTP personalizado** no está configurado en Supabase (o el correo cae en Spam/Promociones), los correos del proveedor por defecto pueden retrasarse o bloquearse.
- Revisa en Supabase Dashboard:
  1. **Authentication → URL Configuration**: que `Site URL` y `Redirect URLs` incluyan `https://condominios.nexoraec.com/` y `https://condominios.nexoraec.com/reset-password`.
  2. **Authentication → SMTP Settings**: configurar proveedor SMTP propio (ej. Resend/Postmark/SendGrid) con dominio `nexoraec.com` verificado (SPF/DKIM/DMARC).
  3. Desplegar la Edge Function `supabase/functions/invite-member/index.ts` y configurar el secret `SUPABASE_SERVICE_ROLE_KEY`.

## 2. Resumen de cambios incluidos
- `mejoras_patch.js`: corrige `MONTHS` → `MES` (Punto 1) y evita mutaciones destructivas de filas/encabezados en `MutationObserver` (Punto 5).
- `security_patch.js`: incorpora `escHtml()` (Punto 6), `assertSupabaseOk()` para no ocultar fallos en asientos espejo, y `inviteOrResetCondoMember()`.
- `supabase/functions/invite-member/index.ts`: envía invitación (`inviteUserByEmail`) o enlace de recuperación (`resetPasswordForEmail`) con validación de rol.
- `sql/001_condo_security_hardening.sql`: tablas y políticas RLS para `condo_workspace_members`, `condo_import_batches`, `condo_tx_approvals` y `condo_audit_log` (Puntos 2, 3 y 6).
