import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const outDir = join(__dirname, '..', 'public', 'samples')

function buildMinimalPdf(title) {
  const contentStream = `BT /F1 24 Tf 72 720 Td (${title}) Tj ET`
  const streamLength = Buffer.byteLength(contentStream)

  const objects = [
    { id: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' },
    { id: 2, body: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>' },
    {
      id: 3,
      body:
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    },
    {
      id: 4,
      body: `<< /Length ${streamLength} >>\nstream\n${contentStream}\nendstream`,
    },
    { id: 5, body: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>' },
  ]

  let pdf = '%PDF-1.4\n'
  const offsets = [0]

  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf))
    pdf += `${obj.id} 0 obj\n${obj.body}\nendobj\n`
  }

  const xrefStart = Buffer.byteLength(pdf)
  pdf += `xref\n0 ${objects.length + 1}\n`
  pdf += '0000000000 65535 f \n'

  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }

  pdf += 'trailer\n'
  pdf += `<< /Size ${objects.length + 1} /Root 1 0 R >>\n`
  pdf += 'startxref\n'
  pdf += `${xrefStart}\n`
  pdf += '%%EOF\n'

  return pdf
}

mkdirSync(outDir, { recursive: true })

writeFileSync(join(outDir, 'Sample-A.pdf'), buildMinimalPdf('Sample A'))
writeFileSync(join(outDir, 'Sample-B.pdf'), buildMinimalPdf('Sample B'))

console.log('Generated public/samples/Sample-A.pdf and Sample-B.pdf')
