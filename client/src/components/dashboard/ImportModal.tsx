import { useState } from 'react'
import Button from '../ui/Button'
import Field from '../ui/Field'
import Modal from '../ui/Modal'
import type { JobSummary } from '../../types/api'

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
            {busy ? 'Importing…' : 'Import'}
          </Button>
        </>
      }
    >
      <Field label="Project name" value={name} onChange={(e) => setName(e.target.value)} />
      <Field
        label="Floor-plan image"
        hint="PNG, JPG or WEBP, up to 15 MB."
        type="file"
        accept="image/png,image/jpeg,image/webp"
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
      {busy && <ImportProgress job={job} />}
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
