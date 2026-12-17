import {defaults,currentBlocks,textSettings,wordStyle,headingStyle} from './blocks.js'

// A circle drawn by hand next to the word, passing the five blocks of the
// design cycle. The pen starts at nine o'clock, right of the word, and goes
// anticlockwise: Absorb, Reflect, Synthesize, Probe, Produce, then closes.
const clamp=v=>Math.max(0,Math.min(1,v))
const smooth=v=>{const t=clamp(v);return t*t*(3-2*t)}
// Degrees swept from the start, per block in blocks.js order, at equal steps.
// The word sits in the gap between Absorb and Produce.
export const blockAngles=[324,252,180,108,36]
export const overshoot=24

// Radius as the hand drifts: a slight oval and a soft wobble. It repeats every
// turn, so the end runs back over the start and closes the circle.
function radius(R,wobble,a){
 const f=t=>.032*Math.cos(2*t+.9)+.011*Math.sin(3*t+1.3)+.007*Math.sin(5*t+.4)
 return R*(1+wobble*(f(a)-f(0)))
}

// A polyline with arc length: point and unit tangent at any distance,
// extended straight past both ends for the nib's round caps.
export function track(points){
 const lengths=[0]
 for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]))
 const n=points.length-1,length=lengths[n]
 function at(d){
  if(d<=0||d>=length){
   const [i,j]=d<=0?[0,1]:[n-1,n]
   const t=[points[j][0]-points[i][0],points[j][1]-points[i][1]],m=Math.hypot(...t)||1
   const base=d<=0?points[0]:points[n],over=d<=0?d:d-length
   return {x:base[0]+t[0]/m*over,y:base[1]+t[1]/m*over,tx:t[0]/m,ty:t[1]/m}
  }
  let lo=0,hi=n
  while(hi-lo>1){const mid=(lo+hi)>>1;if(lengths[mid]<=d)lo=mid;else hi=mid}
  const f=(d-lengths[lo])/((lengths[lo+1]-lengths[lo])||1)
  const p=points[lo],q=points[lo+1]
  const tx=q[0]-p[0],ty=q[1]-p[1],m=Math.hypot(tx,ty)||1
  return {x:p[0]+tx*f,y:p[1]+ty*f,tx:tx/m,ty:ty/m}
 }
 // Distance along the path where it passes (x, y). If the line passes it
 // more than once at a similar distance, the first pass counts.
 function nearest(x,y){
  const gaps=[],at=[]
  for(let i=0;i<n;i++){
   const [ax,ay]=points[i],[bx,by]=points[i+1]
   const vx=bx-ax,vy=by-ay,l2=vx*vx+vy*vy||1
   const t=Math.max(0,Math.min(1,((x-ax)*vx+(y-ay)*vy)/l2))
   gaps.push(Math.hypot(ax+vx*t-x,ay+vy*t-y))
   at.push(lengths[i]+t*Math.sqrt(l2))
  }
  const least=Math.min(...gaps)
  for(let i=0;i<n;i++){
   const low=(i===0||gaps[i]<=gaps[i-1])&&(i===n-1||gaps[i]<=gaps[i+1])
   if(low&&gaps[i]<=least+40)return at[i]
  }
  return at[gaps.indexOf(least)]
 }
 return {points,length,at,nearest}
}

// Fit a circle to a sketched loop: an algebraic least-squares fit, refitted
// without the points far off it, such as a lead-in from the word.
function fitCircle(line){
 let pts=line
 let fit
 for(let pass=0;pass<4;pass++){
  let sx=0,sy=0,sxx=0,syy=0,sxy=0,sxz=0,syz=0,sz=0
  for(const [x,y] of pts){
   const z=x*x+y*y
   sx+=x;sy+=y;sxx+=x*x;syy+=y*y;sxy+=x*y;sxz+=x*z;syz+=y*z;sz+=z
  }
  const n=pts.length
  // Solve for D, E, F in x²+y²+Dx+Ey+F=0.
  const A=[[sxx,sxy,sx],[sxy,syy,sy],[sx,sy,n]],B=[-sxz,-syz,-sz]
  const det=m=>m[0][0]*(m[1][1]*m[2][2]-m[1][2]*m[2][1])-m[0][1]*(m[1][0]*m[2][2]-m[1][2]*m[2][0])+m[0][2]*(m[1][0]*m[2][1]-m[1][1]*m[2][0])
  const d=det(A)
  const col=i=>A.map((row,r)=>row.map((v,c)=>c===i?B[r]:v))
  const [D,E,F]=[0,1,2].map(i=>det(col(i))/d)
  const cx=-D/2,cy=-E/2
  fit={x:cx,y:cy,r:Math.sqrt(cx*cx+cy*cy-F)}
  const kept=line.filter(([x,y])=>Math.abs(Math.hypot(x-fit.x,y-fit.y)-fit.r)<fit.r*.18)
  if(kept.length<8||kept.length===pts.length)break
  pts=kept
 }
 return fit
}

