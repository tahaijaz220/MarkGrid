interface SwPreCacheEntry {
  url: string;
  revision: string | null;
}

interface SwExtendableEvent extends Event {
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwFetchEvent extends SwExtendableEvent {
  request: Request;
  respondWith: (response: Promise<Response> | Response) => void;
}

interface SwClients {
  claim: () => Promise<void>;
}

declare global {
  interface Window {
    __WB_MANIFEST?: SwPreCacheEntry[];
    skipWaiting?: () => Promise<void>;
    clients?: SwClients;
  }
}

const CACHE_NAME = "markgrid-app-v1";
const PRECACHE_URLS = (self.__WB_MANIFEST ?? []).map((entry) => entry.url);

self.addEventListener("install", (event) => {
  const extEvent = event as SwExtendableEvent;
  extEvent.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => (PRECACHE_URLS.length > 0 ? cache.addAll(PRECACHE_URLS) : undefined))
      .then(() => self.skipWaiting?.()),
  );
});

self.addEventListener("activate", (event) => {
  const extEvent = event as SwExtendableEvent;
  extEvent.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients?.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const fetchEvent = event as SwFetchEvent;
  const reqUrl = new URL(fetchEvent.request.url);
  if (reqUrl.origin !== self.location.origin || reqUrl.pathname.startsWith("/api/")) {
    return;
  }
  if (fetchEvent.request.mode === "navigate") {
    fetchEvent.respondWith(
      fetch(fetchEvent.request).catch(
        async () => (await caches.match("/index.html")) ?? Response.error(),
      ),
    );
  }
});

export {};
