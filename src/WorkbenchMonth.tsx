import {useMemo,type ButtonHTMLAttributes} from 'react';
import {Solar} from 'lunar-typescript';
import {dayKey} from './WorkbenchTaskExtras';
import holidays from './workbench-china-holidays.json';

const solarFestivalMap:Record<string,string>={
  '01-01':'元旦','02-14':'情人节','03-08':'妇女节','03-12':'植树节','04-01':'愚人节',
  '05-01':'劳动节','05-04':'青年节','06-01':'儿童节','07-01':'建党节','08-01':'建军节',
  '09-10':'教师节','10-01':'国庆节','10-31':'万圣夜','12-24':'平安夜','12-25':'圣诞节',
};
const lunarFestivalShort:Record<string,string>={
  '春节':'春节','元宵节':'元宵','龙头节':'龙抬头','端午节':'端午','七夕节':'七夕',
  '中元节':'中元','中秋节':'中秋','重阳节':'重阳','腊八节':'腊八','除夕':'除夕',
};
function floatingFestival(year:number,monthIndex:number,day:number){
  const dow=new Date(year,monthIndex,day).getDay();
  const nth=Math.floor((day-1)/7)+1;
  if(monthIndex===4&&dow===0&&nth===2)return '母亲节';
  if(monthIndex===5&&dow===0&&nth===3)return '父亲节';
  if(monthIndex===10&&dow===4&&nth===4)return '感恩节';
  return '';
}

export function useMonthDays(year:number,m:number){
  return useMemo(()=>Array.from({length:new Date(year,m+1,0).getDate()},(_,i)=>{
    const schedule=holidays[String(year) as keyof typeof holidays];
    const dNum=i+1;
    const date=dayKey(new Date(year,m,dNum));
    const lunar=Solar.fromYmd(year,m+1,dNum).getLunar();
    const month=lunar?lunar.getMonthInChinese()+'月':'',day=lunar?.getDayInChinese()??'';
    const holiday=schedule?.rest.find(([first,last])=>date>=first&&date<=last)?.[2];
    const work=schedule?.work.includes(date);
    const lFestRaw=lunar?.getFestivals?.()?.[0]??'';
    const lFest=lunarFestivalShort[lFestRaw]||(lFestRaw.length<=4?lFestRaw:'');
    const sFest=solarFestivalMap[date.slice(5)]||floatingFestival(year,m,dNum);
    const jieQi=lunar?.getJieQi?.()??'';
    const major=lFest||sFest||(jieQi==='清明'?'清明':'');
    const festival=major||jieQi;
    const festKind=major?'major':jieQi?'term':'';
    return {date,label:festival||(day==='初一'?month:day),festKind,full:month+day,holiday,work};
  }),[year,m]);
}

type Cell=ButtonHTMLAttributes<HTMLButtonElement>&{count?:number;entries?:number};
export function MonthGrid({days,cell}:{days:ReturnType<typeof useMonthDays>;cell:(date:string)=>Cell}){
  const today=new Date(),year=Number(days[0].date.slice(0,4)),m=Number(days[0].date.slice(5,7))-1;
  return <section className="desk-calendar">{[...'一二三四五六日'].map(d=><b key={d}>{d}</b>)}
    {days.map(({date,label,festKind,full,holiday,work},i)=>{
      const {count=0,entries=0,...props}=cell(date);
      const desc=[date,full&&'农历'+full,festKind?label:'',work?'调休上班':holiday&&holiday+'放假',count?count+' 项待办':'',entries?entries+' 项日程':''].filter(Boolean).join(' · ');
      return <button type="button" key={date} aria-label={desc} data-count={!!(count+entries)}
      {...props}
style={!i?{gridColumnStart:(new Date(year,m,1).getDay()+6)%7+1}:undefined}
      aria-current={date===dayKey(today)?'date':undefined}>
        <span className="desk-calendar-number">{i+1}{(work||holiday)&&<span
          className="desk-calendar-badge" data-workday={!!work} aria-hidden="true"><span>{work?'班':'休'}</span></span>}</span>
        <small data-fest={festKind||undefined}>{label}</small>
      </button>;})}</section>;
}
