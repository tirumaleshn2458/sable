export type ActiveTimer={taskId:string;startedAt:number;durationSeconds:number};
export function remainingSeconds(timer:ActiveTimer,now=Date.now()):number{return Math.max(0,timer.durationSeconds-Math.floor((now-timer.startedAt)/1000));}
