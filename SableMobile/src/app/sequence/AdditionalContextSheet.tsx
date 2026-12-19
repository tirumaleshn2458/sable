import React, {useState} from 'react';
import {StyleSheet, View} from 'react-native';

import {
  Body,
  DisclosureCard,
  Input,
  Label,
  PillChoice,
} from '../../components/primitives';
import {
  AdditionalContext,
  AdditionalContextCustomValues,
  AdditionalContextQuestionId,
} from '../../domain/context/additionalContext.types';
import {
  selectLocation,
  selectNextResponsibility,
  selectTaskPrivacy,
  setAdditionalContextCustomValue,
  togglePersonAround,
} from '../../domain/context/additionalContextSelection';
import {
  ADDITIONAL_CONTEXT_TITLES,
  resolveAdditionalContextOptions,
  ResolvedOption,
} from '../../domain/context/resolveAdditionalContextOptions';
import {PreferenceProfile} from '../../domain/profile/preferenceProfile.types';
import {
  additionalContextAnswered,
  AnalyticsEvent,
  analyticsEvent,
} from '../../domain/analytics/analyticsEvents';
import {colors, spacing} from '../../theme';

/**
 * Additional Context sheet.
 *
 * Visually secondary and collapsed by default, expands on tap, shows one
 * question at a time, and keeps its answers when collapsed again. It is never
 * required and never replaces what the user typed.
 */

type Props = {
  profile: PreferenceProfile | null;
  context: AdditionalContext;
  onChange: (context: AdditionalContext) => void;
  onTrack?: (event: AnalyticsEvent) => void;
};

export function AdditionalContextSheet({
  profile,
  context,
  onChange,
  onTrack,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const options = resolveAdditionalContextOptions(profile);

  const track = (id: string, selected: string[]) =>
    onTrack?.(additionalContextAnswered(id, selected));

  const setCustom = (
    key: keyof AdditionalContextCustomValues,
    text: string,
  ) => onChange(setAdditionalContextCustomValue(context, key, text));

  return (
    <DisclosureCard
      label="Additional context"
      emoji="🧭"
      compact
      collapsedHeight={72}
      expanded={expanded}
      onToggle={() => {
        const next = !expanded;
        setExpanded(next);
        if (next) onTrack?.(analyticsEvent('additional_context_opened'));
      }}
    >
      <Body muted>
        Optional. It helps Sable make the tasks practical for where you are
        right now.
      </Body>
      {expanded ? (
        <View style={styles.questions}>
          <ContextQuestion questionId="current_location">
            <OptionRow
              options={options.location}
              isSelected={id => context.location === id}
              multiple={false}
              onPress={id => {
                const next = selectLocation(context, id as never);
                onChange(next);
                track('current_location', next.location ? [next.location] : []);
              }}
            />
            {context.location === 'other' ? (
              <OtherField
                value={context.customValues?.locationOther ?? ''}
                placeholder="Where are you?"
                onChangeText={text => setCustom('locationOther', text)}
              />
            ) : null}
          </ContextQuestion>

          <ContextQuestion questionId="people_around">
            <OptionRow
              options={options.peopleAround}
              isSelected={id => context.peopleAround.includes(id as never)}
              multiple
              onPress={id => {
                const next = togglePersonAround(context, id as never);
                onChange(next);
                track('people_around', next.peopleAround);
              }}
            />
            {context.peopleAround.includes('other') ? (
              <OtherField
                value={context.customValues?.peopleOther ?? ''}
                placeholder="Who is with you?"
                onChangeText={text => setCustom('peopleOther', text)}
              />
            ) : null}
          </ContextQuestion>

          <ContextQuestion questionId="next_responsibility">
            <OptionRow
              options={options.nextResponsibility}
              isSelected={id => context.nextResponsibility === id}
              multiple={false}
              onPress={id => {
                const next = selectNextResponsibility(context, id as never);
                onChange(next);
                track(
                  'next_responsibility',
                  next.nextResponsibility ? [next.nextResponsibility] : [],
                );
              }}
            />
            {context.nextResponsibility === 'other' ? (
              <OtherField
                value={context.customValues?.responsibilityOther ?? ''}
                placeholder="What do you need to get back to?"
                onChangeText={text => setCustom('responsibilityOther', text)}
              />
            ) : null}
          </ContextQuestion>

          {/* Skipped entirely when a persistent limit already answers it. */}
          {options.taskPrivacy.skipped ? null : (
            <ContextQuestion questionId="task_privacy">
              <OptionRow
                options={options.taskPrivacy.options}
                isSelected={id => context.taskMustBePrivate === (id === 'private')}
                multiple={false}
                onPress={id => {
                  const next = selectTaskPrivacy(context, id as never, profile);
                  onChange(next);
                  track('task_privacy', [
                    next.taskMustBePrivate ? 'private' : 'visible',
                  ]);
                }}
              />
            </ContextQuestion>
          )}
        </View>
      ) : null}
    </DisclosureCard>
  );
}

function ContextQuestion({
  questionId,
  children,
}: React.PropsWithChildren<{questionId: AdditionalContextQuestionId}>) {
  const {emoji, title} = ADDITIONAL_CONTEXT_TITLES[questionId];
  return (
    <View style={styles.question}>
      <Label emoji={emoji}>{title}</Label>
      {children}
    </View>
  );
}

function OptionRow({
  options,
  isSelected,
  multiple,
  onPress,
}: {
  options: ResolvedOption[];
  isSelected: (id: string) => boolean;
  multiple: boolean;
  onPress: (id: string) => void;
}) {
  return (
    <View style={styles.options}>
      {options.map(option => (
        <PillChoice
          key={option.id}
          selected={isSelected(option.id)}
          label={option.label}
          emoji={option.emoji}
          multiple={multiple}
          onPress={() => onPress(option.id)}
        />
      ))}
    </View>
  );
}

function OtherField({
  value,
  placeholder,
  onChangeText,
}: {
  value: string;
  placeholder: string;
  onChangeText: (text: string) => void;
}) {
  return (
    <View style={styles.other}>
      <Input
        maxLength={80}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
      />
      <Body muted>This stays on your device.</Body>
    </View>
  );
}

const styles = StyleSheet.create({
  questions: {marginTop: spacing.sm},
  question: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  options: {flexDirection: 'row', flexWrap: 'wrap', gap: 9, marginTop: spacing.sm},
  other: {marginTop: spacing.sm},
});
