'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { emptyState } = require('./core');

function load(file) {
  try {
    const state = { ...emptyState(), ...JSON.parse(fs.readFileSync(file, 'utf8')) };
    // Time while the app was closed is not focus time.
    state.runningSince = null;
    return state;
  } catch (error) {
    if (error.code !== 'ENOENT') fs.copyFileSync(file, `${file}.corrupt-${Date.now()}`);
    return emptyState();
  }
}

function save(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(state));
  fs.renameSync(`${file}.tmp`, file);
}

module.exports = { load, save };
