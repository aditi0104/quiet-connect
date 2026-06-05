const storageKey = "quiet-connect-people";

const form = document.querySelector("#contactForm");
const peopleList = document.querySelector("#peopleList");
const template = document.querySelector("#personTemplate");
const searchInput = document.querySelector("#searchInput");
const tagFilter = document.querySelector("#tagFilter");
const recordBtn = document.querySelector("#recordBtn");
const recordLabel = document.querySelector("#recordLabel");
const summarizeBtn = document.querySelector("#summarizeBtn");
const scanLinkedinBtn = document.querySelector("#scanLinkedinBtn");
const speechStatus = document.querySelector("#speechStatus");
const conversationInput = document.querySelector("#conversation");
const toast = document.querySelector("#toast");
const signalLines = document.querySelector("#signalLines");
const signalNodes = document.querySelector("#signalNodes");
const signalMap = document.querySelector(".signal-map");
const summaryPanel = document.querySelector("#summaryPanel");
const summaryText = document.querySelector("#summaryText");
const summaryTopics = document.querySelector("#summaryTopics");
const summaryDetails = document.querySelector("#summaryDetails");
const qrScanner = document.querySelector("#qrScanner");
const qrVideo = document.querySelector("#qrVideo");
const qrStatus = document.querySelector("#qrStatus");
const closeQrBtn = document.querySelector("#closeQrBtn");

let people = loadPeople();
let editingId = null;
let mediaRecorder = null;
let audioChunks = [];
let isRecording = false;
let currentAiSummary = null;
let qrStream = null;
let qrAnimationFrame = null;
let qrDetector = null;
let qrControls = null;

const fields = {
  name: document.querySelector("#name"),
  linkedin: document.querySelector("#linkedin"),
  company: document.querySelector("#company"),
  placeTag: document.querySelector("#placeTag"),
  conversation: conversationInput,
  followUp: document.querySelector("#followUp"),
  priority: document.querySelector("#priority"),
};

document.querySelector("#resetBtn").addEventListener("click", resetForm);
document.querySelector("#clearFiltersBtn").addEventListener("click", clearFilters);
document.querySelector("#exportBtn").addEventListener("click", exportCsv);
document.querySelectorAll("[data-place]").forEach((button) => {
  button.addEventListener("click", () => {
    fields.placeTag.value = button.dataset.place;
    fields.conversation.focus();
  });
});
searchInput.addEventListener("input", render);
tagFilter.addEventListener("change", render);
form.addEventListener("submit", savePerson);
recordBtn.addEventListener("click", toggleRecording);
summarizeBtn.addEventListener("click", summarizeConversation);
scanLinkedinBtn.addEventListener("click", startLinkedInQrScan);
closeQrBtn.addEventListener("click", stopLinkedInQrScan);
signalMap.addEventListener("pointermove", moveSignalGlow);
signalMap.addEventListener("pointerleave", resetSignalGlow);

setupRecording();
render();

function moveSignalGlow(event) {
  const rect = signalMap.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * 100;
  const y = ((event.clientY - rect.top) / rect.height) * 100;
  const secondaryX = Math.max(8, Math.min(92, 100 - x * 0.82));
  const secondaryY = Math.max(10, Math.min(90, 100 - y * 0.72));
  signalMap.style.setProperty("--cursor-x", `${x.toFixed(1)}%`);
  signalMap.style.setProperty("--cursor-y", `${y.toFixed(1)}%`);
  signalMap.style.setProperty("--cursor-x-secondary", `${secondaryX.toFixed(1)}%`);
  signalMap.style.setProperty("--cursor-y-secondary", `${secondaryY.toFixed(1)}%`);
}

function resetSignalGlow() {
  signalMap.style.setProperty("--cursor-x", "24%");
  signalMap.style.setProperty("--cursor-y", "26%");
  signalMap.style.setProperty("--cursor-x-secondary", "78%");
  signalMap.style.setProperty("--cursor-y-secondary", "64%");
}

function loadPeople() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return Array.isArray(saved) ? saved : seedPeople();
  } catch {
    return seedPeople();
  }
}

