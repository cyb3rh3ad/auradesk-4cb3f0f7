// Who a help request goes to: everyone the person is connected with, one team, or chosen people.
// The database enforces the same rules; this shapes what is saved and what the form says.

export type HelpAudience = 'everyone' | 'team' | 'people';

/** The most people one request can be sent to (the database refuses more). */
export const MAX_HELP_RECIPIENTS = 20;

/** Why the request cannot be sent yet, or null when it can. */
export function helpAudienceProblem(audience: HelpAudience, teamId: string, peopleIds: string[]): string | null {
  if (audience === 'team' && !teamId) return 'Choose the team to ask.';
  if (audience === 'people' && peopleIds.length === 0) return 'Choose at least one person to ask.';
  if (audience === 'people' && peopleIds.length > MAX_HELP_RECIPIENTS) {
    return `Choose up to ${MAX_HELP_RECIPIENTS} people.`;
  }
  return null;
}

/** What is saved with the request: a team, or chosen people, never both. */
export function helpTarget(audience: HelpAudience, teamId: string, peopleIds: string[]) {
  return {
    team_id: audience === 'team' ? teamId : null,
    recipient_ids: audience === 'people' ? [...new Set(peopleIds)] : [],
  };
}

/** The confirmation shown after sending. */
export function helpSentText(audience: HelpAudience, teamName: string | undefined, peopleCount: number): string {
  const who =
    audience === 'team'
      ? teamName || 'Your team'
      : audience === 'people'
        ? peopleCount === 1 ? 'The person you chose' : `The ${peopleCount} people you chose`
        : 'Your friends and teammates';
  return `${who} ${audience === 'people' && peopleCount === 1 ? 'has' : 'have'} been asked. The first to accept will call you here.`;
}
