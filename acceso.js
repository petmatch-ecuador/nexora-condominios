// Enlaces para crear o cambiar la clave
(function () {
  const volver = location.origin + location.pathname + "?clave=1";
  const pedido = new URLSearchParams(location.search).has("clave");
  const aviso = (error, ok) => alert(error ? "No se pudo enviar: " + error.message : ok);
  async function enviar(email, nuevo) {
    const { error } = nuevo
      ? await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: volver } })
      : await sb.auth.resetPasswordForEmail(email, { redirectTo: volver });
    window.nxUltimoError = error;
    aviso(error, "Si el correo es válido, en unos minutos llegará el enlace. Revisa también Spam.");
  }

  window.nxEnviar = (email) => enviar(email, true);

  // registro: avisa si el correo ya tiene cuenta y regresa a este sitio al confirmar
  const registrar = sb.auth.signUp.bind(sb.auth);
  sb.auth.signUp = async (datos) => {
    const r = await registrar({ ...datos, options: { ...datos.options, emailRedirectTo: location.origin + location.pathname } });
    if (r.data?.user?.identities?.length === 0) return { data: {}, error: { message: "Este correo ya tiene cuenta. Usa Iniciar sesión o ¿Olvidaste tu clave?" } };
    return r;
  };

  function botones() {
    const modal = document.getElementById("authModal");
    if (modal && !modal.querySelector(".nx-olvide")) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "nx-olvide"; b.textContent = "¿Olvidaste tu clave?";
      b.style.cssText = "display:block;margin:10px auto;background:none;border:0;color:#2563eb;cursor:pointer;text-decoration:underline";
      b.onclick = async () => { const e = await nxPedir("Escribe tu correo"); if (e) enviar(e.trim().toLowerCase(), false); };
      (modal.querySelector("form")?.parentElement || modal.firstElementChild || modal).appendChild(b);
    }
    document.querySelectorAll(".nx-extra [data-q]:not([data-env])").forEach((q) => {
      q.dataset.env = 1;
      const b = document.createElement("button");
      b.type = "button"; b.textContent = "Enviar enlace";
      b.onclick = () => enviar(q.dataset.q, true);
      q.after(" ", b);
    });
  }
  new MutationObserver(botones).observe(document.body, { childList: true, subtree: true });
  botones();

  if (!pedido) return;
  const espera = setInterval(async () => {
    const { data } = await sb.auth.getSession();
    if (!data.session || document.getElementById("nxClave")) return;
    clearInterval(espera);
    const box = document.createElement("form");
    box.id = "nxClave";
    box.style.cssText = "position:fixed;inset:0;z-index:100000;background:#0b1426;color:#fff;display:flex;flex-direction:column;gap:12px;align-items:center;justify-content:center;padding:24px";
    box.innerHTML = `<h2 style="color:#fff">Crea tu contraseña</h2><input type="password" minlength="8" required autocomplete="new-password" placeholder="Mínimo 8 caracteres" style="padding:12px;width:260px"><input type="password" minlength="8" required autocomplete="new-password" placeholder="Repite la contraseña" style="padding:12px;width:260px"><button style="padding:12px 24px">Guardar</button>`;
    box.onsubmit = async (ev) => {
      ev.preventDefault();
      const [a, b] = box.querySelectorAll("input");
      if (a.value !== b.value) return alert("Las contraseñas no coinciden.");
      const { error } = await sb.auth.updateUser({ password: a.value });
      if (error) return alert(error.message);
      location.replace(location.pathname);
    };
    document.body.appendChild(box);
  }, 700);
})();
