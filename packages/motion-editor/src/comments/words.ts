export const WHOLE_ANIMATION = 'The whole animation';
export const YOU = 'You';
export const COMMENTS_HINT = 'Click the picture to comment on that moment. R marks a stretch, Enter comments on it.';
export const RANGE_TOO_SHORT = 'That stretch is too short to comment on, so the comment is on this moment.';
export const rangeFrom = (time: string): string => `Stretch from ${time}: Enter to comment on it`;
export const LEAVE_COMMENT_MODE = 'Leave comment mode';
export const MARK_STRETCH = 'Mark the start of a stretch to comment on';
export const COMMENT_HERE = 'Comment on this moment (or the marked stretch)';
export const TOGGLE_COMMENT_MODE = 'Comment mode';
export const COMMENTS_ON_TIMELINE = 'Comments';
export const commentNumberAt = (number: number, time: string, scene: string, resolved: boolean, drawn = false): string =>
  `Comment ${number} at ${time}${scene.trim() === '' ? '' : `, ${scene}`}${drawn ? ', with a drawing' : ''}${resolved ? ', resolved' : ''}`;
export const commentOnStretch = (number: number, start: string, end: string, resolved: boolean): string =>
  `Comment ${number} on ${start}–${end}${resolved ? ', resolved' : ''}`;
export const plusCount = (count: number): string => `+${count}`;
export const moreCommentsNear = (count: number, time: string): string => (count === 1 ? `+1 comment near ${time}` : `+${count} comments near ${time}`);
export const firstCommentsNear = (time: string): string => `Back to the first comments near ${time}`;
export const INK_ROOM_FULL = 'This comment has no room for more marks. Send it, then draw the rest on a new one.';
export const INK_TAKE_BACK = 'Take back the last mark';
export const INK_DROP = 'Drop the drawing';
export const commentPictureAt = (time: string): string => `Comment on the picture at ${time}`;
export const COMMENT_PICTURE_NOW = 'Comment on the picture at the current moment';
export const commentPictureFrom = (start: string, end: string): string => `Comment on the picture from ${start} to ${end}`;
export const MARKED_HELP = 'Return comments on this stretch of time; Left and Right arrow move its end; Escape or R goes back to one moment';
export const MARKED_HELP_NO_ESCAPE = 'Return comments on this stretch of time; Left and Right arrow move its end; R goes back to one moment';
export const RETURN_OR_SPACE = 'Return or Space comments here';
export const ARROWS_CHANGE_MOMENT = 'Left and Right arrow change the moment';
export const R_MARKS_STRETCH = 'R marks the start of a stretch of time';
