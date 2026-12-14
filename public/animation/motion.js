export const quartCSS='cubic-bezier(0.77, 0, 0.175, 1)'

// CSS time is the curve's x coordinate. Invert x before evaluating y.
function quart(t){
 if(t===0||t===1)return t
 let lo=0,hi=1
 for(let i=0;i<40;i++){
  const u=(lo+hi)/2,v=1-u
  const x=3*v*v*u*.77+3*v*u*u*.175+u*u*u
  if(x<t)lo=u
  else hi=u
 }
 const u=(lo+hi)/2
 return u*u*(3-2*u)
}

export function ease(t,curve){
 if(curve==='quart')return quart(t)
 if(curve==='linear')return t
 if(curve==='smooth')return t*t*(3-2*t)
 return (1-Math.cos(Math.PI*t))/2
}
export function center(s,phase){
 // Restart the easing on each leg, including for asymmetric curves.
 const t=phase<.5?ease(2*phase,s.ease):1-ease(2*phase-1,s.ease)
 const width=s.width??1920
 return width/2+(t-.5)*(width-s.size)*s.travel/100
}
export function background(ctx,s){
 const {width,height}=s
 if(s.transparent)ctx.clearRect(0,0,width,height)
 else{
  ctx.fillStyle=s.bg
  ctx.fillRect(0,0,width,height)
 }
 if(s.frame){
  const scale=Math.min(width/s.frame.width,height/s.frame.height)
  const w=s.frame.width*scale,h=s.frame.height*scale
  ctx.drawImage(s.frame,(width-w)/2,(height-h)/2,w,h)
 }
}
// One unit of speed is a four-second round trip. Integrate speed over
// each half of the ramp so changing speed never resets the ball's position.
export function timing({initial,middle,finish,ramp}){
 const startRate=initial/4,midRate=middle/4,endRate=finish/4
 const slow=2/startRate
 const first=ramp*(startRate+midRate)/4
 const cycles=first+ramp*(midRate+endRate)/4
 // End on the left turnaround, holding the final speed for about 3 seconds.
 const hold=(Math.max(Math.ceil(cycles+.5*endRate),Math.round(cycles+3*endRate))-cycles)/endRate
 return {slow,startRate,midRate,endRate,first,cycles,hold,total:slow+ramp+hold}
}
export function sample(s,seconds){
 const {slow,startRate,midRate,endRate,first,cycles,total}=s.timing
 let t=seconds%total
 if(t<0)t+=total
 const elapsed=t-slow
 let turns,speed
 if(elapsed<0){
  turns=t*startRate
  speed=startRate
 }else if(elapsed<s.ramp){
  const half=s.ramp/2,second=elapsed>=half
  const u=second?(elapsed-half)/half:elapsed/half
  const a=second?midRate:startRate,b=second?endRate:midRate
  turns=2+(second?first:0)+half*(a*u+(b-a)*u**3*(1-u/2))
  speed=a+(b-a)*u*u*(3-2*u)
 }else{
  turns=2+cycles+(elapsed-s.ramp)*endRate
  speed=endRate
 }
 return {x:center(s,turns%1),speed}
}
export function draw(ctx,s,phase){
 const seconds=phase*s.total
 const now=sample(s,seconds)
 background(ctx,s)
 // Keep the trail compact even during the fastest swings.
 const interval=Math.min(.012,.006/now.speed)
 ctx.fillStyle=s.ball
 for(let i=s.trail?5:0;i>=0;i--){
  const dot=i?sample(s,Math.max(0,seconds-i*interval)):now
  ctx.globalAlpha=i ? .32*(1-i/6):1
  ctx.beginPath()
  ctx.arc(dot.x,s.height/2,s.size/2*(1-i*.09),0,2*Math.PI)
  ctx.fill()
 }
 return now
}