// Where a block's letters actually are: from the heading's cap height to the
// foot of the word's descenders, rather than the full line spacing.
export function inkBox(b){
 const head=b.y-b.height/2+b.line/2
 return {x0:b.x-b.width/2,x1:b.x+b.width/2,y0:head-.38*b.size,y1:head+b.gap+.5*b.size*wordStyle.scale}
}
// Extra distance from the line for particular blocks, in slide pixels.
const nudge={Synthesize:8}

// Five blocks around a drawn line, or by default a hand-drawn circle right of
// the word. A block placed in the layout editor keeps its spot; the pen
// slows where the line passes closest to it.
export function circlePath(s,measure){
 const {size,leading,tracking}=s.text??textSettings()
 const line=size*leading
 const gap=size*wordStyle.gap
 const sized=(s.blocks??currentBlocks()).map(([heading,...words])=>({heading,words,line,gap,size,height:line+gap,
  width:Math.max(measure(heading,headingStyle.weight,size,tracking),...words.map(w=>measure(w,wordStyle.weight,size*wordStyle.scale,tracking)))}))
 let path,place
 if(s.layout?.line?.length>2){
  // The sketch sets the circle; the pen draws a smooth one. It leaves the
  // word along a tangent, joins the circle below, goes once round
  // anticlockwise and runs a little past its start.
  const fit=fitCircle(s.layout.line)
  const wobble=(s.wobble??50)/50
  const start=[s.lineX+12,s.centerY]
  const dx=start[0]-fit.x,dy=start[1]-fit.y,far=Math.hypot(dx,dy)
  const points=[]
  let join
  if(far>fit.r*1.02){
   const toward=Math.atan2(dy,dx),open=Math.acos(fit.r/far)
   const options=[toward+open,toward-open].map(a=>({a,y:fit.y+fit.r*Math.sin(a)}))
   join=options.sort((p,q)=>q.y-p.y)[0].a
   const jx=fit.x+fit.r*Math.cos(join),jy=fit.y+fit.r*Math.sin(join)
   // Leave the word heading right, then bend down into the circle along its
   // direction of travel there, as the sketch does.
   const lead=Math.hypot(jx-start[0],jy-start[1])
   const tx=Math.sin(join),ty=-Math.cos(join)
   const c1=[start[0]+lead*.45,start[1]],c2=[jx-tx*lead*.4,jy-ty*lead*.4]
   const steps=Math.ceil(lead/2)
   for(let i=0;i<steps;i++){
    const u=i/steps,v=1-u
    points.push([v*v*v*start[0]+3*v*v*u*c1[0]+3*v*u*u*c2[0]+u*u*u*jx,v*v*v*start[1]+3*v*v*u*c1[1]+3*v*u*u*c2[1]+u*u*u*jy])
   }
  }else join=Math.atan2(dy,dx)
  const span=2*Math.PI+overshoot*Math.PI/180
  for(let i=0;i<=3000;i++){
   const a=span*i/3000,r=radius(fit.r,wobble,a)
   points.push([fit.x+r*Math.cos(join-a),fit.y+r*Math.sin(join-a)])
  }
  path=track(points)
  Object.assign(path,{center:[fit.x,fit.y],R:fit.r})
  // A block's rough position only sets its direction from the centre.
  place=(b,k)=>{
   // Layouts name blocks by their default heading, so renames keep their spot.
   const rough=s.layout.blocks?.[b.heading]??s.layout.blocks?.[defaults[k][0]]
   const a=rough?Math.atan2(rough[1]-fit.y,rough[0]-fit.x):join-blockAngles[k]*Math.PI/180
   return clear([fit.x,fit.y],[Math.cos(a),Math.sin(a)],b,fit.r,points)
  }
 }else{
  const R=s.radius,wobble=(s.wobble??50)/50
  // Leave a little air between the word and the stroke, which closes here.
  const center=[s.lineX+18+R,s.centerY]
  const span=2*Math.PI+overshoot*Math.PI/180
  // Anticlockwise on screen from nine o'clock.
  const angle=a=>Math.PI-a
  const points=[]
  for(let i=0;i<=3000;i++){
   const a=span*i/3000,r=radius(R,wobble,a)
   points.push([center[0]+r*Math.cos(angle(a)),center[1]+r*Math.sin(angle(a))])
  }
  path=track(points)
  Object.assign(path,{center,R,span,radius:a=>radius(R,wobble,a)})
  // Each block sits just outside the circle, beside its stop, stepped out
  // until every corner clears the stroke.
  place=(b,k)=>{
   const a=blockAngles[k]*Math.PI/180
   return clear(center,[Math.cos(angle(a)),Math.sin(angle(a))],b,radius(R,wobble,a),points)
  }
 }
 const blocks=sized.map((b,k)=>{
  const [x,y]=place(b,k)
  return {...b,x,y,stop:path.nearest(x,y)}
 })
 function clear(center,dir,b,r,points){
  // Step out along the direction until the letters themselves keep the same
  // small gap from the stroke as every other block, plus any nudge.
  const want=s.thickness/2+12+(nudge[b.heading]??0)
  const half=Math.min(b.width/2/Math.max(1e-6,Math.abs(dir[0])),b.height/2/Math.max(1e-6,Math.abs(dir[1])))
  let out=r+want+half*.6
  for(let i=0;i<40;i++){
   const x=center[0]+dir[0]*out,y=center[1]+dir[1]*out
   const ink=inkBox({...b,x,y})
   let gap=Infinity
   for(let j=0;j<points.length;j+=3){
    const [px,py]=points[j]
    gap=Math.min(gap,Math.hypot(Math.max(ink.x0-px,0,px-ink.x1),Math.max(ink.y0-py,0,py-ink.y1)))
   }
   if(Math.abs(gap-want)<.5)break
   out+=want-gap
  }
  return [center[0]+dir[0]*out,center[1]+dir[1]*out]
 }
 // Blocks in the order the pen meets them.
 const order=blocks.map((_,k)=>k).sort((i,j)=>blocks[i].stop-blocks[j].stop)
 return Object.assign(path,{blocks,order})
}

