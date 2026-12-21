import API from "../api.js";
import {
  getCachedTodos,
  getPendingTodoMutations,
  markTodoCreated,
  removeTodoMutation,
} from "./offlineTodoStore.js";

export async function syncPendingTodos(userId) {
  while (true) {
    const [mutation] = await getPendingTodoMutations(userId);
    if (!mutation) return;

    if (mutation.type === "create") {
      const response = await API.post("/todos", {
        ...mutation.data,
        clientId: mutation.clientId,
      });
      await markTodoCreated(userId, mutation.todoId, response.data.todo);
    } else {
      const todos = await getCachedTodos(userId);
      const todo = todos.find((item) => item.id === mutation.todoId);
      const remoteId = mutation.remoteId || todo?.remoteId;
      if (!remoteId) {
        throw new Error(`Missing server ID for queued todo ${mutation.todoId}.`);
      }

      if (mutation.type === "toggle") {
        await API.put(`/todos/${remoteId}`, mutation.data);
      } else if (mutation.type === "edit") {
        await API.patch(`/todos/${remoteId}`, mutation.data);
      } else if (mutation.type === "delete") {
        try {
          await API.delete(`/todos/${remoteId}`);
        } catch (error) {
          if (error.response?.status !== 404) throw error;
        }
      } else {
        throw new Error(`Unknown queued todo operation: ${mutation.type}`);
      }
    }

    await removeTodoMutation(userId, mutation.sequence);
  }
}
