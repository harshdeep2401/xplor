// The parts of the Sentry SDK error reporting uses, loaded on demand by
// ./index.ts. Importing by name (not the whole package) lets the build leave
// out what isn't used (session replay, user feedback...).
export {
  addBreadcrumb,
  breadcrumbsIntegration,
  captureException,
  init,
  withScope,
} from '@sentry/browser'
