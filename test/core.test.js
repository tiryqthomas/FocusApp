'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const core = require('../src/core');
const store = require('../src/store');

const base = { dueDate: '2026-12-30', priority: 'medium' };
const add = (s, extra) => core.addTask(s, { ...base, title: 't', ...extra }, 0);

test('requires title, due date and priority', () => {
  const s = core.emptyState();
  assert.throws(() => add(s, { title: ' ' }));
  assert.throws(() => add(s, { dueDate: '' }));
  assert.throws(() => add(s, { priority: 'urgent' }));
});

test('counts down, then over, and pause stops it', () => {
  const s = core.emptyState();
  add(s, { estimateMin: 1 });
  core.start(s, 0);
  core.tick(s, 45_000);
  assert.deepStrictEqual(core.view(s).timer, { seconds: 15, mode: 'down' });
  core.pause(s, 75_000);
  core.tick(s, 500_000);
  assert.deepStrictEqual(core.view(s).timer, { seconds: 15, mode: 'over' });
});

test('subtasks count down one at a time and update the task total', () => {
  const s = core.emptyState();
  const t = add(s, { subtasks: [{ title: 'a', minutes: 20 }, { title: 'b', minutes: 15 }] });
  core.start(s, 0);
  core.finishSubtask(s, t.id, t.subtasks[0].id, 5 * 60_000);
  const v = core.view(s);
  assert.strictEqual(v.current.left, 15 * 60);
  assert.strictEqual(v.timer.seconds, 15 * 60);
});

test('switching keeps each task time; finishing loads the next', () => {
  const s = core.emptyState();
  const a = add(s, { title: 'a', priority: 'high' });
  const b = add(s, { title: 'b' });
  core.start(s, 0);
  core.select(s, b.id, 10_000);
  core.tick(s, 30_000);
  assert.deepStrictEqual([a.spent, b.spent], [10, 20]);
  core.finishTask(s, b.id, 30_000);
  assert.strictEqual(s.currentId, a.id);
  core.finishTask(s, a.id, 40_000);
  assert.strictEqual(s.runningSince, null);
});

test('saved data reloads paused', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'focus-')), 'd.json');
  const s = core.emptyState();
  add(s);
  core.start(s, 1);
  store.save(file, s);
  const loaded = store.load(file);
  assert.strictEqual(loaded.runningSince, null);
  assert.strictEqual(loaded.tasks.length, 1);
});
