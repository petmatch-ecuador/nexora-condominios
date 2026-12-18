// ============================================================================
// NEXORA-CONDOMINIOS - LÓGICA FRONTEND, AISLAMIENTO RLS, INACTIVIDAD 60 MIN
// Y CONSOLA DE LICENCIAS EXCLUSIVA PARA nexoraec@yahoo.com
// ============================================================================

const PROJECT_SLUG = "nexora-condominios";
const SUPABASE_URL = "https://xnujorpjfmzzclirirtg.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_62Q8bmjIM0c94VXJlOUXjg_7VVdOBXL";
const SUPER_ADMIN_EMAIL = "nexoraec@yahoo.com";
const WHATSAPP_PHONE = "593999140028";
const INACTIVITY_LIMIT_MS = 60 * 60 * 1000; // 60 minutos exactos

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storage: window.localStorage
  }
});

const state = {
  user: null,
  isSuperAdmin: false,
  workspaces: [],
  activeWorkspaceId: null,
  activeLicense: null,
  activeModule: "dashboard",
  activeAdminView: "licenses",
  accounts: [],
  units: [],
  transactions: [],
  adminLicenses: [],
  adminFilterStatus: "all",
  adminSearch: "",
  lastActivityAt: Date.now()
};

// ----------------------------------------------------------------------------
// 1. SEGURIDAD DE SESIÓN: CIERRE AUTOMÁTICO POR 60 MINUTOS DE INACTIVIDAD
// ----------------------------------------------------------------------------
function clearSupabaseLocalStorageTokens() {
  Object.keys(window.localStorage).forEach((key) => {
    if (key.startsWith("sb-") || key.includes("supabase")) {
      window.localStorage.removeItem(key);
    }
  });
}

function recordUserActivity() {
  state.lastActivityAt = Date.now();
}

async function enforceInactivityTimeout() {
  if (!state.user) return;
  const elapsed = Date.now() - state.lastActivityAt;
  if (elapsed >= INACTIVITY_LIMIT_MS) {
    try {
      await sb.auth.signOut();
    } catch (_) {}
    clearSupabaseLocalStorageTokens();
    state.user = null;
    renderAuthView("Sesión cerrada automáticamente tras 60 minutos de inactividad.");
  } else {
    const remainingMin = Math.max(1, Math.ceil((INACTIVITY_LIMIT_MS - elapsed) / 60000));
    const el = document.getElementById("sessionTimerLabel");
    if (el) el.textContent = `Sesión activa · Restan ~${remainingMin} min antes de auto-cierre`;
  }
}

function initInactivityMonitor() {
  const events = [
    "click",
    "mousemove",
    "pointerdown",
    "keydown",
    "input",
    "change",
    "wheel",
    "scroll",
    "touchstart"
  ];
  events.forEach((ev) => {
    window.addEventListener(ev, recordUserActivity, { passive: true });
  });

  ["visibilitychange", "focus", "pageshow"].forEach((ev) => {
    window.addEventListener(ev, enforceInactivityTimeout);
  });

  setInterval(enforceInactivityTimeout, 30000);
}

// ----------------------------------------------------------------------------
// 2. AUTENTICACIÓN, DEMO DE 3 DÍAS Y PLANES WHATSAPP
// ----------------------------------------------------------------------------
function showAuthMessage(msg) {
  const box = document.getElementById("authMessage");
  box.textContent = msg;
  box.classList.remove("hidden");
}

function renderAuthView(message = "") {
  document.getElementById("appShell").classList.add("hidden");
  document.getElementById("authView").classList.remove("hidden");
  if (message) showAuthMessage(message);
}

function renderAppShell() {
  document.getElementById("authView").classList.add("hidden");
  document.getElementById("appShell").classList.remove("hidden");
  document.getElementById("userEmailLabel").textContent = state.user.email || "";

  const isAdmin = (state.user.email || "").toLowerCase() === SUPER_ADMIN_EMAIL;
  state.isSuperAdmin = isAdmin;

  const clientNav = document.getElementById("clientNav");
  const adminSidebar = document.getElementById("adminSidebarSection");
  const adminTopCounters = document.getElementById("adminTopCounters");

  if (isAdmin) {
    clientNav.classList.add("hidden");
    adminSidebar.classList.remove("hidden");
    adminTopCounters.classList.remove("hidden");
  } else {
    clientNav.classList.remove("hidden");
    adminSidebar.classList.add("hidden");
    adminTopCounters.classList.add("hidden");
  }
}

