import { useCallback, useRef, useState } from 'react'
import PdfViewer from './components/PdfViewer'
import './App.css'

function App() {
  const viewerRef = useRef(null)
  const fileInputRef = useRef(null)
  const [error, setError] = useState(null)
  const [fileName, setFileName] = useState(null)
  const [viewerReady, setViewerReady] = useState(false)
  const [viewerLoading, setViewerLoading] = useState(true)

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
        <h1 className="app-title">PDF Viewer</h1>
        <div className="app-actions">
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
        <PdfViewer ref={viewerRef} onReady={handleViewerReady} />
      </main>
    </div>
  )
}

export default App
