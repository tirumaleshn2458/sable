import {QUESTIONNAIRE_QUESTIONS} from '../domain/questionnaire/questionnaireConfig';
import {
  toggleFollowUpOption,
  toggleQuestionOption,
} from '../domain/questionnaire/questionnaireSelection';

const empty = {selectedOptionIds: [], selectedFollowUpIds: []};

test('multi-select preferences can be selected, unselected, and fully cleared', () => {
  const question = QUESTIONNAIRE_QUESTIONS.find(
    item => item.id === 'natural_activities',
  )!;
  const walking = 'natural_activities:walking';
  const music = 'natural_activities:music';
  const withWalking = toggleQuestionOption(question, empty, walking);
  const withBoth = toggleQuestionOption(question, withWalking, music);
  expect(withBoth.selectedOptionIds).toEqual([walking, music]);
  const withoutWalking = toggleQuestionOption(question, withBoth, walking);
  const cleared = toggleQuestionOption(question, withoutWalking, music);
  expect(cleared.selectedOptionIds).toEqual([]);
});

test('optional single-choice preferences can also be unselected', () => {
  const question = QUESTIONNAIRE_QUESTIONS.find(
    item => item.id === 'task_length',
  )!;
  const id = 'task_length:five_minutes';
  const selected = toggleQuestionOption(question, empty, id);
  expect(toggleQuestionOption(question, selected, id).selectedOptionIds).toEqual(
    [],
  );
});

test('follow-up pills are independent multi-select values', () => {
  const first = toggleFollowUpOption(
    empty,
    'natural_activities:music:listening',
  );
  const second = toggleFollowUpOption(
    first,
    'natural_activities:music:familiar_music',
  );
  expect(second.selectedFollowUpIds).toHaveLength(2);
  expect(
    toggleFollowUpOption(second, 'natural_activities:music:listening')
      .selectedFollowUpIds,
  ).toEqual(['natural_activities:music:familiar_music']);
});
