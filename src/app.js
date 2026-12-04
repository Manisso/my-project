import {
  THEME_KEY,
  TodoStore,
  getLocalDateString,
  isTaskOverdue,
} from './store.js';

const PRIORITY_LABELS = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

const store = new TodoStore();

const uiState = {
  status: 'all',
  search: '',
  category: 'all',
  priority: 'all',
  sortBy: 'created_desc',
  editingId: null,
};

const el = {
  form: document.getElementById('task-form'),
  newTitle: document.getElementById('new-title'),
  newPriority: document.getElementById('new-priority'),
  newCategory: document.getElementById('new-category'),
  newDueDate: document.getElementById('new-due-date'),
  newNotes: document.getElementById('new-notes'),
  formError: document.getElementById('form-error'),
  summaryText: document.getElementById('summary-text'),
  progressBar: document.getElementById('progress-bar'),
  countAll: document.getElementById('count-all'),
  countActive: document.getElementById('count-active'),
  countCompleted: document.getElementById('count-completed'),
  tabs: [...document.querySelectorAll('.tab[data-status]')],
  searchInput: document.getElementById('search-input'),
  filterCategory: document.getElementById('filter-category'),
  filterPriority: document.getElementById('filter-priority'),
  sortSelect: document.getElementById('sort-select'),
  categorySuggestions: document.getElementById('category-suggestions'),
  taskList: document.getElementById('task-list'),
  emptyState: document.getElementById('empty-state'),
  emptyTitle: document.getElementById('empty-title'),
  emptySubtitle: document.getElementById('empty-subtitle'),
  bulkFooter: document.getElementById('bulk-footer'),
  toggleAllBtn: document.getElementById('toggle-all-btn'),
  clearCompletedBtn: document.getElementById('clear-completed-btn'),
  themeToggle: document.getElementById('theme-toggle'),
  themeIcon: document.getElementById('theme-icon'),
  exportBtn: document.getElementById('export-btn'),
  importInput: document.getElementById('import-input'),
  toast: document.getElementById('toast'),
};

let toastTimer = null;

function showToast(message) {
  el.toast.textContent = message;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 2600);
}

function showFormError(message) {
  if (!message) {
    el.formError.hidden = true;
    el.formError.textContent = '';
    return;
  }
  el.formError.textContent = message;
  el.formError.hidden = false;
}

function applyTheme(theme) {
  const normalized = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', normalized);
  el.themeIcon.textContent = normalized === 'dark' ? '☀' : '☾';
  try {
    localStorage.setItem(THEME_KEY, normalized);
  } catch {
    // Ignore storage failures.
  }
}

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch {
    saved = null;
  }
  if (saved === 'dark' || saved === 'light') {
    applyTheme(saved);
    return;
  }
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  applyTheme(prefersDark ? 'dark' : 'light');
}

function formatDueDate(dueDate, today) {
  if (!dueDate) return null;
  if (dueDate === today) return 'Due today';
  return `Due ${dueDate}`;
}

function createBadge(text, className) {
  const span = document.createElement('span');
  span.className = `badge ${className}`;
  span.textContent = text;
  return span;
}

function buildEditForm(task) {
  const form = document.createElement('form');
  form.className = 'edit-form';
  form.dataset.taskId = task.id;

  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.name = 'title';
  titleInput.className = 'input';
  titleInput.value = task.title;
  titleInput.required = true;
  titleInput.setAttribute('aria-label', 'Edit task title');

  const meta = document.createElement('div');
  meta.className = 'edit-meta';

  const prioritySelect = document.createElement('select');
  prioritySelect.name = 'priority';
  prioritySelect.className = 'select';
  prioritySelect.setAttribute('aria-label', 'Edit priority');
  for (const level of ['low', 'medium', 'high']) {
    const opt = document.createElement('option');
    opt.value = level;
    opt.textContent = PRIORITY_LABELS[level];
    opt.selected = task.priority === level;
    prioritySelect.appendChild(opt);
  }

  const categoryInput = document.createElement('input');
  categoryInput.type = 'text';
  categoryInput.name = 'category';
  categoryInput.className = 'input';
  categoryInput.value = task.category;
  categoryInput.placeholder = 'Category';
  categoryInput.setAttribute('list', 'category-suggestions');
  categoryInput.setAttribute('aria-label', 'Edit category');

  const dueDateInput = document.createElement('input');
  dueDateInput.type = 'date';
  dueDateInput.name = 'dueDate';
  dueDateInput.className = 'input';
  dueDateInput.value = task.dueDate;
  dueDateInput.setAttribute('aria-label', 'Edit due date');

  meta.append(prioritySelect, categoryInput, dueDateInput);

  const notesInput = document.createElement('input');
  notesInput.type = 'text';
  notesInput.name = 'notes';
  notesInput.className = 'input';
  notesInput.value = task.notes;
  notesInput.placeholder = 'Notes';
  notesInput.setAttribute('aria-label', 'Edit notes');

  const actions = document.createElement('div');
  actions.className = 'edit-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn btn-ghost btn-sm';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', () => {
    uiState.editingId = null;
    render();
  });

  const saveBtn = document.createElement('button');
  saveBtn.type = 'submit';
  saveBtn.className = 'btn btn-primary btn-sm';
  saveBtn.textContent = 'Save';

  actions.append(cancelBtn, saveBtn);
  form.append(titleInput, meta, notesInput, actions);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = titleInput.value.trim();
    if (!title) {
      titleInput.focus();
      showToast('Task title cannot be empty');
      return;
    }
    store.updateTask(task.id, {
      title,
      priority: prioritySelect.value,
      category: categoryInput.value,
      dueDate: dueDateInput.value,
      notes: notesInput.value,
    });
    uiState.editingId = null;
    showToast('Task updated');
  });

  queueMicrotask(() => {
    titleInput.focus();
    titleInput.setSelectionRange(titleInput.value.length, titleInput.value.length);
  });

  return form;
}