function initAuthEvents() {
  document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("[data-auth-tab]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const tab = btn.dataset.authTab;
      document.getElementById("loginForm").classList.toggle("hidden", tab !== "login");
      document.getElementById("demoForm").classList.toggle("hidden", tab !== "demo");
      document.getElementById("plansBox").classList.toggle("hidden", tab !== "plans");
    });
  });

  document.querySelectorAll("[data-whatsapp-plan]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const plan = btn.dataset.whatsappPlan;
      const text = encodeURIComponent(
        `Hola, deseo solicitar y activar el ${plan} en ${PROJECT_SLUG}.`
      );
      window.open(`https://wa.me/${WHATSAPP_PHONE}?text=${text}`, "_blank");
    });
  });

  document.getElementById("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      showAuthMessage(`Error al iniciar sesión: ${error.message}`);
      return;
    }
    state.user = data.user;
    recordUserActivity();
    await bootstrapSession();
  });

  document.getElementById("demoForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const condoName = document.getElementById("demoCondoName").value.trim();
    const ruc = document.getElementById("demoRuc").value.trim();
    const email = document.getElementById("demoEmail").value.trim();
    const password = document.getElementById("demoPassword").value;
    const openingBank = parseFloat(document.getElementById("demoOpeningBank").value || "0");

    const { data: signUpData, error: signUpError } = await sb.auth.signUp({ email, password });
    if (signUpError) {
      showAuthMessage(`No se pudo crear la cuenta demo: ${signUpError.message}`);
      return;
    }

    if (!signUpData.session) {
      showAuthMessage("Cuenta creada. Revisa tu correo para confirmar y luego inicia sesión para activar tu demo de 3 días.");
      return;
    }

    state.user = signUpData.user;
    const { error: rpcError } = await sb.rpc("create_condo_workspace_with_demo", {
      p_name: condoName,
      p_ruc: ruc,
      p_address: "",
      p_opening_bank: openingBank
    });

    if (rpcError) {
      showAuthMessage(`Error al inicializar condominio demo: ${rpcError.message}`);
      return;
    }

    recordUserActivity();
    await bootstrapSession();
  });

  document.getElementById("logoutBtn").addEventListener("click", async () => {
    await sb.auth.signOut();
    clearSupabaseLocalStorageTokens();
    state.user = null;
    renderAuthView("Sesión cerrada.");
  });
}

// ----------------------------------------------------------------------------
// 3. CARGA AISLADA DE DATOS POR WORKSPACE_ID Y CONSOLA DE LICENCIAS
// ----------------------------------------------------------------------------
async function bootstrapSession() {
  renderAppShell();

  if (state.isSuperAdmin) {
    await loadAdminLicenses();
    renderAdminView();
    return;
  }

  const { data: wsList, error: wsErr } = await sb
    .from("condo_workspaces")
    .select("*")
    .order("created_at", { ascending: true });

  if (wsErr) {
    document.getElementById("moduleContent").innerHTML = `<div class="status-msg">Error cargando condominios: ${wsErr.message}</div>`;
    return;
  }

  state.workspaces = wsList || [];
  const selector = document.getElementById("workspaceSelector");
  selector.innerHTML = "";

  if (state.workspaces.length === 0) {
    const { data: created } = await sb.rpc("create_condo_workspace_with_demo", {
      p_name: "Mi Condominio Demo",
      p_opening_bank: 0
    });
    if (created?.workspace_id) {
      return bootstrapSession();
    }
  }

  state.workspaces.forEach((ws) => {
    const opt = document.createElement("option");
    opt.value = ws.id;
    opt.textContent = ws.name;
    selector.appendChild(opt);
  });

  state.activeWorkspaceId = state.workspaces[0].id;
  selector.value = state.activeWorkspaceId;

  selector.onchange = async () => {
    state.activeWorkspaceId = selector.value;
    await loadWorkspaceData();
    renderClientModule();
  };

  await loadWorkspaceData();
  renderClientModule();
}

