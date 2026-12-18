// Register only on the built site. Development servers often share a host.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch((error) => {
    console.warn("Service worker unavailable", error);
  });
}

interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}

const install = document.querySelector<HTMLButtonElement>("#install")!;
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  install.hidden = false;
  install.onclick = async () => {
    // Each event grants a single prompt, even if the player dismisses it.
    install.hidden = true;
    install.onclick = null;
    try {
      await (event as InstallEvent).prompt();
    } catch (error) {
      console.warn("Install prompt unavailable", error);
    }
  };
});
window.addEventListener("appinstalled", () => {
  install.hidden = true;
  install.onclick = null;
});
