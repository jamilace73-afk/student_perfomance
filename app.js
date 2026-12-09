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
const loginForm = document.querySelector("#login-form");
const loginIdentifier = document.querySelector("#login-identifier");
const loginError = document.querySelector("#login-error");
const loginView = document.querySelector("#login-view");
const appShell = document.querySelector("#app-shell");
const adminView = document.querySelector("#admin-view");
const userView = document.querySelector("#user-view");
const roleLabel = document.querySelector("#role-label");
const signupForm = document.querySelector("#signup-form");
const signupMessage = document.querySelector("#signup-message");
const signupError = document.querySelector("#signup-error");
const adminCreateForm = document.querySelector("#admin-create-form");
const adminCreateMessage = document.querySelector("#admin-create-message");
const adminCreateError = document.querySelector("#admin-create-error");
const backendSetupNotice = document.querySelector("#backend-setup-notice");
const localMigrationNote = document.querySelector("#local-migration-note");

let editingId = null;
let state = StudentDatabase.freshState();
let installPrompt = null;
let currentRole = null;
let supabaseClient = null;

function showPanel(role) {
  currentRole = role;
  loginView.hidden = Boolean(role);
  appShell.hidden = !role;
  if (!role) {
    currentRole = null;
    return;
  }
  adminView.hidden = role !== "admin";
  userView.hidden = role !== "user";
  roleLabel.textContent = role === "admin" ? "Admin panel" : "User panel · read-only";
  render();
}

function setMessage(element, message) {
  element.textContent = message;
  element.hidden = !message;
}

function configuredSupabase() {
  const config = window.APP_CONFIG;
  if (!config
    || typeof config.supabaseUrl !== "string"
    || typeof config.supabaseAnonKey !== "string"
    || !window.supabase?.createClient
    || !config.supabaseUrl
    || !config.supabaseAnonKey) {
    return false;
  }
  try {
    const url = new URL(config.supabaseUrl);
    return url.protocol === "https:"
      && !config.supabaseUrl.includes("YOUR_PROJECT_ID")
      && !config.supabaseAnonKey.includes("YOUR_SUPABASE");
  } catch {
    return false;
  }
}

async function initializeAuth() {
  if (!configuredSupabase()) {
    setMessage(
      backendSetupNotice,
      window.supabase?.createClient
        ? "Account sign-in is not configured. Set the Supabase project URL and public anon key in app-config.js, then apply the Supabase setup steps in SYSTEM_GUIDE.md."
        : "Could not load the Supabase client library. Check your internet connection and reload the page."
    );
    return;
  }

  try {
    supabaseClient = window.supabase.createClient(
      window.APP_CONFIG.supabaseUrl,
      window.APP_CONFIG.supabaseAnonKey,
      { auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true } }
    );

    const { data, error } = await supabaseClient.auth.getSession();
    if (error) {
      setMessage(loginError, "Could not restore your sign-in session. Please sign in again.");
      return;
    }
    if (data.session) await enterApplication(data.session);
  } catch (error) {
    setMessage(backendSetupNotice, "Could not initialize Supabase. Check app-config.js and your network connection.");
  }
}

async function enterApplication(session) {
  if (!session?.user) {
    setMessage(loginError, "Sign-in did not return a valid session. Please try again.");
    return;
  }
  const role = session.user?.app_metadata?.role;
  if (role !== "admin" && role !== "user") {
    const { error } = await supabaseClient.auth.signOut();
    if (error) {
      showError("This account has no assigned role, and its session could not be cleared. Close this tab and contact the project owner.", true);
      return;
    }
    setMessage(loginError, "This account has no assigned role. Ask an administrator to check the account setup.");
    showPanel(null);
    return;
  }

  showPanel(role);
  localMigrationNote.hidden = true;
  try {
    const sharedState = await StudentDatabase.loadSharedState(supabaseClient, role);
    if (sharedState) {
      state = sharedState;
    } else {
      state = StudentDatabase.freshState();
      if (role === "admin") {
        try {
          const localState = await StudentDatabase.loadState();
          const hasLocalData = localState.students.length > 0
            || localState.passingScore !== 70
            || localState.sort.key !== "name"
            || localState.sort.dir !== "asc";
          localMigrationNote.hidden = !hasLocalData;
        } catch (error) {
          showError("Could not check for existing browser-local data. You can still use the shared class.", true);
        }
      }
    }
    passingInput.value = String(state.passingScore);
    render();
  } catch (error) {
    state = StudentDatabase.freshState();
    render();
    showError("Could not load shared class data. Check the Supabase setup and your connection, then reload.", true);
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabaseClient) return;
  const identifier = loginIdentifier.value.trim();
  const password = document.querySelector("#login-password").value;
  setMessage(loginError, "");
  try {
    if (identifier.includes("@")) {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email: identifier.toLowerCase(),
        password,
      });
      if (error) throw error;
      await enterApplication(data.session);
    } else {
      const { data, error } = await supabaseClient.functions.invoke("username-login", {
        body: { username: identifier, password },
      });
      if (error || !data?.access_token || !data?.refresh_token) {
        throw new Error("Invalid username or password.");
      }
      const { data: sessionData, error: sessionError } = await supabaseClient.auth.setSession({
        access_token: data.access_token,
        refresh_token: data.refresh_token,
      });
      if (sessionError) throw sessionError;
      await enterApplication(sessionData.session);
    }
    loginForm.reset();
  } catch (error) {
    setMessage(loginError, error.message || "Sign-in failed. Check your account details and try again.");
  }
});

