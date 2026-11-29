import { useState } from 'react'
import Button from '../ui/Button'
import Field from '../ui/Field'
import Modal from '../ui/Modal'
import type { Create3DInput } from '../../pages/dashboard/useProjectActions'

// A new room's size in metres (the wall height matches the server's default).
const DEFAULT_ROOM = { width: 10, length: 10, height: 2.7 }

interface Create3DModalProps {
  open: boolean
  busy: boolean
  onClose: () => void
  onCreate: (input: Create3DInput) => void
}

export default function Create3DModal({ open, busy, onClose, onCreate }: Create3DModalProps) {
  const [name, setName] = useState('Untitled Floor Plan')
  const [gridWidth, setGridWidth] = useState(10)
  const [gridLength, setGridLength] = useState(10)
  const [height, setHeight] = useState(DEFAULT_ROOM.height)

  return (
    <Modal
      open={open}
      title="Create New 3D Environment"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => onCreate({ name, gridWidth, gridLength, height })}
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
          label="Room width (m)"
          type="number"
          value={gridWidth}
          onChange={(e) => setGridWidth(Number(e.target.value))}
        />
        <Field
          label="Room length (m)"
          type="number"
          value={gridLength}
          onChange={(e) => setGridLength(Number(e.target.value))}
        />
      </div>
      <Field
        label="Wall height (m)"
        type="number"
        step={0.1}
        value={height}
        onChange={(e) => setHeight(Number(e.target.value))}
      />
    </Modal>
  )
}