function buildTaskElement(task, today) {
  const li = document.createElement('li');
  li.className = `task-item${task.completed ? ' is-completed' : ''}`;
  li.dataset.taskId = task.id;

  if (uiState.editingId === task.id) {
    li.appendChild(buildEditForm(task));
    return li;
  }

  const row = document.createElement('div');
  row.className = 'task-row';

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'task-checkbox';
  checkbox.checked = task.completed;
  checkbox.setAttribute('aria-label', `Mark "${task.title}" as ${task.completed ? 'active' : 'completed'}`);
  checkbox.addEventListener('change', () => {
    store.toggleTask(task.id);
  });

  const content = document.createElement('div');
  content.className = 'task-content';

  const titleLine = document.createElement('div');
  titleLine.className = 'task-title-line';

  const title = document.createElement('p');
  title.className = 'task-title';
  title.textContent = task.title;
  titleLine.appendChild(title);
  content.appendChild(titleLine);

  if (task.notes) {
    const notes = document.createElement('p');
    notes.className = 'task-notes';
    notes.textContent = task.notes;
    content.appendChild(notes);
  }

  const badges = document.createElement('div');
  badges.className = 'task-badges';
  badges.appendChild(
    createBadge(`${PRIORITY_LABELS[task.priority]} priority`, `badge-priority-${task.priority}`)
  );

  if (task.category) {
    badges.appendChild(createBadge(task.category, 'badge-category'));
  }

  if (task.dueDate) {
    const overdue = isTaskOverdue(task, today);
    const isToday = !task.completed && task.dueDate === today;
    const dueLabel = overdue ? `Overdue · ${task.dueDate}` : formatDueDate(task.dueDate, today);
    const dueClass = overdue ? 'badge-due is-overdue' : isToday ? 'badge-due is-today' : 'badge-due';
    badges.appendChild(createBadge(dueLabel, dueClass));
  }

  content.appendChild(badges);

  const actions = document.createElement('div');
  actions.className = 'task-actions';

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'btn btn-ghost btn-sm';
  editBtn.textContent = 'Edit';
  editBtn.addEventListener('click', () => {
    uiState.editingId = task.id;
    render();
  });

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'btn btn-danger-ghost btn-sm';
  deleteBtn.textContent = 'Delete';
  deleteBtn.addEventListener('click', () => {
    store.deleteTask(task.id);
    showToast('Task deleted');
  });

  actions.append(editBtn, deleteBtn);
  row.append(checkbox, content, actions);
  li.appendChild(row);

  return li;
}

function syncCategoryOptions() {
  const categories = store.getCategories();
  if (uiState.category !== 'all' && !categories.includes(uiState.category)) {
    uiState.category = 'all';
  }

  const current = uiState.category;
  el.filterCategory.textContent = '';

  const allOpt = document.createElement('option');
  allOpt.value = 'all';
  allOpt.textContent = 'All categories';
  el.filterCategory.appendChild(allOpt);

  for (const cat of categories) {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    el.filterCategory.appendChild(opt);
  }
  el.filterCategory.value = current;

  // Merge default suggestions with user-created categories.
  const defaults = ['Personal', 'Work', 'Errands', 'Ideas'];
  const merged = [...new Set([...defaults, ...categories])];
  el.categorySuggestions.textContent = '';
  for (const cat of merged) {
    const opt = document.createElement('option');
    opt.value = cat;
    el.categorySuggestions.appendChild(opt);
  }
}

