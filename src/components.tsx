import { useEffect, useRef, type ReactNode } from 'react';
import { X, Utensils, Shuffle } from 'lucide-react';
import type { Segment } from './core/domain';

export function Modal({title,children,onClose,wide=false}:{title:string;children:ReactNode;onClose:()=>void;wide?:boolean}) {
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const old=document.activeElement as HTMLElement|null;
    const focusable=()=>Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]')||[]);
    focusable()[0]?.focus();
    const listener=(e:KeyboardEvent)=>{ const modals=document.querySelectorAll('[role="dialog"]');if(modals[modals.length-1]!==ref.current)return; if(e.key==='Escape')onClose(); if(e.key==='Tab'){const all=focusable();if(!all.length)return;const first=all[0],last=all[all.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};
    document.addEventListener('keydown',listener);return()=>{document.removeEventListener('keydown',listener);old?.focus();};
  },[onClose]);
  return <div className="overlay"><div ref={ref} className={`modal ${wide?'wide':''}`} role="dialog" aria-modal="true" aria-label={title}><div className="modal-head"><h2>{title}</h2><button className="icon-button" aria-label="关闭弹窗" onClick={onClose}><X size={20}/></button></div>{children}</div></div>;
}
export const colors=['#de713f','#edaf63','#789783','#e9ce90','#bd8270','#a4b6a6','#c1945c','#d6a99c'];
const point=(fraction:number,r=144)=>({x:180+Math.sin(fraction*Math.PI*2)*r,y:180-Math.cos(fraction*Math.PI*2)*r});
export function Wheel({items,rotation,spinning,reduced}:{items:Segment[];rotation:number;spinning:boolean;reduced:boolean}){
  return <div className="wheel-shell" aria-label={`抽选转盘，${items.length} 家候选店铺`}><div className="wheel-pointer"/><svg className="wheel" viewBox="0 0 360 360" role="img" aria-label="各扇区大小对应抽中概率"><g style={{transform:`rotate(${rotation}deg)`,transformOrigin:'180px 180px',transition:spinning&&!reduced?'transform 3.6s cubic-bezier(.12,.72,.16,1)':'none'}}>
    {items.length?items.map((s,i)=>{const a=point(s.start,170),b=point(s.end,170);const mid=(s.start+s.end)/2;const p=point(mid,111);const path=`M 180 180 L ${a.x} ${a.y} A 170 170 0 ${s.probability>0.5?1:0} 1 ${b.x} ${b.y} Z`;return <g key={s.restaurant.id}><title>{s.restaurant.name} · {(s.probability*100).toFixed(1)}%</title>{items.length===1?<circle cx="180" cy="180" r="170" fill={colors[i%colors.length]}/>:<path d={path} fill={colors[i%colors.length]} stroke="#fffaf1" strokeWidth="2"/>}{s.probability>=0.035&&<text x={p.x} y={p.y} textAnchor="middle" dominantBaseline="middle" transform={`rotate(${mid*360},${p.x},${p.y})`} fill="#fff" fontSize={items.length>12?10:13} fontWeight="650">{s.restaurant.name.replace('（示例）','').slice(0,7)}</text>}</g>;}):<circle cx="180" cy="180" r="170" fill="#e9e4d9"/>}
    </g><circle cx="180" cy="180" r="39" fill="#fffaf2"/><circle cx="180" cy="180" r="32" fill="#fffaf2" stroke="#e9dcc9" strokeWidth="1"/></svg><div className="wheel-center"><Utensils size={26}/><span>好好吃饭</span></div></div>;
}
export function Empty({title,description,children}:{title:string;description:string;children?:ReactNode}) {return <div className="empty"><div className="empty-icon"><Shuffle size={27}/></div><h3>{title}</h3><p>{description}</p>{children}</div>;}
