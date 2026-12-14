import React,{useState,useEffect,useRef} from 'react';
import{createRoot}from'react-dom/client';
import Markdown from'react-markdown';
import gfm from'remark-gfm';
import cjkFriendly from 'remark-cjk-friendly/parseOnly';
import highlight from'rehype-highlight';

import './style.css';
import './themes.css';
import './reader-shell.css';
import {AppearancePopover} from './AppearancePopover';
import {ImageLightbox} from './ImageLightbox';
import {FindBar} from './FindBar';
import {readPreferences,savePreferences,DEFAULT_PREFERENCES} from './preferences';
import {TableOfContents} from './TableOfContents';
import chapterTree from './chapter-tree';
import {ChapterTree} from './ChapterTree';
import structureFlow from './structure-flow';
import {StructureFlow} from './StructureFlow';
import sectionCards from './section-cards';
import {downloadMarkdown} from './export-markdown';
import {normalizeUri} from 'micromark-util-sanitize-uri';
import {localImageUrls} from './image-urls.mjs';
import {markdownFilename} from './export-markdown';

type ImageMap = Record<string,string|null>;
declare global {
  interface Window {
    webkit?: {messageHandlers?: {mac?: {postMessage(message: Record<string,unknown>): void}}};
    macOpen?: (text: string, base?: string, meta?: Meta) => void;
    macCommand?: (name: string) => void;
    macSystemTheme?: (mode: string) => void;
    macDragState?: (active: boolean) => void;
    macImages?: (id: string, images: ImageMap) => void;
  }
}
const mac = window.webkit?.messageHandlers?.mac;
function embeddedImages(): ImageMap {
  const bundle = JSON.parse(document.getElementById('agent-images')?.textContent || '{"refs":{},"files":[]}');
  return Object.fromEntries(Object.entries<number>(bundle.refs).map(([url,index]) => [url,bundle.files[index] ?? null]));
}
const ArticleImages = React.createContext<{images:ImageMap;base?:string}>({images:{}});
function ReaderImage({src,alt}:{src?:string;alt?:string}){
  const {images,base} = React.useContext(ArticleImages);
  const [show,setShow]=useState(false);
  if(src && Object.hasOwn(images,src)){
    const data=images[src];
    return data ? <img src={data} alt={alt} style={{maxWidth:'100%',height:'auto'}}/> :
      <span>图片无法加载：{alt || src}{mac && !base && !src.startsWith('/') ? '（请打开源文件以加载相对路径图片）' : ''}</span>;
  }
  return show?<img src={src} alt={alt}/>:<button className="image-load" onClick={()=>setShow(true)}>加载图片：{alt||'远程图片'}（将访问外部地址）</button>;
}
type Source = 'cli'|'file'|'paste'|'input';
type Meta = {source:Source;filename?:string};
type Entry = Meta & {id:string;text:string;title:string;time:number;scroll:number;base?:string;images:ImageMap};
type Heading = {id:string;text:string;level:number};
const sources = {cli:'Agent 推送',file:'本地文件',paste:'剪贴板',input:'手动输入'};
const fontFamilies = {sans:'-apple-system, BlinkMacSystemFont, sans-serif',serif:'Georgia, "Songti SC", serif',mono:'ui-monospace, Menlo, monospace'};

const paths = {
  sidebar:'M3 5h18v14H3z M9 5v14',search:'M16 16l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  paste:'M8 5H5v16h14V5h-3 M9 3h6v4H9z',open:'M2 18V6h7l2 2h10v2 M3 19l3-8h16l-3 8z',
  export:'M12 15V2 M7 7l5-5 5 5 M4 13v8h16v-8',plus:'M12 4v16 M4 12h16',
  copy:'M8 8h12v13H8z M16 5V3H4v13h2',check:'M3 12l6 6L21 5'
};
function Icon({name}:{name:keyof typeof paths}){
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]}/></svg>;
}

