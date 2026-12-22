const CACHE='kinta-ecole-v8';
const SHELL=['/','/index.html','/app','/parents','/eleves','/app.webmanifest','/assets/icons/app-192.png','/assets/icons/app-512.png','/assets/css/styles.css','/assets/css/portail.css','/assets/js/devise.js','/assets/js/ecole-core.js','/assets/js/ecole-scolaire.js','/assets/js/mini-pdf.js','/assets/js/ecole-demo.js','/assets/js/app.js','/assets/js/mobile-money.js','/assets/js/ecole.js','/assets/js/ecole-peda.js','/assets/js/ecole-vie.js','/assets/js/ecole-admin.js','/assets/js/ecole-stats.js','/assets/js/ecole-espace.js','/assets/js/ecole-import.js','/assets/js/ecole-services.js','/assets/js/ecole-bureau.js','/assets/js/ecole-outils.js','/assets/img/famille-s.jpg','/assets/img/football-s.jpg','/assets/js/portail.js','/assets/vendor/chart.umd.min.js','/assets/icons/favicon.svg','/manifest.webmanifest'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||new URL(event.request.url).pathname.startsWith('/api/'))return;
  event.respondWith(fetch(event.request).then(response=>{const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));return response;}).catch(()=>caches.match(event.request,{ignoreSearch:true})));
});
