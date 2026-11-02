let reminders = JSON.parse(localStorage.getItem("capital79_reminders") || "[]");
function openReminderModal() {
  document.getElementById("reminderModal").classList.remove("hidden");
  reminders = JSON.parse(localStorage.getItem("capital79_reminders") || "[]");
  renderReminders();
}
function closeReminderModal() {
  document.getElementById("reminderModal").classList.add("hidden");
}
function addReminder() {
  const name = document.getElementById("reminderName").value.trim();
  const value = Number(document.getElementById("reminderValue").value);
  if (!name || !Number.isFinite(value) || value <= 0) return;
  reminders.push({name, value});
  localStorage.setItem("capital79_reminders", JSON.stringify(reminders));
  document.getElementById("reminderName").value = "";
  document.getElementById("reminderValue").value = "";
  renderReminders();
}
function deleteReminder(index) {
  reminders.splice(index, 1);
  localStorage.setItem("capital79_reminders", JSON.stringify(reminders));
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
