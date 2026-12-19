import { CrisisReason } from '../crisis/crisis.types';
import { PlanPolicy } from '../../config/planPolicy';
export type Mode = 'miss' | 'text' | 'saw' | 'reminder' | 'other';
export type TaskSlot = 'interrupt' | 'process' | 'act';
export type Task = {
  id: string;
  slot: TaskSlot;
  title?: string;
  text: string;
  durationSeconds?: number;
  supportsWriting?: boolean;
  writingPrompt?: string | null;
  replacementAllowed?: boolean;
};
export type Submission = {
  mode: Mode;
  text: string;
  alone?: boolean;
  supportAvailable?: boolean;
  responsibility?: string;
};
export type Session = {
  id: string;
  interventionId?: string;
  generatedAt?: string;
  startedAt: string;
  mode: Mode;
  taskSetId: string;
  note?: string;
  activity?: string;
  timeMinutes?: number;
  peaceLine?: string;
  completionCondition?: string;
  remote: boolean;
  planPolicy?: PlanPolicy;
  tasks: Task[];
  completed: Record<TaskSlot, boolean>;
};
export type InterventionState =
  | { status: 'collecting'; mode?: Mode }
  | { status: 'checking-local'; submission: Submission }
  | { status: 'checking-remote'; submission: Submission }
  | { status: 'crisis'; reason: CrisisReason }
  | { status: 'response-ready'; session: Session; planKept: boolean }
  | { status: 'tasks'; session: Session }
  | { status: 'writing-vault'; session: Session; taskSlot: TaskSlot }
  | { status: 'unfinished-confirmation'; session: Session }
  | { status: 'complete'; sessionId: string; peaceLine?: string };
