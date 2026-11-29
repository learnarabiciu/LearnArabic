/* Test copy SW: push notifications only, no offline cache. */
self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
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
  e.waitUntil(clients.openWindow('/LearnArabic/test/'));
});
