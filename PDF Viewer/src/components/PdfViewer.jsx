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
  const mountIdRef = useRef(0)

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

    const mountId = ++mountIdRef.current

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
        if (mountIdRef.current === mountId) {
          host.replaceChildren()
        }
      }
    }

    let cancelled = false
    let pendingInstance = null

    const markReady = (payload) => {
      if (!cancelled && mountIdRef.current === mountId) {
        onReadyRef.current?.(payload)
      }
    }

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
        if (cancelled || mountIdRef.current !== mountId) {
          await disposeWebViewer(instance)
          return
        }
        pendingInstance = instance
        instanceRef.current = instance

        const { UI } = instance
        const applyReady = () => {
          if (cancelled || mountIdRef.current !== mountId) return
          try {
            applySecurityLockdown(instance)
          } catch (err) {
            const message =
              err instanceof Error ? err.message : 'Failed to apply viewer security.'
            console.error('WebViewer security lockdown failed:', err)
            markReady({ error: message })
            return
          }
          markReady({ error: null })
        }

        if (UI?.isViewerLoaded?.()) {
          applyReady()
        } else {
          UI.addEventListener(UI.Events.VIEWER_LOADED, applyReady, { once: true })
        }
      })
      .catch((err) => {
        if (cancelled || mountIdRef.current !== mountId) return
        const message =
          err instanceof Error ? err.message : 'Failed to initialize PDF viewer.'
        console.error('WebViewer initialization failed:', err)
        markReady({ error: message })
      })

    return () => {
      cancelled = true
      const instance = instanceRef.current ?? pendingInstance
      instanceRef.current = null
      pendingInstance = null

      disposeWebViewer(instance).finally(() => {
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
