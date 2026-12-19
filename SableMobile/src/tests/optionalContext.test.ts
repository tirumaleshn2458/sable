import {contextGroups} from '../domain/intervention/optionalContext';

describe('mobile optional context contract',()=>{
  it('matches every context group supported by the web and backend flow',()=>{
    expect(contextGroups.map(group=>group.key)).toEqual([
      'location','current_position','social_context',
    ]);
    expect(contextGroups.find(group=>group.key==='current_position')?.choices.map(choice=>choice.value)).toContain('driving');
    expect(contextGroups.flatMap(group=>group.choices.map(choice=>choice.label))).toEqual(
      expect.arrayContaining(['🏠 Home','🛏️ Bed','👥 Around people']),
    );
  });
});
