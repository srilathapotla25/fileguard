import { useEffect, useRef, useState } from 'react'
import './App.css'

import { generateFileHash, LARGE_FILE_BYTES } from './services/hashService'
import {
  deleteSnapshot,
  getAllSnapshots,
  saveSnapshot,
} from './services/snapshotService'
import { verifyFiles } from './services/verificationService'

const SHA256_REGEX = /^[a-f0-9]{64}$/i

function formatBytes(bytes) {
  if (bytes === 0) return '0 B'
  if (typeof bytes !== 'number' || Number.isNaN(bytes) || bytes < 0) return '—'

  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  const idx = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  )
  const value = bytes / Math.pow(1024, idx)

  return `${value.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`
}

function formatDate(timestamp) {
  if (!timestamp) return '—'
  return new Date(timestamp).toLocaleString()
}

function shortHash(hash) {
  if (!hash) return '—'
  return `${hash.slice(0, 12)}…${hash.slice(-8)}`
}

function hasDuplicateNames(files) {
  const seen = new Set()
  for (const file of files) {
    if (seen.has(file.name)) return true
    seen.add(file.name)
  }
  return false
}

function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()

  // Wait briefly so the browser finishes starting the download before cleanup
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function App() {
  const [page, setPage] = useState('dashboard')
  const [snapshots, setSnapshots] = useState([])

  const [snapshotName, setSnapshotName] = useState('')
  const [selectedFiles, setSelectedFiles] = useState([])
  const [viewingSnapshot, setViewingSnapshot] = useState(null)
  const [snapshotSearch, setSnapshotSearch] = useState('')

  const [selectedSnapshotId, setSelectedSnapshotId] = useState('')
  const [verification, setVerification] = useState(null)
  const [resultFilter, setResultFilter] = useState('all')
  const [resultSearch, setResultSearch] = useState('')

  const [snapshotDragging, setSnapshotDragging] = useState(false)
  const [verifyDragging, setVerifyDragging] = useState(false)

  const [isBusy, setIsBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const snapshotInputRef = useRef(null)
  const verifyInputRef = useRef(null)
  const importInputRef = useRef(null)

  useEffect(() => {
    loadSnapshots()
  }, [])

  async function loadSnapshots() {
    try {
      const list = await getAllSnapshots()
      setSnapshots(list)
    } catch (err) {
      setError(err.message)
    }
  }

  function clearAlerts() {
    setNotice('')
    setError('')
  }

  function goToPage(nextPage) {
    setPage(nextPage)
    setSnapshotDragging(false)
    setVerifyDragging(false)
    clearAlerts()
  }

  function openVerifyForSnapshot(id) {
    setSelectedSnapshotId(id)
    setVerification(null)
    setResultFilter('all')
    setResultSearch('')
    goToPage('verify')
  }

  function handleDropzoneKey(event, action) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      action()
    }
  }

  function pickSnapshotFiles(filesList) {
    const files = Array.from(filesList || [])
    if (files.length === 0) return

    setSelectedFiles(files)
    clearAlerts()
  }

  function handleSnapshotInputChange(event) {
    pickSnapshotFiles(event.target.files)
    // Reset value so re-picking the same file triggers onChange again
    event.target.value = ''
  }

  function handleSnapshotDrop(event) {
    event.preventDefault()
    setSnapshotDragging(false)
    if (isBusy) return
    pickSnapshotFiles(event.dataTransfer.files)
  }

  function removeQueuedFile(index) {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleCreateSnapshot() {
    clearAlerts()

    const trimmedName = snapshotName.trim()
    if (!trimmedName) {
      setError('Enter a name for this snapshot.')
      return
    }

    if (selectedFiles.length === 0) {
      setError('Select at least one file first.')
      return
    }

    setIsBusy(true)

    try {
      const files = []

      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i]
        setProgress(`Hashing ${i + 1} of ${selectedFiles.length}: ${file.name}`)
        const hash = await generateFileHash(file)

        files.push({
          name: file.name,
          path: file.webkitRelativePath || '',
          size: file.size,
          type: file.type || '',
          lastModified: file.lastModified || null,
          hash,
        })
      }

      const snapshot = {
        id: crypto.randomUUID(),
        name: trimmedName,
        createdAt: Date.now(),
        files,
      }

      await saveSnapshot(snapshot)
      await loadSnapshots()

      setSnapshotName('')
      setSelectedFiles([])
      setViewingSnapshot(snapshot)
      setNotice(`Saved "${snapshot.name}" with ${files.length} file(s).`)
    } catch (err) {
      setError(err.message || 'Could not create the snapshot.')
    } finally {
      setIsBusy(false)
      setProgress('')
    }
  }

  async function handleDeleteSnapshot(id, name) {
    const confirmed = window.confirm(`Delete snapshot "${name}"? This cannot be undone.`)
    if (!confirmed) return

    clearAlerts()

    try {
      await deleteSnapshot(id)
      await loadSnapshots()

      if (viewingSnapshot?.id === id) setViewingSnapshot(null)
      if (selectedSnapshotId === id) {
        setSelectedSnapshotId('')
        setVerification(null)
      }

      setNotice(`Deleted "${name}".`)
    } catch (err) {
      setError(err.message)
    }
  }

  function handleExportSnapshot(snapshot) {
    const safeName = snapshot.name.replace(/[^a-z0-9-_]+/gi, '_').replace(/^_|_$/g, '')
    downloadJson(snapshot, `${safeName || 'snapshot'}.json`)
  }

  async function handleImportSnapshot(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    clearAlerts()

    try {
      const raw = await file.text()
      const parsed = JSON.parse(raw)

      const valid =
        parsed &&
        typeof parsed.name === 'string' &&
        parsed.name.trim().length > 0 &&
        Array.isArray(parsed.files) &&
        parsed.files.length > 0 &&
        parsed.files.every(
          (item) =>
            item &&
            typeof item.name === 'string' &&
            item.name.trim().length > 0 &&
            typeof item.hash === 'string' &&
            SHA256_REGEX.test(item.hash) &&
            typeof item.size === 'number' &&
            Number.isFinite(item.size) &&
            item.size >= 0
        )

      if (!valid) {
        throw new Error('This JSON file is not a valid FileGuard snapshot.')
      }

      // Copy only expected fields so stray keys from external JSON are ignored
      const imported = {
        id: crypto.randomUUID(),
        name: `${parsed.name.trim()} (Imported)`,
        createdAt: Date.now(),
        files: parsed.files.map((item) => ({
          name: item.name,
          path: typeof item.path === 'string' ? item.path : '',
          size: item.size,
          type: typeof item.type === 'string' ? item.type : '',
          lastModified: typeof item.lastModified === 'number' ? item.lastModified : null,
          hash: item.hash.toLowerCase(),
        })),
      }

      await saveSnapshot(imported)
      await loadSnapshots()
      setNotice(`Imported "${imported.name}".`)
    } catch (err) {
      setError(err.message || 'Could not import snapshot JSON.')
    }
  }

  async function verifyAgainstSnapshot(filesList) {
    const files = Array.from(filesList || [])
    clearAlerts()

    if (!selectedSnapshotId) {
      setError('Choose a snapshot first.')
      return
    }

    if (files.length === 0) {
      setError('Select at least one file to verify.')
      return
    }

    const snapshot = snapshots.find((item) => item.id === selectedSnapshotId)
    if (!snapshot) {
      setError('The selected snapshot could not be found.')
      return
    }

    setIsBusy(true)
    setVerification(null)

    try {
      const currentFiles = []

      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        setProgress(`Hashing ${i + 1} of ${files.length}: ${file.name}`)
        const hash = await generateFileHash(file)

        currentFiles.push({
          name: file.name,
          path: file.webkitRelativePath || '',
          size: file.size,
          hash,
        })
      }

      const result = verifyFiles(snapshot.files, currentFiles)

      setVerification({
        snapshotName: snapshot.name,
        checkedAt: Date.now(),
        ...result,
      })
      setResultFilter('all')
      setResultSearch('')
      setNotice(`Verified ${result.summary.total} file entry(ies) against "${snapshot.name}".`)
    } catch (err) {
      setError(err.message || 'Verification failed.')
    } finally {
      setIsBusy(false)
      setProgress('')
    }
  }

  function handleVerifyInputChange(event) {
    verifyAgainstSnapshot(event.target.files)
    event.target.value = ''
  }

  function handleVerifyDrop(event) {
    event.preventDefault()
    setVerifyDragging(false)
    if (isBusy) return
    verifyAgainstSnapshot(event.dataTransfer.files)
  }

  function handleDownloadReport() {
    if (!verification) return

    const report = {
      application: 'FileGuard',
      algorithm: 'SHA-256',
      snapshot: verification.snapshotName,
      checkedAt: new Date(verification.checkedAt).toISOString(),
      summary: verification.summary,
      results: verification.results,
    }

    downloadJson(report, 'fileguard-verification-report.json')
  }

  const totalFiles = snapshots.reduce((sum, snap) => sum + snap.files.length, 0)
  const hasLargeQueuedFile = selectedFiles.some((file) => file.size > LARGE_FILE_BYTES)
  const queuedDuplicates = hasDuplicateNames(selectedFiles)

  const filteredSnapshots = snapshots.filter((snap) =>
    snap.name.toLowerCase().includes(snapshotSearch.trim().toLowerCase())
  )

  const filteredResults = verification
    ? verification.results.filter((item) => {
        const matchesStatus = resultFilter === 'all' || item.status === resultFilter
        const matchesQuery = item.name
          .toLowerCase()
          .includes(resultSearch.trim().toLowerCase())
        return matchesStatus && matchesQuery
      })
    : []

  const viewingTotalBytes = viewingSnapshot
    ? viewingSnapshot.files.reduce((sum, file) => sum + (file.size || 0), 0)
    : 0

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">FG</div>
          <div className="brand-text">
            <strong>FileGuard</strong>
            <span>Integrity Checker</span>
          </div>
        </div>

        <p className="nav-label">Menu</p>
        <nav className="nav">
          <button
            className={page === 'dashboard' ? 'nav-btn active' : 'nav-btn'}
            onClick={() => goToPage('dashboard')}
          >
            Overview
          </button>
          <button
            className={page === 'snapshots' ? 'nav-btn active' : 'nav-btn'}
            onClick={() => goToPage('snapshots')}
          >
            Snapshots
          </button>
          <button
            className={page === 'verify' ? 'nav-btn active' : 'nav-btn'}
            onClick={() => goToPage('verify')}
          >
            Verify files
          </button>
        </nav>

        <div className="sidebar-note">
          <strong>Local-only storage</strong>
          <p>
            Files are hashed in your browser with SHA-256 and never leave your device.
          </p>
        </div>

        <div className="sidebar-meta">FileGuard · Web Crypto + IndexedDB</div>
      </aside>

      <main className="main">
        <header className="topbar">
          <h1 className="page-title">
            {page === 'dashboard' && 'Overview'}
            {page === 'snapshots' && 'Snapshots'}
            {page === 'verify' && 'Verify files'}
          </h1>

          <div className="local-pill">
            <span className="local-dot" />
            Offline processing
          </div>
        </header>

        {notice && (
          <div className="alert alert-success" role="status">
            <span>{notice}</span>
            <button
              className="alert-close"
              onClick={() => setNotice('')}
              aria-label="Dismiss message"
            >
              ×
            </button>
          </div>
        )}

        {error && (
          <div className="alert alert-error" role="alert">
            <span>{error}</span>
            <button
              className="alert-close"
              onClick={() => setError('')}
              aria-label="Dismiss error"
            >
              ×
            </button>
          </div>
        )}

        {page === 'dashboard' && (
          <>
            <section className="intro-card">
              <h2>Track file integrity without uploading anything.</h2>
              <p>
                Generate SHA-256 fingerprints for important files, keep snapshots
                stored locally in IndexedDB, and verify later to catch edits,
                deletions, or unexpected additions.
              </p>
              <div className="intro-actions">
                <button
                  className="btn btn-primary"
                  onClick={() => goToPage('snapshots')}
                >
                  Create snapshot
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => goToPage('verify')}
                >
                  Verify files
                </button>
              </div>
            </section>

            <section className="stats-row">
              <div className="stat">
                <div className="stat-label">Saved snapshots</div>
                <div className="stat-value">{snapshots.length}</div>
                <div className="stat-sub">Stored in IndexedDB</div>
              </div>
              <div className="stat">
                <div className="stat-label">Files tracked</div>
                <div className="stat-value">{totalFiles}</div>
                <div className="stat-sub">Metadata + hash only</div>
              </div>
              <div className="stat">
                <div className="stat-label">Fingerprint</div>
                <div className="stat-value">SHA-256</div>
                <div className="stat-sub">Browser Web Crypto API</div>
              </div>
            </section>

            {snapshots.length > 0 && (
              <section className="panel">
                <div className="panel-head">
                  <div>
                    <h2>Recent snapshots</h2>
                    <p>Jump straight into checking a saved baseline.</p>
                  </div>
                  <button
                    className="btn-link"
                    onClick={() => goToPage('snapshots')}
                  >
                    View all
                  </button>
                </div>

                <div className="snapshot-list">
                  {snapshots.slice(0, 4).map((snap) => (
                    <div className="snapshot-row" key={snap.id}>
                      <div className="snapshot-info">
                        <div className="snapshot-name">{snap.name}</div>
                        <div className="snapshot-meta">
                          {snap.files.length} file(s) · {formatDate(snap.createdAt)}
                        </div>
                      </div>
                      <div className="snapshot-btns">
                        <button
                          className="btn btn-secondary btn-small"
                          onClick={() => {
                            setViewingSnapshot(snap)
                            goToPage('snapshots')
                          }}
                        >
                          Details
                        </button>
                        <button
                          className="btn btn-primary btn-small"
                          onClick={() => openVerifyForSnapshot(snap.id)}
                        >
                          Verify
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>How verification works</h2>
                  <p>Browsers cannot silently read folders on your disk, so verification uses re-selection.</p>
                </div>
              </div>

              <div className="steps-row">
                <div className="step">
                  <span className="step-num">STEP 01</span>
                  <h3>Pick files</h3>
                  <p>Select or drop the files you want to record as a clean baseline.</p>
                </div>
                <div className="step">
                  <span className="step-num">STEP 02</span>
                  <h3>Save snapshot</h3>
                  <p>FileGuard records names, sizes, timestamps, and SHA-256 hashes only.</p>
                </div>
                <div className="step">
                  <span className="step-num">STEP 03</span>
                  <h3>Compare later</h3>
                  <p>Re-select the files to spot unchanged, modified, missing, or new entries.</p>
                </div>
              </div>
            </section>
          </>
        )}

        {page === 'snapshots' && (
          <>
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>New snapshot</h2>
                  <p>Only file metadata and SHA-256 fingerprints are saved locally.</p>
                </div>
              </div>

              <div className="field">
                <label className="label" htmlFor="snapshot-name">
                  Snapshot name
                </label>
                <input
                  id="snapshot-name"
                  className="input"
                  type="text"
                  placeholder="e.g. Semester project submission"
                  value={snapshotName}
                  onChange={(event) => setSnapshotName(event.target.value)}
                  disabled={isBusy}
                />
              </div>

              <div
                className={`dropzone ${snapshotDragging ? 'dragging' : ''} ${isBusy ? 'disabled' : ''}`}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (!isBusy) snapshotInputRef.current?.click()
                }}
                onKeyDown={(event) =>
                  handleDropzoneKey(event, () => {
                    if (!isBusy) snapshotInputRef.current?.click()
                  })
                }
                onDragOver={(event) => {
                  event.preventDefault()
                  if (!isBusy) setSnapshotDragging(true)
                }}
                onDragLeave={() => setSnapshotDragging(false)}
                onDrop={handleSnapshotDrop}
              >
                <div className="dropzone-title">Drop files here or click to browse</div>
                <div className="dropzone-sub">Select multiple files to include in this snapshot.</div>
                <span className="btn btn-secondary btn-small">Choose files</span>
                <input
                  ref={snapshotInputRef}
                  type="file"
                  multiple
                  hidden
                  onChange={handleSnapshotInputChange}
                />
              </div>

              {queuedDuplicates && (
                <div className="inline-warn">
                  Some selected files share the same filename. FileGuard matches them by name and hash so identical copies stay distinct.
                </div>
              )}

              {hasLargeQueuedFile && (
                <div className="inline-warn">
                  One or more files are over 100 MB. Because Web Crypto reads each file into memory, hashing may take a moment.
                </div>
              )}

              {selectedFiles.length > 0 && (
                <div className="file-queue">
                  <div className="file-queue-head">
                    <span>{selectedFiles.length} file(s) ready</span>
                    <button
                      className="btn-link"
                      onClick={() => setSelectedFiles([])}
                      disabled={isBusy}
                    >
                      Clear list
                    </button>
                  </div>
                  {selectedFiles.map((file, index) => (
                    <div className="file-row" key={`${file.name}-${file.size}-${index}`}>
                      <span>{file.name}</span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span className="file-meta">{formatBytes(file.size)}</span>
                        <button
                          className="icon-btn"
                          onClick={() => removeQueuedFile(index)}
                          disabled={isBusy}
                          aria-label={`Remove ${file.name}`}
                        >
                          ×
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <button
                className="btn btn-primary"
                onClick={handleCreateSnapshot}
                disabled={isBusy}
              >
                {isBusy ? 'Hashing files...' : 'Save snapshot'}
              </button>

              {progress && <p className="progress-text">{progress}</p>}
            </section>

            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>Saved snapshots</h2>
                  <p>Stored inside this browser until you delete them or clear site data.</p>
                </div>
                <div className="panel-actions">
                  <input
                    className="search-box"
                    type="search"
                    placeholder="Search snapshots..."
                    value={snapshotSearch}
                    onChange={(event) => setSnapshotSearch(event.target.value)}
                  />
                  <button
                    className="btn btn-secondary btn-small"
                    onClick={() => importInputRef.current?.click()}
                    disabled={isBusy}
                  >
                    Import JSON
                  </button>
                  <input
                    ref={importInputRef}
                    type="file"
                    accept=".json,application/json"
                    hidden
                    onChange={handleImportSnapshot}
                  />
                </div>
              </div>

              {filteredSnapshots.length === 0 ? (
                <div className="empty">
                  <strong>No snapshots found</strong>
                  <p>
                    {snapshots.length === 0
                      ? 'Create a snapshot above or import a saved JSON backup.'
                      : 'Try clearing your search term.'}
                  </p>
                </div>
              ) : (
                <div className="snapshot-list">
                  {filteredSnapshots.map((snap) => (
                    <div className="snapshot-row" key={snap.id}>
                      <div className="snapshot-info">
                        <div className="snapshot-name">{snap.name}</div>
                        <div className="snapshot-meta">
                          {snap.files.length} file(s) · {formatDate(snap.createdAt)}
                        </div>
                      </div>
                      <div className="snapshot-btns">
                        <button
                          className="btn btn-secondary btn-small"
                          onClick={() =>
                            setViewingSnapshot(
                              viewingSnapshot?.id === snap.id ? null : snap
                            )
                          }
                        >
                          {viewingSnapshot?.id === snap.id ? 'Hide details' : 'View details'}
                        </button>
                        <button
                          className="btn btn-primary btn-small"
                          onClick={() => openVerifyForSnapshot(snap.id)}
                        >
                          Verify
                        </button>
                        <button
                          className="btn btn-secondary btn-small"
                          onClick={() => handleExportSnapshot(snap)}
                        >
                          Export JSON
                        </button>
                        <button
                          className="btn btn-danger btn-small"
                          onClick={() => handleDeleteSnapshot(snap.id, snap.name)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {viewingSnapshot && (
                <div className="details-box">
                  <div className="details-head">
                    <div>
                      <h3>{viewingSnapshot.name}</h3>
                      <p>
                        {viewingSnapshot.files.length} file(s) · Total{' '}
                        {formatBytes(viewingTotalBytes)} · Created{' '}
                        {formatDate(viewingSnapshot.createdAt)}
                      </p>
                    </div>
                    <button
                      className="btn btn-secondary btn-small"
                      onClick={() => setViewingSnapshot(null)}
                    >
                      Close
                    </button>
                  </div>

                  <div className="details-table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>File</th>
                          <th>Size</th>
                          <th>SHA-256 fingerprint</th>
                        </tr>
                      </thead>
                      <tbody>
                        {viewingSnapshot.files.map((file, index) => (
                          <tr key={`${file.name}-${file.hash}-${index}`}>
                            <td>{file.name}</td>
                            <td className="num-cell">{formatBytes(file.size)}</td>
                            <td className="hash-cell">{file.hash}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {page === 'verify' && (
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>Verify files against a snapshot</h2>
                <p>Compare fresh local hashes with a saved baseline.</p>
              </div>
            </div>

            <div className="field">
              <label className="label" htmlFor="snapshot-select">
                Baseline snapshot
              </label>
              <select
                id="snapshot-select"
                className="select"
                value={selectedSnapshotId}
                onChange={(event) => {
                  setSelectedSnapshotId(event.target.value)
                  setVerification(null)
                  clearAlerts()
                }}
                disabled={isBusy}
              >
                <option value="">Select a saved snapshot...</option>
                {snapshots.map((snap) => (
                  <option value={snap.id} key={snap.id}>
                    {snap.name} ({snap.files.length} file{snap.files.length === 1 ? '' : 's'})
                  </option>
                ))}
              </select>
            </div>

            <p className="hint">
              Because browsers block websites from silently reading local folders, re-select the files you want to check each time.
            </p>

            <div
              className={`dropzone ${verifyDragging ? 'dragging' : ''} ${!selectedSnapshotId || isBusy ? 'disabled' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => {
                if (isBusy) return
                if (!selectedSnapshotId) {
                  setError('Choose a snapshot first.')
                  return
                }
                verifyInputRef.current?.click()
              }}
              onKeyDown={(event) =>
                handleDropzoneKey(event, () => {
                  if (isBusy) return
                  if (!selectedSnapshotId) {
                    setError('Choose a snapshot first.')
                    return
                  }
                  verifyInputRef.current?.click()
                })
              }
              onDragOver={(event) => {
                event.preventDefault()
                if (selectedSnapshotId && !isBusy) setVerifyDragging(true)
              }}
              onDragLeave={() => setVerifyDragging(false)}
              onDrop={handleVerifyDrop}
            >
              <div className="dropzone-title">Drop files to verify or click to browse</div>
              <div className="dropzone-sub">
                {selectedSnapshotId
                  ? 'All selected files will be hashed locally and compared.'
                  : 'Select a baseline snapshot above to enable verification.'}
              </div>
              <span className="btn btn-secondary btn-small">Choose files and verify</span>
              <input
                ref={verifyInputRef}
                type="file"
                multiple
                hidden
                onChange={handleVerifyInputChange}
              />
            </div>

            {progress && <p className="progress-text">{progress}</p>}

            {verification && (
              <div className="results-wrap">
                <div className="results-head">
                  <div>
                    <h3>Results for "{verification.snapshotName}"</h3>
                    <p>Checked at {formatDate(verification.checkedAt)}</p>
                  </div>
                  <button
                    className="btn btn-secondary btn-small"
                    onClick={handleDownloadReport}
                  >
                    Download JSON report
                  </button>
                </div>

                <div className="summary-row">
                  <div className="summary-box">
                    <span>Total checked</span>
                    <strong>{verification.summary.total}</strong>
                  </div>
                  <div className="summary-box unchanged">
                    <span>Unchanged</span>
                    <strong>{verification.summary.unchanged}</strong>
                  </div>
                  <div className="summary-box modified">
                    <span>Modified</span>
                    <strong>{verification.summary.modified}</strong>
                  </div>
                  <div className="summary-box missing">
                    <span>Missing</span>
                    <strong>{verification.summary.missing}</strong>
                  </div>
                  <div className="summary-box new">
                    <span>New files</span>
                    <strong>{verification.summary.new}</strong>
                  </div>
                </div>

                <div className="filter-bar">
                  <div className="filter-tabs">
                    {['all', 'modified', 'missing', 'new', 'unchanged'].map((status) => (
                      <button
                        key={status}
                        className={`filter-tab ${resultFilter === status ? 'active' : ''}`}
                        onClick={() => setResultFilter(status)}
                      >
                        {status === 'all' ? 'All' : status[0].toUpperCase() + status.slice(1)}
                      </button>
                    ))}
                  </div>
                  <input
                    className="search-box"
                    type="search"
                    placeholder="Filter by filename..."
                    value={resultSearch}
                    onChange={(event) => setResultSearch(event.target.value)}
                  />
                </div>

                {filteredResults.length === 0 ? (
                  <div className="empty">
                    <p>No files match this filter.</p>
                  </div>
                ) : (
                  <div className="result-list">
                    {filteredResults.map((item, index) => (
                      <div className="result-item" key={`${item.name}-${item.status}-${index}`}>
                        <div className="result-main">
                          <div className="result-title">{item.name}</div>
                          <div className="result-desc">
                            {item.message}
                            {item.status === 'modified' && (
                              <> ({formatBytes(item.savedSize)} → {formatBytes(item.currentSize)})</>
                            )}
                          </div>
                          <div className="result-hashes">
                            {item.savedHash && (
                              <span title={item.savedHash}>
                                Saved: {shortHash(item.savedHash)}
                              </span>
                            )}
                            {item.currentHash && item.status !== 'unchanged' && (
                              <span title={item.currentHash}>
                                Current: {shortHash(item.currentHash)}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className={`badge badge-${item.status}`}>
                          {item.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        <footer className="footer">
          <span>FileGuard · Local file integrity checker</span>
          <span>Zero uploads · SHA-256 via Web Crypto API</span>
        </footer>
      </main>
    </div>
  )
}

export default App