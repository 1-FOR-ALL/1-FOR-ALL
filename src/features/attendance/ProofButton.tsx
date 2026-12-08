import type { Proof } from './model'
import { previewProof } from './proof'

export function ProofButton({ proof }: { proof: Proof }) {
  return (
    <button
      type="button"
      aria-label={`預覽附件 ${proof.name}`}
      onClick={() => previewProof(proof)}
      className="max-w-full text-left text-sm font-bold wrap-anywhere text-ink underline decoration-ink/40 underline-offset-2 hover:decoration-ink"
    >
      {proof.name}
    </button>
  )
}
