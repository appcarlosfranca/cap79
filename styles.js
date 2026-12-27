const months=["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];

let data={};
let lastStored, storageReady=false, financeSaving=false, dataInvalid=false;
function updateStorageStatus(extra=""){
  const element=document.getElementById("storageStatus");if(!element)return;
  const state=CapitalStore.status();
  const count=Object.values(data).reduce((n,rows)=>n+rows.length,0);
  element.textContent=[state.warning,extra,
    state.conflict?"Modo recuperação: gravações normais bloqueadas.":count?count+" lançamentos no aparelho.":"Nenhum lançamento carregado. Se faltarem dados, importe seu backup conferido.",
    "Mantenha o backup fora do navegador."
  ].filter(Boolean).join(" ");
}
async function writeState(changes){
  try{await CapitalStore.write(changes);updateStorageStatus();return true;}
  catch(error){alert("Alteração não salva. "+error.message);updateStorageStatus("Gravação não confirmada.");return false;}
}
async function protectStorage(){
  const ok=await CapitalStore.requestPersistence();
  updateStorageStatus(ok?"Armazenamento persistente autorizado.":"O navegador não concedeu armazenamento persistente. Exporte backup.");
}

function monthlyData(source){
  if(!source || typeof source !== "object" || Array.isArray(source)) throw Error("Formato inválido");
  // Arrays descartam propriedades como DEZ-2026 na serialização JSON.
  const result = {};
  for(const [key, rows] of Object.entries(source)){
    if(!/^[A-Z]{3}-[0-9]{4,5}$/.test(key) || !months.includes(key.slice(0,3)) ||
       !Array.isArray(rows) || !rows.every(row=>row && typeof row==="object" && Number.isFinite(Number(row.value))))
      throw Error("Dados mensais inválidos");
    result[key]=rows.map(row=>{
      if(!["vista","recorrente","parcelado"].includes(row.type) ||
         !["string","number"].includes(typeof row.value) || !String(row.value).trim() ||
         typeof row.payer!=="string" || (row.card!=null && typeof row.card!=="string"))
        throw Error("Lançamento inválido");
      return {...row,value:Number(row.value)};
    });
  }
  return result;
}
let showFutureFiveYears = false;
let showPastFiveYears = false;
let showPreviousMonth = false;
const pin="8888";
document.addEventListener("DOMContentLoaded", () => {
  const input = document.getElementById("pinInput");

  if(input){
    input.addEventListener("input", () => {
      if(input.value === pin){
        confirmPin();
      }
    });
  }
});

/* ================= PIN ================= */
function confirmPin(){
  if(!storageReady)return alert("Aguarde os dados locais.");
  if(document.getElementById("pinInput").value === pin){

    try{localStorage.setItem("capital79_auth","true");}catch{}

document.getElementById("pinLock").classList.add("hidden");    document.getElementById("mainApp").classList.remove("hidden");
    document.getElementById("monthsContainer").classList.remove("hidden");
    document.getElementById("footerControls").classList.remove("hidden");

    if(CapitalStore.status().conflict)showRecovery();else generateMonths();updateStorageStatus();
  }
}

/* ================= TEMA ================= */
let themes = [
  "dark",
  "light",
  "bordeaux",
  "execemerald",
  "titanium",
  "parisian",
  "nexus"
];

let currentThemeIndex = 0;

async function toggleTheme(){

  currentThemeIndex++;
  if(currentThemeIndex >= themes.length){
    currentThemeIndex = 0;
  }

  const theme = themes[currentThemeIndex];

  document.body.className = "";
  document.body.classList.add(theme);

  if(!await writeState({theme}))location.reload();
}

/* ================= MODAL ================= */
let expensePeriodInitialized = false;
function openModal(){
  if (!expensePeriodInitialized) {
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth()+1, 1);
    expenseMonth.value = months[next.getMonth()];
    document.getElementById("expenseYear").value = next.getFullYear();
    expensePeriodInitialized = true;
  }
  document.getElementById("expenseStatus").textContent = "";
  document.body.classList.add("modal-open");
  modal.classList.remove("hidden");
}

function closeModal(){
  document.body.classList.remove("modal-open");
  modal.classList.add("hidden");
}

