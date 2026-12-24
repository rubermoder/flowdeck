import holidays from './workbench-china-holidays.json';

function working(date:Date){
  const key=date.toISOString().slice(0,10);
  const year=holidays[key.slice(0,4) as keyof typeof holidays];
  return year?.work.includes(key)||(![0,6].includes(date.getUTCDay())&&!year?.rest.some(([from,to])=>from<=key&&key<=to));
}

// A date in a notice is a suggestion. Only an explicit deadline or event gets a default.
export function taskDates(body:string,now=Date.now(),title=""){
  const dates:{label:string;text:string;at:number;deadline:boolean}[]=[];
  const today=new Date(now+8*3600000);
  body=body.replace(/(\d)\s+(?=[年月日号点])/g,'$1').replace(/([年月])\s+(?=\d)/g,'$1');
  const pattern=/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})[日号]?(?:\s*([至到~～—-])\s*(?:(\d{1,2})月)?(\d{1,2})[日号]?)?\s*(上午|早上|下午|晚上|中午)?\s*(?:(\d{1,2})(?:[:：](\d{2})|点(半|\d{1,2}分?)?))?\s*(以前|之前|前(?!往))?/g;
  for(const match of body.matchAll(pattern)){
    const [raw,y,m,d,,m2,d2,period,h,mm,part,before]=match;
    const left=body.slice(Math.max(0,match.index-48),match.index).split(/[。；;，,\n]/).pop()!;
    const right=body.slice(match.index+raw.length).split(/[。；;，,\n]/)[0].slice(0,48);
    const context=(left.trim()+' '+right).trim();
    const deadline=!!before||/截止|截至|最晚|提交|上交|报送|交付|交稿|交齐|交回|到期/.test(context);
    if(!deadline&&!h&&!/会议|开会|参会|述职|汇报|培训|面试|答辩|评审|报到|出发|预约|考试|联欢|见面|活动/.test(context))continue;
    let hour=Number(h??9);
    const min=Number(mm??(part==='半'?30:part?.replace('分','')||0));
    if(hour>23||min>59||period&&(!h||hour>12||hour===0))continue;
    if(period)hour=hour%12+(/下午|晚上|中午/.test(period)?12:0);
    const year=y?Number(y):today.getUTCFullYear()+(today.getUTCMonth()>=9&&+m<=3?1:0);
    const start=new Date(Date.UTC(year,+m-1,+d,hour,min));
    if(start.getUTCMonth()!==+m-1||start.getUTCDate()!==+d)continue;
    const month=Number(m2||m);
    const end=d2?new Date(Date.UTC(year+(month<+m?1:0),month-1,+d2,hour,min)):start;
    if(d2&&(end.getUTCMonth()!==month-1||end.getUTCDate()!==+d2||end<start||+end-+start>6.1*86400000))continue;
    for(const date=new Date(start);date<=end;date.setUTCDate(date.getUTCDate()+1)){
      const time=new Date(date);
      if(before&&!h){
        do{time.setUTCDate(time.getUTCDate()-1);}while(!working(time));
        time.setUTCHours(17);
      }
      const at=+time-8*3600000;
      if(at<=now||dates.some(x=>x.at===at))continue;
      const text=context.replace(/于\s+/,'').replace(/^[一二三四五六七八九十]+、/,'').replace(/[：:于在从\s]+$/,'').trim().slice(0,40)||'日程';
      if(dates.length>=30)break;
      dates.push({at,deadline,text,label:(date.getUTCMonth()+1)+'月'+date.getUTCDate()+'日'+(before?'前':'')});
    }
  }
  // Prefer a shared section heading. A generated split title already has its topic.
  const headings=new Set(Array.from(body.matchAll(/(?:^|[。；;\n])\s*(?:[一二三四五六七八九十\d]+[、.．]\s*)?([^\n。；，：:]{2,26}(?:会议|培训|评审|答辩|活动|面试|联欢会|总结会))[：:]/g),m=>m[1].trim()));
  const topic=headings.size===1?[...headings][0]:title.split(' · ')[0].trim();
  if(topic){
    for(const item of dates){
      let subject=item.text;
      if(subject.startsWith(topic))subject=subject.slice(topic.length).replace(/^[：:\s]+/,'');
      if(!subject||topic.endsWith(subject)){item.text=topic.slice(0,160);continue;}
      const prefix=topic.length>40?Array.from(topic).slice(0,36).join('')+'…':topic;
      item.text=prefix+' · '+subject;
    }
  }
  return dates.sort((a,b)=>Number(b.deadline)-Number(a.deadline)||a.at-b.at);
}
