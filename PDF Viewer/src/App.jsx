import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import PdfViewer from './components/PdfViewer'
import { LocalAnnotationStore } from './lib/LocalAnnotationStore'
import {
  SAMPLE_A_KEY,
  SAMPLE_OPTIONS,
  seedSampleA,
} from './lib/seedSampleA'
import { StaticPdfSource } from './lib/StaticPdfSource'
import './App.css'

const DEMO_USER = { id: 'AM', displayName: 'Ahmed M' }
const STORAGE_PREFIX = 'annots:'

function App() {
  const viewerRef = useRef(null)
  const fileInputRef = useRef(null)
  const annotationStore = useMemo(() => new LocalAnnotationStore(), [])
  const pdfSource = useMemo(() => new StaticPdfSource(), [])
  const readOnly = useMemo(
    () => new URLSearchParams(window.location.search).get('readOnly') === '1',
    [],
  )
  const demoUser = useMemo(
    () => (readOnly ? { ...DEMO_USER, readOnly: true } : DEMO_USER),
    [readOnly],
  )

  const [error, setError] = useState(null)
  const [fileName, setFileName] = useState(null)
  const [viewerReady, setViewerReady] = useState(false)
  const [viewerLoading, setViewerLoading] = useState(true)
  const [selectedSample, setSelectedSample] = useState(SAMPLE_A_KEY)

  useEffect(() => {
    void seedSampleA(annotationStore)
  }, [annotationStore])

  useEffect(() => {
    if (!import.meta.env.DEV || !viewerReady) return undefined

    window.__pdfViewerTest = {
      getStoreRecord(key) {
        const raw = localStorage.getItem(`${STORAGE_PREFIX}${key}`)
        return raw ? JSON.parse(raw) : null
      },
      clearStore(key) {
        localStorage.removeItem(`${STORAGE_PREFIX}${key}`)
      },
      getAnnotationCount() {
        return viewerRef.current?.getAnnotationCount?.() ?? 0
      },
      async addTestHighlight() {
        return viewerRef.current?.addTestHighlight?.() ?? false
      },
      async openPdf(key) {
        await viewerRef.current?.openPdf?.(key)
      },
      isReadOnly() {
        return readOnly
      },
    }

    return () => {
      delete window.__pdfViewerTest
    }
  }, [viewerReady, readOnly])

  const handleViewerReady = useCallback(({ error: initError, ready = true }) => {
    if (initError) {
      setError(initError)
      setViewerReady(false)
      setViewerLoading(false)
      return
    }
    if (!ready) {
      setViewerReady(false)
      setViewerLoading(true)
      return
    }
    setError(null)
    setViewerReady(true)
    setViewerLoading(false)
  }, [])

  const openSample = useCallback(async (key) => {
    if (!viewerRef.current?.isReady()) return

    try {
      await viewerRef.current.openPdf(key)
      setFileName(key)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open sample PDF.')
    }
  }, [])

  useEffect(() => {
    if (viewerReady) {
      void openSample(selectedSample)
    }
  }, [viewerReady, selectedSample, openSample])

  const handleSampleChange = (event) => {
    setSelectedSample(event.target.value)
  }

  const handleResetAnnotations = async () => {
    try {
      await annotationStore.clear(selectedSample)
      if (viewerRef.current?.isReady()) {
        await viewerRef.current.openPdf(selectedSample)
      }
      setFileName(selectedSample)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset annotations.')
    }
  }

  const handleOpenClick = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''

    if (!file) return

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('Please select a PDF file.')
      return
    }

    setError(null)

    if (!viewerRef.current?.isReady()) {
      setError('Viewer is still loading. Try again in a moment.')
      return
    }

    try {
      await viewerRef.current.loadDocument(file)
      setFileName(file.name)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open PDF.')
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1 className="app-title">PDF Editor & Viewer</h1>
        <div className="app-actions">
          <label className="sample-picker">
            <span className="sample-picker-label">Sample</span>
            <select
              value={selectedSample}
              onChange={handleSampleChange}
              disabled={!viewerReady}
            >
              {SAMPLE_OPTIONS.map(({ key, label }) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="button-secondary"
            onClick={handleResetAnnotations}
            disabled={!viewerReady}
          >
            Reset annotations
          </button>
          <button type="button" onClick={handleOpenClick} disabled={!viewerReady}>
            Open PDF
          </button>
          {viewerLoading && !error && (
            <span className="viewer-status">Loading viewer…</span>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={handleFileChange}
          />
          {fileName && <span className="file-name">{fileName}</span>}
        </div>
        {error && <p className="app-error">{error}</p>}
      </header>
      <main className="app-main">
        <PdfViewer
          ref={viewerRef}
          onReady={handleViewerReady}
          source={pdfSource}
          store={annotationStore}
          user={demoUser}
        />
      </main>
    </div>
  )
}

export default App
