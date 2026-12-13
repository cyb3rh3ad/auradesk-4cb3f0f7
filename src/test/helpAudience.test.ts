import { describe, it, expect } from 'vitest';
import { helpAudienceProblem, helpTarget, helpSentText, MAX_HELP_RECIPIENTS } from '@/lib/helpAudience';

describe('who a help request goes to', () => {
  it('a team request goes to that team only', () => {
    expect(helpTarget('team', 't1', ['a'])).toEqual({ team_id: 't1', recipient_ids: [] });
  });

  it('a request to chosen people goes to them only, each once', () => {
    expect(helpTarget('people', 't1', ['a', 'b', 'a'])).toEqual({ team_id: null, recipient_ids: ['a', 'b'] });
  });

  it('a request to everyone names no team and no people', () => {
    expect(helpTarget('everyone', 't1', ['a'])).toEqual({ team_id: null, recipient_ids: [] });
  });

  it('needs a team or at least one person before sending', () => {
    expect(helpAudienceProblem('team', '', [])).toMatch(/team/);
    expect(helpAudienceProblem('people', '', [])).toMatch(/at least one person/);
    expect(helpAudienceProblem('people', '', ['a'])).toBeNull();
    expect(helpAudienceProblem('everyone', '', [])).toBeNull();
  });

  it(`allows up to ${MAX_HELP_RECIPIENTS} people`, () => {
    const ids = Array.from({ length: MAX_HELP_RECIPIENTS + 1 }, (_, i) => `p${i}`);
    expect(helpAudienceProblem('people', '', ids.slice(0, MAX_HELP_RECIPIENTS))).toBeNull();
    expect(helpAudienceProblem('people', '', ids)).toMatch(/up to 20/);
  });

  it('says who was asked', () => {
    expect(helpSentText('team', 'Design', 0)).toMatch(/^Design have been asked/);
    expect(helpSentText('people', undefined, 1)).toMatch(/^The person you chose has been asked/);
    expect(helpSentText('people', undefined, 3)).toMatch(/^The 3 people you chose have/);
  });
});
