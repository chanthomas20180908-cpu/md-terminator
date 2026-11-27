import React,{useState,useEffect,useRef} from 'react';
import{createRoot}from'react-dom/client';
import Markdown from'react-markdown';
import gfm from'remark-gfm';
import cjkFriendly from 'remark-cjk-friendly/parseOnly';
import highlight from'rehype-highlight';

import './style.css';
import './themes.css';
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
    macOpen?: (text: string, base?: string) => void;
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
type Entry={id:string;text:string;title:string;time:number;scroll:number;base?:string;images:ImageMap};
function App(){const[appearance,setAppearance]=useState(false);const[theme,setTheme]=useState('editorial');const[size,setSize]=useState(14);const[line,setLine]=useState(1.85);const panel=useRef<HTMLDivElement>(null);const trigger=useRef<HTMLButtonElement>(null);
useEffect(()=>{document.documentElement.dataset.theme=theme;document.documentElement.style.setProperty('--reading-size',size+'px');document.documentElement.style.setProperty('--reading-line',String(line))},[theme,size,line]);
useEffect(()=>{if(!appearance)return;panel.current?.querySelector<HTMLElement>('input')?.focus();const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){setAppearance(false);trigger.current?.focus()}};const click=(e:PointerEvent)=>{if(!panel.current?.contains(e.target as Node)&&!trigger.current?.contains(e.target as Node))setAppearance(false)};document.addEventListener('keydown',key);document.addEventListener('pointerdown',click);return()=>{document.removeEventListener('keydown',key);document.removeEventListener('pointerdown',click)}},[appearance]);const[page,setPage]=useState<'input'|'read'|'history'>('input');const[draft,setDraft]=useState('');const[entries,setEntries]=useState<Entry[]>([]);const[active,setActive]=useState('');const[notice,setNotice]=useState('');const[toc,setToc]=useState(false);const[heads,setHeads]=useState<{id:string;text:string;level:number}[]>([]);const[current,setCurrent]=useState('');const file=useRef<HTMLInputElement>(null);const article=useRef<HTMLElement>(null);const position=useRef(0);const entry=entries.find(e=>e.id===active);
useEffect(() => {
  const source = document.getElementById('agent-markdown');
  if (source?.textContent) {
    const bytes = Uint8Array.from(atob(source.textContent), c => c.charCodeAt(0));
    create(new TextDecoder().decode(bytes), undefined, embeddedImages());
    source.remove();
  }
}, []);
useEffect(()=>{try{localStorage.removeItem('md-terminator')}catch{}},[]);
useEffect(()=>{const handler=()=>{position.current=window.scrollY};window.addEventListener('scroll',handler);return()=>window.removeEventListener('scroll',handler)},[]);
function leave(){if(page==='read')setEntries(es=>es.map(e=>e.id===active?{...e,scroll:position.current}:e));setToc(false)}
function open(e:Entry){leave();setActive(e.id);setPage('read');requestAnimationFrame(()=>window.scrollTo(0,e.scroll))}
function create(text:string, base?:string, images:ImageMap = {}){
  if(!text.trim()){setNotice('请输入非空内容');return}
  leave();
  const title=(text.match(/^#{1,6}\s+(.+)$/m)?.[1]||text.split('\n').find(l=>l.trim())||'未命名文章').slice(0,70);
  const id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  const urls = mac ? localImageUrls(text) : [];
  const entryImages = urls.length ? Object.fromEntries(urls.map(url => [normalizeUri(url), null])) : images;
  setEntries(es=>[{id,text,title,time:Date.now(),scroll:0,base,images:entryImages},...es]);
  setActive(id);setDraft('');setPage('read');window.scrollTo(0,0);
  if(urls.length) mac?.postMessage({op:'images',id,base:base ?? '',urls});
}
const opener = useRef(create);
opener.current = create;
useEffect(() => {
  if (!mac) return;
  window.macOpen = (text,base) => opener.current(text,base);
  window.macImages = (id,map) => {
    const images = Object.fromEntries(Object.entries(map).map(([url,data]) => [normalizeUri(url),data]));
    setEntries(es => es.map(e => e.id === id ? {...e, images:{...e.images,...images}} : e));
  };
  mac.postMessage({op:'ready'});
  return () => {delete window.macOpen; delete window.macImages;};
}, []);
useEffect(()=>{if(page!=='read'||!article.current)return;const elements=Array.from(article.current.querySelectorAll('h1,h2,h3,h4,h5,h6'));setHeads(elements.map((h,i)=>{h.id=h.id||'heading-'+i;return{id:h.id,text:h.textContent||'',level:Number(h.tagName[1])}}));let frame=0;const update=()=>{frame=0;const live=Array.from(article.current?.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6')||[]);if(!live.length)return;const offset=(document.querySelector('header')?.getBoundingClientRect().height||64)+24;let selected=live[0];live.forEach((h,i)=>{h.id=h.id||'heading-'+i;if(h.getBoundingClientRect().top<=offset)selected=h});setCurrent(selected.id)};const schedule=()=>{if(!frame)frame=requestAnimationFrame(update)};schedule();window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);return()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule)}},[page,active]);
useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),4000);return()=>clearTimeout(timer)},[notice]);
async function copy(value:string){try{if(mac) mac.postMessage({op:'copy',text:value}); else await navigator.clipboard.writeText(value);setNotice('已复制')}catch{setNotice('无法复制，请手动选择文字')}}
return <><header><div className="brand"><b>M<span>✳</span></b><div>MD TERMINATOR<small>让文字，好好说话。</small></div></div><span className="mode">● 彩色编辑部</span><nav><button ref={trigger} aria-expanded={appearance} aria-controls="appearance" onClick={()=>setAppearance(!appearance)}>外观</button><button onClick={async()=>{try{if(mac) mac.postMessage({op:'paste'}); else create(await navigator.clipboard.readText())}catch{setNotice('无法读取剪贴板，请手动粘贴')}}}>粘贴回答</button><button onClick={()=>mac ? mac.postMessage({op:'open'}) : file.current?.click()}>导入 .md</button>{page==='read'&&entry&&<button onClick={()=>{try{if(mac){mac.postMessage({op:'export',text:entry.text,name:markdownFilename(entry.title)});return}downloadMarkdown(entry.text,entry.title);setNotice('已发起 Markdown 下载')}catch{setNotice('导出失败，请重试')}}}>导出 .md</button>}<button onClick={()=>{leave();setDraft('');setPage('input');window.scrollTo(0,0)}}>新建</button><button className={page==='history'?'primary':''} onClick={()=>{leave();setPage('history');window.scrollTo(0,0)}}>历史 <span>{entries.length}</span></button></nav></header>
{appearance&&<div id="appearance" className="appearance" ref={panel} role="region" aria-label="阅读外观"><h2>阅读外观</h2><label>字号 <output>{size}px</output><input type="range" min="10" max="32" step="1" value={size} onChange={e=>setSize(Number(e.target.value))}/></label><label>行距 <output>{line.toFixed(2)} 倍</output><input type="range" min="1" max="3" step="0.05" value={line} onChange={e=>setLine(Number(e.target.value))}/></label><fieldset><legend>主题</legend>{[['editorial','彩色编辑部','#fffdf6','#337b65'],['solarized','Solarized Light','#fdf6e3','#268bd2'],['nord','Nord','#2e3440','#88c0d0'],['mocha','Catppuccin Mocha','#1e1e2e','#cba6f7']].map(([id,name,bg,accent])=><label className="theme-option" key={id}><input type="radio" name="theme" checked={theme===id} onChange={()=>setTheme(id)}/><span style={{background:bg,color:accent}}>Aa</span>{name}</label>)}</fieldset><button onClick={()=>{setTheme('editorial');setSize(14);setLine(1.85)}}>恢复默认</button><small>仅本次打开有效</small></div>}
<input hidden type="file" accept=".md,.markdown,.txt" ref={file} onChange={async e=>{const f=e.target.files?.[0];if(f)try{create(await f.text())}catch{setNotice('文件读取失败')}e.target.value=''}}/>
{page==='input'&&<main className="input-page"><textarea autoFocus aria-label="Markdown 输入" placeholder={'粘贴 GPT 回答，立即开始阅读…\n\n也可以手动输入，按 ⌘ / Ctrl + Enter 完成。'} value={draft} onChange={e=>setDraft(e.target.value)} onPaste={e=>{const text=e.clipboardData.getData('text/plain');if(text.trim()){e.preventDefault();const t=e.currentTarget;create(draft.slice(0,t.selectionStart)+text+draft.slice(t.selectionEnd))}}} onKeyDown={e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&!e.nativeEvent.isComposing){e.preventDefault();create(draft)}}}/></main>}
{page==='history'&&<main className="history-page"><h1>阅读历史</h1><p>仅本次打开有效，刷新后清空</p>{entries.length?entries.map(e=><button className="history-item" key={e.id} onClick={()=>open(e)}><strong>{e.title}</strong><time>{new Date(e.time).toLocaleString('zh-CN')}</time><span>{e.text.slice(0,120)}</span></button>):<div className="empty"><p>还没有阅读记录</p><button className="primary" onClick={()=>setPage('input')}>新建阅读</button></div>}</main>}
{page==='read'&&entry&&<main className={'reader '+(!heads.length?'no-toc':'')} key={entry.id}>{heads.length>0&&<><button className="mobile-toc" onClick={()=>setToc(!toc)}>目录 {toc?'−':'+'}</button><aside className={toc?'open':''}><TableOfContents headings={heads} current={current} onSelect={id=>{document.getElementById(id)?.scrollIntoView({behavior:'smooth'});setCurrent(id);setToc(false)}}/></aside></>}<section className="preview"><article ref={article}><ArticleImages.Provider value={entry}><Markdown remarkPlugins={[gfm,cjkFriendly]} rehypePlugins={[chapterTree,structureFlow,highlight,sectionCards]} components={{div:({node,children,...props})=>node?.properties.dataChapterTree?<ChapterTree model={JSON.parse(String(node.properties.dataChapterTree))} original={String(node.properties.dataOriginal)}/>:node?.properties.dataFlow?<StructureFlow groups={JSON.parse(String(node.properties.dataFlow))} original={String(node.properties.dataOriginal)}/>:<div {...props}>{children}</div>,section:({node,children,...props})=><section {...props}><button type="button" className="card-copy" aria-label="复制本章节及子章节 Markdown" title="复制本章节及子章节 Markdown" onClick={()=>copy(entry.text.slice(Number(node?.properties.dataSourceStart),Number(node?.properties.dataSourceEnd)))}><svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg></button>{children}</section>,a:props=><a {...props} target="_blank" rel="noopener noreferrer"/>,img:ReaderImage,pre:({children,...props})=><div className="code-wrap"><button onClick={e=>copy(e.currentTarget.parentElement?.querySelector('pre')?.textContent||'')}>复制代码</button><pre {...props}>{children}</pre></div>,table:({children,...props})=><div className="table-wrap"><table {...props}>{children}</table></div>}}>{entry.text}</Markdown></ArticleImages.Provider></article></section></main>}{notice&&<div role="status" className="toast">{notice}</div>}</>}
createRoot(document.getElementById('root')!).render(<App/>);
