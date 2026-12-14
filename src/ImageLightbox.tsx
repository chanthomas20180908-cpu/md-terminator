import {useEffect, useRef, useState} from 'react';
import './reader-tools.css';

export function ImageLightbox({src,alt,onClose}: {src:string;alt:string;onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [zoom,setZoom]=useState(1);
  useEffect(()=>{
    const element=dialog.current!;
    element.showModal();
    return ()=>element.close();
  },[]);
  return <dialog ref={dialog} className="tool-lightbox" aria-label={alt||'图片预览'} onCancel={e=>{e.preventDefault();onClose();}}>
    <div className="lightbox-image" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
      <img src={src} alt={alt} style={{zoom}} onDoubleClick={()=>setZoom(zoom===1?2:1)}/>
    </div>
    <div className="lightbox-controls">
      <button aria-label="缩小图片" disabled={zoom<=0.5} onClick={()=>setZoom(z=>z-0.25)}>−</button>
      <button aria-label="重置图片缩放" onClick={()=>setZoom(1)}>{Math.round(zoom*100)}%</button>
      <button aria-label="放大图片" disabled={zoom>=4} onClick={()=>setZoom(z=>z+0.25)}>＋</button>
      <button aria-label="关闭图片预览" onClick={onClose}>×</button>
    </div>
  </dialog>;
}
