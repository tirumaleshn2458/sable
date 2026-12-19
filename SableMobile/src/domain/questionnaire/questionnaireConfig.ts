import {
  QuestionEffect,
  QuestionnaireFollowUp,
  QuestionnaireOption,
  QuestionnaireQuestion,
} from './questionnaire.types';
import {emojiForLabel} from './questionnaireEmoji';

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

const followUp = (
  questionId: string,
  optionLabel: string,
  labels: string[],
): QuestionnaireFollowUp => ({
  id: `${questionId}:${slug(optionLabel)}`,
  label: 'Which fit best?',
  emoji: '🎯',
  optionIds: labels.map(
    label => `${questionId}:${slug(optionLabel)}:${slug(label)}`,
  ),
});

const option = (
  questionId: string,
  label: string,
  followUps?: string[],
): QuestionnaireOption => ({
  id: `${questionId}:${slug(label)}`,
  label,
  emoji: emojiForLabel(label),
  allowsOtherText: label === 'Other',
  followUp: followUps?.length
    ? followUp(questionId, label, followUps)
    : undefined,
});

const question = (
  id: string,
  label: string,
  mode: 'single' | 'multi',
  effect: QuestionEffect,
  optionSpecs: Array<string | [string, string[]]>,
  helperText?: string,
): QuestionnaireQuestion => ({
  id,
  label,
  emoji: emojiForLabel(label),
  helperText,
  mode,
  effect,
  options: optionSpecs.map(spec =>
    typeof spec === 'string'
      ? option(id, spec)
      : option(id, spec[0], spec[1]),
  ),
  progressPosition: 0,
  required: false,
  validate: () => null,
});