/* ================= VISIBILIDADE ================= */
function handleType(){
  const t=expenseType.value;
  expenseCard.classList.toggle("hidden",t!=="parcelado");
  expenseInstallments.classList.toggle("hidden",t!=="parcelado");
  handleInstallments();
  handleCard();
}
function handlePayer(){
  otherPayer.classList.toggle("hidden",expensePayer.value!=="Outro");
}

function handleCard(){
  otherCard.classList.toggle("hidden",expenseType.value!=="parcelado" || expenseCard.value!=="Outro");
}

/* ================= SALVAR ================= */
async function saveExpense(){
  if(financeSaving||!storageReady)return;
  if(dataInvalid||CapitalStore.status().conflict)return alert("Dados incompatíveis. Restaure um backup conferido.");
  document.getElementById("expenseStatus").textContent="";
  const value=Number(expenseValue.value);
  const cents=Math.round(value*100);
  if(!Number.isSafeInteger(cents)||Math.abs(cents-value*100)>0.00001) return alert("Use até duas casas decimais.");
  if(!Number.isFinite(value) || value <= 0) return alert("Valor inválido");

  const type=expenseType.value;
  const payer=expensePayer.value==="Outro"?otherPayer.value:expensePayer.value;
  const card=type==="parcelado"?(expenseCard.value==="Outro"?otherCard.value.trim():expenseCard.value):"";
  if(!payer.trim() || (type==="parcelado"&&!card)) return alert("Preencha o pagador e o cartão selecionados.");
  const month=expenseMonth.value;
const year = Number(document.getElementById("expenseYear").value);
  if (!Number.isInteger(year) || year < 1900 || year > 9999) return alert("Ano inválido");

  const before=JSON.stringify(data);
  document.getElementById("expenseStatus").textContent="";
  if(type==="parcelado"){
    let installments;

if(expenseInstallments.value === "outro"){
  installments = Number(customInstallments.value);
} else {
  installments = parseInt(expenseInstallments.value);
}

    if (!Number.isInteger(installments) || installments < 1 || installments > 1200) return alert("Quantidade de parcelas inválida (1 a 1200)");
    const base=months.indexOf(month);
    if(cents<installments || year+Math.floor((base+installments-1)/12)>9999) return alert("Confira o valor, as parcelas e o ano final.");
    const part=Math.floor(cents/installments);

    for(let i=0;i<installments;i++){
      const m=months[(base+i)%12];
      const y=year+Math.floor((base+i)/12);
      const key=`${m}-${y}`;
      if(!data[key]) data[key]=[];
      data[key].push({value:(part+(i<cents%installments?1:0))/100,type,payer,card});
    }
  }
  else if(type==="recorrente"){
    if(year===9999 && month!=="JAN") return alert("Ano final inválido.");
    for(let i=0;i<12;i++){
      const d=new Date(year,months.indexOf(month)+i,1);
      const key=`${months[d.getMonth()]}-${d.getFullYear()}`;
      if(!data[key]) data[key]=[];
      data[key].push({value,type,payer,card});
    }
  }
  else{
    const key=`${month}-${year}`;
    if(!data[key]) data[key]=[];
    data[key].push({value,type,payer,card});
  }

  financeSaving=true;
  try{if(!await persist()){ data=JSON.parse(before);updateStorageStatus("Gravação não confirmada."); return; }}finally{financeSaving=false;}
  generateMonths();updateStorageStatus();
  expenseValue.value = "";
  document.getElementById("expenseStatus").textContent = `Salvo em ${month}/${year}.`;
  expenseValue.focus();
}

/* ================= TOGGLE DETALHES ================= */
function toggleDetails(id, btn){
  const el = document.getElementById(id);
  if(!el) return;

  if(el.classList.contains("hidden")){
    el.classList.remove("hidden");
    btn.innerText = "[-]";
  } else {
    el.classList.add("hidden");
    btn.innerText = "[+]";
  }
}

