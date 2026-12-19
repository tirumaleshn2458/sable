import {
  QuestionnaireAnswer,
  QuestionnaireQuestion,
} from './questionnaire.types';

export const toggleQuestionOption = (
  question: QuestionnaireQuestion,
  answer: QuestionnaireAnswer,
  optionId: string,
): QuestionnaireAnswer => {
  const selected = answer.selectedOptionIds.includes(optionId);
  const selectedOptionIds =
    question.mode === 'single'
      ? selected
        ? []
        : [optionId]
      : selected
        ? answer.selectedOptionIds.filter(id => id !== optionId)
        : [...answer.selectedOptionIds, optionId];
  const allowedFollowUps = new Set(
    question.options
      .filter(item => selectedOptionIds.includes(item.id))
      .flatMap(item => item.followUp?.optionIds ?? []),
  );
  return {
    ...answer,
    selectedOptionIds,
    selectedFollowUpIds: answer.selectedFollowUpIds.filter(id =>
      allowedFollowUps.has(id),
    ),
    otherText: selectedOptionIds.some(id => id.endsWith(':other'))
      ? answer.otherText
      : undefined,
  };
};

export const toggleFollowUpOption = (
  answer: QuestionnaireAnswer,
  optionId: string,
): QuestionnaireAnswer => ({
  ...answer,
  selectedFollowUpIds: answer.selectedFollowUpIds.includes(optionId)
    ? answer.selectedFollowUpIds.filter(id => id !== optionId)
    : [...answer.selectedFollowUpIds, optionId],
});
