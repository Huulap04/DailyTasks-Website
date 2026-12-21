const DATABASE_VERSION = 1;
const TODO_STORE = "todos";
const MUTATION_STORE = "mutations";

const databaseName = (userId) => `daily-tasks-${userId}`;

function openDatabase(userId) {
  if (!userId) {
    return Promise.reject(new Error("A user ID is required for offline storage."));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName(userId), DATABASE_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(TODO_STORE)) {
        database.createObjectStore(TODO_STORE, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(MUTATION_STORE)) {
        database.createObjectStore(MUTATION_STORE, {
          keyPath: "sequence",
          autoIncrement: true,
        });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function makeClientId() {
  if (crypto.randomUUID) return crypto.randomUUID();

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return [...bytes]
    .map((byte, index) => `${[4, 6, 8, 10].includes(index) ? "-" : ""}${byte.toString(16).padStart(2, "0")}`)
    .join("");
}

export async function getCachedTodos(userId) {
  const database = await openDatabase(userId);
  const transaction = database.transaction(TODO_STORE, "readonly");
  const done = transactionDone(transaction);
  const todos = await requestResult(transaction.objectStore(TODO_STORE).getAll());
  await done;
  return todos.sort((first, second) =>
    new Date(second.created_at || 0) - new Date(first.created_at || 0),
  );
}

export async function cacheServerTodos(userId, serverTodos) {
  const database = await openDatabase(userId);
  const transaction = database.transaction(
    [TODO_STORE, MUTATION_STORE],
    "readwrite",
  );
  const todosStore = transaction.objectStore(TODO_STORE);
  const mutationsStore = transaction.objectStore(MUTATION_STORE);
  const currentTodosRequest = todosStore.getAll();
  const mutationsRequest = mutationsStore.getAll();
  let currentTodos;
  let mutations;
  let writesApplied = false;

  const replaceCache = () => {
    if (!currentTodos || !mutations || writesApplied) return;
    writesApplied = true;

    const pendingTodoIds = new Set(mutations.map((mutation) => mutation.todoId));
    const pendingDeletes = new Set(
      mutations
        .filter((mutation) => mutation.type === "delete")
        .map((mutation) => mutation.todoId),
    );
    const serverIds = new Set(serverTodos.map((todo) => String(todo.id)));
    const nextTodos = new Map(
      serverTodos
        .filter((todo) => !pendingDeletes.has(String(todo.id)))
        .map((todo) => [
          String(todo.id),
          { ...todo, id: String(todo.id), remoteId: todo.id, syncStatus: "synced" },
        ]),
    );

    for (const todo of currentTodos) {
      if (
        pendingTodoIds.has(todo.id) ||
        (!todo.remoteId && todo.syncStatus === "pending")
      ) {
        nextTodos.set(todo.id, todo);
      }
    }

    for (const todo of currentTodos) {
      if (!serverIds.has(todo.id) && !pendingTodoIds.has(todo.id) && todo.remoteId) {
        todosStore.delete(todo.id);
      }
    }

    for (const todo of nextTodos.values()) todosStore.put(todo);
  };

  currentTodosRequest.onsuccess = () => {
    currentTodos = currentTodosRequest.result;
    replaceCache();
  };
  mutationsRequest.onsuccess = () => {
    mutations = mutationsRequest.result;
    replaceCache();
  };
  await transactionDone(transaction);
}

export async function queueTodoCreate(userId, data) {
  const clientId = makeClientId();
  const id = `local-${clientId}`;
  const todo = {
    ...data,
    id,
    remoteId: null,
    completed: false,
    created_at: new Date().toISOString(),
    syncStatus: "pending",
  };
  const database = await openDatabase(userId);
  const transaction = database.transaction(
    [TODO_STORE, MUTATION_STORE],
    "readwrite",
  );
  transaction.objectStore(TODO_STORE).put(todo);
  transaction.objectStore(MUTATION_STORE).add({
    type: "create",
    todoId: id,
    clientId,
    data,
  });
  await transactionDone(transaction);
  return todo;
}

export async function queueTodoUpdate(userId, todoId, type, data) {
  const database = await openDatabase(userId);
  const transaction = database.transaction(
    [TODO_STORE, MUTATION_STORE],
    "readwrite",
  );
  const todosStore = transaction.objectStore(TODO_STORE);
  const mutationsStore = transaction.objectStore(MUTATION_STORE);
  const todoRequest = todosStore.get(String(todoId));
  let updatedTodo;

  todoRequest.onsuccess = () => {
    const todo = todoRequest.result;
    if (!todo) {
      transaction.abort();
      return;
    }

    const mutationsRequest = mutationsStore.getAll();
    mutationsRequest.onsuccess = () => {
      updatedTodo = { ...todo, ...data, syncStatus: "pending" };
      todosStore.put(updatedTodo);

      const pendingCreate = mutationsRequest.result.find(
        (mutation) => mutation.type === "create" && mutation.todoId === String(todoId),
      );
      if (pendingCreate) {
        if (type === "edit") {
          mutationsStore.put({
            ...pendingCreate,
            data: { ...pendingCreate.data, ...data },
          });
        } else {
          mutationsStore.add({
            type,
            todoId: String(todoId),
            data,
          });
        }
      } else {
        mutationsStore.add({
          type,
          todoId: String(todoId),
          remoteId: todo.remoteId || Number(todo.id),
          data,
        });
      }
    };
  };

  await transactionDone(transaction);
  return updatedTodo;
}

export async function queueTodoDelete(userId, todoId) {
  const database = await openDatabase(userId);
  const transaction = database.transaction(
    [TODO_STORE, MUTATION_STORE],
    "readwrite",
  );
  const todosStore = transaction.objectStore(TODO_STORE);
  const mutationsStore = transaction.objectStore(MUTATION_STORE);
  const todoRequest = todosStore.get(String(todoId));

  todoRequest.onsuccess = () => {
    const todo = todoRequest.result;
    if (!todo) {
      transaction.abort();
      return;
    }

    const mutationsRequest = mutationsStore.getAll();
    mutationsRequest.onsuccess = () => {
      todosStore.delete(String(todoId));
      const pendingCreate = mutationsRequest.result.find(
        (mutation) => mutation.type === "create" && mutation.todoId === String(todoId),
      );

      if (pendingCreate) {
        for (const mutation of mutationsRequest.result) {
          if (mutation.todoId === String(todoId)) {
            mutationsStore.delete(mutation.sequence);
          }
        }
      } else {
        mutationsStore.add({
          type: "delete",
          todoId: String(todoId),
          remoteId: todo.remoteId || Number(todo.id),
        });
      }
    };
  };

  await transactionDone(transaction);
}

export async function getPendingTodoMutations(userId) {
  const database = await openDatabase(userId);
  const transaction = database.transaction(MUTATION_STORE, "readonly");
  const done = transactionDone(transaction);
  const mutations = await requestResult(
    transaction.objectStore(MUTATION_STORE).getAll(),
  );
  await done;
  return mutations.sort((first, second) => first.sequence - second.sequence);
}

export async function removeTodoMutation(userId, sequence) {
  const database = await openDatabase(userId);
  const transaction = database.transaction(MUTATION_STORE, "readwrite");
  transaction.objectStore(MUTATION_STORE).delete(sequence);
  await transactionDone(transaction);
}

export async function markTodoCreated(userId, localId, serverTodo) {
  const database = await openDatabase(userId);
  const transaction = database.transaction(
    [TODO_STORE, MUTATION_STORE],
    "readwrite",
  );
  const todosStore = transaction.objectStore(TODO_STORE);
  const mutationsStore = transaction.objectStore(MUTATION_STORE);
  const mutationsRequest = mutationsStore.getAll();
  const todoRequest = todosStore.get(localId);
  let mutations;
  let localTodo;
  let writesApplied = false;

  const updateStores = () => {
    if (!mutations || !localTodo || writesApplied) return;
    writesApplied = true;

    todosStore.delete(localId);
    todosStore.put({
      ...localTodo,
      ...serverTodo,
      id: String(serverTodo.id),
      remoteId: serverTodo.id,
      syncStatus: "synced",
    });

    for (const mutation of mutations) {
      if (mutation.todoId === localId) {
        mutationsStore.put({
          ...mutation,
          todoId: String(serverTodo.id),
          remoteId: serverTodo.id,
        });
      }
    }
  };

  mutationsRequest.onsuccess = () => {
    mutations = mutationsRequest.result;
    updateStores();
  };
  todoRequest.onsuccess = () => {
    localTodo = todoRequest.result;
    updateStores();
  };
  await transactionDone(transaction);
}

export async function upsertCachedTodo(userId, todo) {
  const database = await openDatabase(userId);
  const transaction = database.transaction(TODO_STORE, "readwrite");
  transaction.objectStore(TODO_STORE).put({
    ...todo,
    id: String(todo.id),
    remoteId: todo.remoteId || todo.id,
    syncStatus: "synced",
  });
  await transactionDone(transaction);
}

export async function removeCachedTodo(userId, todoId) {
  const database = await openDatabase(userId);
  const transaction = database.transaction(TODO_STORE, "readwrite");
  transaction.objectStore(TODO_STORE).delete(String(todoId));
  await transactionDone(transaction);
}
