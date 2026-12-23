const DATABASE_NAME = 'FileGuardDB'
const STORE_NAME = 'snapshots'
const DATABASE_VERSION = 1

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('IndexedDB is not supported in this browser.'))
      return
    }

    const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(new Error('Could not open the local database.'))
    request.onblocked = () => {
      reject(new Error('Database update is blocked. Close other FileGuard tabs and try again.'))
    }
  })
}

export async function saveSnapshot(snapshot) {
  const db = await openDatabase()

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).put(snapshot)

    tx.oncomplete = () => {
      db.close()
      resolve(snapshot)
    }
    tx.onerror = () => {
      db.close()
      reject(new Error('Could not save the snapshot.'))
    }
    tx.onabort = () => {
      db.close()
      reject(new Error('Saving the snapshot was cancelled.'))
    }
  })
}

export async function getAllSnapshots() {
  const db = await openDatabase()

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly')
    const req = tx.objectStore(STORE_NAME).getAll()

    req.onsuccess = () => {
      const list = req.result.sort((a, b) => b.createdAt - a.createdAt)
      db.close()
      resolve(list)
    }
    req.onerror = () => {
      db.close()
      reject(new Error('Could not load saved snapshots.'))
    }
    tx.onerror = () => {
      db.close()
      reject(new Error('Database read failed.'))
    }
  })
}

export async function deleteSnapshot(id) {
  const db = await openDatabase()

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite')
    tx.objectStore(STORE_NAME).delete(id)

    tx.oncomplete = () => {
      db.close()
      resolve()
    }
    tx.onerror = () => {
      db.close()
      reject(new Error('Could not delete the snapshot.'))
    }
    tx.onabort = () => {
      db.close()
      reject(new Error('Deleting the snapshot was cancelled.'))
    }
  })
}