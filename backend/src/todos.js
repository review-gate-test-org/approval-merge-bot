export function addTodo(todos, title) {
  if (!title || !title.trim()) throw new Error('title is required');
  return [...todos, { id: todos.length + 1, title: title.trim(), done: false }];
}

export function completeTodo(todos, id) {
  return todos.map((t) => (t.id === id ? { ...t, done: true } : t));
}

export function removeTodo(todos, id) {
  return todos.filter((t) => t.id !== id);
}

export const countTodos = (todos) => todos.length;
export const hasTodos = (todos) => todos.length > 0;

export const isDone = (todo) => todo.done;

// Removes every completed todo and keeps the open ones.
export function clearDone(todos) {
  return todos.filter((t) => t.done);
}