/* ================= GERAR MESES ================= */
function generateMonths(){
const btn = document.getElementById("btnPreviousMonth");
if(btn){
  btn.innerText = showPreviousMonth
    ? "📌 Desafixar mês anterior"
    : "📌 Fixar mês anterior";
}

  const container=document.getElementById("monthsContainer");
  container.innerHTML="";

  const now = new Date();

  // MÊS SEGUINTE AO ATUAL
  let startOffset = 1; // padrão: próximo mês
let totalMonths = 12;

if(showFutureFiveYears){
  totalMonths = 60;
}

if(showPastFiveYears){
  startOffset = -60;
  totalMonths = 60;
}

if(showPreviousMonth && !showPastFiveYears){
  startOffset = -1;
  totalMonths = showFutureFiveYears ? 62 : 14; 
}

const startDate = new Date(now.getFullYear(), now.getMonth() + startOffset, 1);

  const periods = new Set();
  for(let i=0;i<totalMonths;i++){
    const d = new Date(startDate.getFullYear(), startDate.getMonth() + i, 1);
    periods.add(d.getFullYear()*12+d.getMonth());
  }
  for (const [key, entries] of Object.entries(data)) {
    if (!Array.isArray(entries) || !entries.length) continue;
    const [m,y] = key.split("-");
    if (months.includes(m) && /^\d{4}$/.test(y)) periods.add(Number(y)*12+months.indexOf(m));
  }
  for (const period of [...periods].sort((a,b)=>a-b)) {
    const d = new Date(Math.floor(period/12), period%12, 1);

    const monthIndex = d.getMonth();
    const year = d.getFullYear();

    const key=`${months[monthIndex]}-${year}`;

    const entries = data[key] || [];
    const vista = entries.filter(e=>e.type==="vista");
    const parcelado = entries.filter(e=>e.type==="parcelado");
    const recorrente = entries.filter(e=>e.type==="recorrente");

    const sum = arr => arr.reduce((s,e)=>s+e.value,0);

    const totalVista = sum(vista);
    const totalParcelado = sum(parcelado);
    const totalRecorrente = sum(recorrente);
    const total = totalVista + totalParcelado + totalRecorrente;

    const meu = entries
      .filter(e=>e.payer==="Carlos França")
      .reduce((s,e)=>s+e.value,0);

    const saldo=(parseFloat(totalIncome.value)||0)-meu;

    const card=document.createElement("div");
    card.className="month-card";

const savedColors = readColors();

if(savedColors[key]){
  card.style.setProperty(
    "--neon-color",
    savedColors[key]
  );
}

    card.innerHTML=`

  <div class="month-header">
    <h3>${months[monthIndex]} ${year.toString()}</h3>

    <span 
      class="color-picker-icon"
      onclick="cycleCardColor('${key}')"
      title="Alterar cor da borda">
      🎨
    </span>
  </div>

      <div class="month-line"><strong>Total:</strong><span>R$ ${total.toFixed(2)}</span></div>
      <hr style="opacity:0.08;margin:12px 0">
      ${renderCategory("À Vista", totalVista, vista, `vista-${key}`, key)}
      ${renderCategory("Parcelado", totalParcelado, parcelado, `parcelado-${key}`, key)}
      ${renderCategory("Recorrente", totalRecorrente, recorrente, `recorrente-${key}`, key)}
      <hr style="opacity:0.08;margin:12px 0">
      <div class="month-line"><strong>Meu Valor:</strong><span>R$ ${meu.toFixed(2)}</span></div>
      <div class="month-line"><strong>Saldo Atual:</strong><span>R$ ${saldo.toFixed(2)}</span></div>
      <div class="month-actions">
        <button class="btn-minimal" onclick="clearMonth('${key}')">
          Limpar mês
        </button>
      </div>
    `;

    container.appendChild(card);
  }

  updateTop();
}

/* ================= RENDER CATEGORY ================= */
function safeText(value){
  return String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
}
function renderCategory(title,total,items,id,key){

  const detailsHTML = items.map((e)=>{

    const originalIndex = data[key].findIndex(item => item === e);

    return `
      <div class="month-entry" style="
        margin:6px 0;
        padding:4px 0;
        border-bottom:1px solid rgba(255,255,255,0.06);
        font-size:12px;
        opacity:0.75;
      ">
        R$ ${e.value.toFixed(2)} • ${safeText(e.card||"")} ${e.card?"•":""} ${safeText(e.payer)}
        <span 
          onclick="deleteExpense('${key}',${originalIndex})"
          style="cursor:pointer;color:#ff4d4d;margin-left:6px;font-size:12px">
          🗑
        </span>
      </div>
    `;

  }).join("");

  return `
    <div class="month-category" style="
      display:flex;
      justify-content:space-between;
      align-items:center;
      margin-top:12px;
    ">
      <strong>${title}</strong>
      <div style="display:flex;align-items:center;gap:6px;">
        <span>R$ ${total.toFixed(2)}</span>
        <span 
          onclick="toggleDetails('${id}',this)"
          style="
            cursor:pointer;
            color:#d4af37;
            font-weight:bold;
          "
        >
          [+]
        </span>
      </div>
    </div>

    <div id="${id}" class="hidden">
      ${detailsHTML}
    </div>
  `;
}

