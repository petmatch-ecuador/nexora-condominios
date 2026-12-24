
// Guardia global anti-recarga para formularios de autenticación
(function () {
  window.__nexoraLoginFallback = async function (e) {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    if (e && typeof e.stopPropagation === "function") e.stopPropagation();
    const emailEl = document.getElementById("loginEmail");
    const passEl = document.getElementById("loginPassword");
    const msgEl = document.getElementById("authMessage");
    const showMsg = (txt, isErr) => {
      if (msgEl) {
        msgEl.textContent = txt;
        msgEl.classList.remove("hidden");
        msgEl.classList.toggle("status-err", !!isErr);
      }
    };
    const email = (emailEl?.value || "").trim();
    const password = passEl?.value || "";
    if (!email || !password) {
      showMsg("Ingresa correo y contraseña.", true);
      return false;
    }
    const client = window.sb || (window.supabase && window.supabase.createClient
      ? window.supabase.createClient("https://xnujorpjfmzzclirirtg.supabase.co", "sb_publishable_62Q8bmjIM0c94VXJlOUXjg_7VVdOBXL", {
          auth: { persistSession: true, autoRefreshToken: true, storage: window.localStorage }
        })
      : null);
    if (!client?.auth) {
      showMsg("Error: el SDK de Supabase no cargó en el navegador.", true);
      return false;
    }
    window.sb = client;
    showMsg("Validando credenciales en Supabase...", false);
    try {
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) {
        const friendly = (error.message || "").toLowerCase().includes("invalid login")
          ? "Correo o contraseña incorrectos en Supabase."
          : error.message;
        showMsg(`Error: ${friendly}`, true);
        return false;
      }
      if (!data?.user) {
        showMsg("Error: Supabase no devolvió usuario de sesión.", true);
        return false;
      }
      if (typeof state !== "undefined") {
        state.user = data.user;
        if (typeof recordUserActivity === "function") recordUserActivity();
        if (typeof bootstrapSession === "function") {
          await bootstrapSession();
          return false;
        }
      }
      // Fallback visual si bootstrapSession aún no estaba listo
      document.getElementById("authModal")?.classList.add("hidden");
      document.getElementById("landingPage")?.classList.add("hidden");
      document.getElementById("appShell")?.classList.remove("hidden");
      const lbl = document.getElementById("userEmailLabel");
      if (lbl) lbl.textContent = data.user.email || email;
    } catch (err) {
      showMsg(`Error de red/auth: ${err?.message || err}`, true);
    }
    return false;
  };

  if (typeof window.handleNexoraLogin !== "function") {
    window.handleNexoraLogin = window.__nexoraLoginFallback;
  }

  document.addEventListener("submit", function (e) {
    if (e.target && (e.target.id === "loginForm" || e.target.id === "demoForm")) {
      e.preventDefault();
      e.stopPropagation();
      if (e.target.id === "loginForm") {
        (window.handleNexoraLogin || window.__nexoraLoginFallback)(e);
      } else if (typeof window.handleNexoraDemo === "function") {
        window.handleNexoraDemo(e);
      }
    }
  }, true);
})();

// ============================================================================
// NEXORA-CONDOMINIOS - SISTEMA CONTABLE MULTI-AÑO Y MULTI-CONDOMINIO
// ============================================================================

const PROJECT_SLUG = "nexora-condominios";
const SUPABASE_URL = "https://xnujorpjfmzzclirirtg.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_62Q8bmjIM0c94VXJlOUXjg_7VVdOBXL";
const SUPER_ADMIN_EMAIL = "nexoraec@yahoo.com";
const GENERAL_ACCOUNTANT_EMAILS = ["nexoraec@yahoo.com", "nexoraecpruebas@yahoo.com"];
const ACCOUNTING_APPROVAL_STORAGE_PREFIX = "nexora_tx_approvals_";
const WHATSAPP_PHONE = "593999140028";
const INACTIVITY_LIMIT_MS = 60 * 60 * 1000;
const FISCAL_YEARS = Array.from({ length: new Date().getFullYear() + 2 - 2021 }, (_, i) => 2021 + i);
const MONTHS = ["ENERO","FEBRERO","MARZO","ABRIL","MAYO","JUNIO","JULIO","AGOSTO","SEPTIEMBRE","OCTUBRE","NOVIEMBRE","DICIEMBRE"];

// Todo texto que llega de la base se muestra como texto, nunca como código de la página
function textoSeguro(v) {
  if (typeof v === "string") return v.replace(/</g, "\u2039").replace(/>/g, "\u203a").replace(/"/g, "\u201d");
  if (Array.isArray(v)) return v.map(textoSeguro);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, textoSeguro(x)]));
  return v;
}
async function fetchSeguro(url, opciones) {
  const r = await fetch(url, opciones);
  if (!String(url?.url || url).includes("/rest/v1/") || !(r.headers.get("content-type") || "").includes("json")) return r;
  const cuerpo = await r.clone().text();
  if (!cuerpo) return r;
  const h = new Headers(r.headers);
  h.delete("content-length");
  return new Response(JSON.stringify(textoSeguro(JSON.parse(cuerpo))), { status: r.status, statusText: r.statusText, headers: h });
}

// La base entrega máximo 1000 filas por consulta: se piden todas por partes
async function todasLasFilas(consulta) {
  const filas = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await consulta().order("id").range(i, i + 999);
    if (error) return { data: null, error };
    filas.push(...data);
    if (data.length < 1000) return { data: filas, error: null };
  }
}

let sb = null;
window.sb = null;
try {
  if (window.supabase && typeof window.supabase.createClient === "function") {
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, storage: window.localStorage },
      global: { fetch: fetchSeguro }
    });
    window.sb = sb;
  }
} catch (err) {
  console.warn("No se pudo inicializar Supabase:", err);
}

const state = {
  user: null,
  isSuperAdmin: false,
  workspaces: [],
  activeWorkspaceId: null,
  activeLicense: null,
  activeModule: "dashboard",
  fiscalYear: new Date().getFullYear(),
  reportMonth: 3, // 1..12 o 0 = Anual
  accounts: [],
  units: [],
  unitYears: [],
  cashAccounts: [],
  alicuotaPayments: [],
  transactions: [],
  incomeEntries: [],
  expenseEntries: [],
  payables: [],
  closures: [],
  adminLicenses: [],
  bankStatementEnding: null,
  importType: "transactions",
  importYear: 2021,
  importPreview: { valid: [], errors: [], totalDebit: 0, totalCredit: 0 },
  importFileName: "",
  importLastSavedSummary: "",
  importFileHash: "",
  importLockInfo: null,
  importReplaceConfirmed: false,
  incomeExpenseTab: "INGRESOS",
  chartOfAccounts: [
    { code: "1.1.01", name: "Caja General", type: "ACTIVO", flow: "BOTH" },
    { code: "1.1.02", name: "Banco Cuenta Corriente Operativa", type: "ACTIVO", flow: "BOTH" },
    { code: "1.1.03", name: "Banco Fondo de Reserva", type: "ACTIVO", flow: "BOTH" },
    { code: "1.1.04", name: "Cuentas por Cobrar Alícuotas", type: "ACTIVO", flow: "INCOME" },
    { code: "1.1.05", name: "Crédito Tributario IVA / Retenciones", type: "ACTIVO", flow: "EXPENSE" },
    { code: "2.1.01", name: "Cuentas por Pagar Proveedores", type: "PASIVO", flow: "EXPENSE" },
    { code: "2.1.02", name: "Retenciones en la Fuente IR por Pagar (SRI)", type: "PASIVO", flow: "EXPENSE" },
    { code: "2.1.03", name: "Retenciones de IVA por Pagar (SRI)", type: "PASIVO", flow: "EXPENSE" },
    { code: "2.1.05", name: "Fondo de Reserva (Pasivo/Asignado)", type: "PASIVO", flow: "BOTH" },
    { code: "3.1.01", name: "Patrimonio / Superávit Acumulado", type: "PATRIMONIO", flow: "BOTH" },
    { code: "4.1.01", name: "Alícuotas ordinarias", type: "INGRESO", flow: "INCOME" },
    { code: "4.1.02", name: "Cuotas extraordinarias", type: "INGRESO", flow: "INCOME" },
    { code: "4.1.03", name: "Uso de áreas comunes / Alquileres", type: "INGRESO", flow: "INCOME" },
    { code: "4.1.04", name: "Multas y recargos por mora", type: "INGRESO", flow: "INCOME" },
    { code: "4.1.05", name: "Otros ingresos / Intereses bancarios", type: "INGRESO", flow: "INCOME" },
    { code: "5.1.01", name: "Seguridad y guardianía", type: "GASTO", flow: "EXPENSE" },
    { code: "5.1.02", name: "Limpieza y mantenimiento", type: "GASTO", flow: "EXPENSE" },
    { code: "5.1.03", name: "Servicios básicos (agua, luz, telecom)", type: "GASTO", flow: "EXPENSE" },
    { code: "5.1.04", name: "Mantenimiento de ascensores y equipos", type: "GASTO", flow: "EXPENSE" },
    { code: "5.1.05", name: "Jardinería y áreas verdes", type: "GASTO", flow: "EXPENSE" },
    { code: "5.1.06", name: "Administración y honorarios", type: "GASTO", flow: "EXPENSE" },
    { code: "5.1.07", name: "Seguros del condominio", type: "GASTO", flow: "EXPENSE" },
    { code: "5.1.08", name: "Comisiones y gastos bancarios", type: "GASTO", flow: "EXPENSE" }
  ],
  withholdingRates: {
    // Resolución NAC-DGERCGC26-00000009, vigente desde el 1 de marzo de 2026
    ir: [
      { code: "IR_0", label: "0% - Sin retención / RIMPE negocio popular", rate: 0 },
      { code: "IR_1", label: "1% - Transporte / RIMPE emprendedor", rate: 0.01 },
      { code: "IR_1_75", label: "1,75% - Bienes en estado natural (comercializador)", rate: 0.0175 },
      { code: "IR_2", label: "2% - Bienes / energía eléctrica / seguros / construcción", rate: 0.02 },
      { code: "IR_3", label: "3% - Mano de obra (persona natural) / otros sin tarifa", rate: 0.03 },
      { code: "IR_5", label: "5% - Servicios profesionales de sociedades / comisiones", rate: 0.05 },
      { code: "IR_10", label: "10% - Honorarios de personas naturales / arriendos", rate: 0.10 }
    ],
    iva: [
      { code: "IVA_0", label: "0% - Sin retención IVA", rate: 0 },
      { code: "IVA_30", label: "30% - Bienes", rate: 0.30 },
      { code: "IVA_70", label: "70% - Servicios", rate: 0.70 },
      { code: "IVA_100", label: "100% - Honorarios / Liquidación compra", rate: 1.00 }
    ]
  },
  txFilterMonth: 0,
  txFilterCat: "ALL",
  txSearchQuery: "",
  txExpandedMonth: null,
  unitSearchQuery: "",
  unitFilterMonth: 0,
  unitShowResults: false,
  aliSearchQuery: "",
  aliExpandedUnitId: null,
  unitExpandedId: null,
  cxcExpandedMonth: null,
  cxcExpandedUnitId: null,
  cxcViewTab: "MONTHS",
  lastActivityAt: Date.now()
};


function isGeneralAccountant() {
  const email = (state.user?.email || "").trim().toLowerCase();
  return state.isSuperAdmin || GENERAL_ACCOUNTANT_EMAILS.includes(email);
}

