"use strict";
/* CagliariGPG P2.2.1 service worker — offline completo, nessun tracking, nessuna notifica.
   Percorsi relativi: funziona in sottopercorso GitHub Pages (es. /repo/).

   Regole di coerenza (anti "mix di versioni"):
   - CACHE_VERSION cambia a OGNI rilascio di codice/contenuti (P2.2.1 = p2-2-1-v1).
   - Asset di una versione sono immutabili: fetch cache-first dentro la versione,
     niente stale-while-revalidate che mescola file vecchi e nuovi.
   - Installazione resiliente: un singolo asset 404/errore di rete non blocca
     l'installazione; fanno eccezione shell critica (index/CSS/JS): se manca,
     l'installazione fallisce e resta attiva la versione precedente intera.
   - In cache entra solo response.ok same-origin; mai risposte di errore.
   - Niente skipWaiting automatico: l'aggiornamento parte solo dopo conferma
     dell'utente (messaggio SKIP_WAITING dalla pagina). */
const CACHE_VERSION = "cagliari-gpg-p2-2-1-v1";
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;
const CACHE_PREFIX = "cagliari-gpg-";

/* Senza questi l'app non parte: se uno fallisce, niente nuova versione a metà. */
const CRITICAL_ASSETS = [
  "./index.html",
  "./assets/app.css",
  "./assets/app.js"
];
/* Importanti ma non bloccanti: se uno manca (404 temporaneo, rete debole),
   verrà recuperato alla prima richiesta online e messo in cache allora. */
const OPTIONAL_ASSETS = [
  "./",
  "./offline.html",
  "./manifest.webmanifest",
  "./assets/icons/icon.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/icon-maskable-512.png",
  "./assets/icons/apple-touch-icon.png",
  "./data/questions.json",
  "./data/cases.json",
  "./data/lessons.json",
  "./data/legacy-map.json",
  "./data/exam-profile.json",
  "./data/exam-profiles.json",
  "./data/question-lesson-map.json",
  "./data/case-lesson-map.json"
];

/* Scarica bypassando la cache HTTP (niente file vecchi in una cache nuova)
   e mette in cache solo risposte valide. Restituisce true/false, non lancia. */
async function precacheOne(cache, asset) {
  try {
    const response = await fetch(asset, { cache: "reload" });
    if (!response || !response.ok) return false;
    await cache.put(asset, response);
    return true;
  } catch (_) {
    return false;
  }
}

function isSafeRelativePdf(file) {
  return typeof file === "string"
    && file.endsWith(".pdf")
    && !file.startsWith("/")
    && !file.startsWith("//")
    && !/^[a-z][a-z0-9+.-]*:/i.test(file)      // nessuno schema (http:, data:, ...)
    && !file.split("/").includes("..");          // niente risalita di directory
}

async function precacheDispense(cache) {
  try {
    const response = await fetch("./data/lessons.json", { cache: "reload" });
    if (!response || !response.ok) return;
    const lessons = await response.json();
    const files = [...new Set(
      [...(lessons.dispense || []), ...(lessons.lessons || [])]
        .map((item) => item && item.file)
        .filter(isSafeRelativePdf)
        .map((file) => `./${file.replace(/^\.\//, "")}`)
    )];
    // Singoli PDF falliti non bloccano nulla: saranno cachati al primo uso online.
    await Promise.allSettled(files.map((file) => precacheOne(cache, file)));
  } catch (_) { /* lessons.json illeggibile: i PDF saranno cachati al primo uso online */ }
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const [critical, optional] = await Promise.all([
      Promise.all(CRITICAL_ASSETS.map((asset) => precacheOne(cache, asset))),
      Promise.all(OPTIONAL_ASSETS.map((asset) => precacheOne(cache, asset)))
    ]);
    const missingOptional = OPTIONAL_ASSETS.filter((_, i) => !optional[i]);
    if (missingOptional.length) {
      console.warn("[CagliariGPG SW] Asset non precachati (recupero al primo uso online):", missingOptional);
    }
    if (critical.includes(false)) {
      // Shell incompleta: meglio restare sulla versione precedente intera
      // che attivare un mix. La cache parziale viene rimossa.
      await caches.delete(SHELL_CACHE);
      throw new Error("Shell critica incompleta: installazione annullata, resta la versione precedente.");
    }
    await precacheDispense(cache);
    // Niente skipWaiting automatico: aggiornamento solo dopo conferma utente.
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(CACHE_PREFIX) && !key.startsWith(CACHE_VERSION))
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

