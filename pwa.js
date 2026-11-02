if ("serviceWorker" in navigator && window.isSecureContext) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js", {scope: "./"})
      .catch(error => console.error("Erro ao registrar service worker:", error));
  });
}
let installPrompt;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  installPrompt = event;
  if (document.getElementById("installApp")) return;
  const button = document.createElement("button");
  button.id = "installApp";
  button.className = "btn-minimal";
  button.textContent = "📲 Instalar app";
  button.onclick = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    installPrompt = null;
    button.remove();
  };
  document.getElementById("footerControls").append(button);
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  document.getElementById("installApp")?.remove();
});