async function loadWorkspaceData() {
  const wsId = state.activeWorkspaceId;
  if (!wsId) return;

  const [licRes, accRes, unitsRes, txRes] = await Promise.all([
    sb.from("condo_licenses").select("*").eq("workspace_id", wsId).maybeSingle(),
    sb.from("condo_accounts").select("*").eq("workspace_id", wsId).order("code"),
    sb.from("condo_units").select("*").eq("workspace_id", wsId).order("unit_code"),
    sb.from("condo_transactions").select("*").eq("workspace_id", wsId).order("tx_date", { ascending: false })
  ]);

  state.activeLicense = licRes.data || null;
  state.accounts = accRes.data || [];
  state.units = unitsRes.data || [];
  state.transactions = txRes.data || [];

  const badge = document.getElementById("licenseBadge");
  const banner = document.getElementById("licenseBanner");
  const lic = state.activeLicense;

  if (lic) {
    const expDate = new Date(lic.expires_at);
    const now = new Date();
    const isExpired = expDate < now || ["expired", "suspended"].includes(lic.status);
    badge.textContent = isExpired ? "Vencida" : `Plan: ${lic.plan_code} (${lic.status})`;

    if (isExpired) {
      banner.classList.remove("hidden");
      banner.innerHTML = `Tu licencia/demo ha vencido (${expDate.toLocaleDateString()}). Solicita activación por transferencia vía <a href="https://wa.me/${WHATSAPP_PHONE}" target="_blank">WhatsApp</a>.`;
    } else if (lic.status === "demo") {
      banner.classList.remove("hidden");
      banner.innerHTML = `Demo gratuita activa hasta el <strong>${expDate.toLocaleString()}</strong>. ¿Listo para plan mensual o anual? <a href="https://wa.me/${WHATSAPP_PHONE}" target="_blank">Contáctanos por WhatsApp</a>.`;
    } else {
      banner.classList.add("hidden");
    }
  }
}

// ----------------------------------------------------------------------------
// 4. CONSOLA DE ADMINISTRACIÓN EXCLUSIVA (nexoraec@yahoo.com)
// ----------------------------------------------------------------------------
async function loadAdminLicenses() {
  const { data, error } = await sb.rpc("admin_list_condo_licenses");
  if (error) {
    state.adminLicenses = [];
    return;
  }
  state.adminLicenses = data || [];
  updateAdminTopCounters();
}

function updateAdminTopCounters() {
  const list = state.adminLicenses;
  const now = Date.now();
  const threeDaysMs = 3 * 24 * 60 * 60 * 1000;

  const pending = list.filter((x) => x.status === "pending_payment").length;
  const expired = list.filter((x) => x.status === "expired" || new Date(x.expires_at).getTime() < now).length;
  const expiring = list.filter((x) => {
    const diff = new Date(x.expires_at).getTime() - now;
    return diff >= 0 && diff <= threeDaysMs && x.status !== "expired";
  }).length;

  document.getElementById("cntAll").textContent = `Todas: ${list.length}`;
  document.getElementById("cntPending").textContent = `Pendientes: ${pending}`;
  document.getElementById("cntExpiring").textContent = `Por vencer: ${expiring}`;
  document.getElementById("cntExpired").textContent = `Vencidas: ${expired}`;
}

