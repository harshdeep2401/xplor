import { useState } from 'react'
import Button from '../ui/Button'
import Field from '../ui/Field'
import Modal from '../ui/Modal'
import type { Create2DInput } from '../../pages/dashboard/useProjectActions'

interface Create2DModalProps {
  open: boolean
  busy: boolean
  onClose: () => void
  onCreate: (input: Create2DInput) => void
}

export default function Create2DModal({ open, busy, onClose, onCreate }: Create2DModalProps) {
  const [name, setName] = useState('Untitled Floor Plan')
  const [canvasWidth, setCanvasWidth] = useState(2000)
  const [canvasHeight, setCanvasHeight] = useState(2000)

  return (
    <Modal
      open={open}
      title="Create New 2D Floor Plan"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => onCreate({ name, canvasWidth, canvasHeight })}
            loading={busy}
          >
            {busy ? 'Creating…' : 'Create Project'}
          </Button>
        </>
      }
    >
      <Field label="Project name" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="grid grid-cols-2 gap-4">
        <Field
          label="Canvas width (px)"
          type="number"
          value={canvasWidth}
          onChange={(e) => setCanvasWidth(Number(e.target.value))}
        />
        <Field
          label="Canvas height (px)"
          type="number"
          value={canvasHeight}
          onChange={(e) => setCanvasHeight(Number(e.target.value))}
        />
      </div>
    </Modal>
  )
}
