/* Local-only storage. The per-app namespace avoids collisions with other Pages apps. */
(() => {
  "use strict";
  const KEY = "capital79_snapshot_v1";
  const DB = "capital79-local-v1";
  const MARKER = "capital79_migrated_v1";
  const KEYS = ["financeData","income","capital79_reminders","capital79_cardColors",
    "capital79_rt","theme","capital79_previousMonthPinned"];
  let current = null, db = null, opened = false, localError = false, localCorrupt = false;
  let queue = Promise.resolve(), warning = "", legacy = false, recovered = false;
  const conflict = () => Object.assign(new Error("Dados alterados em outra aba. Feche as outras abas e reabra o aplicativo."), {conflict:true});
  const empty = () => ({version:1,revision:0,values:{}});
  const serial = v => JSON.stringify(v);
  const same = (a,b) => serial(a)===serial(b);
  function valid(v) {
    return v && v.version===1 && Number.isSafeInteger(v.revision) && v.revision>=0 &&
      v.values && typeof v.values==="object" && !Array.isArray(v.values) &&
      Object.entries(v.values).every(([k,x])=>KEYS.includes(k) && typeof x==="string");
  }
  function localRead(){
    try {
      const raw=localStorage.getItem(KEY);
      if(raw===null)return null;
      let v;try{v=JSON.parse(raw);}catch{localCorrupt=true;throw Error("Cópia local inválida");}
      if(!valid(v)){localCorrupt=true;throw Error("Cópia local inválida");}
      return v;
    }catch(e){localError=true;return null;}
  }
  function localWrite(value){
    try {
      const raw=serial(value); localStorage.setItem(KEY,raw);
      if(localStorage.getItem(KEY)!==raw)throw Error("Gravação local não confirmada");
      try{localStorage.setItem(MARKER,"1");}catch{}
      localError=false;localCorrupt=false;return true;
    }catch{localError=true;return false;}
  }
  function openDB(){
    if(!window.indexedDB)return Promise.reject(Error("IndexedDB indisponível"));
    return new Promise((resolve,reject)=>{
      let done=false;
      const req=indexedDB.open(DB,1);
      const timeout=setTimeout(()=>{done=true;reject(Error("Armazenamento demorou a abrir"));},3000);
      req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains("snapshots"))req.result.createObjectStore("snapshots");};
      req.onsuccess=()=>{clearTimeout(timeout);if(done){req.result.close();return;}done=true;resolve(req.result);};
      req.onerror=req.onblocked=()=>{clearTimeout(timeout);if(!done){done=true;reject(Error("IndexedDB indisponível"));}};
    });
  }
  async function readDB(){
    if(!db)return null;
    return new Promise((resolve,reject)=>{
      let value=null;
      const tx=db.transaction("snapshots","readonly");
      const req=tx.objectStore("snapshots").get("current");
      req.onsuccess=()=>{value=req.result??null;};
      tx.oncomplete=()=>{if(value!==null&&!valid(value))reject(Error("Cópia IndexedDB inválida"));else resolve(value);};
      tx.onerror=tx.onabort=()=>reject(Error("Falha ao ler IndexedDB"));
    });
  }
  async function putDB(expected,next,mirror){
    return new Promise((resolve,reject)=>{
      let tx, cause;
      try {tx=db.transaction("snapshots","readwrite",{durability:"strict"});}
      catch {try{tx=db.transaction("snapshots","readwrite");}catch(e){reject(e);return;}}
      const store=tx.objectStore("snapshots"), req=store.get("current");
      req.onsuccess=()=>{
        try{
          const old=req.result??null;
          if(old!==null&&!valid(old))throw Error("Cópia IndexedDB inválida");
          // Serializes writers inside the transaction. Never replace a newer or divergent record.
          if(old!==null&&!same(old,expected)&&!(old.revision<expected.revision&&mirror&&same(mirror,expected)))throw conflict();
          if(old===null&&expected.revision>0&&!(mirror&&same(mirror,expected)))throw conflict();
          store.put(next,"current");
        }catch(e){cause=e;tx.abort();}
      };
      tx.oncomplete=()=>resolve(true);
      tx.onerror=tx.onabort=()=>reject(cause||Error("Gravação IndexedDB não confirmada"));
    });
  }
  function legacyState(){
    // Legacy keys were generic, so only consult them once before a namespaced snapshot exists.
    const v=empty();
    try{for(const key of KEYS){const value=localStorage.getItem(key);if(value!==null)v.values[key]=value;}}
    catch{localError=true;}
    return v;
  }
  async function locked(fn){
    if(navigator.locks?.request)return navigator.locks.request("capital79-storage-v1",fn);
    return fn();
  }
  async function initialize(){
    if(opened)return;
    let mirror=localRead(), disk=null, diskError=false;
    try{db=await openDB();db.onversionchange=()=>{db.close();db=null;};disk=await readDB();}
    catch{diskError=true;if(db)db.close();db=null;}
    if(mirror&&disk&&mirror.revision===disk.revision&&!same(mirror,disk)){
      throw Error("Duas cópias locais divergentes. Nenhuma foi substituída. Preserve os dados e restaure um backup conferido.");
    }
    if(!mirror&&!disk&&(localCorrupt||diskError||localError)){
      throw Error("Não foi possível confirmar cópias locais. Nenhum dado foi alterado.");
    }
    if(mirror||disk){
      current=(!disk||mirror&&mirror.revision>disk.revision)?mirror:disk;
      recovered=!mirror||!disk||!same(mirror,disk);
      // Reconcile only with a proven valid current snapshot. No empty replacement.
      if(db&&(!disk||!same(disk,current))){
        try{await putDB(disk??empty(),current,mirror);}catch(e){if(e.conflict)throw e;db.close();db=null;}
      }
      localWrite(current);
    }else{
      let alreadyMigrated=false;try{alreadyMigrated=localStorage.getItem(MARKER)==="1";}catch{}
      current=alreadyMigrated?empty():legacyState();legacy=!alreadyMigrated;
      if(alreadyMigrated)warning="As duas cópias foram removidas. Importe um backup conferido.";
      // No data need be created yet; an actual legacy snapshot, however, should be backed up immediately.
      if(Object.keys(current.values).length){
        const next={version:1,revision:1,values:{...current.values}};
        if(db){try{await putDB(current,next,null);}catch(e){if(e.conflict)throw e;db.close();db=null;}}
        const ok=localWrite(next);
        if(!db&&!ok)throw Error("Dados locais não puderam ser protegidos. Nenhum original foi apagado.");
        current=next;
      }
    }
    warning=[warning,db?"":"IndexedDB indisponível.",localError?"Cópia redundante local indisponível.":""].filter(Boolean).join(" ");
    opened=true;
  }
  async function commit(changes){
    if(!opened||!current)throw Error("Armazenamento ainda não carregado.");
    if(!Object.entries(changes).every(([k,v])=>KEYS.includes(k)&&typeof v==="string"))throw Error("Alteração inválida");
    return locked(async()=>{
      const expected=current, mirror=localRead();
      if(mirror&&!same(mirror,expected)&&(!db||mirror.revision>=expected.revision))throw conflict();
      if(expected.revision>0&&!mirror&&!db)throw conflict();
      const next={version:1,revision:expected.revision+1,values:{...expected.values,...changes}};
      let durable=false;
      if(db){
        try{await putDB(expected,next,mirror);durable=true;}
        catch(e){if(e.conflict)throw e;db.close();db=null;if(expected.revision>0&&(!mirror||!same(mirror,expected)))throw Error("Não foi possível confirmar o estado anterior. Reabra o aplicativo.");}
      }
      // A DOM storage write is synchronous and verified; used as a fallback, with a visible warning.
      const mirrored=localWrite(next);
      if(!durable&&!mirrored)throw Error("Não foi possível confirmar nenhuma gravação. Dados não salvos.");
      current=next;
      warning=(durable?"":"Apenas uma cópia local disponível; faça backup.")+(mirrored?"":" Cópia redundante local indisponível.");
      return {durable,mirrored};
    });
  }
  function write(changes){
    const job=queue.then(()=>commit(changes));
    queue=job.catch(()=>{});return job;
  }
  function get(key){return current?.values?.[key]??null;}
  async function requestPersistence(){
    try {return !!(navigator.storage?.persist && await navigator.storage.persist());}catch{return false;}
  }
  async function persisted(){try{return !!(navigator.storage?.persisted&&await navigator.storage.persisted());}catch{return false;}}
  window.CapitalStore={initialize:()=>locked(initialize),write,get,persisted,requestPersistence,
    status:()=>({warning,legacy,recovered,revision:current?.revision??0,opened}),
    whenIdle:()=>queue};
})();
