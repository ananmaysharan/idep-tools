// Traced in notebook coordinates. Each crossing has two distinct tangents.
// Last three values mark the first crossing, crown and return in seconds
// from pen down, estimated from the drawing recording.
const gestures=[
 [[225,468],[258,435],[275,385],[262,385],[250,385],[223,432], .18,.43,.70],
 [[335,482],[400,425],[407,340],[376,340],[346,340],[302,444],1.07,1.37,1.69],
 [[458,432],[475,411],[478,354],[465,354],[452,354],[419,416],1.99,2.23,2.46],
 [[541,396],[558,380],[567,338],[555,338],[546,338],[518,375],2.81,3.01,3.24],
 [[641,355],[644,349],[646,334],[646,332],[644,334],[635,349],3.54,3.66,3.77]
]
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
const mix=(a,b,t)=>a+(b-a)*t
const plus=([x,y],[u,v],k=1)=>[x+k*u,y+k*v]
const sub=(a,b)=>plus(a,b,-1)
const distance=(a,b)=>Math.hypot(...sub(a,b))
function random(seed){
 let n=seed
 return ()=>{n=(Math.imul(1664525,n)+1013904223)>>>0;return n/2147483648-1}
}
export const origin=[192,692]
export const baseAspect=.34
// Shared tangents for the editor shadow and the animated outline.
export function coneGeometry({length,opening,depth=baseAspect*100,center=540,tip=origin}){
 const cx=tip[0]+length,ry=opening/2,rx=depth/100*ry
 const ux=-length/rx,uy=(tip[1]-center)/ry
 const mid=Math.atan2(uy,ux),span=Math.acos(1/Math.hypot(ux,uy))
 const point=a=>[cx+rx*Math.cos(a),center+ry*Math.sin(a)]
 return {cx,center,rx,ry,mid,span,point}
}
export const defaultColor='#0f0c11'
export const defaultCone={mode:'free',length:1500,opening:800}
export const stickerColors=['#ff6b0b','#29beff','#b5c327','#d1000f','#f098b1','#2d5737','#fefc00']
export function layer(i){
 const stops=[254,525,785,382,906,163,660,460,840,322,733,594]
 return {dot:false,dotSize:86,dotColor:stickerColors[i%stickerColors.length],color:defaultColor,rim:(i*137+312)%360,reach:100,wrapEdits:{},loops:5,x:1692-(i?Math.round(54*Math.sin(i*2.9)):0),y:stops[i%stops.length],
  start:i?+(4.45+(i-1)*.42).toFixed(2):0,duration:i?+(3.45+.33*Math.sin(i*7)).toFixed(2):4.1,
  seed:i*317,variation:72,scale:100,edits:{}}
}
function freePath(line,slide){
 const {loops,seed,x,y,edits}=line
 const rand=random(seed),amount=line.variation/100
 const scaleX=(x-origin[0])/529,scaleY=Math.min(2.84,scaleX*1.2)
 const sway=seed?amount:0
 // A separate seeded stream keeps the same gestures on replay and export.
 const explore=slide&&sway?random(Math.imul(seed,0x9e3779b1)):null
 const freedom=Math.min(1,sway/.72)
 const halfSpan=u=>u*defaultCone.opening/2*slide.opening/slide.strokeOpening
 const drift=y-origin[1]+154*scaleY
 const transform=([u,v])=>[origin[0]+(u-191)*scaleX,
  origin[1]+(v-496)*scaleY+drift*((u-191)/529)]
 const knots=[],segments=[],tips=[]
 const widthFactor=Math.min(1.28,5/loops)
 for(let i=0;i<loops;i++){
  const index=i===loops-1&&loops>=4?(seed?2+seed%2:4):i%4
  const [cross,a,b,tip,c,d,inTime,topTime,outTime]=gestures[index]
  const regular=(i+.42)/(loops+.28)
  const reference=loops===5?gestures[i][0]:cross
  const pos=loops===5?mix(regular,(reference[0]-191)/529,Math.min(1,amount/.72)):regular
  const u=191+529*(pos+.108*rand()*sway/loops)
  const base=496-154*(u-191)/529
  const v=base+mix(14,reference[1]-496+154*(reference[0]-191)/529,amount/.72)
    +sway*rand()*(12+25*pos)
  const center=transform([u,v])
  if(seed)center[1]+=pos*pos*65
  center[1]=clamp(center[1],75,1000)
  // Subsequent hands open out from a shared point. Move the large
  // gesture later in the phrase, keeping the recorded lead intact.
  const growth=seed?(.53+.78*pos):1
  const size=line.scale/100*growth
  const h=(cross[1]-tip[1])
  const targetH=mix(86,seed?mix(h,46+pos*62,.55):h,Math.min(1,amount/.72))
  let height=Math.min((center[1]-26)/scaleY,targetH*size*Math.sqrt(widthFactor)*(1+sway*rand()*.39))
  const spread=widthFactor*size*(1+sway*rand()*.4)*Math.sqrt(targetH/h)
  let slant=sway*rand()*.26
  if(slide){
   // Lean the first turns toward the rim, easing back to the original hand.
   const early=clamp(1-pos/.68,0,1)
   center[0]+=55*early
   const axisY=axis((center[0]-origin[0])/defaultCone.length)
   center[1]=mix(center[1],axisY+6,early)
   slant-=early*.24
   height*=1-.55*early-(i===1 ? .09 : 0)
  }
  let direction=1
  if(explore){
   // Spread crossings along the cone and throw loops to either side of its axis.
   const station=(i+.58+.48*explore())/(loops+.24)
   const fraction=clamp(station,.09,.89)
   center[0]=mix(center[0],origin[0]+fraction*defaultCone.length,freedom)
   const span=halfSpan(fraction)
   const level=explore()*(i ? .66 : .7)
   center[1]=mix(center[1],axis(fraction)+level*span,freedom)
   if(i?explore()<(level*.7+.28)*freedom:level>0)direction=-1
   height*=(1+.35*freedom*explore())*(i?1:1+.65*freedom)
   slant-=explore()*freedom*(i ? .62 : .14)
  }
  const offset=edits[i]||[0,0]
  const tipX=center[0]+((tip[0]-cross[0])*spread+slant*(tip[1]-cross[1]))*scaleX
  if(explore){
   // Fit the unedited crown at its actual horizontal position after leaning.
   const f=(tipX-origin[0])/defaultCone.length
   // Let the early turns breathe beyond the narrow tip of the diagram.
   const margin=freedom*42*clamp(1-f/.55,0,1)
   const room=halfSpan(f)*.97+margin+direction*(center[1]-axis(f))
   height=Math.min(height,Math.max(15,room)/scaleY)
  }
  const dx=clamp(offset[0],22-tipX,1898-tipX)
  const tipY=center[1]-direction*height*scaleY
  const dy=direction>0?clamp(offset[1],22-tipY,center[1]-14-tipY)
   :clamp(offset[1],center[1]+14-tipY,1058-tipY)
  const map=p=>{
   const [px,py]=sub(p,cross)
   const lift=-py/h
   const vx=(px*spread+slant*py)*scaleX
   return [center[0]+vx+lift*dx,center[1]-lift*(direction*height*scaleY-dy)]
  }
  const [A,B,T,C,D]=[a,b,tip,c,d].map(map)
  if(slide?.loopScale){
   // Scale a complete gesture about its station before joining the
   // strokes. This keeps the crossing closed and the loop proportional.
   const station=(center[0]-origin[0])/defaultCone.length
   const factor=slide.loopScale(station),cx=center[0],cy=axis(station)
   for(const point of [center,A,B,T,C,D]){
    point[0]=mix(cx,point[0],factor)
    point[1]=mix(cy,point[1],factor)
   }
  }
  tips.push(T)
  knots.push({center,A,B,T,C,D,inTime,topTime,outTime})
 }
 let prev=origin,time=0
 function curve(a,b,end,seconds){
  const inside=([u,v])=>{
   if(explore){
    const f=(u-origin[0])/defaultCone.length,r=halfSpan(f)+freedom*35*clamp(1-f/.55,0,1)
    v=clamp(v,axis(f)-r,axis(f)+r)
   }
   return [clamp(u,10,1910),clamp(v,10,1070)]
  }
  segments.push({p:prev,a:inside(a),b:inside(b),end,start:time,stop:time+seconds})
  time+=seconds
  prev=end
 }
 const along=(p,q,len)=>plus(p,sub(q,p),len/Math.max(1,distance(p,q)))
 for(let i=0;i<loops;i++){
  const {center,A,B,T,C,D,inTime,topTime,outTime}=knots[i]
  const gap=distance(center,prev)
  const join=i?inTime-knots[i-1].outTime:inTime
  const beat=join>0&&join<.55?join:.36
  if(!i)curve(plus(prev,[gap*.22,-gap*(slide ? .035 : .15)]),along(center,A,-.31*gap),center,beat)
  else{
   const last=knots[i-1]
   const reach=clamp(gap*.48,18,170)
   // On the slide, shorten the first downswing to clear the lower edge.
   const sag=[0,1.13,.65,.51,.46][Math.min(i,4)]*(1+rand()*sway*.25)*(seed ? .65+.45*i/loops:1)
   curve(along(prev,last.D,-reach*sag*(slide&&i===1 ? .72 : 1.47)),along(center,A,-reach*.85),center,beat)
  }
  const tempo=1+.13*sway*rand()
  curve(A,B,T,(topTime-inTime)*tempo)
  curve(C,D,center,(outTime-topTime)*tempo)
 }
 const last=knots.at(-1),end=[x,y],gap=distance(prev,end)
 curve(along(prev,last.D,-gap*.24),plus(end,[-gap*.43,gap*.18+(prev[1]-end[1])*.32]),end,.33)
 // Sample the curve into an arc-length clock. Spend more time near tight
 // changes of direction without ever pausing at the knots.
 const points=[{xy:origin,s:0,t:0}]
 let length=0,tail=0
 for(const {p,a,b,end,start,stop} of segments){
  tail=points.length-1
  const n=Math.max(12,Math.ceil((distance(p,a)+distance(a,b)+distance(b,end))/2))
  const begin=points.length-1
  for(let j=1;j<=n;j++){
   const t=j/n,u=1-t
   const xy=p.map((v,k)=>u**3*v+3*u*u*t*a[k]+3*u*t*t*b[k]+t**3*end[k])
   length+=distance(xy,points.at(-1).xy)
   points.push({xy,s:length})
  }
  for(let j=begin+1;j<points.length;j++){
   const f=(points[j].s-points[begin].s)/(length-points[begin].s||1)
   points[j].t=mix(start,stop,f)/time
  }
 }
 const times=points.map(p=>p.t)
 for(let i=1;i<points.length-1;i++){
  const p=points[i],r=Math.min(13,i,points.length-1-i)
  let sum=0
  for(let j=-r;j<=r;j++)sum+=times[i+j]
  p.t=sum/(2*r+1)
  // Low frequency hand drift is anchored to the stroke, never the clock.
  const k=p.s+seed
  const amp=amount*Math.min(1,p.s/(slide?45:18),(length-p.s)/18)
  p.xy=plus(p.xy,[Math.sin(k*.037)+.3*Math.sin(k*.138),
   1.35*Math.sin(k*.043)+.37*Math.sin(k*.18)],amp)
 }
 return {points,tips,length,tail}
}

