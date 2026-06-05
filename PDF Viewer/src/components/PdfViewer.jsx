import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { createAnnotatablePdfViewer } from '../lib/annotatablePdfViewer'

const PdfViewer = forwardRef(function PdfViewer(
  { onReady, source, store, user, licenseKey, assetPath },
  ref,
) {
  const hostRef = useRef(null)
  const viewerRef = useRef(null)
  const onReadyRef = useRef(onReady)
  const mountIdRef = useRef(0)

  onReadyRef.current = onReady

  useImperativeHandle(ref, () => ({
    async loadDocument(file) {
      if (!viewerRef.current) {
        throw new Error('Viewer is not ready yet')
      }
      const bytes = await file.arrayBuffer()
      await viewerRef.current.loadBytes(bytes, file.name)
    },
    async openPdf(key) {
      if (!viewerRef.current) {
        throw new Error('Viewer is not ready yet')
      }
      await viewerRef.current.openPdf(key)
    },
    async saveNow() {
      await viewerRef.current?.saveNow?.()
    },
    getAnnotationCount() {
      return viewerRef.current?.getAnnotationCount?.() ?? 0
    },
    async addTestHighlight() {
      return viewerRef.current?.addTestHighlight?.() ?? false
    },
    isReady() {
      return Boolean(viewerRef.current)
    },
  }))

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const mountId = ++mountIdRef.current

    // Fresh element each mount so Apryse never reuses a registered DOM node
    // (required for React 18 StrictMode double-invoked effects).
    const container = document.createElement('div')
    container.className = 'webviewer'
    host.replaceChildren(container)

    const resolvedLicenseKey = licenseKey ?? import.meta.env.VITE_APRYSE_LICENSE_KEY
    const resolvedAssetPath = assetPath ?? '/lib/webviewer'

    if (!resolvedLicenseKey) {
      onReadyRef.current?.({
        error:
          'Missing license key. Pass `licenseKey` prop or set VITE_APRYSE_LICENSE_KEY in .env (see .env.example).',
      })
      return () => {
        if (mountIdRef.current === mountId) {
          host.replaceChildren()
        }
      }
    }

    let cancelled = false

    const markReady = (payload) => {
      if (!cancelled && mountIdRef.current === mountId) {
        onReadyRef.current?.(payload)
      }
    }

    createAnnotatablePdfViewer({
      container,
      source,
      store,
      user,
      licenseKey: resolvedLicenseKey,
      assetPath: resolvedAssetPath,
    })
      .then(async (viewer) => {
        if (cancelled || mountIdRef.current !== mountId) {
          await viewer.destroy()
          return
        }
        viewerRef.current = viewer
        markReady({ error: null })
      })
      .catch((err) => {
        if (cancelled || mountIdRef.current !== mountId) return
        const message =
          err instanceof Error ? err.message : 'Failed to initialize annotatable PDF viewer.'
        console.error('Annotatable viewer initialization failed:', err)
        markReady({ error: message })
      })

    return () => {
      cancelled = true
      const viewer = viewerRef.current
      viewerRef.current = null

      viewer?.destroy?.().finally(() => {
        // Check when async cleanup finishes — StrictMode's first unmount must not
        // clear the DOM after a newer mount has already started (mountIdRef bumped).
        // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional stale-mount guard
        if (mountIdRef.current !== mountId) return

        host.replaceChildren()
        onReadyRef.current?.({ error: null, ready: false })
      })
    }
  }, [])

  return <div className="webviewer-host" ref={hostRef} />
})

export default PdfViewer