function CopyButton({value,className,label}:{value:()=>string;className?:string;label:string}){
  const [copied,setCopied]=useState(false);
  const [failed,setFailed]=useState(false);
  const timer=useRef(0);
  useEffect(()=>()=>window.clearTimeout(timer.current),[]);
  async function copy(){
    try {
      const text=value();
      if(mac) mac.postMessage({op:'copy',text}); else await navigator.clipboard.writeText(text);
      setCopied(true);setFailed(false);
    } catch { setFailed(true); }
    window.clearTimeout(timer.current);
    timer.current=window.setTimeout(()=>{setCopied(false);setFailed(false)},1500);
  }
  return <button type="button" className={className} onClick={copy} title={failed?'复制失败':label} aria-label={copied?'已复制':label} data-copied={copied}>{failed?'!':<Icon name={copied?'check':'copy'}/>}</button>;
}
const MarkdownBody=React.memo(function MarkdownBody({entry}:{entry:Entry}){
  const components=React.useMemo<NonNullable<React.ComponentProps<typeof Markdown>['components']>>(()=>({
    div:({node,children,...props})=>node?.properties.dataChapterTree?<ChapterTree model={JSON.parse(String(node.properties.dataChapterTree))} original={String(node.properties.dataOriginal)}/>:node?.properties.dataFlow?<StructureFlow groups={JSON.parse(String(node.properties.dataFlow))} original={String(node.properties.dataOriginal)}/>:<div {...props}>{children}</div>,
    section:({node,children,...props})=><section {...props}><CopyButton className="card-copy" label="复制本章节及子章节 Markdown" value={()=>entry.text.slice(Number(node?.properties.dataSourceStart),Number(node?.properties.dataSourceEnd))}/>{children}</section>,
    a:({node,...props})=><a {...props} target="_blank" rel="noopener noreferrer"/>,
    img:ReaderImage,
    pre:({node,children,...props})=>{
      const code=node?.children[0];
      const classes=code?.type==='element'?String(code.properties.className):'';
      const lang=classes.match(/language-([^,\s]+)/)?.[1] || 'text';
      return <CodeBlock lang={lang}><pre {...props}>{children}</pre></CodeBlock>;
    },
    table:({node,...props})=><div className="table-wrap"><table {...props}/></div>
  }),[entry.text]);
  return <ArticleImages.Provider value={entry}><Markdown remarkPlugins={[gfm,cjkFriendly]} rehypePlugins={[chapterTree,structureFlow,highlight,sectionCards]} components={components}>{entry.text}</Markdown></ArticleImages.Provider>;
});
function CodeBlock({lang,children}:{lang:string;children:React.ReactNode}){
  const ref=useRef<HTMLDivElement>(null);
  return <div className="code-wrap" ref={ref}><div className="code-label"><span>{lang}</span><CopyButton label="复制代码" value={()=>ref.current?.querySelector('code')?.textContent || ''}/></div>{children}</div>;
}

