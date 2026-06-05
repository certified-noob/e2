import type { AnnotationStore } from './annotationContract';

export const SAMPLE_A_KEY = 'Sample-A.pdf';
export const SAMPLE_B_KEY = 'Sample-B.pdf';

export const SAMPLE_OPTIONS = [
  { key: SAMPLE_A_KEY, label: 'Sample A (with annotations)' },
  { key: SAMPLE_B_KEY, label: 'Sample B (clean)' },
] as const;

const SEED_XFDF = `<?xml version="1.0" encoding="UTF-8"?>
<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve">
<annots>
  <highlight page="0" rect="72,700,280,680" color="#FFFF00" flags="print" name="seed-highlight" title="Ahmed M" subject="Highlight" coords="72,700,280,700,72,680,280,680">
    <contents>Seeded highlight on Sample-A</contents>
  </highlight>
  <text page="0" rect="320,620,420,560" color="#FFFF00" flags="print" name="seed-note" title="Ahmed M" subject="Sticky Note">
    <contents>Seeded sticky note on Sample-A</contents>
  </text>
</annots>
</xfdf>`;

/** Seed Sample-A annotations into the store on first visit. */
export async function seedSampleA(store: AnnotationStore): Promise<void> {
  const existing = await store.load(SAMPLE_A_KEY);
  if (existing) return;

  await store.save({
    schemaVersion: 1,
    pdfKey: SAMPLE_A_KEY,
    xfdf: SEED_XFDF,
    updatedAt: new Date().toISOString(),
    updatedBy: 'AM',
  });
}
