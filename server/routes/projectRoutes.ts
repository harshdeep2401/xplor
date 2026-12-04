import express from 'express'
import {
  createProject,
  getProject,
  getProjects,
  deleteProject,
  uploadFloorPlan,
} from '../controllers/projectController'
import { protect } from '../middleware/authMiddleware'
import {
  uploadFloorPlan as uploadFloorPlanMiddleware,
  uploadGlb,
  uploadProjectFile as uploadProjectFileMiddleware,
  uploadDxf,
  checkFileContent,
} from '../middleware/uploadMiddleware'
import { storeGlb, getLatestGlb, uploadProjectFile } from '../controllers/projectFilesController'
import { suggestFurniture } from '../controllers/suggestionController'
import { restyleFurniture } from '../controllers/restyleController'
import { getDocument, saveDocument, setView } from '../controllers/homeController'
import { importDxf } from '../controllers/dxfController'
import { askAssistant } from '../controllers/assistantController'

import { validate } from '../middleware/validate'
import { assistantLimiter, detectionLimiter, uploadLimiter } from '../middleware/security'
import { idParams } from '../schemas/common'
import {
  assistantBody,
  createProjectBody,
  importDxfBody,
  restyleBody,
  saveDocumentBody,
  setViewBody,
  suggestionsBody,
} from '../schemas/projects'

const router = express.Router()

router.use(protect)
// Every route with :id gets its project id checked first.
router.param('id', validate({ params: idParams }))

router.post('/', validate({ body: createProjectBody }), createProject)
router.get('/', getProjects)
router.get('/:id', getProject)
router.delete('/:id', deleteProject)
router.post(
  '/:id/upload-floor-plan',
  detectionLimiter,
  uploadFloorPlanMiddleware.single('floorPlan'),
  checkFileContent,
  uploadFloorPlan,
)
// A CAD plan (P1.4): without a layer choice, what the file holds; with one, the import.
router.post(
  '/:id/import-dxf',
  uploadLimiter,
  uploadDxf.single('file'),
  checkFileContent,
  validate({ body: importDxfBody }),
  importDxf,
)
// The home-v1 document (F9): what the 2D and 3D views edit.
router.get('/:id/document', getDocument)
router.put('/:id/document', validate({ body: saveDocumentBody }), saveDocument)
router.put('/:id/view', validate({ body: setViewBody }), setView)
router.post('/:id/glb', uploadLimiter, uploadGlb.single('glb'), checkFileContent, storeGlb)
router.get('/:id/glb', getLatestGlb)
router.post(
  '/:id/files',
  uploadLimiter,
  uploadProjectFileMiddleware.single('file'),
  checkFileContent,
  uploadProjectFile,
)
router.post('/:id/suggestions', validate({ body: suggestionsBody }), suggestFurniture)
router.post('/:id/restyle', validate({ body: restyleBody }), restyleFurniture)
// The AI editor (P8.2): quota first, so a flood never reaches the model.
router.post('/:id/assistant', assistantLimiter, validate({ body: assistantBody }), askAssistant)

export default router
