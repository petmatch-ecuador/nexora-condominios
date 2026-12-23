// NEXORAEC SECURITY & ACCESS PATCH
// - Escapado HTML seguro para evitar XSS en renderClientModule()
// - Verificación de errores en inserts espejo (condo_transactions / condo_payables)
// - Flujo real de invitación / restablecimiento de clave para "Personas con acceso"

export function escHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function assertSupabaseOk(promiseOrResult, contextLabel = 'operación Supabase') {
  const res = await promiseOrResult;
  if (res && res.error) {
    const err = new Error(`${contextLabel}: ${res.error.message || 'error desconocido'}`);
    err.code = res.error.code;
    err.details = res.error.details;
    throw err;
  }
  return res;
}

/**
 * Por qué al usuario (ej. palmenac@gmail.com) NO le llega correo para poner clave:
 * 1) El botón "Autorizar" en Mi Cuenta solo guarda el correo en la lista de acceso del condominio,
 *    NO llama a Supabase Auth (inviteUserByEmail / resetPasswordForEmail).
 * 2) Si el usuario aún no existe en auth.users, resetPasswordForEmail no envía correo (o queda silencioso).
 * 3) Para que le llegue enlace real para definir/cambiar clave:
 *    - Opción A (recomendada): Edge Function con Service Role que llame a auth.admin.inviteUserByEmail()
 *      o genere recovery link y lo envíe vía SMTP/Resend con redirectTo = https://condominios.nexoraec.com/reset-password.
 *    - Opción B (frontend con usuario ya registrado): supabase.auth.resetPasswordForEmail(email, { redirectTo })
 */
export async function inviteOrResetCondoMember(supabase, { workspaceId, email, role = 'viewer', redirectTo }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new Error('Correo electrónico inválido.');
  }

  const targetRedirect = redirectTo || `${window.location.origin}/reset-password`;

  // 1. Registrar autorización en tabla de miembros (si falla por RLS/duplicado, reportar error real)
  const memberRes = await supabase
    .from('condo_workspace_members')
    .upsert(
      {
        workspace_id: workspaceId,
        email: normalizedEmail,
        role,
        status: 'invited',
        invited_at: new Date().toISOString()
      },
      { onConflict: 'workspace_id,email' }
    )
    .select()
    .single();

  if (memberRes.error) {
    throw new Error(`No se pudo autorizar el correo: ${memberRes.error.message}`);
  }

  // 2. Invocar Edge Function para enviar correo real de invitación / recuperación
  const fnRes = await supabase.functions.invoke('invite-member', {
    body: {
      workspace_id: workspaceId,
      email: normalizedEmail,
      role,
      redirect_to: targetRedirect
    }
  });

  if (fnRes.error) {
    return {
      authorized: true,
      emailSent: false,
      member: memberRes.data,
      warning: `Acceso autorizado, pero falló el envío de correo (${fnRes.error.message}). Revise SMTP/Edge Function.`
    };
  }

  return {
    authorized: true,
    emailSent: true,
    member: memberRes.data
  };
}