function seedPeople() {
  return [
    {
      id: crypto.randomUUID(),
      name: "Example: Priya Shah",
      linkedin: "https://linkedin.com",
      company: "Data partnerships lead",
      placeTag: "Opening keynote",
      conversation: "Talked about practical AI adoption and a dataset sharing idea.",
      followUp: "Send the analytics portfolio link tomorrow morning.",
      priority: "soon",
      createdAt: new Date().toISOString(),
    },
  ];
}

function persist() {
  localStorage.setItem(storageKey, JSON.stringify(people));
}

function savePerson(event) {
  event.preventDefault();
  const wasEditing = Boolean(editingId);
  const person = {
    id: editingId || crypto.randomUUID(),
    name: fields.name.value.trim(),
    linkedin: normalizeLinkedIn(fields.linkedin.value.trim()),
    company: fields.company.value.trim(),
    placeTag: fields.placeTag.value.trim(),
    conversation: fields.conversation.value.trim(),
    followUp: fields.followUp.value.trim(),
    priority: fields.priority.value,
    aiSummary: currentAiSummary,
    smartTags: getSmartTags(currentAiSummary),
    createdAt: editingId ? people.find((item) => item.id === editingId)?.createdAt : new Date().toISOString(),
  };

  if (editingId) {
    people = people.map((item) => (item.id === editingId ? person : item));
  } else {
    people = [person, ...people];
  }

  persist();
  resetForm();
  render();
  showToast(wasEditing ? "Contact updated." : "Contact saved.");
}