document.querySelector("#show-signup").addEventListener("click", () => {
  loginForm.hidden = true;
  document.querySelector("#show-signup").hidden = true;
  signupForm.hidden = false;
});

document.querySelector("#show-login").addEventListener("click", () => {
  signupForm.hidden = true;
  loginForm.hidden = false;
  document.querySelector("#show-signup").hidden = false;
  setMessage(signupError, "");
  setMessage(signupMessage, "");
});

signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabaseClient) return;
  const username = document.querySelector("#signup-username").value.trim().toLowerCase();
  const email = document.querySelector("#signup-email").value.trim().toLowerCase();
  const password = document.querySelector("#signup-password").value;
  setMessage(signupError, "");
  setMessage(signupMessage, "");
  try {
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: {
        data: { username },
        emailRedirectTo: window.location.href.split(/[?#]/)[0],
      },
    });
    if (error) throw error;
    signupForm.reset();
    if (data.session) {
      const { data: refreshed, error: refreshError } = await supabaseClient.auth.refreshSession();
      if (refreshError) throw refreshError;
      await enterApplication(refreshed.session);
    } else {
      setMessage(signupMessage, "Account created. Check your email to confirm the address, then sign in.");
    }
  } catch (error) {
    setMessage(signupError, error.message || "Could not create the account. Check the details and try again.");
  }
});

adminCreateForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!supabaseClient || currentRole !== "admin") return;
  const username = document.querySelector("#admin-create-username").value.trim().toLowerCase();
  const email = document.querySelector("#admin-create-email").value.trim().toLowerCase();
  setMessage(adminCreateError, "");
  setMessage(adminCreateMessage, "");
  try {
    const { error } = await supabaseClient.functions.invoke("create-admin", {
      body: { username, email },
    });
    if (error) throw error;
    adminCreateForm.reset();
    setMessage(adminCreateMessage, "Invitation sent. The new administrator can set a password from the email link.");
  } catch (error) {
    setMessage(adminCreateError, error.message || "Could not create the administrator account.");
  }
});

document.querySelector("#sign-out").addEventListener("click", async () => {
  if (!supabaseClient) return;
  try {
    const { error } = await supabaseClient.auth.signOut();
    if (error) throw error;
    showPanel(null);
    state = StudentDatabase.freshState();
    document.querySelector("#app-error").hidden = true;
    loginForm.reset();
    signupForm.reset();
    setMessage(loginError, "");
    setMessage(signupError, "");
    loginIdentifier.focus();
  } catch (error) {
    showError("Sign-out failed. Reload the page and try again.", true);
    return;
  }
});

document.querySelector("#import-local-data").addEventListener("click", async () => {
  if (!supabaseClient || currentRole !== "admin") return;
  if (!window.confirm("Import this browser's saved class into the shared class? This cannot be undone.")) return;
  setSaving(true);
  try {
    const existing = await StudentDatabase.loadSharedState(supabaseClient);
    if (existing) {
      state = existing;
      localMigrationNote.hidden = true;
      render();
      showError("The shared class was already created by another administrator. It has been loaded instead of overwritten.", true);
      return;
    }
    const localState = await StudentDatabase.loadState();
    await StudentDatabase.createSharedState(localState, supabaseClient);
    state = localState;
    localMigrationNote.hidden = true;
    passingInput.value = String(state.passingScore);
    showError("");
    render();
  } catch (error) {
    showError("Could not import local data. The shared class may already have been created; reload and check it before trying again.", true);
  } finally {
    setSaving(false);
  }
});

initializeAuth();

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

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (currentRole !== "admin") return;
  const parsed = readStudentForm();
  if (!parsed.ok) {
    showError(parsed.message);
    return;
  }
  const nextState = {
    ...state,
    students: editingId
      ? state.students.map((student) =>
        student.id === editingId ? { ...student, ...parsed.student } : student
      )
      : [...state.students, { id: crypto.randomUUID(), ...parsed.student }],
  };
  if (await saveState(nextState)) {
    cancelEdit();
    form.reset();
    render();
    nameInput.focus();
  } else {
    nameInput.focus();
  }
});

