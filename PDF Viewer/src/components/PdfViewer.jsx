import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import {
  applySecurityLockdown,
  EXPORT_DISABLED_ELEMENTS,
} from '../lib/webviewerSecurity'
import { createWebViewer } from '../lib/webviewerInit'

async function disposeWebViewer(instance) {
  if (instance?.UI?.dispose) {
    await instance.UI.dispose()
  }
}

const PdfViewer = forwardRef(function PdfViewer({ onReady }, ref) {
  const hostRef = useRef(null)
  const instanceRef = useRef(null)
  const onReadyRef = useRef(onReady)

  onReadyRef.current = onReady

  useImperativeHandle(ref, () => ({
    async loadDocument(file) {
      if (!instanceRef.current) {
        throw new Error('Viewer is not ready yet')
      }
      await instanceRef.current.UI.loadDocument(file, {
        filename: file.name,
      })
    },
    isReady() {
      return Boolean(instanceRef.current)
    },
  }))

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    // Fresh element each mount so Apryse never reuses a registered DOM node
    // (required for React 18 StrictMode double-invoked effects).
    const container = document.createElement('div')
    container.className = 'webviewer'
    host.replaceChildren(container)

    const licenseKey = import.meta.env.VITE_APRYSE_LICENSE_KEY

    if (!licenseKey) {
      onReadyRef.current?.({
        error: 'Missing VITE_APRYSE_LICENSE_KEY in .env (see .env.example).',
      })
      return () => {
        host.replaceChildren()
      }
    }

    let cancelled = false
    let pendingInstance = null

    createWebViewer(
      {
        path: '/lib/webviewer',
        licenseKey,
        fullAPI: true,
        disabledElements: EXPORT_DISABLED_ELEMENTS,
      },
      container,
    )
      .then(async (instance) => {
        if (cancelled) {
          await disposeWebViewer(instance)
          return
        }
        pendingInstance = instance
        instanceRef.current = instance
        applySecurityLockdown(instance)
        onReadyRef.current?.({ error: null })
      })
      .catch((err) => {
        if (cancelled) return
        const message =
          err instanceof Error ? err.message : 'Failed to initialize PDF viewer.'
        console.error('WebViewer initialization failed:', err)
        onReadyRef.current?.({ error: message })
      })

    return () => {
      cancelled = true
      const instance = instanceRef.current ?? pendingInstance
      instanceRef.current = null
      pendingInstance = null
      onReadyRef.current?.({ error: null, ready: false })

      disposeWebViewer(instance).finally(() => {
        host.replaceChildren()
      })
    }
  }, [])

  return <div className="webviewer-host" ref={hostRef} />
})

export default PdfViewer
