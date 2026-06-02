import WebViewerModule from '@pdftron/webviewer'

/**
 * Resolves the Apryse constructor under Vite ESM interop (v11 exports
 * WebComponent as default; iframe mode uses Iframe).
 */
export function createWebViewer(options, element) {
  const mod =
    WebViewerModule?.default && typeof WebViewerModule !== 'function'
      ? WebViewerModule.default
      : WebViewerModule

  const init = mod.Iframe ?? mod.WebComponent ?? mod

  if (typeof init !== 'function') {
    throw new Error(
      'Apryse WebViewer failed to load. Expected Iframe or WebComponent constructor.',
    )
  }

  return init(options, element)
}
