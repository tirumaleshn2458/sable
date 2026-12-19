const LOCATION_LABELS: Record<string, string> = {
  home: 'Home',
  work: 'Work',
  campus: 'Campus',
  store: 'Store',
  cafe: 'Cafe',
  gym: 'Gym',
  bus: 'Bus',
  train: 'Train',
  car_passenger: 'Car passenger',
  outside: 'Outside',
  other: 'Other location',
};

const SOCIAL_LABELS: Record<string, string> = {
  alone: 'Alone',
  friend: 'With a friend',
  family: 'With family',
  coworkers: 'With coworkers',
  classmates: 'With classmates',
  people_nearby: 'People nearby',
  other: 'With someone',
};

const RESPONSIBILITY_LABELS: Record<string, string> = {
  work: 'Work',
  study: 'Study',
  studying: 'Study',
  travel: 'Travel',
  travel_continuation: 'Travel',
  shopping: 'Shopping',
  exercise: 'Exercise',
  workout: 'Exercise',
  household_task: 'Household task',
  personal_task: 'Personal task',
  report_or_assignment: 'Report or assignment',
  work_document: 'Work document',
  shift_or_job_duty: 'Work duty',
  appointment_preparation: 'Appointment preparation',
  other: 'Other responsibility',
  other_responsibility: 'Other responsibility',
};

const stringValue = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

const recordValue = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

export function selectedAdditionalContextLabels(
  context: Record<string, unknown>,
): string[] {
  const labels: string[] = [];
  const locationId = stringValue(context.location_id);
  if (locationId === 'other') {
    labels.push(
      stringValue(context.custom_location_label) ?? LOCATION_LABELS.other,
    );
  } else if (locationId && LOCATION_LABELS[locationId]) {
    labels.push(LOCATION_LABELS[locationId]);
  }

  const socialId = stringValue(context.social_setting_id);
  if (socialId && SOCIAL_LABELS[socialId]) {
    labels.push(SOCIAL_LABELS[socialId]);
  }

  const privacy = stringValue(context.privacy);
  if (privacy === 'private') labels.push('Private');
  if (privacy === 'public') labels.push('Public');

  const responsibilitySelectionId = stringValue(
    context.responsibility_selection_id,
  );
  if (responsibilitySelectionId === 'none') {
    labels.push('Nothing');
    return [...new Set(labels)];
  }

  const responsibility = recordValue(context.next_responsibility);
  if (responsibility) {
    const responsibilityId =
      stringValue(responsibility.source_id) ??
      stringValue(responsibility.responsibility_type) ??
      stringValue(responsibility.id);
    const responsibilityLabel = responsibilityId
      ? RESPONSIBILITY_LABELS[responsibilityId]
      : undefined;
    const detail =
      stringValue(responsibility.actionable_part) ??
      stringValue(responsibility.label);
    if (responsibilityLabel) {
      labels.push(detail ? `${responsibilityLabel}: ${detail}` : responsibilityLabel);
    }
  }

  return [...new Set(labels)];
}
