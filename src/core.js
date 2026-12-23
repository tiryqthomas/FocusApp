'use strict';
// Pure task and timer logic. Times are in seconds unless named *Min or *Ms.
const crypto = require('node:crypto');

const PRIORITIES = ['critical', 'high', 'medium', 'low'];
const uid = () => crypto.randomUUID();

function emptyState() {
  return {
    projects: [{ id: 'general', name: 'General' }],
    tasks: [],
    currentId: null,
    runningSince: null,
  };
}

const minutes = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};

const openTasks = (state) =>
  state.tasks
    .filter((t) => !t.completedAt)
    .sort((a, b) =>
      a.dueDate.localeCompare(b.dueDate) ||
      PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority) ||
      a.createdAt - b.createdAt);

const currentTask = (state) =>
  state.tasks.find((t) => t.id === state.currentId && !t.completedAt) || null;

const currentSubtask = (task) => (task && task.subtasks.find((s) => !s.done)) || null;

function tick(state, now) {
  if (state.runningSince === null) return;
  const elapsed = Math.max(0, (now - state.runningSince) / 1000);
  state.runningSince = now;
  const task = currentTask(state);
  if (!task) return;
  task.spent += elapsed;
  const sub = currentSubtask(task);
  if (sub) sub.spent += elapsed;
}

function addTask(state, input, now) {
  const title = String(input.title || '').trim();
  const dueDate = String(input.dueDate || '');
  if (!title) throw new Error('Enter a title.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new Error('Choose a due date.');
  if (!PRIORITIES.includes(input.priority)) throw new Error('Choose a priority.');

  const name = String(input.project || '').trim() || 'General';
  let project = state.projects.find((p) => p.name.toLowerCase() === name.toLowerCase());
  if (!project) {
    project = { id: uid(), name };
    state.projects.push(project);
  }

  const subtasks = (input.subtasks || [])
    .filter((s) => String(s.title || '').trim())
    .map((s) => ({ id: uid(), title: s.title.trim(), minutes: minutes(s.minutes), spent: 0, done: false }));

  const task = {
    id: uid(),
    title,
    projectId: project.id,
    phase: 'General',
    priority: input.priority,
    dueDate,
    estimateMin: minutes(input.estimateMin),
    subtasks,
    spent: 0,
    createdAt: now,
    completedAt: null,
  };
  state.tasks.push(task);
  if (!currentTask(state)) state.currentId = task.id;
  return task;
}

function select(state, id, now) {
  if (!state.tasks.some((t) => t.id === id && !t.completedAt)) return;
  tick(state, now);
  state.currentId = id;
}

function start(state, now) {
  if (!currentTask(state)) state.currentId = openTasks(state)[0]?.id ?? null;
  if (state.currentId && state.runningSince === null) state.runningSince = now;
}

function pause(state, now) {
  tick(state, now);
  state.runningSince = null;
}

function finishSubtask(state, taskId, subtaskId, now) {
  tick(state, now);
  const task = state.tasks.find((t) => t.id === taskId);
  const sub = task?.subtasks.find((s) => s.id === subtaskId);
  if (sub) sub.done = true;
}

function finishTask(state, id, now) {
  tick(state, now);
  const task = state.tasks.find((t) => t.id === id && !t.completedAt);
  if (!task) return;
  task.completedAt = now;
  task.subtasks.forEach((s) => { s.done = true; });
  if (state.currentId === id) {
    state.currentId = openTasks(state)[0]?.id ?? null;
    if (!state.currentId) state.runningSince = null;
  }
}

// A task with timed subtasks takes its time as the sum of theirs.
function estimateMin(task) {
  const sum = task.subtasks.reduce((n, s) => n + (s.minutes || 0), 0);
  return sum || task.estimateMin;
}

// Seconds left in the task; finished subtasks drop out, so the total follows over and under.
function taskLeft(task) {
  if (task.subtasks.some((s) => s.minutes)) {
    return task.subtasks
      .filter((s) => !s.done)
      .reduce((n, s) => n + Math.max(0, (s.minutes || 0) * 60 - s.spent), 0);
  }
  return task.estimateMin ? task.estimateMin * 60 - task.spent : null;
}

// What the big timer shows: a countdown when there is an allotted time, else a count up.
function timerFor(task) {
  if (!task) return { seconds: 0, mode: 'idle' };
  const sub = currentSubtask(task);
  const allotted = sub ? sub.minutes : task.subtasks.length ? null : task.estimateMin;
  const spent = sub ? sub.spent : task.spent;
  if (!allotted) return { seconds: Math.floor(spent), mode: 'up' };
  const left = allotted * 60 - spent;
  return left >= 0
    ? { seconds: Math.ceil(left), mode: 'down' }
    : { seconds: Math.floor(-left), mode: 'over' };
}

function view(state) {
  const names = Object.fromEntries(state.projects.map((p) => [p.id, p.name]));
  const decorate = (t) => ({
    ...t,
    project: names[t.projectId],
    totalMin: estimateMin(t),
    left: taskLeft(t),
  });
  const task = currentTask(state);
  return {
    running: state.runningSince !== null,
    current: task ? decorate(task) : null,
    timer: timerFor(task),
    open: openTasks(state).map(decorate),
    all: state.tasks.map(decorate),
    projects: state.projects.map((p) => p.name),
  };
}

module.exports = {
  PRIORITIES, emptyState, addTask, select, start, pause, tick,
  finishSubtask, finishTask, view,
};
