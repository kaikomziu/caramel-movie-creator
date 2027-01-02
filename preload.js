const { contextBridge, ipcRenderer, webUtils } = require('electron');
const call = async (ch, ...a) => {
  const r = await ipcRenderer.invoke(ch, ...a);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
const CALLS = ['version', 'updated', 'files:ready', 'dirty', 'title', 'dir:list', 'dir:pick', 'media:pick', 'lut:pick', 'media:probe', 'media:proxy', 'media:light', 'media:rough', 'media:peaks', 'media:spectrum',
  'auto:save', 'auto:drop', 'auto:list', 'auto:load', 'auto:seen', 'looks:get', 'looks:set', 'caption:models', 'caption:download', 'caption:run', 'caption:cancel', 'trans:state', 'trans:download', 'trans:run', 'trans:cancel',
  'project:open', 'project:save', 'confirm', 'voice:list', 'voice:start', 'voice:synth', 'fonts:google', 'fonts:preview', 'fonts:download', 'fonts:remove', 'fonts:install', 'fonts:pick', 'fonts:booth', 'link:pick', 'link:read', 'link:where', 'link:write', 'apps:list', 'apps:open', 'apps:add', 'apps:remove', 'watch:get', 'watch:pick', 'watch:off', 'obs:get', 'obs:connect', 'obs:record', 'obs:close', 'voice:own', 'voice:exe', 'voice:aques', 'voice:aquesPick', 'voice:add', 'voice:remove', 'mcp:reply', 'mcp:get', 'mcp:set', 'media:made', 'media:loud', 'mic:save', 'image:save', 'export:pick', 'export:start', 'export:cancel', 'reveal'];
contextBridge.exposeInMainWorld('cmc', {
  call: (ch, ...a) => (CALLS.includes(ch) ? call(ch, ...a) : Promise.reject(new Error(`未対応: ${ch}`))),
  onMenu: (f) => ipcRenderer.on('menu', (_e, id) => f(id)),
  onProgress: (f) => ipcRenderer.on('export:progress', (_e, p) => f(p)),
  onMade: (f) => ipcRenderer.on('made:progress', (_e, r) => f(r)),
  onFiles: (f) => ipcRenderer.on('files', (_e, v) => f(v)),
  onCaption: (f) => ipcRenderer.on('caption:progress', (_e, p) => f(p)),
  onFonts: (f) => ipcRenderer.on('fonts:event', (_e, v) => f(v)),
  onChanged: (f) => ipcRenderer.on('link:changed', (_e, id) => f(id)),
  onNew: (f) => ipcRenderer.on('link:new', (_e, v) => f(v)),
  onObs: (f) => ipcRenderer.on('obs', (_e, s) => f(s)),
  onAsk: (f) => ipcRenderer.on('mcp:call', (_e, q) => f(q)),
  pathOf: (file) => webUtils.getPathForFile(file),
});
