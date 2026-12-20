import type { SuggestionStatus } from './types';

import { colors, themed } from '@/constants/theme';

export const STATUS: Record<SuggestionStatus, { label: string; color: string }> = themed(() => ({
  open: { label: 'Open', color: colors.primary },
  taken: { label: 'Taken to administration', color: colors.warning },
  responded: { label: 'Administration responded', color: colors.warning },
  done: { label: 'Done', color: colors.success },
  declined: { label: 'Declined', color: colors.muted },
}));

export const SUGGESTION_SELECT = '*, author:profiles!suggestions_author_id_fkey(id, display_name, avatar_path)';
