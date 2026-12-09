const StudentDatabase = (() => {
  const DATABASE_NAME = "student-performance-analyzer-db";
  const DATABASE_VERSION = 2;
  const LEGACY_STORAGE_KEY = "student-performance-analyzer";

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) {
        reject(new Error("IndexedDB is not supported by this browser."));
        return;
      }

      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains("settings")) {
          database.createObjectStore("settings", { keyPath: "key" });
        }
        if (!database.objectStoreNames.contains("students")) {
          database.createObjectStore("students", { keyPath: "id" });
        }
        if (!database.objectStoreNames.contains("scores")) {
          const scores = database.createObjectStore("scores", { keyPath: "id" });
          scores.createIndex("studentId", "studentId", { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function normalizeState(saved) {
    if (!saved || !Array.isArray(saved.students)) return freshState();

    const passingScore = Number(saved.passingScore);
    return {
      passingScore: Number.isInteger(passingScore) && passingScore >= 0 && passingScore <= 100
        ? passingScore
        : 70,
      sort: saved.sort?.key ? {
        key: ["name", "average", "letter", "status"].includes(saved.sort.key)
          ? saved.sort.key
          : "name",
        dir: saved.sort.dir === "desc" ? "desc" : "asc",
      } : { key: "name", dir: "asc" },
      students: saved.students
        .filter((student) => student && typeof student.name === "string" && Array.isArray(student.scores))
        .map((student) => ({
          id: typeof student.id === "string" ? student.id : crypto.randomUUID(),
          name: student.name.trim(),
          scores: student.scores
            .filter((score) => Number.isFinite(Number(score)))
            .map((score) => Math.round(Number(score) * 10) / 10)
            .filter((score) => score >= 0 && score <= 100),
        }))
        .filter((student) => student.name && student.scores.length),
    };
  }

  function freshState() {
    return { passingScore: 70, students: [], sort: { key: "name", dir: "asc" } };
  }

  async function getAll(store) {
    return requestResult(store.getAll());
  }

  async function loadState() {
    const database = await openDatabase();

    const readTransaction = database.transaction(["settings", "students", "scores"], "readonly");
    const settingsStore = readTransaction.objectStore("settings");
    const studentsStore = readTransaction.objectStore("students");
    const scoresStore = readTransaction.objectStore("scores");

    const [settings, students, scores] = await Promise.all([
      getAll(settingsStore),
      getAll(studentsStore),
      getAll(scoresStore),
    ]);

    let state;
    if (students.length || settings.length) {
      const classSettings = settings.find((item) => item.key === "class") || {};
      state = normalizeState({
        passingScore: classSettings.passingScore,
        sort: classSettings.sort,
        students: students.map((student) => ({
          id: student.id,
          name: student.name,
          scores: scores
            .filter((score) => score.studentId === student.id)
            .sort((a, b) => a.position - b.position)
            .map((score) => score.value),
        })),
      });
    } else {
      try {
        const legacyDatabase = database.transaction("application-state", "readonly")
          .objectStore("application-state")
          .get("class-data");
        const legacyState = await requestResult(legacyDatabase);
        state = normalizeState(legacyState || JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) || "null"));
      } catch (error) {
        try {
          state = normalizeState(JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) || "null"));
        } catch {
          state = freshState();
        }
      }

      if (state.students.length || state.passingScore !== 70) {
        await saveState(state, database);
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      }
    }

    database.close();
    return state;
  }

  function saveState(state, existingDatabase) {
    return (async () => {
      const normalized = normalizeState(state);
      const database = existingDatabase || await openDatabase();
      const transaction = database.transaction(["settings", "students", "scores"], "readwrite");

      transaction.objectStore("settings").clear();
      transaction.objectStore("settings").put({
        key: "class",
        passingScore: normalized.passingScore,
        sort: normalized.sort,
      });

      const students = transaction.objectStore("students");
      const scores = transaction.objectStore("scores");
      students.clear();
      scores.clear();

      normalized.students.forEach((student) => {
        students.put({ id: student.id, name: student.name });
        student.scores.forEach((value, position) => {
          scores.put({ id: `${student.id}:${position}`, studentId: student.id, position, value });
        });
      });

      await new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });

      if (!existingDatabase) database.close();
    })();
  }

  async function loadSharedState(client, role) {
    if (role === "user") {
      const { data, error } = await client.rpc("get_shared_class_for_user");
      if (error) throw error;
      return data ? normalizeState(data) : null;
    }

    if (role !== "super_admin") {
      throw new Error("Only a super admin can read the full shared class.");
    }

    const { data, error } = await client
      .from("class_state")
      .select("state")
      .eq("id", 1)
      .maybeSingle();
    if (error) throw error;
    return data ? normalizeState(data.state) : null;
  }

  async function createSharedState(state, client) {
    const { error } = await client
      .from("class_state")
      .insert({ id: 1, state: normalizeState(state) });
    if (error) throw error;
  }

  async function saveSharedState(state, client) {
    const { error } = await client
      .from("class_state")
      .upsert(
        { id: 1, state: normalizeState(state), updated_at: new Date().toISOString() },
        { onConflict: "id" }
      );
    if (error) throw error;
  }

  return { loadState, saveState, freshState, loadSharedState, createSharedState, saveSharedState };
})();
