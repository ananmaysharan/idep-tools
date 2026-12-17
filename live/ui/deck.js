// IndexedDB preserves shared stroke references across history snapshots.
export async function openDeck() {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('idep-live', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('pages')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const cover = await new Promise((resolve, reject) => {
    const request = db.transaction('pages').objectStore('pages').get('cover')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return {
    cover,
    save(data, onError) {
      try {
        const tx = db.transaction('pages', 'readwrite')
        tx.onabort = onError
        tx.objectStore('pages').put(data, 'cover')
        // A reload can close the document before IndexedDB's success event.
        // Start committing now, while the page that made the edit is alive.
        tx.commit()
      } catch {
        onError()
      }
    },
  }
}
