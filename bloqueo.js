// Bloquea la pantalla si la licencia no está vigente (la base lo refuerza con bloqueo_licencias.sql)
(function () {
  function revisar() {
    const l = state.activeLicense;
    const vigente = l && ["demo", "active"].includes(l.status) && Date.parse(l.expires_at) > Date.now();
    const bloquear = state.user && !state.isSuperAdmin && state.activeWorkspaceId && !vigente;
    let box = document.getElementById("bloq");
    if (!bloquear) return box?.remove();
    const clave = `${state.activeWorkspaceId}|${l?.status}`;
    if (box?.dataset.k === clave) return;
    box?.remove();
    const ws = state.workspaces.find((w) => w.id === state.activeWorkspaceId);
    const demo = !l || l.status === "pendiente";
    const msg = `Hola, deseo ${demo ? "activar la demo de 3 días" : "activar mi plan"}. Condominio: ${ws?.name || ""}. Correo: ${state.user.email}`;
    box = document.createElement("div");
    box.id = "bloq"; box.dataset.k = clave;
    box.style.cssText = "position:fixed;inset:0;z-index:99980;background:#0b1426;color:#fff;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px";
    box.innerHTML = `<div style="max-width:440px"><h2 style="color:#fff">${demo ? "Activa tu demo de 3 días" : "Tu licencia ha vencido"}</h2><p>${demo ? "Tu cuenta está creada. Escríbenos por WhatsApp y la activaremos." : "Tu información se conserva. Escríbenos para renovar."}</p>
      <p><a target="_blank" rel="noopener" href="https://wa.me/593999140028?text=${encodeURIComponent(msg)}" style="display:inline-block;padding:14px 22px;background:#16a34a;color:#fff;border-radius:10px;font-weight:700;text-decoration:none">Contactar por WhatsApp</a></p>
      <p><button id="bAct">Ya me activaron</button> <button id="bSalir">Cerrar sesión</button></p></div>`;
    state.workspaces.filter((w) => w.id !== state.activeWorkspaceId).forEach((w) => {
      const ir = document.createElement("button");
      ir.type = "button"; ir.className = "bIr"; ir.textContent = `Ir a ${w.name}`;
      ir.style.cssText = "display:block;margin:8px auto;padding:10px 18px;cursor:pointer";
      ir.onclick = () => {
        const sel = document.getElementById("workspaceSelector");
        sel.value = w.id; box.remove(); sel.onchange();
      };
      box.firstElementChild.appendChild(ir);
    });
    document.body.appendChild(box);
    box.querySelector("#bAct").onclick = () => location.reload();
    box.querySelector("#bSalir").onclick = () => { box.remove(); document.getElementById("logoutBtn").click(); };
  }
  setInterval(revisar, 700);
})();
