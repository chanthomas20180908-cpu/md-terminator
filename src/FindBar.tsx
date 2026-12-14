import {useEffect, useRef, useState} from 'react';
import './reader-tools.css';

function matches(root:HTMLElement, query:string) {
  const results:Range[]=[];
  if (!query) return results;
  // Keep inline formatting searchable while keeping separate paragraphs apart.
  const groups:Text[][]=[];
  let block:Element|null=null;
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    const element=node.parentElement;
    if(!element || element.closest('button,script,style,[hidden],[aria-hidden=true]') || !element.getClientRects().length) continue;
    const parent=element.closest('p,li,h1,h2,h3,h4,h5,h6,pre,td,th,div,section') ?? root;
    if(parent!==block){groups.push([]);block=parent;}
    groups[groups.length-1].push(node as Text);
  }
  const escaped=Array.from(query, c=>'\\^$.*+?()[]{}|'.includes(c)?'\\'+c:c).join('');
  const pattern=new RegExp(escaped,'giu');
  for(const nodes of groups){
    const value=nodes.map(n=>n.data).join('');
    let index=0, offset=0;
    for(const match of value.matchAll(pattern)){
      const start=match.index!, end=start+match[0].length;
      while(index<nodes.length-1 && offset+nodes[index].length<=start) offset+=nodes[index++].length;
      const range=document.createRange();
      range.setStart(nodes[index],start-offset);
      while(index<nodes.length-1 && offset+nodes[index].length<end) offset+=nodes[index++].length;
      range.setEnd(nodes[index],end-offset);
      results.push(range);
    }
  }
  return results;
}

export function FindBar({article,onClose,documentKey}: {article:HTMLElement|null; onClose:()=>void; documentKey:string}) {
  const [query,setQuery]=useState('');
  const [hits,setHits]=useState<Range[]>([]);
  const [index,setIndex]=useState(0);
  const input=useRef<HTMLInputElement>(null);
  const close=useRef(onClose);
  close.current=onClose;
  useEffect(()=>{
    input.current?.focus();
    const key=(event:KeyboardEvent)=>{
      if(event.key==='Escape' && !document.querySelector('dialog[open]')){
        event.preventDefault();close.current();
      }
      if((event.metaKey||event.ctrlKey) && event.key.toLowerCase()==='f'){
        event.preventDefault();input.current?.select();
      }
    };
    document.addEventListener('keydown',key);
    return ()=>document.removeEventListener('keydown',key);
  },[]);
  useEffect(()=>{
    if(!article){setHits([]);return;}
    function update(){
      const ranges=matches(article!,query);
      setHits(ranges);setIndex(0);
      if(typeof Highlight!=='undefined'){
        const highlight=new Highlight();
        for(const range of ranges) highlight.add(range);
        CSS.highlights.set('reader-find',highlight);
      }
    }
    update();
    const observer=new MutationObserver(update);
    observer.observe(article,{subtree:true,childList:true,characterData:true});
    return ()=>{observer.disconnect();CSS.highlights?.delete('reader-find');};
  },[article,query,documentKey]);
  useEffect(()=>{
    const range=hits[index];
    if(!range) return;
    if(typeof Highlight!=='undefined') CSS.highlights.set('reader-current',new Highlight(range));
    const start=range.startContainer.parentElement;
    start?.scrollIntoView({block:'nearest'});
    if(start){
      const scrollParent=start.closest('.app-scroll') ?? document.scrollingElement;
      const rect=range.getBoundingClientRect();
      const viewport=scrollParent===document.scrollingElement ? {top:48,bottom:innerHeight} : scrollParent?.getBoundingClientRect();
      if(scrollParent && viewport && (rect.top<viewport.top || rect.bottom>viewport.bottom)){
        scrollParent.scrollBy({top:rect.top-(viewport.top+viewport.bottom)/2,behavior:'instant'});
      }
    }
    return ()=>{CSS.highlights?.delete('reader-current');};
  },[hits,index]);
  const move=(delta:number)=>{if(hits.length)setIndex(i=>(i+delta+hits.length)%hits.length);};
  return <div className="tool-find" role="search" aria-label="在本文查找" onKeyDown={e=>{
    if(e.key==='Enter' && e.target===input.current && !e.nativeEvent.isComposing){e.preventDefault();move(e.shiftKey?-1:1);}
  }}>
    <input ref={input} aria-label="查找文字" placeholder="在本文查找…" value={query} onChange={e=>setQuery(e.target.value)}/>
    <output>{hits.length?index+1:0} / {hits.length}</output>
    <button disabled={!hits.length} onClick={()=>move(-1)} aria-label="上一处">↑</button>
    <button disabled={!hits.length} onClick={()=>move(1)} aria-label="下一处">↓</button>
    <button onClick={onClose} aria-label="关闭查找">×</button>
  </div>;
}
