// Orthographic view of a right circular cone. Local X runs down its axis,
// Y is vertical and Z measures depth across a circular section. The yaw
// projects the circular opening onto the exact ellipse on the cover.
export function coneVolume(cone){
 const [x0,y0]=cone.tip,L=cone.length,ry=cone.opening/2,rx=ry*cone.depth/100
 // At the slider's narrowest settings the ellipse can be wider than tall.
 // Compress Y in the projection to keep a valid yaw in that case.
 const R=Math.max(ry,rx*1.01),scale=ry/R
 const sin=rx/R,cos=Math.sqrt(1-sin*sin),A=L*L-rx*rx
 const project=([x,y,z])=>[x0+x*cos-z*sin,y0+y*scale,x*sin+z*cos]
 // Intersect an orthographic viewing ray with the two walls, then trim
 // the front intersection to the plane of the open end.
 function ray(px,py){
  const x=px-x0,y=(py-y0)/scale
  const disc=R*R*x*x-A*y*y
  if(x<=0||disc<0||Math.abs(y)>R)return null
  const center=x*R*rx/A,half=L*Math.sqrt(disc)/A
  const far=center-half,wall=center+half,plane=(L-x)/sin
  if(plane<far)return null
  const near=Math.min(wall,plane)
  const u=(x+wall*sin)/L
  return {far,near,open:plane<wall,normal:wall/(R*u),vertical:y/(R*u)}
 }
 function lift(px,py,phase,seed){
  const x=px-x0,y=(py-y0)/scale,hit=ray(px,py)
  // Each loop travels through a different chord. Keep the hand-drawn
  // projection, including the few gestures that pass outside the wall.
  const t=.5+.39*Math.sin(phase*2*Math.PI+seed*2.4)
  const z=hit?hit.far+(hit.near-hit.far)*t:Math.min(x*R*rx/A,(L-x)/sin)
  const point=[(x+sin*z)/cos,y,z]
  const distance=hit?(hit.near-z)/cos:0
  return {point,distance}
 }
 return {project,ray,lift}
}
