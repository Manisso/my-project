# my-project

A clean, zero-dependency To-Do web application built with vanilla HTML, CSS, and ES modules.

## Features

- Create, edit inline, complete, and delete tasks
- Priorities (`Low`, `Medium`, `High`), custom categories, due dates (with overdue/today highlights), and notes
- Filter by status (`All`, `Active`, `Completed`), category, priority, and text search
- Sort by newest, oldest, due date, or priority
- Bulk actions (`Mark all completed` / `Mark all active`, `Clear completed`)
- Automatic `localStorage` persistence plus JSON export/import
- Light and dark theme toggle
- Keyboard shortcuts: `N` (new task), `/` (search), `Esc` (cancel editing or clear search)

## Running the App

Start the built-in static server:

```bash
npm start
```

Then open `http://localhost:3000` in your browser (or set `PORT=8080 npm start`).

## Running Tests

```bash
npm test
```
