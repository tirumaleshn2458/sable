import {normalizeSequenceRequest} from '../domain/sequence/normalizeSequenceRequest';
import {GenerateSequenceRequest} from '../domain/sequence/sequence.types';

const request = (): GenerateSequenceRequest => ({
  clientRequestId: 'request-12345678',
  crisisTypeId: 'miss_them',
  painText: 'A memory came up.',
  locationId: 'home',
  socialSettingId: 'alone',
  privacy: 'private',
  transportState: 'none',
  confirmedAffordanceIds: [],
  runtimeFactIds: [],
  compiledProfile: {
    version: 1,
    backgroundContext: [],
    optionalPreferences: [],
    hardLimits: [],
    selectedPositivePreferences: [],
    selectedContext: [],
    selectedExclusionIds: [],
    personalWritingAuthorizationIds: [],
    personalWritingBlocked: false,
    responsibilityWritingAllowed: true,
    preferredWritingSurface: 'none',
    preferredDuration: {minimumSeconds: 0, maximumSeconds: 1200},
  },
  boundedHistory: {
    recentTasks: [],
    recentActionIds: [],
    recentMechanismIds: [],
    recentTaskFamilyIds: [],
    recentSequenceSignatures: [],
    dislikedActionIds: [],
  },
});

describe('normalizeSequenceRequest', () => {
  it('bounds persisted arrays before sending them to FastAPI', () => {
    const value = request();
    value.boundedHistory.dislikedActionIds = Array.from(
      {length: 240},
      (_, index) => `action-${index}`,
    );
    value.compiledProfile.optionalPreferences = Array.from(
      {length: 130},
      (_, index) => `The user prefers option ${index}.`,
    );

    const normalized = normalizeSequenceRequest(value);

    expect(normalized.boundedHistory.dislikedActionIds).toHaveLength(200);
    expect(normalized.compiledProfile.optionalPreferences).toHaveLength(100);
  });

  it('repairs missing legacy profile and history values', () => {
    const value = request() as unknown as Record<string, unknown>;
    value.compiledProfile = {version: 1};
    value.boundedHistory = {};

    const normalized = normalizeSequenceRequest(
      value as unknown as GenerateSequenceRequest,
    );

    expect(normalized.compiledProfile.preferredWritingSurface).toBe('none');
    expect(normalized.compiledProfile.preferredDuration).toEqual({
      minimumSeconds: 0,
      maximumSeconds: 1200,
    });
    expect(normalized.boundedHistory.dislikedActionIds).toEqual([]);
    expect(normalized.boundedHistory.recentTasks).toEqual([]);
    expect(normalized.compiledProfile.selectedPositivePreferences).toEqual([]);
    expect(normalized.compiledProfile.selectedContext).toEqual([]);
  });

  it('sends only selected stable preference and context variables', () => {
    const value = request();
    value.compiledProfile.selectedPositivePreferences = [
      {id: 'music_familiar', meaning: 'Familiar music helps.'},
    ];
    value.compiledProfile.selectedContext = [
      {id: 'daily_role:studying', meaning: 'The user studies.'},
    ];
    value.compiledProfile.selectedExclusionIds = ['calls_all'];

    const normalized = normalizeSequenceRequest(value);

    expect(normalized.compiledProfile.selectedPositivePreferences).toEqual([
      {id: 'music_familiar', meaning: 'Familiar music helps.'},
    ]);
    expect(JSON.stringify(normalized)).not.toContain('🎵');
    expect(JSON.stringify(normalized)).not.toContain('unselected_preference');
  });

  it('bounds and preserves model follow-up context', () => {
    const value = request();
    value.followUpContext = `  ${'next section '.repeat(20)}  `;

    const normalized = normalizeSequenceRequest(value);

    expect(normalized.followUpContext?.length).toBe(120);
    expect(normalized.followUpContext?.startsWith('next section')).toBe(true);
  });
});
