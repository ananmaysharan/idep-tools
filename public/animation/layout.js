// Place the word and the five blocks on the full slide, and sketch a
// reference line. Positions are in slide pixels.
import {wordStyle} from './blocks.js'

const svgNS='http://www.w3.org/2000/svg'
const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c])

export function layoutEditor(root,{get,move,commit}){
 const svg=root.querySelector('svg')
 let drag
 const point=e=>{
  const p=svg.createSVGPoint()
  p.x=e.clientX;p.y=e.clientY
  const q=p.matrixTransform(svg.getScreenCTM().inverse())
  return [Math.round(q.x*10)/10,Math.round(q.y*10)/10]
 }
 const polyline=points=>points.map(p=>p.join(',')).join(' ')
 function draw(){
  const {s,layout}=get()
  if(!s?.circle)return
  const circle=[]
  for(let d=0;d<=s.circle.length;d+=6){const p=s.circle.at(d);circle.push([p.x.toFixed(1),p.y.toFixed(1)])}
  const base=s.centerY+s.size*.34
  svg.innerHTML=`<rect width="1920" height="1080" fill="white"/>
   <polyline points="${polyline(circle)}" fill="none" stroke="#222" stroke-opacity=".3" stroke-width="${s.thickness}" stroke-linecap="round"/>
   <polyline class="reference" points="${polyline(layout.line??[])}" fill="none" stroke="#ed5400" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
   <g class="item" data-key="word"><text x="${s.leftEdge}" y="${base}" font-size="${s.size}" font-weight="500" letter-spacing="${-.02*s.size}">${esc(s.word)}</text></g>
   ${s.circle.blocks.map(b=>{
    const {size,tracking}=s.text
    const top=b.y-b.height/2,baseline=b.line/2+size*.34
    return `<g class="item" data-key="${esc(b.heading)}" text-anchor="middle">
     <rect x="${b.x-b.width/2}" y="${top}" width="${b.width}" height="${b.height}" fill="transparent"/>
     <text x="${b.x}" y="${top+baseline}" font-size="${size}" font-weight="700" letter-spacing="${size*tracking}">${esc(b.heading)}</text>
     <text x="${b.x}" y="${top+b.line/2+b.gap+size*wordStyle.scale*.34}" font-size="${size*wordStyle.scale}" fill="${wordStyle.color}" font-weight="${wordStyle.weight}" letter-spacing="${size*wordStyle.scale*tracking}">${esc(b.words[0])}</text>
    </g>`}).join('')}`
 }
 svg.onpointerdown=e=>{
  const at=point(e)
  const item=e.target.closest('.item')
  svg.setPointerCapture(e.pointerId)
  if(item){
   drag={mode:'item',key:item.dataset.key,item,from:at}
   item.classList.add('dragging')
  }else{
   // A fresh stroke replaces the previous reference line.
   drag={mode:'line',points:[at]}
   svg.querySelector('.reference').setAttribute('points',polyline(drag.points))
  }
 }
 svg.onpointermove=e=>{
  if(!drag)return
  const at=point(e)
  if(drag.mode==='item'){
   drag.delta=[at[0]-drag.from[0],at[1]-drag.from[1]]
   drag.item.setAttribute('transform',`translate(${drag.delta[0]} ${drag.delta[1]})`)
  }else{
   const last=drag.points.at(-1)
   if(Math.hypot(at[0]-last[0],at[1]-last[1])<3)return
   drag.points.push(at)
   svg.querySelector('.reference').setAttribute('points',polyline(drag.points))
  }
 }
 svg.onpointerup=svg.onpointercancel=()=>{
  if(!drag)return
  const done=drag
  drag=null
  if(done.mode==='item'){
   if(done.delta)move(done.key,done.delta)
  }else if(done.points.length>1)commit(done.points)
  draw()
 }
 return draw
}
