import type { AnnotationRecord, AnnotationStore, PdfKey } from './annotationContract';

const STORAGE_PREFIX = 'annots:';

function storageKey(key: PdfKey): string {
  return `${STORAGE_PREFIX}${key}`;
}

export class LocalAnnotationStore implements AnnotationStore {
  async load(key: PdfKey): Promise<AnnotationRecord | null> {
    const raw = localStorage.getItem(storageKey(key));
    if (!raw) return null;

    try {
      return JSON.parse(raw) as AnnotationRecord;
    } catch {
      console.warn(`LocalAnnotationStore: malformed record for "${key}"`);
      return null;
    }
  }

  async save(record: AnnotationRecord): Promise<void> {
    localStorage.setItem(storageKey(record.pdfKey), JSON.stringify(record));
  }

  /** Clear the saved record for a key (demo/testing helper). */
  async clear(key: PdfKey): Promise<void> {
    localStorage.removeItem(storageKey(key));
  }
}
