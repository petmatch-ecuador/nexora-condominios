// Movimiento en la página de inicio y botón flotante de ventas
(function () {
  const inicio = document.querySelector(".landing-hero");
  if (!inicio) return;
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const css = document.createElement("style");
  css.textContent = `.nx-ver{opacity:0;transform:translateY(28px);transition:opacity .7s,transform .7s}.nx-ver.ok{opacity:1;transform:none}
.landing-hero{background-size:180% 180%}
.hero-content>*{animation:nxin .8s both}.hero-content>*:nth-child(2){animation-delay:.12s}.hero-content>*:nth-child(3){animation-delay:.24s}.hero-content>*:nth-child(4){animation-delay:.36s}
.hero-preview-card{animation:nxflota 6s ease-in-out infinite}.hero-cta>*{transition:transform .2s,box-shadow .2s}.hero-cta>*:hover{transform:translateY(-3px);box-shadow:0 10px 24px #0006}
@keyframes nxin{from{opacity:0;transform:translateY(20px)}}@keyframes nxflota{50%{transform:translateY(-10px)}}
#nxWa{position:fixed;right:18px;bottom:18px;z-index:9000;background:#16a34a;color:#fff;width:60px;height:60px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:34px;text-decoration:none;box-shadow:0 8px 20px #0005}
@media (prefers-reduced-motion: reduce){.hero-content>*,.hero-preview-card{animation:none}}`;
  document.head.appendChild(css);
  const wa = document.createElement("a");
  wa.id = "nxWa"; wa.target = "_blank"; wa.rel = "noopener";
  wa.href = "https://wa.me/593999140028?text=" + encodeURIComponent("Hola, quiero información sobre Nexora Condominios y la demo de 3 días.");
  wa.innerHTML = '<i class="fa-brands fa-whatsapp" aria-hidden="true"></i>';
  wa.title = "Escríbenos por WhatsApp";
  wa.setAttribute("aria-label", "Escríbenos por WhatsApp");
  const iconos = document.createElement("link");
  iconos.rel = "stylesheet";
  iconos.href = "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css";
  document.head.appendChild(iconos);
  document.body.appendChild(wa);
  // solo visible en la portada
  setInterval(() => { wa.style.display = inicio.offsetParent ? "flex" : "none"; }, 500);
  if (quieto || !window.IntersectionObserver) return;
  const obs = new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("ok"); obs.unobserve(e.target); } }), { threshold: 0.1 });
  [...inicio.parentElement.children].filter((e) => e !== inicio && e.tagName === "SECTION").forEach((e) => { e.classList.add("nx-ver"); obs.observe(e); });
})();
