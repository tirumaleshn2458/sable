import {Mode, Submission, Task} from './intervention.types';
const interrupt: Record<Mode, string> = {miss:'Keep Sable visible and rest both hands open for ten seconds.',text:'Leave the conversation closed while keeping Sable visible.',saw:'Turn away from the visible reminder while keeping Sable in hand.',reminder:'Keep Sable visible and rest both hands open for ten seconds.',other:'Read the three Sable steps once while keeping the plan visible.'};
const process: Record<Mode, string> = {miss:'Write what you miss. Keep it here.',text:'Write the message here. Every word.',saw:'Put the reply here instead of in their inbox.',reminder:'Write what the reminder brought back.',other:'Write what you wanted to send. Keep it here.'};
export function selectTaskSet(submission: Submission, seed = Date.now()): {id: string; tasks: Task[]} {
  const act = submission.responsibility?.trim() || (submission.supportAvailable ? 'Text one person: “Having a bad night. I don’t need advice.”' : submission.alone === false ? 'Move to a room where another person is present.' : 'Stand up and drink a glass of water.');
  const variant = Math.abs(seed) % 3;
  return {id:`local-v1-${submission.mode}-${variant}`, tasks:[
    {id:`interrupt-${variant}`,slot:'interrupt',text:interrupt[submission.mode],durationSeconds:600},
    {id:`process-${variant}`,slot:'process',text:process[submission.mode]},
    {id:`act-${variant}`,slot:'act',text:act},
  ]};
}