function renderAdminView() {
  const container = document.getElementById("moduleContent");
  const q = state.adminSearch.toLowerCase();
  const now = Date.now();
  const threeDaysMs = 3 * 24 * 60 * 60 * 1000;

  const filtered = state.adminLicenses.filter((item) => {
    const matchesText =
      (item.workspace_name || "").toLowerCase().includes(q) ||
      (item.owner_email || "").toLowerCase().includes(q) ||
      (item.ruc || "").toLowerCase().includes(q);

    if (!matchesText) return false;
    if (state.adminFilterStatus === "pending_payment") return item.status === "pending_payment";
    if (state.adminFilterStatus === "expired") {
      return item.status === "expired" || new Date(item.expires_at).getTime() < now;
    }
    if (state.adminFilterStatus === "expiring_soon") {
      const diff = new Date(item.expires_at).getTime() - now;
      return diff >= 0 && diff <= threeDaysMs && item.status !== "expired";
    }
    return true;
  });

  container.innerHTML = `
    <div class="page-header">
      <h2>License Management Console · ${PROJECT_SLUG}</h2>
    </div>
    <div class="panel-box">
      <div class="toolbar">
        <input type="text" id="adminSearchInput" placeholder="Buscar condominio, correo o RUC..." value="${state.adminSearch}" />
        <select id="adminStatusFilter">
          <option value="all" ${state.adminFilterStatus === "all" ? "selected" : ""}>Todas</option>
          <option value="pending_payment" ${state.adminFilterStatus === "pending_payment" ? "selected" : ""}>Pendientes de pago</option>
          <option value="expiring_soon" ${state.adminFilterStatus === "expiring_soon" ? "selected" : ""}>Por vencer</option>
          <option value="expired" ${state.adminFilterStatus === "expired" ? "selected" : ""}>Vencidas</option>
        </select>
        <button type="button" id="refreshAdminBtn" class="btn btn-primary">Actualizar</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Condominio</th>
              <th>Correo Cliente</th>
              <th>Plan</th>
              <th>Estado</th>
              <th>Vencimiento</th>
              <th class="num">Monto USD</th>
              <th>Acción</th>
            </tr>
          </thead>
          <tbody>
            ${filtered.map((row) => `
              <tr>
                <td><strong>${row.workspace_name}</strong><br><small>${row.ruc || "Sin RUC"}</small></td>
                <td>${row.owner_email}</td>
                <td>
                  <select data-lic-plan="${row.license_id}">
                    <option value="demo_3d" ${row.plan_code === "demo_3d" ? "selected" : ""}>Demo 3 días</option>
                    <option value="mensual" ${row.plan_code === "mensual" ? "selected" : ""}>Mensual</option>
                    <option value="anual" ${row.plan_code === "anual" ? "selected" : ""}>Anual</option>
                  </select>
                </td>
                <td>
                  <select data-lic-status="${row.license_id}">
                    <option value="demo" ${row.status === "demo" ? "selected" : ""}>demo</option>
                    <option value="pending_payment" ${row.status === "pending_payment" ? "selected" : ""}>pending_payment</option>
                    <option value="active" ${row.status === "active" ? "selected" : ""}>active</option>
                    <option value="expiring_soon" ${row.status === "expiring_soon" ? "selected" : ""}>expiring_soon</option>
                    <option value="expired" ${row.status === "expired" ? "selected" : ""}>expired</option>
                  </select>
                </td>
                <td><input type="date" data-lic-exp="${row.license_id}" value="${(row.expires_at || "").slice(0, 10)}" /></td>
                <td class="num"><input type="number" step="0.01" style="width:90px" data-lic-amt="${row.license_id}" value="${row.amount_usd || 0}" /></td>
                <td><button type="button" class="btn btn-success" data-save-lic="${row.license_id}">Guardar</button></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("adminSearchInput").addEventListener("input", (e) => {
    state.adminSearch = e.target.value;
    renderAdminView();
  });

  document.getElementById("adminStatusFilter").addEventListener("change", (e) => {
    state.adminFilterStatus = e.target.value;
    renderAdminView();
  });

  document.getElementById("refreshAdminBtn").addEventListener("click", async () => {
    await loadAdminLicenses();
    renderAdminView();
  });

  container.querySelectorAll("[data-save-lic]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.saveLic;
      const plan = container.querySelector(`[data-lic-plan="${id}"]`).value;
      const status = container.querySelector(`[data-lic-status="${id}"]`).value;
      const expDate = container.querySelector(`[data-lic-exp="${id}"]`).value;
      const amt = parseFloat(container.querySelector(`[data-lic-amt="${id}"]`).value || "0");

      const { error } = await sb.rpc("admin_update_condo_license", {
        p_license_id: id,
        p_plan_code: plan,
        p_status: status,
        p_expires_at: new Date(`${expDate}T23:59:59Z`).toISOString(),
        p_amount_usd: amt
      });

      if (error) {
        alert(`Error actualizando licencia: ${error.message}`);
        return;
      }
      await loadAdminLicenses();
      renderAdminView();
    });
  });
}