// Free strokes stay in the original notebook space. Resize about the
// sloping centerline so the pen-down point never moves.
const axis=(u,tip=origin)=>mix(tip[1],540,u)
const aspect=cone=>cone.depth===undefined?baseAspect:cone.depth/100
function project([x,y],cone){
 const u=(x-origin[0])/defaultCone.length
 const tip=cone.tip??origin
 return [clamp(tip[0]+cone.length*u,10,1910),
  clamp(axis(u,tip)+(y-axis(u))*(cone.strokeOpening??cone.opening)/defaultCone.opening,10,1070)]
}
export function rimPoint(cone,degrees,reach=100){
 const a=degrees*Math.PI/180,r=cone.opening/2*(reach/100)
 return [(cone.tip??origin)[0]+cone.length+aspect(cone)*r*Math.cos(a),540+r*Math.sin(a)]
}
function notebookEnd(line,cone){
 const [x,y]=project([line.x,line.y],cone)
 return [clamp(Math.round(x),400,1908),clamp(Math.round(y),12,1068)]
}
export function endpoint(line,cone){
 if(cone.mode==='surface')return rimPoint(cone,line.rim,line.reach)
 if(line.freeEnd)return rimPoint(cone,line.freeEnd.rim,line.freeEnd.reach)
 return notebookEnd(line,cone)
}
function polar(cone,x,y,previous){
 const dx=(x-(cone.tip??origin)[0]-cone.length)/aspect(cone),dy=y-540
 const reach=Math.min(100,Math.round(200*Math.hypot(dx,dy)/cone.opening))
 const rim=reach?(Math.round(Math.atan2(dy,dx)*180/Math.PI)+360)%360:previous
 return {rim,reach}
}
export function endControls(line,cone){
 if(cone.mode==='surface')return {rim:line.rim,reach:line.reach}
 return line.freeEnd??polar(cone,...notebookEnd(line,cone),0)
}
export function moveInOval(line,cone,x,y){
 const target=polar(cone,x,y,endControls(line,cone).rim)
 if(cone.mode==='surface'){
  line.wrapPhase??=line.rim
  Object.assign(line,target)
 }else line.freeEnd=target
}
export function setEndpoint(line,cone,x,y){
 if(cone.mode==='surface')moveInOval(line,cone,x,y)
 else{
  delete line.freeEnd
  const tip=cone.tip??origin
  const u=(clamp(Math.round(x),400,1908)-tip[0])/cone.length
  line.x=origin[0]+u*defaultCone.length
  line.y=axis(u)+(clamp(Math.round(y),12,1068)-axis(u,tip))*defaultCone.opening/(cone.strokeOpening??cone.opening)
 }
}
export function pathFor(line,cone=defaultCone){
 if(cone.mode==='surface')return surfacePath(line,cone)
 // An endpoint dragged beyond a reduced cone can be outside the original
 // 1920 × 1080 notebook. Fit that stroke before applying the slide bounds.
 const x=clamp(line.x,400,1908),y=clamp(line.y,12,1068)
 const path=freePath({...line,x,y},cone.strokeOpening?cone:null)
 const end=notebookEnd(line,cone)
 const tip=cone.tip??origin
 const unchanged=tip===origin&&x===end[0]&&y===end[1]&&cone.opening===defaultCone.opening
 if(!line.freeEnd&&unchanged)return path
 const map=([px,py])=>{
  const u=(px-origin[0])/(x-origin[0])
  const lift=(py-mix(origin[1],y,u))*(cone.strokeOpening??cone.opening)/defaultCone.opening
  return [clamp(mix(tip[0],end[0],u),10,1910),clamp(mix(tip[1],end[1],u)+lift,10,1070)]
 }
 if(!unchanged)path.tips=path.tips.map(map)
 // Keep the drawn loops intact. Only release the final pen flick from
 // its original destination when the Free endpoint is placed on the oval.
 const target=endpoint(line,cone),delta=sub(target,end)
 let length=0
 path.points.forEach((p,i)=>{
  if(unchanged&&i<=path.tail){length=p.s;return}
  if(!unchanged)p.xy=map(p.xy)
  if(line.freeEnd&&i>path.tail){
   const t=(i-path.tail)/(path.points.length-1-path.tail)
   const [px,py]=plus(p.xy,delta,t*t*(3-2*t))
   p.xy=[clamp(px,10,1910),clamp(py,10,1070)]
  }
  if(i===path.points.length-1)p.xy=target
  if(i)length+=distance(path.points[i-1].xy,p.xy)
  p.s=length
 })
 path.length=length
 return path
}

