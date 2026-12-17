// Keep the playhead in the same part of the shot when its timing changes.
// Zero-length phases disappear, and a paused end frame stays at the end.
export function retime(time,previous,next){
 if(!previous||time<=0)return time
 let offset=0
 for(let i=0;i<previous.length;i++){
  if(time<previous[i])return offset+next[i]*(time/previous[i])
  time-=previous[i]
  offset+=next[i]
 }
 return offset
}
