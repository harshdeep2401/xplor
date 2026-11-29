import { useId, useState } from 'react'
import Button from '../ui/Button'
import { inputClass } from '../ui/Field'
import Modal from '../ui/Modal'
import { DXF_UNITS, type DxfUnit } from '../../services/apiSchemas'
import type { CadImport } from '../../pages/dashboard/useProjectActions'
import {
  CHOICE_LABELS,
  UNIT_LABELS,
  describeLayer,
  drawingSize,
  initialChoices,
  toMapping,
  type DxfMapping,
  type LayerChoice,
} from '../../pages/dashboard/dxfLayers'

interface CadLayerModalProps {
  cad: CadImport | null
  busy: boolean
  error: string | null
  onCancel: () => void
  onImport: (mapping: DxfMapping) => void
}

// Step 2 of a CAD (DXF) import: say what each layer holds and the drawing's
// units. Starts from the server's guesses (layer names, $INSUNITS or size).
export default function CadLayerModal({ cad, ...props }: CadLayerModalProps) {
  if (!cad) return null
  // Keyed by project so a new file starts from its own guesses.
  return <CadLayerChoice key={cad.projectId} cad={cad} {...props} />
}

function CadLayerChoice({
  cad,
  busy,
  error,
  onCancel,
  onImport,
}: CadLayerModalProps & { cad: CadImport }) {
  const { summary } = cad
  const [choices, setChoices] = useState(() => initialChoices(summary))
  const [units, setUnits] = useState<DxfUnit>(summary.units.guess)
  const mapping = toMapping(choices, units)
  const noWalls = mapping.walls.length === 0
  const unitsId = useId()

  return (
    <Modal
      open
      title="Import CAD Plan"
      onClose={onCancel}
      busy={busy}
      footer={
        <>
          <Button onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => onImport(mapping)}
            loading={busy}
            disabled={noWalls}
          >
            {busy ? 'Importing…' : 'Import'}
          </Button>
        </>
      }
    >
      <p className="text-sm text-ink-soft">
        Say what each layer of <strong>{cad.file.name}</strong> holds. We guessed from the layer
        names.
      </p>
      <div className="max-h-72 overflow-y-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 font-medium">Layer</th>
              <th className="py-1 font-medium">Holds</th>
              <th className="py-1 font-medium">Use as</th>
            </tr>
          </thead>
          <tbody>
            {summary.layers.map((layer) => (
              <tr key={layer.name}>
                <td className="py-1 pr-2 text-ink">{layer.name}</td>
                <td className="py-1 pr-2 text-muted">{describeLayer(layer)}</td>
                <td className="py-1">
                  <select
                    aria-label={`Use of layer ${layer.name}`}
                    className={inputClass}
                    value={choices[layer.name]}
                    disabled={busy}
                    onChange={(e) =>
                      setChoices({ ...choices, [layer.name]: e.target.value as LayerChoice })
                    }
                  >
                    {Object.entries(CHOICE_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-col gap-2 text-sm font-medium text-ink-soft">
        <label htmlFor={unitsId}>Drawing units</label>
        <select
          id={unitsId}
          aria-describedby={`${unitsId}-hint`}
          className={inputClass}
          value={units}
          disabled={busy}
          onChange={(e) => setUnits(e.target.value as DxfUnit)}
        >
          {DXF_UNITS.map((u) => (
            <option key={u} value={u}>
              {UNIT_LABELS[u]}
            </option>
          ))}
        </select>
        <span id={`${unitsId}-hint`} className="text-xs font-normal text-muted">
          {summary.units.header ? 'From the file.' : "Guessed from the drawing's size."} At these
          units the plan is {drawingSize(summary, units)}.
        </span>
      </div>
      {noWalls && <p className="text-sm text-muted">Choose at least one layer as Walls.</p>}
      {error && (
        <p className="text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </Modal>
  )
}