/* Controllo aggiornamenti lato SW (la pagina deve comunque chiamare
   registration.update() a intervalli/ritorno in primo piano: vedi ux-pwa.md).
   Qui: su richiesta esplicita della pagina e, con throttle, a ogni navigazione. */
let lastUpdateCheckAt = 0;
function checkForUpdate() {
  const now = Date.now();
  if (now - lastUpdateCheckAt < 60 * 60 * 1000) return Promise.resolve();
  lastUpdateCheckAt = now;
  try {
    return self.registration.update().catch(() => undefined);
  } catch (_) {
    return Promise.resolve();
  }
}

self.addEventListener("message", (event) => {
  if (!event.data) return;
  if (event.data.type === "SKIP_WAITING") self.skipWaiting();
  if (event.data.type === "CHECK_FOR_UPDATE") {
    lastUpdateCheckAt = 0; // richiesta esplicita: niente throttle
    event.waitUntil(checkForUpdate());
  }
});

async function handleNavigation(request, url) {
  const scopePath = new URL(self.registration.scope).pathname;
  const isShellPage = url.pathname === scopePath || url.pathname.endsWith("/index.html");
  if (isShellPage) {
    // Shell cache-first: HTML e asset restano della stessa versione finché
    // l'utente non conferma l'aggiornamento (niente mix nuovo/vecchio).
    const shell = await caches.match("./index.html");
    if (shell) return shell;
  }
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) {
      if (isShellPage) {
        const cache = await caches.open(SHELL_CACHE);
        try { await cache.put("./index.html", fresh.clone()); } catch (_) { /* quota */ }
      }
      return fresh;
    }
    // 404/5xx su un percorso dentro lo scope: app a pagina singola,
    // meglio la shell cachata che la pagina di errore dell'hosting.
    if (url.pathname.startsWith(scopePath)) {
      const shell = await caches.match("./index.html");
      if (shell) return shell;
    }
    return fresh;
  } catch (_) {
    return (await caches.match("./index.html"))
      || (await caches.match("./offline.html"))
      || Response.error();
  }
}

async function handleAsset(event, request) {
  const shell = await caches.open(SHELL_CACHE);
  const runtime = await caches.open(RUNTIME_CACHE);
  const cached = (await shell.match(request)) || (await runtime.match(request));

  // Richieste Range (lettori PDF): da rete se possibile, cache come fallback offline.
  if (request.headers.has("range")) {
    try {
      const fresh = await fetch(request);
      if (fresh && (fresh.ok || fresh.status === 206)) return fresh;
      if (cached) return cached;
      return fresh;
    } catch (_) {
      if (cached) return cached;
      return new Response("", { status: 504, statusText: "Offline e risorsa non in cache" });
    }
  }

  // Cache-first dentro la versione: coerenza garantita, aggiornamento solo
  // tramite nuova CACHE_VERSION + conferma utente (niente mix vecchio/nuovo).
  if (cached) return cached;

  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) {
      try { await runtime.put(request, fresh.clone()); } catch (_) { /* quota: si continua senza cache */ }
    }
    return fresh;
  } catch (_) {
    if (request.destination === "document") {
      return (await caches.match("./offline.html")) || Response.error();
    }
    return new Response("", { status: 504, statusText: "Offline e risorsa non in cache" });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // mai intercettare/tracciare richieste esterne

  if (request.mode === "navigate") {
    event.waitUntil(checkForUpdate());
    event.respondWith(handleNavigation(request, url));
    return;
  }
  event.respondWith(handleAsset(event, request));
});