// The pen never stops. It sets off gently, slows as it passes each block so
// the words can be read, picks up again, and eases to a lift at the end.
// Draw is the travel time; each block adds exactly its pause on top, spread
// smoothly either side of it, so the pen glides past rather than halting.
const erf=x=>{
 const t=1/(1+.3275911*Math.abs(x))
 const y=1-((((1.061405429*t-1.453152027)*t+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-x*x)
 return x<0?-y:y
}
// The pen rests on the paper only briefly before setting off; the dot keeps
// soaking out as the line leaves it. Both are part of the draw time.
export const touchdown=.12,soak=.32
export function schedule(path,draw,pause=1.6){
 const steps=4000,spread=45
 const times=new Float64Array(steps+1)
 const speed=d=>{
  // Ease off the word over the first stretch, and into the lift at the end.
  const start=.18+.82*smooth(d/200),end=Math.sqrt(clamp((path.length-d)/140))
  return Math.max(.02,Math.min(start,end))
 }
 for(let i=1;i<=steps;i++){
  const d=(i-.5)/steps*path.length
  times[i]=times[i-1]+1/speed(d)
 }
 const scale=Math.max(.1,draw-touchdown)/times[steps]
 const settle=path.blocks.map(b=>{
  const from=erf(-b.stop/(spread*Math.SQRT2)),to=erf((path.length-b.stop)/(spread*Math.SQRT2))
  return d=>pause*(erf((d-b.stop)/(spread*Math.SQRT2))-from)/(to-from)
 })
 for(let i=0;i<=steps;i++){
  const d=i/steps*path.length
  times[i]=touchdown+times[i]*scale+settle.reduce((sum,f)=>sum+f(d),0)
 }
 const duration=times[steps]
 const timeAt=d=>{
  const f=clamp(d/path.length)*steps,i=Math.min(steps-1,Math.floor(f))
  return times[i]+(times[i+1]-times[i])*(f-i)
 }
 function pen(t){
  if(t<=touchdown)return 0
  if(t>=duration)return path.length
  let lo=0,hi=steps
  while(hi-lo>1){const mid=(lo+hi)>>1;if(times[mid]<=t)lo=mid;else hi=mid}
  return (lo+(t-times[lo])/(times[lo+1]-times[lo]))/steps*path.length
 }
 return {duration,pen,timeAt}
}

// Follow the pen with a light, slightly lagging hand, leaning toward a block
// as the nib passes it. Offsets are relative to the framing at the end of the
// zoom. The spring keeps running after the stroke so the zoom out can blend
// out of it without a jolt.
export function follow(path,plan,landing,after,half=[192,108]){
 const rate=120,steps=Math.ceil((plan.duration+after)*rate)
 const omega=2*Math.PI*1.5
 const start=path.at(0)
 const shift=[landing[0]-start.x,landing[1]-start.y]
 const target=t=>{
  const d=plan.pen(t),p=path.at(d)
  const v=(plan.pen(t+.02)-plan.pen(t-.02))/.04
  let x=p.x+p.tx*v*.12,y=p.y+p.ty*v*.12
  // Near a block, frame the nib and the whole block together.
  for(const b of path.blocks){
   const w=Math.exp(-(((d-b.stop)/150)**2))
   const cx=(Math.min(p.x,b.x-b.width/2)+Math.max(p.x,b.x+b.width/2))/2
   const cy=(Math.min(p.y,b.y-b.height/2)+Math.max(p.y,b.y+b.height/2))/2
   x+=(cx-x)*w
   y+=(cy-y)*w
  }
  // Never lean so far that the nib nears the edge of the frame.
  x=Math.max(p.x-half[0]*.8,Math.min(p.x+half[0]*.8,x))
  y=Math.max(p.y-half[1]*.8,Math.min(p.y+half[1]*.8,y))
  const keep=1-smooth(d/200)
  return [x+shift[0]*keep,y+shift[1]*keep]
 }
 const table=new Float64Array((steps+1)*2)
 let [x,y]=landing,vx=0,vy=0
 for(let i=0;i<=steps;i++){
  // Aim where the pen will be one spring lag ahead, so the camera arrives
  // with it instead of trailing behind.
  const [gx,gy]=target(i/rate+2/omega)
  table[2*i]=x-landing[0]
  table[2*i+1]=y-landing[1]
  for(let k=0;k<4;k++){
   const dt=1/rate/4
   vx+=(omega*omega*(gx-x)-2*omega*vx)*dt
   vy+=(omega*omega*(gy-y)-2*omega*vy)*dt
   x+=vx*dt
   y+=vy*dt
  }
 }
 // Offset at a time in seconds from the start of the stroke.
 return t=>{
  const f=Math.max(0,Math.min(steps,t*rate)),i=Math.min(steps-1,Math.floor(f)),g=f-i
  return [table[2*i]+(table[2*i+2]-table[2*i])*g,table[2*i+1]+(table[2*i+3]-table[2*i+1])*g]
 }
}

// The blocks are printed on the sheet, but each is only switched on once the
// camera has moved close enough that it is out of frame, so none shows in the
// wide opening and none ever pops in on screen. view(time) gives the camera
// centre and visible half size at a shot time.
export function printAt(path,view,from,to){
 return path.blocks.map(b=>{
  for(let t=from;t<=to;t+=1/120){
   const {x,y,w,h}=view(t)
   if(b.x+b.width/2<x-w||b.x-b.width/2>x+w||b.y+b.height/2<y-h||b.y-b.height/2>y+h)return t
  }
  return to
 })
}

// The whole diagram, the word included, with a margin, for the zoom out.
export function overview(path,s,margin=10){
 let x0=s.leftEdge,x1=s.lineX,y0=s.centerY-s.size,y1=s.centerY+s.size
 for(const b of path.blocks){
  x0=Math.min(x0,b.x-b.width/2);x1=Math.max(x1,b.x+b.width/2)
  y0=Math.min(y0,b.y-b.height/2);y1=Math.max(y1,b.y+b.height/2)
 }
 for(let d=0;d<=path.length;d+=8){
  const p=path.at(d)
  x0=Math.min(x0,p.x);x1=Math.max(x1,p.x);y0=Math.min(y0,p.y);y1=Math.max(y1,p.y)
 }
 const grow=1+2*margin/100
 const zoom=Math.min(1920/((x1-x0)*grow),1080/((y1-y0)*grow))
 // Keep the view on the sheet so its edge never shows.
 const fit=(c,half,size)=>zoom<=1?size/2:Math.max(half/zoom,Math.min(size-half/zoom,c))
 return {x:fit((x0+x1)/2,960,1920),y:fit((y0+y1)/2,540,1080),zoom}
}

// The Text morph blur: the old word lifts and blurs out, the new one rises
// into place. Same curve and proportions as the Text morph tab.
export function bezier(x1,y1,x2,y2){
 return t=>{
  if(t<=0||t>=1)return clamp(t)
  let lo=0,hi=1
  for(let i=0;i<30;i++){
   const u=(lo+hi)/2,v=1-u
   if(3*v*v*u*x1+3*v*u*u*x2+u*u*u<t)lo=u
   else hi=u
  }
  const u=(lo+hi)/2,v=1-u
  return 3*v*v*u*y1+3*v*u*u*y2+u*u*u
 }
}
const morphEase=bezier(.23,1,.32,1)
// Each block shows from its print time, holding its first word until its
// cue: once the camera has arrived and the pen has slowed beside it. From
// then its words change on the Text morph beat with its effect: blur rises a
// word in and lifts the old one out, mask slides them through the line, roll
// turns them over. t is the shot time.
export function blockItems(path,printed,t,style=textSettings(),cues=printed,settleBy=Infinity){
 const {size,tracking,morph,blur,cycle,effects}=style
 const masked=effects.includes('mask'),rolling=effects.includes('roll'),blurred=effects.includes('blur')
 const rise=.444444*size,pivot=.6*size
 const items=[]
 path.blocks.forEach((b,k)=>{
  const shown=t-printed[k]
  if(shown<0)return
  const top=b.y-b.height/2
  const base={size,tracking,x:b.x,align:'center',alpha:1,blur:0,dy:0}
  items.push({...base,text:b.heading,weight:headingStyle.weight,y:top+b.line/2})
  const y=top+b.line/2+b.gap
  base.size=size*wordStyle.scale
  base.color=wordStyle.color
  const cued=t-cues[k]
  // Only start a change if its incoming word can finish before the hold.
  const last=Math.min(cued,settleBy-cues[k]-(effects.length?morph:0))
  const changes=last<0?0:1+Math.floor(last/cycle)
  const word=i=>b.words[i%b.words.length]
  const since=cued<0?Infinity:cued-(changes-1)*cycle
  if(!changes||!effects.length||since>=morph){
   items.push({...base,text:word(changes),weight:wordStyle.weight,y})
   return
  }
  // p runs 0 to 1 over the morph; away is 1 when a word is fully out.
  const shape=(text,p,entering)=>{
   const away=entering?1-p:p
   const item={...base,text,weight:wordStyle.weight,y}
   if(blurred)item.blur=blur*away
   if(masked){
    // The band stops at the heading, so a sliding word never crosses it.
    item.dy=(entering?1:-1)*b.gap*away
    item.clip=[y-b.gap/2,y+b.gap/2]
   }else if(!rolling)item.dy=(entering?1:-1)*rise*away
   if(rolling){
    const angle=away*Math.PI/2
    item.scaleY=Math.cos(angle)
    if(!masked)item.dy=(entering?1:-1)*pivot*Math.sin(angle)
    item.alpha=entering?Math.min(1,p/.4):p<.6?1:1-(p-.6)/.4
   }else if(!masked)item.alpha=1-away
   return item
  }
  const exitTime=masked||rolling?morph:morph*180/280
  const out=morphEase(clamp(since/exitTime))
  if(out<1)items.push(shape(word(changes-1),out,false))
  items.push(shape(word(changes),morphEase(clamp(since/morph)),true))
 })
 return items
}
