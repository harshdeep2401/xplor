import { useState } from 'react'
import Button from '../ui/Button'
import Field from '../ui/Field'
import Modal from '../ui/Modal'

interface ImportModalProps {
  open: boolean
  busy: boolean
  error: string | null
  onClose: () => void
  onImport: (name: string, file: File | null) => void
  // The user picked another file: the previous error no longer applies.
  onFileChange: () => void
}

export default function ImportModal({
  open,
  busy,
  error,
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
      {busy && (
        <p className="text-sm text-muted">Detecting walls… this can take up to 30 seconds.</p>
      )}
    </Modal>
  )
}
