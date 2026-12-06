const STORAGE_KEY = "student-performance-analyzer";

const LETTERS = [
  { letter: "A", min: 90 },
  { letter: "B", min: 80 },
  { letter: "C", min: 70 },
  { letter: "D", min: 60 },
  { letter: "F", min: 0 },
];

const SAMPLE = [
  { name: "Amira Hassan", scores: [92, 88, 95] },
  { name: "Luis Ortega", scores: [74, 81, 69] },
  { name: "Priya Shah", scores: [58, 62, 55] },
  { name: "Jonah Blake", scores: [45, 51, 48] },
  { name: "Mei Chen", scores: [88, 90, 86] },
  { name: "Caleb Wright", scores: [71, 66, 73] },
  { name: "Sofia Rossi", scores: [96, 94, 98] },
  { name: "Noah Kim", scores: [63, 59, 61] },
];

const form = document.querySelector("#student-form");
const nameInput = document.querySelector("#student-name");
const scoresInput = document.querySelector("#student-scores");
const passingInput = document.querySelector("#passing-score");
const formError = document.querySelector("#form-error");
const formTitle = document.querySelector("#form-title");
const submitBtn = document.querySelector("#submit-btn");
const cancelEditBtn = document.querySelector("#cancel-edit");
const statGrid = document.querySelector("#stat-grid");
const distribution = document.querySelector("#distribution");
const supportList = document.querySelector("#support-list");
const summaryNote = document.querySelector("#summary-note");
const rosterBody = document.querySelector("#roster-body");
const rosterEmpty = document.querySelector("#roster-empty");
const rosterCount = document.querySelector("#roster-count");

let editingId = null;
let state = loadState();
let installPrompt = null;

passingInput.value = String(state.passingScore);
render();

const installAppButton = document.querySelector("#install-app");
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  installAppButton.hidden = false;
});
installAppButton.addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  installAppButton.hidden = true;
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  installAppButton.hidden = true;
});
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {});
  });
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const parsed = readStudentForm();
  if (!parsed.ok) {
    showError(parsed.message);
    return;
  }
  showError("");
  if (editingId) {
    state.students = state.students.map((student) =>
      student.id === editingId ? { ...student, ...parsed.student } : student
    );
  } else {
    state.students.push({ id: crypto.randomUUID(), ...parsed.student });
  }
  cancelEdit();
  form.reset();
  saveState();
  render();
  nameInput.focus();
});

cancelEditBtn.addEventListener("click", () => {
  cancelEdit();
  showError("");
  form.reset();
});

passingInput.addEventListener("change", () => {
  const value = Number(passingInput.value);
  if (!Number.isInteger(value) || value < 0 || value > 100) {
    passingInput.value = String(state.passingScore);
    showError("The passing score must be a whole number from 0 to 100.");
    return;
  }
  showError("");
  state.passingScore = value;
  saveState();
  render();
});

document.querySelector("#load-sample").addEventListener("click", () => {
  if (state.students.length && !window.confirm("Replace the current roster with the sample class?")) {
    return;
  }
  state.students = SAMPLE.map((student) => ({ id: crypto.randomUUID(), ...student }));
  state.passingScore = 70;
  passingInput.value = "70";
  cancelEdit();
  showError("");
  form.reset();
  saveState();
  render();
});

document.querySelector("#clear-class").addEventListener("click", () => {
  if (!state.students.length) return;
  if (!window.confirm("Remove every student from this class?")) return;
  state.students = [];
  cancelEdit();
  showError("");
  form.reset();
  saveState();
  render();
});

document.querySelector("#download-csv").addEventListener("click", downloadCsv);

document.querySelector("thead").addEventListener("click", (event) => {
  const button = event.target.closest("[data-sort]");
  if (!button) return;
  const key = button.dataset.sort;
  state.sort.dir = state.sort.key === key && state.sort.dir === "asc" ? "desc" : "asc";
  state.sort.key = key;
  saveState();
  render();
});

rosterBody.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const student = state.students.find((item) => item.id === button.dataset.id);
  if (!student) return;
  if (button.dataset.action === "edit") {
    startEdit(student);
    return;
  }
  if (window.confirm(`Remove ${student.name} from the roster?`)) {
    state.students = state.students.filter((item) => item.id !== student.id);
    if (editingId === student.id) cancelEdit();
    saveState();
    render();
  }
});