function getTxApprovals() {
  try {
    const raw = window.localStorage.getItem(getScopedStorageKey("tx_approvals"));
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function setTxApprovalStatus(txId, status, note = "") {
  if (!state.activeWorkspaceId || !state.user?.id || !txId) return;
  const map = getTxApprovals();
  map[txId] = {
    status, // "PENDIENTE" | "APROBADO"
    note,
    by: state.user.email || state.user.id,
    at: new Date().toISOString()
  };
  window.localStorage.setItem(getScopedStorageKey("tx_approvals"), JSON.stringify(map));
}


async function computeTextSha256(text = "") {
  try {
    const enc = new TextEncoder().encode(String(text || ""));
    const buf = await crypto.subtle.digest("SHA-256", enc);
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch (_) {
    let h = 0;
    const s = String(text || "");
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return "fnv_" + Math.abs(h).toString(16);
  }
}

function getLocalImportBatches() {
  try {
    const raw = window.localStorage.getItem(getScopedStorageKey("import_batches"));
    return raw ? JSON.parse(raw) : [];
  } catch (_) {
    return [];
  }
}

function saveLocalImportBatch(entry) {
  if (!state.activeWorkspaceId || !state.user?.id) return;
  const list = getLocalImportBatches().map((b) =>
    entry.replaceExisting &&
    Number(b.fiscal_year) === Number(entry.fiscal_year) &&
    b.matrix_type === entry.matrix_type &&
    b.status === "completed"
      ? { ...b, status: "replaced" }
      : b
  );
  list.unshift(entry);
  window.localStorage.setItem(getScopedStorageKey("import_batches"), JSON.stringify(list.slice(0, 300)));
}

async function checkImportDuplicateLock(fileName, contentText, matrixType, fiscalYear) {
  const cleanName = String(fileName || "").trim().toLowerCase();
  const hash = await computeTextSha256(contentText || cleanName);
  const localList = getLocalImportBatches();
  let match = localList.find(
    (b) =>
      b.status === "completed" &&
      Number(b.fiscal_year) === Number(fiscalYear) &&
      b.matrix_type === matrixType &&
      (b.file_hash === hash || (cleanName && String(b.file_name || "").trim().toLowerCase() === cleanName))
  ) || null;

  if (!match && sb && state.activeWorkspaceId) {
    try {
      const { data, error } = await sb
        .from("condo_import_batches")
        .select("id, file_name, file_hash, row_count, uploaded_by, created_at, status")
        .eq("condo_id", String(state.activeWorkspaceId))
        .eq("fiscal_year", Number(fiscalYear))
        .eq("matrix_type", matrixType)
        .eq("status", "completed")
        .order("created_at", { ascending: false })
        .limit(50);
      if (!error && Array.isArray(data)) {
        match = data.find(
          (b) =>
            b.file_hash === hash ||
            (cleanName && String(b.file_name || "").trim().toLowerCase() === cleanName)
        ) || null;
      }
    } catch (_) {}
  }

  return { alreadyLoaded: Boolean(match), batch: match, fileHash: hash };
}

function extractUnitCodeFromDetail(detail = "", concept = "") {
  const txt = `${detail} ${concept}`.toUpperCase();
  const m = txt.match(/\b([0-9]{1,2}[A-Z]|DEP[-_ ]?[0-9A-Z]+)\b/);
  return m ? m[1].replace(/[-_ ]/g, "") : "";
}

function fmtMoney(val) {
  const n = Number(val || 0);
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function recordUserActivity() { state.lastActivityAt = Date.now(); }

function clearSupabaseLocalStorageTokens() {
  Object.keys(window.localStorage).forEach((k) => {
    if (k.startsWith("sb-") || k.includes("supabase")) window.localStorage.removeItem(k);
  });
}

async function enforceInactivityTimeout() {
  if (!state.user) return;
  if (Date.now() - state.lastActivityAt >= INACTIVITY_LIMIT_MS) {
    try { await sb.auth.signOut(); } catch (_) {}
    clearSupabaseLocalStorageTokens();
    state.user = null;
    state.workspaces = [];
    state.activeWorkspaceId = null;
    state.activeLicense = null;
    state.units = [];
    state.unitYears = [];
    state.cashAccounts = [];
    state.alicuotaPayments = [];
    state.transactions = [];
    state.payables = [];
    state.closures = [];
    showLandingView();
    openAuthModal("login", "Sesión cerrada automáticamente tras 60 minutos de inactividad.");
  }
}

function initInactivityMonitor() {
  ["click", "mousemove", "pointerdown", "keydown", "input", "change", "wheel", "scroll", "touchstart"].forEach((ev) => {
    window.addEventListener(ev, recordUserActivity, { passive: true });
  });
  setInterval(enforceInactivityTimeout, 30000);
}

function showAuthMessage(msg) {
  const box = document.getElementById("authMessage");
  if (!box) return;
  box.textContent = msg;
  box.classList.remove("hidden");
}

function switchAuthTab(tab) {
  document.querySelectorAll("[data-auth-tab]").forEach((b) => b.classList.toggle("active", b.dataset.authTab === tab));
  document.getElementById("loginForm")?.classList.toggle("hidden", tab !== "login");
  document.getElementById("demoForm")?.classList.toggle("hidden", tab !== "demo");
}

function openAuthModal(tab = "login", message = "") {
  if (state.user) return;
  switchAuthTab(tab);
  const le = document.getElementById("loginEmail");
  const lp = document.getElementById("loginPassword");
  if (le) le.value = "";
  if (lp) lp.value = "";
  const msgBox = document.getElementById("authMessage");
  if (message) showAuthMessage(message);
  else msgBox?.classList.add("hidden");
  document.getElementById("authModal")?.classList.remove("hidden");
}

function closeAuthModal() { document.getElementById("authModal")?.classList.add("hidden"); }

function showLandingView() {
  document.getElementById("appShell")?.classList.add("hidden");
  document.getElementById("landingPage")?.classList.remove("hidden");
}

function syncGlobalYearSelect() {
  const sel = document.getElementById("globalFiscalYearSelect");
  if (!sel) return;
  sel.innerHTML = FISCAL_YEARS.map((y) => `<option value="${y}" ${Number(state.fiscalYear) === y ? "selected" : ""}>${y}</option>`).join("");
  sel.value = String(state.fiscalYear);
}

function ensureMyAccountNavItem() {
  const nav = document.getElementById("clientNav");
  if (!nav) return;
  if (!nav.querySelector('[data-module="myAccount"]')) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "nav-item";
    btn.dataset.module = "myAccount";
    btn.textContent = "⚙️ Mi Cuenta";
    btn.addEventListener("click", () => {
      document.querySelectorAll("#clientNav .nav-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.activeModule = "myAccount";
      renderClientModule();
    });
    nav.appendChild(btn);
  }
  if (!nav.querySelector('[data-module="auditLog"]')) {
    const abtn = document.createElement("button");
    abtn.type = "button";
    abtn.className = "nav-item";
    abtn.dataset.module = "auditLog";
    abtn.textContent = "📋 Auditoría";
    abtn.addEventListener("click", () => {
      document.querySelectorAll("#clientNav .nav-item").forEach((b) => b.classList.remove("active"));
      abtn.classList.add("active");
      state.activeModule = "auditLog";
      renderClientModule();
    });
    const addModBtn = (modKey, label, beforeEl) => {
      if (nav.querySelector(`[data-module="${modKey}"]`)) return;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "nav-item";
      b.dataset.module = modKey;
      b.textContent = label;
      b.addEventListener("click", () => {
        document.querySelectorAll("#clientNav .nav-item").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        state.activeModule = modKey;
        renderClientModule();
      });
      if (beforeEl) nav.insertBefore(b, beforeEl);
      else nav.appendChild(b);
    };
    // Unificar catálogo de unidades/alícuotas y flujo contable separado (Ingresos | Gastos)
    const aliBtn = nav.querySelector('[data-module="alicuotas"]');
    if (aliBtn) aliBtn.remove();
    const txBtn = nav.querySelector('[data-module="transactions"]');
    if (txBtn) txBtn.remove();
    const incBtn = nav.querySelector('[data-module="income"]');
    if (incBtn) incBtn.remove();
    const expBtn = nav.querySelector('[data-module="expenses"]');
    if (expBtn) expBtn.remove();

    const unitsBtn = nav.querySelector('[data-module="units"]');
    if (unitsBtn) unitsBtn.textContent = "🏢 Unidades y Alícuotas";

    const cxpBtn = nav.querySelector('[data-module="payables"]');
    addModBtn("accountingFlow", "📒 Ingresos y Gastos", cxpBtn);
    addModBtn("chartOfAccounts", "🗂️ Catálogo de Cuentas", cxpBtn);
    nav.appendChild(abtn);
  }
}

function renderAppShell() {
  closeAuthModal();
  document.getElementById("landingPage")?.classList.add("hidden");
  document.getElementById("appShell")?.classList.remove("hidden");
  document.getElementById("userEmailLabel").textContent = state.user.email || "";
  const isAdmin = (state.user.email || "").toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase();
  state.isSuperAdmin = isAdmin;
  document.getElementById("clientNav")?.classList.toggle("hidden", isAdmin);
  document.getElementById("adminSidebarSection")?.classList.toggle("hidden", !isAdmin);
  document.getElementById("adminTopCounters")?.classList.toggle("hidden", !isAdmin);
  if (!isAdmin) ensureMyAccountNavItem();
  syncGlobalYearSelect();
}

function initLandingAndAuthEvents() {
  const openLogin = () => openAuthModal("login");
  const openDemo = () => openAuthModal("demo");

  document.getElementById("openLoginBtn")?.addEventListener("click", openLogin);
  document.getElementById("openDemoHeaderBtn")?.addEventListener("click", openDemo);
  document.getElementById("openDemoHeroBtn")?.addEventListener("click", openDemo);
  document.getElementById("closeAuthModalBtn")?.addEventListener("click", closeAuthModal);

  let modalBackdropMouseDown = false;
  const authModalEl = document.getElementById("authModal");
  authModalEl?.addEventListener("mousedown", (e) => {
    modalBackdropMouseDown = (e.target && e.target.id === "authModal");
  });
  authModalEl?.addEventListener("click", (e) => {
    if (modalBackdropMouseDown && e.target && e.target.id === "authModal") {
      closeAuthModal();
    }
    modalBackdropMouseDown = false;
  });

  document.querySelectorAll("[data-auth-tab]").forEach((btn) =>
    btn.addEventListener("click", () => switchAuthTab(btn.dataset.authTab))
  );

  document.getElementById("globalFiscalYearSelect")?.addEventListener("change", (e) => {
    state.fiscalYear = Number(e.target.value);
    state.bankStatementEnding = null;
    updateLicenseBanner();
    renderClientModule();
  });

  document.getElementById("loginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;

    if (!sb?.auth) {
      showAuthMessage("Error: el SDK de Supabase no cargó. Verifica SUPABASE_ANON_KEY.");
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    showAuthMessage("Validando credenciales...");

    try {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        showAuthMessage(`Error: ${error.message}`);
        return;
      }
      state.user = data.user;
      recordUserActivity();
      await bootstrapSession();
    } catch (err) {
      showAuthMessage(`No se pudo conectar con Supabase: ${err?.message || err}`);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  document.getElementById("demoForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const condoName = document.getElementById("demoCondoName").value.trim();
    const email = document.getElementById("demoEmail").value.trim();
    const password = document.getElementById("demoPassword").value;

    if (!sb?.auth) {
      showAuthMessage("Error: el SDK de Supabase no cargó. Verifica SUPABASE_ANON_KEY.");
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    showAuthMessage("Creando cuenta demo...");

    try {
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: { data: { condo_name: condoName } }
      });
      if (error) {
        showAuthMessage(`Error: ${error.message}`);
        return;
      }
      if (data?.session?.user) {
        state.user = data.session.user;
        recordUserActivity();
        await provisionDemoWorkspaceIfNeeded(condoName);
        await bootstrapSession();
      } else {
        showAuthMessage("Cuenta demo creada. Revisa tu correo para confirmarla o intenta iniciar sesión.");
      }
    } catch (err) {
      showAuthMessage(`No se pudo crear la demo: ${err?.message || err}`);
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  document.getElementById("logoutBtn")?.addEventListener("click", async () => {
    try { await sb.auth.signOut(); } catch (_) {}
    clearSupabaseLocalStorageTokens();
    state.user = null;
    state.workspaces = [];
    state.activeWorkspaceId = null;
    state.activeLicense = null;
    state.units = [];
    state.unitYears = [];
    state.cashAccounts = [];
    state.alicuotaPayments = [];
    state.transactions = [];
    state.payables = [];
    state.closures = [];
    const le = document.getElementById("loginEmail");
    const lp = document.getElementById("loginPassword");
    const de = document.getElementById("demoEmail");
    const dp = document.getElementById("demoPassword");
    const dc = document.getElementById("demoCondoName");
    if (le) le.value = "";
    if (lp) lp.value = "";
    if (de) de.value = "";
    if (dp) dp.value = "";
    if (dc) dc.value = "";
    const msg = document.getElementById("authMessage");
    if (msg) { msg.textContent = ""; msg.classList.add("hidden"); }
    showLandingView();
  });
}


function getScopedStorageKey(prefix, wsId = state.activeWorkspaceId) {
  const uid = state.user?.id || "anon";
  const wid = wsId || "none";
  return `nexora_${prefix}_${uid}_${wid}`;
}

function assertActiveWorkspace() {
  if (!state.user?.id) {
    throw new Error("Sesión no válida: inicia sesión nuevamente.");
  }
  if (!state.activeWorkspaceId) {
    throw new Error("No hay un condominio activo seleccionado.");
  }
  const exists = state.workspaces.some((w) => String(w.id) === String(state.activeWorkspaceId));
  if (!exists && !state.isSuperAdmin) {
    throw new Error("El condominio seleccionado no pertenece a tu cuenta.");
  }
}

function getAuditLog() {
  try {
    const raw = window.localStorage.getItem(getScopedStorageKey("audit"));
    return raw ? JSON.parse(raw) : [];
  } catch (_) {
    return [];
  }
}

function addAuditEntry(action, entity, detail) {
  if (!state.activeWorkspaceId || !state.user?.id) return;
  const logs = getAuditLog();
  logs.unshift({
    id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
    at: new Date().toISOString(),
    workspace_id: state.activeWorkspaceId,
    user_id: state.user.id,
    user_email: state.user?.email || "desconocido",
    action,
    entity,
    detail
  });
  window.localStorage.setItem(getScopedStorageKey("audit"), JSON.stringify(logs.slice(0, 500)));
}

function renderAccountHeaderBanner() {
  const banner = document.getElementById("licenseBanner");
  if (!banner) return;
  const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
  const p = getLocalCondoProfile();
  const razon = p.razon_social || ws?.name || "Condominio";
  const ruc = p.ruc || "Sin RUC";
  const tel = p.telefono || "Sin teléfono";
  const mail = p.correo || state.user?.email || "Sin correo";
  const admin = p.administrador || "Sin administrador";
  const dir = p.direccion || "Sin dirección";
  const closure = state.closures.find((c) => Number(c.fiscal_year) === Number(state.fiscalYear));
  const licText = state.activeLicense
    ? `Año fiscal: <strong>${state.fiscalYear}</strong> (${closure?.is_closed ? "CERRADO" : "ABIERTO"}) · Vigencia: <strong>${new Date(state.activeLicense.expires_at).toLocaleDateString()}</strong>`
    : `Año fiscal: <strong>${state.fiscalYear}</strong>`;

  banner.classList.remove("hidden");
  banner.style.display = "flex";
  banner.style.justifyContent = "space-between";
  banner.style.alignItems = "center";
  banner.style.flexWrap = "wrap";
  banner.style.gap = "12px";
  banner.innerHTML = `
    <div style="font-size:13px;line-height:1.4;">
      <div style="font-weight:700;font-size:14px;color:#071426;">
        ${razon} <span style="font-weight:500;color:#334155;">· RUC: ${ruc}</span>
      </div>
      <div style="color:#1e293b;">
        📞 ${tel} · ✉️ ${mail} · 👤 Admin: ${admin} · 📍 ${dir}
      </div>
      <div style="font-size:12px;color:#0c4a6e;margin-top:2px;">${licText}</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <button type="button" class="btn btn-primary btn-sm" id="bannerEditAccountBtn">✏️ Editar datos</button>
      <button type="button" class="btn btn-dark btn-sm" id="bannerAuditBtn">📋 Auditoría</button>
    </div>
  `;

  document.getElementById("bannerEditAccountBtn")?.addEventListener("click", () => {
    state.activeModule = "myAccount";
    document.querySelectorAll("#clientNav .nav-item").forEach((b) => {
      b.classList.toggle("active", b.dataset.module === "myAccount");
    });
    renderClientModule();
  });

  document.getElementById("bannerAuditBtn")?.addEventListener("click", () => {
    state.activeModule = "auditLog";
    document.querySelectorAll("#clientNav .nav-item").forEach((b) => {
      b.classList.toggle("active", b.dataset.module === "auditLog");
    });
    renderClientModule();
  });
}

function updateLicenseBanner() {
  const badge = document.getElementById("licenseBadge");
  if (state.activeLicense && badge) {
    badge.textContent = state.activeLicense.status === "active" ? "Plan activo" : state.activeLicense.status === "demo" ? "Demo 3 días" : "Pendiente de activación";
  }
  if (!state.isSuperAdmin && state.activeWorkspaceId) {
    renderAccountHeaderBanner();
  }
}


async function provisionDemoWorkspaceIfNeeded(condoName = "") {
  if (!state.user?.id || !sb) return;
  try {
    const { data: existing } = await sb
      .from("condo_workspaces")
      .select("id")
      .eq("owner_id", state.user.id)
      .limit(1);
    if (existing && existing.length > 0) return;

    const wsName = (condoName || state.user.user_metadata?.condo_name || "Mi Condominio").trim();
    const { data: ws, error: wsErr } = await sb
      .from("condo_workspaces")
      .insert({
        name: wsName,
        owner_id: state.user.id,
        opening_bank_balance: 0
      })
      .select()
      .single();
    if (wsErr || !ws) return;

    const expiresAt = new Date().toISOString(); // la demo la activa el administrador
    await sb.from("condo_licenses").insert({
      workspace_id: ws.id,
      plan_code: "demo_3d",
      status: "pendiente",
      expires_at: expiresAt,
      amount_usd: 0
    });
  } catch (err) {
    console.warn("No se pudo aprovisionar workspace demo automáticamente:", err);
  }
}

async function bootstrapSession() {
  renderAppShell();
  if (state.isSuperAdmin) {
    await loadAdminLicenses();
    renderAdminView();
    return;
  }
  let { data: wsList, error } = await sb.from("condo_workspaces").select("*").order("created_at", { ascending: true });
  if (error) {
    document.getElementById("moduleContent").innerHTML = `<div class="status-msg status-err">${error.message}</div>`;
    return;
  }
  if (!wsList || wsList.length === 0) {
    if (typeof provisionDemoWorkspaceIfNeeded === "function") {
      await provisionDemoWorkspaceIfNeeded(state.user?.user_metadata?.condo_name || "Mi Condominio");
      const retry = await sb.from("condo_workspaces").select("*").order("created_at", { ascending: true });
      if (!retry.error) wsList = retry.data || [];
    }
  }
  state.workspaces = wsList || [];
  const sel = document.getElementById("workspaceSelector");
  sel.innerHTML = state.workspaces.length
    ? state.workspaces.map((w) => `<option value="${w.id}">${w.name}</option>`).join("")
    : `<option value="">Sin condominio asignado</option>`;
  state.activeWorkspaceId = state.workspaces[0]?.id || null;
  if (state.activeWorkspaceId) sel.value = state.activeWorkspaceId;
  sel.onchange = async () => {
    state.activeWorkspaceId = sel.value;
    await loadWorkspaceData();
    abrirUltimoAnio();
    renderClientModule();
  };
  if (!state.activeWorkspaceId) {
    document.getElementById("moduleContent").innerHTML = `
      <div class="panel-box">
        <h3>Aún no tienes un condominio asignado</h3>
        <p>Crea tu espacio de trabajo para comenzar a registrar cajas, alícuotas y balances.</p>
        <div class="form-grid" style="max-width:480px;margin-top:12px;">
          <label>Nombre del Condominio
            <input type="text" id="quickCondoName" placeholder="Ej. Conjunto Residencial Ejemplo" />
          </label>
          <button type="button" id="quickCreateCondoBtn" class="btn btn-success">Crear Condominio</button>
        </div>
        <div id="quickCondoMsg" style="margin-top:10px;"></div>
      </div>`;
    document.getElementById("quickCreateCondoBtn")?.addEventListener("click", async () => {
      const name = (document.getElementById("quickCondoName")?.value || "Mi Condominio").trim();
      const msgEl = document.getElementById("quickCondoMsg");
      const { data: ws, error: insErr } = await sb
        .from("condo_workspaces")
        .insert({ name, owner_id: state.user.id, opening_bank_balance: 0 })
        .select()
        .single();
      if (insErr) {
        if (msgEl) msgEl.innerHTML = `<div class="status-msg status-err">${insErr.message}</div>`;
        return;
      }
      if (ws) {
        const expiresAt = new Date().toISOString(); // la demo la activa el administrador
        await sb.from("condo_licenses").insert({
          workspace_id: ws.id, plan_code: "demo_3d", status: "pendiente", expires_at: expiresAt, amount_usd: 0
        });
        await bootstrapSession();
      }
    });
    return;
  }
  await loadWorkspaceData();
  abrirUltimoAnio();
  renderClientModule();
}

function abrirUltimoAnio() {
  const anios = state.transactions.map((t) => Number(t.fiscal_year)).filter(Boolean);
  state.fiscalYear = anios.length ? Math.max(...anios) : new Date().getFullYear();
  syncGlobalYearSelect();
  updateLicenseBanner();
}

async function loadWorkspaceData() {
  assertActiveWorkspace();
  const wsId = state.activeWorkspaceId;
  if (!wsId) return;
  const [lic, units, uy, cash, ali, tx, cxp, clo] = await Promise.all([
    sb.from("condo_licenses").select("*").eq("workspace_id", wsId).maybeSingle(),
    todasLasFilas(() => sb.from("condo_units").select("*").eq("workspace_id", wsId).order("unit_code")),
    todasLasFilas(() => sb.from("condo_unit_years").select("*").eq("workspace_id", wsId)),
    sb.from("condo_cash_accounts").select("*").eq("workspace_id", wsId).order("name"),
    todasLasFilas(() => sb.from("condo_alicuota_payments").select("*").eq("workspace_id", wsId)),
    todasLasFilas(() => sb.from("condo_transactions").select("*").eq("workspace_id", wsId).order("tx_date", { ascending: false })),
    todasLasFilas(() => sb.from("condo_payables").select("*").eq("workspace_id", wsId).order("tx_date", { ascending: false })),
    sb.from("condo_fiscal_closures").select("*").eq("workspace_id", wsId).order("fiscal_year")
  ]);
  const fallo = [units, uy, cash, ali, tx, cxp].find((r) => r.error);
  if (fallo) alert(`No se pudo cargar toda la información (${fallo.error.message}). No registres nada y recarga la página.`);
  state.activeLicense = lic.data || null;
  state.accounts = [];
  state.units = units.data || [];
  state.unitYears = uy.data || [];
  state.cashAccounts = cash.data || [];
  state.alicuotaPayments = ali.data || [];
  const vivos = (filas) => (filas || []).filter((r) => !r.anulado_en);
  state.anulados = (tx.data || []).filter((r) => r.anulado_en).map((r) => ({ ...r, _tipo: "Movimiento" }));
  state.transactions = vivos(tx.data);
  try {
    const [incRes, expRes] = await Promise.all([
      todasLasFilas(() => sb.from("condo_income_entries").select("*").eq("workspace_id", wsId).order("fecha_emision", { ascending: false })),
      todasLasFilas(() => sb.from("condo_expense_entries").select("*").eq("workspace_id", wsId).order("fecha_registro_contable", { ascending: false }))
    ]);
    state.incomeEntries = incRes.error ? [] : vivos(incRes.data);
    state.expenseEntries = expRes.error ? [] : vivos(expRes.data);
    state.anulados.push(...(incRes.data || []).filter((r) => r.anulado_en).map((r) => ({ ...r, _tipo: "Ingreso" })),
      ...(expRes.data || []).filter((r) => r.anulado_en).map((r) => ({ ...r, _tipo: "Gasto" })));
  } catch (_) {
    state.incomeEntries = [];
    state.expenseEntries = [];
  }
  state.payables = vivos(cxp.data);
  state.closures = clo.data || [];
  updateLicenseBanner();
}

function getLocalCondoProfile() {
  const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
  if (ws?.perfil) return ws.perfil;
  try {
    const raw = window.localStorage.getItem(getScopedStorageKey("profile"));
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

function saveLocalCondoProfile(profile) {
  if (!state.activeWorkspaceId || !state.user?.id) return;
  window.localStorage.setItem(getScopedStorageKey("profile"), JSON.stringify(profile));
}

function groupByRubric(rows, category) {
  const map = new Map();
  rows.filter((t) => (t.category || "").toUpperCase() === category).forEach((t) => {
    const grp = (t.rubric_group || t.account_label || "General").trim();
    const sub = (t.rubric_sub || t.concept || "Detalle").trim();
    const val = category === "INGRESOS" ? Number(t.credit || 0) : Number(t.debit || 0);
    if (!map.has(grp)) map.set(grp, { total: 0, subs: new Map() });
    const g = map.get(grp);
    g.total += val;
    g.subs.set(sub, (g.subs.get(sub) || 0) + val);
  });
  return map;
}

function cuentaPrincipal(cajas) {
  return (cajas.find((c) => /banco/i.test(c.account_kind || "")) || cajas[0])?.name || "";
}

function computeFinancials() {
  const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
  const year = Number(state.fiscalYear);
  const movimientos = state.transactions.filter((t) => Number(t.fiscal_year) === year);
  const yearTx = movimientos.filter((t) => (t.category || "") !== "TRANSFERENCIA");
  const transfers = movimientos.filter((t) => t.category === "TRANSFERENCIA");
  const closure = state.closures.find((c) => Number(c.fiscal_year) === year) || null;
  const yearCash = state.cashAccounts.filter((c) => Number(c.fiscal_year) === year);

  const cashOpening = yearCash.length
    ? yearCash.reduce((a, c) => a + Number(c.opening_balance || 0), 0)
    : (closure ? Number(closure.opening_bank || 0) : (year === 2021 ? Number(ws?.opening_bank_balance || 0) : 0));

  const totalCredits = yearTx.reduce((a, t) => a + Number(t.credit || 0), 0);
  const totalDebits = yearTx.reduce((a, t) => a + Number(t.debit || 0), 0);
  const currentBankBalance = cashOpening + totalCredits - totalDebits;
  // saldo de cada cuenta = inicial + sus movimientos (sin cuenta asignada: la cuenta principal)
  const principal = cuentaPrincipal(yearCash);
  const nombres = new Set(yearCash.map((c) => c.name));
  yearCash.forEach((c, i) => {
    const saldo = movimientos.filter((t) => (nombres.has(t.cuenta_caja) ? t.cuenta_caja : principal) === c.name)
      .reduce((a, t) => a + Number(t.credit || 0) - Number(t.debit || 0), Number(c.opening_balance || 0));
    yearCash[i] = { ...c, current_balance: Number(saldo.toFixed(2)) };
  });

  const yearPayables = state.payables.filter((p) => Number(p.fiscal_year) === year);
  const pendingPayables = yearPayables.filter((p) => p.status !== "pagada");
  const totalPayables = pendingPayables.reduce((a, p) => a + Number(p.amount || 0), 0);

  const yearPayments = state.alicuotaPayments.filter((p) => Number(p.fiscal_year) === year);

  const cxcRows = state.units.map((u) => {
    const uy = state.unitYears.find((x) => x.unit_id === u.id && Number(x.fiscal_year) === year);
    const paysUnit = yearPayments.filter((p) => p.unit_id === u.id);
    const monthlyFee = Number(uy?.monthly_fee || 0);
    const annualFee = Number((monthlyFee * 12).toFixed(2));
    const openingRec = Number(uy?.opening_receivable ?? uy?.monthly_fee_due ?? 0);
    const fuel = Number(uy?.fuel_fee_due || 0);
    const late = Number(uy?.late_fee_due || 0);
    const paidYear = paysUnit.reduce((a, p) => a + Number(p.amount_paid || 0), 0);
    const totalFacturable = Number((annualFee + openingRec + fuel + late).toFixed(2));
    const remainingAnnual = Math.max(0, Number((totalFacturable - paidYear).toFixed(2)));

    const monthBreakdown = MONTHS.map((mLabel, idx) => {
      const mNum = idx + 1;
      const pm = paysUnit.find((p) => Number(p.month_num) === mNum);
      const dueM = pm ? Number(pm.amount_due ?? monthlyFee) : monthlyFee;
      const paidM = pm ? Number(pm.amount_paid || 0) : 0;
      const pendingM = Math.max(0, Number((dueM - paidM).toFixed(2)));
  return {
        month_num: mNum,
        month_label: mLabel,
        due: dueM,
        paid: paidM,
        pending: pendingM,
        payer: pm?.notes || "Propietario",
        ref: pm?.reference_number || "-",
        paid_date: pm?.paid_date || "-"
      };
    });

    return {
      unit_id: u.id,
      unit_code: u.unit_code || "",
      owner_name: u.owner_name || "",
      owner_email: u.owner_email || "",
      tenant_name: u.tenant_name || uy?.tenant_name || "",
      alicuota_percentage: Number(uy?.alicuota_percentage || u.alicuota_percentage || 0),
      monthly_fee: monthlyFee,
      annual_fee: annualFee,
      opening_receivable: openingRec,
      paid_year: paidYear,
      fuel,
      monthly: remainingAnnual,
      late,
      total: remainingAnnual,
      total_facturable: totalFacturable,
      monthBreakdown
    };
  });

  const totalAnnualFee = cxcRows.reduce((a, r) => a + r.annual_fee, 0);
  const totalPaidAlicuotas = cxcRows.reduce((a, r) => a + r.paid_year, 0);
  const totalReceivables = cxcRows.reduce((a, r) => a + r.total, 0);

  const monthlyPortfolio = MONTHS.map((mLabel, idx) => {
    const mNum = idx + 1;
    let dueSum = 0, paidSum = 0, pendingSum = 0, unitsPending = 0;
    const details = cxcRows.map((r) => {
      const mb = r.monthBreakdown[idx];
      dueSum += mb.due;
      paidSum += mb.paid;
      pendingSum += mb.pending;
      if (mb.pending > 0) unitsPending++;
      return {
        unit_code: r.unit_code,
        owner_name: r.owner_name,
        owner_email: r.owner_email,
        tenant_name: r.tenant_name,
        due: mb.due,
        paid: mb.paid,
        pending: mb.pending,
        payer: mb.payer,
        ref: mb.ref,
        paid_date: mb.paid_date
      };
    });
    return { month_num: mNum, month_label: mLabel, dueSum, paidSum, pendingSum, unitsPending, details };
  });

  return {
    ws, year, yearTx, transfers, closure, yearCash, cashOpening, totalCredits, totalDebits,
    currentBankBalance, yearPayables, pendingPayables, totalPayables,
    cxcRows, totalReceivables, totalAnnualFee, totalPaidAlicuotas, monthlyPortfolio
  };
}

function splitCSVLine(line, sep) {
  const out = [""]; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"' && q && line[i + 1] === '"') { out[out.length - 1] += '"'; i++; }
    else if (c === '"' && (q || !out[out.length - 1].trim())) q = !q;
    else if (c === sep && !q) out.push("");
    else out[out.length - 1] += c;
  }
  return out;
}

function parseCSVRows(text) {
  const sep = text.includes(";") && !text.includes(",") ? ";" : ",";
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = splitCSVLine(lines[0], sep).map((h) => h.trim().toUpperCase());
  return lines.slice(1).map((line, idx) => {
    const cells = splitCSVLine(line, sep).map((c) => c.trim());
    const obj = { _line: idx + 2 };
    headers.forEach((h, i) => { obj[h] = cells[i] ?? ""; });
    return obj;
  });
}

const MONTH_ALIASES = {
  "ENERO": 1, "ENE": 1, "JAN": 1, "M1": 1, "01": 1, "1": 1,
  "FEBRERO": 2, "FEB": 2, "M2": 2, "02": 2, "2": 2,
  "MARZO": 3, "MAR": 3, "M3": 3, "03": 3, "3": 3,
  "ABRIL": 4, "ABR": 4, "APR": 4, "M4": 4, "04": 4, "4": 4,
  "MAYO": 5, "MAY": 5, "M5": 5, "05": 5, "5": 5,
  "JUNIO": 6, "JUN": 6, "M6": 6, "06": 6, "6": 6,
  "JULIO": 7, "JUL": 7, "M7": 7, "07": 7, "7": 7,
  "AGOSTO": 8, "AGO": 8, "AUG": 8, "M8": 8, "08": 8, "8": 8,
  "SEPTIEMBRE": 9, "SETIEMBRE": 9, "SEP": 9, "SET": 9, "M9": 9, "09": 9, "9": 9,
  "OCTUBRE": 10, "OCT": 10, "M10": 10, "10": 10,
  "NOVIEMBRE": 11, "NOV": 11, "M11": 11, "11": 11,
  "DICIEMBRE": 12, "DIC": 12, "DEC": 12, "M12": 12, "12": 12
};

function parseAmountCell(raw, fallbackFee = 0) {
  const s = String(raw ?? "").trim().toUpperCase();
  if (!s) return 0;
  if (["PAGADO", "SI", "SÍ", "OK", "X", "TRUE", "YES"].includes(s)) return Number(fallbackFee || 0);
  const num = Number(s.replace(/[^0-9.-]/g, ""));
  return Number.isFinite(num) ? num : 0;
}

function downloadAlicuotasMatrixTemplate(year) {
  const header = [
    "UNIDAD", "COPROPIETARIO", "CORREO", "CUOTA_MENSUAL", "MEDIO", "DOCUMENTO",
    "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
    "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"
  ].join(",");
  const sample1 = [
    "DEP-101", "Carlos Mendez", "carlos@ejemplo.com", "120.00", "transferencia", "TRF-001",
    "120.00", "120.00", "120.00", "120.00", "120.00", "120.00",
    "120.00", "120.00", "120.00", "120.00", "120.00", "120.00"
  ].join(",");
  const sample2 = [
    "DEP-202", "Lucia Andrade", "lucia@ejemplo.com", "120.00", "deposito", "DEP-002",
    "120.00", "120.00", "120.00", "0.00", "0.00", "0.00",
    "0.00", "0.00", "0.00", "0.00", "0.00", "0.00"
  ].join(",");
  const csv = `${header}
${sample1}
${sample2}
`;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `plantilla_alicuotas_ene_dic_${year}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function validateAndBuildImportPreview(csvText, type, targetYear) {
  const rows = parseCSVRows(csvText);
  const valid = [];
  const errors = [];
  let totalDebit = 0;
  let totalCredit = 0;

  rows.forEach((r) => {
    if (type === "transactions") {
      const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(r["FECHA"] || "") ? r["FECHA"] : `${targetYear}-01-15`;
      const rowYear = Number(r["AÑO"] || r["ANO"] || dateStr.slice(0, 4) || targetYear);
      const dt = new Date(`${dateStr}T12:00:00`);
      const debit = Number(String(r["DEBITO"] || "0").replace(/[^0-9.-]/g, "")) || 0;
      const credit = Number(String(r["CREDITO"] || "0").replace(/[^0-9.-]/g, "")) || 0;
      const category = (r["CATEGORIA"] || (credit > 0 ? "INGRESOS" : "GASTOS")).toUpperCase();
      if (debit === 0 && credit === 0) { errors.push(`Línea ${r._line}: sin monto.`); return; }
      totalDebit += debit;
      totalCredit += credit;
      valid.push({
        workspace_id: state.activeWorkspaceId,
        created_by: state.user.id,
        tx_date: dateStr,
        month_label: MONTHS[dt.getMonth()] || "ENERO",
        fiscal_year: rowYear,
        category,
        concept: (r["OFICINA/ TIPO CONCEPTO"] || r["CONCEPTO"] || r["DETALLE"] || "MOVIMIENTO").trim(),
        detail: (r["DETALLE"] || "").trim(),
        account_label: (r["CUENTA"] || "").trim(),
        rubric_group: (r["RUBRO"] || r["CATEGORIA"] || "").trim(),
        rubric_sub: (r["SUBRUBRO"] || r["CUENTA"] || "").trim(),
        doc_number: (r["NRO DOCUM"] || r["NRO\nDOCUM"] || "").trim(),
        debit,
        credit
      });
    } else if (type === "units") {
      const unitCode = (r["UNIDAD"] || r["CONDOMINOS"] || "").trim();
      const ownerName = (r["COPROPIETARIO"] || unitCode).trim();
      if (!unitCode) { errors.push(`Línea ${r._line}: falta UNIDAD.`); return; }
      valid.push({
        workspace_id: state.activeWorkspaceId,
        unit_code: unitCode,
        owner_name: ownerName,
        owner_email: (r["CORREO"] || r["EMAIL"] || "").trim(),
        fiscal_year: Number(r["AÑO"] || r["ANO"] || targetYear),
        monthly_fee: Number(String(r["CUOTA MENSUAL"] || r["CUOTA"] || "0").replace(/[^0-9.-]/g, "")) || 0,
        fuel_fee_due: Number(String(r["CUOTA EXTRA COMBUSTIBLE"] || "0").replace(/[^0-9.-]/g, "")) || 0,
        monthly_fee_due: Number(String(r["EXPENSA MENSUAL"] || r["SALDO INICIAL"] || "0").replace(/[^0-9.-]/g, "")) || 0,
        late_fee_due: Number(String(r["MULTAS"] || "0").replace(/[^0-9.-]/g, "")) || 0
      });
    } else if (type === "alicuotas_matrix") {
      const unitCode = (r["UNIDAD"] || r["CONDOMINOS"] || r["CODIGO"] || "").trim();
      const ownerName = (r["COPROPIETARIO"] || r["PROPIETARIO"] || unitCode).trim();
      const ownerEmail = (r["CORREO"] || r["EMAIL"] || "").trim();
      const method = (r["MEDIO"] || r["METODO"] || "transferencia").trim().toLowerCase() || "transferencia";
      const docBase = (r["DOCUMENTO"] || r["NRO DOC"] || r["NRO DOCUM"] || r["REFERENCIA"] || "").trim();
      if (!unitCode) { errors.push(`Línea ${r._line}: falta UNIDAD.`); return; }

      const baseFee = parseAmountCell(r["CUOTA_MENSUAL"] || r["CUOTA MENSUAL"] || r["CUOTA"] || "0", 0);
      const monthsData = [];
      let rowPaidSum = 0;
      let rowDueSum = 0;

      Object.keys(r).forEach((colKey) => {
        const cleanCol = colKey.trim().toUpperCase();
        const mNum = MONTH_ALIASES[cleanCol];
        if (!mNum) return;
        const rawVal = r[colKey];
        if (String(rawVal ?? "").trim() === "") return;
        const paidAmt = parseAmountCell(rawVal, baseFee);
        const dueAmt = baseFee > 0 ? baseFee : paidAmt;
        const docMonth = (r[`DOC ${cleanCol}`] || r[`DOC_${cleanCol}`] || docBase || `${cleanCol.slice(0,3)}-${unitCode}`).trim();
        monthsData.push({
          month_num: mNum,
          month_label: MONTHS[mNum - 1],
          amount_due: dueAmt,
          amount_paid: paidAmt,
          payment_method: method,
          reference_number: docMonth
        });
        rowPaidSum += paidAmt;
        rowDueSum += dueAmt;
      });

      if (!monthsData.length) {
        errors.push(`Línea ${r._line} (${unitCode}): no se encontraron columnas de meses (ENERO..DICIEMBRE).`);
        return;
      }

      monthsData.sort((a, b) => a.month_num - b.month_num);
      totalCredit += rowPaidSum;
      valid.push({
        workspace_id: state.activeWorkspaceId,
        unit_code: unitCode,
        owner_name: ownerName,
        owner_email: ownerEmail,
        fiscal_year: Number(r["AÑO"] || r["ANO"] || targetYear),
        monthly_fee: baseFee || (rowDueSum / monthsData.length),
        months: monthsData,
        paid_sum: rowPaidSum
      });
    }
  });
  return { valid, errors, totalDebit, totalCredit };
}

async function closeCurrentFiscalYearFull() {
  const year = Number(state.fiscalYear);
  if (!await nxConfirmar(`¿Cerrar el año ${year} y crear la base completa (cajas, reservas, unidades y saldos) para ${year + 1}?`)) return;
  const { data, error } = await sb.rpc("close_condo_fiscal_year_full", {
    p_workspace_id: state.activeWorkspaceId,
    p_year: year
  });
  if (error) { alert(`Error al cerrar ${year}: ${error.message}`); return; }
  state.fiscalYear = year + 1;
  await loadWorkspaceData();
  renderClientModule();
  alert(`Cierre ${year} listo. Base para ${year + 1} creada (Cajas: ${fmtMoney(data?.closing_cash)}).`);
}

function sendMorosidadEmailAlert(row, monthName) {
  if (!row.owner_email) { alert(`La unidad ${row.unit_code} no tiene correo registrado.`); return; }
  const subject = encodeURIComponent(`Recordatorio de Alícuota Pendiente - ${monthName} ${state.fiscalYear} (${row.unit_code})`);
  const body = encodeURIComponent(`Estimado/a ${row.owner_name},\n\nLe recordamos que la unidad ${row.unit_code} registra saldo pendiente en ${monthName} ${state.fiscalYear}: ${fmtMoney(row.balance_due)}.\n\nSaludos,\nAdministración`);
  window.open(`mailto:${row.owner_email}?subject=${subject}&body=${body}`, "_blank");
}


function exportRowsToExcel(filename, sheetName, rows) {
  if (!rows || !rows.length) {
    alert("No hay registros para exportar en este mes.");
    return;
  }
  if (window.XLSX && window.XLSX.utils) {
    const ws = window.XLSX.utils.json_to_sheet(rows);
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, String(sheetName || "Datos").slice(0, 31));
    window.XLSX.writeFile(wb, `${filename}.xlsx`);
    return;
  }
  // Fallback CSV con UTF-8 BOM para abrir directo en Excel
  const headers = Object.keys(rows[0]);
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = "\uFEFF" + [
    headers.map(esc).join(";"),
    ...rows.map((r) => headers.map((h) => esc(r[h])).join(";"))
  ].join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function renderClientModule() {
  syncGlobalYearSelect();
  renderAccountHeaderBanner();
  const container = document.getElementById("moduleContent");
  if (state.activeModule === "income") { state.activeModule = "accountingFlow"; state.incomeExpenseTab = "INGRESOS"; }
  if (state.activeModule === "expenses") { state.activeModule = "accountingFlow"; state.incomeExpenseTab = "GASTOS"; }
  if (state.activeModule === "transactions") { state.activeModule = "accountingFlow"; }
  if (state.activeModule === "alicuotas") { state.activeModule = "units"; }
  const fin = computeFinancials();
  const { ws, year, yearTx, yearCash, cashOpening, totalCredits, totalDebits, currentBankBalance, yearPayables, totalPayables, cxcRows, totalReceivables } = fin;
  const condoProfile = getLocalCondoProfile();
  const displayCondoName = condoProfile.razon_social || ws?.name || "Condominio";

  // 1. RESUMEN Y KPIs
  if (state.activeModule === "dashboard") {
    container.innerHTML = `
      <div class="page-header"><h2>Resumen Contable · ${displayCondoName} (${year})</h2></div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Saldo Inicial Cajas/Bancos</div><div class="kpi-value">${fmtMoney(cashOpening)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Ingresos ${year}</div><div class="kpi-value">${fmtMoney(totalCredits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Egresos ${year}</div><div class="kpi-value">${fmtMoney(totalDebits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Saldo Final Cajas/Bancos</div><div class="kpi-value">${fmtMoney(currentBankBalance)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Cuentas por Cobrar (CxC)</div><div class="kpi-value">${fmtMoney(totalReceivables)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Cuentas por Pagar (CxP)</div><div class="kpi-value">${fmtMoney(totalPayables)}</div></div>
      </div>
      <div class="panel-box">
        <h3>Resumen de Cajas, Reservas y Bancos (${year})</h3>
        <div class="table-wrap"><table><thead><tr><th>Cuenta / Reserva</th><th>Tipo</th><th class="num">Saldo Inicial</th><th class="num">Saldo Actual</th></tr></thead><tbody>
          ${yearCash.map((c) => `<tr><td><strong>${c.name}</strong></td><td>${c.account_kind}</td><td class="num">${fmtMoney(c.opening_balance)}</td><td class="num">${fmtMoney(c.current_balance)}</td></tr>`).join("") || `<tr><td colspan="4">Sin cajas configuradas para ${year}.</td></tr>`}
        </tbody></table></div>
      </div>`;
    return;
  }

  // 2. CAJAS Y RESERVAS
  if (state.activeModule === "cashAccounts") {
    container.innerHTML = `
      <div class="page-header"><h2>Cajas, Reservas y Bancos · ${year}</h2></div>
      <div class="panel-box">
        <form id="cashForm" class="form-grid">
          <label>Nombre <input type="text" id="cashName" required placeholder="Ej. Reserva legal 2025" /></label>
          <label>Tipo <select id="cashKind"><option value="banco">banco</option><option value="caja">caja</option><option value="reserva">reserva</option><option value="inversion">inversion</option><option value="tdc">tdc</option></select></label>
          <label>Saldo Inicial ${year} <input type="number" step="0.01" id="cashOpen" required value="0.00" /></label>
          <button type="submit" class="btn btn-success">Guardar Caja/Cuenta</button>
        </form>
      </div>
      <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Nombre</th><th>Tipo</th><th class="num">Inicial</th><th class="num">Actual</th></tr></thead><tbody>
        ${yearCash.map((c) => `<tr><td><strong>${c.name}</strong></td><td>${c.account_kind}</td><td class="num">${fmtMoney(c.opening_balance)}</td><td class="num">${fmtMoney(c.current_balance)}</td></tr>`).join("") || `<tr><td colspan="4">Sin cajas registradas en ${year}.</td></tr>`}
      </tbody></table></div></div>`;
    document.getElementById("cashForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("cashName").value.trim();
      const kind = document.getElementById("cashKind").value;
      const openVal = parseFloat(document.getElementById("cashOpen").value || "0");
      const { error } = await sb.from("condo_cash_accounts").upsert({
        workspace_id: state.activeWorkspaceId, fiscal_year: year, name, account_kind: kind,
        opening_balance: openVal, current_balance: openVal
      }, { onConflict: "workspace_id,fiscal_year,name" });
      if (error) { alert(error.message); return; }
      addAuditEntry("GUARDAR_CAJA", "condo_cash_accounts", `${name} (${kind}) Saldo inicial: ${fmtMoney(openVal)}`);
      await loadWorkspaceData();
      renderClientModule();
    });
    return;
  }

  // 3. UNIDADES, ALÍCUOTAS Y COBRANZA MENSUAL (CUOTA ANUAL AUTOMÁTICA + DESCUENTO POR MES)
  if (state.activeModule === "units") {
    const qUnit = (state.unitSearchQuery || "").trim().toLowerCase();
    const monthNum = Number(state.reportMonth || 1);
    const monthName = MONTHS[monthNum - 1] || "ENERO";

    const fMonth = Number(state.unitFilterMonth || 0);
    const unitRows = fin.cxcRows.filter((u) => {
      const matchText = !qUnit || `${u.unit_code} ${u.owner_name} ${u.tenant_name || ""} ${u.owner_email || ""}`.toLowerCase().includes(qUnit);
      if (!matchText) return false;
      if (fMonth > 0) {
        const mb = u.monthBreakdown?.[fMonth - 1];
        return mb && (Number(mb.paid || 0) > 0 || Number(mb.pending || 0) > 0 || Number(mb.due || 0) > 0);
      }
      return true;
    });
    const showUnitTable = Boolean(state.unitShowResults || qUnit || fMonth > 0);

    const totalAnnual = unitRows.reduce((a, r) => a + r.annual_fee, 0);
    const totalPaidYear = unitRows.reduce((a, r) => a + r.paid_year, 0);
    const totalPendingYear = unitRows.reduce((a, r) => a + r.total, 0);
    const defaultUnit = state.units[0];
    const defaultUy = defaultUnit ? state.unitYears.find((x) => x.unit_id === defaultUnit.id && Number(x.fiscal_year) === year) : null;
    const defaultFee = Number(defaultUy?.monthly_fee || 0).toFixed(2);

    container.innerHTML = `
      <div class="page-header">
        <h2>Unidades, Alícuotas y Cobranza · ${year}</h2>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          <select id="aliMonthSel" class="topbar-select" style="color:#0f172a;background:#fff;border-color:#cbd5e1;">
            ${MONTHS.map((m, i) => `<option value="${i + 1}" ${monthNum === i + 1 ? "selected" : ""}>${m}</option>`).join("")}
          </select>
          <span class="exec-chip">Monto Anual: ${fmtMoney(totalAnnual)}</span>
          <span class="exec-chip exec-chip-ok">Cobrado Año: ${fmtMoney(totalPaidYear)}</span>
          <span class="exec-chip exec-chip-warn">Saldo Pendiente: ${fmtMoney(totalPendingYear)}</span>
        </div>
      </div>

      <div class="panel-box">
        <h3>1. Definir Unidad, Propietario / Arrendatario y Cuota Mensual (calcula Monto Anual x12)</h3>
        <form id="unitForm" class="form-grid">
          <label>ID Unidad <input type="text" id="unitCode" required placeholder="Ej. 1N o DEP-101" /></label>
          <label>Alícuota % <input type="number" step="0.0001" id="unitAlicuota" value="0.0000" /></label>
          <label>Propietario <input type="text" id="unitOwner" required placeholder="Nombre del dueño" /></label>
          <label>Arrendatario / Inquilino <input type="text" id="unitTenant" placeholder="Opcional si está alquilado" /></label>
          <label>Correo <input type="email" id="unitEmail" placeholder="correo@ejemplo.com" /></label>
          <label>Cuota Mensual ${year} ($) <input type="number" step="0.01" id="unitFee" required value="0.00" /></label>
          <label>Saldo Inicial Pendiente ($) <input type="number" step="0.01" id="unitOpenCxc" required value="0.00" /></label>
          <button type="submit" class="btn btn-success">Guardar Unidad</button>
        </form>
      </div>

      <div class="panel-box">
        <h3>2. Registrar Pago Mensual (${monthName} ${year}) — descuenta del monto anual y pasa a Ingresos y CxC</h3>
        <form id="quickCollectForm" class="form-grid">
          <label>Unidad
            <select id="qcUnitId">
              ${state.units.map((u) => {
                const uy = state.unitYears.find((x) => x.unit_id === u.id && Number(x.fiscal_year) === year);
                const fee = Number(uy?.monthly_fee || 0).toFixed(2);
                return `<option value="${u.id}" data-fee="${fee}" data-tenant="${u.tenant_name || ""}">${u.unit_code} · ${u.owner_name}</option>`;
              }).join("")}
            </select>
          </label>
          <label>Quién Paga
            <select id="qcPayerRole">
              <option value="Propietario">Propietario</option>
              <option value="Arrendatario">Arrendatario / Inquilino</option>
            </select>
          </label>
          <label>Nombre Pagador <input type="text" id="qcPayer" placeholder="Auto-completa según selección" /></label>
          <label>Valor Base Mes ($) <input type="number" step="0.01" id="qcBase" value="${defaultFee}" required /></label>
          <label>Descuento Pronto Pago ($) <input type="number" step="0.01" id="qcDesc" value="0.00" /></label>
          <label>Recargo Mora ($) <input type="number" step="0.01" id="qcMora" value="0.00" /></label>
          <label>Forma Pago <select id="qcMethod"><option>Transferencia</option><option>Depósito</option><option>Efectivo</option><option>Cheque</option></select></label>
          <label>Banco Destino <select id="qcBank">${state.chartOfAccounts.filter(a=>a.code.startsWith("1.1.")).map(a=>`<option value="${a.code} ${a.name}">${a.code} ${a.name}</option>`).join("")}</select></label>
          <label>Nro. Comprobante / Ref. <input type="text" id="qcRef" required placeholder="TRF-001" /></label>
          <button type="submit" class="btn btn-primary">Cobrar y Descontar Anual</button>
        </form>
      </div>

      <div class="panel-box">
        <div class="exec-toolbar" style="flex-wrap:wrap;gap:8px;align-items:center;">
          <input type="search" id="unitSearchInput" class="exec-search-input" placeholder="🔍 Buscar unidad, propietario, arrendatario o correo..." value="${state.unitSearchQuery || ""}" />
          <select id="unitMonthFilter" class="topbar-select" style="color:#0f172a;background:#fff;border-color:#cbd5e1;">
            <option value="0" ${Number(state.unitFilterMonth || 0) === 0 ? "selected" : ""}>Todos los meses</option>
            ${MONTHS.map((m, i) => `<option value="${i + 1}" ${Number(state.unitFilterMonth || 0) === i + 1 ? "selected" : ""}>${m}</option>`).join("")}
          </select>
          <button type="button" class="btn btn-primary btn-sm" id="unitSearchBtn">🔍 Buscar / Filtrar</button>
          <button type="button" class="btn btn-dark btn-sm" id="unitToggleListBtn">${(state.unitShowResults || qUnit || Number(state.unitFilterMonth || 0) > 0) ? "Ocultar listado" : "Ver todos los registros"}</button>
          <button type="button" class="btn btn-success btn-sm" id="exportUnitsExcelBtn">⬇ Exportar (${year})</button>
        </div>
        ${!showUnitTable ? `<div style="padding:18px;text-align:center;color:#64748b;background:#f8fafc;border-radius:8px;margin-top:8px;">
          Hay <strong>${fin.cxcRows.length}</strong> unidades registradas en ${year}. Usa el buscador, elige un mes o pulsa <strong>"Ver todos los registros"</strong> para mostrar el listado.
        </div>` : `<div class="table-wrap"><table>
          <thead><tr>
            <th>Unidad</th><th>Propietario / Arrendatario</th><th class="num">Cuota Mes</th>
            <th class="num">Monto Anual</th><th class="num">Pagado Año</th><th class="num">Saldo Pendiente</th>
            <th>Desglose / Acciones</th>
          </tr></thead>
          <tbody>
            ${unitRows.map((u) => {
              const isOpen = state.unitExpandedId === u.unit_id;
              return `<tr>
                <td><strong>${u.unit_code}</strong></td>
                <td>
                  <strong>${u.owner_name}</strong>
                  ${u.tenant_name ? `<br><small style="color:#0369a1;">Arrendatario: ${u.tenant_name}</small>` : ""}
                  ${u.owner_email ? `<br><small style="color:#64748b">${u.owner_email}</small>` : ""}
                </td>
                <td class="num">${fmtMoney(u.monthly_fee)}</td>
                <td class="num">${fmtMoney(u.annual_fee)}</td>
                <td class="num" style="color:#15803d;font-weight:700;">${fmtMoney(u.paid_year)}</td>
                <td class="num" style="color:${u.total > 0 ? "#b91c1c" : "#15803d"};font-weight:700;">${fmtMoney(u.total)}</td>
                <td style="white-space:nowrap;">
                  <button type="button" class="btn btn-dark btn-sm" data-toggle-unit-detail="${u.unit_id}">${isOpen ? "Ocultar" : "Desglose"}</button>
                  <button type="button" class="btn btn-primary btn-sm" data-edit-unit="${u.unit_id}">Editar</button>
                  <button type="button" class="btn btn-dark btn-sm" data-del-unit="${u.unit_id}">Eliminar</button>
                </td>
              </tr>${isOpen ? `<tr class="exec-detail-row"><td colspan="7"><div class="exec-detail-box">
                <strong>Desglose Mensual ${year} · ${u.unit_code} (${u.owner_name})</strong>
                <div class="table-wrap" style="margin-top:6px;"><table>
                  <thead><tr><th>Mes</th><th class="num">Cuota</th><th class="num">Pagado</th><th class="num">Pendiente</th><th>Pagador</th><th>Ref.</th></tr></thead>
                  <tbody>${u.monthBreakdown.map((mb) => `<tr>
                    <td>${mb.month_label}</td>
                    <td class="num">${fmtMoney(mb.due)}</td>
                    <td class="num" style="color:#15803d;">${fmtMoney(mb.paid)}</td>
                    <td class="num" style="color:${mb.pending > 0 ? "#b91c1c" : "#15803d"};">${fmtMoney(mb.pending)}</td>
                    <td>${mb.payer}</td>
                    <td>${mb.ref}</td>
                  </tr>`).join("")}</tbody>
                </table></div>
              </div></td></tr>` : ""}`;
            }).join("") || `<tr><td colspan="7">Sin unidades registradas.</td></tr>`}
            <tr style="background:#f1f5f9;font-weight:700;">
              <td colspan="3">TOTALES ${year}</td>
              <td class="num">${fmtMoney(totalAnnual)}</td>
              <td class="num" style="color:#15803d;">${fmtMoney(totalPaidYear)}</td>
              <td class="num" style="color:#b91c1c;">${fmtMoney(totalPendingYear)}</td>
              <td></td>
            </tr>
          </tbody>
        </table></div>`}
      </div>`;

    const syncQuickPayerAndFee = () => {
      const sel = document.getElementById("qcUnitId");
      const opt = sel?.selectedOptions?.[0];
      if (!opt) return;
      const role = document.getElementById("qcPayerRole")?.value || "Propietario";
      const unitObj = state.units.find((x) => x.id === sel.value);
      const payerInput = document.getElementById("qcPayer");
      if (payerInput) {
        payerInput.value = role === "Arrendatario" ? (opt.dataset.tenant || "") : (unitObj?.owner_name || "");
      }
      const baseInput = document.getElementById("qcBase");
      if (baseInput && Number(opt.dataset.fee || 0) > 0) {
        baseInput.value = Number(opt.dataset.fee).toFixed(2);
      }
    };
    document.getElementById("qcUnitId")?.addEventListener("change", syncQuickPayerAndFee);
    document.getElementById("qcPayerRole")?.addEventListener("change", syncQuickPayerAndFee);
    syncQuickPayerAndFee();

    document.getElementById("aliMonthSel")?.addEventListener("change", (e) => { state.reportMonth = Number(e.target.value); renderClientModule(); });
    container.querySelectorAll("[data-toggle-unit-detail]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.toggleUnitDetail;
        state.unitExpandedId = state.unitExpandedId === id ? null : id;
        renderClientModule();
      });
    });
    document.getElementById("exportUnitsExcelBtn")?.addEventListener("click", () => {
      exportRowsToExcel(`unidades_alicuotas_${year}`, `Unidades_${year}`, unitRows.map((u) => ({
        Unidad: u.unit_code, Alicuota_Pct: u.alicuota_percentage, Propietario: u.owner_name,
        Arrendatario: u.tenant_name || "", Correo: u.owner_email || "", Cuota_Mensual: u.monthly_fee,
        Monto_Anual: u.annual_fee, Pagado_Anio: u.paid_year, Saldo_Pendiente_Anual: u.total
      })));
    });
    document.getElementById("unitForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const unitCode = document.getElementById("unitCode").value.trim();
      const alicuotaPct = parseFloat(document.getElementById("unitAlicuota").value || "0");
      const ownerName = document.getElementById("unitOwner").value.trim();
      const tenantName = document.getElementById("unitTenant").value.trim();
      const ownerEmail = document.getElementById("unitEmail").value.trim();
      const monthlyFee = parseFloat(document.getElementById("unitFee").value || "0");
      const openCxc = parseFloat(document.getElementById("unitOpenCxc").value || "0");

      let unit = state.units.find((u) => u.unit_code.toUpperCase() === unitCode.toUpperCase());
      if (!unit) {
        let { data, error } = await sb.from("condo_units").insert({
          workspace_id: state.activeWorkspaceId, unit_code: unitCode, owner_name: ownerName, owner_email: ownerEmail, tenant_name: tenantName
        }).select().single();
        if (error && (error.message || "").toLowerCase().includes("tenant_name")) {
          const retry = await sb.from("condo_units").insert({
            workspace_id: state.activeWorkspaceId, unit_code: unitCode, owner_name: ownerName, owner_email: ownerEmail
          }).select().single();
          data = retry.data; error = retry.error;
        }
        if (error) { alert(error.message); return; }
        unit = data;
      } else {
        let { error: upErr } = await sb.from("condo_units").update({
          owner_name: ownerName, owner_email: ownerEmail, tenant_name: tenantName
        }).eq("id", unit.id).eq("workspace_id", state.activeWorkspaceId);
        if (upErr && (upErr.message || "").toLowerCase().includes("tenant_name")) {
          await sb.from("condo_units").update({
            owner_name: ownerName, owner_email: ownerEmail
          }).eq("id", unit.id).eq("workspace_id", state.activeWorkspaceId);
        }
      }
      if (unit) unit.tenant_name = tenantName;
      let { error: uyErr } = await sb.from("condo_unit_years").upsert({
        workspace_id: state.activeWorkspaceId, unit_id: unit.id, fiscal_year: year,
        monthly_fee: monthlyFee, opening_receivable: openCxc, monthly_fee_due: openCxc,
        alicuota_percentage: alicuotaPct, active: true
      }, { onConflict: "workspace_id,unit_id,fiscal_year" });
      if (uyErr && (uyErr.message || "").toLowerCase().includes("alicuota_percentage")) {
        const retryUy = await sb.from("condo_unit_years").upsert({
          workspace_id: state.activeWorkspaceId, unit_id: unit.id, fiscal_year: year,
          monthly_fee: monthlyFee, opening_receivable: openCxc, monthly_fee_due: openCxc, active: true
        }, { onConflict: "workspace_id,unit_id,fiscal_year" });
        uyErr = retryUy.error;
      }
      if (uyErr) { alert(uyErr.message); return; }
      addAuditEntry("GUARDAR_UNIDAD", "condo_units", `${unitCode} · ${ownerName} · Cuota ${fmtMoney(monthlyFee)}/mes`);
      await loadWorkspaceData();
      renderClientModule();
    });
    document.getElementById("quickCollectForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const unitId = document.getElementById("qcUnitId").value;
      const unit = state.units.find((u) => u.id === unitId);
      if (!unit) return;
      const base = parseFloat(document.getElementById("qcBase").value || "0");
      const desc = parseFloat(document.getElementById("qcDesc").value || "0");
      const mora = parseFloat(document.getElementById("qcMora").value || "0");
      const totalCobrado = Number((base - desc + mora).toFixed(2));
      const method = document.getElementById("qcMethod").value;
      const bankAcc = document.getElementById("qcBank").value;
      const refNum = document.getElementById("qcRef").value.trim();
      const role = document.getElementById("qcPayerRole").value;
      const payer = document.getElementById("qcPayer").value.trim() || unit.owner_name;
      const fechaCobro = await pedirFecha(year, "Fecha en que se recibió el pago");
      if (!fechaCobro) return;
      const previo = state.alicuotaPayments.find((p) => p.unit_id === unit.id && Number(p.fiscal_year) === year && Number(p.month_num) === monthNum);

      const r1 = await sb.from("condo_alicuota_payments").upsert({
        workspace_id: state.activeWorkspaceId, unit_id: unit.id, fiscal_year: year, month_num: monthNum,
        amount_due: previo ? Number(previo.amount_due) : (base > 0 ? base : totalCobrado), amount_paid: Number((Number(previo?.amount_paid || 0) + totalCobrado).toFixed(2)),
        payment_method: method.toLowerCase(), reference_number: refNum, paid_date: fechaCobro,
        notes: `${role}: ${payer}`
      }, { onConflict: "workspace_id,unit_id,fiscal_year,month_num" });

      const incPayload = {
        workspace_id: state.activeWorkspaceId, fiscal_year: year, unit_id: unit.id, unit_code: unit.unit_code,
        alicuota_porcentaje: 0, owner_id_ruc: unit.owner_email || "", owner_name: unit.owner_name,
        payer_info: `${role}: ${payer}`, periodo_facturado: `${year}-${String(monthNum).padStart(2, "0")}`,
        tipo_ingreso: "Alícuota Ordinaria", tipo_documento: "Comprobante de Recaudación",
        numero_documento: refNum, fecha_emision: fechaCobro, fecha_cobro: fechaCobro,
        cuenta_contable_ingreso: "4.1.01 Alícuotas ordinarias", valor_base: base,
        descuento_pronto_pago: desc, recargo_mora: mora, valor_iva: 0,
        total_cobrado: totalCobrado, saldo_pendiente: 0, forma_pago: method,
        banco_destino: bankAcc, numero_referencia_bancaria: refNum, estado_cobro: "Pagado",
        glosa: `Alícuota ${monthName} ${year} · ${unit.unit_code} (${role}: ${payer})`, created_by: state.user.id
      };
      if (r1.error) { alert(`No se registró el cobro: ${r1.error.message}`); return; }
      const r2 = await sb.from("condo_income_entries").insert(incPayload);
      if (r2.error) { alert(`Cobro incompleto (ingresos): ${r2.error.message}`); return; }
      const r3 = await sb.from("condo_transactions").insert({
        workspace_id: state.activeWorkspaceId, created_by: state.user.id, tx_date: fechaCobro,
        month_label: MONTHS[Number(fechaCobro.slice(5, 7)) - 1], fiscal_year: year, category: "INGRESOS",
        rubric_group: "4.1.01 Alícuotas ordinarias", rubric_sub: "Alícuota Ordinaria",
        cuenta_caja: bankAcc, account_label: bankAcc, concept: `ALICUOTA ${monthName} · ${unit.unit_code}`,
        detail: `${unit.owner_name} · ${role}: ${payer} · Ref ${refNum}`, doc_number: refNum, debit: 0, credit: totalCobrado
      });
      if (r3.error) { alert(`Cobro incompleto (banco): ${r3.error.message}`); return; }
      addAuditEntry("COBRAR_ALICUOTA", "condo_income_entries", `${unit.unit_code} · ${monthName} · ${fmtMoney(totalCobrado)}`);
      await loadWorkspaceData();
      renderClientModule();
    });
    const applyUnitSearch = () => {
      state.unitSearchQuery = (document.getElementById("unitSearchInput")?.value || "").trim();
      state.unitFilterMonth = Number(document.getElementById("unitMonthFilter")?.value || 0);
      state.unitShowResults = true;
      renderClientModule();
    };
    document.getElementById("unitSearchBtn")?.addEventListener("click", applyUnitSearch);
    document.getElementById("unitMonthFilter")?.addEventListener("change", (e) => {
      state.unitFilterMonth = Number(e.target.value || 0);
      state.unitShowResults = true;
      renderClientModule();
    });
    document.getElementById("unitToggleListBtn")?.addEventListener("click", () => {
      if (state.unitShowResults || qUnit || fMonth > 0) {
        state.unitShowResults = false;
        state.unitSearchQuery = "";
        state.unitFilterMonth = 0;
      } else {
        state.unitShowResults = true;
      }
      renderClientModule();
    });
    container.querySelectorAll("[data-edit-unit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const row = fin.cxcRows.find((x) => x.unit_id === btn.dataset.editUnit);
        if (!row) return;
        document.getElementById("unitCode").value = row.unit_code || "";
        document.getElementById("unitAlicuota").value = Number(row.alicuota_percentage || 0).toFixed(4);
        document.getElementById("unitOwner").value = row.owner_name || "";
        document.getElementById("unitTenant").value = row.tenant_name || "";
        document.getElementById("unitEmail").value = row.owner_email || "";
        document.getElementById("unitFee").value = Number(row.monthly_fee || 0).toFixed(2);
        document.getElementById("unitOpenCxc").value = Number(row.opening_receivable || 0).toFixed(2);
      });
    });
    container.querySelectorAll("[data-del-unit]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (state.alicuotaPayments.some((p) => p.unit_id === btn.dataset.delUnit)) {
          alert("Esta unidad tiene cobros registrados y no se puede eliminar, para no perder el historial.");
          return;
        }
        if (!await nxConfirmar("¿Eliminar esta unidad?")) return;
        const { error } = await sb.from("condo_units").delete().eq("id", btn.dataset.delUnit).eq("workspace_id", state.activeWorkspaceId);
        if (error) { alert(error.message); return; }
        await loadWorkspaceData();
        renderClientModule();
      });
    });
    return;
  }

  // 3B. CATÁLOGO DE CUENTAS CONTABLES (PLAN DE CUENTAS + RETENCIONES SRI)
  if (state.activeModule === "chartOfAccounts") {
    container.innerHTML = `
      <div class="page-header"><h2>Catálogo de Cuentas Contables y Retenciones SRI · ${year}</h2></div>
      <div class="panel-box">
        <h3>Plan de Cuentas del Condominio</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Código</th><th>Cuenta Contable</th><th>Tipo</th><th>Uso en Registro</th></tr></thead>
          <tbody>
            ${state.chartOfAccounts.map((a) => `<tr>
              <td><strong>${a.code}</strong></td>
              <td>${a.name}</td>
              <td><span class="exec-chip">${a.type}</span></td>
              <td>${a.flow === "INCOME" ? "Solo Ingresos" : a.flow === "EXPENSE" ? "Solo Gastos / Retenciones" : "Ingresos, Gastos y Bancos"}</td>
            </tr>`).join("")}
          </tbody>
        </table></div>
      </div>
      <div class="panel-box">
        <h3>Tabla de Retenciones Configuradas (IR e IVA)</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Impuesto</th><th>Código</th><th>Descripción</th><th>Porcentaje</th></tr></thead>
          <tbody>
            ${state.withholdingRates.ir.map((r) => `<tr><td><strong>IR (Fuente)</strong></td><td>${r.code}</td><td>${r.label}</td><td class="num">${(r.rate * 100).toFixed(2)}%</td></tr>`).join("")}
            ${state.withholdingRates.iva.map((r) => `<tr><td><strong>IVA</strong></td><td>${r.code}</td><td>${r.label}</td><td class="num">${(r.rate * 100).toFixed(0)}%</td></tr>`).join("")}
          </tbody>
        </table></div>
      </div>`;
    return;
  }

  // 4. MÓDULO UNIFICADO DE INGRESOS Y GASTOS (DOS PANTALLAS SEPARADAS: INGRESOS | GASTOS)
  if (state.activeModule === "accountingFlow") {
    const activeTab = state.incomeExpenseTab === "GASTOS" ? "GASTOS" : "INGRESOS";
    const incomeAccounts = state.chartOfAccounts.filter((a) => a.type === "INGRESO" || a.code === "2.1.05");
    const expenseAccounts = state.chartOfAccounts.filter((a) => a.type === "GASTO" || a.code === "2.1.05").sort((a, b) => (a.type === "GASTO" ? 0 : 1) - (b.type === "GASTO" ? 0 : 1));
    const bankAccounts = state.chartOfAccounts.filter((a) => a.code.startsWith("1.1."));

    const dedicatedIncome = (state.incomeEntries || []).filter((r) => Number(r.fiscal_year) === year);
    // cada registro crea además un movimiento de banco: ese movimiento no se vuelve a sumar
    const sinRepetidos = (lista, registros, num, total) => {
      const libres = new Map();
      const clave = (doc, v) => `${String(doc || "").trim()}|${Number(v || 0).toFixed(2)}`;
      const usados = new Set();
      return lista.filter((t) => {
        if (t.rubric_group === "Retenciones SRI por pagar") return false;
        const k = clave(t.doc_number, Number(t.credit || 0) || t.debit);
        const i = registros.findIndex((r, n) => !usados.has(n) && (clave(r[num], r[total]) === k
          || (r.valor_neto_pagar !== undefined && clave(r[num], r.valor_neto_pagar) === k)));
        if (i < 0) return true;
        usados.add(i);
        return false;
      });
    };
    const legacyIncome = sinRepetidos(yearTx.filter((t) => (t.category || "").toUpperCase() === "INGRESOS"), dedicatedIncome, "numero_documento", "total_cobrado").map((t) => ({
      id: t.id, _legacy: true, fiscal_year: year,
      unit_code: extractUnitCodeFromDetail(t.detail || "", t.concept || "") || "-",
      owner_name: t.detail || t.concept || "-",
      periodo_facturado: String(t.tx_date || `${year}-01-01`).slice(0, 7),
      tipo_ingreso: "Alícuota Ordinaria", tipo_documento: "Comprobante",
      numero_documento: t.doc_number || "S/N", fecha_emision: t.tx_date, fecha_cobro: t.tx_date,
      cuenta_contable_ingreso: t.rubric_group || "4.1.01 Alícuotas ordinarias",
      valor_base: Number(t.credit || 0), descuento_pronto_pago: 0, recargo_mora: 0, valor_iva: 0,
      total_cobrado: Number(t.credit || 0), saldo_pendiente: 0,
      forma_pago: "Transferencia", banco_destino: t.account_label || "1.1.02 Banco",
      estado_cobro: "Pagado", glosa: t.concept || ""
    }));
    const allIncome = [...dedicatedIncome, ...legacyIncome];

    const dedicatedExpenses = (state.expenseEntries || []).filter((r) => Number(r.fiscal_year) === year);
    const legacyExpenses = sinRepetidos(yearTx.filter((t) => (t.category || "").toUpperCase() === "GASTOS"), dedicatedExpenses, "numero_comprobante", "total_comprobante").map((t) => ({
      id: t.id, _legacy: true, fiscal_year: year,
      fecha_emision: t.tx_date, fecha_registro_contable: t.tx_date,
      periodo_presupuestario: String(t.tx_date || `${year}-01-01`).slice(0, 7),
      tipo_comprobante: "Factura", numero_comprobante: t.doc_number || "S/N",
      proveedor_id_ruc: "-", nombre_proveedor: t.detail || t.concept || "-",
      categoria_gasto_condominio: t.rubric_sub || "Administración",
      cuenta_contable_gasto: t.rubric_group || "5.1.01 Seguridad y guardianía",
      tipo_fondo_aplicado: t.account_label || "Gasto Corriente (Operativo)",
      criterio_prorrateo: "Por % Alícuota",
      subtotal_con_iva: 0, subtotal_tarifa_0: Number(t.debit || 0), valor_iva: 0,
      valor_retencion_renta: 0, valor_retencion_iva: 0,
      total_comprobante: Number(t.debit || 0), valor_neto_pagar: Number(t.debit || 0),
      forma_pago: "Transferencia", banco_origen: "1.1.02 Banco",
      estado_pago: "Pagado", glosa: t.concept || ""
    }));
    const allExpenses = [...dedicatedExpenses, ...legacyExpenses];

    const totalIng = allIncome.reduce((a, r) => a + Number(r.total_cobrado || 0), 0);
    const totalGas = allExpenses.reduce((a, r) => a + Number(r.total_comprobante || 0), 0);
    const totalRetIR = allExpenses.reduce((a, r) => a + Number(r.valor_retencion_renta || 0), 0);
    const totalRetIVA = allExpenses.reduce((a, r) => a + Number(r.valor_retencion_iva || 0), 0);

    container.innerHTML = `
      <div class="page-header">
        <h2>Registro Contable Separado · ${year}</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn ${activeTab === "INGRESOS" ? "btn-success" : "btn-dark"}" id="tabIncomeBtn">💵 Pantalla 1: INGRESOS (${allIncome.length})</button>
          <button type="button" class="btn ${activeTab === "GASTOS" ? "btn-danger" : "btn-dark"}" id="tabExpenseBtn">🧾 Pantalla 2: GASTOS (${allExpenses.length})</button>
        </div>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Total Ingresos ${year}</div><div class="kpi-value" style="color:#15803d;">${fmtMoney(totalIng)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Total Gastos ${year}</div><div class="kpi-value" style="color:#b91c1c;">${fmtMoney(totalGas)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Retenciones IR (SRI)</div><div class="kpi-value">${fmtMoney(totalRetIR)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Retenciones IVA (SRI)</div><div class="kpi-value">${fmtMoney(totalRetIVA)}</div></div>
      </div>

      ${activeTab === "INGRESOS" ? `
      <div class="panel-box" style="border-left:5px solid #16a34a;">
        <h3>Pantalla de Registro de INGRESOS (Alícuotas, Cuotas Extraordinarias y Recaudación)</h3>
        <form id="incomeCondoForm" class="form-grid">
          <label>Unidad Inmobiliaria
            <select id="incUnitSelect">
              <option value="">-- Seleccionar Unidad --</option>
              ${state.units.map((u) => `<option value="${u.id}" data-code="${u.unit_code}" data-owner="${u.owner_name || ""}" data-email="${u.owner_email || ""}">${u.unit_code} · ${u.owner_name || ""}</option>`).join("")}
            </select>
          </label>
          <label>Alícuota % <input type="number" step="0.0001" id="incAlicuota" value="0.0000" required /></label>
          <label>ID Propietario (RUC/Cédula) <input type="text" id="incOwnerId" required /></label>
          <label>ID Pagador (Inquilino/Tercero) <input type="text" id="incPayer" /></label>
          <label>Período Facturado <input type="month" id="incPeriod" value="${year}-01" required /></label>
          <label>Tipo Ingreso
            <select id="incTipo">
              <option>Alícuota Ordinaria</option><option>Cuota Extraordinaria</option><option>Fondo de Reserva</option>
              <option>Uso Área Común</option><option>Multa</option><option>Interés por Mora</option>
            </select>
          </label>
          <label>Tipo Documento
            <select id="incDocTipo">
              <option>Comprobante de Recaudación</option><option>Recibo</option><option>Factura</option><option>Nota de Crédito</option>
            </select>
          </label>
          <label>Número Documento <input type="text" id="incDocNum" required /></label>
          <label>Fecha Emisión <input type="date" id="incFechaEmision" value="${year}-01-10" required /></label>
          <label>Fecha Cobro <input type="date" id="incFechaCobro" value="${year}-01-10" /></label>
          <label>Cuenta Contable Ingreso
            <select id="incCuenta">${incomeAccounts.map(a=>`<option value="${a.code} ${a.name}">${a.code} · ${a.name}</option>`).join("")}</select>
          </label>
          <label>Valor Base ($) <input type="number" step="0.01" id="incBase" value="0.00" required /></label>
          <label>Descuento Pronto Pago ($) <input type="number" step="0.01" id="incDesc" value="0.00" /></label>
          <label>Recargo Mora ($) <input type="number" step="0.01" id="incMora" value="0.00" /></label>
          <label>Valor IVA ($) <input type="number" step="0.01" id="incIva" value="0.00" required /></label>
          <label>Saldo Pendiente ($) <input type="number" step="0.01" id="incSaldoPend" value="0.00" required /></label>
          <label>Forma Pago <select id="incFormaPago"><option>Transferencia</option><option>Depósito</option><option>Efectivo</option><option>Cheque</option><option>Cruce con proveedor</option></select></label>
          <label>Banco Destino <select id="incBanco">${bankAccounts.map(a=>`<option value="${a.code} ${a.name}">${a.code} · ${a.name}</option>`).join("")}</select></label>
          <label>Ref. Bancaria <input type="text" id="incRefBanco" /></label>
          <label>Comprobante (PDF o foto) <input type="file" id="incAdjunto" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" /></label>
          <label>Estado Cobro <select id="incEstado"><option>Pagado</option></select></label>
          <label>Glosa / Observaciones <input type="text" id="incGlosa" required /></label>
          <button type="submit" class="btn btn-success">Guardar Ingreso</button>
        </form>
      </div>
      <div class="panel-box">
        <h3>Listado Exclusivo de INGRESOS (${allIncome.length})</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Fecha Cobro</th><th>Acción</th><th>Unidad / Propietario</th><th>Período</th><th>Tipo / Doc</th><th>Cuenta Contable</th><th>Banco Destino</th><th>Estado</th><th class="num">Total Cobrado</th></tr></thead>
          <tbody>${allIncome.map((r) => `<tr>
            <td>${r.fecha_cobro || r.fecha_emision || "-"}</td>
            <td><button type="button" class="btn btn-dark btn-sm" data-anular="${r.id}" data-tipo="${r._legacy ? "movimiento" : "ingreso"}">Anular</button>${botonVer(r)}</td>
            <td><strong>${r.unit_code || "-"}</strong> · ${r.owner_name || ""}</td>
            <td>${r.periodo_facturado || "-"}</td>
            <td>${r.tipo_ingreso || "-"} · ${r.numero_documento || "-"}</td>
            <td>${r.cuenta_contable_ingreso || "-"}</td>
            <td>${r.banco_destino || "-"}</td>
            <td>${r.estado_cobro || "Pagado"}</td>
            <td class="num" style="color:#15803d;font-weight:700;">${fmtMoney(r.total_cobrado)}</td>
          </tr>`).join("") || `<tr><td colspan="9">Sin ingresos registrados.</td></tr>`}</tbody>
        </table></div>
      </div>` : `
      <div class="panel-box" style="border-left:5px solid #dc2626;">
        <h3>Pantalla de Registro de GASTOS (Mantenimiento, Servicios Básicos, Retenciones IR/IVA)</h3>
        <form id="expenseCondoForm" class="form-grid">
          <label>Fecha Emisión <input type="date" id="expFechaEmision" value="${year}-01-15" required /></label>
          <label>Fecha Registro Contable <input type="date" id="expFechaReg" value="${year}-01-15" required /></label>
          <label>Período Presupuestario <input type="month" id="expPeriodo" value="${year}-01" required /></label>
          <label>Tipo Comprobante <select id="expTipoComp"><option>Factura</option><option>Nota de Venta (RIMPE)</option><option>Planilla servicio público</option><option>Liquidación de compra</option><option>Rol de pagos</option></select></label>
          <label>Número Comprobante <input type="text" id="expNumComp" required placeholder="001-001-000000123" /></label>
          <label>Autorización SRI (49 dígitos) <input type="text" id="expAuthSri" maxlength="49" /></label>
          <label>ID Proveedor (RUC/Cédula) <input type="text" id="expProvId" required /></label>
          <label>Nombre Proveedor <input type="text" id="expProvNombre" required /></label>
          <label>Categoría Gasto Condominio <select id="expCatCondo"><option>Seguridad/Guardianía</option><option>Limpieza</option><option>Servicios Básicos</option><option>Mantenimiento Ascensores</option><option>Jardinería</option><option>Administración</option><option>Seguros</option></select></label>
          <label>Cuenta Contable Gasto <select id="expCuenta">${expenseAccounts.map(a=>`<option value="${a.code} ${a.name}">${a.code} · ${a.name}</option>`).join("")}</select></label>
          <label>Tipo Fondo Aplicado <select id="expFondo"><option>Gasto Corriente (Operativo)</option><option>Fondo de Reserva</option><option>Proyecto Cuota Extraordinaria</option></select></label>
          <label>Criterio Prorrateo <select id="expProrrateo"><option>Por % Alícuota</option><option>Partes Iguales</option><option>Consumo Individual (medidor)</option><option>No Prorrateable</option></select></label>
          <label>Bloque / Torre / Etapa <input type="text" id="expBloque" /></label>
          <label>Subtotal con IVA ($) <input type="number" step="0.01" id="expSubIva" value="0.00" required /></label>
          <label>Subtotal Tarifa 0 ($) <input type="number" step="0.01" id="expSub0" value="0.00" required /></label>
          <label>Valor IVA ($) <input type="number" step="0.01" id="expIva" value="0.00" required /></label>
          <label>Retención IR (SRI) <select id="expRetIrRate">${state.withholdingRates.ir.map(r=>`<option value="${r.rate}">${r.label}</option>`).join("")}</select></label>
          <label>Retención IVA (SRI) <select id="expRetIvaRate">${state.withholdingRates.iva.map(r=>`<option value="${r.rate}">${r.label}</option>`).join("")}</select></label>
          <label>Número Retención <input type="text" id="expNumRet" placeholder="001-001-..." /></label>
          <label>Forma Pago <select id="expFormaPago"><option>Transferencia</option><option>Cheque</option><option>Caja chica</option><option>Débito automático (luz/agua)</option></select></label>
          <label>Banco Origen <select id="expBanco">${bankAccounts.map(a=>`<option value="${a.code} ${a.name}">${a.code} · ${a.name}</option>`).join("")}</select></label>
          <label>Ref. Comprobante Pago <input type="text" id="expRefPago" /></label>
          <label>Estado Pago <select id="expEstado"><option>Pendiente</option><option>Pagado</option></select></label>
          <label>Aprobado Por <input type="text" id="expAprobado" /></label>
          <label>Factura o respaldo (PDF o foto) <input type="file" id="expRespaldo" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" /></label>
          <label>Glosa / Observaciones <input type="text" id="expGlosa" required /></label>
          <button type="submit" class="btn btn-danger">Guardar Gasto y Retenciones</button>
        </form>
      </div>
      <div class="panel-box">
        <h3>Listado Exclusivo de GASTOS (${allExpenses.length})</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Fecha Reg.</th><th>Acción</th><th>Proveedor</th><th>Comprobante</th><th>Cuenta Contable</th><th class="num">Total</th><th class="num">Ret. IR</th><th class="num">Ret. IVA</th><th class="num">Neto Pagar</th></tr></thead>
          <tbody>${allExpenses.map((r) => `<tr>
            <td>${r.fecha_registro_contable || r.fecha_emision || "-"}</td>
            <td><button type="button" class="btn btn-dark btn-sm" data-anular="${r.id}" data-tipo="${r._legacy ? "movimiento" : "gasto"}">Anular</button>${botonVer(r)}</td>
            <td><strong>${r.nombre_proveedor || "-"}</strong> · ${r.proveedor_id_ruc || ""}</td>
            <td>${r.numero_comprobante || "-"}</td>
            <td>${r.cuenta_contable_gasto || "-"}</td>
            <td class="num" style="color:#b91c1c;font-weight:700;">${fmtMoney(r.total_comprobante)}</td>
            <td class="num">${fmtMoney(r.valor_retencion_renta)}</td>
            <td class="num">${fmtMoney(r.valor_retencion_iva)}</td>
            <td class="num"><strong>${fmtMoney(r.valor_neto_pagar)}</strong></td>
          </tr>`).join("") || `<tr><td colspan="9">Sin gastos registrados.</td></tr>`}</tbody>
        </table></div>
      </div>`}`;

    document.getElementById("tabIncomeBtn")?.addEventListener("click", () => { state.incomeExpenseTab = "INGRESOS"; renderClientModule(); });
    document.getElementById("tabExpenseBtn")?.addEventListener("click", () => { state.incomeExpenseTab = "GASTOS"; renderClientModule(); });

    document.getElementById("incomeCondoForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const sel = document.getElementById("incUnitSelect");
      const opt = sel?.selectedOptions?.[0];
      const base = parseFloat(document.getElementById("incBase").value || "0");
      const desc = parseFloat(document.getElementById("incDesc").value || "0");
      const mora = parseFloat(document.getElementById("incMora").value || "0");
      const iva = parseFloat(document.getElementById("incIva").value || "0");
      const totalCobradoRow = Number((base - desc + mora + iva).toFixed(2));
      const saldoPendRow = parseFloat(document.getElementById("incSaldoPend").value || "0");
      const fechaEmision = document.getElementById("incFechaEmision").value;
      const fechaCobro = document.getElementById("incFechaCobro").value || fechaEmision;
      const estadoCobro = document.getElementById("incEstado").value;
      const docNum = document.getElementById("incDocNum").value.trim();
      const glosa = document.getElementById("incGlosa").value.trim();
      const cuenta = document.getElementById("incCuenta").value;
      const banco = document.getElementById("incBanco").value;

      if (!(totalCobradoRow > 0)) { alert("El total cobrado debe ser mayor a 0."); return; }
      if (document.getElementById("incTipo").value === "Alícuota Ordinaria" && document.getElementById("incPeriod").value.slice(0, 4) !== fechaCobro.slice(0, 4)) {
        alert(`El Período debe ser un mes de ${fechaCobro.slice(0, 4)}, el año en que entra el dinero. Las deudas de años anteriores ya están incluidas en el saldo de la unidad.`);
        return;
      }
      const adjunto = await subirComprobante("incAdjunto", fechaCobro);
      if (adjunto === null) return;
      const payload = {
        workspace_id: state.activeWorkspaceId, fiscal_year: Number(fechaCobro.slice(0, 4)) || year,
        unit_id: sel?.value || null, unit_code: opt?.dataset?.code || "",
        alicuota_porcentaje: parseFloat(document.getElementById("incAlicuota").value || "0"),
        owner_id_ruc: document.getElementById("incOwnerId").value.trim(),
        owner_name: opt?.dataset?.owner || "", payer_info: document.getElementById("incPayer").value.trim(),
        periodo_facturado: document.getElementById("incPeriod").value, tipo_ingreso: document.getElementById("incTipo").value,
        tipo_documento: document.getElementById("incDocTipo").value, numero_documento: docNum,
        fecha_emision: fechaEmision, fecha_cobro: fechaCobro, cuenta_contable_ingreso: cuenta,
        valor_base: base, descuento_pronto_pago: desc, recargo_mora: mora, valor_iva: iva,
        total_cobrado: totalCobradoRow, saldo_pendiente: saldoPendRow,
        forma_pago: document.getElementById("incFormaPago").value, banco_destino: banco,
        numero_referencia_bancaria: document.getElementById("incRefBanco").value.trim(),
        comprobante_adjunto: adjunto,
        estado_cobro: estadoCobro, glosa, created_by: state.user.id
      };
      const { error } = await sb.from("condo_income_entries").insert(payload);
      if (error) { alert(`Error al guardar ingreso: ${error.message}`); return; }
      if (estadoCobro !== "Anulado" && totalCobradoRow > 0) {
        const dt = new Date(`${fechaCobro}T12:00:00`);
        const rt = await sb.from("condo_transactions").insert({
          workspace_id: state.activeWorkspaceId, created_by: state.user.id, tx_date: fechaCobro,
          month_label: MONTHS[dt.getMonth()] || "ENERO", fiscal_year: Number(fechaCobro.slice(0, 4)) || year,
          category: "INGRESOS", rubric_group: cuenta, rubric_sub: payload.tipo_ingreso,
          cuenta_caja: banco, account_label: banco, concept: `${payload.unit_code || ""} ${glosa}`.trim(),
          detail: `${payload.owner_name || payload.owner_id_ruc} · ${payload.forma_pago}`,
          doc_number: docNum, debit: 0, credit: totalCobradoRow
        });
        if (rt.error) alert(`Ingreso guardado, pero no entró al banco: ${rt.error.message}. Anúlalo y vuelve a registrarlo.`);
      }
      if (estadoCobro !== "Anulado" && totalCobradoRow > 0 && payload.unit_id && payload.tipo_ingreso === "Alícuota Ordinaria") {
        const [anio, mes] = String(payload.periodo_facturado || "").split("-").map(Number);
        if (anio && mes) {
          const previo = state.alicuotaPayments.find((p) => p.unit_id === payload.unit_id && Number(p.fiscal_year) === anio && Number(p.month_num) === mes);
          const cuota = state.unitYears.find((x) => x.unit_id === payload.unit_id && Number(x.fiscal_year) === anio)?.monthly_fee;
          const rp = await sb.from("condo_alicuota_payments").upsert({
            workspace_id: state.activeWorkspaceId, unit_id: payload.unit_id, fiscal_year: anio, month_num: mes,
            amount_due: Number(previo?.amount_due ?? cuota ?? totalCobradoRow),
            amount_paid: Number((Number(previo?.amount_paid || 0) + totalCobradoRow).toFixed(2)),
            reference_number: docNum, paid_date: fechaCobro, notes: "Registrado en Ingresos"
          }, { onConflict: "workspace_id,unit_id,fiscal_year,month_num" });
          if (rp.error) alert(`Ingreso guardado, pero no se rebajó la deuda: ${rp.error.message}`);
        }
      }
      addAuditEntry("REGISTRAR_INGRESO", "condo_income_entries", `${docNum} · ${fmtMoney(totalCobradoRow)}`);
      await loadWorkspaceData();
      renderClientModule();
    });

    document.getElementById("expenseCondoForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const subIva = parseFloat(document.getElementById("expSubIva").value || "0");
      const sub0 = parseFloat(document.getElementById("expSub0").value || "0");
      const iva = parseFloat(document.getElementById("expIva").value || "0");
      const irRate = parseFloat(document.getElementById("expRetIrRate").value || "0");
      const ivaRate = parseFloat(document.getElementById("expRetIvaRate").value || "0");
      const baseImponible = subIva + sub0;
      const retRenta = Number((baseImponible * irRate).toFixed(2));
      const retIva = Number((iva * ivaRate).toFixed(2));
      const totalComp = Number((baseImponible + iva).toFixed(2));
      const netoPagar = Number((totalComp - retRenta - retIva).toFixed(2));
      const fechaEmision = document.getElementById("expFechaEmision").value;
      const fechaReg = document.getElementById("expFechaReg").value;
      const estadoPago = document.getElementById("expEstado").value;
      const numComp = document.getElementById("expNumComp").value.trim();
      const provNombre = document.getElementById("expProvNombre").value.trim();
      const glosa = document.getElementById("expGlosa").value.trim();
      const cuenta = document.getElementById("expCuenta").value;
      const banco = document.getElementById("expBanco").value;

      if (!(totalComp > 0) || netoPagar < 0) { alert("Revisa los valores: el total del gasto debe ser mayor a 0."); return; }
      const retenido = Number((retRenta + retIva).toFixed(2));
      const respaldo = await subirComprobante("expRespaldo", fechaReg);
      if (respaldo === null) return;
      const payload = {
        workspace_id: state.activeWorkspaceId, fiscal_year: Number(fechaReg.slice(0, 4)) || year,
        fecha_emision: fechaEmision, fecha_registro_contable: fechaReg,
        periodo_presupuestario: document.getElementById("expPeriodo").value,
        tipo_comprobante: document.getElementById("expTipoComp").value, numero_comprobante: numComp,
        autorizacion_sri: document.getElementById("expAuthSri").value.trim(),
        proveedor_id_ruc: document.getElementById("expProvId").value.trim(), nombre_proveedor: provNombre,
        categoria_gasto_condominio: document.getElementById("expCatCondo").value,
        cuenta_contable_gasto: cuenta, tipo_fondo_aplicado: document.getElementById("expFondo").value,
        criterio_prorrateo: document.getElementById("expProrrateo").value,
        bloque_torre_etapa: document.getElementById("expBloque").value.trim(),
        subtotal_con_iva: subIva, subtotal_tarifa_0: sub0, valor_iva: iva,
        valor_retencion_renta: retRenta, valor_retencion_iva: retIva,
        numero_retencion: document.getElementById("expNumRet").value.trim(),
        total_comprobante: totalComp, valor_neto_pagar: netoPagar,
        forma_pago: document.getElementById("expFormaPago").value, banco_origen: banco,
        numero_comprobante_pago: document.getElementById("expRefPago").value.trim(),
        estado_pago: estadoPago, aprobado_por: document.getElementById("expAprobado").value.trim(),
        archivo_respaldo: respaldo, glosa, created_by: state.user.id
      };
      const { data: creado, error } = await sb.from("condo_expense_entries").insert(payload).select("id").single();
      if (error) { alert(`Error al guardar gasto: ${error.message}`); return; }
      const gastoId = String(creado?.id ?? "");
      if (retenido > 0) {
        const rr = await sb.from("condo_payables").insert({
          workspace_id: state.activeWorkspaceId, fiscal_year: Number(fechaReg.slice(0, 4)), tx_date: fechaReg,
          vendor: "SRI", rubro: "Retenciones SRI por pagar", invoice_no: payload.numero_comprobante,
          detail: `Retención a ${provNombre}`, amount: retenido, status: "pendiente", gasto_id: gastoId
        });
        if (rr.error) alert(`Gasto guardado, pero no la retención por pagar: ${rr.error.message}`);
      }
      if (estadoPago === "Pendiente" && netoPagar > 0) {
        const rp = await sb.from("condo_payables").insert({
          workspace_id: state.activeWorkspaceId, fiscal_year: Number(fechaReg.slice(0, 4)), tx_date: fechaReg,
          vendor: payload.nombre_proveedor, rubro: payload.cuenta_contable_gasto, invoice_no: payload.numero_comprobante,
          detail: payload.glosa, amount: netoPagar, status: "pendiente", gasto_id: gastoId
        });
        if (rp.error) alert(`Gasto guardado, pero no la cuenta por pagar: ${rp.error.message}`);
      } else if (estadoPago === "Pagado" && netoPagar > 0) {
        const dt = new Date(`${fechaReg}T12:00:00`);
        const rt = await sb.from("condo_transactions").insert({
          workspace_id: state.activeWorkspaceId, created_by: state.user.id, tx_date: fechaReg,
          month_label: MONTHS[dt.getMonth()] || "ENERO", fiscal_year: Number(fechaReg.slice(0, 4)) || year,
          category: "GASTOS", rubric_group: cuenta, rubric_sub: payload.categoria_gasto_condominio,
          cuenta_caja: banco, account_label: payload.tipo_fondo_aplicado, concept: glosa,
          detail: `${provNombre} · Ret IR ${fmtMoney(retRenta)} · Ret IVA ${fmtMoney(retIva)}`,
          doc_number: numComp, debit: netoPagar, credit: 0, gasto_id: gastoId
        });
        if (rt.error) alert(`Gasto guardado, pero no salió del banco: ${rt.error.message}. Anúlalo y vuelve a registrarlo.`);
      }
      addAuditEntry("REGISTRAR_GASTO", "condo_expense_entries", `${numComp} · Total ${fmtMoney(totalComp)} · Neto ${fmtMoney(netoPagar)}`);
      await loadWorkspaceData();
      renderClientModule();
    });
    panelAnulados(container, year, activeTab);
    return;
  }

  // 4. PAGO DE ALÍCUOTAS (MISMA ESTRUCTURA CONSOLIDADA DE INGRESOS Y GASTOS + DESGLOSE + EXCEL)
  if (state.activeModule === "alicuotas") {
    const monthNum = Number(state.reportMonth || 1);
    const monthName = MONTHS[monthNum - 1] || "ENERO";

    const yearTxCredits = state.transactions.filter(
      (t) => Number(t.fiscal_year) === year && Number(t.credit || 0) > 0
    );

    const monthSummary = MONTHS.map((mLabel, idx) => {
      const mNum = idx + 1;
      const rowsTxM = yearTxCredits.filter((t) => Number(String(t.tx_date || "").slice(5, 7)) === mNum);
      const txCreditsM = rowsTxM.reduce((a, t) => a + Number(t.credit || 0), 0);
      const payRowsM = state.alicuotaPayments.filter(
        (p) => Number(p.fiscal_year) === year && Number(p.month_num) === mNum
      );
      const paidM = payRowsM.length
        ? payRowsM.reduce((a, p) => a + Number(p.amount_paid || 0), 0)
        : txCreditsM;
      const sumDueUnits = state.units.reduce((a, u) => {
        const uy = state.unitYears.find((x) => x.unit_id === u.id && Number(x.fiscal_year) === year);
        return a + Number(uy?.monthly_fee || 0);
      }, 0);
      const dueM = payRowsM.length && payRowsM.some((p) => Number(p.amount_due || 0) > 0)
        ? payRowsM.reduce((a, p) => a + Number(p.amount_due || 0), 0)
        : (sumDueUnits > 0 ? sumDueUnits : paidM);
      const pendingM = Math.max(0, dueM - paidM);
      return { mNum, mLabel, count: rowsTxM.length || payRowsM.length, dueM, paidM, pendingM, rowsTxM };
    });

    const activeMonthSum = monthSummary.find((ms) => ms.mNum === monthNum) || monthSummary[0];
    const unitsWithPendingCount = state.units.filter((u) => {
      const uy = state.unitYears.find((x) => x.unit_id === u.id && Number(x.fiscal_year) === year);
      const pM = state.alicuotaPayments.find((p) => p.unit_id === u.id && Number(p.fiscal_year) === year && Number(p.month_num) === monthNum);
      const dueU = pM ? Number(pM.amount_due || 0) : Number(uy?.monthly_fee || 0);
      const paidU = pM ? Number(pM.amount_paid || 0) : 0;
      return Math.max(0, dueU - paidU) > 0;
    }).length;

    container.innerHTML = `
      <div class="page-header">
        <h2>Pago de Alícuotas · ${year}</h2>
        <select id="aliMonthSel" class="topbar-select" style="color:#0f172a;background:#fff;border-color:#cbd5e1;">${MONTHS.map((m, i) => `<option value="${i + 1}" ${monthNum === i + 1 ? "selected" : ""}>${m}</option>`).join("")}</select>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Cuota Mes (${monthName})</div><div class="kpi-value">${fmtMoney(activeMonthSum.dueM)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Recaudado Mes</div><div class="kpi-value" style="color:#15803d;">${fmtMoney(activeMonthSum.paidM)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Pendiente Mes</div><div class="kpi-value" style="color:#b91c1c;">${fmtMoney(activeMonthSum.pendingM)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Unidades con Pendientes</div><div class="kpi-value">${unitsWithPendingCount} / ${state.units.length}</div></div>
      </div>
      <div class="panel-box">
        <form id="aliPayForm" class="form-grid">
          <label>Propietario / Unidad
            <select id="aliUnitId">${state.units.map((u) => `<option value="${u.id}">${u.unit_code} - ${u.owner_name}</option>`).join("")}</select>
          </label>
          <label>Cuota Mes <input type="number" step="0.01" id="aliDue" required value="0.00" /></label>
          <label>Monto Pagado <input type="number" step="0.01" id="aliPaid" required value="0.00" /></label>
          <label>Medio <select id="aliMethod"><option value="transferencia">transferencia</option><option value="deposito">deposito</option><option value="cheque">cheque</option><option value="efectivo">efectivo</option></select></label>
          <label>Nro. Comprobante <input type="text" id="aliRef" placeholder="Ej. TRF-77498318" required /></label>
          <label>Detalle <input type="text" id="aliNotes" placeholder="Observación de asignación" /></label>
          <button type="submit" class="btn btn-success">Registrar Pago</button>
        </form>
      </div>
      <div class="panel-box">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:8px;">
          <h3 style="margin:0;">Consolidado Anual por Mes (${year}) — clic para desglosar</h3>
          <button type="button" class="btn btn-success btn-sm" id="exportAliSummaryExcelBtn">⬇ Descargar Año ${year} (Excel)</button>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Mes</th><th class="num">Movimientos</th><th class="num">Cuota Estimada</th><th class="num">Pagado / Importado</th><th class="num">Pendiente</th><th>Desglose</th></tr></thead>
          <tbody>
            ${monthSummary.map((ms) => {
              const isOpen = Number(state.aliExpandedMonth) === ms.mNum;
              const detailTableHtml = ms.rowsTxM.length
                ? `<div class="table-wrap" style="margin-top:8px;"><table>
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Concepto</th>
                        <th>Detalle / Unidad</th>
                        <th>Nro. Doc</th>
                        <th class="num">Ingreso (Crédito)</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${ms.rowsTxM.map((t) => `<tr>
                        <td style="white-space:nowrap;">${t.tx_date || "-"}</td>
                        <td><strong>${t.concept || "-"}</strong></td>
                        <td>${t.detail || "-"}</td>
                        <td><span class="exec-chip">#${t.doc_number || "S/N"}</span></td>
                        <td class="num" style="color:#15803d;">${fmtMoney(t.credit)}</td>
                      </tr>`).join("")}
                      <tr style="background:#f1f5f9;font-weight:700;">
                        <td colspan="4">Total ${ms.mLabel} ${year} (${ms.rowsTxM.length} movimientos)</td>
                        <td class="num" style="color:#15803d;">${fmtMoney(ms.paidM)}</td>
                      </tr>
                    </tbody>
                  </table></div>`
                : `<p style="margin:6px 0 0;color:#64748b;font-size:13px;">Sin cobros registrados en ${ms.mLabel} ${year}.</p>`;
              return `<tr>
                <td><strong>${ms.mLabel}</strong></td>
                <td class="num">${ms.count}</td>
                <td class="num">${fmtMoney(ms.dueM)}</td>
                <td class="num">${fmtMoney(ms.paidM)}</td>
                <td class="num" style="color:${ms.pendingM > 0 ? "#b91c1c" : "#15803d"};font-weight:700;">${fmtMoney(ms.pendingM)}</td>
                <td style="white-space:nowrap;">
                  <button type="button" class="btn btn-primary btn-sm" data-toggle-ali-month="${ms.mNum}">${isOpen ? "Ocultar" : "Desglosar"}</button>
                  <button type="button" class="btn btn-success btn-sm" data-export-ali-month="${ms.mNum}" ${ms.rowsTxM.length ? "" : "disabled"}>⬇ Excel</button>
                </td>
              </tr>${isOpen ? `<tr class="exec-detail-row"><td colspan="6"><div class="exec-detail-box"><strong>Desglose de ${ms.mLabel} ${year}:</strong>${detailTableHtml}</div></td></tr>` : ""}`;
            }).join("")}
          </tbody>
        </table></div>
      </div>`;

    document.getElementById("aliMonthSel")?.addEventListener("change", (e) => { state.reportMonth = Number(e.target.value); renderClientModule(); });
    container.querySelectorAll("[data-toggle-ali-month]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = Number(btn.dataset.toggleAliMonth);
        state.aliExpandedMonth = state.aliExpandedMonth === m ? null : m;
        renderClientModule();
      });
    });
    container.querySelectorAll("[data-export-ali-month]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = Number(btn.dataset.exportAliMonth);
        const ms = monthSummary.find((x) => x.mNum === m);
        const rowsExport = (ms?.rowsTxM || []).map((t) => ({
          Fecha: t.tx_date || "",
          Mes: ms?.mLabel || "",
          Año: year,
          Concepto: t.concept || "",
          Detalle: t.detail || "",
          Nro_Doc: t.doc_number || "",
          Ingreso_Credito: Number(t.credit || 0)
        }));
        exportRowsToExcel(`alicuotas_${ms?.mLabel || m}_${year}`, `Alicuotas_${m}`, rowsExport);
      });
    });
    document.getElementById("exportAliSummaryExcelBtn")?.addEventListener("click", () => {
      const rowsExport = monthSummary.map((ms) => ({
        Año: year,
        Mes: ms.mLabel,
        Movimientos: ms.count,
        Cuota_Estimada: Number(ms.dueM || 0),
        Pagado_Importado: Number(ms.paidM || 0),
        Pendiente: Number(ms.pendingM || 0)
      }));
      exportRowsToExcel(`alicuotas_consolidado_${year}`, `Alicuotas_${year}`, rowsExport);
    });
    document.getElementById("aliPayForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const unitId = document.getElementById("aliUnitId").value;
      if (!unitId) { alert("Primero crea al menos una unidad en Unidades y Alícuotas."); return; }
      const due = parseFloat(document.getElementById("aliDue").value || "0");
      const paid = parseFloat(document.getElementById("aliPaid").value || "0");
      const method = document.getElementById("aliMethod").value;
      const ref = document.getElementById("aliRef").value.trim();
      const notes = document.getElementById("aliNotes").value.trim();
      const unit = state.units.find((u) => u.id === unitId);

      const { error } = await sb.from("condo_alicuota_payments").upsert({
        workspace_id: state.activeWorkspaceId, unit_id: unitId, fiscal_year: year, month_num: monthNum,
        amount_due: due, amount_paid: paid, payment_method: method, reference_number: ref,
        paid_date: `${year}-${String(monthNum).padStart(2, "0")}-10`, notes
      }, { onConflict: "workspace_id,unit_id,fiscal_year,month_num" });
      if (error) { alert(error.message); return; }

      if (paid > 0) {
        await sb.from("condo_transactions").insert({
          workspace_id: state.activeWorkspaceId, created_by: state.user.id,
          tx_date: `${year}-${String(monthNum).padStart(2, "0")}-10`, month_label: monthName, fiscal_year: year,
          category: "INGRESOS", concept: `ALICUOTA ${monthName} (${method.toUpperCase()}) · DOC ${ref || "S/N"}`,
          detail: `${unit?.unit_code || ""}_${unit?.owner_name || ""} ${ref ? "DOC " + ref : ""} ${notes}`.trim(),
          account_label: "Alicuotas Condominio", rubric_group: "1. Ingresos Ordinarios", rubric_sub: "1.1. Expensa Mensual",
          payment_method: method, doc_number: ref, debit: 0, credit: paid
        });
      }
      await loadWorkspaceData();
      renderClientModule();
    });
    return;
  }

  // 4B. MÓDULO DEDICADO DE INGRESOS (ALÍCUOTAS, CUOTAS EXTRAORDINARIAS Y RECAUDACIÓN)
  if (state.activeModule === "income") {
    const dedicatedRows = (state.incomeEntries || []).filter((r) => Number(r.fiscal_year) === year);
    const legacyRows = yearTx
      .filter((t) => (t.category || "").toUpperCase() === "INGRESOS")
      .map((t) => ({
        id: t.id,
        _legacy: true,
        fiscal_year: Number(t.fiscal_year) || year,
        unit_code: extractUnitCodeFromDetail(t.detail || "", t.concept || "") || "-",
        alicuota_porcentaje: 0,
        owner_name: t.detail || t.concept || "-",
        payer_info: "",
        periodo_facturado: String(t.tx_date || `${year}-01-01`).slice(0, 7),
        tipo_ingreso: "Alícuota Ordinaria",
        tipo_documento: "Comprobante de Recaudación",
        numero_documento: t.doc_number || "S/N",
        fecha_emision: t.tx_date || `${year}-01-01`,
        fecha_cobro: t.tx_date || `${year}-01-01`,
        cuenta_contable_ingreso: t.rubric_group || t.account_label || "4.1.01 Alícuotas ordinarias",
        valor_base: Number(t.credit || 0),
        descuento_pronto_pago: 0,
        recargo_mora: 0,
        valor_iva: 0,
        total_cobrado: Number(t.credit || 0),
        saldo_pendiente: 0,
        forma_pago: t.payment_method || "Transferencia",
        banco_destino: "Cuenta Corriente Operativa",
        numero_referencia_bancaria: t.doc_number || "",
        estado_cobro: "Pagado",
        glosa: t.concept || t.detail || ""
      }));
    const allIncome = [...dedicatedRows, ...legacyRows];
    const totalCobrado = allIncome.reduce((a, r) => a + Number(r.total_cobrado || 0), 0);
    const totalPendiente = allIncome.reduce((a, r) => a + Number(r.saldo_pendiente || 0), 0);

    const monthlyIncome = MONTHS.map((mName, idx) => {
      const mNum = idx + 1;
      const rowsM = allIncome.filter((r) => Number(String(r.fecha_cobro || r.fecha_emision || "").slice(5, 7)) === mNum);
      const sumM = rowsM.reduce((a, r) => a + Number(r.total_cobrado || 0), 0);
      return { mNum, mName, count: rowsM.length, sumM, rowsM };
    });

    container.innerHTML = `
      <div class="page-header">
        <h2>Módulo de Ingresos · ${year}</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <span class="exec-chip exec-chip-ok">Total Cobrado: ${fmtMoney(totalCobrado)}</span>
          <span class="exec-chip exec-chip-warn">Saldo Pendiente: ${fmtMoney(totalPendiente)}</span>
        </div>
      </div>
      <div class="panel-box">
        <h3>Registrar Ingreso de Condominio</h3>
        <form id="incomeCondoForm" class="form-grid">
          <label>Unidad Inmobiliaria
            <select id="incUnitSelect">
              <option value="">-- Seleccionar Unidad --</option>
              ${state.units.map((u) => `<option value="${u.id}" data-code="${u.unit_code}" data-owner="${u.owner_name || ""}" data-email="${u.owner_email || ""}">${u.unit_code} · ${u.owner_name || ""}</option>`).join("")}
            </select>
          </label>
          <label>Alícuota % <input type="number" step="0.0001" id="incAlicuota" value="0.0000" required /></label>
          <label>ID Propietario (RUC/Cédula) <input type="text" id="incOwnerId" placeholder="Ej. 1712345678" required /></label>
          <label>ID Pagador (Inquilino/Tercero) <input type="text" id="incPayer" placeholder="Opcional si paga propietario" /></label>
          <label>Período Facturado (YYYY-MM) <input type="month" id="incPeriod" value="${year}-01" required /></label>
          <label>Tipo Ingreso
            <select id="incTipo">
              <option>Alícuota Ordinaria</option>
              <option>Cuota Extraordinaria</option>
              <option>Fondo de Reserva</option>
              <option>Uso Área Común</option>
              <option>Multa</option>
              <option>Interés por Mora</option>
            </select>
          </label>
          <label>Tipo Documento
            <select id="incDocTipo">
              <option>Comprobante de Recaudación</option>
              <option>Recibo</option>
              <option>Factura</option>
              <option>Nota de Crédito</option>
            </select>
          </label>
          <label>Número Documento <input type="text" id="incDocNum" required placeholder="Ej. REC-001-00012" /></label>
          <label>Fecha Emisión <input type="date" id="incFechaEmision" value="${year}-01-10" required /></label>
          <label>Fecha Cobro <input type="date" id="incFechaCobro" value="${year}-01-10" /></label>
          <label>Cuenta Contable Ingreso <input type="text" id="incCuenta" value="4.1.01 Alícuotas ordinarias" required /></label>
          <label>Valor Base ($) <input type="number" step="0.01" id="incBase" value="0.00" required /></label>
          <label>Descuento Pronto Pago ($) <input type="number" step="0.01" id="incDesc" value="0.00" /></label>
          <label>Recargo Mora ($) <input type="number" step="0.01" id="incMora" value="0.00" /></label>
          <label>Valor IVA ($) <input type="number" step="0.01" id="incIva" value="0.00" required /></label>
          <label>Saldo Pendiente ($) <input type="number" step="0.01" id="incSaldoPend" value="0.00" required /></label>
          <label>Forma Pago
            <select id="incFormaPago">
              <option>Transferencia</option>
              <option>Depósito</option>
              <option>Efectivo</option>
              <option>Cheque</option>
              <option>Cruce con proveedor</option>
            </select>
          </label>
          <label>Banco Destino <input type="text" id="incBanco" value="Cuenta Corriente Operativa" required /></label>
          <label>Ref. Bancaria <input type="text" id="incRefBanco" placeholder="Nro. papeleta / TRF" /></label>
          <label>Comprobante Adjunto (URL) <input type="text" id="incAdjunto" placeholder="https://..." /></label>
          <label>Estado Cobro
            <select id="incEstado">
              <option>Pagado</option>
              <option>Pendiente</option>
              <option>Abono Parcial</option>
              <option>Anulado</option>
            </select>
          </label>
          <label>Glosa / Observaciones <input type="text" id="incGlosa" required placeholder="Detalle para estado de cuenta" /></label>
          <button type="submit" class="btn btn-success">Guardar Ingreso</button>
        </form>
      </div>
      <div class="panel-box">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:8px;">
          <h3 style="margin:0;">Consolidado Mensual de Ingresos (${year}) — clic para desglosar</h3>
          <button type="button" class="btn btn-success btn-sm" id="exportIncomeYearBtn" ${allIncome.length ? "" : "disabled"}>⬇ Descargar Año ${year} (Excel)</button>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Mes</th><th class="num">Registros</th><th class="num">Total Cobrado</th><th>Desglose</th></tr></thead>
          <tbody>
            ${monthlyIncome.map((mc) => {
              const isOpen = Number(state.txExpandedMonth) === mc.mNum;
              return `<tr>
                <td><strong>${mc.mName}</strong></td>
                <td class="num">${mc.count}</td>
                <td class="num" style="color:#15803d;font-weight:700;">${fmtMoney(mc.sumM)}</td>
                <td style="white-space:nowrap;">
                  <button type="button" class="btn btn-primary btn-sm" data-toggle-inc-month="${mc.mNum}">${isOpen ? "Ocultar" : "Desglosar"}</button>
                  <button type="button" class="btn btn-success btn-sm" data-export-inc-month="${mc.mNum}" ${mc.count ? "" : "disabled"}>⬇ Excel</button>
                </td>
              </tr>${isOpen ? `<tr class="exec-detail-row"><td colspan="4"><div class="exec-detail-box">
                <div class="table-wrap"><table>
                  <thead><tr><th>Fecha Cobro</th><th>Unidad</th><th>Período</th><th>Tipo Ingreso</th><th>Doc</th><th>Cuenta</th><th>Forma/Banco</th><th>Estado</th><th class="num">Total Cobrado</th></tr></thead>
                  <tbody>${mc.rowsM.map((r) => `<tr>
                    <td>${r.fecha_cobro || r.fecha_emision}</td>
                    <td><strong>${r.unit_code || "-"}</strong><br><small>${r.owner_name || ""}</small></td>
                    <td>${r.periodo_facturado || "-"}</td>
                    <td>${r.tipo_ingreso || "-"}</td>
                    <td>${r.numero_documento || "-"}</td>
                    <td>${r.cuenta_contable_ingreso || "-"}</td>
                    <td>${r.forma_pago || "-"} · ${r.banco_destino || "-"}</td>
                    <td>${r.estado_cobro || "Pagado"}</td>
                    <td class="num" style="color:#15803d;font-weight:700;">${fmtMoney(r.total_cobrado)}</td>
                  </tr>`).join("") || `<tr><td colspan="9">Sin ingresos en ${mc.mName}.</td></tr>`}</tbody>
                </table></div>
              </div></td></tr>` : ""}`;
            }).join("")}
          </tbody>
        </table></div>
      </div>`;

    container.querySelectorAll("[data-toggle-inc-month]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = Number(btn.dataset.toggleIncMonth);
        state.txExpandedMonth = state.txExpandedMonth === m ? null : m;
        renderClientModule();
      });
    });
    document.getElementById("exportIncomeYearBtn")?.addEventListener("click", () => {
      exportRowsToExcel(`ingresos_condominio_${year}`, `Ingresos_${year}`, allIncome);
    });
    container.querySelectorAll("[data-export-inc-month]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = Number(btn.dataset.exportIncMonth);
        const mc = monthlyIncome.find((x) => x.mNum === m);
        exportRowsToExcel(`ingresos_${mc?.mName || m}_${year}`, `Ingresos_${m}`, mc?.rowsM || []);
      });
    });
    document.getElementById("incomeCondoForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const sel = document.getElementById("incUnitSelect");
      const opt = sel?.selectedOptions?.[0];
      const base = parseFloat(document.getElementById("incBase").value || "0");
      const desc = parseFloat(document.getElementById("incDesc").value || "0");
      const mora = parseFloat(document.getElementById("incMora").value || "0");
      const iva = parseFloat(document.getElementById("incIva").value || "0");
      const totalCobradoRow = Number((base - desc + mora + iva).toFixed(2));
      const saldoPendRow = parseFloat(document.getElementById("incSaldoPend").value || "0");
      const fechaEmision = document.getElementById("incFechaEmision").value;
      const fechaCobro = document.getElementById("incFechaCobro").value || fechaEmision;
      const estadoCobro = document.getElementById("incEstado").value;
      const docNum = document.getElementById("incDocNum").value.trim();
      const glosa = document.getElementById("incGlosa").value.trim();

      const payload = {
        workspace_id: state.activeWorkspaceId,
        fiscal_year: Number(fechaEmision.slice(0, 4)) || year,
        unit_id: sel?.value || null,
        unit_code: opt?.dataset?.code || "",
        alicuota_porcentaje: parseFloat(document.getElementById("incAlicuota").value || "0"),
        owner_id_ruc: document.getElementById("incOwnerId").value.trim(),
        owner_name: opt?.dataset?.owner || "",
        payer_info: document.getElementById("incPayer").value.trim(),
        periodo_facturado: document.getElementById("incPeriod").value,
        tipo_ingreso: document.getElementById("incTipo").value,
        tipo_documento: document.getElementById("incDocTipo").value,
        numero_documento: docNum,
        fecha_emision: fechaEmision,
        fecha_cobro: fechaCobro,
        cuenta_contable_ingreso: document.getElementById("incCuenta").value.trim(),
        valor_base: base,
        descuento_pronto_pago: desc,
        recargo_mora: mora,
        valor_iva: iva,
        total_cobrado: totalCobradoRow,
        saldo_pendiente: saldoPendRow,
        forma_pago: document.getElementById("incFormaPago").value,
        banco_destino: document.getElementById("incBanco").value.trim(),
        numero_referencia_bancaria: document.getElementById("incRefBanco").value.trim(),
        comprobante_adjunto: document.getElementById("incAdjunto").value.trim(),
        estado_cobro: estadoCobro,
        glosa,
        created_by: state.user.id
      };

      const { error } = await sb.from("condo_income_entries").insert(payload);
      if (error) { alert(`Error al guardar ingreso (verifica migración SQL): ${error.message}`); return; }

      if (estadoCobro !== "Anulado" && totalCobradoRow > 0) {
        const dt = new Date(`${fechaCobro}T12:00:00`);
        await sb.from("condo_transactions").insert({
          workspace_id: state.activeWorkspaceId,
          created_by: state.user.id,
          tx_date: fechaCobro,
          month_label: MONTHS[dt.getMonth()] || "ENERO",
          fiscal_year: Number(fechaCobro.slice(0, 4)) || year,
          category: "INGRESOS",
          rubric_group: payload.cuenta_contable_ingreso,
          rubric_sub: payload.tipo_ingreso,
          account_label: payload.banco_destino,
          concept: `${payload.unit_code || ""} ${glosa}`.trim(),
          detail: `${payload.owner_name || payload.owner_id_ruc} · ${payload.forma_pago} · Ref: ${payload.numero_referencia_bancaria || docNum}`,
          doc_number: docNum,
          debit: 0,
          credit: totalCobradoRow
        });
      }
      addAuditEntry("REGISTRAR_INGRESO", "condo_income_entries", `${payload.unit_code || "-"} · ${docNum} · ${fmtMoney(totalCobradoRow)}`);
      await loadWorkspaceData();
      renderClientModule();
    });
    return;
  }

  // 4C. MÓDULO DEDICADO DE GASTOS (MANTENIMIENTO, SERVICIOS BÁSICOS Y OPERACIÓN)
  if (state.activeModule === "expenses") {
    const dedicatedExp = (state.expenseEntries || []).filter((r) => Number(r.fiscal_year) === year);
    const legacyExp = yearTx
      .filter((t) => (t.category || "").toUpperCase() === "GASTOS")
      .map((t) => ({
        id: t.id,
        _legacy: true,
        fiscal_year: Number(t.fiscal_year) || year,
        fecha_emision: t.tx_date || `${year}-01-01`,
        fecha_registro_contable: t.tx_date || `${year}-01-01`,
        periodo_presupuestario: String(t.tx_date || `${year}-01-01`).slice(0, 7),
        tipo_comprobante: "Factura",
        numero_comprobante: t.doc_number || "S/N",
        autorizacion_sri: "",
        proveedor_id_ruc: "-",
        nombre_proveedor: t.detail || t.concept || "-",
        categoria_gasto_condominio: "Administración",
        cuenta_contable_gasto: t.rubric_group || t.account_label || "5.1.01 Gastos Operativos",
        tipo_fondo_aplicado: "Gasto Corriente (Operativo)",
        criterio_prorrateo: "Por % Alícuota",
        bloque_torre_etapa: "",
        subtotal_con_iva: 0,
        subtotal_tarifa_0: Number(t.debit || 0),
        valor_iva: 0,
        valor_retencion_renta: 0,
        valor_retencion_iva: 0,
        numero_retencion: "",
        total_comprobante: Number(t.debit || 0),
        valor_neto_pagar: Number(t.debit || 0),
        forma_pago: "Transferencia",
        banco_origen: "Cuenta Corriente Operativa",
        estado_pago: "Pagado",
        aprobado_por: "",
        glosa: t.concept || t.detail || ""
      }));
    const allExpenses = [...dedicatedExp, ...legacyExp];
    const totalComprobantes = allExpenses.reduce((a, r) => a + Number(r.total_comprobante || 0), 0);
    const totalNetoPagar = allExpenses.reduce((a, r) => a + Number(r.valor_neto_pagar || 0), 0);

    const monthlyExpenses = MONTHS.map((mName, idx) => {
      const mNum = idx + 1;
      const rowsM = allExpenses.filter((r) => Number(String(r.fecha_registro_contable || r.fecha_emision || "").slice(5, 7)) === mNum);
      const sumM = rowsM.reduce((a, r) => a + Number(r.total_comprobante || 0), 0);
      return { mNum, mName, count: rowsM.length, sumM, rowsM };
    });

    container.innerHTML = `
      <div class="page-header">
        <h2>Módulo de Gastos · ${year}</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <span class="exec-chip exec-chip-warn">Total Comprobantes: ${fmtMoney(totalComprobantes)}</span>
          <span class="exec-chip">Neto a Pagar: ${fmtMoney(totalNetoPagar)}</span>
        </div>
      </div>
      <div class="panel-box">
        <h3>Registrar Gasto de Condominio</h3>
        <form id="expenseCondoForm" class="form-grid">
          <label>Fecha Emisión <input type="date" id="expFechaEmision" value="${year}-01-15" required /></label>
          <label>Fecha Registro Contable <input type="date" id="expFechaReg" value="${year}-01-15" required /></label>
          <label>Período Presupuestario <input type="month" id="expPeriodo" value="${year}-01" required /></label>
          <label>Tipo Comprobante
            <select id="expTipoComp">
              <option>Factura</option>
              <option>Nota de Venta (RIMPE)</option>
              <option>Planilla servicio público</option>
              <option>Liquidación de compra</option>
              <option>Rol de pagos</option>
            </select>
          </label>
          <label>Número Comprobante <input type="text" id="expNumComp" required placeholder="001-001-000000123" /></label>
          <label>Autorización SRI (49 dígitos) <input type="text" id="expAuthSri" maxlength="49" placeholder="Opcional" /></label>
          <label>ID Proveedor (RUC/Cédula) <input type="text" id="expProvId" required placeholder="1790000000001" /></label>
          <label>Nombre Proveedor <input type="text" id="expProvNombre" required placeholder="Razón social / contratista" /></label>
          <label>Categoría Gasto Condominio
            <select id="expCatCondo">
              <option>Seguridad/Guardianía</option>
              <option>Limpieza</option>
              <option>Servicios Básicos</option>
              <option>Mantenimiento Ascensores</option>
              <option>Jardinería</option>
              <option>Administración</option>
              <option>Seguros</option>
            </select>
          </label>
          <label>Cuenta Contable Gasto <input type="text" id="expCuenta" value="5.1.01 Gastos Operativos" required /></label>
          <label>Tipo Fondo Aplicado
            <select id="expFondo">
              <option>Gasto Corriente (Operativo)</option>
              <option>Fondo de Reserva</option>
              <option>Proyecto Cuota Extraordinaria</option>
            </select>
          </label>
          <label>Criterio Prorrateo
            <select id="expProrrateo">
              <option>Por % Alícuota</option>
              <option>Partes Iguales</option>
              <option>Consumo Individual (medidor)</option>
              <option>No Prorrateable</option>
            </select>
          </label>
          <label>Bloque / Torre / Etapa <input type="text" id="expBloque" placeholder="Opcional" /></label>
          <label>Subtotal con IVA ($) <input type="number" step="0.01" id="expSubIva" value="0.00" required /></label>
          <label>Subtotal Tarifa 0 ($) <input type="number" step="0.01" id="expSub0" value="0.00" required /></label>
          <label>Valor IVA ($) <input type="number" step="0.01" id="expIva" value="0.00" required /></label>
          <label>Retención Renta ($) <input type="number" step="0.01" id="expRetRenta" value="0.00" /></label>
          <label>Retención IVA ($) <input type="number" step="0.01" id="expRetIva" value="0.00" /></label>
          <label>Número Retención <input type="text" id="expNumRet" placeholder="001-001-..." /></label>
          <label>Forma Pago
            <select id="expFormaPago">
              <option>Transferencia</option>
              <option>Cheque</option>
              <option>Caja chica</option>
              <option>Débito automático (luz/agua)</option>
            </select>
          </label>
          <label>Banco Origen <input type="text" id="expBanco" value="Cuenta Corriente Operativa" /></label>
          <label>Ref. Comprobante Pago <input type="text" id="expRefPago" placeholder="TRF / Cheque" /></label>
          <label>Estado Pago
            <select id="expEstado">
              <option>Pendiente</option>
              <option>Pagado</option>
              <option>Parcial</option>
              <option>Anulado</option>
            </select>
          </label>
          <label>Aprobado Por <input type="text" id="expAprobado" placeholder="Administrador / Presidente" /></label>
          <label>Archivo Respaldo (URL) <input type="text" id="expRespaldo" placeholder="PDF/XML" /></label>
          <label>Glosa / Observaciones <input type="text" id="expGlosa" required placeholder="Detalle para informe mensual" /></label>
          <button type="submit" class="btn btn-success">Guardar Gasto</button>
        </form>
      </div>
      <div class="panel-box">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:8px;">
          <h3 style="margin:0;">Consolidado Mensual de Gastos (${year}) — clic para desglosar</h3>
          <button type="button" class="btn btn-success btn-sm" id="exportExpenseYearBtn" ${allExpenses.length ? "" : "disabled"}>⬇ Descargar Año ${year} (Excel)</button>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Mes</th><th class="num">Comprobantes</th><th class="num">Total Comprobante</th><th>Desglose</th></tr></thead>
          <tbody>
            ${monthlyExpenses.map((mc) => {
              const isOpen = Number(state.txExpandedMonth) === mc.mNum;
              return `<tr>
                <td><strong>${mc.mName}</strong></td>
                <td class="num">${mc.count}</td>
                <td class="num" style="color:#b91c1c;font-weight:700;">${fmtMoney(mc.sumM)}</td>
                <td style="white-space:nowrap;">
                  <button type="button" class="btn btn-primary btn-sm" data-toggle-exp-month="${mc.mNum}">${isOpen ? "Ocultar" : "Desglosar"}</button>
                  <button type="button" class="btn btn-success btn-sm" data-export-exp-month="${mc.mNum}" ${mc.count ? "" : "disabled"}>⬇ Excel</button>
                </td>
              </tr>${isOpen ? `<tr class="exec-detail-row"><td colspan="4"><div class="exec-detail-box">
                <div class="table-wrap"><table>
                  <thead><tr><th>Fecha Reg.</th><th>Proveedor</th><th>Comprobante</th><th>Categoría</th><th>Fondo</th><th>Prorrateo</th><th>Estado</th><th class="num">Total</th><th class="num">Neto Pagar</th></tr></thead>
                  <tbody>${mc.rowsM.map((r) => `<tr>
                    <td>${r.fecha_registro_contable || r.fecha_emision}</td>
                    <td><strong>${r.nombre_proveedor || "-"}</strong><br><small>${r.proveedor_id_ruc || ""}</small></td>
                    <td>${r.tipo_comprobante || ""} · ${r.numero_comprobante || "-"}</td>
                    <td>${r.categoria_gasto_condominio || "-"}</td>
                    <td>${r.tipo_fondo_aplicado || "-"}</td>
                    <td>${r.criterio_prorrateo || "-"}</td>
                    <td>${r.estado_pago || "Pendiente"}</td>
                    <td class="num" style="color:#b91c1c;font-weight:700;">${fmtMoney(r.total_comprobante)}</td>
                    <td class="num">${fmtMoney(r.valor_neto_pagar)}</td>
                  </tr>`).join("") || `<tr><td colspan="9">Sin gastos en ${mc.mName}.</td></tr>`}</tbody>
                </table></div>
              </div></td></tr>` : ""}`;
            }).join("")}
          </tbody>
        </table></div>
      </div>`;

    container.querySelectorAll("[data-toggle-exp-month]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = Number(btn.dataset.toggleExpMonth);
        state.txExpandedMonth = state.txExpandedMonth === m ? null : m;
        renderClientModule();
      });
    });
    document.getElementById("exportExpenseYearBtn")?.addEventListener("click", () => {
      exportRowsToExcel(`gastos_condominio_${year}`, `Gastos_${year}`, allExpenses);
    });
    container.querySelectorAll("[data-export-exp-month]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = Number(btn.dataset.exportExpMonth);
        const mc = monthlyExpenses.find((x) => x.mNum === m);
        exportRowsToExcel(`gastos_${mc?.mName || m}_${year}`, `Gastos_${m}`, mc?.rowsM || []);
      });
    });
    document.getElementById("expenseCondoForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const subIva = parseFloat(document.getElementById("expSubIva").value || "0");
      const sub0 = parseFloat(document.getElementById("expSub0").value || "0");
      const iva = parseFloat(document.getElementById("expIva").value || "0");
      const retRenta = parseFloat(document.getElementById("expRetRenta").value || "0");
      const retIva = parseFloat(document.getElementById("expRetIva").value || "0");
      const totalComp = Number((subIva + sub0 + iva).toFixed(2));
      const netoPagar = Number((totalComp - retRenta - retIva).toFixed(2));
      const fechaEmision = document.getElementById("expFechaEmision").value;
      const fechaReg = document.getElementById("expFechaReg").value;
      const estadoPago = document.getElementById("expEstado").value;
      const numComp = document.getElementById("expNumComp").value.trim();
      const provNombre = document.getElementById("expProvNombre").value.trim();
      const glosa = document.getElementById("expGlosa").value.trim();

      const payload = {
        workspace_id: state.activeWorkspaceId,
        fiscal_year: Number(fechaReg.slice(0, 4)) || year,
        fecha_emision: fechaEmision,
        fecha_registro_contable: fechaReg,
        periodo_presupuestario: document.getElementById("expPeriodo").value,
        tipo_comprobante: document.getElementById("expTipoComp").value,
        numero_comprobante: numComp,
        autorizacion_sri: document.getElementById("expAuthSri").value.trim(),
        proveedor_id_ruc: document.getElementById("expProvId").value.trim(),
        nombre_proveedor: provNombre,
        categoria_gasto_condominio: document.getElementById("expCatCondo").value,
        cuenta_contable_gasto: document.getElementById("expCuenta").value.trim(),
        tipo_fondo_aplicado: document.getElementById("expFondo").value,
        criterio_prorrateo: document.getElementById("expProrrateo").value,
        bloque_torre_etapa: document.getElementById("expBloque").value.trim(),
        subtotal_con_iva: subIva,
        subtotal_tarifa_0: sub0,
        valor_iva: iva,
        valor_retencion_renta: retRenta,
        valor_retencion_iva: retIva,
        numero_retencion: document.getElementById("expNumRet").value.trim(),
        total_comprobante: totalComp,
        valor_neto_pagar: netoPagar,
        forma_pago: document.getElementById("expFormaPago").value,
        banco_origen: document.getElementById("expBanco").value.trim(),
        numero_comprobante_pago: document.getElementById("expRefPago").value.trim(),
        estado_pago: estadoPago,
        aprobado_por: document.getElementById("expAprobado").value.trim(),
        archivo_respaldo: document.getElementById("expRespaldo").value.trim(),
        glosa,
        created_by: state.user.id
      };

      const { error } = await sb.from("condo_expense_entries").insert(payload);
      if (error) { alert(`Error al guardar gasto (verifica migración SQL): ${error.message}`); return; }

      if (estadoPago === "Pendiente" && totalComp > 0) {
        const rp = await sb.from("condo_payables").insert({
          workspace_id: state.activeWorkspaceId, fiscal_year: Number(fechaReg.slice(0, 4)), tx_date: fechaReg,
          vendor: payload.nombre_proveedor, rubro: payload.cuenta_contable_gasto, invoice_no: payload.numero_comprobante,
          detail: payload.glosa, amount: totalComp, status: "pendiente"
        });
        if (rp.error) alert(`Gasto guardado, pero no la cuenta por pagar: ${rp.error.message}`);
      } else if (estadoPago !== "Anulado" && totalComp > 0) {
        const dt = new Date(`${fechaReg}T12:00:00`);
        await sb.from("condo_transactions").insert({
          workspace_id: state.activeWorkspaceId,
          created_by: state.user.id,
          tx_date: fechaReg,
          month_label: MONTHS[dt.getMonth()] || "ENERO",
          fiscal_year: Number(fechaReg.slice(0, 4)) || year,
          category: "GASTOS",
          rubric_group: payload.cuenta_contable_gasto,
          rubric_sub: payload.categoria_gasto_condominio,
          account_label: payload.tipo_fondo_aplicado,
          concept: glosa,
          detail: `${provNombre} (${payload.proveedor_id_ruc}) · ${payload.tipo_comprobante} ${numComp}`,
          doc_number: numComp,
          debit: totalComp,
          credit: 0
        });
      }
      addAuditEntry("REGISTRAR_GASTO", "condo_expense_entries", `${provNombre} · ${numComp} · ${fmtMoney(totalComp)}`);
      await loadWorkspaceData();
      renderClientModule();
    });
    return;
  }

  // 5. INGRESOS Y GASTOS (CONSOLIDADO POR MES + DETALLE FILTRABLE + NRO. DOC)
  if (state.activeModule === "transactions") {
    const selectedMonth = Number(state.txFilterMonth || 0); // 0 = todos consolidados
    const selectedCat = state.txFilterCat || "ALL";

    const monthlyConsolidado = MONTHS.map((mName, idx) => {
      const mNum = idx + 1;
      const rowsM = yearTx.filter((t) => Number(String(t.tx_date || "").slice(5, 7)) === mNum);
      const debM = rowsM.reduce((a, t) => a + Number(t.debit || 0), 0);
      const credM = rowsM.reduce((a, t) => a + Number(t.credit || 0), 0);
      return { mNum, mName, count: rowsM.length, debM, credM, netM: credM - debM };
    });

    const qTx = (state.txSearchQuery || "").trim().toLowerCase();
    const filteredTx = yearTx.filter((t) => {
      const mNum = Number(String(t.tx_date || "").slice(5, 7));
      const matchMonth = selectedMonth === 0 || mNum === selectedMonth;
      const matchCat = selectedCat === "ALL" || (t.category || "").toUpperCase() === selectedCat;
      const blob = `${t.concept || ""} ${t.detail || ""} ${t.doc_number || ""} ${t.rubric_group || ""} ${t.account_label || ""}`.toLowerCase();
      const matchQuery = !qTx || blob.includes(qTx);
      return matchMonth && matchCat && matchQuery;
    });

    container.innerHTML = `
      <div class="page-header">
        <h2>Ingresos y Gastos · ${year}</h2>
        <span class="exec-chip ${isGeneralAccountant() ? "exec-chip-ok" : "exec-chip-warn"}">
          ${isGeneralAccountant() ? "🛡️ Rol: Contador General (Aprobación habilitada)" : "🔒 Seguridad Contable: Asientos bloqueados (requiere Contador General)"}
        </span>
      </div>
      <div class="panel-box">
        <form id="txForm" class="form-grid">
          <label>Fecha <input type="date" id="txDate" required value="${year}-01-15" /></label>
          <label>Categoría <select id="txCat"><option value="INGRESOS">INGRESOS</option><option value="GASTOS">GASTOS</option></select></label>
          <label>Rubro <input type="text" id="txRubric" placeholder="Ej. 1. Ingresos Ordinarios" /></label>
          <label>Subrubro / Cuenta <input type="text" id="txSub" placeholder="Ej. 1.1. Expensa Mensual" /></label>
          <label>Concepto <input type="text" id="txConcept" required placeholder="Descripción corta" /></label>
          <label>Detalle <input type="text" id="txDetail" placeholder="Unidad / Proveedor / Obs" /></label>
          <label>Nro. Doc <input type="text" id="txDoc" required placeholder="Ej. 001-002-1234" /></label>
          <label>Monto ($) <input type="number" step="0.01" id="txAmount" required value="0.00" /></label>
          <button type="submit" class="btn btn-success">Registrar Movimiento</button>
        </form>
      </div>
      <div class="panel-box">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:8px;">
          <h3 style="margin:0;">Consolidado Mensual (${year}) — clic para desglosar</h3>
          <button type="button" class="btn btn-success btn-sm" id="exportYearTxExcelBtn" ${yearTx.length ? "" : "disabled"}>⬇ Descargar Año ${year} (Excel)</button>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Mes</th><th class="num">Movimientos</th><th class="num">Débitos (Gastos)</th><th class="num">Créditos (Ingresos)</th><th class="num">Neto</th><th>Desglose</th></tr></thead>
          <tbody>
            ${monthlyConsolidado.map((mc) => {
              const isOpen = Number(state.txExpandedMonth) === mc.mNum;
              const monthRows = yearTx.filter((t) => Number(String(t.tx_date || "").slice(5, 7)) === mc.mNum);
              const detailTableHtml = monthRows.length
                ? `<div class="table-wrap" style="margin-top:8px;"><table>
                    <thead>
                      <tr>
                        <th>Fecha</th>
                        <th>Categoría</th>
                        <th>Concepto</th>
                        <th>Detalle / Unidad</th>
                        <th>Nro. Doc</th>
                        <th class="num">Ingreso (Crédito)</th>
                        <th class="num">Egreso (Débito)</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${monthRows.map((t) => `<tr>
                        <td style="white-space:nowrap;">${t.tx_date || "-"}</td>
                        <td><span class="exec-chip ${(t.category || "").toUpperCase() === "INGRESOS" ? "exec-chip-ok" : "exec-chip-warn"}">${t.category || "-"}</span></td>
                        <td><strong>${t.concept || "-"}</strong></td>
                        <td>${t.detail || "-"}</td>
                        <td><span class="exec-chip">#${t.doc_number || "S/N"}</span></td>
                        <td class="num" style="color:${Number(t.credit || 0) > 0 ? "#15803d" : "#64748b"};">${fmtMoney(t.credit)}</td>
                        <td class="num" style="color:${Number(t.debit || 0) > 0 ? "#b91c1c" : "#64748b"};">${fmtMoney(t.debit)}</td>
                      </tr>`).join("")}
                      <tr style="background:#f1f5f9;font-weight:700;">
                        <td colspan="5">Total ${mc.mName} ${year} (${monthRows.length} movimientos)</td>
                        <td class="num" style="color:#15803d;">${fmtMoney(mc.credM)}</td>
                        <td class="num" style="color:#b91c1c;">${fmtMoney(mc.debM)}</td>
                      </tr>
                    </tbody>
                  </table></div>`
                : `<p style="margin:6px 0 0;color:#64748b;font-size:13px;">Sin movimientos en ${mc.mName} ${year}.</p>`;
              return `<tr>
                <td><strong>${mc.mName}</strong></td>
                <td class="num">${mc.count}</td>
                <td class="num">${fmtMoney(mc.debM)}</td>
                <td class="num">${fmtMoney(mc.credM)}</td>
                <td class="num" style="color:${mc.netM < 0 ? "#b91c1c" : "#15803d"};font-weight:700;">${fmtMoney(mc.netM)}</td>
                <td style="white-space:nowrap;">
                  <button type="button" class="btn btn-primary btn-sm" data-toggle-month="${mc.mNum}">${isOpen ? "Ocultar" : "Desglosar"}</button>
                  <button type="button" class="btn btn-success btn-sm" data-export-month="${mc.mNum}" ${mc.count ? "" : "disabled"}>⬇ Excel</button>
                </td>
              </tr>${isOpen ? `<tr class="exec-detail-row"><td colspan="6"><div class="exec-detail-box"><strong>Desglose de ${mc.mName} ${year}:</strong>${detailTableHtml}</div></td></tr>` : ""}`;
            }).join("")}
          </tbody>
        </table></div>
      </div>
      <div class="panel-box">
        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:10px;">
          <h3 style="margin:0;">Detalle de Movimientos (${filteredTx.length})</h3>
          <select id="txMonthFilter" class="topbar-select" style="color:#0f172a;background:#fff;border-color:#cbd5e1;">
            <option value="0" ${selectedMonth === 0 ? "selected" : ""}>Todos los meses</option>
            ${MONTHS.map((m, i) => `<option value="${i + 1}" ${selectedMonth === i + 1 ? "selected" : ""}>${m}</option>`).join("")}
          </select>
          <select id="txCatFilter" class="topbar-select" style="color:#0f172a;background:#fff;border-color:#cbd5e1;">
            <option value="ALL" ${selectedCat === "ALL" ? "selected" : ""}>Todas las categorías</option>
            <option value="INGRESOS" ${selectedCat === "INGRESOS" ? "selected" : ""}>INGRESOS</option>
            <option value="GASTOS" ${selectedCat === "GASTOS" ? "selected" : ""}>GASTOS</option>
          </select>
          <input type="search" id="txSearchInput" class="exec-search-input" placeholder="🔍 Buscar por nombre, concepto o comprobante..." value="${state.txSearchQuery || ""}" />
          <button type="button" class="btn btn-primary btn-sm" id="txSearchBtn">Buscar</button>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>Fecha</th><th>Categoría</th><th>Rubro</th><th>Concepto / Detalle</th><th>Nro. Doc</th><th class="num">Débito</th><th class="num">Crédito</th><th>Control / Seguridad</th></tr></thead>
          <tbody>
            ${filteredTx.map((t) => {
              const docVal = (t.doc_number || "").trim();
              const detailTxt = t.detail || "";
              const detailWithDoc = docVal && !detailTxt.includes(docVal) ? `${detailTxt} · Doc: ${docVal}`.trim() : detailTxt;
              const approvals = getTxApprovals();
              const appr = approvals[t.id] || { status: "PENDIENTE" };
              const isApproved = appr.status === "APROBADO";
              const canMutate = isGeneralAccountant() && isApproved;
              const ctrlHtml = isGeneralAccountant()
                ? `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                    <span class="exec-chip ${isApproved ? "exec-chip-ok" : "exec-chip-warn"}">${isApproved ? "✓ Aprobado" : "Pendiente"}</span>
                    <button type="button" class="btn btn-primary btn-sm" data-approve-tx="${t.id}">${isApproved ? "Bloquear" : "Aprobar"}</button>
                    <button type="button" class="btn btn-dark btn-sm" data-del-tx="${t.id}" ${canMutate ? "" : "disabled title=\"Requiere aprobación del Contador General\""}>Eliminar</button>
                  </div>`
                : `<span class="exec-chip exec-chip-warn">🔒 Bloqueado</span>`;
              return `<tr>
                <td>${t.tx_date}</td>
                <td>${t.category}</td>
                <td>${t.rubric_group || t.account_label || "-"}</td>
                <td><strong>${t.concept || ""}</strong><br><small style="color:#64748b">${detailWithDoc || "-"}</small></td>
                <td><strong>${docVal || "-"}</strong></td>
                <td class="num">${fmtMoney(t.debit)}</td>
                <td class="num">${fmtMoney(t.credit)}</td>
                <td>${ctrlHtml}</td>
              </tr>`;
            }).join("") || `<tr><td colspan="8">Sin movimientos registrados para el filtro seleccionado.</td></tr>`}
          </tbody>
        </table></div>
      </div>`;

    document.getElementById("txMonthFilter")?.addEventListener("change", (e) => {
      state.txFilterMonth = Number(e.target.value);
      renderClientModule();
    });
    document.getElementById("txCatFilter")?.addEventListener("change", (e) => {
      state.txFilterCat = e.target.value;
      renderClientModule();
    });
    document.getElementById("exportYearTxExcelBtn")?.addEventListener("click", () => {
      const rowsAll = yearTx.map((t) => ({
        Fecha: t.tx_date || "",
        Mes: t.month_label || "",
        Año: t.fiscal_year || year,
        Categoría: t.category || "",
        Rubro: t.rubric_group || t.account_label || "",
        Concepto: t.concept || "",
        Detalle: t.detail || "",
        Nro_Doc: t.doc_number || "",
        Ingreso_Credito: Number(t.credit || 0),
        Egreso_Debito: Number(t.debit || 0)
      }));
      exportRowsToExcel(`consolidado_movimientos_${year}`, `Movimientos_${year}`, rowsAll);
    });
    container.querySelectorAll("[data-toggle-month]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = Number(btn.dataset.toggleMonth);
        state.txExpandedMonth = state.txExpandedMonth === m ? null : m;
        renderClientModule();
      });
    });
    const applyTxSearch = () => {
      state.txSearchQuery = (document.getElementById("txSearchInput")?.value || "").trim();
      renderClientModule();
    };
    document.getElementById("txSearchBtn")?.addEventListener("click", applyTxSearch);
    document.getElementById("txSearchInput")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); applyTxSearch(); }
    });
    container.querySelectorAll("[data-export-month]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = Number(btn.dataset.exportMonth);
        const mName = MONTHS[m - 1] || `MES_${m}`;
        const rowsM = yearTx
          .filter((t) => Number(String(t.tx_date || "").slice(5, 7)) === m)
          .map((t) => ({
            Fecha: t.tx_date || "",
            Mes: mName,
            Año: t.fiscal_year || year,
            Categoría: t.category || "",
            Rubro: t.rubric_group || t.account_label || "",
            Concepto: t.concept || "",
            Detalle: t.detail || "",
            Nro_Doc: t.doc_number || "",
            Ingreso_Credito: Number(t.credit || 0),
            Egreso_Debito: Number(t.debit || 0)
          }));
        exportRowsToExcel(`movimientos_${mName}_${year}`, `${mName}_${year}`, rowsM);
      });
    });

    document.getElementById("txForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const txDate = document.getElementById("txDate").value;
      const dt = new Date(`${txDate}T12:00:00`);
      const category = document.getElementById("txCat").value;
      const amount = parseFloat(document.getElementById("txAmount").value || "0");
      const docNumber = document.getElementById("txDoc").value.trim();
      const detailBase = document.getElementById("txDetail").value.trim();
      if (amount <= 0) { alert("Ingresa un monto mayor a 0."); return; }
      const { error } = await sb.from("condo_transactions").insert({
        workspace_id: state.activeWorkspaceId,
        created_by: state.user.id,
        tx_date: txDate,
        month_label: MONTHS[dt.getMonth()] || "ENERO",
        fiscal_year: Number(txDate.slice(0, 4)) || year,
        category,
        rubric_group: document.getElementById("txRubric").value.trim(),
        rubric_sub: document.getElementById("txSub").value.trim(),
        account_label: document.getElementById("txSub").value.trim(),
        concept: document.getElementById("txConcept").value.trim(),
        detail: docNumber ? `${detailBase} (Doc: ${docNumber})`.trim() : detailBase,
        doc_number: docNumber,
        debit: category === "GASTOS" ? amount : 0,
        credit: category === "INGRESOS" ? amount : 0
      });
      if (error) { alert(error.message); return; }
      await loadWorkspaceData();
      renderClientModule();
    });

    container.querySelectorAll("[data-approve-tx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!isGeneralAccountant()) {
          alert("Solo el Contador General puede aprobar o desbloquear asientos contables.");
          return;
        }
        const txId = btn.dataset.approveTx;
        const approvals = getTxApprovals();
        const current = approvals[txId]?.status === "APROBADO";
        const nextStatus = current ? "PENDIENTE" : "APROBADO";
        setTxApprovalStatus(txId, nextStatus, "Cambio de estado por Contador General");
        addAuditEntry(nextStatus === "APROBADO" ? "APROBAR_ASIENTO" : "BLOQUEAR_ASIENTO", "condo_transactions", `Asiento ${txId} -> ${nextStatus}`);
        renderClientModule();
      });
    });
    container.querySelectorAll("[data-del-tx]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!isGeneralAccountant()) {
          alert("Seguridad contable: los ingresos y gastos no pueden modificarse ni eliminarse sin autorización del Contador General.");
          return;
        }
        const txId = btn.dataset.delTx;
        const approvals = getTxApprovals();
        if (approvals[txId]?.status !== "APROBADO") {
          alert("Debes aprobar primero este asiento como Contador General antes de eliminarlo.");
          return;
        }
        const { error } = await sb.from("condo_transactions").delete().eq("id", txId).eq("workspace_id", state.activeWorkspaceId);
        if (error) { alert(error.message); return; }
        addAuditEntry("ELIMINAR_ASIENTO_APROBADO", "condo_transactions", `Eliminado asiento aprobado ${txId}`);
        await loadWorkspaceData();
        renderClientModule();
      });
    });
    return;
  }

  // 6. CARTERA (CxC) — CONSOLIDADO POR MESES Y POR UNIDAD CON DESGLOSE
  if (state.activeModule === "receivables") {
    const viewTab = state.cxcViewTab === "UNITS" ? "UNITS" : "MONTHS";
    const unitsPendingCount = fin.cxcRows.filter((r) => r.total > 0).length;

    container.innerHTML = `
      <div class="page-header">
        <h2>Cartera por Cobrar (CxC) · ${year}</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn ${viewTab === "MONTHS" ? "btn-primary" : "btn-dark"} btn-sm" id="cxcTabMonths">📅 Consolidado por Meses</button>
          <button type="button" class="btn ${viewTab === "UNITS" ? "btn-primary" : "btn-dark"} btn-sm" id="cxcTabUnits">🏢 Por Unidad / Propietario</button>
          <button type="button" class="btn btn-success btn-sm" id="exportCxcExcelBtn">⬇ Exportar CxC (${year})</button>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Monto Anual (x12)</div><div class="kpi-value">${fmtMoney(fin.totalAnnualFee)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Cobrado en el Año</div><div class="kpi-value" style="color:#15803d;">${fmtMoney(fin.totalPaidAlicuotas)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Cartera Pendiente (CxC)</div><div class="kpi-value" style="color:#b91c1c;">${fmtMoney(totalReceivables)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Unidades con Saldo</div><div class="kpi-value">${unitsPendingCount} / ${fin.cxcRows.length}</div></div>
      </div>

      ${viewTab === "MONTHS" ? `
      <div class="panel-box">
        <h3>Consolidado Mensual de Cartera (${year}) — clic en Desglose para ver unidades</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Mes</th><th class="num">Cuota Estimada</th><th class="num">Cobrado</th><th class="num">Pendiente</th><th>Unidades Pendientes</th><th>Desglose</th></tr></thead>
          <tbody>
            ${fin.monthlyPortfolio.map((mp) => {
              const isOpen = Number(state.cxcExpandedMonth) === mp.month_num;
              return `<tr>
                <td><strong>${mp.month_label}</strong></td>
                <td class="num">${fmtMoney(mp.dueSum)}</td>
                <td class="num" style="color:#15803d;font-weight:700;">${fmtMoney(mp.paidSum)}</td>
                <td class="num" style="color:${mp.pendingSum > 0 ? "#b91c1c" : "#15803d"};font-weight:700;">${fmtMoney(mp.pendingSum)}</td>
                <td>${mp.unitsPending}</td>
                <td><button type="button" class="btn btn-primary btn-sm" data-toggle-cxc-month="${mp.month_num}">${isOpen ? "Ocultar" : "Desglose"}</button></td>
              </tr>${isOpen ? `<tr class="exec-detail-row"><td colspan="6"><div class="exec-detail-box">
                <strong>Desglose de ${mp.month_label} ${year}</strong>
                <div class="table-wrap" style="margin-top:6px;"><table>
                  <thead><tr><th>Unidad</th><th>Propietario / Arrendatario</th><th class="num">Cuota</th><th class="num">Cobrado</th><th class="num">Pendiente</th><th>Alerta</th></tr></thead>
                  <tbody>${mp.details.map((d) => `<tr>
                    <td><strong>${d.unit_code}</strong></td>
                    <td>${d.owner_name}${d.tenant_name ? ` <small>(Arrend.: ${d.tenant_name})</small>` : ""}</td>
                    <td class="num">${fmtMoney(d.due)}</td>
                    <td class="num" style="color:#15803d;">${fmtMoney(d.paid)}</td>
                    <td class="num" style="color:${d.pending > 0 ? "#b91c1c" : "#15803d"};font-weight:700;">${fmtMoney(d.pending)}</td>
                    <td>${d.pending > 0 && d.owner_email ? `<button type="button" class="btn btn-dark btn-sm" data-alert-unit="${d.unit_code}" data-alert-email="${d.owner_email}" data-alert-owner="${d.owner_name}" data-alert-due="${d.pending}" data-alert-month="${mp.month_label}">✉ Avisar</button>` : "✓"}</td>
                  </tr>`).join("")}</tbody>
                </table></div>
              </div></td></tr>` : ""}`;
            }).join("")}
          </tbody>
        </table></div>
      </div>` : `
      <div class="panel-box">
        <h3>Desglose Anual por Unidad / Propietario (${year})</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Unidad</th><th>Propietario</th><th class="num">Monto Anual</th><th class="num">Pagado Año</th><th class="num">Saldo Pendiente</th><th>Desglose</th></tr></thead>
          <tbody>
            ${fin.cxcRows.map((r) => {
              const isOpen = state.cxcExpandedUnitId === r.unit_id;
              return `<tr>
                <td><strong>${r.unit_code}</strong></td>
                <td>${r.owner_name}${r.tenant_name ? `<br><small>Arrend.: ${r.tenant_name}</small>` : ""}</td>
                <td class="num">${fmtMoney(r.annual_fee)}</td>
                <td class="num" style="color:#15803d;font-weight:700;">${fmtMoney(r.paid_year)}</td>
                <td class="num" style="color:${r.total > 0 ? "#b91c1c" : "#15803d"};font-weight:700;">${fmtMoney(r.total)}</td>
                <td><button type="button" class="btn btn-primary btn-sm" data-toggle-cxc-unit="${r.unit_id}">${isOpen ? "Ocultar" : "Desglose"}</button></td>
              </tr>${isOpen ? `<tr class="exec-detail-row"><td colspan="6"><div class="exec-detail-box">
                <div class="table-wrap"><table>
                  <thead><tr><th>Mes</th><th class="num">Cuota</th><th class="num">Pagado</th><th class="num">Pendiente</th><th>Pagador / Ref.</th></tr></thead>
                  <tbody>${r.monthBreakdown.map((mb) => `<tr>
                    <td>${mb.month_label}</td>
                    <td class="num">${fmtMoney(mb.due)}</td>
                    <td class="num" style="color:#15803d;">${fmtMoney(mb.paid)}</td>
                    <td class="num" style="color:${mb.pending > 0 ? "#b91c1c" : "#15803d"};">${fmtMoney(mb.pending)}</td>
                    <td>${mb.payer} · ${mb.ref}</td>
                  </tr>`).join("")}</tbody>
                </table></div>
              </div></td></tr>` : ""}`;
            }).join("")}
          </tbody>
        </table></div>
      </div>`}`;

    document.getElementById("cxcTabMonths")?.addEventListener("click", () => { state.cxcViewTab = "MONTHS"; renderClientModule(); });
    document.getElementById("cxcTabUnits")?.addEventListener("click", () => { state.cxcViewTab = "UNITS"; renderClientModule(); });
    container.querySelectorAll("[data-toggle-cxc-month]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const m = Number(btn.dataset.toggleCxcMonth);
        state.cxcExpandedMonth = state.cxcExpandedMonth === m ? null : m;
        renderClientModule();
      });
    });
    container.querySelectorAll("[data-toggle-cxc-unit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.toggleCxcUnit;
        state.cxcExpandedUnitId = state.cxcExpandedUnitId === id ? null : id;
        renderClientModule();
      });
    });
    container.querySelectorAll("[data-alert-unit]").forEach((btn) => {
      btn.addEventListener("click", () => {
        sendMorosidadEmailAlert({
          unit_code: btn.dataset.alertUnit,
          owner_email: btn.dataset.alertEmail,
          owner_name: btn.dataset.alertOwner,
          balance_due: Number(btn.dataset.alertDue || 0)
        }, btn.dataset.alertMonth);
      });
    });
    document.getElementById("exportCxcExcelBtn")?.addEventListener("click", () => {
      exportRowsToExcel(`cartera_cxc_${year}`, `CxC_${year}`, fin.cxcRows.map((r) => ({
        Unidad: r.unit_code, Propietario: r.owner_name, Arrendatario: r.tenant_name || "",
        Cuota_Mensual: r.monthly_fee, Monto_Anual: r.annual_fee, Pagado_Anio: r.paid_year,
        Saldo_Pendiente_CxC: r.total
      })));
    });
    return;
  }

  // 7. CUENTAS POR PAGAR (CxP)
  if (state.activeModule === "payables") {
    container.innerHTML = `
      <div class="page-header"><h2>Cuentas por Pagar (CxP) · ${year}</h2></div>
      <div class="panel-box">
        <form id="cxpForm" class="form-grid">
          <label>Fecha <input type="date" id="cxpDate" required value="${year}-01-15" /></label>
          <label>Proveedor / Empleado <input type="text" id="cxpVendor" required placeholder="Ej. Empresa Eléctrica" /></label>
          <label>Rubro <input type="text" id="cxpRubro" required placeholder="Ej. Energía Eléctrica" /></label>
          <label>Nro. Factura <input type="text" id="cxpInv" placeholder="001-002-000123" /></label>
          <label>Detalle <input type="text" id="cxpDetail" placeholder="Descripción" /></label>
          <label>Valor ($) <input type="number" step="0.01" id="cxpAmount" required value="0.00" /></label>
          <button type="submit" class="btn btn-success">Registrar CxP</button>
        </form>
      </div>
      <div class="panel-box">
        <div class="table-wrap"><table>
          <thead><tr><th>Fecha</th><th>Proveedor</th><th>Rubro</th><th>Factura</th><th>Detalle</th><th>Estado</th><th class="num">Valor</th><th>Acción</th></tr></thead>
          <tbody>
            ${yearPayables.map((p) => `<tr>
              <td>${p.tx_date}</td><td><strong>${p.vendor}</strong></td><td>${p.rubro}</td><td>${p.invoice_no || "-"}</td><td>${p.detail || "-"}</td>
              <td>${p.status}</td><td class="num">${fmtMoney(p.amount)}</td>
              <td>${p.status !== "pagada" ? `<button type="button" class="btn btn-primary btn-sm" data-pay-cxp="${p.id}">Marcar Pagada</button> <button type="button" class="btn btn-dark btn-sm" data-anular-cxp="${p.id}">Anular</button>` : `✓ <button type="button" class="btn btn-dark btn-sm" data-anular-pago="${p.id}">Anular pago</button>`}</td>
            </tr>`).join("") || `<tr><td colspan="8">Sin cuentas por pagar en ${year}.</td></tr>`}
            <tr><td colspan="6"><strong>Total Pendiente</strong></td><td class="num"><strong>${fmtMoney(totalPayables)}</strong></td><td></td></tr>
          </tbody>
        </table></div>
      </div>`;

    document.getElementById("cxpForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!document.getElementById("cxpDate").value.startsWith(`${year}-`)) { alert(`La fecha debe ser de ${year}.`); return; }
      if (!(parseFloat(document.getElementById("cxpAmount").value) > 0)) { alert("El valor debe ser mayor a 0."); return; }
      const { error } = await sb.from("condo_payables").insert({
        workspace_id: state.activeWorkspaceId,
        fiscal_year: year,
        tx_date: document.getElementById("cxpDate").value,
        vendor: document.getElementById("cxpVendor").value.trim(),
        rubro: document.getElementById("cxpRubro").value.trim(),
        invoice_no: document.getElementById("cxpInv").value.trim(),
        detail: document.getElementById("cxpDetail").value.trim(),
        amount: parseFloat(document.getElementById("cxpAmount").value || "0"),
        status: "pendiente"
      });
      if (error) { alert(error.message); return; }
      await loadWorkspaceData();
      renderClientModule();
    });

    container.querySelectorAll("[data-anular-cxp]").forEach((btn) => (btn.onclick = () => anular(btn, "cxp", btn.dataset.anularCxp)));
    container.querySelectorAll("[data-pay-cxp]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const p = state.payables.find((x) => String(x.id) === btn.dataset.payCxp);
        if (!p || btn.disabled) return;
        const f = await pedirFecha(year, `Fecha del pago a ${p.vendor}`);
        if (!f) return;
        const cajas = fin.yearCash.map((c) => c.name);
        const cuenta = cajas.length > 1 ? await nxElegir("¿De qué cuenta sale el pago?", cajas) : cajas[0] || "";
        if (cuenta === null) return;
        btn.disabled = true;
        const eg = await sb.from("condo_transactions").insert({
          workspace_id: state.activeWorkspaceId, created_by: state.user.id, tx_date: f, month_label: MONTHS[Number(f.slice(5, 7)) - 1],
          fiscal_year: year, category: "GASTOS", rubric_group: p.rubro || "Cuentas por pagar", rubric_sub: "Pago CxP",
          cuenta_caja: cuenta, account_label: cuenta || "Banco", concept: `PAGO ${p.vendor || ""}`, detail: p.detail || "", doc_number: p.invoice_no || "", debit: Number(p.amount), credit: 0, gasto_id: p.gasto_id || null
        });
        if (eg.error) { btn.disabled = false; alert(eg.error.message); return; }
        const { error } = await sb.from("condo_payables").update({ status: "pagada" }).eq("id", btn.dataset.payCxp).eq("workspace_id", state.activeWorkspaceId);
        if (error) { alert(error.message); return; }
        await loadWorkspaceData();
        renderClientModule();
      });
    });
    container.querySelectorAll("[data-anular-pago]").forEach((btn) => (btn.onclick = () => {
      const p = state.payables.find((x) => String(x.id) === btn.dataset.anularPago);
      const pago = p && state.transactions.find((t) => t.rubric_sub === "Pago CxP" && Number(t.fiscal_year) === year
        && Number(t.debit) === Number(p.amount) && String(t.doc_number || "") === String(p.invoice_no || "") && String(t.concept || "").includes(p.vendor || ""));
      if (!pago) { alert("No se encontró el movimiento de ese pago."); return; }
      anular(btn, "movimiento", String(pago.id));
    }));
    return;
  }

  // 8. CUADRE DE BANCO
  if (state.activeModule === "reconciliation") {
    const stmtVal = state.bankStatementEnding !== null ? Number(state.bankStatementEnding) : currentBankBalance;
    const diff = stmtVal - currentBankBalance;
    container.innerHTML = `
      <div class="page-header"><h2>Cuadre / Conciliación de Banco · ${year}</h2></div>
      <div class="panel-box">
        <div class="form-grid">
          <label>Saldo Final según Estado de Cuenta Bancario ($)
            <input type="number" step="0.01" id="stmtInput" value="${stmtVal.toFixed(2)}" />
          </label>
          <button type="button" class="btn btn-primary" id="calcReconBtn">Calcular Diferencia</button>
        </div>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Saldo Inicial</div><div class="kpi-value">${fmtMoney(cashOpening)}</div></div>
        <div class="kpi-card"><div class="kpi-label">(+) Ingresos</div><div class="kpi-value">${fmtMoney(totalCredits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">(-) Egresos</div><div class="kpi-value">${fmtMoney(totalDebits)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Saldo en Libros</div><div class="kpi-value">${fmtMoney(currentBankBalance)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Diferencia (Extracto - Libros)</div><div class="kpi-value" style="color:${Math.abs(diff) < 0.01 ? "#15803d" : "#b91c1c"}">${fmtMoney(diff)}</div></div>
      </div>`;

    document.getElementById("calcReconBtn")?.addEventListener("click", () => {
      state.bankStatementEnding = parseFloat(document.getElementById("stmtInput").value || "0");
      renderClientModule();
    });
    return;
  }

  // 9. BALANCE Y REPORTES
  if (state.activeModule === "reports") {
    const ingMap = groupByRubric(yearTx, "INGRESOS");
    const egrMap = groupByRubric(yearTx, "GASTOS");
    const projectedExact = currentBankBalance + totalReceivables - totalPayables;

    const renderGroupRows = (map) => Array.from(map.entries()).map(([grp, g]) => `
      <tr><td><strong>${grp}</strong></td><td class="num"><strong>${fmtMoney(g.total)}</strong></td><td class="num"><strong>${fmtMoney(g.total)}</strong></td></tr>
      ${Array.from(g.subs.entries()).map(([sub, val]) => `<tr><td style="padding-left:24px;">· ${sub}</td><td class="num">${fmtMoney(val)}</td><td class="num">${fmtMoney(val)}</td></tr>`).join("")}
    `).join("") || `<tr><td colspan="3">Sin registros en ${year}.</td></tr>`;

    container.innerHTML = `
      <div class="page-header">
        <h2>Reportes Contables · ${displayCondoName} (${year})</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-success" id="closeYearFullBtn">🔒 Cerrar ${year} y Crear Base ${year + 1}</button>
          <button type="button" class="btn btn-dark" onclick="window.print()">🖨️ Imprimir / PDF</button>
        </div>
      </div>
      ${condoProfile.ruc || condoProfile.direccion || condoProfile.telefono ? `
      <div class="panel-box" style="font-size:13px;">
        <strong>${displayCondoName}</strong>
        ${condoProfile.ruc ? ` · RUC: ${condoProfile.ruc}` : ""}
        ${condoProfile.telefono ? ` · Tel: ${condoProfile.telefono}` : ""}
        ${condoProfile.correo ? ` · ${condoProfile.correo}` : ""}
        ${condoProfile.direccion ? `<br>${condoProfile.direccion}` : ""}
      </div>` : ""}

      <div class="panel-box">
        <h3>Reporte de Ingresos y Egresos (${year})</h3>
        <div class="table-wrap"><table><thead><tr><th>Tipo Rubro</th><th class="num">Período ${year}</th><th class="num">Total</th></tr></thead><tbody>
          <tr><td colspan="3"><strong>INGRESOS</strong></td></tr>
          ${renderGroupRows(ingMap)}
          <tr><td><strong>TOTAL INGRESOS</strong></td><td class="num"><strong>${fmtMoney(totalCredits)}</strong></td><td class="num"><strong>${fmtMoney(totalCredits)}</strong></td></tr>
          <tr><td colspan="3"><strong>EGRESOS</strong></td></tr>
          ${renderGroupRows(egrMap)}
          <tr><td><strong>TOTAL EGRESOS</strong></td><td class="num"><strong>${fmtMoney(totalDebits)}</strong></td><td class="num"><strong>${fmtMoney(totalDebits)}</strong></td></tr>
        </tbody></table></div>
      </div>

      <div class="panel-box">
        <h3>Resumen del Informe Económico y Cajas (${year})</h3>
        <table><tbody>
          <tr><td>Saldo inicial</td><td class="num"><strong>${fmtMoney(cashOpening)}</strong></td></tr>
          <tr><td>(+) Total Ingresos</td><td class="num">${fmtMoney(totalCredits)}</td></tr>
          <tr><td>(-) Total Egresos</td><td class="num">${fmtMoney(totalDebits)}</td></tr>
          <tr><td><strong>Saldo final / Disponible</strong></td><td class="num"><strong>${fmtMoney(currentBankBalance)}</strong></td></tr>
          <tr><td>Cuentas por cobrar (CxC)</td><td class="num">${fmtMoney(totalReceivables)}</td></tr>
          <tr><td>Cuentas por pagar (CxP)</td><td class="num">${fmtMoney(totalPayables)}</td></tr>
          <tr><td><strong>SALDO PROYECTADO (Banco + CxC - CxP)</strong></td><td class="num"><strong>${fmtMoney(projectedExact)}</strong></td></tr>
        </tbody></table>
      </div>

      <div class="panel-box">
        <h3>Cuentas por Cobrar Desglosadas (${year})</h3>
        <div class="table-wrap"><table><thead><tr><th>Unidad</th><th class="num">Cuota Extra Combustible</th><th class="num">Expensa Mensual</th><th class="num">Multas</th><th class="num">Total General</th></tr></thead><tbody>
          ${cxcRows.map((r) => `<tr><td>${r.unit_code}</td><td class="num">${fmtMoney(r.fuel)}</td><td class="num">${fmtMoney(r.monthly)}</td><td class="num">${fmtMoney(r.late)}</td><td class="num"><strong>${fmtMoney(r.total)}</strong></td></tr>`).join("")}
          <tr><td><strong>Total general</strong></td><td class="num"><strong>${fmtMoney(cxcRows.reduce((a,r)=>a+r.fuel,0))}</strong></td><td class="num"><strong>${fmtMoney(cxcRows.reduce((a,r)=>a+r.monthly,0))}</strong></td><td class="num"><strong>${fmtMoney(cxcRows.reduce((a,r)=>a+r.late,0))}</strong></td><td class="num"><strong>${fmtMoney(totalReceivables)}</strong></td></tr>
        </tbody></table></div>
      </div>

      <div class="panel-box">
        <h3>Cuentas por Pagar Pendientes (${year})</h3>
        <div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Proveedor / Empleado</th><th>Rubro</th><th>Nro. Factura</th><th>Detalle</th><th class="num">Valor</th></tr></thead><tbody>
          ${fin.pendingPayables.map((p) => `<tr><td>${p.tx_date}</td><td>${p.vendor}</td><td>${p.rubro}</td><td>${p.invoice_no || ""}</td><td>${p.detail || ""}</td><td class="num">${fmtMoney(p.amount)}</td></tr>`).join("")}
          <tr><td colspan="5"><strong>Total</strong></td><td class="num"><strong>${fmtMoney(totalPayables)}</strong></td></tr>
        </tbody></table></div>
      </div>`;

    document.getElementById("closeYearFullBtn")?.addEventListener("click", closeCurrentFiscalYearFull);
    return;
  }

  // 10. IMPORTAR MATRICES
  if (state.activeModule === "importMatrices") {
    const prev = state.importPreview;
    const lockInfo = state.importLockInfo;
    const isLocked = Boolean(lockInfo?.alreadyLoaded && !state.importReplaceConfirmed);
    const canReplace = isGeneralAccountant();
    const lockBannerHtml = lockInfo?.alreadyLoaded
      ? `<div class="status-msg status-err" style="margin-top:10px;background:#fffbeb;color:#92400e;border-color:#d97706;">
          <strong>Matriz ya cargada — recarga bloqueada.</strong><br>
          Archivo previo: <code>${lockInfo.batch?.file_name || state.importFileName}</code>
          (${Number(lockInfo.batch?.row_count || 0)} filas) · Fecha: ${lockInfo.batch?.created_at ? new Date(lockInfo.batch.created_at).toLocaleString("es-EC") : "previa"}
          ${lockInfo.batch?.uploaded_by ? ` · Usuario: ${lockInfo.batch.uploaded_by}` : ""}
          ${
            canReplace
              ? `<br><label style="display:inline-flex;gap:8px;align-items:center;margin-top:8px;cursor:pointer;">
                   <input type="checkbox" id="chkUnlockReplaceImport" ${state.importReplaceConfirmed ? "checked" : ""} />
                   <span>Desbloquear únicamente para reemplazar el lote anterior (queda registrado en auditoría)</span>
                 </label>`
              : `<br><small>Solo el Contador General puede desbloquear el reemplazo de un lote ya cargado.</small>`
          }
        </div>`
      : "";

    container.innerHTML = `
      <div class="page-header"><h2>Importar Matrices Contables (CSV / XLSX)</h2></div>
      <div class="panel-box">
        <div class="form-grid">
          <label>Matriz <select id="importTypeSelect">
            <option value="alicuotas_matrix" ${state.importType === "alicuotas_matrix" ? "selected" : ""}>Alícuotas Mensuales (Enero a Diciembre)</option>
            <option value="transactions" ${state.importType === "transactions" ? "selected" : ""}>Ingresos / Gastos / Movimientos</option>
            <option value="units" ${state.importType === "units" ? "selected" : ""}>Unidades, Correos y Cartera (CxC)</option>
          </select></label>
          <label>Año <select id="importYearSelect">${FISCAL_YEARS.map((y) => `<option value="${y}" ${Number(state.importYear)===y?"selected":""}>${y}</option>`).join("")}</select></label>
          <label>Archivo CSV/XLSX
            <input type="file" id="importFileInput" accept=".csv,.txt,.xlsx,.xls" />
            <span id="importFileBadge" class="file-badge">${state.importFileName ? `Archivo: ${state.importFileName}` : "Sin archivo cargado"}</span>
          </label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" id="validateImportBtn">Validar</button>
            <button type="button" class="btn btn-dark" id="downloadMatrixTemplateBtn">⬇ Plantilla Ene-Dic</button>
          </div>
        </div>
        <textarea id="importCsvText" rows="6" style="width:100%;margin-top:12px;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font-family:monospace;"></textarea>
        ${lockBannerHtml}
        ${state.importLastSavedSummary ? `<div class="status-msg" style="margin-top:10px;">${state.importLastSavedSummary}</div>` : ""}
      </div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Válidas</div><div class="kpi-value">${prev.valid.length}</div></div>
        <div class="kpi-card"><div class="kpi-label">Errores</div><div class="kpi-value">${prev.errors.length}</div></div>
        <div class="kpi-card"><div class="kpi-label">Débitos</div><div class="kpi-value">${fmtMoney(prev.totalDebit)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Créditos</div><div class="kpi-value">${fmtMoney(prev.totalCredit)}</div></div>
      </div>
      ${prev.errors.length ? `<div class="status-msg status-err" style="margin-bottom:12px;"><strong>Errores detectados:</strong><br>${prev.errors.slice(0, 12).join("<br>")}</div>` : ""}
      ${prev.valid.length && state.importType === "alicuotas_matrix" ? `
      <div class="panel-box">
        <h3>Vista previa por Unidad (Enero a Diciembre)</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Unidad</th><th>Copropietario</th><th>Meses detectados</th><th class="num">Total Pagado Año</th></tr></thead>
          <tbody>
            ${prev.valid.slice(0, 25).map((r) => `<tr>
              <td><strong>${r.unit_code}</strong></td>
              <td>${r.owner_name}</td>
              <td>${r.months.map((m) => `${m.month_label.slice(0,3)}: ${fmtMoney(m.amount_paid)}`).join(" · ")}</td>
              <td class="num"><strong>${fmtMoney(r.paid_sum)}</strong></td>
            </tr>`).join("")}
          </tbody>
        </table></div>
      </div>` : ""}
      <button type="button" class="btn btn-success" id="commitImportBtn" ${(prev.valid.length && !isLocked) ? "" : "disabled"}>${isLocked ? "🔒 Matriz ya cargada (Bloqueado)" : "Guardar en Supabase"}</button>`;

    document.getElementById("chkUnlockReplaceImport")?.addEventListener("change", (e) => {
      state.importReplaceConfirmed = Boolean(e.target.checked);
      renderClientModule();
    });
    document.getElementById("importTypeSelect")?.addEventListener("change", async (e) => {
      state.importType = e.target.value;
      state.importPreview = { valid: [], errors: [], totalDebit: 0, totalCredit: 0 };
      state.importReplaceConfirmed = false;
      const txt = document.getElementById("importCsvText")?.value || "";
      state.importLockInfo = state.importFileName
        ? await checkImportDuplicateLock(state.importFileName, txt, state.importType, state.importYear)
        : null;
      renderClientModule();
    });
    document.getElementById("importYearSelect")?.addEventListener("change", async (e) => {
      state.importYear = Number(e.target.value);
      state.importPreview = { valid: [], errors: [], totalDebit: 0, totalCredit: 0 };
      state.importReplaceConfirmed = false;
      const txt = document.getElementById("importCsvText")?.value || "";
      state.importLockInfo = state.importFileName
        ? await checkImportDuplicateLock(state.importFileName, txt, state.importType, state.importYear)
        : null;
      renderClientModule();
    });
    document.getElementById("importFileInput")?.addEventListener("change", async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      state.importFileName = f.name;
      state.importReplaceConfirmed = false;
      state.importPreview = { valid: [], errors: [], totalDebit: 0, totalCredit: 0 };
      let contentText = "";
      if (/\.xlsx?$/i.test(f.name) && window.XLSX) {
        const buf = await f.arrayBuffer();
        const wb = window.XLSX.read(buf, { type: "array" });
        contentText = wb.SheetNames.map((s) => window.XLSX.utils.sheet_to_csv(wb.Sheets[s])).join("\n");
      } else {
        contentText = await f.text();
      }
      state.importLockInfo = await checkImportDuplicateLock(f.name, contentText, state.importType, state.importYear);
      state.importFileHash = state.importLockInfo.fileHash;
      state.importPreview = validateAndBuildImportPreview(contentText, state.importType, state.importYear);
      renderClientModule();
      const ta = document.getElementById("importCsvText");
      if (ta) ta.value = contentText;
    });
    document.getElementById("validateImportBtn")?.addEventListener("click", async () => {
      const text = document.getElementById("importCsvText")?.value || "";
      state.importLockInfo = state.importFileName
        ? await checkImportDuplicateLock(state.importFileName, text, state.importType, state.importYear)
        : null;
      state.importFileHash = state.importLockInfo?.fileHash || "";
      state.importPreview = validateAndBuildImportPreview(text, state.importType, state.importYear);
      renderClientModule();
    });
    document.getElementById("downloadMatrixTemplateBtn")?.addEventListener("click", () => {
      downloadAlicuotasMatrixTemplate(state.importYear || state.fiscalYear);
    });
    document.getElementById("commitImportBtn")?.addEventListener("click", async () => {
      if (!state.importPreview.valid.length) return;
      const text = document.getElementById("importCsvText")?.value || "";
      const freshLock = await checkImportDuplicateLock(state.importFileName, text, state.importType, state.importYear);
      if (freshLock.alreadyLoaded && !state.importReplaceConfirmed) {
        state.importLockInfo = freshLock;
        renderClientModule();
        alert("Esta matriz ya fue cargada para este año y no se permite volver a cargarla.");
        return;
      }
      if (freshLock.alreadyLoaded && state.importType !== "units" && /transactions|alicuotas_matrix/.test(state.importType)) {
        alert("Esta matriz ya fue cargada. Volver a cargarla duplicaría los valores: primero anula los movimientos anteriores en Ingresos y Egresos.");
        return;
      }
      const countSaved = state.importPreview.valid.length;
      const debSaved = state.importPreview.totalDebit;
      const credSaved = state.importPreview.totalCredit;
      if (state.importType === "transactions") {
        const { error } = await sb.from("condo_transactions").insert(state.importPreview.valid);
        if (error) { alert(error.message); return; }
      } else if (state.importType === "alicuotas_matrix") {
        let monthsSaved = 0;
        const txToInsert = [];
        for (const r of state.importPreview.valid) {
          let unit = state.units.find((u) => u.unit_code.toUpperCase() === r.unit_code.toUpperCase());
          if (!unit) {
            const { data, error } = await sb.from("condo_units").insert({
              workspace_id: state.activeWorkspaceId, unit_code: r.unit_code, owner_name: r.owner_name, owner_email: r.owner_email
            }).select().single();
            if (error) { alert(error.message); return; }
            unit = data;
          }
          await sb.from("condo_unit_years").upsert({
            workspace_id: state.activeWorkspaceId, unit_id: unit.id, fiscal_year: r.fiscal_year,
            monthly_fee: r.monthly_fee, active: true
          }, { onConflict: "workspace_id,unit_id,fiscal_year" });

          for (const m of r.months) {
            const { error: pErr } = await sb.from("condo_alicuota_payments").upsert({
              workspace_id: state.activeWorkspaceId,
              unit_id: unit.id,
              fiscal_year: r.fiscal_year,
              month_num: m.month_num,
              amount_due: m.amount_due,
              amount_paid: m.amount_paid,
              payment_method: m.payment_method,
              reference_number: m.reference_number,
              paid_date: `${r.fiscal_year}-${String(m.month_num).padStart(2, "0")}-10`,
              notes: `Importado matriz ${r.fiscal_year} (${m.month_label})`
            }, { onConflict: "workspace_id,unit_id,fiscal_year,month_num" });
            if (pErr) { alert(pErr.message); return; }
            monthsSaved++;

            if (Number(m.amount_paid) > 0) {
              txToInsert.push({
                workspace_id: state.activeWorkspaceId,
                created_by: state.user.id,
                tx_date: `${r.fiscal_year}-${String(m.month_num).padStart(2, "0")}-10`,
                month_label: m.month_label,
                fiscal_year: r.fiscal_year,
                category: "INGRESOS",
                concept: `ALICUOTA ${m.month_label} (${m.payment_method.toUpperCase()}) · DOC ${m.reference_number}`,
                detail: `${r.unit_code}_${r.owner_name} DOC ${m.reference_number}`,
                account_label: "Alicuotas Condominio",
                rubric_group: "1. Ingresos Ordinarios",
                rubric_sub: "1.1. Expensa Mensual",
                payment_method: m.payment_method,
                doc_number: m.reference_number,
                debit: 0,
                credit: Number(m.amount_paid)
              });
            }
          }
        }
        if (txToInsert.length) {
          const { error: txErr } = await sb.from("condo_transactions").insert(txToInsert);
          if (txErr) { alert(txErr.message); return; }
        }
        addAuditEntry("IMPORTAR_MATRIZ_MESES", "condo_alicuota_payments", `${countSaved} unidades · ${monthsSaved} meses guardados`);
      } else {
        for (const r of state.importPreview.valid) {
          let unit = state.units.find((u) => u.unit_code.toUpperCase() === r.unit_code.toUpperCase());
          if (!unit) {
            const { data, error } = await sb.from("condo_units").insert({
              workspace_id: state.activeWorkspaceId, unit_code: r.unit_code, owner_name: r.owner_name, owner_email: r.owner_email
            }).select().single();
            if (error) { alert(error.message); return; }
            unit = data;
          }
          const { error: uyErr } = await sb.from("condo_unit_years").upsert({
            workspace_id: state.activeWorkspaceId, unit_id: unit.id, fiscal_year: r.fiscal_year,
            monthly_fee: r.monthly_fee, opening_receivable: r.monthly_fee_due,
            fuel_fee_due: r.fuel_fee_due, monthly_fee_due: r.monthly_fee_due, late_fee_due: r.late_fee_due, active: true
          }, { onConflict: "workspace_id,unit_id,fiscal_year" });
          if (uyErr) { alert(uyErr.message); return; }
        }
      }

      const batchRecord = {
        id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
        condo_id: String(state.activeWorkspaceId),
        fiscal_year: Number(state.importYear),
        matrix_type: state.importType,
        file_name: state.importFileName || "matriz.csv",
        file_hash: freshLock.fileHash || (await computeTextSha256(text)),
        row_count: countSaved,
        status: "completed",
        uploaded_by: state.user?.email || state.user?.id || "",
        created_at: new Date().toISOString(),
        replaceExisting: Boolean(state.importReplaceConfirmed)
      };
      saveLocalImportBatch(batchRecord);
      try {
        if (state.importReplaceConfirmed) {
          await sb
            .from("condo_import_batches")
            .update({ status: "replaced" })
            .eq("condo_id", String(state.activeWorkspaceId))
            .eq("fiscal_year", Number(state.importYear))
            .eq("matrix_type", state.importType)
            .eq("status", "completed");
        }
        await sb.from("condo_import_batches").insert({
          condo_id: batchRecord.condo_id,
          fiscal_year: batchRecord.fiscal_year,
          matrix_type: batchRecord.matrix_type,
          file_name: batchRecord.file_name,
          file_hash: batchRecord.file_hash,
          row_count: batchRecord.row_count,
          status: "completed",
          uploaded_by: batchRecord.uploaded_by
        });
      } catch (_) {}

      addAuditEntry(
        state.importReplaceConfirmed ? "REEMPLAZAR_MATRIZ" : "IMPORTAR_MATRIZ",
        "condo_import_batches",
        `${batchRecord.file_name} (${state.importType} · ${state.importYear} · ${countSaved} filas)`
      );

      state.importLastSavedSummary = `Último lote guardado (${state.importFileName || "CSV"}): ${countSaved} filas · Débitos ${fmtMoney(debSaved)} · Créditos ${fmtMoney(credSaved)}.`;
      state.importLockInfo = { alreadyLoaded: true, batch: batchRecord, fileHash: batchRecord.file_hash };
      state.importReplaceConfirmed = false;
      state.importPreview = { valid: [], errors: [], totalDebit: 0, totalCredit: 0 };
      await loadWorkspaceData();
      renderClientModule();
      alert("Matriz importada y cuadrada en Supabase.");
    });
    return;
  }

  // 12. AUDITORÍA (REGISTROS CONTABLES Y CAMBIOS DE ADMINISTRACIÓN)
  if (state.activeModule === "auditLog") {
    const logs = getAuditLog();
    container.innerHTML = `
      <div class="page-header">
        <h2>Auditoría · ${displayCondoName} (${year})</h2>
        <button type="button" class="btn btn-dark btn-sm" onclick="window.print()">🖨️ Imprimir Auditoría</button>
      </div>
      <div class="panel-box">
        <h3>Historial de cambios administrativos y contables</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Fecha / Hora</th><th>Usuario</th><th>Acción</th><th>Módulo</th><th>Detalle</th></tr></thead>
          <tbody>
            ${logs.map((l) => `<tr>
              <td>${new Date(l.at).toLocaleString()}</td>
              <td>${l.user_email}</td>
              <td><strong>${l.action}</strong></td>
              <td>${l.entity}</td>
              <td>${l.detail}</td>
            </tr>`).join("") || `<tr><td colspan="5">Sin cambios registrados aún en este navegador.</td></tr>`}
          </tbody>
        </table></div>
      </div>
      <div class="panel-box">
        <h3>Registros Contables del Año ${year} (Solo consulta para auditoría)</h3>
        <div class="table-wrap"><table>
          <thead><tr><th>Fecha</th><th>Categoría</th><th>Rubro</th><th>Concepto / Detalle</th><th>Doc</th><th class="num">Débito</th><th class="num">Crédito</th></tr></thead>
          <tbody>
            ${yearTx.map((t) => `<tr>
              <td>${t.tx_date}</td>
              <td>${t.category}</td>
              <td>${t.rubric_group || t.account_label || "-"}</td>
              <td><strong>${t.concept || ""}</strong><br><small style="color:#64748b">${t.detail || ""}</small></td>
              <td>${t.doc_number || "-"}</td>
              <td class="num">${fmtMoney(t.debit)}</td>
              <td class="num">${fmtMoney(t.credit)}</td>
            </tr>`).join("") || `<tr><td colspan="7">Sin movimientos contables en ${year}.</td></tr>`}
          </tbody>
        </table></div>
      </div>`;
    return;
  }

  // 11. MI CUENTA / DATOS DEL CONDOMINIO
  if (state.activeModule === "myAccount") {
    const p = condoProfile;
    container.innerHTML = `
      <div class="page-header"><h2>Mi Cuenta · Datos del Condominio</h2></div>
      <div class="panel-box">
        <form id="myAccountForm" class="form-grid">
          <label>Razón Social / Nombre <input type="text" id="accRazon" value="${p.razon_social || ws?.name || ""}" required /></label>
          <label>RUC <input type="text" id="accRuc" value="${p.ruc || ""}" placeholder="1790000000001" /></label>
          <label>Teléfono(s) <input type="text" id="accTel" value="${p.telefono || ""}" placeholder="02-000-0000 / 099..." /></label>
          <label>Correo Electrónico <input type="email" id="accEmail" value="${p.correo || state.user?.email || ""}" /></label>
          <label>Administrador / Representante <input type="text" id="accAdmin" value="${p.administrador || ""}" /></label>
          <label>Dirección <input type="text" id="accDir" value="${p.direccion || ""}" placeholder="Av. / Calle / Quito" /></label>
          <label>¿El condominio es agente de retención? <select id="accRetiene"><option value="NO">No</option><option value="SI" ${p.agente_retencion ? "selected" : ""}>Sí, consta en su RUC</option></select></label>
          <button type="submit" class="btn btn-success">Guardar Datos</button>
        </form>
        <p style="margin-top:12px;font-size:12px;color:#64748b;">Estos datos se muestran automáticamente en el encabezado de <strong>Balance y Reportes</strong>.</p>
      </div>`;

    document.getElementById("myAccountForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const updatedProfile = {
        razon_social: document.getElementById("accRazon").value.trim(),
        ruc: document.getElementById("accRuc").value.trim(),
        telefono: document.getElementById("accTel").value.trim(),
        correo: document.getElementById("accEmail").value.trim(),
        administrador: document.getElementById("accAdmin").value.trim(),
        direccion: document.getElementById("accDir").value.trim(),
        agente_retencion: document.getElementById("accRetiene").value === "SI"
      };
      const guardado = await sb.rpc("nx_guardar_perfil", { p_ws: state.activeWorkspaceId, p_perfil: updatedProfile });
      if (guardado.error) { alert("No se guardó: " + guardado.error.message); return; }
      if (ws) ws.perfil = updatedProfile;
      saveLocalCondoProfile(updatedProfile);
      addAuditEntry("ACTUALIZAR_PERFIL", "condo_profile", `Razón social: ${updatedProfile.razon_social} | RUC: ${updatedProfile.ruc} | Admin: ${updatedProfile.administrador}`);
      alert("Datos del condominio guardados y registrados en auditoría.");
      renderClientModule();
    });
    return;
  }
}

async function pedirFecha(year, titulo) {
  const f = await nxPedir(`${titulo} (año ${year})`, "date");
  if (f === null) return null;
  if (!f.startsWith(`${year}-`)) { alert(`La fecha debe ser de ${year}. Si el pago es de otro año, cámbiate a ese año arriba.`); return null; }
  return f;
}

async function subirComprobante(campo, fecha) {
  const archivo = document.getElementById(campo)?.files?.[0];
  if (!archivo) return "";
  if (!["application/pdf", "image/jpeg", "image/png"].includes(archivo.type) || archivo.size > 5 * 1024 * 1024) {
    alert("El comprobante debe ser PDF, JPG o PNG y pesar máximo 5 MB.");
    return null;
  }
  const boton = document.getElementById(campo).form.querySelector('button[type="submit"]');
  boton.disabled = true;
  const nombre = archivo.name.normalize("NFD").replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80);
  const ruta = `${state.activeWorkspaceId}/${String(fecha).slice(0, 4)}/${Date.now()}-${nombre}`;
  const { error } = await sb.storage.from("comprobantes").upload(ruta, archivo);
  boton.disabled = false;
  if (error) { alert(`No se pudo subir el comprobante, así que no se guardó el registro: ${error.message}`); return null; }
  return ruta;
}

function botonVer(r) {
  const ruta = r.comprobante_adjunto || r.archivo_respaldo;
  return ruta ? ` <button type="button" class="btn btn-primary btn-sm" data-ver="${ruta}">Ver</button>` : "";
}

async function verComprobante(ruta) {
  const ventana = window.open("", "_blank");
  if (!ventana) { alert("Permite las ventanas emergentes para ver el comprobante."); return; }
  ventana.opener = null;
  if (/^https:\/\//i.test(ruta)) { ventana.location = ruta; return; }
  const { data, error } = await sb.storage.from("comprobantes").createSignedUrl(ruta, 300);
  if (error) { ventana.close(); alert(`No se pudo abrir: ${error.message}`); return; }
  ventana.location = data.signedUrl;
}

function panelAnulados(container, year, pestana) {
  const esIngreso = pestana !== "GASTOS";
  container.querySelectorAll("[data-anular]").forEach((b) => (b.onclick = () => anular(b, b.dataset.tipo, b.dataset.anular)));
  const todos = (state.anulados || []).filter((r) => Number(r.fiscal_year) === year);
  // una anulación marca el registro y su movimiento de banco a la vez: se muestra una sola línea
  const registros = new Set(todos.filter((r) => r._tipo !== "Movimiento").map((r) => r.anulado_en));
  const lista = todos.filter((r) => r._tipo === "Movimiento"
    ? !registros.has(r.anulado_en) && (Number(r.credit) > 0) === esIngreso
    : r._tipo === (esIngreso ? "Ingreso" : "Gasto"));
  const caja = document.createElement("details");
  caja.className = "panel-box";
  caja.id = "nxAnulados";
  caja.innerHTML = `<summary style="cursor:pointer;font-weight:700">${esIngreso ? "Ingresos" : "Gastos"} anulados de ${year} (${lista.length})</summary>
    <p>Quedan como constancia y no suman en ningún saldo.</p>
    <div class="table-wrap" style="max-height:360px;overflow:auto"><table data-nx="1"><thead><tr><th>Tipo</th><th>Detalle</th><th class="num">Valor</th><th>Anulado por</th><th>Motivo</th></tr></thead>
    <tbody>${lista.map((r) => `<tr><td>${r._tipo}</td>
      <td>${r.glosa || r.concept || r.nombre_proveedor || ""}<br><small>${r.numero_comprobante || r.numero_documento || r.doc_number || ""}</small>${botonVer(r)}</td>
      <td class="num"><s>${fmtMoney(r.total_comprobante ?? r.total_cobrado ?? (Number(r.credit) || r.debit))}</s></td>
      <td>${r.anulado_por || ""}<br><small>${new Date(r.anulado_en).toLocaleDateString("es-EC")}</small></td><td>${r.motivo_anulacion || ""}</td></tr>`).join("") || `<tr><td colspan="5">No hay anulados.</td></tr>`}</tbody></table></div>`;
  container.appendChild(caja);
  container.querySelectorAll("[data-ver]").forEach((b) => (b.onclick = () => verComprobante(b.dataset.ver)));
}

async function anular(boton, tipo, id) {
  const motivo = await nxPedir("Vas a ANULAR este registro. No se borra: queda como constancia.\nEscribe el motivo:");
  if (motivo === null) return;
  if (!motivo.trim()) { alert("Debes escribir el motivo."); return; }
  boton.disabled = true;
  const { data, error } = await sb.rpc("nx_anular", { p_tipo: tipo, p_id: String(id), p_motivo: motivo.trim() });
  if (error) { boton.disabled = false; alert("No se anuló: " + error.message); return; }
  addAuditEntry("ANULAR", tipo, motivo.trim());
  if (data) alert("Anulado. " + data);
  await loadWorkspaceData();
  renderClientModule();
}

async function loadAdminLicenses() {
  const { data } = await sb.rpc("admin_list_condo_licenses");
  state.adminLicenses = data || [];
}

function renderAdminView() {
  document.getElementById("moduleContent").innerHTML = `
    <div class="page-header"><h2>License Management Console · ${PROJECT_SLUG}</h2></div>
    <div class="panel-box"><div class="table-wrap"><table><thead><tr><th>Condominio</th><th>Correo</th><th>Plan</th><th>Estado</th><th>Vencimiento</th><th class="num">Monto</th></tr></thead><tbody>
      ${state.adminLicenses.map((r) => `<tr><td><strong>${r.workspace_name}</strong></td><td>${r.owner_email}</td><td>${r.plan_code}</td><td>${r.status}</td><td>${(r.expires_at||"").slice(0,10)}</td><td class="num">${fmtMoney(r.amount_usd)}</td></tr>`).join("")}
    </tbody></table></div></div>`;
}

function initNavigation() {
  document.querySelectorAll("#clientNav .nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#clientNav .nav-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.activeModule = btn.dataset.module;
      renderClientModule();
    });
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  initLandingAndAuthEvents();
  initNavigation();
  initInactivityMonitor();
  showLandingView();

  try {
    const { data } = await sb.auth.getSession();
    if (data?.session?.user) {
      state.user = data.session.user;
      recordUserActivity();
      await bootstrapSession();
    }
  } catch (err) {
    console.warn("Sesión inicial no disponible:", err);
  }
});


// Exposición global segura para botones de acceso
window.openAuthModal = openAuthModal;
window.closeAuthModal = closeAuthModal;
window.switchAuthTab = switchAuthTab;


window.handleNexoraLogin = async function (e) {
  if (e && e.preventDefault) e.preventDefault();
  const email = (document.getElementById("loginEmail")?.value || "").trim();
  const password = document.getElementById("loginPassword")?.value || "";
  if (!sb?.auth) {
    showAuthMessage("Error: el SDK de Supabase no cargó. Verifica tu conexión o SUPABASE_ANON_KEY.");
    return false;
  }
  showAuthMessage("Validando credenciales...");
  try {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      const msg = (error.message || "").toLowerCase().includes("invalid login")
        ? "Correo o contraseña incorrectos en Supabase."
        : error.message;
      showAuthMessage(`Error: ${msg}`);
      return false;
    }
    if (!data?.user) {
      showAuthMessage("Error: Supabase no devolvió usuario de sesión.");
      return false;
    }
    state.user = data.user;
    recordUserActivity();
    await bootstrapSession();
  } catch (err) {
    showAuthMessage(`No se pudo iniciar sesión: ${err?.message || err}`);
  }
  return false;
};

window.handleNexoraDemo = async function (e) {
  if (e && e.preventDefault) e.preventDefault();
  const condoName = (document.getElementById("demoCondoName")?.value || "").trim();
  const email = (document.getElementById("demoEmail")?.value || "").trim();
  const password = document.getElementById("demoPassword")?.value || "";
  if (!sb?.auth) {
    showAuthMessage("Error: el SDK de Supabase no cargó. Verifica tu conexión o SUPABASE_ANON_KEY.");
    return false;
  }
  showAuthMessage("Creando cuenta demo...");
  try {
    const { data, error } = await sb.auth.signUp({
      email,
      password,
      options: { data: { condo_name: condoName } }
    });
    if (error) {
      showAuthMessage(`Error: ${error.message}`);
      return false;
    }
    if (data?.session?.user) {
      state.user = data.session.user;
      recordUserActivity();
      if (typeof provisionDemoWorkspaceIfNeeded === "function") {
        await provisionDemoWorkspaceIfNeeded(condoName);
      }
      await bootstrapSession();
    } else {
      showAuthMessage("Cuenta demo creada. Revisa tu correo para confirmarla e inicia sesión.");
    }
  } catch (err) {
    showAuthMessage(`No se pudo crear la demo: ${err?.message || err}`);
  }
  return false;
};


window.handleNexoraPostLogin = async function (user) {
  state.user = user;
  if (typeof recordUserActivity === "function") recordUserActivity();
  await bootstrapSession();
};
