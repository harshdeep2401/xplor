import { useState } from 'react'
import { lineLength, type Line2D } from './types'

// The Measure tool (a temporary line, never saved) and the Calibrate tool (a
// line along something whose real length is known, which rescales the plan).
// Lines are in plan metres.
export function useMeasureTools(rescalePlan: (factor: number) => boolean) {
  const [measureLine, setMeasureLine] = useState<Line2D | null>(null)
  const [calibration, setCalibration] = useState<Line2D | null>(null)
  // The real length the user typed for the calibration line, as typed.
  const [calibrationMetres, setCalibrationMetres] = useState('')

  const measureMetres = lineLength(measureLine)
  const calibrationLength = lineLength(calibration)
  const realLength = Number(calibrationMetres)
  const canApplyCalibration = calibrationLength >= 0.01 && realLength > 0

  const clearCalibration = () => {
    setCalibration(null)
    setCalibrationMetres('')
  }

  // The plan grows (or shrinks) so the line measures what the user typed; the
  // drawing stays on its traced image. Returns whether the scale was applied.
  const applyCalibration = () => {
    if (!canApplyCalibration) return false
    if (!rescalePlan(realLength / calibrationLength)) return false
    clearCalibration()
    return true
  }

  return {
    measureLine,
    setMeasureLine,
    measureMetres,
    calibration,
    setCalibration,
    calibrationLength,
    calibrationMetres,
    setCalibrationMetres,
    // How much the plan would grow, once the calibration can be applied.
    proposedFactor: canApplyCalibration ? realLength / calibrationLength : null,
    canApplyCalibration,
    clearCalibration,
    applyCalibration,
  }
}

export type MeasureTools = ReturnType<typeof useMeasureTools>
