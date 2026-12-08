export function formatTodo(todo) {
  return `${todo.done ? '[x]' : '[ ]'} ${todo.title}`;
}

export function formatCount(todos) {
  return todos.length === 1 ? "1 todo" : `${todos.length} todos`;
}
