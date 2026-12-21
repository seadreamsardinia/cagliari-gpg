"use strict";
/* CagliariGPG P2 service worker — offline completo, nessun tracking, nessuna notifica.
   Percorsi relativi: funziona in sottopercorso GitHub Pages (es. /repo/).
   IMPORTANTE per chi pubblica: aumentare CACHE_VERSION a ogni rilascio di contenuti/codice
   (es. dopo l'integrazione 460 domande/48 casi) così l'update prompt propone la nuova versione. */
const CACHE_VERSION = "cagliari-gpg-p2-v2";
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;

const CORE_ASSETS = [
  "./",
  "./index.html",
  "./offline.html",
  "./manifest.webmanifest",
  "./assets/app.css",
  "./assets/app.js",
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

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(CORE_ASSETS);
    // PDF dispense: elenco letto da lessons.json (data-driven), fallimenti singoli non bloccano l'installazione.
    try {
      const response = await fetch("./data/lessons.json", { cache: "no-cache" });
      if (response.ok) {
        const lessons = await response.json();
        const files = [...(lessons.dispense || []), ...(lessons.lessons || [])]
          .map((item) => item && item.file)
          .filter((file) => typeof file === "string" && file && !file.startsWith("http") && !file.startsWith("/"));
        await Promise.allSettled(files.map((file) => cache.add(`./${file.replace(/^\.\//, "")}`)));
      }
    } catch (_) { /* offline durante l'installazione: i PDF saranno cachati al primo uso online */ }
    // Niente skipWaiting automatico: l'aggiornamento parte solo dopo conferma dell'utente.
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("cagliari-gpg-") && !key.startsWith(CACHE_VERSION)).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // mai intercettare/tracciare richieste esterne

  if (request.mode === "navigate") {
    // Pagine: rete prima, poi shell cachata, poi pagina offline.
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        if (url.pathname.endsWith("/") || url.pathname.endsWith("/index.html")) {
          const cache = await caches.open(SHELL_CACHE);
          cache.put("./index.html", fresh.clone());
        }
        return fresh;
      } catch (_) {
        return (await caches.match("./index.html")) || (await caches.match("./offline.html")) || Response.error();
      }
    })());
    return;
  }

  // Asset/JSON/PDF/icone: stale-while-revalidate (veloce offline, aggiornati in background).
  event.respondWith((async () => {
    const cache = await caches.open(RUNTIME_CACHE);
    const shell = await caches.open(SHELL_CACHE);
    const cached = (await cache.match(request, { ignoreSearch: true })) || (await shell.match(request, { ignoreSearch: true }));
    const network = fetch(request).then(async (response) => {
      if (response && response.ok) {
        try { await cache.put(request, response.clone()); } catch (_) { /* quota: si continua senza cache */ }
      }
      return response;
    }).catch(() => null);
    if (cached) {
      event.waitUntil(network.catch(() => null));
      return cached;
    }
    const fresh = await network;
    if (fresh) return fresh;
    if (request.destination === "document") {
      return (await caches.match("./offline.html")) || Response.error();
    }
    return new Response("", { status: 504, statusText: "Offline e risorsa non in cache" });
  })());
});
