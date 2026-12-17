// The Accounts window can only call these, and never receives a password or token back.
const { contextBridge, ipcRenderer } = require('electron');
const CALLS = ['state', 'help', 'addEmail', 'bulk', 'addGithub', 'addHostinger', 'azureSignIn', 'azureSubs', 'addAzure', 'test', 'testAll', 'rename', 'remove', 'useForUpdates', 'config', 'saveConfig', 'forget', 'clearHistory', 'connectBrain', 'checkUpdates', 'updateStatus', 'open', 'hermesStatus', 'calendarTest', 'socialTest', 'followupAdd', 'followupDone', 'forgetPerson', 'filesUndo', 'guardCheck', 'guardFix', 'homeScan', 'homeDevices', 'homeOpen', 'twinGet', 'twinSave', 'twinSamples', 'twinLearn', 'twinForget', 'hermesInstall', 'hermesStart', 'hermesTest', 'previewVoice', 'micSettings', 'voices', 'voiceEnroll', 'voiceRemove', 'ledgerCollect', 'ledgerOpen', 'ledgerFolder', 'leadsImport', 'leadsFind', 'leadMark', 'leadContact', 'codeProjects', 'codeShow', 'codeAsk', 'codePr', 'codeDiscard', 'taskAdd', 'taskDone', 'taskRemove', 'taskStatus', 'supportNotes', 'supportCheck', 'supportSend', 'supportDone', 'copyWrite', 'copyClip', 'copyOpen', 'copyRemove', 'designMake', 'designClip', 'designOpen', 'designRemove', 'designLogo', 'dataOpen', 'dataPick', 'dataAsk', 'dataSummary', 'chartOpen', 'chartRemove'];
contextBridge.exposeInMainWorld('acc', {
  call: (name, arg) => CALLS.includes(name) ? ipcRenderer.invoke('acc:' + name, arg) : Promise.resolve({ ok: false, error: 'not allowed' }),
  onChanged: fn => ipcRenderer.on('acc:changed', (_e, a) => fn(a)),
  onGoto: fn => ipcRenderer.on('acc:goto', (_e, v) => fn(v))
});
