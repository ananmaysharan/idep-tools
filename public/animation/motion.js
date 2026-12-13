// Phase covers a full round trip. Sample [0,1) to avoid holding either endpoint.
export function ease(t,curve){
 if(curve==='linear')return t
 if(curve==='smooth')return t*t*(3-2*t)
 return (1-Math.cos(Math.PI*t))/2
}
export function center(s,phase){
 const t=ease(1-Math.abs(2*phase-1),s.ease)
 return 960+(t-.5)*(1920-s.size)*s.travel/100
}
export function background(ctx,s){
 if(s.transparent)ctx.clearRect(0,0,1920,1080)
 else{
  ctx.fillStyle=s.bg
  ctx.fillRect(0,0,1920,1080)
 }
 if(s.frame)ctx.drawImage(s.frame,0,0)
}
export function draw(ctx,s,phase){
 background(ctx,s)
 ctx.fillStyle=s.ball
 ctx.beginPath()
 ctx.arc(center(s,phase),540,s.size/2,0,2*Math.PI)
 ctx.fill()
}
