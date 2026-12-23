// Turns database error codes into messages a student can act on.
export function friendlyError(err: unknown): string {
  const msg = String((err as any)?.message ?? err ?? '');
  if (msg.includes('content_blocked')) return 'That post contains language that isn\'t allowed here. Please edit it and try again.';
  if (msg.includes('muted_until')) {
    const until = msg.split('muted_until:')[1];
    const when = until ? new Date(until).toLocaleString() : 'later';
    return `You've been muted by a moderator and can post again after ${when}.`;
  }
  if (msg.includes('banned')) return 'This account has been banned.';
  if (msg.includes('finish_profile_first')) return 'Finish setting up your profile first.';
  if (msg.includes('anonymous_limit')) return 'You can post up to 3 anonymous suggestions a day.';
  if (msg.includes('anonymous_off')) return 'Anonymous suggestions are turned off at your school.';
  if (msg.includes('class_year_locked')) return 'Your class year is locked. Ask an ambassador if it\'s wrong.';
  if (msg.includes('cannot_post_here')) return 'Only members can post here. Join the page first, or ask a leader.';
  if (msg.includes('page_exists')) return 'A page with that name already exists. Search for it and join it instead.';
  if (msg.includes('too_many_pages_today')) return 'You can add up to 5 pages a day.';
  if (msg.includes('too_many_honors')) return 'You can list up to 30 awards.';
  if (msg.includes('final_needs_score')) return 'Enter both scores for a final result.';
  if (msg.includes('already_leader')) return 'You already lead this page.';
  if (msg.includes('cannot_merge')) return 'Those pages can\'t be merged. They must be the same kind at the same school.';
  if (msg.includes('own_content')) return 'This is about you, so another moderator or the owner has to decide.';
  if (msg.includes('last_leader')) return 'You are the only one running this page. Hand it over first, or make someone else a leader.';
  if (msg.includes('not_a_member')) return 'They need to join the page first.';
  if (msg.includes('game_not_started')) return "This game hasn't started yet, so it can't be live or final.";
  if (msg.includes('not_a_team')) return "This team page isn't available, so its games can't be changed.";
  if (msg.includes('under_review')) return "This post is being reviewed by a moderator, so it can't be edited right now.";
  if (msg.includes('bad_pinned_post')) return 'You can only pin your own posts from the school feed.';
  if (msg.includes('bad_image_path')) return 'That photo couldn\'t be used. Pick it again.';
  if (msg.includes('bad_image')) return 'That image couldn\'t be used. Upload it again.';
  if (msg.includes('profiles_handle_per_school') || (msg.includes('duplicate') && msg.includes('handle'))) return 'That @handle is taken. Try another.';
  if (msg.includes('profiles_handle_check')) return 'Handles use 3 to 20 lowercase letters, numbers or underscores.';
  if (msg.includes('rate_limited')) return 'You\'re doing that a lot. Take a short break and try again.';
  if (msg.includes('not_in_class')) return 'Only students in this class year can be named.';
  if (msg.includes('not_a_club')) return 'Schedules are for club pages. Teams add games instead.';
  if (msg.includes('handle_unavailable')) return 'Couldn\'t make a handle from that name. Pick one yourself.';
  if (msg.includes('accept_request_first')) return 'Accept the message request to reply.';
  if (msg.includes('cannot_message')) return 'You can\'t message this person.';
  if (msg.includes('empty_message')) return 'Type a message or add a photo first.';
  if (msg.includes('slow_down')) return 'You\'re sending messages too fast. Wait a moment.';
  if (msg.includes('file_too_big')) return 'Files can be up to 10 MB.';
  if (msg.includes('bad_member_count')) return 'Pick at least one person, and no more than 49.';
  if (msg.includes('chat_full')) return 'Group chats can have up to 50 people.';
  if (msg.includes('too_many_listings_today')) return 'You can post up to 15 listings a day.';
  if (msg.includes('event_full')) return 'This event is full.';
  if (msg.includes('event_over')) return 'This event has already happened or was canceled.';
  if (msg.includes('bad_media_path')) return 'That file couldn\'t be used. Add it again.';
  if (msg.includes('wrong_school') || msg.includes('not_found')) return 'That content isn\'t available.';
  if (msg.includes('not_allowed')) return 'You don\'t have permission to do that.';
  if (msg.includes('signup_rejected')) return 'That email can\'t be used to join.';
  if (msg.includes('invalid input syntax')) return 'That link isn\'t right, or what it points to is gone.';
  if (msg.includes('Token has expired') || msg.includes('otp_expired') || msg.includes('invalid')) return 'That code is wrong or has expired. Request a new one.';
  if (msg.includes('rate limit') || msg.includes('over_email_send_rate_limit')) return 'Too many tries. Wait a minute and try again.';
  if (msg.includes('Network request failed') || msg.includes('Failed to fetch') || msg.includes('Load failed')) return 'No connection. Check your internet and try again.';
  if (/timeout|timed out|aborted/i.test(msg)) return 'That took too long. Check your internet and try again.';
  if (/JWT|session/i.test(msg)) return 'Your sign-in ran out. Sign out and back in.';
  // Anything else is written for developers, so keep it out of sight and in the log.
  if (msg) console.warn('Unexpected error:', msg);
  return 'Something went wrong. Please try again.';
}
