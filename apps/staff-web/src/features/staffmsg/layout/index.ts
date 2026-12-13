/**
 * Public surface of the shared responsive messaging layout.
 *
 * One controlled wrapper serves both panels: {@link StaffMessageLayout}
 * decides pane visibility from the resolved breakpoint while callers own
 * selection state. The duplicate wrappers and their pure helpers were
 * removed once both panels adopted it (#1946, #1950): a single surface
 * cannot drift between three subtly different pane behaviours.
 */

export { StaffMessageLayout } from './StaffMessageLayout';
export type { StaffMessageLayoutProps } from './StaffMessageLayout';
export {
  layoutKeys,
  layoutMessages,
  layoutText,
  layoutMessages as staffMessageLayoutMessages,
  layoutText as staffMessageLayoutText,
} from './labels';
export type { LayoutMessageKey, LayoutMessageKey as StaffMessageLayoutMessageKey } from './labels';
