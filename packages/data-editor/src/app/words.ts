/** The words of the page's chrome: toolbar, side panels, notices and the empty page. */

export const SOURCES_PANEL_NAME = 'Sources';
export const DESIGN_PANEL_NAME = 'Design';
export const HISTORY_PANEL_NAME = 'History';

export const SOURCES_TIP = 'Sources: see where numbers come from';
/** The Sources tooltip with the count: "Sources (12): see where numbers come from". */
export const countedSourcesTip = (count: number): string => (count > 0 ? `${countedSourcesName(count)}: see where numbers come from` : SOURCES_TIP);
export const HIDE_SOURCES_TIP = 'Hide sources';
export const SOURCES_DISABLED_BY_COMMENTS = 'Turn off comments to see Sources';
export const DESIGN_DISABLED_BY_COMMENTS = 'Turn off comments to see Design';
export const DESIGN_DISABLED_BY_EDITING = 'Finish editing to see Design';
export const HISTORY_DISABLED_BY_COMMENTS = 'Turn off comments to see History';

export const SOURCES_OPEN_MESSAGE = 'Sources open. Click a number or a chart to see its source.';
export const SOURCES_CLOSED_MESSAGE = 'Sources closed.';
export const DESIGN_OPEN_MESSAGE = 'Design open.';
export const DESIGN_CLOSED_MESSAGE = 'Design closed.';
export const HISTORY_OPEN_MESSAGE = 'History open.';
export const HISTORY_CLOSED_MESSAGE = 'History closed.';
export const VERSION_SHOWN_MESSAGE = 'Showing an earlier version with today’s data.';
export const LATEST_SHOWN_MESSAGE = 'Back on the latest version.';
export const showingSourceMessage = (name: string): string => `Showing ${name} in Sources.`;
export const sourceStopDescription = (source: string): string => `${source}. Press Enter to see it in Sources.`;

export const REFRESH_LABEL = 'Refresh';
export const REFRESH_TIP = 'Run every live query again.';
export const REFRESHING_LABEL = 'Refreshing…';
export const LOADING_DATA_LABEL = 'Loading data…';
export const STALE_NUMBERS_TIP = 'Some saved numbers are stale.';

export const READ_ONLY_LABEL = 'Read-only';
export const SAVING_LABEL = 'Saving…';
export const UNSAVED_EDITS_LABEL = 'Unsaved edits';
export const SAVED_AUTOMATICALLY_LABEL = 'Saved automatically';
export const AUTO_SAVE_TIP = 'Every change saves automatically';
export const SYNCING_LABEL = 'Syncing…';
export const SYNC_FAILED_LABEL = 'Couldn’t sync — click to retry';
export const SYNCED_LABEL = 'All changes synced';
export const SAVE_FAILED_LABEL = 'Couldn’t save';
export const LOADING_LATEST_LABEL = 'Loading the latest content…';

export const DRAFT_SHOWN_TEXT = 'Draft. Only people who can edit can see it until you save.';
export const NEW_DRAFT_UNSTARTED_TEXT = 'Your new draft hasn’t started. Cancel to go back.';
export const DRAFT_UNSTARTED_TEXT = 'Your draft hasn’t started. Cancel to start over.';
export const SAVED_SHOWN_TEXT = 'Showing the saved artifact. Press Redo to see the draft again.';

export const EMPTY_DASHBOARD_TEXT = 'Nothing here yet';
export const CHOOSE_FORMAT_TEXT = 'Choose a format.';
export const IMPORT_FILE_LABEL = 'Import a file';
export const IMPORT_FILE_HINT = 'CSV, Excel, or JSON';
export const STORING_FILE_LABEL = 'Importing…';
export const FILE_NOT_STORED_LABEL = 'Not imported';
export const removeFileLabel = (name: string): string => `Remove ${name}`;
export const BUILD_LABEL = 'Build';
export const BUILDING_LABEL = 'Sending…';
/** Under Build: what it sends. */
export const buildHint = (files: number): string =>
  files === 0 ? 'Sends your agent the format. It asks where the numbers come from.' : `Sends your agent the format and ${files === 1 ? 'the file' : `the ${files} files`}.`;
export const sentToAgentText = (agent: string): string => `Sent to ${agent || 'the agent'}`;
export const WAITING_FOR_AGENT_TEXT = 'Waiting for an agent';
export const WAITING_FOR_AGENT_NOTE =
  'An agent gets this request when it takes this dashboard over. To hand it to one now, open Ask Agent at the top: pick a session, or copy the prompt there into your agent.';
export const nextTurnNote = (agent: string): string => `${agent || 'The agent'} gets it on its next turn. If it is idle, send it a message there to start one.`;
export const STAGED_TEXT = 'In your agent’s chat';
export const STAGED_NOTE = 'The request is in your agent’s message box: send it there to start.';
export const unreadableImportMessage = (names: readonly string[]): string =>
  `${names.join(', ')} ${names.length === 1 ? 'isn’t' : 'aren’t'} CSV, Excel, or JSON.`;
export const largeImportMessage = (name: string, limit: number): string => `${name} is larger than ${Math.floor(limit / (1024 * 1024))} MB.`;
export const importFailedMessage = (name: string): string => `Couldn’t import ${name}.`;
export const MAKING_PAGE_TEXT = 'Making your page…';
export const USUALLY_A_FEW_MINUTES_TEXT = 'Usually a few minutes';
export const TAKING_LONGER_TEXT = 'Taking longer than usual';
export const WORKING_TIPS = {
  select: 'Select any text to ask the agent about it.',
  sources: 'Open Sources to see where a number comes from.',
  change: 'Ask the agent to change anything on the page.',
} as const;

export const OPEN_FAILED_TITLE = 'This dashboard could not open';
export const OPENING_LABEL = 'Opening the dashboard';
export const CLOSE_PANEL_LABEL = 'Close';
export const RESIZE_PANEL_LABEL = 'Resize the panel';
export const RESIZE_SHEET_LABEL = 'Resize sheet';
export const COMMENTS_HINT = 'Turn on commenting and click the page.';

/** "one source needs attention" / "3 sources need attention". */
export function formatAttentionCount(n: number): string {
  return n === 1 ? 'one source needs attention' : `${n.toLocaleString()} sources need attention`;
}

/** "Sources (12)": the Sources button's name once there are sources, with the real count. */
export function countedSourcesName(count: number): string {
  return count > 0 ? `${SOURCES_PANEL_NAME} (${count})` : SOURCES_PANEL_NAME;
}

/** The count the Sources button's badge shows: "99+" past 99. */
export function formatSourcesBadge(count: number): string {
  return count > 99 ? '99+' : String(count);
}

/** "{tip} ({note})". */
export function withNote(tip: string, note: string | null): string {
  return note === null ? tip : `${tip} (${note})`;
}