// A projected helix expands from a point to an ellipse. Vary pitch and
// radius between turns, then steer just the final half-turn toward the
// chosen point. Keeping the winding phase separate prevents the whole
// drawing from spinning when an endpoint passes through the center.
function surfacePath(line,cone){
 const {loops,seed,rim,variation,scale,wrapEdits}=line
 const rand=random(seed),phase=rand()*Math.PI,phase2=rand()*Math.PI,phase3=rand()*Math.PI
 const amount=variation/100,tau=2*Math.PI,r=cone.opening/2
 const steps=320,points=[],tips=[]
 const winding=line.wrapPhase??rim
 const end=endpoint(line,cone),outer=rimPoint(cone,winding)
 const dx=end[0]-outer[0],dy=end[1]-outer[1]
 const tip=cone.tip??origin,ratio=aspect(cone)
 const pull=Math.min(1,Math.hypot(dx/ratio,dy)/r)
 let length=0,clock=0
 for(let j=0;j<=steps*loops;j++){
  const turn=j/steps,u=turn/loops,theta=turn*tau
  const a=winding*Math.PI/180+theta
  const fade=Math.sin(Math.PI*u)
  const pitch=amount*fade*(.22*Math.sin(1.31*turn+phase)+.12*Math.sin(3.75*turn+phase2))
  const v=clamp(u+pitch/loops,0,1)
  const wobble=amount*(.105*Math.sin(theta*.73+phase)+.064*Math.cos(theta*1.34+phase2)+.024*Math.sin(theta*2.6+phase3))
  const falloff=Math.min(1,(1-u)*loops*2)
  const size=1+((scale/100-1)+wobble)*falloff**2*(3-2*falloff)
  const radius=v*r*size
  const edit=wrapEdits[Math.floor(turn)]||[0,0]
  const weight=Math.sin(Math.PI*turn)**2
  const jitter=amount*Math.min(1,j/12,(loops*steps-j)/12)
  const lean=amount*fade*(.115*Math.sin(1.28*turn+phase3)+.055*Math.cos(theta*.7+phase2))
  const x=tip[0]+cone.length*v+radius*(ratio*Math.cos(a)+lean*Math.sin(a))+edit[0]*weight
  const y=axis(v,tip)+radius*Math.sin(a)+edit[1]*weight
  // Gradually release the spiral's curvature as the pen moves inward.
  const blend=(1-falloff)**2*(1+2*falloff)
  const bendX=blend*(dx+pull*(outer[0]-x))
  const bendY=blend*(dy+pull*(outer[1]-y))
  const xy=j===steps*loops?end:[
   clamp(x+bendX+jitter*(1.45*Math.sin(length*.035+phase)+.34*Math.sin(length*.151)),10,1910),
   clamp(y+bendY+jitter*(1.65*Math.sin(length*.031+phase2)+.32*Math.sin(length*.16)),10,1070)]
  if(j%steps===steps/2)tips.push(xy)
  if(j){
   const ds=distance(xy,points[j-1].xy)
   length+=ds
   // Blend wrist tempo with arc length so outer turns have time to breathe.
   clock+=(ds+1.4)*(1+.18*Math.sin(a)**2+.13*amount*Math.sin(theta*.8+phase))
  }
  points.push({xy,s:length,t:clock})
 }
 for(const p of points)p.t/=clock
 return {points,tips,length}
}