function readStudentForm() {
  const name = nameInput.value.trim().replace(/\s+/g, " ");
  if (!name) return { ok: false, message: "Enter the student’s name." };
  const rawParts = scoresInput.value.split(/[,;\s]+/).filter(Boolean);
  if (!rawParts.length) return { ok: false, message: "Enter at least one score." };
  const scores = [];
  for (const part of rawParts) {
    const score = Number(part);
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      return { ok: false, message: `"${part}" is not a score from 0 to 100.` };
    }
    scores.push(Math.round(score * 10) / 10);
  }
  return { ok: true, student: { name, scores } };
}

function startEdit(student) {
  editingId = student.id;
  nameInput.value = student.name;
  scoresInput.value = student.scores.join(", ");
  formTitle.textContent = "Edit student";
  submitBtn.textContent = "Update student";
  cancelEditBtn.hidden = false;
  showError("");
  nameInput.focus();
}

function cancelEdit() {
  editingId = null;
  formTitle.textContent = "Add a student";
  submitBtn.textContent = "Add student";
  cancelEditBtn.hidden = true;
}

function showError(message) {
  formError.hidden = !message;
  formError.textContent = message;
}

function studentAverage(student) {
  const total = student.scores.reduce((sum, score) => sum + score, 0);
  return round1(total / student.scores.length);
}

function letterFor(average) {
  return LETTERS.find((band) => average >= band.min).letter;
}

