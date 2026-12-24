import {useLayoutEffect,useRef,useState} from 'react';
import {Minus,Plus,Repeat2} from 'lucide-react';
import {Field,type Choice} from './WorkbenchFields';
import {repeatChoices} from './WorkbenchTaskExtras';
import {type Cycle} from '../server/task-cycle.mjs';
import {motionAllowed} from './workbenchMotion';

type Props={rule:string;cycle:Cycle;setCycle:(c:Cycle)=>void;change:(r:string)=>void};
const weekdays='一二三四五六日';
function summary({rule,cycle:c}:Props){
  if(rule==='custom'){
    if(c.last)return '每月最后一天';
    if(c.weekdays)return '每周'+[...weekdays].filter((_,i)=>c.weekdays!.includes(String(i+1))).join('、');
    return '每 '+(c.step||1)+' 天';
  }
  return repeatChoices.find(([key])=>key===rule)?.[1]??rule;
}

export function TaskRepeat(props:Props){
  return <div className="planner-row task-tile"><span className="task-tile-icon" data-tone="repeat" aria-hidden="true"><Repeat2 size={15}/></span>
    <Field label="重复" text={summary(props)} panelWidth={380}>
      {close=><RepeatPanel {...props} close={close}/>}
    </Field>
  </div>;
}

function Choices({label,value,items,select}:{label:string;value:string;items:Choice[];select:(v:string)=>void}){
  return <div className="cycle-group" role="group" aria-label={label}>
    <strong>{label}</strong>
    <div className="cycle-buttons">{items.map(([key,text])=>
      <button type="button" key={key} aria-pressed={value===key} onClick={()=>select(key)}>{text}</button>)}</div>
  </div>;
}

function RepeatPanel(props:Props&{close:()=>void}){
  const [rule,change]=useState(props.rule);
  const [cycle,setCycle]=useState(props.cycle);
  const body=useRef<HTMLDivElement>(null);
  const height=useRef(0);
  useLayoutEffect(()=>{
    const el=body.current!;
    const active=el.getAnimations().find(a=>a.id==='repeat-size');
    const from=active?el.offsetHeight:height.current;
    active?.cancel();
    const to=height.current=el.offsetHeight;
    if(from&&from!==to&&motionAllowed())el.animate({height:[from+'px',to+'px']},{id:'repeat-size',duration:220,easing:'cubic-bezier(.2,.7,.2,1)'});
  },[rule,cycle]);
  const custom=cycle.last?'last':cycle.weekdays!==undefined?'week':'days';
  const limit={lunar:cycle.lunar,count:cycle.count,until:cycle.until};
  const invalid=rule&&(cycle.weekdays===''?'请选择星期':
    cycle.step!==undefined&&(!Number.isInteger(cycle.step)||cycle.step<1||cycle.step>365)?'天数应为 1 到 365 的整数':'');
  function apply(){
    if(invalid)return;
    props.change(rule);
    props.setCycle(rule?cycle:cycle.lunar?{lunar:true}:{});
    props.close();
  }
  return <div className="repeat-panel" onKeyDown={e=>{
    if(e.key==='Enter'&&e.target instanceof HTMLInputElement){e.preventDefault();apply();}
  }}>
    <div ref={body} className="cycle-body">
      <Choices label="重复频率" value={rule} items={rule&&!repeatChoices.some(([k])=>k===rule)?[[rule,rule],...repeatChoices]:repeatChoices}
        select={v=>{
          if(v===rule)return;
          change(v);
          setCycle(v===props.rule?{...props.cycle,lunar:cycle.lunar}:v==='custom'?{...limit,step:2}:limit);
        }}/>
        {rule==='custom'&&<>
          <Choices label="周期" value={custom} items={[[ 'days','间隔天数'],['week','指定星期'],['last','每月最后一天']]}
            select={v=>{if(v!==custom)setCycle({...limit,...(v==='days'?{step:2}:v==='week'?{weekdays:'1'}:{last:true})})}}/>
          {custom==='days'&&<div className="cycle-step-row">
            <label htmlFor="repeat-step-days">每隔几天</label>
            <div className="cycle-stepper">
              <button type="button" className="cycle-step-btn" aria-label="减少天数"
                disabled={!Number.isInteger(cycle.step)||cycle.step!<=1}
                onClick={()=>setCycle({...cycle,step:Math.max(1,(Number.isInteger(cycle.step)?cycle.step!:1)-1)})}>
                <Minus size={14}/>
              </button>
              <input id="repeat-step-days" type="number" inputMode="numeric" min={1} max={365}
                value={Number.isNaN(cycle.step)?'':(cycle.step??1)}
                onChange={e=>setCycle({...cycle,step:e.target.value===''?NaN:Math.trunc(e.target.valueAsNumber)})}
                onBlur={()=>{
                  if(!Number.isInteger(cycle.step)||cycle.step!<1||cycle.step!>365){
                    setCycle({...cycle,step:Math.min(365,Math.max(1,Number.isFinite(cycle.step)?Math.round(cycle.step!):1))});
                  }
                }}/>
              <button type="button" className="cycle-step-btn" aria-label="增加天数"
                disabled={Number.isInteger(cycle.step)&&cycle.step!>=365}
                onClick={()=>setCycle({...cycle,step:Math.min(365,(Number.isInteger(cycle.step)?cycle.step!:1)+1)})}>
                <Plus size={14}/>
              </button>
            </div>
          </div>}
          {custom==='week'&&<div className="cycle-buttons" role="group" aria-label="星期">{[...weekdays].map((w,i)=>{
            const k=String(i+1),days=cycle.weekdays||'',active=days.includes(k);
            return <button type="button" key={k} aria-pressed={active} onClick={()=>setCycle({...cycle,weekdays:active?days.replace(k,''):days+k})}>{w}</button>;
          })}</div>}
        </>}
      {invalid&&<small role="status">{invalid}</small>}
    </div>
    <div className="cycle-actions">
      <button type="button" onClick={props.close}>取消</button>
      <button type="button" disabled={!!invalid} onClick={apply}>完成</button>
    </div>
  </div>;
}
