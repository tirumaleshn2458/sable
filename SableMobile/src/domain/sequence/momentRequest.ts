import {
  GenerateSequenceRequest,
  ResponsibilityType,
} from './sequence.types';

export const SABLE_MOMENTS = [
  ['miss_them', 'I miss them'],
  ['want_to_contact', 'I want to text them'],
  ['saw_something', 'I saw something'],
  ['reminded', 'Something reminded me of them'],
  ['other', 'Something else'],
] as const;

export const canContinueMoment = (crisisTypeId: string, painText: string) =>
  crisisTypeId.length > 0 &&
  (crisisTypeId !== 'other' || painText.trim().length > 0);

export const effectivePainText = (
  crisisLabel: string,
  painText: string,
) => (painText.trim().length > 0 ? painText : crisisLabel.trim());

export const isKnownDriving = (
  painText: string | null,
  locationId: string | null,
) =>
  locationId === 'driving' ||
  locationId === 'driver' ||
  /\b(i am|i'm|currently) driving\b|\bbehind the wheel\b/i.test(
    painText ?? '',
  );

export const bindResponsibility = (
  responsibilityId: string,
  responsibilityLabel: string,
): GenerateSequenceRequest['nextResponsibility'] => {
  if (!responsibilityId || responsibilityId === 'none') {
    return undefined;
  }
  const type = (
    responsibilityId === 'other' ? 'other_responsibility' : responsibilityId
  ) as ResponsibilityType;
  return {
    type,
    description: responsibilityLabel.trim() || null,
  };
};