function normalizeLinkedIn(value) {
  if (!value) return "";
  const cleanedValue = value
    .trim()
    .replace(/([?&])fromQR=1\b.*$/i, "")
    .replace(/\?$/g, "");
  const withProtocol = cleanedValue.startsWith("http://") || cleanedValue.startsWith("https://") ? cleanedValue : `https://${cleanedValue}`;
  try {
    const url = new URL(withProtocol);
    if (url.hostname.includes("linkedin.")) {
      url.search = "";
      url.hash = "";
      return `${url.origin}${url.pathname}`.replace(/\/$/, "");
    }
    return withProtocol.split(/[?#]/)[0];
  } catch {
    return withProtocol.split(/[?#]/)[0];
  }
}

function render() {
  const query = searchInput.value.trim().toLowerCase();
  const activeTag = tagFilter.value;
  const filtered = people.filter((person) => {
    const text = `${person.name} ${person.company} ${person.placeTag} ${person.conversation} ${person.followUp}`.toLowerCase();
    const matchesSearch = !query || text.includes(query);
    const matchesTag = activeTag === "all" || person.placeTag === activeTag;
    return matchesSearch && matchesTag;
  });

  renderStats();
  renderTagFilter();
  renderSignalMap();
  renderPeople(filtered);
}

function renderStats() {
  const tags = new Set(people.map((person) => person.placeTag).filter(Boolean));
  const followUps = people.filter((person) => person.priority === "soon" || person.followUp).length;
  document.querySelector("#totalPeople").textContent = people.length;
  document.querySelector("#followUps").textContent = followUps;
  document.querySelector("#tagCount").textContent = tags.size;
  document.querySelector("#nextNudge").textContent = getNextNudge();
}

function renderSignalMap() {
  signalLines.innerHTML = "";
  signalNodes.innerHTML = "";

  if (!people.length) return;

  const points = buildDistributedPoints(people.slice(0, 18));
  const groupedPoints = groupPointsByTag(points);

  groupedPoints.forEach((groupPoints) => {
    groupPoints.forEach((point, index) => {
      if (index === 0) return;
      const previous = groupPoints[index - 1];
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      const controlX = (previous.x + point.x) / 2;
      const controlY = Math.min(previous.y, point.y) - 10;
      path.setAttribute("d", `M ${previous.x} ${previous.y} Q ${controlX} ${controlY} ${point.x} ${point.y}`);
      signalLines.append(path);
    });
  });

  points.forEach((point) => {
    const node = document.createElement("button");
    node.type = "button";
    node.className = `signal-node ${point.person.priority}`;
    node.style.left = `${point.x}%`;
    node.style.top = `${point.y}%`;
    node.title = `${point.person.name} - ${point.person.placeTag}`;
    node.setAttribute("aria-label", `Focus ${point.person.name}`);
    node.addEventListener("click", () => focusPersonCard(point.person.id));
    signalNodes.append(node);
  });
}

function focusPersonCard(id) {
  const card = peopleList.querySelector(`[data-person-id="${id}"]`);
  if (!card) return;
  card.classList.add("is-focused");
  setTimeout(() => card.classList.remove("is-focused"), 1500);
}

function groupPointsByTag(points) {
  return points.reduce((groups, point) => {
    if (!groups.has(point.group)) groups.set(point.group, []);
    groups.get(point.group).push(point);
    return groups;
  }, new Map());
}

function buildDistributedPoints(items) {
  const slots = [
    { x: 18, y: 28 },
    { x: 42, y: 20 },
    { x: 70, y: 30 },
    { x: 86, y: 58 },
    { x: 62, y: 78 },
    { x: 30, y: 72 },
    { x: 12, y: 56 },
    { x: 50, y: 50 },
    { x: 78, y: 18 },
    { x: 22, y: 44 },
    { x: 45, y: 82 },
    { x: 88, y: 78 },
    { x: 36, y: 34 },
    { x: 66, y: 52 },
    { x: 14, y: 82 },
    { x: 56, y: 12 },
    { x: 76, y: 70 },
    { x: 28, y: 16 },
  ];

  return items.map((person, index) => {
    const slot = slots[index % slots.length];
    return {
      person,
      group: person.placeTag || "Unknown place",
      x: slot.x,
      y: slot.y,
    };
  });
}

function getNextNudge() {
  const urgent = people.find((person) => person.priority === "soon");
  if (urgent) return `Follow up with ${urgent.name.replace("Example: ", "")}: ${urgent.followUp || "send a short note."}`;
  if (people.length >= 3) return "Pick one warm contact and send a message before the summit day ends.";
  return "Add your first conversation before the details fade.";
}

function renderTagFilter() {
  const current = tagFilter.value;
  const tags = [...new Set(people.map((person) => person.placeTag).filter(Boolean))].sort();
  tagFilter.innerHTML = `<option value="all">All places</option>`;
  tags.forEach((tag) => {
    const option = document.createElement("option");
    option.value = tag;
    option.textContent = tag;
    tagFilter.append(option);
  });
  tagFilter.value = tags.includes(current) ? current : "all";
}

function renderPeople(filtered) {
  peopleList.innerHTML = "";
  document.querySelector("#resultCount").textContent = `${filtered.length} shown`;

  if (!filtered.length) {
    peopleList.innerHTML = `<div class="empty-state">No matches yet. Add someone or clear the filters.</div>`;
    return;
  }

  filtered.forEach((person) => {
    const card = template.content.firstElementChild.cloneNode(true);
    card.classList.add(person.priority);
    card.dataset.personId = person.id;
    card.querySelector(".person-avatar").textContent = getInitials(person.name);
    card.querySelector("h3").textContent = person.name;
    card.querySelector(".meta").textContent = [person.company, formatDate(person.createdAt)].filter(Boolean).join(" | ");
    card.querySelector(".conversation").textContent = person.conversation || "No conversation note yet.";

    const aiSummary = card.querySelector(".ai-summary");
    if (person.aiSummary?.summary) {
      aiSummary.textContent = person.aiSummary.summary;
    } else {
      aiSummary.remove();
    }

    const priority = card.querySelector(".priority-pill");
    priority.textContent = priorityLabel(person.priority);
    priority.classList.add(person.priority);

    const tags = card.querySelector(".card-tags");
    const placeTag = document.createElement("span");
    placeTag.className = "tag";
    placeTag.textContent = person.placeTag;
    tags.append(placeTag);
    (person.smartTags || getSmartTags(person.aiSummary)).forEach((smartTag) => {
      const tag = document.createElement("span");
      tag.className = "tag smart-tag";
      tag.textContent = formatTopicLabel(smartTag);
      tags.append(tag);
    });

    const followUp = card.querySelector(".follow-up");
    followUp.textContent = person.followUp ? `Follow-up: ${person.followUp}` : "No follow-up captured yet.";

    const followUpMessage = card.querySelector(".follow-up-message");
    if (person.generatedFollowUp) {
      followUpMessage.hidden = false;
      followUpMessage.textContent = person.generatedFollowUp;
    }

    const linkedIn = card.querySelector(".linkedin-link");
    if (person.linkedin) {
      linkedIn.href = person.linkedin;
    } else {
      linkedIn.removeAttribute("href");
      linkedIn.setAttribute("aria-disabled", "true");
    }

    card.querySelector(".copy-btn").addEventListener("click", (event) => copyFollowUp(person, event.currentTarget));
    card.querySelector(".edit-btn").addEventListener("click", () => editPerson(person.id));
    card.querySelector(".delete-btn").addEventListener("click", () => deletePerson(person.id));
    peopleList.append(card);
  });
}

function priorityLabel(priority) {
  return {
    warm: "Warm",
    soon: "Follow up soon",
    later: "Later",
  }[priority] || "Warm";
}

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(new Date(value));
}

function getInitials(name) {
  return name
    .replace("Example: ", "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function editPerson(id) {
  const person = people.find((item) => item.id === id);
  if (!person) return;
  editingId = id;
  Object.entries(fields).forEach(([key, field]) => {
    field.value = person[key] || "";
  });
  currentAiSummary = person.aiSummary || null;
  renderSummaryPreview();
  document.querySelector(".primary-button").textContent = "Update person";
  fields.name.focus();
}

function deletePerson(id) {
  people = people.filter((person) => person.id !== id);
  persist();
  if (editingId === id) resetForm();
  render();
  showToast("Contact deleted.");
}

function resetForm() {
  editingId = null;
  currentAiSummary = null;
  form.reset();
  fields.priority.value = "warm";
  renderSummaryPreview();
  document.querySelector(".primary-button").textContent = "Save person";
}

function clearFilters() {
  searchInput.value = "";
  tagFilter.value = "all";
  render();
}

async function startLinkedInQrScan() {
  qrScanner.hidden = false;
  qrStatus.textContent = "Starting camera...";
  scanLinkedinBtn.disabled = true;

  if (window.ZXingBrowser?.BrowserQRCodeReader) {
    await startZxingQrScan();
    return;
  }

  if (!("BarcodeDetector" in window)) {
    qrStatus.textContent = "QR scanning is not available. Restart the app and confirm the ZXing scanner script loaded.";
    scanLinkedinBtn.disabled = false;
    return;
  }

  try {
    qrDetector = new BarcodeDetector({ formats: ["qr_code"] });
    qrStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    qrVideo.srcObject = qrStream;
    await qrVideo.play();
    qrStatus.textContent = "Point the camera at a LinkedIn QR code.";
    scanQrFrame();
  } catch (error) {
    qrStatus.textContent = "Camera access was blocked or QR scanning could not start.";
    scanLinkedinBtn.disabled = false;
  }
}

async function startZxingQrScan() {
  try {
    const reader = new ZXingBrowser.BrowserQRCodeReader();
    qrStatus.textContent = "Point the camera at a LinkedIn QR code.";
    qrControls = await reader.decodeFromVideoDevice(undefined, qrVideo, (result, error, controls) => {
      if (!result) return;
      const value = typeof result.getText === "function" ? result.getText() : String(result.text || result);
      controls.stop();
      qrControls = null;
      handleQrValue(value);
    });
  } catch (error) {
    qrStatus.textContent = "Camera access was blocked or QR scanning could not start.";
    scanLinkedinBtn.disabled = false;
  }
}

async function scanQrFrame() {
  if (!qrDetector || qrScanner.hidden) return;

  try {
    const codes = await qrDetector.detect(qrVideo);
    const value = codes.find((code) => code.rawValue)?.rawValue;
    if (value) {
      handleQrValue(value);
      return;
    }
  } catch {
    qrStatus.textContent = "Scanning paused. Keep the QR code steady in the frame.";
  }

  qrAnimationFrame = requestAnimationFrame(scanQrFrame);
}

function handleQrValue(value) {
  const url = normalizeLinkedIn(value.trim());
  fields.linkedin.value = url;
  showToast(url.includes("linkedin.") ? "LinkedIn QR scanned." : "QR link scanned.");
  stopLinkedInQrScan();
  fields.company.focus();
}

function stopLinkedInQrScan() {
  qrScanner.hidden = true;
  scanLinkedinBtn.disabled = false;
  if (qrAnimationFrame) cancelAnimationFrame(qrAnimationFrame);
  qrAnimationFrame = null;
  if (qrControls) {
    qrControls.stop();
    qrControls = null;
  }
  if (qrStream) {
    qrStream.getTracks().forEach((track) => track.stop());
  }
  qrStream = null;
  qrVideo.srcObject = null;
}

async function summarizeConversation() {
  const note = conversationInput.value.trim();
  if (!note) {
    showToast("Add or record a conversation note first.");
    return;
  }

  summarizeBtn.disabled = true;
  summarizeBtn.textContent = "Summarizing...";
  speechStatus.textContent = "AI is turning the note into a memory brief.";

  try {
    const response = await fetch("/api/summarize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        conversation: note,
        name: fields.name.value.trim(),
        company: fields.company.value.trim(),
        placeTag: fields.placeTag.value.trim(),
      }),
    });
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      throw new Error("AI server route not found. Start the app with `node server.js`.");
    }

    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "AI summary failed.");

    currentAiSummary = result;
    if (result.followUp) fields.followUp.value = result.followUp;
    if (result.priority) fields.priority.value = result.priority;
    if (result.suggestedPlaceTag && !fields.placeTag.value.trim()) fields.placeTag.value = result.suggestedPlaceTag;
    renderSummaryPreview();
    speechStatus.textContent = "AI summary, tags, and priority added. Review before saving.";
  } catch (error) {
    speechStatus.textContent = error.message;
  } finally {
    summarizeBtn.disabled = false;
    summarizeBtn.textContent = "AI summarize";
  }
}

