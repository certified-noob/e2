/**
 * Disables download, print, share, save-as, copy, and built-in file picker
 * while keeping full in-viewer editing enabled.
 */

export const EXPORT_DISABLED_ELEMENTS = [
  'downloadButton',
  'printButton',
  'saveAsButton',
  'shareButton',
  'printModal',
  'menuOverlayPrintButton',
]

export function applySecurityLockdown(instance) {
  const { UI } = instance
  const { Feature } = UI

  UI.disableFeatures([
    Feature.Download,
    Feature.Print,
    Feature.Copy,
    Feature.FilePicker,
  ])

  UI.disableElements(EXPORT_DISABLED_ELEMENTS)

  const reapply = () => {
    UI.disableFeatures([
      Feature.Download,
      Feature.Print,
      Feature.Copy,
      Feature.FilePicker,
    ])
    UI.disableElements(EXPORT_DISABLED_ELEMENTS)
  }

  UI.addEventListener(UI.Events.VIEWER_LOADED, reapply)
  instance.Core.documentViewer.addEventListener('documentLoaded', reapply)
}