// ----------------------------------------------------------------------------
// 5. MÓDULOS CONTABLES DEL CONDOMINIO (AISLADOS POR WORKSPACE_ID)
// ----------------------------------------------------------------------------
function fmtMoney(val) {
  const n = Number(val || 0);
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function renderClientModule() {
  const container = document.getElementById("moduleContent");
  const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
  const openingBank = Number(ws?.opening_bank_balance || 0);

  const totalCredits = state.transactions.reduce((acc, t) => acc + Number(t.credit || 0), 0);
  const totalDebits = state.transactions.reduce((acc, t) => acc + Number(t.debit || 0), 0);
  const currentBankBalance = openingBank + totalCredits - totalDebits;
  const totalReceivable = state.units.reduce((acc, u) => acc + Number(u.opening_receivable || 0), 0);

  if (state.activeModule === "dashboard") {
    container.innerHTML = `
      <div class="page-header">
        <h2>Resumen Contable · ${ws?.name || ""}</h2>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Saldo Banco / Efectivo Actual</div>
          <div class="kpi-value">${fmtMoney(currentBankBalance)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Ingresos Registrados (Créditos)</div>
          <div class="kpi-value">${fmtMoney(totalCredits)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Egresos / Gastos (Débitos)</div>
          <div class="kpi-value">${fmtMoney(totalDebits)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Cartera Inicial Copropietarios</div>
          <div class="kpi-value">${fmtMoney(totalReceivable)}</div>
        </div>
      </div>
      <div class="panel-box">
        <h3>Últimos Movimientos Registrados</h3>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Concepto / Detalle</th>
                <th>Categoría</th>
                <th>Cuenta</th>
                <th class="num">Débito</th>
                <th class="num">Crédito</th>
              </tr>
            </thead>
            <tbody>
              ${state.transactions.slice(0, 12).map((t) => `
                <tr>
                  <td>${t.tx_date}</td>
                  <td>${t.concept} · <small>${t.detail || ""}</small></td>
                  <td>${t.category}</td>
                  <td>${t.account_label || ""}</td>
                  <td class="num">${fmtMoney(t.debit)}</td>
                  <td class="num">${fmtMoney(t.credit)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
    return;
  }

  if (state.activeModule === "transactions") {
    container.innerHTML = `
      <div class="page-header">
        <h2>Registro de Ingresos y Gastos</h2>
      </div>
      <div class="panel-box">
        <form id="txForm" class="form-grid">
          <label>Fecha
            <input type="date" id="txDate" required value="2021-01-04" />
          </label>
          <label>Categoría
            <select id="txCategory">
              <option value="INGRESOS">INGRESOS</option>
              <option value="GASTOS">GASTOS</option>
            </select>
          </label>
          <label>Concepto / Documento
            <input type="text" id="txConcept" required placeholder="Ej. ALICUOTA 1N o PAGO CHEQUE 2794" />
          </label>
          <label>Detalle / Copropietario o Proveedor
            <input type="text" id="txDetail" placeholder="Ej. 1N_GALO CHIRIBOGA / LIMPIEZA" />
          </label>
          <label>Cuenta Contable
            <input type="text" id="txAccountLabel" placeholder="Ej. Alicuotas Condominio o 5.1.04.06.07" />
          </label>
          <label>Débito (Egreso)
            <input type="number" step="0.01" id="txDebit" value="0.00" />
          </label>
          <label>Crédito (Ingreso)
            <input type="number" step="0.01" id="txCredit" value="0.00" />
          </label>
          <button type="submit" class="btn btn-primary">Guardar Movimiento</button>
        </form>
      </div>
      <div class="panel-box">
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Categoría</th>
                <th>Concepto</th>
                <th>Detalle</th>
                <th>Cuenta</th>
                <th class="num">Débito</th>
                <th class="num">Crédito</th>
              </tr>
            </thead>
            <tbody>
              ${state.transactions.map((t) => `
                <tr>
                  <td>${t.tx_date}</td>
                  <td>${t.category}</td>
                  <td>${t.concept}</td>
                  <td>${t.detail || ""}</td>
                  <td>${t.account_label || ""}</td>
                  <td class="num">${fmtMoney(t.debit)}</td>
                  <td class="num">${fmtMoney(t.credit)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("txForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const txDate = document.getElementById("txDate").value;
      const dt = new Date(`${txDate}T12:00:00`);
      const months = ["ENERO","FEBRERO","MARZO","ABRIL","MAYO","JUNIO","JULIO","AGOSTO","SEPTIEMBRE","OCTUBRE","NOVIEMBRE","DICIEMBRE"];

      const payload = {
        workspace_id: state.activeWorkspaceId,
        created_by: state.user.id,
        tx_date: txDate,
        month_label: months[dt.getMonth()],
        fiscal_year: dt.getFullYear(),
        category: document.getElementById("txCategory").value,
        concept: document.getElementById("txConcept").value.trim(),
        detail: document.getElementById("txDetail").value.trim(),
        account_label: document.getElementById("txAccountLabel").value.trim(),
        debit: parseFloat(document.getElementById("txDebit").value || "0"),
        credit: parseFloat(document.getElementById("txCredit").value || "0")
      };

      const { error } = await sb.from("condo_transactions").insert(payload);
      if (error) {
        alert(`Error al registrar movimiento: ${error.message}`);
        return;
      }
      await loadWorkspaceData();
      renderClientModule();
    });
    return;
  }

  if (state.activeModule === "units") {
    container.innerHTML = `
      <div class="page-header">
        <h2>Unidades, Copropietarios y Alícuotas</h2>
      </div>
      <div class="panel-box">
        <form id="unitForm" class="form-grid">
          <label>Unidad / Oficina / Almacén
            <input type="text" id="unitCode" required placeholder="Ej. 1N, 2S, ALM 6/7" />
          </label>
          <label>Copropietario / Razón Social
            <input type="text" id="unitOwner" required placeholder="Ej. GALO CHIRIBOGA" />
          </label>
          <label>Cuota Mensual (USD)
            <input type="number" step="0.01" id="unitFee" required value="66.88" />
          </label>
          <label>Saldo Inicial por Cobrar (USD)
            <input type="number" step="0.01" id="unitOpening" value="0.00" />
          </label>
          <button type="submit" class="btn btn-success">Agregar Unidad</button>
        </form>
      </div>
      <div class="panel-box">
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Unidad</th>
                <th>Copropietario</th>
                <th class="num">Cuota Mensual</th>
                <th class="num">Saldo Inicial</th>
              </tr>
            </thead>
            <tbody>
              ${state.units.map((u) => `
                <tr>
                  <td>${u.unit_code}</td>
                  <td>${u.owner_name}</td>
                  <td class="num">${fmtMoney(u.monthly_fee)}</td>
                  <td class="num">${fmtMoney(u.opening_receivable)}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("unitForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const { error } = await sb.from("condo_units").insert({
        workspace_id: state.activeWorkspaceId,
        unit_code: document.getElementById("unitCode").value.trim(),
        owner_name: document.getElementById("unitOwner").value.trim(),
        monthly_fee: parseFloat(document.getElementById("unitFee").value || "0"),
        opening_receivable: parseFloat(document.getElementById("unitOpening").value || "0")
      });
      if (error) {
        alert(`Error al guardar unidad: ${error.message}`);
        return;
      }
      await loadWorkspaceData();
      renderClientModule();
    });
    return;
  }

  // Vista base para Plan de Cuentas, Cartera/Morosidad, Cuadre Banco y Balance/Anexos
  container.innerHTML = `
    <div class="page-header">
      <h2>Módulo: ${state.activeModule.toUpperCase()} · ${ws?.name || ""}</h2>
    </div>
    <div class="panel-box">
      <p>Espacio aislado activo para <strong>${ws?.name || ""}</strong>. Cuentas cargadas: <strong>${state.accounts.length}</strong> · Unidades: <strong>${state.units.length}</strong> · Movimientos: <strong>${state.transactions.length}</strong>.</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Código</th>
              <th>Cuenta Contable</th>
              <th>Tipo</th>
              <th>Naturaleza</th>
            </tr>
          </thead>
          <tbody>
            ${state.accounts.map((a) => `
              <tr>
                <td>${a.code}</td>
                <td>${a.name}</td>
                <td>${a.account_type}</td>
                <td>${a.nature}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// ----------------------------------------------------------------------------
// 6. INICIALIZACIÓN DE NAVEGACIÓN Y SESIÓN
// ----------------------------------------------------------------------------
function initNavigation() {
  document.querySelectorAll("#clientNav .nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#clientNav .nav-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.activeModule = btn.dataset.module;
      renderClientModule();
    });
  });

  document.querySelectorAll("#adminSidebarSection .nav-item").forEach((btn) => {
    btn.addEventListener("click", async () => {
      document.querySelectorAll("#adminSidebarSection .nav-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.activeAdminView = btn.dataset.adminView;
      await loadAdminLicenses();
      renderAdminView();
    });
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  initAuthEvents();
  initNavigation();
  initInactivityMonitor();

  const { data } = await sb.auth.getSession();
  if (data?.session?.user) {
    state.user = data.session.user;
    recordUserActivity();
    await bootstrapSession();
  } else {
    renderAuthView();
  }
});