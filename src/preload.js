'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const call = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('api', {
  get: call('get'),
  action: call('action'),
  signIn: call('signIn'),
  useLocal: call('useLocal'),
  signOut: call('signOut'),
  showMain: call('showMain'),
  showFloat: call('showFloat'),
  hideFloat: call('hideFloat'),
  onState: (fn) => ipcRenderer.on('state', (_, state) => fn(state)),
});
