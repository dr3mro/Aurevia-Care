/** Follow-up suggestions and care-team tasks feature (CLN-06). */
export { FollowUpsPanel } from './FollowUpsPanel';
export type { FollowUpsPanelProps } from './FollowUpsPanel';
export { FollowUpsPage } from './FollowUpsPage';
export {
  completeFollowUpTask,
  confirmFollowUp,
  createFollowUpTask,
  listFollowUpTasks,
  overrideFollowUp,
  suggestFollowUp,
} from './api';
export type {
  CareTeamTask,
  CompleteFollowUpTaskCommand,
  CreateFollowUpTaskCommand,
  FollowUpOverride,
  FollowUpSuggestion,
  OverrideFollowUpCommand,
  SuggestFollowUpCommand,
} from './api';
export { followUpKeys, followUpText } from './messages';
export type { FollowUpMessageKey } from './messages';
export { routes } from './routes';
