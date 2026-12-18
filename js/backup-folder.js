const DB_NAME = 'wealthnest-settings';
const STORE_NAME = 'backup';
const HANDLE_KEY = 'directory';

function openStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(mode, action) {
  const db = await openStore();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    const request = action(transaction.objectStore(STORE_NAME));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => reject(transaction.error);
  });
}

export const supportsBackupFolder = () => typeof window.showDirectoryPicker === 'function';
export const getBackupFolder = () => withStore('readonly', store => store.get(HANDLE_KEY));
export const saveBackupFolder = handle => withStore('readwrite', store => store.put(handle, HANDLE_KEY));
export const forgetBackupFolder = () => withStore('readwrite', store => store.delete(HANDLE_KEY));

export async function writeBackupToFolder(handle, filename, content) {
  const permission = await handle.requestPermission({mode:'readwrite'});
  if (permission !== 'granted') return false;
  const file = await handle.getFileHandle(filename, {create:true});
  const writable = await file.createWritable();
  await writable.write(new Blob([content], {type:'application/json'}));
  await writable.close();
  return true;
}
