import { useState } from 'react'
import Button from '../ui/Button'
import Field from '../ui/Field'
import Modal from '../ui/Modal'
import type { JobSummary } from '../../types/api'
import { isCadFile } from '../../pages/dashboard/dxfLayers'

interface ImportModalProps {
  open: boolean
  busy: boolean
  error: string | null
  // The detection job once the image is uploaded.
  job: JobSummary | null
  onClose: () => void
  onImport: (name: string, file: File | null) => void
  // The user picked another file: the previous error no longer applies.
  onFileChange: () => void
}

export default function ImportModal({
  open,
  busy,
  error,
  job,
  onClose,
  onImport,
  onFileChange,
}: ImportModalProps) {
  const [name, setName] = useState('Untitled Floor Plan')
  const [file, setFile] = useState<File | null>(null)
  // A CAD plan goes on to the layer choice (CadLayerModal) before importing.
  const cad = file !== null && isCadFile(file)

  const close = () => {
    setFile(null)
    onClose()
  }

  return (
    <Modal
      open={open}
      title="Import Floor Plan"
      onClose={close}
      busy={busy}
      footer={
        <>
          <Button onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => onImport(name, file)}
            loading={busy}
            disabled={!file}
          >
            {busy ? (cad ? 'Reading…' : 'Importing…') : cad ? 'Next' : 'Import'}
          </Button>
        </>
      }
    >
      <Field label="Project name" value={name} onChange={(e) => setName(e.target.value)} />
      <Field
        label="Floor plan"
        hint="An image (PNG, JPG or WEBP, up to 15 MB) or a CAD drawing (DXF, up to 30 MB; save DWG as DXF first)."
        type="file"
        accept="image/png,image/jpeg,image/webp,.dxf"
        onChange={(e) => {
          setFile(e.target.files?.[0] ?? null)
          onFileChange()
        }}
      />
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
      {busy && !cad && <ImportProgress job={job} />}
    </Modal>
  )
}

// What the import is doing: uploading, waiting its turn, detecting, or retrying.
function ImportProgress({ job }: { job: JobSummary | null }) {
  if (!job) return <p className="text-sm text-muted">Uploading…</p>
  const waiting = job.status === 'pending'
  const label = waiting
    ? job.errorMessage
      ? 'The detection service had a problem. Trying again shortly…'
      : 'Waiting to start…'
    : 'Detecting walls…'
  return (
    <div role="status" className="space-y-1">
      <p className="text-sm text-muted">
        {label} <span className="text-xs">This can take up to a minute.</span>
      </p>
      <progress className="w-full" max={100} value={job.progress} aria-label="Detection progress" />
    </div>
  )
}
