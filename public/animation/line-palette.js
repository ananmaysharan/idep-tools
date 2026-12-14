// Stable ramps for every pen, including pens that only appear late in the
// animation. Reserve index zero for paper or transparent pixels.
export function linePalette(lines){
 const colors=[...new Set(lines.flatMap(l=>l.dot?[l.color,l.dotColor]:[l.color]))].map(hex=>hex.slice(1).match(/../g).map(v=>parseInt(v,16)))
 const palette=[[255,255,255]]
 const steps=Math.floor(255/colors.length)
 for(const color of colors){
  for(let i=1;i<=steps;i++)palette.push(color.map(v=>Math.round(255+(v-255)*i/steps)))
 }
 const cache=new Map()
 function nearest(r,g,b){
  const key=(r<<16)|(g<<8)|b
  if(cache.has(key))return cache.get(key)
  let best=1,min=Infinity
  for(let i=1;i<palette.length;i++){
   const c=palette[i],d=(r-c[0])**2+(g-c[1])**2+(b-c[2])**2
   if(d<min){min=d;best=i}
   if(!d)break
  }
  cache.set(key,best)
  return best
 }
 return {palette,nearest}
}
