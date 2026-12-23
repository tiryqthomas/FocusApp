'use strict';
const root = document.getElementById('root');
let latest = null;
let tab = 'today';
let notice = '';

const today = () => {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

async function run(promise) {
  notice = '';
  const result = await promise;
  if (result?.error) { notice = result.error; draw(); }
  return !result?.error;
}

function signInView(s) {
  return el('div', { class: 'center' },
    el('h1', {}, 'Focus'),
    el('p', {}, ' '),
    el('button', {
      class: 'primary', disabled: !s.canSignIn,
      onclick: () => run(window.api.signIn()),
    }, 'Sign in with Apple'),
    s.canSignIn ? null : el('p', { class: 'muted' }, 'Sign in is not set up yet.'),
    s.canSignIn ? null : el('p', {}, el('button', { onclick: () => window.api.useLocal() }, 'Use on This Computer Only')),
    notice && el('p', { class: 'error', role: 'alert' }, notice));
}

function field(label, control, wide) {
  return el('label', { class: wide ? 'wide' : '' }, label, control);
}

function subtaskRow() {
  return el('div', { class: 'sub-row' },
    el('input', { name: 'subTitle', placeholder: 'Subtask', 'aria-label': 'Subtask' }),
    el('input', { name: 'subMinutes', type: 'number', min: '1', placeholder: 'Minutes', 'aria-label': 'Subtask minutes' }));
}

function newTask() {
  const rows = el('div', { class: 'wide' }, subtaskRow());
  const error = el('p', { class: 'error wide', role: 'alert' });
  const dialog = el('dialog', {});
  const form = el('form', {
    onsubmit: async (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const minutes = data.getAll('subMinutes');
      const result = await act('add', {
        title: data.get('title'), dueDate: data.get('dueDate'), priority: data.get('priority'),
        project: data.get('project'), estimateMin: data.get('estimate'),
        subtasks: data.getAll('subTitle').map((title, i) => ({ title, minutes: minutes[i] })),
      });
      if (result.error) error.textContent = result.error;
      else dialog.close();
    },
  },
    field('Title', el('input', { name: 'title', required: true, autofocus: true }), true),
    field('Due date', el('input', { name: 'dueDate', type: 'date', required: true, value: today() })),
    field('Priority', el('select', { name: 'priority' },
      ...['low', 'medium', 'high', 'critical'].map((p) =>
        el('option', { value: p, selected: p === 'medium' }, p[0].toUpperCase() + p.slice(1))))),
    field('Project', el('input', { name: 'project', list: 'projects', value: 'General', required: true })),
    field('Estimate (minutes, optional)', el('input', { name: 'estimate', type: 'number', min: '1' })),
    el('datalist', { id: 'projects' }, ...latest.projects.map((p) => el('option', { value: p }))),
    rows,
    el('button', { type: 'button', class: 'plain wide', onclick: () => rows.append(subtaskRow()) }, '+ Subtask'),
    error,
    el('button', { type: 'button', onclick: () => dialog.close() }, 'Cancel'),
    el('button', { type: 'submit', class: 'primary' }, 'Add Task'));
  dialog.append(el('h2', {}, 'New Task'), form);
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

function todayView(s) {
  const total = s.open.reduce((n, t) => n + (t.totalMin || 0), 0);
  if (!s.open.length) return [el('p', { class: 'muted' }, 'No tasks today')];
  return [
    el('p', { class: 'muted' }, `${new Date().toLocaleDateString()} · ${total} min estimated`),
    el('ul', { class: 'list' }, ...s.open.map((t) => el('li', { class: t.id === s.current?.id ? 'current' : '' },
      el('button', { class: 'pick grow', 'data-key': t.id, onclick: () => act('select', { id: t.id }) }, t.title),
      el('span', { class: 'muted' }, [t.project, t.totalMin && `${t.totalMin} min`, t.priority].filter(Boolean).join(' · ')),
      finishCircle(t)))),
    el('button', {
      class: 'primary', 'data-key': 'start',
      onclick: () => { act(s.running ? 'pause' : 'start'); window.api.showFloat(); },
    }, s.running ? 'Pause' : 'Start'),
  ];
}

function tableView(s) {
  return [el('div', { class: 'table' }, el('table', {},
    el('thead', {}, el('tr', {}, ...['Title', 'Project', 'Phase', 'Priority', 'Estimate', 'Due', 'Status'].map((h) => el('th', {}, h)))),
    el('tbody', {}, ...s.all.map((t) => el('tr', {},
      ...[t.title, t.project, t.phase, t.priority, t.totalMin ? `${t.totalMin} min` : '', t.dueDate, t.completedAt ? 'Complete' : 'Open']
        .map((v) => el('td', {}, v)))))))];
}

function appView(s) {
  const tabButton = (id, label) => el('button', {
    'aria-pressed': String(tab === id), 'data-key': id, onclick: () => { tab = id; draw(); },
  }, label);
  return el('div', { class: 'stack' },
    el('nav', { class: 'row' }, tabButton('today', 'Today'), tabButton('tasks', 'Tasks'),
      el('span', { class: 'grow' }),
      el('button', { onclick: () => window.api.showFloat() }, 'Show Timer'),
      el('button', { class: 'primary', onclick: newTask }, 'Add Task')),
    ...(tab === 'today' ? todayView(s) : tableView(s)),
    el('div', { class: 'row' },
      el('span', { class: 'grow muted' }, s.account.label),
      el('button', { class: 'plain', onclick: () => window.api.signOut() }, 'Sign Out')));
}

const render = renderer(root,
  (s) => JSON.stringify([structure(s), s.canSignIn, tab, notice]),
  (s) => [s.account ? appView(s) : signInView(s)]);
const draw = () => render(latest);
const update = (state) => { latest = state; draw(); };

window.api.onState(update);
window.api.get().then(update);