function renderSummary(stats) {
  const parts = [`${stats.completed} of ${stats.total} completed`];
  if (stats.overdue > 0) {
    parts.push(`${stats.overdue} overdue`);
  }
  el.summaryText.textContent = stats.total === 0 ? 'No tasks yet' : parts.join(' · ');

  const pct = stats.total === 0 ? 0 : Math.round((stats.completed / stats.total) * 100);
  el.progressBar.style.width = `${pct}%`;

  el.countAll.textContent = String(stats.total);
  el.countActive.textContent = String(stats.active);
  el.countCompleted.textContent = String(stats.completed);

  el.bulkFooter.hidden = stats.total === 0;
  el.toggleAllBtn.textContent =
    stats.active === 0 && stats.total > 0 ? 'Mark all active' : 'Mark all completed';
  el.clearCompletedBtn.disabled = stats.completed === 0;
}

function render() {
  const today = getLocalDateString();
  const stats = store.getStats(today);

  syncCategoryOptions();
  renderSummary(stats);

  for (const tab of el.tabs) {
    const active = tab.dataset.status === uiState.status;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }

  const visibleTasks = store.query({
    status: uiState.status,
    search: uiState.search,
    category: uiState.category,
    priority: uiState.priority,
    sortBy: uiState.sortBy,
  });

  el.taskList.textContent = '';

  if (visibleTasks.length === 0) {
    el.emptyState.hidden = false;
    if (stats.total === 0) {
      el.emptyTitle.textContent = 'No tasks yet';
      el.emptySubtitle.textContent = 'Add your first task above to get organized.';
    } else {
      el.emptyTitle.textContent = 'No matching tasks';
      el.emptySubtitle.textContent = 'Try clearing your search or changing filters.';
    }
    return;
  }

  el.emptyState.hidden = true;
  const fragment = document.createDocumentFragment();
  for (const task of visibleTasks) {
    fragment.appendChild(buildTaskElement(task, today));
  }
  el.taskList.appendChild(fragment);
}

function bindEvents() {
  el.form.addEventListener('submit', (event) => {
    event.preventDefault();
    showFormError('');

    try {
      store.addTask({
        title: el.newTitle.value,
        priority: el.newPriority.value,
        category: el.newCategory.value,
        dueDate: el.newDueDate.value,
        notes: el.newNotes.value,
      });
      el.form.reset();
      el.newPriority.value = 'medium';
      el.newTitle.focus();
      showToast('Task added');
    } catch (err) {
      showFormError(err.message);
      el.newTitle.focus();
    }
  });

  for (const tab of el.tabs) {
    tab.addEventListener('click', () => {
      uiState.status = tab.dataset.status;
      render();
    });
  }

  el.searchInput.addEventListener('input', () => {
    uiState.search = el.searchInput.value;
    render();
  });

  el.filterCategory.addEventListener('change', () => {
    uiState.category = el.filterCategory.value;
    render();
  });

  el.filterPriority.addEventListener('change', () => {
    uiState.priority = el.filterPriority.value;
    render();
  });

  el.sortSelect.addEventListener('change', () => {
    uiState.sortBy = el.sortSelect.value;
    render();
  });

  el.toggleAllBtn.addEventListener('click', () => {
    const stats = store.getStats();
    const shouldComplete = stats.active > 0;
    store.toggleAll(shouldComplete);
    showToast(shouldComplete ? 'All tasks marked completed' : 'All tasks marked active');
  });

  el.clearCompletedBtn.addEventListener('click', () => {
    const removed = store.clearCompleted();
    if (removed > 0) {
      showToast(`Cleared ${removed} completed ${removed === 1 ? 'task' : 'tasks'}`);
    }
  });

  el.themeToggle.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });

  el.exportBtn.addEventListener('click', () => {
    const blob = new Blob([store.exportJSON()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tasks-${getLocalDateString()}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Tasks exported');
  });

  el.importInput.addEventListener('change', async () => {
    const file = el.importInput.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const imported = store.importJSON(text, { merge: true });
      showToast(`Imported ${imported} ${imported === 1 ? 'task' : 'tasks'}`);
    } catch {
      showToast('Could not import file: invalid JSON');
    } finally {
      el.importInput.value = '';
    }
  });

  document.addEventListener('keydown', (event) => {
    const target = event.target;
    const isTyping =
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

    if (event.key === 'Escape') {
      if (uiState.editingId !== null) {
        uiState.editingId = null;
        render();
        return;
      }
      if (document.activeElement === el.searchInput && el.searchInput.value) {
        el.searchInput.value = '';
        uiState.search = '';
        render();
      }
      return;
    }

    if (isTyping || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (event.key === '/') {
      event.preventDefault();
      el.searchInput.focus();
    } else if (event.key.toLowerCase() === 'n') {
      event.preventDefault();
      el.newTitle.focus();
    }
  });
}

initTheme();
store.subscribe(render);
bindEvents();
render();