cancelEditBtn.addEventListener("click", () => {
  cancelEdit();
  showError("");
  form.reset();
});

passingInput.addEventListener("change", async () => {
  const value = Number(passingInput.value);
  if (!Number.isInteger(value) || value < 0 || value > 100) {
    passingInput.value = String(state.passingScore);
    showError("The passing score must be a whole number from 0 to 100.");
    return;
  }
  const nextState = { ...state, passingScore: value };
  if (await saveState(nextState)) render();
  else passingInput.value = String(state.passingScore);
});

document.querySelector("#load-sample").addEventListener("click", async () => {
  if (currentRole !== "admin") return;
  if (state.students.length && !window.confirm("Replace the current roster with the sample class?")) {
    return;
  }
  const nextState = {
    ...state,
    students: SAMPLE.map((student) => ({ id: crypto.randomUUID(), ...student })),
    passingScore: 70,
  };
  if (await saveState(nextState)) {
    passingInput.value = "70";
    cancelEdit();
    form.reset();
    render();
  }
});

document.querySelector("#clear-class").addEventListener("click", async () => {
  if (currentRole !== "admin") return;
  if (!state.students.length) return;
  if (!window.confirm("Remove every student from this class?")) return;
  if (await saveState({ ...state, students: [] })) {
    cancelEdit();
    form.reset();
    render();
  }
});

document.querySelector("#download-csv").addEventListener("click", downloadCsv);

document.querySelector("#admin-view thead").addEventListener("click", async (event) => {
  const button = event.target.closest("[data-sort]");
  if (!button || currentRole !== "admin") return;
  const key = button.dataset.sort;
  const nextState = {
    ...state,
    sort: {
      key,
      dir: state.sort.key === key && state.sort.dir === "asc" ? "desc" : "asc",
    },
  };
  if (await saveState(nextState)) render();
});

rosterBody.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button || currentRole !== "admin") return;
  const student = state.students.find((item) => item.id === button.dataset.id);
  if (!student) return;
  if (button.dataset.action === "edit") {
    startEdit(student);
    return;
  }
  if (window.confirm(`Remove ${student.name} from the roster?`)) {
    const nextState = {
      ...state,
      students: state.students.filter((item) => item.id !== student.id),
    };
    if (await saveState(nextState)) {
      if (editingId === student.id) cancelEdit();
      render();
    }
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

function showError(message, global = false) {
  const appError = document.querySelector("#app-error");
  if (global) {
    formError.hidden = true;
    appError.hidden = !message;
    appError.textContent = message;
    return;
  }
  appError.hidden = true;
  formError.hidden = !message;
  formError.textContent = message;
}

function setSaving(saving) {
  adminView.querySelectorAll("button, input").forEach((control) => {
    control.disabled = saving;
  });
  document.querySelector("#sign-out").disabled = saving;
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
  renderUserPanel(students);
  document.querySelectorAll(".sort").forEach((button) => {
    button.setAttribute("aria-sort", button.dataset.sort === state.sort.key ? (state.sort.dir === "asc" ? "ascending" : "descending") : "none");
  });
}

function renderUserPanel(students) {
  const statsGrid = document.querySelector("#user-stat-grid");
  const roster = document.querySelector("#user-roster-body");
  const empty = document.querySelector("#user-roster-empty");
  const note = document.querySelector("#user-summary-note");
  statsGrid.replaceChildren();
  roster.replaceChildren();
  empty.hidden = students.length > 0;
  if (!students.length) {
    note.textContent = "No class results are available yet.";
    return;
  }

  const stats = classStats(students);
  note.textContent = `${students.length} student${students.length === 1 ? "" : "s"} · passing score ${state.passingScore}`;
  for (const [label, value] of [
    ["Class average", formatScore(stats.mean)],
    ["Median", formatScore(stats.median)],
    ["Pass rate", `${formatScore(stats.passRate)}%`],
  ]) {
    const card = document.createElement("div");
    card.className = "stat";
    const caption = document.createElement("span");
    caption.textContent = label;
    const strong = document.createElement("strong");
    strong.textContent = value;
    card.append(caption, strong);
    statsGrid.append(card);
  }

  for (const student of students) {
    const row = document.createElement("tr");
    row.append(
      cell(student.name),
      cell(formatScore(student.average)),
      letterCell(student.letter),
      statusCell(student.support)
    );
    roster.append(row);
  }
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

async function saveState(nextState) {
  if (!supabaseClient || currentRole !== "admin") {
    showError("Only a signed-in administrator can save class changes.", true);
    return false;
  }
  setSaving(true);
  try {
    await StudentDatabase.saveSharedState(nextState, supabaseClient);
    state = nextState;
    showError("");
    return true;
  } catch (error) {
    showError("Could not save the change to the shared class. Your saved data is unchanged; check the connection and permissions.", true);
    return false;
  } finally {
    setSaving(false);
  }
}
