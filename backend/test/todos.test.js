import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addTodo, completeTodo } from '../src/todos.js';

test('addTodo appends a trimmed todo', () => {
  assert.deepEqual(addTodo([], '  milk '), [{ id: 1, title: 'milk', done: false }]);
});

test('addTodo rejects an empty title', () => {
  assert.throws(() => addTodo([], ' '));
});

test('completeTodo marks only the given todo', () => {
  const todos = addTodo(addTodo([], 'a'), 'b');
  assert.deepEqual(completeTodo(todos, 2).map((t) => t.done), [false, true]);
});

import { removeTodo } from "../src/todos.js";
test("removeTodo removes only the given todo", () => {
  assert.deepEqual(removeTodo(addTodo(addTodo([], "a"), "b"), 1).map((t) => t.title), ["b"]);
});

import { findTodo } from "../src/todos.js";
test("findTodo returns the todo with the given id", () => {
  assert.equal(findTodo(addTodo([], "a"), 1).title, "a");
});
