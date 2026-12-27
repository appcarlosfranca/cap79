/* Local-only storage. The per-app namespace avoids collisions with other Pages apps. */
(() => {
  "use strict";
  const KEY = "capital79_snapshot_v1";
  const DB = "capital79-local-v1";
  const MARKER = "capital79_migrated_v1";
  const KEYS = ["financeData","income","capital79_reminders","capital79_cardColors",
    "capital79_rt","theme","capital79_previousMonthPinned"];
  let current = null, db = null, opened = false, localError = false, localCorrupt = false;
  let queue = Promise.resolve(), warning = "", legacy = false, recovered = false, conflictCopies = null;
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
  async function putDB(expected,next,mirror,archive=null){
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
          if(archive)store.add(archive,archive.id);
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
      conflictCopies={mirror,disk,localRaw:localStorage.getItem(KEY)};
      warning="Duas cópias locais divergentes. Nenhuma foi substituída. Escolha a recuperação após conferir e exportar as duas.";
      opened=true;return;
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

  function archiveRecord(kind,mirror,disk){
    let localRaw=null;try{localRaw=localStorage.getItem(KEY);}catch{throw Error("Não foi possível preservar a cópia local original.");}
    return {format:"capital79-recovery-v1",id:"archive:"+Date.now()+":"+Math.random().toString(36).slice(2),
      createdAt:new Date().toISOString(),kind,localRaw,indexedDB:disk,mirror};
  }
  function readRecoveryCopies(){
    if(!conflictCopies)return null;
    return {format:"capital79-recovery-v1",kind:"conflict",localRaw:conflictCopies.localRaw,
      indexedDB:JSON.parse(serial(conflictCopies.disk)),mirror:JSON.parse(serial(conflictCopies.mirror))};
  }
  async function archiveList(){
    if(!db)throw Error("Arquivo de segurança indisponível neste navegador.");
    return new Promise((resolve,reject)=>{
      const items=[],tx=db.transaction("snapshots","readonly");
      const req=tx.objectStore("snapshots").openCursor();
      req.onsuccess=()=>{const c=req.result;if(c){if(typeof c.key==="string"&&c.key.startsWith("archive:"))items.push(c.value);c.continue();}};
      tx.oncomplete=()=>resolve(items);
      tx.onerror=tx.onabort=()=>reject(Error("Não foi possível ler o arquivo de segurança."));
    });
  }
  // A destructive import or conflict decision always archives BOTH sources in the
  // same IndexedDB transaction as the replacement. There is no degraded fallback.
  async function replaceArchivedNow(changes,source=null,replaceAll=false,expectedRevision=null){
    return locked(async()=>{
      if(expectedRevision!==null&&current?.revision!==expectedRevision)throw conflict();
      if(!opened||!db)throw Error("Recuperação exige IndexedDB disponível. Nenhum dado foi substituído.");
      const mirror=localRead(),disk=await readDB();
      if(localError)throw Error("Não foi possível verificar a cópia local. Nada foi substituído.");
      let base,expected;
      if(conflictCopies){
        if(!same(mirror,conflictCopies.mirror)||!same(disk,conflictCopies.disk))throw conflict();
        base=source==="local"?mirror:source==="indexedDB"?disk:null;
        if(!base&&source!=="backup")throw Error("Escolha explicitamente a origem da recuperação.");
        expected=disk;
      }else{
        if(source!==null||!current)throw Error("Estado de recuperação inválido.");
        if((mirror&&!same(mirror,current))||(disk&&!same(disk,current)))throw conflict();
        // For an unsaved fresh store, both copies may be absent.
        if(current.revision>0&&!mirror&&!disk)throw conflict();
        base=current;expected=disk??empty();
      }
      if(!Object.entries(changes).every(([k,v])=>KEYS.includes(k)&&typeof v==="string"))throw Error("Alteração inválida.");
      const next={version:1,revision:Math.max(mirror?.revision??0,disk?.revision??0,current?.revision??0)+1,
        values:{...(replaceAll?{}:(base?.values??{})),...changes}};
      if(!valid(next))throw Error("Dados de recuperação inválidos.");
      const archive=archiveRecord(conflictCopies?"conflict":"import",mirror,disk);
      // Exact expected IndexedDB state, with local source checked under Web Locks.
      await putDB(expected,next,mirror,archive);
      const mirrored=localWrite(next);
      current=next;conflictCopies=null;
      warning=mirrored?"Estado anterior arquivado neste aparelho. Exporte a cópia de segurança.":"Estado anterior arquivado; espelho local indisponível. Exporte backup.";
      return {archived:true,mirrored};
    });
  }
  function replaceArchived(...args){
    const job=queue.then(()=>replaceArchivedNow(...args));queue=job.catch(()=>{});return job;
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
    status:()=>({warning,legacy,recovered,revision:current?.revision??0,opened,conflict:!!conflictCopies}),
    recoveryCopies:readRecoveryCopies,replaceArchived,archiveList,
    whenIdle:()=>queue};
})();
