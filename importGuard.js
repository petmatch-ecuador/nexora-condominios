// ============================================================================
// importGuard.js — Archivo completo para reemplazar/integrar en nexora-condominios
// Bloquea la recarga de matrices ya importadas (por SHA-256 y por nombre de archivo)
// y registra cada lote en Supabase (public.condo_import_batches).
// ============================================================================

/**
 * Calcula el hash SHA-256 del archivo seleccionado.
 * Detecta duplicados aunque el usuario renombre el archivo.
 * @param {File} file
 * @returns {Promise<string>}
 */
export async function computeFileSha256(file) {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Consulta en Supabase si la matriz (por hash SHA-256 o nombre) ya fue cargada
 * y se encuentra activa (status = 'completed') para ese condominio y año fiscal.
 */
export async function checkMatrixAlreadyLoaded(supabase, {
  condoId,
  fiscalYear,
  matrixType,
  fileHash,
  fileName,
}) {
  const cleanName = String(fileName || '').replace(/"/g, '').trim();

  const { data, error } = await supabase
    .from('condo_import_batches')
    .select('id, file_name, file_hash, row_count, uploaded_by, created_at, status')
    .eq('condo_id', condoId)
    .eq('fiscal_year', Number(fiscalYear))
    .eq('matrix_type', matrixType)
    .eq('status', 'completed')
    .or(`file_hash.eq.${fileHash},file_name.eq."${cleanName}"`)
    .order('created_at', { ascending: false })
    .limit(1);

  if (error) {
    throw new Error(`No se pudo verificar el historial de importación: ${error.message}`);
  }

  const existing = data && data.length > 0 ? data[0] : null;
  return {
    alreadyLoaded: Boolean(existing),
    batch: existing,
  };
}

/**
 * Renderiza el aviso de bloqueo en la UI y deshabilita el botón de guardar.
 * Si allowReplace = true (solo roles admin/contador), muestra un checkbox de confirmación explícita.
 */
export function renderImportLockBanner(containerEl, saveBtnEl, checkResult, allowReplace = false) {
  if (!containerEl || !saveBtnEl) return;

  if (!checkResult || !checkResult.alreadyLoaded || !checkResult.batch) {
    containerEl.innerHTML = '';
    containerEl.style.display = 'none';
    saveBtnEl.disabled = false;
    saveBtnEl.dataset.locked = 'false';
    saveBtnEl.dataset.replaceConfirmed = 'false';
    return;
  }

  const { file_name, created_at, row_count, uploaded_by } = checkResult.batch;
  const fecha = new Date(created_at).toLocaleString('es-EC');

  containerEl.style.display = 'block';
  containerEl.innerHTML = `
    <div style="border:1px solid #d97706;background:#fffbeb;color:#92400e;padding:12px 14px;border-radius:8px;font-size:14px;line-height:1.45;">
      <strong>Matriz ya cargada — recarga bloqueada.</strong>
      <div style="margin-top:4px;">
        Archivo previo: <code>${escapeHtml(file_name)}</code>
        (${Number(row_count || 0)} filas) · Fecha: ${escapeHtml(fecha)}${uploaded_by ? ` · Usuario: ${escapeHtml(uploaded_by)}` : ''}
      </div>
      ${
        allowReplace
          ? `<label style="display:inline-flex;gap:8px;align-items:center;margin-top:10px;cursor:pointer;font-weight:500;">
               <input type="checkbox" id="chk-unlock-replace" />
               <span>Desbloquear únicamente para reemplazar el lote anterior (queda registrado)</span>
             </label>`
          : `<div style="margin-top:6px;font-size:12px;color:#b45309;">Para evitar duplicados en Supabase, no se permite volver a cargar este archivo.</div>`
      }
    </div>
  `;

  saveBtnEl.disabled = true;
  saveBtnEl.dataset.locked = 'true';
  saveBtnEl.dataset.replaceConfirmed = 'false';

  if (allowReplace) {
    const chk = containerEl.querySelector('#chk-unlock-replace');
    if (chk) {
      chk.addEventListener('change', () => {
        saveBtnEl.disabled = !chk.checked;
        saveBtnEl.dataset.replaceConfirmed = chk.checked ? 'true' : 'false';
      });
    }
  }
}

/**
 * Registra el lote importado en condo_import_batches.
 * Si el índice único de Supabase dispara 23505, devuelve un mensaje claro al usuario.
 */
export async function registerImportBatch(supabase, {
  condoId,
  fiscalYear,
  matrixType,
  fileName,
  fileHash,
  rowCount,
  uploadedBy,
  replaceExisting = false,
}) {
  if (replaceExisting) {
    const { error: updErr } = await supabase
      .from('condo_import_batches')
      .update({ status: 'replaced' })
      .eq('condo_id', condoId)
      .eq('fiscal_year', Number(fiscalYear))
      .eq('matrix_type', matrixType)
      .eq('status', 'completed');

    if (updErr) {
      throw new Error(`No se pudo marcar el lote anterior como reemplazado: ${updErr.message}`);
    }
  }

  const { data, error } = await supabase
    .from('condo_import_batches')
    .insert({
      condo_id: condoId,
      fiscal_year: Number(fiscalYear),
      matrix_type: matrixType,
      file_name: fileName,
      file_hash: fileHash,
      row_count: Number(rowCount || 0),
      status: 'completed',
      uploaded_by: uploadedBy || null,
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error('Esta matriz ya fue cargada para este año y no se permite volver a cargarla.');
    }
    throw new Error(`Error al registrar el lote de importación: ${error.message}`);
  }

  return data;
}

/**
 * Ayudante listo para conectar en el evento change del input[type=file]
 * y al cambiar el año fiscal o el tipo de matriz.
 */
export async function verifyAndLockImportUI(supabase, {
  file,
  condoId,
  fiscalYear,
  matrixType,
  bannerEl,
  saveBtnEl,
  allowReplace = false,
}) {
  if (!file) {
    renderImportLockBanner(bannerEl, saveBtnEl, { alreadyLoaded: false, batch: null }, allowReplace);
    return { alreadyLoaded: false, fileHash: null, batch: null };
  }

  const fileHash = await computeFileSha256(file);
  const checkResult = await checkMatrixAlreadyLoaded(supabase, {
    condoId,
    fiscalYear,
    matrixType,
    fileHash,
    fileName: file.name,
  });

  renderImportLockBanner(bannerEl, saveBtnEl, checkResult, allowReplace);
  return { ...checkResult, fileHash };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
