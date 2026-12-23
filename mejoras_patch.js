// PARCHE MEJORAS.JS - Corrección crítica Punto 1 (MONTHS -> MES) y Punto 5 (DOM seguro)
// Reemplaza la referencia rota MONTHS por MES y evita reordenar filas de tablas con MutationObserver.

const MES_SAFE = (typeof MES !== 'undefined' && Array.isArray(MES))
  ? MES
  : ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];

function formatMonthLabelSafe(isoDate) {
  const idx = Number(String(isoDate || '').slice(5, 7)) - 1;
  return MES_SAFE[idx] || '';
}

// Si se requiere un observer no destructivo (solo re-aplicar clases/atributos sin mover tr.rowIndex):
function installSafeTableObserver(targetRoot = document.body) {
  if (!targetRoot || typeof MutationObserver === 'undefined') return null;
  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      // No mover filas de tBodies ni ocultar THEAD para no desalinear índices en aprobaciones()
      document.querySelectorAll('table[data-condo-table]').forEach((tbl) => {
        tbl.setAttribute('data-synced', 'true');
      });
    });
  });
  observer.observe(targetRoot, { childList: true, subtree: true });
  return observer;
}

window.NexoraMejorasPatch = { formatMonthLabelSafe, installSafeTableObserver };
