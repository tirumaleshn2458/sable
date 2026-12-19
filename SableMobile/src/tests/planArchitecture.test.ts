/// <reference types="node" />

import fs from 'fs';
import path from 'path';

import {PLAN_SLOTS} from '../domain/plan/plan.types';

const source = (relative: string) =>
  fs.readFileSync(path.join(process.cwd(), relative), 'utf8');

const walk = (relative: string): string[] => {
  const full = path.join(process.cwd(), relative);
  return fs.readdirSync(full, {withFileTypes: true}).flatMap(entry => {
    const next = path.join(relative, entry.name);
    if (entry.isDirectory()) return walk(next);
    return /\.tsx?$/.test(entry.name) ? [next] : [];
  });
};

test('the plan contract keeps exactly the three connected slots in order', () => {
  expect(PLAN_SLOTS).toEqual([
    'settle_now',
    'redirect_attention',
    'return_to_life',
  ]);
});

test('the crisis fork still runs before generation and is untouched', () => {
  const flow = source('src/app/sequence/SequenceFlow.tsx');
  // The local crisis check and the driving check must still short-circuit to
  // the safety screen before any request reaches the network.
  const crisisCheck = flow.indexOf('localCrisisCheck(');
  const drivingCheck = flow.indexOf('isKnownDriving(');
  const generateCall = flow.indexOf('api.generateSableSequence(');
  expect(crisisCheck).toBeGreaterThan(-1);
  expect(drivingCheck).toBeGreaterThan(crisisCheck);
  expect(generateCall).toBeGreaterThan(drivingCheck);
  expect(flow).toContain("resetTo(navigation, 'Safety')");
});

test('no route or component introduces a chat interface', () => {
  const banned = [
    /\bchat\s*(screen|view|route|interface|thread|bubble)/i,
    /\bconversation\s*(screen|view|history|thread)/i,
    /\bsendMessage\b/,
    /\bmessages\.map\b/,
    /\bfollow[- ]?up (message|reply)\b/i,
  ];
  const offenders = walk('src')
    .filter(file => !file.includes(`${path.sep}tests${path.sep}`))
    .filter(file => banned.some(pattern => pattern.test(source(file))));
  expect(offenders).toEqual([]);
});

test('the product adds no streaks, rewards, or daily check-ins', () => {
  // "badge" alone is not banned: the visits chart uses a count badge, which is
  // a data label rather than a reward.
  const banned = [
    /\bstreaks?\b/i,
    /\bdaily check-?ins?\b/i,
    /\bachievements?\b/i,
    /\bbadges? (earned|unlocked|awarded)\b/i,
    /\bprofile strength\b/i,
  ];
  const offenders = walk('src')
    .filter(file => !file.includes(`${path.sep}tests${path.sep}`))
    .filter(file => banned.some(pattern => pattern.test(source(file))));
  expect(offenders).toEqual([]);
});

test('questionnaire v2 stores IDs while emojis stay in the display layer', () => {
  const emoji = /\p{Extended_Pictographic}/u;
  expect(emoji.test(source('src/domain/profile/preferenceProfile.types.ts'))).toBe(
    false,
  );
  expect(emoji.test(source('src/domain/plan/generationRequest.ts'))).toBe(false);
  expect(emoji.test(source('src/domain/context/resolveTaskGenerationContext.ts'))).toBe(
    false,
  );
  // The config is the display layer, so it is the one place emojis belong.
  expect(emoji.test(source('src/domain/profile/questionnaireV2Config.ts'))).toBe(
    true,
  );
});
