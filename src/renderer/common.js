'use strict';
// Small DOM helpers. Text always goes in as text nodes, never as HTML.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (value !== false && value != null) node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.filter((c) => c !== null && c !== false && c !== undefined));
  return node;
}

function clock(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

const act = (name, payload) => window.api.action(name, payload);

function finishCircle(task) {
  return el('button', {
    class: 'circle', 'aria-label': `Finish ${task.title}`, 'data-key': `done-${task.id}`,
    onclick: (event) => {
      event.stopPropagation();
      const left = task.subtasks.filter((s) => !s.done).length;
      if (!left) return act('finishTask', { id: task.id });
      const dialog = el('dialog', {},
        el('h2', {}, 'Finish this task?'),
        el('p', {}, `${left} subtask${left > 1 ? 's are' : ' is'} unfinished.`),
        el('button', { class: 'primary', onclick: () => { act('finishTask', { id: task.id }); dialog.close(); } }, 'Finish Task'),
        el('button', { onclick: () => dialog.close() }, 'Cancel'));
      dialog.addEventListener('close', () => dialog.remove());
      document.body.append(dialog);
      dialog.showModal();
    },
  });
}

// Rebuild only when something visible changed, so clicks and focus survive the timer ticking.
function renderer(container, signature, build) {
  let last = null;
  return (state) => {
    const next = signature(state);
    if (next === last) return;
    last = next;
    const key = document.activeElement?.dataset?.key;
    container.replaceChildren(...build(state).filter(Boolean));
    if (key) container.querySelector(`[data-key="${key}"]`)?.focus();
  };
}

const structure = (s) => JSON.stringify([
  s.account, s.running, s.current?.id, s.projects,
  s.all.map((t) => [t.id, t.title, t.completedAt, t.subtasks.map((x) => x.done)]),
]);
