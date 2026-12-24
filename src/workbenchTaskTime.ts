// Only explicit times at the beginning of a quick entry are candidates.
// Bare numbers, dates in the body and past times remain part of the title.
const numberNames=['零','一','二','三','四','五','六','七','八','九','十','十一','十二'];
export function quickReminder(value:string,now:number){
  const match=/^(今天|明天|后天)?(上午|早上|中午|下午|晚上)?(\d{1,2}|[一二两三四五六七八九十]{1,2})(?:[：:](\d{2})|点(?:(半)|(\d{1,2})分)?)(?!\d)[，,\s]*(.+)$/.exec(value.trim());
  if(!match||(!match[1]&&!match[2]))return;
  const [,day,period,clock,mm,half,minutes,rest]=match;
  let hour=/^\d+$/.test(clock)?Number(clock):numberNames.indexOf(clock.replace('两','二'));
  const minute=half?30:Number(mm??minutes??0);
  if(hour<0||hour>23||minute>59||(period&&(hour>12||hour===0)))return;
  if(period==='下午'||period==='晚上'||period==='中午')hour=hour%12+12;
  if((period==='上午'||period==='早上')&&hour===12)hour=0;
  const date=new Date(now);
  date.setDate(date.getDate()+['今天','明天','后天'].indexOf(day||'今天'));
  date.setHours(hour,minute,0,0);
  const text=rest.trim().replace(/^提醒我(?=.)/,'').trim();
  const lead=/提醒我/.test(rest)?0:/截止|提交|报送/.test(text)?60:/开会|会议|评审|述职|参会/.test(text)?15:0;
  const reminderOffsets=lead&&date.getTime()-lead*60000>now?[lead]:undefined;
  if(text&&date.getTime()>now)return {...(reminderOffsets?{reminderOffsets}:{}),text,remindAt:date.getTime()};
}