const questions: QuestionnaireQuestion[] = [
  question(
    'daily_role',
    'What best describes your daily life?',
    'single',
    'rank',
    [
      ['Full-time', ['Desk work', 'Remote work', 'Physical work', 'Customer-facing', 'Field work', 'Driving', 'Shift work', 'Mixed work']],
      ['Part-time', ['Desk work', 'Remote work', 'Physical work', 'Customer-facing', 'Field work', 'Driving', 'Shift work', 'Mixed work']],
      ['Studying', ['College', 'School', 'Online study', 'Research', 'Lab work', 'Exam prep', 'Mixed study']],
      ['Work-study', ['Mostly work', 'Mostly study', 'Even split', 'Changing schedule']],
      ['Freelance', ['Desk work', 'Creative work', 'Client work', 'Field work', 'Mixed work']],
      ['Caregiving', ['Childcare', 'Elder care', 'Family support', 'Mixed care']],
      'Job seeking', 'Retired', 'Changing routine', 'Other',
    ],
  ),
  question(
    'usual_setting',
    'Where are you usually during the day?',
    'multi',
    'rank',
    [
      ['Home alone', ['Bedroom', 'Living area', 'Kitchen', 'Home office', 'Shared room', 'Mixed areas']],
      ['Family home', ['Bedroom', 'Living area', 'Kitchen', 'Home office', 'Shared room', 'Mixed areas']],
      ['Shared home', ['Bedroom', 'Living area', 'Kitchen', 'Home office', 'Shared room', 'Mixed areas']],
      ['Workplace', ['Desk', 'Shop floor', 'Customer area', 'Field', 'Vehicle', 'Break room', 'Mixed areas']],
      ['Campus', ['Classroom', 'Library', 'Lab', 'Cafeteria', 'Dorm', 'Outdoor campus', 'Mixed areas']],
      ['Public places', ['Cafe', 'Store', 'Library', 'Gym', 'Transit', 'Waiting area', 'Mixed places']],
      ['On road', ['Driving', 'Passenger', 'Bus', 'Train', 'Walking', 'Frequent stops']],
      'Outdoors', 'Mixed places', 'Other',
    ],
  ),
  question(
    'natural_activities',
    'What do you naturally enjoy doing?',
    'multi',
    'authorize',
    [
      ['Walking', ['Indoor walks', 'Short walks', 'Long walks', 'Outdoor walks', 'Exploring']],
      ['Exercise', ['Stretching', 'Light exercise', 'Gym workout', 'Running', 'Sports workout', 'Home workout']],
      ['Music', ['Listening', 'Playlists', 'Singing', 'Instruments', 'New music', 'Familiar music']],
      ['Reading', ['Articles', 'Books', 'Fiction', 'Nonfiction', 'Comics', 'Short reading']],
      ['Gaming', ['Mobile', 'Console', 'PC', 'Puzzles', 'Strategy', 'Casual']],
      ['Cooking', ['Quick meals', 'Snacks', 'Baking', 'Meal prep', 'Trying recipes']],
      ['Coding', ['Small projects', 'Problem solving', 'Learning', 'Building apps', 'Debugging']],
      ['Drawing', ['Sketching', 'Digital art', 'Coloring', 'Design', 'Doodling']],
      ['Photography', ['Places', 'Objects', 'Nature', 'Architecture', 'Street scenes']],
      ['Sports', ['Playing', 'Watching', 'Training', 'Following teams']],
      ['Pets', ['Playing', 'Walking', 'Feeding', 'Grooming', 'Quiet company']],
      ['Outdoors', ['Parks', 'Nature', 'City walks', 'Waterfront', 'Hiking']],
      ['Socializing', ['Friends', 'Family', 'Groups', 'One person', 'Shared activity']],
      ['Building', ['Crafts', 'Repairing', 'DIY', 'Models', 'Hands-on projects']],
      ['Prayer', ['Silent prayer', 'Spoken prayer', 'Sacred reading', 'Repeated phrase', 'Private practice']],
      'Other',
    ],
    'Select only activities Sable may use when they fit the moment.',
  ),
  question(
    'hard_limits',
    'What should Sable avoid?',
    'multi',
    'block',
    [
      ['Writing', ['All writing', 'Emotional writing', 'Typing', 'Handwriting', 'Long writing']],
      ['Movement', ['Standing', 'Walking', 'Stretching', 'Exercise', 'Stairs']],
      'Outdoors',
      ['Audio', ['Music', 'Speech', 'Podcasts', 'Headphones', 'All audio']],
      'Extra screens',
      ['People', ['Strangers', 'Friends', 'Family', 'Coworkers', 'All people']],
      'Calls', 'Messages', 'Waiting', 'Cooking', 'Cleaning', 'Spiritual tasks',
      ['Repetition', ['Same action', 'Same mechanism', 'Same task type', 'Same sequence']],
      ['Setup', ['Extra objects', 'Changing clothes', 'Travel', 'Preparation', 'Multiple steps']],
      'Other',
    ],
  ),
  question('movement_fit', 'Which movement feels comfortable?', 'multi', 'authorize', [
    'Seated actions', 'Standing', 'Stretching', 'Short walks', 'Long walks', 'Stairs', 'Light exercise', 'Full exercise', 'Outdoor movement', 'Variable movement', 'Other',
  ]),
  question('privacy_fit', 'What privacy limits should Sable respect?', 'multi', 'block', [
    'Fully private', 'Discreet only', 'Silent only', 'No typing', 'No audio', 'No calls', 'No messages', 'Shared space', 'Flexible privacy', 'Other',
  ]),
  question('task_style', 'What kind of tasks feel natural?', 'multi', 'rank', [
    'Practical', 'Physical', 'Quiet', 'Creative', 'Social', 'Outdoor', 'Entertaining', 'Writing', 'Organizing', 'Problem-solving', 'Sensory', 'Spiritual', 'Other',
  ]),
  question('writing_fit', 'What writing feels comfortable?', 'multi', 'authorize', [
    'One sentence', 'Short bullets', 'Checklist', 'Practical note', 'Unsent message', 'Short reflection', 'Typing only', 'Handwriting only', 'Either', 'No writing', 'Other',
  ]),
  question(
    'social_fit',
    'What level of social contact feels comfortable?',
    'multi',
    'authorize',
    [
      'No people', 'Nearby presence', 'Normal talk', 'Shared activity', 'Practical help', 'Short message', 'Short call', 'Public presence', 'Flexible',
      ['Other', ['Friend', 'Family', 'Coworker', 'Classmate', 'Trusted person', 'Anyone nearby']],
    ],
  ),
  question('task_length', 'How long should a Sable plan usually take?', 'single', 'rank', [
    'Under minute', 'Two minutes', 'Five minutes', 'Ten minutes', 'Fifteen minutes', 'Twenty minutes', 'One item', 'No timer', 'Flexible', 'Other',
  ]),
  question(
    'entertainment_fit',
    'What entertainment do you enjoy?',
    'multi',
    'authorize',
    [
      ['Music', ['Calm music', 'Energetic music', 'Familiar songs', 'New music', 'Playlists']],
      ['Podcasts', ['Comedy', 'Stories', 'Education', 'Conversation', 'Short episodes']],
      'Audiobooks', 'Short videos', 'Movies',
      ['Gaming', ['Mobile', 'Console', 'PC', 'Puzzle games', 'Casual games']],
      ['Sports', ['Watching', 'Highlights', 'Scores', 'Playing', 'Training']],
      'Comedy',
      ['Puzzles', ['Word puzzles', 'Number puzzles', 'Logic puzzles', 'Visual puzzles']],
      'Reading', 'No entertainment', 'Other',
    ],
  ),
  question(
    'spiritual_fit',
    'Should Sable use spiritual activities?',
    'multi',
    'authorize',
    [
      ['Prayer', ['Silent prayer', 'Spoken prayer', 'Repeated phrase', 'Personal prayer']],
      'Sacred reading', 'Spiritual audio', 'Quiet sitting', 'Worship', 'Community', 'Private practice', 'No spiritual', 'Other',
    ],
  ),
  question('routine_changes', 'How predictable is your routine?', 'single', 'rank', [
    'Stable days', 'Shift work', 'Changing hours', 'Frequent travel', 'Weekend changes', 'Seasonal routine', 'Unpredictable days', 'Mixed routine', 'Other',
  ]),
  question(
    'engagement_limits',
    'What makes a task lose your interest?',
    'multi',
    'rank',
    [
      ['Repetition', ['Same action', 'Same wording', 'Same task type', 'Same sequence']],
      ['Slow progress', ['Long setup', 'Delayed result', 'Long duration']],
      'Too easy',
      ['Too difficult', ['Too physical', 'Too much thinking', 'Too unfamiliar', 'Too emotional']],
      ['Too vague', ['Unclear start', 'Unclear finish', 'Unclear purpose']],
      'Too many steps', 'No clear result', 'Feels pointless', 'Same setting', 'Nothing usually', 'Other',
    ],
  ),
];

export const QUESTIONNAIRE_QUESTIONS = questions.map((item, index) => ({
  ...item,
  progressPosition: index + 1,
}));

export const questionById = (id: string) =>
  QUESTIONNAIRE_QUESTIONS.find(item => item.id === id);

export const labelForOptionId = (id: string) => {
  for (const item of QUESTIONNAIRE_QUESTIONS) {
    for (const current of item.options) {
      if (current.id === id) return current.label;
      const index = current.followUp?.optionIds.indexOf(id) ?? -1;
      if (index >= 0) {
        const raw = id.split(':').at(-1) ?? id;
        return raw.replace(/_/g, ' ').replace(/^\w/, letter => letter.toUpperCase());
      }
    }
  }
  return id;
};

export const emojiForOptionId = (id: string) =>
  emojiForLabel(labelForOptionId(id));
