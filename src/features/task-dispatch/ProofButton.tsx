import { useState } from 'react'
import { downloadTaskProof } from './taskApi'
import { previewProof, type Proof, type ProofMode } from './proof'

export function ProofButton({ proof, mode }: { mode?: ProofMode; proof: Proof | { name: string; downloadPath: string } }) {
  const [failed, setFailed] = useState(false)
  return (
    <>
      <button
        type="button"
        aria-label={`預覽附件 ${proof.name}`}
        onClick={async () => {
          setFailed(false)
          if ('downloadPath' in proof) {
            try {
              await downloadTaskProof(proof.downloadPath)
            } catch {
              setFailed(true)
            }
          } else previewProof(proof, mode)
        }}
        className="max-w-full text-left text-sm font-bold wrap-anywhere text-ink underline decoration-ink/40 underline-offset-2 hover:decoration-ink"
      >
        {proof.name}
      </button>
      {failed && (
        <span role="alert" className="text-sm text-warning">
          無法下載附件，請重試。
        </span>
      )}
    </>
  )
}