function needsSupport(average) {
  return average < state.passingScore;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function formatScore(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function analyzedStudents() {
  return state.students.map((student) => {
    const average = studentAverage(student);
    return {
      ...student,
      average,
      letter: letterFor(average),
      support: needsSupport(average),
    };
  });
}

function sortedStudents(students) {
  const direction = state.sort.dir === "asc" ? 1 : -1;
  return [...students].sort((a, b) => {
    if (state.sort.key === "name") return a.name.localeCompare(b.name) * direction;
    if (state.sort.key === "average") return (a.average - b.average) * direction;
    if (state.sort.key === "letter") return a.letter.localeCompare(b.letter) * direction;
    return (Number(a.support) - Number(b.support)) * direction;
  });
}

function classStats(students) {
  const averages = students.map((student) => student.average).sort((a, b) => a - b);
  const mean = round1(averages.reduce((sum, value) => sum + value, 0) / averages.length);
  const mid = Math.floor(averages.length / 2);
  const median = averages.length % 2
    ? averages[mid]
    : round1((averages[mid - 1] + averages[mid]) / 2);
  const supported = students.filter((student) => student.support);
  const passing = students.length - supported.length;
  return {
    mean,
    median,
    highest: averages[averages.length - 1],
    lowest: averages[0],
    passing,
    passRate: round1((passing / students.length) * 100),
    supported,
  };
}

function render() {
  const students = sortedStudents(analyzedStudents());
  renderSummary(students);
  renderRoster(students);
  document.querySelectorAll(".sort").forEach((button) => {
    button.setAttribute("aria-sort", button.dataset.sort === state.sort.key ? (state.sort.dir === "asc" ? "ascending" : "descending") : "none");
  });
}

function renderSummary(students) {
  statGrid.replaceChildren();
  distribution.replaceChildren();
  supportList.replaceChildren();
  if (!students.length) {
    summaryNote.textContent = "Add a student to see the summary.";
    return;
  }
  const stats = classStats(students);
  summaryNote.textContent = `${students.length} student${students.length === 1 ? "" : "s"} · passing score ${state.passingScore}`;
  for (const [label, value] of [
    ["Class average", formatScore(stats.mean)],
    ["Median", formatScore(stats.median)],
    ["Highest", formatScore(stats.highest)],
    ["Pass rate", `${formatScore(stats.passRate)}%`],
  ]) {
    const card = document.createElement("div");
    card.className = "stat";
    const caption = document.createElement("span");
    caption.textContent = label;
    const strong = document.createElement("strong");
    strong.textContent = value;
    card.append(caption, strong);
    statGrid.append(card);
  }

  for (const band of LETTERS) {
    const count = students.filter((student) => student.letter === band.letter).length;
    const row = document.createElement("div");
    row.className = "band";
    row.dataset.letter = band.letter;
    const letter = document.createElement("span");
    letter.textContent = band.letter;
    const track = document.createElement("div");
    track.className = "track";
    const fill = document.createElement("div");
    fill.className = "fill";
    fill.style.width = `${(count / students.length) * 100}%`;
    track.append(fill);
    const countLabel = document.createElement("span");
    countLabel.className = "count";
    countLabel.textContent = String(count);
    row.append(letter, track, countLabel);
    distribution.append(row);
  }

  if (!stats.supported.length) {
    const item = document.createElement("li");
    item.className = "quiet";
    item.textContent = "Everyone is at or above the passing score.";
    supportList.append(item);
    return;
  }
  [...stats.supported]
    .sort((a, b) => a.average - b.average)
    .forEach((student) => {
      const item = document.createElement("li");
      const name = document.createElement("strong");
      name.textContent = student.name;
      const detail = document.createElement("span");
      const gap = round1(state.passingScore - student.average);
      detail.textContent = `Average ${formatScore(student.average)} · ${formatScore(gap)} below ${state.passingScore}`;
      item.append(name, detail);
      supportList.append(item);
    });
}

function renderRoster(students) {
  rosterBody.replaceChildren();
  const hasStudents = students.length > 0;
  rosterEmpty.hidden = hasStudents;
  rosterCount.textContent = hasStudents
    ? `${students.length} student${students.length === 1 ? "" : "s"}`
    : "No students yet.";
  for (const student of students) {
    const row = document.createElement("tr");
    if (student.support) row.className = "support";
    row.append(
      cell(student.name),
      cell(student.scores.map(formatScore).join(", ")),
      cell(formatScore(student.average)),
      letterCell(student.letter),
      statusCell(student.support),
      actionCell(student.id)
    );
    rosterBody.append(row);
  }
}

function cell(text) {
  const td = document.createElement("td");
  td.textContent = text;
  return td;
}

function letterCell(letter) {
  const td = document.createElement("td");
  const pill = document.createElement("span");
  pill.className = "pill";
  pill.textContent = letter;
  td.append(pill);
  return td;
}

function statusCell(support) {
  const td = document.createElement("td");
  const pill = document.createElement("span");
  pill.className = support ? "pill needs" : "pill ok";
  pill.textContent = support ? "Needs support" : "On track";
  td.append(pill);
  return td;
}

function actionCell(id) {
  const td = document.createElement("td");
  const wrap = document.createElement("div");
  wrap.className = "row-actions";
  wrap.append(actionButton("Edit", "edit", id), actionButton("Remove", "remove", id));
  td.append(wrap);
  return td;
}

function actionButton(label, action, id) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ghost";
  button.dataset.action = action;
  button.dataset.id = id;
  button.textContent = label;
  return button;
}

function downloadCsv() {
  const students = sortedStudents(analyzedStudents());
  if (!students.length) {
    showError("Add a student before downloading.");
    return;
  }
  showError("");
  const lines = [["Name", "Scores", "Average", "Letter", "Status"]];
  for (const student of students) {
    lines.push([
      student.name,
      student.scores.map(formatScore).join(" "),
      formatScore(student.average),
      student.letter,
      student.support ? "Needs support" : "On track",
    ]);
  }
  const csv = lines.map((line) => line.map(csvEscape).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "class-performance.csv";
  link.click();
  URL.revokeObjectURL(link.href);
}

function csvEscape(value) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "");
    if (!saved || !Array.isArray(saved.students)) return freshState();
    const passingScore = Number(saved.passingScore);
    return {
      passingScore: Number.isInteger(passingScore) && passingScore >= 0 && passingScore <= 100 ? passingScore : 70,
      sort: saved.sort?.key ? saved.sort : { key: "name", dir: "asc" },
      students: saved.students
        .filter((student) => student && typeof student.name === "string" && Array.isArray(student.scores))
        .map((student) => ({
          id: typeof student.id === "string" ? student.id : crypto.randomUUID(),
          name: student.name,
          scores: student.scores.filter((score) => Number.isFinite(score)),
        }))
        .filter((student) => student.scores.length),
    };
  } catch {
    return freshState();
  }
}

function freshState() {
  return { passingScore: 70, students: [], sort: { key: "name", dir: "asc" } };
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}
