export type TaskState = 'pending' | 'completed'

export interface InterventionTask {
  task_id: string
  title: string
  instruction: string
  task_kind: 'real_world_action'
  supports_writing: boolean
  writing_prompt?: string | null
  replacement_allowed: boolean
  completed: boolean
}

export interface Intervention {
  session_id: string
  route: 'normal'
  recognition: string
  activity?: string | null
  time_minutes?: number | null
  peace_line?: string | null
  completion_condition?: string | null
  tasks: InterventionTask[]
  response_id: string
  generated_at: string
}
