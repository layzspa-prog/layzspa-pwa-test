const cacheName='layzspa-pages-test-shell-pages-test-1';
const shell=['./','./index.html','./style.css?v=pages-test-1','./home.css?v=pages-test-1','./bundle.js?v=pages-test-1','./app.webmanifest?v=pages-test-1',
 './stats-parity.css?v=pages-test-1','./schedule-parity.css?v=pages-test-1','./settings-parity.css?v=pages-test-1','./location-parity.css?v=pages-test-1','./android-typography.css?v=pages-test-1',
 './assets/roboto-latin.woff2','./assets/roboto-latin-ext.woff2',
 ...['icon192','icon512','layzspa_night_wallpaper','layzspa_night_airjet','layzspa_night_filtration','layzspa_night_heating']
   .map(name=>'./assets/'+name+'.png'),
 ...['wallpaper','airjet','filtration','heating'].map(name=>'./assets/layzspa_day_'+name+'.png'),
 ...['chlorine','filter','water'].map(name=>'./assets/layzspa_service_'+name+'.png'),
 ...['home','statistics','schedule','settings'].map(name=>'./assets/layzspa_nav_'+name+'.svg'),
 './assets/layzspa_ic_thermometer.svg'];
self.addEventListener('install',event=>event.waitUntil(
 caches.open(cacheName).then(cache=>cache.addAll(shell)).then(()=>self.skipWaiting())
));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(
 keys.filter(key=>key.startsWith('layzspa-pages-test-shell-')&&key!==cacheName).map(key=>caches.delete(key))
)).then(()=>self.clients.claim())));
const shellUrls=new Set(shell.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 if(event.request.mode==='navigate'&&new URL(event.request.url).pathname===new URL(self.registration.scope).pathname){
  event.respondWith(fetch(event.request).catch(()=>caches.open(cacheName).then(cache=>cache.match('./'))));
  return;
 }
 if(!shellUrls.has(event.request.url))return;
 event.respondWith(caches.open(cacheName).then(async cache=>
   (await cache.match(event.request))??fetch(event.request)));
});
