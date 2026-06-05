import type {
  AnnotationStore,
  PdfKey,
  PdfSource,
  ViewerUser,
} from './annotationContract';
import { createWebViewer } from './webviewerInit.js';
import {
  applySecurityLockdown,
  EXPORT_DISABLED_ELEMENTS,
} from './webviewerSecurity.js';

const SAVE_DEBOUNCE_MS = 1000;

export interface AnnotatablePdfViewerConfig {
  container: HTMLElement;
  source: PdfSource;
  store: AnnotationStore;
  user: ViewerUser;
  licenseKey: string;
  assetPath: string;
}

export interface AnnotatablePdfViewerHandle {
  openPdf(key: PdfKey): Promise<void>;
  /** Load raw bytes (e.g. from a local file picker) through the same path as openPdf. */
  loadBytes(bytes: ArrayBuffer | Blob, key: PdfKey): Promise<void>;
  saveNow(): Promise<void>;
  getAnnotationCount(): number;
  /** Playwright helper — adds a highlight; returns false in read-only mode. */
  addTestHighlight(): Promise<boolean>;
  destroy(): Promise<void>;
}

type AnnotationChangeAction = 'add' | 'modify' | 'delete';

interface WebViewerInstance {
  UI: {
    loadDocument: (
      data: Blob | ArrayBuffer | File,
      options?: { filename?: string; extension?: string },
    ) => Promise<void>;
    dispose?: () => Promise<void>;
    isViewerLoaded?: () => boolean;
    addEventListener: (event: string, handler: () => void, options?: { once?: boolean }) => void;
    Events: { VIEWER_LOADED: string };
  };
  Core: {
    documentViewer: {
      addEventListener: (event: string, handler: () => void, options?: { once?: boolean }) => void;
    };
    Annotations: {
      TextHighlightAnnotation: new () => {
        PageNumber: number;
        Quads: unknown[];
        Author: string;
      };
      Quad: new (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        x3: number,
        y3: number,
        x4: number,
        y4: number,
      ) => unknown;
    };
    annotationManager: {
      setCurrentUser: (name: string) => void;
      enableReadOnlyMode: () => void;
      getAnnotationsList: () => unknown[];
      addAnnotation: (annotation: unknown) => void;
      redrawAnnotation: (annotation: unknown) => void;
      importAnnotations: (xfdf: string) => Promise<void>;
      exportAnnotations: () => Promise<string>;
      addEventListener: (
        event: string,
        handler: (
          annots: unknown,
          action: string,
          info?: { imported?: boolean },
        ) => void,
      ) => void;
      removeEventListener: (
        event: string,
        handler: (
          annots: unknown,
          action: string,
          info?: { imported?: boolean },
        ) => void,
      ) => void;
    };
  };
}

function toPdfBlob(bytes: ArrayBuffer | Blob): Blob {
  return bytes instanceof Blob ? bytes : new Blob([bytes], { type: 'application/pdf' });
}

function waitForViewerLoaded(instance: WebViewerInstance): Promise<void> {
  const { UI } = instance;
  if (UI.isViewerLoaded?.()) return Promise.resolve();

  return new Promise((resolve) => {
    UI.addEventListener(UI.Events.VIEWER_LOADED, () => resolve(), { once: true });
  });
}

/**
 * Framework-agnostic annotatable PDF viewer.
 * Persistence uses full XFDF snapshots via AnnotationStore (v1).
 *
 * Future optimization: incremental saves via exportAnnotationCommand() deltas
 * with periodic full snapshots — not implemented in v1.
 */
