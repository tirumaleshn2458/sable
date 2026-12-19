export function calculateDaysSince(starts:string[],now=new Date()):number{if(!starts.length)return 0;const latest=Math.max(...starts.map(x=>new Date(x).getTime()));return Math.max(0,Math.floor((localDay(now)-localDay(new Date(latest)))/86400000));}
const localDay=(d:Date)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()).getTime();
const weekStart=(d:Date)=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());x.setDate(x.getDate()-x.getDay());return localDay(x);};
export function groupWeeklyOpens(opens:string[],now=new Date()):{label:string;count:number}[]{const current=weekStart(now);return Array.from({length:6},(_,i)=>{const start=current-(5-i)*604800000;return{label:new Date(start).toLocaleDateString(undefined,{month:'short',day:'numeric'}),count:opens.filter(x=>weekStart(new Date(x))===start).length};});}
export const calculateGraduation=(starts:string[],now=new Date())=>starts.length>0&&calculateDaysSince(starts,now)>=21;