function App(){
  const [prefs,setPrefs]=useState(readPreferences);
  const [system,setSystem]=useState(()=>matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light');
  const [entries,setEntries]=useState<Entry[]>([]);
  const [active,setActive]=useState('');
  const [draft,setDraft]=useState('');
  const [deskSidebar,setDeskSidebar]=useState(false);
  const [tab,setTab]=useState<'toc'|'history'>('toc');
  const [heads,setHeads]=useState<Heading[]>([]);
  const [current,setCurrent]=useState('');
  const [progress,setProgress]=useState(0);
  const [drag,setDrag]=useState(false);
  const [notice,setNotice]=useState('');
  const [overlay,setOverlay]=useState<'appearance'|'find'|null>(null);
  const [image,setImage]=useState<{src:string;alt:string}|null>(null);
  const [mobileOpen,setMobileOpen]=useState(false);
  const article=useRef<HTMLElement>(null), file=useRef<HTMLInputElement>(null);
  const appearanceButton=useRef<HTMLButtonElement>(null), findButton=useRef<HTMLButtonElement>(null);
  const dragDepth=useRef(0), restore=useRef(0);
  const entry=entries.find(e=>e.id===active);
  const count=React.useMemo(()=>entry?Array.from(entry.text.replace(/\s/g,'')).length:0,[entry?.text]);
  const theme=prefs.theme==='system'?(system==='dark'?'editorial-dark':'editorial'):prefs.theme;
  useEffect(()=>{
    const root=document.documentElement;
    root.dataset.theme=String(theme)==='catppuccin'?'mocha':theme;
    root.dataset.native=String(!!mac);
    root.style.setProperty('--reading-font',fontFamilies[prefs.font]);
    root.style.setProperty('--reading-width',prefs.width+'px');
    root.style.setProperty('--reading-line',String(prefs.line));
    root.style.setProperty('--reading-size',prefs.size+'px');
    root.style.setProperty('--sidebar-width',prefs.sidebarWidth+'px');
    const bg=getComputedStyle(root).getPropertyValue('--surface-canvas').trim();
    mac?.postMessage({op:'theme',mode:['editorial-dark','nord','mocha','catppuccin'].includes(theme)?'dark':'light',bg});
    savePreferences(prefs);
  },[prefs,theme]);
  useEffect(()=>{
    const media=matchMedia('(prefers-color-scheme:dark)');
    const changed=()=>setSystem(media.matches?'dark':'light');
    media.addEventListener('change',changed);
    try{localStorage.removeItem('md-terminator')}catch{}
    return ()=>media.removeEventListener('change',changed);
  },[]);
  useEffect(()=>{if(notice){const t=setTimeout(()=>setNotice(''),3000);return ()=>clearTimeout(t)}},[notice]);
  function leave(){
    const scroll=window.scrollY;
    if(active)setEntries(es=>es.map(e=>e.id===active?{...e,scroll}:e));
    setOverlay(null);setImage(null);setMobileOpen(false);
  }
  function openEntry(e:Entry){
    leave();restore.current=e.scroll;setActive(e.id);
  }
  function create(text:string,base?:string,meta:Meta={source:'paste'},images:ImageMap={}){
    if(!text.trim()){setNotice('请输入非空内容');return}
    leave();
    const title=(text.match(/^#{1,6}\s+(.+)$/m)?.[1]||text.trim().split('\n')[0]).slice(0,70);
    const id=crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    const urls=mac?localImageUrls(text):[];
    const e={...meta,id,text,title,time:Date.now(),scroll:0,base,images:urls.length?Object.fromEntries(urls.map(u=>[normalizeUri(u),null])):images};
    restore.current=0;setEntries(es=>[e,...es]);setActive(id);setDraft('');setTab('toc');
    if(urls.length) mac?.postMessage({op:'images',id,base:base??'',urls});
  }
  function importFile(){if(mac)mac.postMessage({op:'open'});else file.current?.click()}
  async function importWeb(f:File){
    try{create(await f.text(),undefined,{source:'file',filename:f.name})}catch{setNotice('文件读取失败')}
  }
  async function paste(){try{if(mac)mac.postMessage({op:'paste'});else create(await navigator.clipboard.readText())}catch{setNotice('请在输入区粘贴 Markdown')}}
  function command(name:string){
    switch(name){
      case 'new': leave();setActive('');setDraft('');setDeskSidebar(false);setTab('history');window.scrollTo(0,0);break;
      case 'open': importFile();break;
      case 'paste': void paste();break;
      case 'export': if(entry){if(mac)mac.postMessage({op:'export',text:entry.text,name:markdownFilename(entry.title)});else downloadMarkdown(entry.text,entry.title)}break;
      case 'sidebar': if(matchMedia('(max-width:650px)').matches)setMobileOpen(v=>!v);else if(!entry)setDeskSidebar(v=>!v);else setPrefs(p=>({...p,sidebarOpen:!p.sidebarOpen}));break;
      case 'appearance':setOverlay(v=>v==='appearance'?null:'appearance');break;
      case 'find':if(entry)setOverlay('find');break;
      case 'larger':case 'smaller':case 'reset':setPrefs(p=>({...p,size:name==='reset'?DEFAULT_PREFERENCES.size:Math.min(32,Math.max(10,p.size+(name==='larger'?1:-1)))}));break;
    }
  }
  const handlers=useRef({command,create});handlers.current={command,create};
  useEffect(()=>{
    window.macCommand=name=>handlers.current.command(name);
    window.macDragState=setDrag;
    window.macSystemTheme=setSystem;
    window.macOpen=(text,base,meta)=>handlers.current.create(text,base,meta??{source:base?'file':'paste'});
    window.macImages=(id,map)=>{
      const images=Object.fromEntries(Object.entries(map).map(([u,d])=>[normalizeUri(u),d]));
      setEntries(es=>es.map(e=>e.id===id?{...e,images:{...e.images,...images}}:e));
    };
    mac?.postMessage({op:'ready'});
    const source=document.getElementById('agent-markdown');
    if(source?.textContent){
      const bytes=Uint8Array.from(atob(source.textContent),c=>c.charCodeAt(0));
      handlers.current.create(new TextDecoder().decode(bytes),undefined,{source:'cli'},embeddedImages());source.remove();
    }
    const key=(e:KeyboardEvent)=>{
      if(mac||!(e.metaKey||e.ctrlKey)||e.altKey)return;
      const shortcuts:Record<string,string>={f:'find',',':'appearance','\\':'sidebar','+':'larger','=':'larger','-':'smaller','0':'reset',o:'open',n:'new'};
      const action=e.shiftKey&&e.key.toLowerCase()==='e'?'export':e.shiftKey&&e.key.toLowerCase()==='v'?'paste':shortcuts[e.key.toLowerCase()];
      if(action){e.preventDefault();handlers.current.command(action)}
    };
    window.addEventListener('keydown',key);
    return ()=>{window.removeEventListener('keydown',key);delete window.macOpen;delete window.macCommand;delete window.macDragState;delete window.macSystemTheme;delete window.macImages};
  },[]);
  React.useLayoutEffect(()=>{
    const content=article.current;
    if(!content){setHeads([]);setProgress(0);return}
    const elements=Array.from(content.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6'));
    setHeads(elements.map((el,i)=>{el.id='heading-'+i;return {id:el.id,text:el.textContent||'',level:Number(el.tagName[1])}}));
    window.scrollTo(0,restore.current);
    let frame=0;
    const update=()=>{
      frame=0;let selected=elements[0];
      for(const el of elements){if(el.getBoundingClientRect().top<=74)selected=el;else break}
      setCurrent(selected?.id||'');
      const max=document.documentElement.scrollHeight-innerHeight;
      setProgress(max>0?Math.min(1,Math.max(0,scrollY/max)):1);
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(update)};
    const resize=new ResizeObserver(schedule);resize.observe(content);update();
    window.addEventListener('scroll',schedule,{passive:true});
    return ()=>{resize.disconnect();cancelAnimationFrame(frame);window.removeEventListener('scroll',schedule)};
  },[active]);
  function closeOverlay(){
    const button=overlay==='find'?findButton:appearanceButton;
    setOverlay(null);button.current?.focus();
  }
  function toggleSidebar(){command('sidebar')}
  function titleDrag(e:React.MouseEvent){if(e.button===0&&!(e.target as HTMLElement).closest('button,input'))mac?.postMessage({op:'dragWindow'})}
  function dragFile(e:React.DragEvent){return !mac && e.dataTransfer.types.includes('Files')}
  const sidebarState=(entry?prefs.sidebarOpen:deskSidebar)?'expanded':'collapsed';
  const label=entry?.filename||entry?.title||'MD Terminator';
  const history=(items:Entry[])=>items.map(e=><button key={e.id} className={'session-item '+(entry?.id===e.id?'selected':'')} onClick={()=>openEntry(e)}><strong>{e.filename||e.title}</strong><small>{sources[e.source]} <time>{new Date(e.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})}</time></small></button>);
  return <div className={'reader-shell '+sidebarState+(mobileOpen?' mobile-open':'')}
    onDragEnter={e=>{if(dragFile(e)){e.preventDefault();dragDepth.current++;setDrag(true)}}}
    onDragOver={e=>{if(dragFile(e))e.preventDefault()}}
    onDragLeave={e=>{if(dragFile(e)&&--dragDepth.current<=0){dragDepth.current=0;setDrag(false)}}}
    onDrop={e=>{if(dragFile(e)){e.preventDefault();dragDepth.current=0;setDrag(false);const f=Array.from(e.dataTransfer.files).find(f=>/\.(md|markdown|txt)$/i.test(f.name));if(f)void importWeb(f);else setNotice('请选择 Markdown 文件')}}}>
    <header className="reader-header" onMouseDown={titleDrag}>
      <div className="sidebar-cap"><button aria-label="切换侧栏" title="切换侧栏 ⌘\" onClick={toggleSidebar}><Icon name="sidebar"/></button></div>
      <div className="doc-heading"><strong title={label}>{label}</strong>{entry&&<span>{sources[entry.source]}</span>}</div>
      <nav aria-label="阅读工具"><button ref={findButton} disabled={!entry} aria-label="页内查找" title="页内查找 ⌘F" onClick={()=>command('find')}><Icon name="search"/></button>
      <button ref={appearanceButton} aria-label="阅读外观" aria-expanded={overlay==='appearance'} title="阅读外观 ⌘," onClick={()=>command('appearance')}>Aa</button>
      <i/><button title="粘贴 ⇧⌘V" aria-label="粘贴" onClick={paste}><Icon name="paste"/><span>粘贴</span></button>
      <button title="打开 Markdown ⌘O" aria-label="导入" onClick={importFile}><Icon name="open"/><span>导入</span></button>
      <button title="导出 Markdown ⇧⌘E" aria-label="导出" disabled={!entry} onClick={()=>command('export')}><Icon name="export"/><span>导出</span></button>
      <button className="new-button" title="新建 ⌘N" aria-label="新建" onClick={()=>command('new')}><Icon name="plus"/><span>新建</span></button></nav>
      {entry&&<div className="progress-track"><div style={{transform:'scaleX('+progress+')'}}/></div>}
    </header>
    <input hidden type="file" accept=".md,.markdown,.txt" ref={file} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void importWeb(f)}}/>
    {overlay==='appearance'&&<AppearancePopover prefs={prefs} onChange={setPrefs} onClose={closeOverlay}/>}
    {overlay==='find'&&entry&&<FindBar article={article.current} documentKey={active} onClose={closeOverlay}/>}
    {image&&<ImageLightbox {...image} onClose={()=>setImage(null)}/>}
    <main className="reader workspace">
      <aside className="workspace-sidebar" aria-label="阅读侧栏">
        <div className="sidebar-segments">{(['toc','history'] as const).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t==='toc'?'目录':'历史'} <small>{t==='toc'?heads.length:entries.length}</small></button>)}</div>
        <div className="sidebar-content">{tab==='toc'?heads.length?<TableOfContents headings={heads} current={current} onSelect={id=>{document.getElementById(id)?.scrollIntoView({behavior:'smooth'});setMobileOpen(false)}}/>:<p>{entry?'本文没有标题':'打开文档后显示目录'}</p>:entries.length?history(entries):<p>本次会话暂无阅读记录</p>}</div>
        <footer>{entry&&<span>{count.toLocaleString()} 字 · 约 {Math.max(1,Math.ceil(count/400))} 分钟</span>}<b>M✳</b></footer>
        <div role="separator" aria-orientation="vertical" aria-label="侧栏宽度" aria-valuenow={prefs.sidebarWidth} tabIndex={0} className="sidebar-grip"
          onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();setPrefs(p=>({...p,sidebarWidth:Math.max(190,Math.min(360,p.sidebarWidth+(e.key==='ArrowLeft'?-8:8)))}))}}}
          onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))setPrefs(p=>({...p,sidebarWidth:Math.round(Math.max(190,Math.min(360,e.clientX)))}))}}/>
      </aside>
      {mobileOpen&&<button className="sidebar-dismiss" aria-label="关闭侧栏" onClick={()=>setMobileOpen(false)}/>}
      {entry?<section className="preview"><article ref={article} onClick={e=>{if(e.target instanceof HTMLImageElement&&e.target.naturalWidth){e.preventDefault();setImage({src:e.target.currentSrc,alt:e.target.alt})}}}><MarkdownBody key={entry.id} entry={entry}/></article></section>:
      <div className="desk-view"><section className="desk-card"><div className="desk-brand"><b>M<span>✳</span></b><strong>MD TERMINATOR</strong></div>
        <textarea autoFocus aria-label="Markdown 输入" placeholder="粘贴 Markdown 或 AI 回答，立即开始阅读。手动输入后按 ⌘ / Ctrl + Enter。" value={draft} onChange={e=>setDraft(e.target.value)} onPaste={e=>{const text=e.clipboardData.getData('text/plain');if(text.trim()){e.preventDefault();const t=e.currentTarget;create(draft.slice(0,t.selectionStart)+text+draft.slice(t.selectionEnd))}}} onKeyDown={e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&!e.nativeEvent.isComposing){e.preventDefault();create(draft,undefined,{source:'input'})}}}/>
        <div className="desk-pills"><button onClick={paste}><Icon name="paste"/>粘贴剪贴板</button><button onClick={importFile}><Icon name="open"/>打开 .md 文件</button><span>拖入文件至此</span></div>
      </section>{entries.length>0&&<section className="desk-recent"><h2>本次会话最近打开</h2><div>{history(entries.slice(0,4))}</div></section>}</div>}
    </main>
    {drag&&<div className="drop-overlay"><div><Icon name="open"/>松开以阅读 Markdown</div></div>}
    {notice&&<div role="status" className="toast">{notice}</div>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
