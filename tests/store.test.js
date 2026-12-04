import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TodoStore,
  createMemoryStorage,
  getLocalDateString,
  isTaskOverdue,
  normalizeTaskInput,
} from '../src/store.js';

function createClock(startIso = '2026-12-04T08:00:00.000Z') {
  let ms = Date.parse(startIso);
  return () => {
    const d = new Date(ms);
    ms += 1000;
    return d;
  };
}

test('normalizeTaskInput trims fields and applies safe defaults', () => {
  const clean = normalizeTaskInput({
    title: '  Buy groceries  ',
    notes: '  Milk and bread ',
    priority: 'invalid',
    category: ' Errands ',
    dueDate: '2026-12-05',
  });

  assert.deepEqual(clean, {
    title: 'Buy groceries',
    notes: 'Milk and bread',
    priority: 'medium',
    category: 'Errands',
    dueDate: '2026-12-05',
  });

  assert.throws(() => normalizeTaskInput({ title: '   ' }), /Task title is required/);
});

test('TodoStore adds, toggles, updates, and deletes tasks with persistence', () => {
  const storage = createMemoryStorage();
  const store = new TodoStore({ storage, now: createClock() });

  const added = store.addTask({
    title: 'Write unit tests',
    priority: 'high',
    category: 'Work',
    dueDate: '2026-12-05',
    notes: 'Cover edge cases',
  });

  assert.equal(added.title, 'Write unit tests');
  assert.equal(added.completed, false);
  assert.equal(store.getTasks().length, 1);

  const toggled = store.toggleTask(added.id);
  assert.equal(toggled.completed, true);

  const updated = store.updateTask(added.id, {
    title: 'Write thorough unit tests',
    priority: 'low',
  });
  assert.equal(updated.title, 'Write thorough unit tests');
  assert.equal(updated.priority, 'low');
  assert.equal(updated.completed, true);

  // Rehydrate from the same storage to verify persistence.
  const rehydrated = new TodoStore({ storage });
  assert.equal(rehydrated.getTasks().length, 1);
  assert.equal(rehydrated.getTasks()[0].title, 'Write thorough unit tests');

  assert.equal(rehydrated.deleteTask(added.id), true);
  assert.equal(rehydrated.deleteTask(added.id), false);
  assert.equal(rehydrated.getTasks().length, 0);
});

test('TodoStore query filters by status, category, priority, search, and sorts cleanly', () => {
  const storage = createMemoryStorage();
  const store = new TodoStore({ storage, now: createClock() });

  const t1 = store.addTask({
    title: 'Prepare roadmap',
    priority: 'low',
    category: 'Work',
    dueDate: '2026-12-10',
  });
  const t2 = store.addTask({
    title: 'Book dentist',
    priority: 'high',
    category: 'Personal',
    dueDate: '2026-12-03',
  });
  const t3 = store.addTask({
    title: 'Review PR #42',
    priority: 'medium',
    category: 'Work',
    notes: 'Check accessibility',
  });

  store.toggleTask(t1.id);

  assert.equal(store.query({ status: 'active' }).length, 2);
  assert.equal(store.query({ status: 'completed' }).length, 1);
  assert.equal(store.query({ category: 'Work' }).length, 2);
  assert.equal(store.query({ priority: 'high' })[0].id, t2.id);
  assert.equal(store.query({ search: 'accessibility' })[0].id, t3.id);

  const byPriority = store.query({ sortBy: 'priority' }).map((t) => t.id);
  assert.deepEqual(byPriority, [t2.id, t3.id, t1.id]);

  const byDue = store.query({ sortBy: 'due_date' }).map((t) => t.id);
  assert.deepEqual(byDue, [t2.id, t1.id, t3.id]);
});

test('TodoStore stats, overdue detection, toggleAll, and clearCompleted', () => {
  const storage = createMemoryStorage();
  const store = new TodoStore({ storage, now: createClock('2026-12-04T09:00:00.000Z') });

  const overdueTask = store.addTask({ title: 'Pay rent', dueDate: '2026-12-01' });
  store.addTask({ title: 'Submit report', dueDate: '2026-12-04' });
  store.addTask({ title: 'Plan trip', dueDate: '2026-12-20' });

  assert.equal(isTaskOverdue(overdueTask, '2026-12-04'), true);
  assert.deepEqual(store.getStats('2026-12-04'), {
    total: 3,
    active: 3,
    completed: 0,
    overdue: 1,
  });

  store.toggleTask(overdueTask.id);
  assert.equal(isTaskOverdue(store.getTasks().find((t) => t.id === overdueTask.id), '2026-12-04'), false);
  assert.equal(store.clearCompleted(), 1);
  assert.equal(store.getTasks().length, 2);

  store.toggleAll(true);
  assert.equal(store.getStats('2026-12-04').completed, 2);
  store.toggleAll(false);
  assert.equal(store.getStats('2026-12-04').active, 2);
});

test('TodoStore handles exportJSON, importJSON, and corrupted storage gracefully', () => {
  const storage = createMemoryStorage();
  storage.setItem('todo_app_tasks_v1', '{not valid json');

  const store = new TodoStore({ storage, now: createClock() });
  assert.deepEqual(store.getTasks(), []);

  store.addTask({ title: 'Initial task', category: 'General' });
  const exported = store.exportJSON();

  const targetStore = new TodoStore({ storage: createMemoryStorage(), now: createClock() });
  targetStore.addTask({ title: 'Existing task' });
  const addedCount = targetStore.importJSON(exported, { merge: true });
  assert.equal(addedCount, 1);
  assert.equal(targetStore.getTasks().length, 2);

  // Importing the same payload again with merge should skip duplicate IDs.
  assert.equal(targetStore.importJSON(exported, { merge: true }), 0);

  assert.throws(() => targetStore.importJSON('{"bad": true}'), /Invalid import format/);
});

test('getLocalDateString formats YYYY-MM-DD', () => {
  const date = new Date(2026, 11, 4); // Dec 4, 2026
  assert.equal(getLocalDateString(date), '2026-12-04');
});
