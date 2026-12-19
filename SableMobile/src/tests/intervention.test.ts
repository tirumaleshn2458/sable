import {interventionReducer} from '../domain/intervention/interventionReducer';
import {selectTaskSet} from '../domain/intervention/taskSets';
import {remainingSeconds} from '../domain/intervention/timer';
const submission={mode:'text' as const,text:'I want to send something'};
test('always returns exactly Interrupt Process Act',()=>expect(selectTaskSet(submission,1).tasks.map(x=>x.slot)).toEqual(['interrupt','process','act']));
test('timer derives from timestamp and never goes negative',()=>{const timer={taskId:'x',startedAt:1000,durationSeconds:10};expect(remainingSeconds(timer,6000)).toBe(5);expect(remainingSeconds(timer,20000)).toBe(0)});
test('invalid reducer transition cannot create tasks',()=>expect(interventionReducer({status:'collecting'},{type:'checking-remote'})).toEqual({status:'collecting'}));
