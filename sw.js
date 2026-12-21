/* Service worker بسيط: يجلب أحدث نسخة من الإنترنت دائمًا، ويستخدم النسخة المحفوظة فقط عند انقطاع الاتصال */
const CACHE = 'taallum-arabic-v19';
const SHELL = ['./', 'index.html', 'style.css', 'script.js', 'platform-export-v1.js', 'export-zip-2.28.0.min.js', 'export-sha256-4.13.0.umd.min.js', 'manifest.json',
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE).then(c => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({type:'window'}))
      .then(cs => cs.forEach(c => c.navigate(c.url)))
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;      // لا نتدخل في Supabase ولا الخطوط ولا المكتبات

  e.respondWith(
    fetch(req,{cache:'no-cache'})
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(req).then(r => r || caches.match('index.html')))
  );
});

/* Web Push */
self.addEventListener('push',e=>{
  let d={};
  try{ d=e.data.json(); }catch(_){}
  e.waitUntil(self.registration.showNotification(d.title||'منصة تعلم العربية',{
    body:d.body||'',
    icon:'assets/icons/icon-192.png',
    dir:'rtl',
    lang:'ar'
  }));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(clients.openWindow('/LearnArabic/'));
});
