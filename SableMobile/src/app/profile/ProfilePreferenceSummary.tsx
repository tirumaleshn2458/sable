import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';

import {
  Body,
  Button,
  EmojiText,
  Screen,
  ScreenHeader,
  Title,
} from '../../components/primitives';
import {PreferenceProfile} from '../../domain/profile/preferenceProfile.types';
import {
  buildProfileSummary,
  ProfileSummarySection,
} from '../../domain/profile/profileSummary';
import {V2SectionId} from '../../domain/profile/questionnaireV2Config';
import {colors, spacing, type} from '../../theme';

/**
 * Profile summary: what Sable will use, grouped by section, editable per
 * section. Deliberately carries no completion score, percentage, or rating of
 * how "complete" the profile is.
 */

export function ProfilePreferenceSummary({
  profile,
  onBack,
  onEditSection,
  onDone,
  doneLabel = 'Save profile',
}: {
  profile: PreferenceProfile;
  onBack: () => void;
  onEditSection: (sectionId: V2SectionId) => void;
  onDone: () => void;
  doneLabel?: string;
}) {
  const sections = buildProfileSummary(profile);
  return (
    <Screen>
      <ScreenHeader title="Your profile" onBack={onBack} />
      <Title emoji="🗂️">What Sable will use.</Title>
      <Body muted>
        Anything left blank simply stays unused. You can change this at any time.
      </Body>
      {sections.map(section => (
        <SummarySection
          key={section.sectionId}
          section={section}
          onEdit={() => onEditSection(section.sectionId)}
        />
      ))}
      <Button onPress={onDone}>{doneLabel}</Button>
    </Screen>
  );
}

function SummarySection({
  section,
  onEdit,
}: {
  section: ProfileSummarySection;
  onEdit: () => void;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <EmojiText emoji={section.emoji} text={section.title} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Edit ${section.title}`}
          hitSlop={10}
          onPress={onEdit}
          style={styles.edit}
        >
          <Text style={styles.editText}>Edit</Text>
        </Pressable>
      </View>
      {section.empty ? (
        <Body muted>Not answered</Body>
      ) : (
        <View style={styles.values}>
          {section.values.map((value, index) => (
            <Text
              key={`${value.label}-${index}`}
              accessibilityLabel={value.label}
              style={styles.value}
            >
              {value.emoji} {value.label}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  edit: {minHeight: 44, justifyContent: 'center'},
  editText: {fontSize: 14, lineHeight: 20, color: colors.mute},
  values: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: spacing.sm},
  value: {...type.body, fontSize: 15, color: colors.bone},
});
