const STATUS_ORDER = {
  modified: 0,
  missing: 1,
  new: 2,
  unchanged: 3,
}

function fileKey(file) {
  return file.path || file.name
}

function groupByKey(files) {
  const groups = new Map()

  for (const file of files) {
    const key = fileKey(file)
    if (!groups.has(key)) {
      groups.set(key, [])
    }
    groups.get(key).push(file)
  }

  return groups
}

export function verifyFiles(savedFiles, currentFiles) {
  const savedGroups = groupByKey(savedFiles)
  const currentGroups = groupByKey(currentFiles)
  const allKeys = new Set([...savedGroups.keys(), ...currentGroups.keys()])
  const results = []

  for (const key of allKeys) {
    const savedList = [...(savedGroups.get(key) || [])]
    const currentList = [...(currentGroups.get(key) || [])]
    const remainingSaved = []

    // Pass 1: pair files that have the exact same name and SHA-256 hash
    for (const saved of savedList) {
      const idx = currentList.findIndex((item) => item.hash === saved.hash)

      if (idx !== -1) {
        const [matched] = currentList.splice(idx, 1)
        results.push({
          name: key,
          status: 'unchanged',
          savedSize: saved.size,
          currentSize: matched.size,
          savedHash: saved.hash,
          currentHash: matched.hash,
          message: 'Matches the saved SHA-256 fingerprint.',
        })
      } else {
        remainingSaved.push(saved)
      }
    }

    // Pass 2: leftover saved files with same name are modified or missing
    for (const saved of remainingSaved) {
      if (currentList.length > 0) {
        const current = currentList.shift()
        results.push({
          name: key,
          status: 'modified',
          savedSize: saved.size,
          currentSize: current.size,
          savedHash: saved.hash,
          currentHash: current.hash,
          message: 'Content changed since this snapshot was saved.',
        })
      } else {
        results.push({
          name: key,
          status: 'missing',
          savedSize: saved.size,
          currentSize: null,
          savedHash: saved.hash,
          currentHash: null,
          message: 'Not included in the files selected for verification.',
        })
      }
    }

    // Pass 3: anything still left over in currentList is newly added
    for (const current of currentList) {
      results.push({
        name: key,
        status: 'new',
        savedSize: null,
        currentSize: current.size,
        savedHash: null,
        currentHash: current.hash,
        message: 'Not present in the saved snapshot.',
      })
    }
  }

  results.sort((a, b) => {
    const diff = STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
    return diff !== 0 ? diff : a.name.localeCompare(b.name)
  })

  const summary = {
    total: results.length,
    unchanged: 0,
    modified: 0,
    missing: 0,
    new: 0,
  }

  for (const item of results) {
    summary[item.status] += 1
  }

  return { summary, results }
}