const StudentDatabase = (() => {
  const DATABASE_NAME = "student-performance-analyzer-db";
  const DATABASE_VERSION = 1;
  const STORE_NAME = "application-state";
  const STATE_KEY = "class-data";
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
        if (!database.objectStoreNames.contains(STORE_NAME)) {
          database.createObjectStore(STORE_NAME);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function runStore(database, mode, operation) {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, mode);
      const store = transaction.objectStore(STORE_NAME);
      const request = operation(store);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function normalizeState(saved) {
    if (!saved || !Array.isArray(saved.students)) {
      return freshState();
    }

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

  async function loadState() {
    const database = await openDatabase();
    let saved = await runStore(database, "readonly", (store) => store.get(STATE_KEY));

    if (!saved) {
      try {
        saved = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) || "null");
      } catch {
        saved = null;
      }
    }

    const state = normalizeState(saved);
    if (!saved) {
      await runStore(database, "readwrite", (store) => store.put(state, STATE_KEY));
    } else {
      await runStore(database, "readwrite", (store) => store.put(state, STATE_KEY));
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    }
    database.close();
    return state;
  }

  async function saveState(state) {
    const database = await openDatabase();
    await runStore(database, "readwrite", (store) => store.put(normalizeState(state), STATE_KEY));
    database.close();
  }

  return { loadState, saveState, freshState };
})();
