'use strict';
const root = document.getElementById('root');
const timer = el('div', { class: 'timer', role: 'timer' });
const left = el('div', { class: 'muted' });
const toggle = el('button', { class: 'plain', 'data-key': 'toggle' });
const bar = el('div', { class: 'bar' },
  el('span', { class: 'grow muted' }, 'Focus'),
  el('button', { class: 'plain', onclick: () => window.api.showMain() }, 'Open'),
  el('button', { class: 'plain', 'aria-label': 'Hide timer', onclick: () => window.api.hideFloat() }, '✕'));
const now = el('div', { class: 'now' });
const list = el('div', { class: 'scroll' });
root.append(bar, now, list);

const renderNow = renderer(now, structure, (s) => {
  const task = s.current;
  if (!task) return [el('p', { class: 'muted' }, s.account ? 'No tasks today' : 'Signed out')];
  const openSubs = task.subtasks.filter((x) => !x.done);
  toggle.textContent = s.running ? 'Pause' : 'Start';
  toggle.className = s.running ? '' : 'primary';
  toggle.onclick = () => act(s.running ? 'pause' : 'start');
  return [
    el('div', { class: 'muted title' }, task.project),
    el('div', { class: 'row' }, el('h2', { class: 'grow title', title: task.title }, task.title), finishCircle(task)),
    el('div', { class: 'row' }, el('div', { class: 'grow' }, timer, left), toggle),
    ...openSubs.map((sub, i) => el('button', {
      class: `subtask${i === 0 ? ' current' : ''}`, 'data-key': sub.id, 'aria-label': `Finish ${sub.title}`,
      onclick: () => act('finishSubtask', { taskId: task.id, id: sub.id }),
    },
      el('span', { class: 'grow' }, sub.title),
      el('span', { class: 'muted' }, sub.minutes ? `${sub.minutes} min` : ''),
      el('span', {}, '○'))),
  ];
});

const renderList = renderer(list, structure, (s) => [
  el('ul', { class: 'list' }, ...s.open.map((task) => el('li', { class: task.id === s.current?.id ? 'current' : '' },
    el('button', { class: 'pick grow title', 'data-key': task.id, onclick: () => act('select', { id: task.id }) }, task.title),
    el('span', { class: 'muted' }, task.totalMin ? `${task.totalMin} min` : ''),
    finishCircle(task)))),
]);

function update(state) {
  renderNow(state);
  renderList(state);
  // Keep the subtask list usable when there are many of them.
  now.style.maxHeight = '65%';
  now.style.overflow = 'auto';
  const { seconds, mode } = state.timer;
  timer.textContent = `${mode === 'over' ? '+' : ''}${clock(seconds)}`;
  timer.className = `timer ${mode}`;
  const remaining = state.current?.left;
  left.textContent = state.current?.subtasks.length && remaining != null
    ? `${Math.ceil(remaining / 60)} min left in task`
    : '';
}

window.api.onState(update);
window.api.get().then(update);
