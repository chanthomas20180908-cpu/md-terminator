import {useEffect, useRef} from 'react';
import {DEFAULT_PREFERENCES, type Preferences} from './preferences';
import './reader-tools.css';

const palettes = [
  ['editorial', '彩色编辑部', '#EAE9E0', '#FFFDF6', '#28664F'],
  ['editorial-dark', '深夜编辑部', '#141816', '#202623', '#5FB38E'],
  ['solarized', 'Solarized Light', '#E6DFC8', '#FDF6E3', '#2AA198'],
  ['nord', 'Nord', '#232832', '#2E3440', '#88C0D0'],
  ['mocha', 'Catppuccin Mocha', '#14141F', '#1E1E2E', '#CBA6F7'],
  ['system', '跟随系统', '#EAE9E0', '#202623', '#FFFDF6']
] as const;

function RangeControl({label, value, min, max, step, unit, change}: {
  label:string; value:number; min:number; max:number; step:number; unit:string; change:(n:number)=>void
}) {
  const move = (offset:number) => change(Math.max(min, Math.min(max, Number((value + offset).toFixed(2)))));
  return <fieldset><legend>{label} <output>{value}{unit}</output></legend><div className="tool-range">
    <button type="button" aria-label={'减小'+label} disabled={value<=min} onClick={()=>move(-step)}>−</button>
    <input aria-label={label} type="range" min={min} max={max} step={step} value={value} onChange={e=>change(e.target.valueAsNumber)}/>
    <button type="button" aria-label={'增大'+label} disabled={value>=max} onClick={()=>move(step)}>＋</button>
  </div></fieldset>;
}

export function AppearancePopover({prefs,onChange,onClose}: {
  prefs:Preferences; onChange:(p:Preferences)=>void; onClose:()=>void
}) {
  const panel=useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(()=>{
    const trigger = document.querySelector('button[aria-label="阅读外观"]');
    panel.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
    const outside=(e:PointerEvent)=>{
      if(e.target instanceof Node && !panel.current?.contains(e.target) && !trigger?.contains(e.target)) close.current();
    };
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape') {e.preventDefault();close.current();}};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',escape);
    return ()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};
  },[]);
  return <div className="tool-popover" role="dialog" aria-label="阅读外观" ref={panel}>
    <fieldset><legend>主题</legend><div className="tool-palettes">{palettes.map(([id,name,side,paper,ink])=>
      <button key={id} aria-pressed={prefs.theme===id} onClick={()=>onChange({...prefs,theme:id})}>
        <span className="palette-sample" aria-hidden="true" style={{background:paper,color:ink,borderLeftColor:side}}>Aa</span>{name}
      </button>)}</div></fieldset>
    <fieldset><legend>字体族</legend><div className="tool-segments">{([['sans','无衬线'],['serif','书刊衬线'],['mono','等宽技术']] as const).map(([font,name])=>
      <button key={font} aria-pressed={prefs.font===font} onClick={()=>onChange({...prefs,font})}>{name}</button>)}</div></fieldset>
    <fieldset><legend>阅读栏宽</legend><div className="tool-segments">{([[680,'紧凑'],[820,'标准'],[980,'宽屏']] as const).map(([width,name])=>
      <button key={width} aria-pressed={prefs.width===width} onClick={()=>onChange({...prefs,width})}>{name}</button>)}</div></fieldset>
    <RangeControl label="字号" value={prefs.size} min={10} max={32} step={0.5} unit=" px" change={size=>onChange({...prefs,size})}/>
    <RangeControl label="行距" value={prefs.line} min={1} max={3} step={0.01} unit=" 倍" change={line=>onChange({...prefs,line})}/>
    <button className="tool-reset" onClick={()=>onChange({...DEFAULT_PREFERENCES,sidebarOpen:prefs.sidebarOpen,sidebarWidth:prefs.sidebarWidth})}>恢复默认外观</button>
  </div>;
}
