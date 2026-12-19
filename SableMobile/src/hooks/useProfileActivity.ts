import {useCallback, useState} from 'react';
import {useFocusEffect} from '@react-navigation/native';

import {
  emptyProfileActivitySummary,
  ProfileActivitySummary,
} from '../domain/activity/profileActivity';
import {getProfileActivitySummary} from '../storage/profileActivityRepository';
import {PreferenceEffectiveness} from '../domain/sequence/sequence.types';
import {api} from '../services/backendApi';

export function useProfileActivity() {
  const [summary, setSummary] = useState<ProfileActivitySummary>(() =>
    emptyProfileActivitySummary(),
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [preferenceEffectiveness, setPreferenceEffectiveness] = useState<
    PreferenceEffectiveness[]
  >([]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setSummary(await getProfileActivitySummary());
      setError(false);
      try {
        setPreferenceEffectiveness(await api.sablePreferenceEffectiveness());
      } catch {
        setPreferenceEffectiveness([]);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload().catch(() => {});
    }, [reload]),
  );

  return {summary, preferenceEffectiveness, loading, error, reload};
}
