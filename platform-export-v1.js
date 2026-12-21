/* Candidate only: desktop platform originals, no Google or Drive access. */
(() => {
const MAX_FILE=200*1024**2, MAX_TOTAL=1024**3, MAX_ROWS=2000;
let enabled=false,busy=false,checked=null,pending=null;
function safe(s){
 let n=String(s||'ملف').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,'_').trim().replace(/^\.+|[ .]+$/gu,'');
 if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(n))n='_'+n;
 return Array.from(n||'ملف').slice(0,125).join('');
}
const byteHash=/^[a-f0-9]{64}$/u;
async function adminRole(){
 try{
  const c=db(),a=await c.auth.getUser();
  if(a.error||!a.data?.user?.id)return false;
  const r=await c.from('profiles').select('role').eq('id',a.data.user.id).single();
  return !r.error&&r.data?.role==='admin';
 }catch{return false;}
}
const defaultTransport={
  admin:adminRole,
  manifest:async t=>{
   const r=await db().rpc('admin_platform_export_manifest_v1',{p_teacher_id:t});
   if(r.error)throw Error('تعذر التحقق من صلاحية الإدارة أو قراءة قائمة أصول المنصة.');
   return r.data;
  },
  object:async(path,signal)=>{
   const session=await db().auth.getSession();
   if(session.error||!session.data?.session?.access_token)throw Error('انتهت جلسة الإدارة.');
   const encoded=path.split('/').map(encodeURIComponent).join('/');
   return fetch(`${SUPABASE_URL}/storage/v1/object/authenticated/teacher-uploads/${encoded}`,{
    method:'GET',headers:{Authorization:`Bearer ${session.data.session.access_token}`,apikey:SUPABASE_KEY},cache:'no-store',redirect:'error',signal
   });
  }
};
const transport=()=>defaultTransport;
const eligible=()=>isSecureContext&&typeof showSaveFilePicker==='function';
window.platformExportRefresh=async()=>{ enabled=!!(eligible()&&await transport().admin()); };
window.platformExportDirectoryAllowed=(uid='local-test')=>enabled&&(uid==='local-test'||(!!uid&&checked?.uid===uid));
window.platformExportPrepareReports=(uid,repaint)=>{
 if(!uid){enabled=false;checked=null;pending=null;return;}
 if(checked?.uid===uid&&Date.now()-checked.at<45000)return;
 if(pending?.uid===uid)return;
 enabled=false;
 const job={uid};pending=job;
 Promise.resolve(eligible()&&transport().admin()).then(pass=>{
  if(pending!==job||currentUser?.id!==uid)return;
  enabled=!!pass;checked={uid,at:Date.now()};
  if(enabled&&typeof repaint==='function')repaint();
 }).finally(()=>{if(pending===job)pending=null;});
};
window.downloadPlatformFiles=async btn=>{
 if(!enabled||busy)return;
 const t=btn.dataset.teacherId,b=btn.closest('.card-inner').querySelector('[data-bulk-status]');
 busy=true;btn.disabled=true;b.hidden=false;b.style.color='';b.style.background='';
 b.textContent='اختر مكان حفظ ملف ZIP على الكمبيوتر.';
 let target=null; const abort=new AbortController();
 try{
  if(!/^[-a-z0-9]{1,64}$/iu.test(t))throw Error('معرّف المعلم غير صالح.');
  const handle=await showSaveFilePicker({suggestedName:'learnarabic-platform-files.zip',types:[{description:'ZIP archive',accept:{'application/zip':['.zip']}}]});
  const list=await transport().manifest(t);
  if(!Array.isArray(list)||list.length>MAX_ROWS)throw Error('تعذرت قراءة قائمة الملفات.');
  const available=list.filter(f=>f.state==='platform');const out=list.filter(f=>f.state==='outside');const missing=list.filter(f=>f.state==='missing');
  if(list.length!==available.length+out.length+missing.length)throw Error('تعذر تصنيف بعض الملفات.');
  const description=`درايف فقط: ${out.length}، بلا أصل أو رابط درايف مسجّل: ${missing.length}.`;
  if(!available.length){b.textContent=`لا توجد أصول مخزّنة في المنصة لهذا المعلم. ${description}`;document.body.dataset.platformExport='empty';return;}
  let bytes=0;
  for(const f of available){
   if(!Number.isSafeInteger(f.size)||f.size<0||f.size>MAX_FILE||(f.recorded_size!=null&&f.recorded_size!==f.size))throw Error('أحد الأصول يتجاوز الحد أو لا يطابق الحجم المسجل.');
   if(typeof f.path!=='string'||!f.path.startsWith(t+'/')||f.path.split('/').some(x=>!x||x==='.'||x==='..'))throw Error('مسار غير صحيح؛ لم يُحفظ أي أرشيف.');
   if(f.trusted_sha256!=null&&!byteHash.test(f.trusted_sha256))throw Error('بصمة مسجلة غير صالحة.');
   bytes+=f.size;
  }
  if(bytes>MAX_TOTAL)throw Error('مجموع الملفات يتجاوز 1 GiB؛ لم يُحفظ أرشيف ناقص.');
  target=await handle.createWritable({keepExistingData:false});
  const w=new WritableStream({write:chunk=>target.write(chunk)},{highWaterMark:1});
  const z=new zip.ZipWriter(w,{level:0,useWebWorkers:false});
  const report=['تنزيل الأصول المخزّنة في المنصة فقط.',`تم تضمين ${available.length} من ${list.length} رفعة مسجلة. ${description}`,''];
  for(const [i,f] of available.entries()){
   b.textContent=`جاري حفظ الملف ${i+1} من ${available.length}…`;
   const r=await transport().object(f.path,abort.signal);
   if(!r.ok||!r.body)throw Error(`تعذرت قراءة الأصل رقم ${i+1}. لم يُحفظ أرشيف ناقص.`);
   const hasher=await hashwasm.createSHA256();let n=0,digest;
   const checked=r.body.pipeThrough(new TransformStream({transform(chunk,ctl){n+=chunk.byteLength;if(n>f.size)throw Error(`حجم الملف ${i+1} لا يطابق السجل.`);hasher.update(chunk);ctl.enqueue(chunk);},flush(){digest=hasher.digest('hex');if(n!==f.size||(f.trusted_sha256&&digest!==f.trusted_sha256))throw Error(`حجم أو بصمة الملف ${i+1} لا يطابق السجل.`);}}));
   const name=String(i+1).padStart(4,'0')+'-'+safe(f.name);
   await z.add('files/'+name,checked,{level:0,useWebWorkers:false,dataDescriptor:true});
   report.push([name,n,digest].join('\t'));
  }
  report.push('','ملفات مستبعدة من هذا التنزيل:');
  out.forEach(f=>report.push(`${safe(f.name)}\tمتاح عبر درايف خارج هذا التنزيل`));
  missing.forEach(f=>report.push(`${safe(f.name)}\tلا يوجد أصل أو رابط درايف مسجّل`));
  await z.add('نتيجة-التنزيل.txt',new zip.TextReader('\uFEFF'+report.join('\n')));
  await z.close();await target.close();target=null;
  b.style.color='#184f33';b.style.background='#e8f4ed';b.textContent=`حُفظ ${available.length} ملفًا من المنصة. لم يُنزّل ${out.length+missing.length}. ${description}`;document.body.dataset.platformExport='saved';
 }catch(e){
  abort.abort();if(target)try{await target.abort()}catch{}
  const cancelled=e?.name==='AbortError';document.body.dataset.platformExport=cancelled?'cancelled':'error';
  b.textContent=cancelled?'أُلغي التنزيل.':`لم يُحفظ ZIP: ${e?.message||'تعذر استكمال التنزيل.'}`;
 }finally{busy=false;btn.disabled=false;}
};
})();
