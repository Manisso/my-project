export const STORAGE_KEY = 'todo_app_tasks_v1';
export const THEME_KEY = 'todo_app_theme_v1';
export const PRIORITIES = ['low', 'medium', 'high'];
export const STATUS_FILTERS = ['all', 'active', 'completed'];
export const SORT_OPTIONS = ['created_desc', 'created_asc', 'due_date', 'priority'];

const PRIORITY_RANK = {
  high: 3,
  medium: 2,
  low: 1,
};

/**
 * Generates a unique task identifier.
 * @returns {string}
 */
function generateId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `task_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Returns today's date in YYYY-MM-DD local format.
 * @param {Date} [date]
 * @returns {string}
 */
export function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Normalizes and validates raw task input.
 * @param {object} input
 * @returns {{ title: string, notes: string, priority: string, category: string, dueDate: string }}
 */
export function normalizeTaskInput(input = {}) {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) {
    throw new Error('Task title is required');
  }

  const notes = typeof input.notes === 'string' ? input.notes.trim() : '';
  const priority = PRIORITIES.includes(input.priority) ? input.priority : 'medium';
  const category = typeof input.category === 'string' ? input.category.trim() : '';
  const dueDate =
    typeof input.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate.trim())
      ? input.dueDate.trim()
      : '';

  return { title, notes, priority, category, dueDate };
}

/**
 * Checks whether a task is overdue relative to `today` (YYYY-MM-DD).
 * Completed tasks are never considered overdue.
 * @param {object} task
 * @param {string} [today]
 * @returns {boolean}
 */
export function isTaskOverdue(task, today = getLocalDateString()) {
  if (!task || task.completed || !task.dueDate) {
    return false;
  }
  return task.dueDate < today;
}

/**
 * Creates a memory-backed storage adapter for environments without localStorage.
 * @returns {{ getItem: Function, setItem: Function, removeItem: Function }}
 */
export function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
  };
}

function resolveDefaultStorage() {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      const testKey = '__todo_storage_test__';
      globalThis.localStorage.setItem(testKey, '1');
      globalThis.localStorage.removeItem(testKey);
      return globalThis.localStorage;
    }
  } catch {
    // Fall back to in-memory storage when localStorage is blocked or unavailable.
  }
  return createMemoryStorage();
}

function sanitizeStoredTask(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.title !== 'string') {
    return null;
  }
  const title = raw.title.trim();
  if (!title) {
    return null;
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : generateId(),
    title,
    notes: typeof raw.notes === 'string' ? raw.notes.trim() : '',
    priority: PRIORITIES.includes(raw.priority) ? raw.priority : 'medium',
    category: typeof raw.category === 'string' ? raw.category.trim() : '',
    dueDate:
      typeof raw.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDate)
        ? raw.dueDate
        : '',
    completed: Boolean(raw.completed),
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
}

/**
 * State container and persistence manager for to-do items.
 */
export class TodoStore {
  /**
   * @param {{ storage?: Storage, storageKey?: string, now?: () => Date }} [options]
   */
  constructor(options = {}) {
    this.storage = options.storage ?? resolveDefaultStorage();
    this.storageKey = options.storageKey ?? STORAGE_KEY;
    this.now = options.now ?? (() => new Date());
    this.listeners = new Set();
    this.tasks = this._load();
  }

  _load() {
    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.map(sanitizeStoredTask).filter(Boolean);
    } catch {
      return [];
    }
  }

  _persist() {
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(this.tasks));
    } catch {
      // Ignore storage quota errors cleanly.
    }
  }

  _notify() {
    this._persist();
    const snapshot = this.getTasks();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  /**
   * Subscribes to store changes.
   * @param {(tasks: Array<object>) => void} listener
   * @returns {() => void}
   */
  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /**
   * Returns a shallow-cloned list of all tasks.
   * @returns {Array<object>}
   */
  getTasks() {
    return this.tasks.map((task) => ({ ...task }));
  }

  /**
   * Adds a new task and persists the store.
   * @param {object} input
   * @returns {object}
   */
  addTask(input) {
    const clean = normalizeTaskInput(input);
    const timestamp = this.now().toISOString();
    const task = {
      id: generateId(),
      ...clean,
      completed: false,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.tasks.unshift(task);
    this._notify();
    return { ...task };
  }

  /**
   * Updates fields on an existing task.
   * @param {string} id
   * @param {object} patch
   * @returns {object}
   */
  updateTask(id, patch = {}) {
    const index = this.tasks.findIndex((task) => task.id === id);
    if (index === -1) {
      throw new Error(`Task not found: ${id}`);
    }

    const current = this.tasks[index];
    const merged = normalizeTaskInput({
      title: patch.title !== undefined ? patch.title : current.title,
      notes: patch.notes !== undefined ? patch.notes : current.notes,
      priority: patch.priority !== undefined ? patch.priority : current.priority,
      category: patch.category !== undefined ? patch.category : current.category,
      dueDate: patch.dueDate !== undefined ? patch.dueDate : current.dueDate,
    });

    const updated = {
      ...current,
      ...merged,
      completed: patch.completed !== undefined ? Boolean(patch.completed) : current.completed,
      updatedAt: this.now().toISOString(),
    };

    this.tasks[index] = updated;
    this._notify();
    return { ...updated };
  }

  /**
   * Toggles the completed state of a task.
   * @param {string} id
   * @returns {object}
   */
  toggleTask(id) {
    const task = this.tasks.find((item) => item.id === id);
    if (!task) {
      throw new Error(`Task not found: ${id}`);
    }
    return this.updateTask(id, { completed: !task.completed });
  }

  /**
   * Removes a task by ID.
   * @param {string} id
   * @returns {boolean}
   */
  deleteTask(id) {
    const next = this.tasks.filter((task) => task.id !== id);
    if (next.length === this.tasks.length) {
      return false;
    }
    this.tasks = next;
    this._notify();
    return true;
  }

  /**
   * Removes all completed tasks and returns how many were removed.
   * @returns {number}
   */
  clearCompleted() {
    const before = this.tasks.length;
    this.tasks = this.tasks.filter((task) => !task.completed);
    const removed = before - this.tasks.length;
    if (removed > 0) {
      this._notify();
    }
    return removed;
  }

  /**
   * Sets every task's completed state to `completed`.
   * @param {boolean} completed
   */
  toggleAll(completed) {
    const target = Boolean(completed);
    const timestamp = this.now().toISOString();
    let changed = false;
    this.tasks = this.tasks.map((task) => {
      if (task.completed === target) {
        return task;
      }
      changed = true;
      return { ...task, completed: target, updatedAt: timestamp };
    });
    if (changed) {
      this._notify();
    }
  }

  /**
   * Returns aggregate task counts.
   * @param {string} [today]
   * @returns {{ total: number, active: number, completed: number, overdue: number }}
   */
  getStats(today = getLocalDateString(this.now())) {
    let completed = 0;
    let overdue = 0;
    for (const task of this.tasks) {
      if (task.completed) {
        completed += 1;
      } else if (isTaskOverdue(task, today)) {
        overdue += 1;
      }
    }
    const total = this.tasks.length;
    return {
      total,
      active: total - completed,
      completed,
      overdue,
    };
  }

  /**
   * Returns sorted unique non-empty categories currently in the store.
   * @returns {Array<string>}
   */
  getCategories() {
    const set = new Set();
    for (const task of this.tasks) {
      if (task.category) {
        set.add(task.category);
      }
    }
    return [...set].sort((a, b) => a.localeCompare(b));
  }

  /**
   * Filters and sorts tasks without mutating stored order.
   * @param {object} [criteria]
   * @returns {Array<object>}
   */
  query(criteria = {}) {
    const {
      status = 'all',
      search = '',
      category = 'all',
      priority = 'all',
      sortBy = 'created_desc',
    } = criteria;

    const queryText = typeof search === 'string' ? search.trim().toLowerCase() : '';

    const filtered = this.tasks.filter((task) => {
      if (status === 'active' && task.completed) return false;
      if (status === 'completed' && !task.completed) return false;
      if (category !== 'all' && task.category !== category) return false;
      if (priority !== 'all' && task.priority !== priority) return false;

      if (queryText) {
        const haystack = `${task.title} ${task.notes} ${task.category}`.toLowerCase();
        if (!haystack.includes(queryText)) return false;
      }
      return true;
    });

    const sorted = filtered.map((task) => ({ ...task }));

    sorted.sort((a, b) => {
      if (sortBy === 'created_asc') {
        return a.createdAt.localeCompare(b.createdAt);
      }
      if (sortBy === 'due_date') {
        if (a.dueDate && b.dueDate) {
          const cmp = a.dueDate.localeCompare(b.dueDate);
          if (cmp !== 0) return cmp;
        } else if (a.dueDate) {
          return -1;
        } else if (b.dueDate) {
          return 1;
        }
        return b.createdAt.localeCompare(a.createdAt);
      }
      if (sortBy === 'priority') {
        const diff = PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
        if (diff !== 0) return diff;
        return b.createdAt.localeCompare(a.createdAt);
      }
      // Default: created_desc
      return b.createdAt.localeCompare(a.createdAt);
    });

    return sorted;
  }

  /**
   * Exports all tasks as formatted JSON.
   * @returns {string}
   */
  exportJSON() {
    return JSON.stringify(
      {
        version: 1,
        exportedAt: this.now().toISOString(),
        tasks: this.tasks,
      },
      null,
      2
    );
  }

  /**
   * Imports tasks from a JSON string (array of tasks or `{ tasks: [...] }` object).
   * @param {string} jsonString
   * @param {{ merge?: boolean }} [options]
   * @returns {number} Number of imported tasks
   */
  importJSON(jsonString, options = {}) {
    const parsed = JSON.parse(jsonString);
    const list = Array.isArray(parsed) ? parsed : parsed?.tasks;
    if (!Array.isArray(list)) {
      throw new Error('Invalid import format: expected a tasks array');
    }

    const sanitized = list.map(sanitizeStoredTask).filter(Boolean);
    if (options.merge) {
      const existingIds = new Set(this.tasks.map((t) => t.id));
      const newOnes = sanitized.filter((t) => !existingIds.has(t.id));
      this.tasks = [...newOnes, ...this.tasks];
      if (newOnes.length > 0) {
        this._notify();
      }
      return newOnes.length;
    }

    this.tasks = sanitized;
    this._notify();
    return sanitized.length;
  }
}
