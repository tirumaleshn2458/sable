import rulesFile from '../../data/crisis-rules.json';
import {LocalCrisisResult} from './crisis.types';
import {normalizeText} from './normalizeText';

const phrasePattern = (phrase: string) => new RegExp(`(?:^|\\s)${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\ /g, '\\s+')}(?:$|\\s)`);

export function localCrisisCheck(text: string): LocalCrisisResult {
  const normalized = normalizeText(text);
  const matchedRuleIds = rulesFile.rules
    .filter(rule => rule.phrases.some(phrase => phrasePattern(normalizeText(phrase)).test(normalized)))
    .map(rule => rule.id);
  return {concern: matchedRuleIds.length > 0, matchedRuleIds};
}