export async function createAnnotatablePdfViewer(
  config: AnnotatablePdfViewerConfig,
): Promise<AnnotatablePdfViewerHandle> {
  const { container, source, store, user, licenseKey, assetPath } = config;

  const instance = (await createWebViewer(
    {
      path: assetPath,
      licenseKey,
      fullAPI: true,
      disabledElements: EXPORT_DISABLED_ELEMENTS,
    },
    container,
  )) as WebViewerInstance;

  await waitForViewerLoaded(instance);
  applySecurityLockdown(instance);

  const { documentViewer, annotationManager } = instance.Core;

  annotationManager.setCurrentUser(user.displayName);
  if (user.readOnly) {
    annotationManager.enableReadOnlyMode();
  }

  let currentKey: PdfKey | null = null;
  let loadId = 0;
  let dirty = false;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let objectUrl: string | null = null;
  let destroyed = false;

  const revokeObjectUrl = () => {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
      objectUrl = null;
    }
  };

  const persistAnnotations = async () => {
    if (destroyed || user.readOnly || !currentKey || !dirty) return;

    dirty = false;
    const xfdf = await annotationManager.exportAnnotations();
    await store.save({
      schemaVersion: 1,
      pdfKey: currentKey,
      xfdf,
      updatedAt: new Date().toISOString(),
      updatedBy: user.id,
    });
  };

  const saveNow = async () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    await persistAnnotations();
  };

  const scheduleSave = () => {
    if (destroyed || user.readOnly || !currentKey) return;

    dirty = true;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void persistAnnotations();
    }, SAVE_DEBOUNCE_MS);
  };

  const onAnnotationChanged = (
    _annots: unknown,
    action: string,
    info?: { imported?: boolean },
  ) => {
    if (info?.imported) return;
    if (!['add', 'modify', 'delete'].includes(action as AnnotationChangeAction)) return;
    scheduleSave();
  };

  if (!user.readOnly) {
    annotationManager.addEventListener('annotationChanged', onAnnotationChanged);
  }

  const onVisibilityChange = () => {
    if (document.visibilityState === 'hidden') {
      void saveNow();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  const importSavedAnnotations = async (key: PdfKey, forLoadId: number) => {
    if (forLoadId !== loadId || destroyed) return;

    const record = await store.load(key);
    if (!record?.xfdf?.trim()) return;

    try {
      await annotationManager.importAnnotations(record.xfdf);
    } catch (err) {
      console.warn(`Failed to import annotations for "${key}":`, err);
    }
  };

  const loadDocumentBytes = async (bytes: ArrayBuffer | Blob, key: PdfKey) => {
    if (destroyed) return;

    await saveNow();

    revokeObjectUrl();
    const thisLoadId = ++loadId;
    currentKey = key;

    const onAnnotationsLoaded = () => {
      void importSavedAnnotations(key, thisLoadId);
    };

    documentViewer.addEventListener('annotationsLoaded', onAnnotationsLoaded, { once: true });

    const blob = toPdfBlob(bytes);
    await instance.UI.loadDocument(blob, { filename: key, extension: 'pdf' });
  };

  const openPdf = async (key: PdfKey) => {
    const bytes = await source.getPdfBytes(key);
    await loadDocumentBytes(bytes, key);
  };

  const loadBytes = async (bytes: ArrayBuffer | Blob, key: PdfKey) => {
    await loadDocumentBytes(bytes, key);
  };

  const getAnnotationCount = () => annotationManager.getAnnotationsList().length;

  const addTestHighlight = async (): Promise<boolean> => {
    if (destroyed || user.readOnly) return false;

    try {
      const { Annotations } = instance.Core;
      const highlight = new Annotations.TextHighlightAnnotation();
      highlight.PageNumber = 1;
      highlight.Quads = [
        new Annotations.Quad(72, 650, 200, 650, 72, 630, 200, 630),
      ];
      highlight.Author = user.displayName;
      annotationManager.addAnnotation(highlight);
      annotationManager.redrawAnnotation(highlight);
      return true;
    } catch (err) {
      console.warn('addTestHighlight failed:', err);
      return false;
    }
  };

  const destroy = async () => {
    if (destroyed) return;
    destroyed = true;

    document.removeEventListener('visibilitychange', onVisibilityChange);
    if (!user.readOnly) {
      annotationManager.removeEventListener('annotationChanged', onAnnotationChanged);
    }

    await saveNow();
    revokeObjectUrl();

    if (instance.UI.dispose) {
      await instance.UI.dispose();
    }
  };

  return { openPdf, loadBytes, saveNow, getAnnotationCount, addTestHighlight, destroy };
}