function renderSummaryPreview() {
  if (!currentAiSummary?.summary) {
    summaryPanel.hidden = true;
    summaryText.textContent = "";
    summaryTopics.innerHTML = "";
    summaryDetails.innerHTML = "";
    return;
  }

  summaryPanel.hidden = false;
  summaryText.textContent = currentAiSummary.summary;
  summaryTopics.innerHTML = "";
  summaryDetails.innerHTML = "";

  (currentAiSummary.topics || []).forEach((topic) => {
    const chip = document.createElement("span");
    chip.className = "summary-chip";
    chip.textContent = formatTopicLabel(topic);
    summaryTopics.append(chip);
  });

  (currentAiSummary.smartTags || []).forEach((topic) => {
    const chip = document.createElement("span");
    chip.className = "summary-chip smart-chip";
    chip.textContent = formatTopicLabel(topic);
    summaryTopics.append(chip);
  });

  (currentAiSummary.personalDetails || []).forEach((detail) => {
    const item = document.createElement("p");
    item.textContent = detail;
    summaryDetails.append(item);
  });
}

function getSmartTags(summary) {
  const tags = [...(summary?.smartTags || []), ...(summary?.topics || [])]
    .map(formatTopicLabel)
    .filter(Boolean);
  return [...new Set(tags)].slice(0, 4);
}