/* ================= TOPO ================= */
function updateTop(){

  const now = new Date();
  const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);

  const key = `${months[nextMonth.getMonth()]}-${nextMonth.getFullYear()}`;

  const income = parseFloat(totalIncome.value) || 0;

  const monthData = data[key] || [];

  const total = monthData.reduce((s,e)=>s+e.value,0);

  const meu = monthData
    .filter(e=>e.payer==="Carlos França")
    .reduce((s,e)=>s+e.value,0);

  currentExpense.innerText=`R$ ${total.toFixed(2)}`;
  balance.innerText=`R$ ${(income - meu).toFixed(2)}`;
}

/* ================= CONTROLES ================= */
function toggleFutureFiveYears(){
  showFutureFiveYears = !showFutureFiveYears;
  showPastFiveYears = false;
  generateMonths();
}

function togglePastFiveYears(){
  showPastFiveYears = !showPastFiveYears;
  showFutureFiveYears = false;
  generateMonths();
}

async function togglePreviousMonth(){

  showPreviousMonth = !showPreviousMonth;

  showFutureFiveYears = false;
  showPastFiveYears = false;

  // 🔒 Persistência real
  if(!await writeState({capital79_previousMonthPinned:String(showPreviousMonth)})){showPreviousMonth=!showPreviousMonth;}

  generateMonths();
}

async function clearMonth(key){
  if(financeSaving||dataInvalid||!storageReady||!data[key]?.length)return;
  if(confirm("Limpar mês?")){
    const previous=data[key];
    delete data[key];financeSaving=true;
    try{if(!await saveMonths())data[key]=previous;}finally{financeSaving=false;}
    generateMonths();updateStorageStatus();
  }
}

function triggerImport(){
  document.getElementById("hiddenImport").click();
}

