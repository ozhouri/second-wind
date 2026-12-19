// The only bridge between the window and the main process.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('secondWind', {
  start: (options) => ipcRenderer.invoke('session:start', options),
  stop: () => ipcRenderer.invoke('session:stop'),
  skipBreak: () => ipcRenderer.invoke('session:skip'),
  chooseFile: () => ipcRenderer.invoke('dialog:file'),
  getInfo: () => ipcRenderer.invoke('app:info'),
  onUpdate: (callback) => ipcRenderer.on('session:update', (_event, snapshot) => callback(snapshot)),
  onError: (callback) => ipcRenderer.on('session:error', (_event, message) => callback(message)),
});
