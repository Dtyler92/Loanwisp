const ensureLink = (rel: string, href: string) => {
  if (document.querySelector(`link[rel="${rel}"]`)) return;
  const link = document.createElement("link");
  link.rel = rel;
  link.href = href;
  document.head.appendChild(link);
};

const ensureMeta = (name: string, content: string) => {
  let meta = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = name;
    document.head.appendChild(meta);
  }
  meta.content = content;
};

export function initializePwa(): () => void {
  ensureLink("manifest", "/manifest.webmanifest");
  ensureLink("apple-touch-icon", "/icon-192.png");
  ensureMeta("theme-color", "#9A5038");
  ensureMeta("apple-mobile-web-app-capable", "yes");
  ensureMeta("apple-mobile-web-app-status-bar-style", "default");

  if (__DEV__ || !("serviceWorker" in navigator)) return () => undefined;

  let active = true;
  const register = () => {
    if (active) void navigator.serviceWorker.register("/service-worker.js");
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
  return () => {
    active = false;
    window.removeEventListener("load", register);
  };
}
