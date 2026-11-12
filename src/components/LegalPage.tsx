import type { LegalDoc } from '@/lib/legal'

export default function LegalPage({ doc }: { doc: LegalDoc }) {
  const [first, ...rest] = doc.blocks
  const hasTitle = first?.kind === 'h'
  return (
    <article className="mx-auto max-w-2xl space-y-4 text-sm leading-relaxed">
      {hasTitle && <h1 className="text-2xl font-bold tracking-tight">{first.text}</h1>}
      {doc.placeholder && (
        <p className="rounded-lg border border-dashed border-amber-400 bg-amber-50 px-3 py-2 font-medium text-amber-900">
          Platzhaltertext. Kein gültiger Rechtstext.
        </p>
      )}
      {(hasTitle ? rest : doc.blocks).map((b, i) =>
        b.kind === 'h' ? (
          <h2 key={i} className="pt-2 text-lg font-semibold">
            {b.text}
          </h2>
        ) : b.kind === 'ul' ? (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.items.map((t, j) => (
              <li key={j}>{t}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{b.text}</p>
        ),
      )}
    </article>
  )
}