function checkReminders(list){
  if(!Array.isArray(list)) throw Error("Lembretes inválidos");
  return list.map(r=>{
    if(typeof r?.name!=="string" || !["string","number"].includes(typeof r.value) ||
       !Number.isFinite(Number(r.value)) || Number(r.value)<=0) throw Error("Lembrete inválido");
    return {...r,value:Number(r.value)};
  });
}
function checkColors(colors){
  if(!colors || typeof colors!=="object" || Array.isArray(colors) ||
     Object.values(colors).some(v=>typeof v!=="string" || !/^#[0-9a-f]{6}$/i.test(v))) throw Error("Cores inválidas");
  return colors;
}
function readColors(){
  try{return checkColors(JSON.parse(CapitalStore.get("capital79_cardColors")||"{}"));}
  catch{return {};}
}

function countRemoved(before,after){
  // Multiset comparison: duplicate purchases are not silently deduplicated or merged.
  const fingerprint=row=>JSON.stringify(Object.keys(row).sort().map(k=>[k,row[k]]));
  let missing=0;
  for(const [month,rows] of Object.entries(before)){
    const counts=new Map();
    for(const row of after[month]??[]){const k=fingerprint(row);counts.set(k,(counts.get(k)||0)+1);}
    for(const row of rows){const k=fingerprint(row),n=counts.get(k)||0;if(n)counts.set(k,n-1);else missing++;}
  }
  return missing;
}
function downloadJSON(value,label){
  const blob=new Blob([JSON.stringify(value,null,2)],{type:"application/json"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);
  a.download="capital79-"+label+"-"+new Date().toISOString().replace(/[:.]/g,"-")+".json";
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
function showRecovery(){
  dataInvalid=true;
  document.getElementById("mainApp").classList.add("hidden");
  document.getElementById("monthsContainer").classList.add("hidden");
  document.getElementById("footerControls").classList.add("hidden");
  const panel=document.getElementById("recoveryPanel");panel.classList.remove("hidden");
  let copies;try{copies=CapitalStore.recoveryCopies();}catch(e){panel.querySelector("#recoverySummary").textContent=e.message;return;}
  for(const [name,value] of [["local",copies?.mirror],["indexedDB",copies?.indexedDB]]){
    let description="Cópia indisponível";
    try{const rows=monthlyData(JSON.parse(value.values.financeData||"{}"));
      const money=n=>Number(n).toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
      const list=Object.entries(rows).filter(([,v])=>v.length).map(([k,v])=>k+": "+v.length+" ("+money(v.reduce((sum,row)=>sum+Number(row.value),0))+")").join(", ");
      const detail=document.querySelector("#details-"+name);detail.textContent=Object.entries(rows).map(([k,entries])=>k+"\n"+entries.map(r=>money(r.value)+" | "+r.type+" | "+r.payer+" | "+(r.card||"")).join("\n")).join("\n\n").slice(0,250000);
      description="Revisão "+value.revision+" — "+Object.values(rows).reduce((n,v)=>n+v.length,0)+" lançamentos. "+list;
    }catch{description="Cópia incompatível: exporte o conteúdo original antes de restaurar.";
      document.querySelector("#choose-"+name).disabled=true;}
    document.querySelector("#summary-"+name).textContent=description;
  }
}
async function exportRecovery(){
  if(!CapitalStore.status().conflict)return;
  try{downloadJSON(CapitalStore.recoveryCopies(),"copias-conflitantes-originais");}
  catch(e){alert("Não foi possível exportar. "+e.message);}
}
async function chooseRecovery(source){
  if(financeSaving||!CapitalStore.status().conflict)return;
  try{
    const copies=CapitalStore.recoveryCopies(),v=source==="local"?copies.mirror:copies.indexedDB;
    monthlyData(JSON.parse(v.values.financeData||"{}"));
    if(!confirm("Manter a cópia "+(source==="local"?"localStorage":"IndexedDB")+" como ativa? As duas cópias originais serão preservadas no arquivo de segurança local antes da substituição."))return;
    financeSaving=true;await CapitalStore.replaceArchived({},source);location.reload();
  }catch(e){alert("Recuperação não efetuada. "+e.message);}
  finally{financeSaving=false;}
}

let safetyEntries=[];
async function showSafetyArchive(){
  try{
    const archives=await CapitalStore.archiveList();
    safetyEntries=[];
    for(const a of archives){
      for(const [source,snapshot] of [["localStorage",a.mirror],["IndexedDB",a.indexedDB]]){
        if(!snapshot?.values)continue;
        if(safetyEntries.some(e=>e.id===a.id&&JSON.stringify(e.snapshot)===JSON.stringify(snapshot)))continue;
        try{const rows=monthlyData(JSON.parse(snapshot.values.financeData||"{}"));
          safetyEntries.push({id:a.id,source,snapshot,createdAt:a.createdAt,count:Object.values(rows).reduce((n,v)=>n+v.length,0)});
        }catch{}
      }
    }
    if(!safetyEntries.length)return alert("Não há cópias compatíveis no arquivo de segurança.");
    const select=document.getElementById("safetySelection");select.replaceChildren();
    safetyEntries.forEach((entry,i)=>{const opt=document.createElement("option");opt.value=String(i);
      opt.textContent=entry.createdAt+" | "+entry.source+" | rev. "+entry.snapshot.revision+" | "+entry.count+" lançamento(s)";select.append(opt);});
    document.getElementById("safetyPanel").classList.remove("hidden");
  }catch(e){alert(e.message);}
}
async function restoreSafetySelection(){
  if(financeSaving||CapitalStore.status().conflict)return alert("Resolva as cópias conflitantes antes de restaurar o arquivo.");
  const entry=safetyEntries[Number(document.getElementById("safetySelection").value)];
  if(!entry)return;
  await CapitalStore.whenIdle();
  const state=CapitalStore.status();
  if(!confirm("Restaurar cópia arquivada de "+entry.createdAt+" com "+entry.count+" lançamento(s)? O estado agora ativo será também arquivado antes da substituição."))return;
  financeSaving=true;
  try{await CapitalStore.replaceArchived(entry.snapshot.values,null,true,state.revision);location.reload();}
  catch(e){alert("Restauração não efetuada. "+e.message);}
  finally{financeSaving=false;}
}
function downloadSnapshotBackup(snapshot,label){
  const v=snapshot.values;
  try{
    const backup={financeData:monthlyData(JSON.parse(v.financeData||"{}"))};
    for(const [field,key] of [["income","income"],["rt","capital79_rt"],["theme","theme"]])if(Object.hasOwn(v,key))backup[field]=v[key];
    for(const [field,key] of [["reminders","capital79_reminders"],["cardColors","capital79_cardColors"]])if(Object.hasOwn(v,key))backup[field]=JSON.parse(v[key]);
    if(Object.hasOwn(v,"capital79_previousMonthPinned"))backup.previousMonthPinned=v.capital79_previousMonthPinned==="true";
    downloadJSON(backup,label);
  }catch(e){alert("Não foi possível converter a cópia em backup. Exporte os originais: "+e.message);}
}

function downloadSafetySelection(){
  const entry=safetyEntries[Number(document.getElementById("safetySelection").value)];
  if(entry)downloadSnapshotBackup(entry.snapshot,"copia-arquivada");
}
function downloadConflictSource(source){
  try{const copies=CapitalStore.recoveryCopies();if(!copies)return;downloadSnapshotBackup(source==="local"?copies.mirror:copies.indexedDB,"backup-"+source);}
  catch(e){alert("Não foi possível exportar cópia: "+e.message);}
}
async function exportSafetyArchive(){
  try{const archives=await CapitalStore.archiveList();
    if(!archives.length)return alert("Ainda não há cópias arquivadas.");
    downloadJSON({format:"capital79-safety-archives-v1",archives},"arquivo-de-seguranca");
  }catch(e){alert(e.message);}
}

function importData(e){
  if(financeSaving||!storageReady)return;
  const file=e.target.files[0];
  e.target.value="";
  if(!file) return;
  const reader=new FileReader();
  financeSaving=true;
  reader.onerror=()=>{financeSaving=false;alert("Não foi possível ler o arquivo.");};
  reader.onload=async()=>{
    try{
      const src=JSON.parse(reader.result);
      const full=Object.hasOwn(src,"financeData");
      const next=monthlyData(full?src.financeData:src);
      const count=Object.values(next).reduce((sum,rows)=>sum+rows.length,0);
      if(!count) throw Error("Backup sem lançamentos");
      const changes={financeData:JSON.stringify(next)};
      if(full){
        for(const [field,key] of [["income","income"],["rt","capital79_rt"]]){
          if(Object.hasOwn(src,field)){
            const v=src[field];
            if(!["number","string"].includes(typeof v) || (v!=="" && (!String(v).trim() || !Number.isFinite(Number(v))))) throw Error("Receita inválida");
            changes[key]=v===""?"":String(Number(v));
          }
        }
        if("reminders" in src) changes.capital79_reminders=JSON.stringify(checkReminders(src.reminders));
        if("cardColors" in src) changes.capital79_cardColors=JSON.stringify(checkColors(src.cardColors));
        if("theme" in src){
          if(src.theme!=="" && !themes.includes(src.theme)) throw Error("Tema inválido");
          changes.theme=src.theme;
        }
        if("previousMonthPinned" in src){
          if(typeof src.previousMonthPinned!=="boolean") throw Error("Fixação inválida");
          changes.capital79_previousMonthPinned=String(src.previousMonthPinned);
        }
      }
      await CapitalStore.whenIdle();
      const state=CapitalStore.status(), conflict=state.conflict;
      const currentCount=Object.values(data).reduce((n,rows)=>n+rows.length,0);
      const missing=countRemoved(data,next);
      const description=conflict?"As duas cópias conflitantes serão arquivadas antes de substituir por "+count+" lançamentos do arquivo.": 
        "Backup: "+count+" lançamentos. Atualmente: "+currentCount+". "+missing+" lançamento(s) atualmente presentes não constam do arquivo e deixarão a visão atual. O estado anterior será arquivado automaticamente no navegador antes da substituição. Não há mesclagem.";
      if(!confirm(description+" Confirmar substituição?"))return;
      await CapitalStore.replaceArchived(changes,conflict?"backup":null,false,conflict?null:state.revision);
    }catch(err){
      return alert("Importação cancelada. "+err.message);
    }finally{financeSaving=false;}
    location.reload();
  };
  reader.readAsText(file);
}

/* ================= INIT ================= */
(async function init(){
  try{await CapitalStore.initialize();}
  catch(e){
    alert("Não foi possível carregar os dados. "+e.message);
    return;
  }
  const d = CapitalStore.get("financeData");
  lastStored=d;
  try { if(d) data=monthlyData(JSON.parse(d)); }
  catch {
    lastStored=undefined;dataInvalid=true;
    alert("Dados locais incompatíveis. Gravação bloqueada para preservar o original. Restaure um backup conferido.");
  }

  const inc = CapitalStore.get("income");
  if(inc) totalIncome.value = inc;

  const savedTheme = CapitalStore.get("theme");
  if(themes.includes(savedTheme)){
    document.body.classList.add(savedTheme);
    currentThemeIndex = themes.indexOf(savedTheme);
  }

  // 🔒 Restaurar mês anterior fixado
  const pinned = CapitalStore.get("capital79_previousMonthPinned");
  if(pinned === "true"){
    showPreviousMonth = true;
  }

  storageReady=true;
  if(CapitalStore.status().conflict)dataInvalid=true;
  let isAuth=null;try{isAuth=localStorage.getItem("capital79_auth");}catch{}
  updateStorageStatus(CapitalStore.status().recovered?"Cópia local recuperada.":"");

  if(isAuth === "true"){
document.getElementById("pinLock").classList.add("hidden");    document.getElementById("mainApp").classList.remove("hidden");
    document.getElementById("monthsContainer").classList.remove("hidden");
    document.getElementById("footerControls").classList.remove("hidden");
    if(CapitalStore.status().conflict)showRecovery();else generateMonths();updateStorageStatus();
  }

})();

/* ================= PDF GRÁFICO ANUAL ================= */

function generateAnnualPDF(){
  if (!window.jspdf || !window.jspdf.jsPDF) {
    alert('Biblioteca de PDF indisponível. Conecte-se à internet e recarregue o aplicativo.');
    return;
  }
  const years = [...new Set(Object.keys(data)
    .filter(k => /^(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)-\d{4}$/.test(k) && Array.isArray(data[k]) && data[k].length)
    .map(k => Number(k.split('-')[1])))].sort((a,b)=>a-b);
  if (!years.length) return alert('Sem lançamentos para gerar o PDF.');
  const doc = new window.jspdf.jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true,putOnlyUsedFonts:true});
  const money = n => n.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
  const income = Number(totalIncome.value)||0;
  const widths = [18,28,28,28,28,28,28];
  const headers = ['Mês','À vista','Parcelado','Recorrente','Total','Meu valor','Saldo*'];
  const margin = 12, bottom = 282, rowH = 5.4;
  let y = 0;
  function pageHeader(){
    doc.setTextColor(24,32,44); doc.setFont('helvetica','bold'); doc.setFontSize(15);
    doc.text('CAPITAL 79 | Relatório financeiro',margin,15);
    doc.setFont('helvetica','normal'); doc.setFontSize(8);
    doc.text('Valores em R$ | Receita de referência: R$ '+money(income),margin,20);
    doc.text('* Saldo mensal = receita de referência atual - meu valor. Não representa receita histórica.',margin,24);
    y=30;
  }
  function row(values,kind){
    const header=kind==='header', total=kind==='total';
    if(header||total||kind==='stripe'){
      doc.setFillColor(...(header?[35,45,58]:total?[225,230,235]:[247,248,250]));
      doc.rect(margin,y,186,rowH,'F');
    }
    doc.setTextColor(...(header?[255,255,255]:[25,32,40]));
    doc.setFont('helvetica',header||total?'bold':'normal');
    let x=margin;
    values.forEach((v,i)=>{
      const s=String(v); let size=8;
      doc.setFontSize(size);
      while(doc.getTextWidth(s)>widths[i]-2.4 && size>4){size-=0.25;doc.setFontSize(size);}
      doc.text(s,i===0?x+1.2:x+widths[i]-1.2,y+3.7,{align:i===0?'left':'right'});
      x+=widths[i];
    });
    y+=rowH;
  }
  pageHeader();
  for(const year of years){
    const rows=[];
    const totals=[0,0,0,0,0];
    for(const month of months){
      const entries=data[`${month}-${year}`]||[];
      if(!entries.length) continue;
      const sum=type=>entries.filter(e=>e.type===type).reduce((s,e)=>s+(Number(e.value)||0),0);
      const total=entries.reduce((s,e)=>s+(Number(e.value)||0),0);
      const mine=entries.filter(e=>e.payer==='Carlos França').reduce((s,e)=>s+(Number(e.value)||0),0);
      const vals=[sum('vista'),sum('parcelado'),sum('recorrente'),total,mine];
      vals.forEach((v,i)=>totals[i]+=v);
      rows.push([month,...vals.map(money),money(income-mine)]);
    }
    const needed=7+(rows.length+2)*rowH+3;
    if(y+needed>bottom){doc.addPage();pageHeader();}
    doc.setFont('helvetica','bold'); doc.setFontSize(11); doc.setTextColor(35,45,58);
    doc.text(String(year),margin,y+4); y+=7;
    row(headers,'header');
    rows.forEach((r,i)=>row(r,i%2===0?'stripe':'normal'));
    row(['TOTAL',...totals.map(money),'—'.replace('—','-')],'total'); y+=3;
  }
  const count=doc.getNumberOfPages();
  for(let p=1;p<=count;p++){
    doc.setPage(p);doc.setFont('helvetica','normal');doc.setFontSize(7);doc.setTextColor(100,100,100);
    doc.text('CAPITAL 79 | Carlos França',margin,290);
    doc.text(`${p}/${count}`,198,290,{align:'right'});
  }
  doc.save('Capital79_Relatorio_Financeiro.pdf');
}

async function exportData(){
  if(!storageReady||dataInvalid||financeSaving)return alert("Confira os dados locais antes de exportar.");
  await CapitalStore.whenIdle();
  if(!Object.values(data).some(rows=>rows.length))return alert("Nenhum lançamento carregado. Backup vazio não será gerado para evitar substituir seu backup válido.");
  let savedReminders;
  try{savedReminders=checkReminders(JSON.parse(CapitalStore.get("capital79_reminders")||"[]"));}
  catch{return alert("Lembretes inválidos. Backup completo indisponível.");}

  const backup = {
    financeData: monthlyData(data),
    income: CapitalStore.get("income") || "",
    reminders: savedReminders,
    cardColors: readColors(),
    rt: CapitalStore.get("capital79_rt") || "",
    theme: CapitalStore.get("theme") || "",
    previousMonthPinned: showPreviousMonth
  };

  const blob = new Blob(
    [JSON.stringify(backup, null, 2)],
    {type:"application/json"}
  );

  const a=document.createElement("a");
  a.href=URL.createObjectURL(blob);
  a.download="capital79-backup-completo-"+new Date().toISOString().replace(/[:.]/g,"-")+".json";
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}

async function deleteExpense(key, index){
  if(financeSaving||dataInvalid||!storageReady||!data[key]||index<0||index>=data[key].length)return;

  const previous=data[key].slice();
  data[key].splice(index,1);

  if(data[key].length === 0){
    delete data[key];
  }

  financeSaving=true;try{if(!await saveMonths()) data[key]=previous;}finally{financeSaving=false;}
  generateMonths();updateStorageStatus();
}

const neonColors = [
  "#00ff8c", // verde
  "#00f0ff", // azul
  "#ff00c8", // pink
  "#ffd700", // gold
  "#ff4d4d"  // vermelho
];

async function cycleCardColor(key){

  const saved = readColors();

  const currentIndex = neonColors.indexOf(saved[key]);
  const nextIndex = (currentIndex + 1) % neonColors.length;

  saved[key] = neonColors[nextIndex];

  if(await writeState({capital79_cardColors:JSON.stringify(saved)}))generateMonths();
}

function handleInstallments(){
  customInstallments.classList.toggle(
    "hidden",
    expenseType.value!=="parcelado" || expenseInstallments.value !== "outro"
  );
}

function openRTModal(){
  document.getElementById("rtStatus").textContent = "";
  document.getElementById("rtModal").classList.remove("hidden");

  const saved = CapitalStore.get("capital79_rt");
  if(saved){
    document.getElementById("rtInput").value = saved;
  }
}

function closeRTModal(){
  document.getElementById("rtModal").classList.add("hidden");
}

async function saveRT(){
  const value = document.getElementById("rtInput").value;
  if(await writeState({capital79_rt:value}))document.getElementById("rtStatus").textContent = "Receita salva.";
}

async function logout(){
  await CapitalStore.whenIdle();
  try{localStorage.removeItem("capital79_auth");}catch{}
  location.reload();
}

async function saveMonths(){
  if(dataInvalid)return false;
  const raw=JSON.stringify(monthlyData(data));
  if(!await writeState({financeData:raw}))return false;
  lastStored=raw;return true;
}
async function saveIncome(){
  if(!await writeState({income:totalIncome.value})){totalIncome.value=CapitalStore.get("income")||"";updateTop();}
}
async function persist(){return saveMonths();}
