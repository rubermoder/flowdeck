import {Solar,LunarMonth,Lunar} from 'lunar-typescript';
import holidays from '../src/workbench-china-holidays.json' with {type:'json'};

export const frequencies=['every day','every weekday','every week','every 2 weeks','every month','every quarter','every 6 months','every year','custom'];
const iso=d=>d.toISOString().slice(0,10);
const dateOK=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&iso(new Date(s))===s;
const integer=(n,max)=>Number.isInteger(n)&&n>=1&&n<=max;
export function validCycle(c){
 return !!c&&typeof c==='object'&&!Array.isArray(c)&&Object.keys(c).every(k=>['anchor','lunar','step','weekdays','last','until','count'].includes(k))&&
  (c.anchor===undefined||dateOK(c.anchor))&&(c.until===undefined||dateOK(c.until))&&(c.count===undefined||integer(c.count,9999)&&!c.until)&&
  (!('lunar' in c)||typeof c.lunar==='boolean')&&(!('last' in c)||typeof c.last==='boolean')&&
  (!('step' in c)||integer(c.step,365))&&(!('weekdays' in c)||typeof c.weekdays==='string'&&/^[1-7]{1,7}$/.test(c.weekdays));
}
export function lunarLabel(date){
 const l=Solar.fromYmd(...date.split('-').map(Number)).getLunar();
 return l.getMonthInChinese()+'月'+l.getDayInChinese();
}
export const taskDay=t=>t.remindAt?iso(new Date(t.remindAt+28800000)):t.date;
export function nextDay(date,rule,c={}){
 if(!dateOK(date)||!validCycle(c)||!frequencies.includes(rule)||c.count===1)return;
 const d=new Date(date), anchor=c.anchor||date;
 const add=n=>d.setUTCDate(d.getUTCDate()+n);
 if(rule==='every weekday'){
  do{
   add(1);
   const day=iso(d),year=holidays[day.slice(0,4)];
   if(year?.work.includes(day)||![0,6].includes(d.getUTCDay())&&!year?.rest.some(([a,b])=>a<=day&&day<=b))break;
  }while(true);
 }else if(rule==='custom'&&c.weekdays){
  do{add(1);}while(!c.weekdays.includes(String(d.getUTCDay()||7)));
 }else if(rule==='every year'&&c.lunar){
  const l=Solar.fromYmd(...anchor.split('-').map(Number)).getLunar();
  const year=Solar.fromYmd(...date.split('-').map(Number)).getLunar().getYear()+1;
  const m=LunarMonth.fromYm(year,l.getMonth())||LunarMonth.fromYm(year,Math.abs(l.getMonth()));
  d.setTime(Date.parse(Lunar.fromYmd(year,m.getMonth(),Math.min(l.getDay(),m.getDayCount())).getSolar().toYmd()));
 }else{
  const months={'every month':1,'every quarter':3,'every 6 months':6,'every year':12}[rule]||(rule==='custom'&&c.last?1:0);
  if(months){
   d.setUTCMonth(d.getUTCMonth()+months+1,0);
   if(!c.last)d.setUTCDate(Math.min(d.getUTCDate(),Number(anchor.slice(-2))));
  }else add(rule==='every week'?7:rule==='every 2 weeks'?14:rule==='custom'?c.step||1:1);
 }
 const next=iso(d);
 if(next>date&&dateOK(next)&&(!c.until||next<=c.until))return next;
}

// Keep one live occurrence and the original attachment identity.
export function advance(task){
 const day=taskDay(task),c=task.cycle;
 if(!c||!task.done||!day)return task;
 const date=nextDay(day,task.recurrence,c);
 if(!date)return task;
 return {...task,done:false,completedAt:undefined,doing:undefined,paused:undefined,snoozeAt:undefined,snoozedFrom:undefined,
  cycle:{...c,anchor:c.anchor||day,...(c.count?{count:c.count-1}:{})},
  ...(task.remindAt?{remindAt:task.remindAt+Date.parse(date)-Date.parse(day)}:{date})};
}
