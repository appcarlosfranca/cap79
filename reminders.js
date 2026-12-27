let reminders = [], reminderSnapshot;
let reminderSaving=false;
async function commitReminders(next){
  if(reminderSaving)return false;reminderSaving=true;
  try{
    if(CapitalStore.get("capital79_reminders")!==reminderSnapshot) throw Error("Reabra os lembretes.");
    const raw=JSON.stringify(next);
    await CapitalStore.write({capital79_reminders:raw});
    reminders=next;
    reminderSnapshot=raw;
    return true;
  }catch(err){alert("Lembretes não salvos. "+err.message);return false;}finally{reminderSaving=false;}
}
function openReminderModal() {
  document.getElementById("reminderModal").classList.remove("hidden");
  try{ reminderSnapshot=CapitalStore.get("capital79_reminders"); reminders = checkReminders(JSON.parse(reminderSnapshot || "[]")); }catch{closeReminderModal();return alert("Lembretes inválidos.");}
  renderReminders();
}
function closeReminderModal() {
  document.getElementById("reminderModal").classList.add("hidden");
}
async function addReminder() {
  const name = document.getElementById("reminderName").value.trim();
  const value = Number(document.getElementById("reminderValue").value);
  if (!name || !Number.isFinite(value) || value <= 0) return;
  if(!await commitReminders([...reminders,{name,value}])) return;
  document.getElementById("reminderName").value = "";
  document.getElementById("reminderValue").value = "";
  renderReminders();
}
async function deleteReminder(index) {
  if(!await commitReminders(reminders.filter((_,i)=>i!==index))) return;
  renderReminders();
}
function renderReminders() {
  const list = document.getElementById("reminderList");
  list.replaceChildren();
  reminders.forEach((r, i) => {
    const div = document.createElement("div");
    div.className = "reminder-item";
    const label = document.createElement("span");
    label.textContent = r.name + " — R$ " + r.value.toFixed(2);
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:8px;align-items:center";
    const send = document.createElement("span");
    send.textContent = "📲";
    send.style.cssText = "cursor:pointer;color:#25D366";
    send.onclick = () => sendWhatsApp("5579999849536",
      "Olá, " + r.name + ", o valor de R$ " + r.value.toFixed(2) +
      " está pendente. Essa mensagem é automática por enquanto, mas logo será judicial se não for quitada.");
    const remove = document.createElement("span");
    remove.className = "reminder-delete";
    remove.textContent = "🗑";
    remove.onclick = () => deleteReminder(i);
    actions.append(send, remove);
    div.append(label, actions);
    list.append(div);
  });
}
function sendWhatsApp(number, message) {
  window.open("https://wa.me/" + number + "?text=" + encodeURIComponent(message), "_blank", "noopener");
}