function formatTopicLabel(topic) {
  return String(topic)
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

function setupRecording() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
    recordBtn.disabled = true;
    speechStatus.textContent = "Audio recording is not supported in this browser. Chrome or Edge work best.";
    return;
  }
}

async function toggleRecording() {
  if (isRecording) {
    mediaRecorder.stop();
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    audioChunks = [];
    mediaRecorder = new MediaRecorder(stream);

    mediaRecorder.addEventListener("dataavailable", (event) => {
      if (event.data.size > 0) audioChunks.push(event.data);
    });

    mediaRecorder.addEventListener("stop", async () => {
      stream.getTracks().forEach((track) => track.stop());
      isRecording = false;
      recordBtn.classList.remove("is-recording");
      recordLabel.textContent = "Record note";
      await transcribeRecording();
    });

    isRecording = true;
    recordBtn.classList.add("is-recording");
    recordLabel.textContent = "Stop recording";
    speechStatus.textContent = "Recording. Keep it short and stop when you finish the memory note.";
    mediaRecorder.start();
  } catch (error) {
    isRecording = false;
    recordBtn.classList.remove("is-recording");
    recordLabel.textContent = "Record note";
    speechStatus.textContent = "Microphone permission was blocked or recording could not start.";
  }
}

async function transcribeRecording() {
  if (!audioChunks.length) {
    speechStatus.textContent = "No audio captured. Try recording again.";
    return;
  }

  speechStatus.textContent = "Transcribing with AI...";
  recordBtn.disabled = true;

  try {
    const audioBlob = new Blob(audioChunks, { type: audioChunks[0].type || "audio/webm" });
    const audioBase64 = await blobToBase64(audioBlob);
    const response = await fetch("/api/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audioBase64,
        mimeType: audioBlob.type || "audio/webm",
      }),
    });
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      throw new Error("AI server route not found. Start the app with `node server.js`, not Python http.server or a file URL.");
    }

    const result = await response.json();

    if (!response.ok) throw new Error(result.error || "Transcription failed.");

    const existingText = conversationInput.value.trim();
    const separator = existingText && result.text ? " " : "";
    conversationInput.value = `${existingText}${separator}${result.text || ""}`.trim();
    speechStatus.textContent = "AI transcription added. Review before saving.";
  } catch (error) {
    speechStatus.textContent = error.message;
  } finally {
    recordBtn.disabled = false;
  }
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      resolve(String(reader.result).split(",")[1] || "");
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function exportCsv() {
  if (!people.length) {
    showToast("No contacts to export yet.");
    return;
  }
  const headers = ["Name", "LinkedIn", "Company", "Where Met", "Smart Tags", "Conversation", "Follow Up", "Priority", "Created At"];
  const rows = people.map((person) => [
    person.name,
    person.linkedin,
    person.company,
    person.placeTag,
    (person.smartTags || getSmartTags(person.aiSummary)).join("; "),
    person.conversation,
    person.followUp,
    priorityLabel(person.priority),
    person.createdAt,
  ]);
  const csv = [headers, ...rows].map((row) => row.map(escapeCsv).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "quiet-connect-contacts.csv";
  link.click();
  URL.revokeObjectURL(link.href);
  showToast("CSV exported.");
}

function escapeCsv(value = "") {
  const text = String(value).replaceAll('"', '""');
  return `"${text}"`;
}

async function copyFollowUp(person, button) {
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = "Writing...";

  try {
    const message = await generateFollowUpMessage(person);
    person.generatedFollowUp = message;
    people = people.map((item) => (item.id === person.id ? { ...item, generatedFollowUp: message } : item));
    persist();
    render();
    await navigator.clipboard.writeText(message);
    showToast("AI follow-up displayed and copied.");
  } catch (error) {
    const fallback = buildFollowUpMessage(person);
    person.generatedFollowUp = fallback;
    people = people.map((item) => (item.id === person.id ? { ...item, generatedFollowUp: fallback } : item));
    persist();
    render();
    try {
      await navigator.clipboard.writeText(fallback);
      showToast("Basic follow-up displayed and copied.");
    } catch {
      showToast(error.message || fallback);
    }
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

async function generateFollowUpMessage(person) {
  const response = await fetch("/api/follow-up", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: person.name,
      company: person.company,
      placeTag: person.placeTag,
      conversation: person.conversation,
      followUp: person.followUp,
      aiSummary: person.aiSummary,
    }),
  });
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    throw new Error("AI server route not found. Start the app with `node server.js`.");
  }

  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "AI follow-up failed.");
  return result.message || buildFollowUpMessage(person);
}

function buildFollowUpMessage(person) {
  const firstName = person.name.replace("Example: ", "").split(" ")[0] || "there";
  const topic = person.conversation ? `I enjoyed our conversation about ${person.conversation.split(".")[0].toLowerCase()}.` : "I enjoyed meeting you at the summit.";
  const ask = person.followUp || "Would be happy to stay in touch.";
  return `Hi ${firstName}, ${topic} ${ask}`;
}

let toastTimeout;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.remove("is-visible");
  }, 2600);
}
