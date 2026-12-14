"""Adapt the site's live preview and renderer for the plugin's offline iframe."""
from pathlib import Path
root=Path(__file__).parent
s=(root.parent/'public/index.html').read_text()
def swap(start,end,new):
 global s
 a=s.index(start); b=s.index(end,a)
 s=s[:a]+new+s[b:]
swap('</style>','<main>', '''body{font-size:12px;max-width:none}
main{padding:10px 14px;gap:8px;max-width:none}
canvas{max-height:126px;width:auto;max-width:100%;margin:auto}
nav{margin-top:6px}
aside{border:0;padding:0}
section{padding:5px 0}
.control{grid-template-columns:68px 1fr 58px;gap:8px;margin:2px 0 0}
input[type=range]{height:21px}
.value{height:23px;font-size:11px}
h2{font-size:13px}
.colors{margin:8px 0 0;grid-template-columns:repeat(8,1fr)}
.swatch,#add{max-width:30px}
button,#prev{height:30px}
#scale,small svg{display:none}
fig-content,fig-footer{display:block}
fig-footer{position:sticky;bottom:0;background:var(--figma-color-bg,#fff);color:var(--figma-color-text,#222);padding:10px 14px;border-top:1px solid #ddd}
#status:empty{display:none}
#status{display:block;line-height:16px;font-size:12px;margin-bottom:5px}
#run{width:100%;height:34px}
button#run{background:#202020;color:white}
.modes{display:flex;gap:3px;background:#f0f0ed;padding:3px;margin:8px 14px 0}
.modes button{flex:1;font-size:12px;height:28px;color:#555}
.modes button[aria-pressed=true]{background:white;color:#151515;font-weight:650}
#tray{display:none}
.singles .workspace,.singles .control:has(#count),.singles .control:has(#group){display:none}
.singles #tray{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;max-height:234px;overflow:auto;padding:3px}
.stamp{height:auto;aspect-ratio:1;padding:0;cursor:pointer;background:#f8f8f6;user-select:none}
.stamp:active img{transform:scale(.96)}
.stamp img{display:block;width:96%;pointer-events:none}
.singles #palette{order:-1}
.singles aside{display:flex;flex-direction:column}
.singles #layout{border-top:1px solid var(--line)}
.singles #palette{border:0}
</style>
<body><fig-content>
<div class="modes"><button id="patternMode" aria-pressed="true">Pattern</button><button id="singleMode" aria-pressed="false">Single stickers</button></div>

''')
s=s.replace('<main>', '<main><div id="tray" aria-label="Single stickers"></div>')
swap('<button id="save"', '<script>', '''</aside></main></fig-content>
<fig-footer sticky><label id="status" role="status"></label><button id="fit" hidden>Fit to slide</button><button id="run">Insert stickers</button></fig-footer>
''')
s=s.replace("['alpha','Opacity',0,","['alpha','Opacity',1,")
s=s.replace("setProperty('--ratio',w/h)","setProperty('--ratio',width/height)")
s=s.replace("function render(target=canvas,scale=1){","function* draw(target,scale,tiles,single){")
s=s.replace("const [width,height]=dimensions(), w=width*scale,h=height*scale","const [width,height]=dimensions()")
s=s.replace("opacity=$('#alpha').value/100","opacity=tiles?1:$('#alpha').value/100")
s=s.replace(" if(target.width", """ const side=d+20,w=scale*(tiles?side:width),h=scale*(tiles?side:height)
 if(target.width""")
s=s.replace("for(const {x,y,color} of dots){","""for(const dot of dots){
  const color=dot.color, x=tiles?side/2:dot.x, y=tiles?side/2:dot.y
  if(tiles)data.fill(0)""")
s=s.replace(' ctx.putImageData(frame,0,0)',' ctx.putImageData(frame,0,0)')
swap('    data[i+3]=255*total','function update()', '''    data[i+3]=255*total
   }
  }
  if(tiles){
   ctx.putImageData(frame,0,0)
   yield {x:dot.x-side/2,y:dot.y-side/2,size:side,color}
  }
 }
 if(!tiles)ctx.putImageData(frame,0,0)
}
function render(){if(singles)renderTray();else draw(canvas,1,false).next()}
''')
swap("$('#save').onclick",'</script>',"""// Figma can relay replies through an intermediate sandbox window.
const session=crypto.getRandomValues(new Uint32Array(4)).join('-')
let sequence=0,timer
function post(message){
 clearTimeout(timer)
 const request=session+'-'+(++sequence)
 parent.postMessage({pluginMessage:{...message,request}},'*')
 if(message.type!=='abort')timer=setTimeout(()=>{
  post({type:'abort'})
  fail('Figma did not respond. Try again or reopen the plugin.')
 },15000)
}
const run=$('#run'),statusLine=$('#status')
let tiles,done,total,busy=false,isSlides=false
const tile=document.createElement('canvas')
function lock(value){
 busy=value
 $('main').inert=value
 run.toggleAttribute('disabled',value)
}
function fail(message){
 lock(false)
 statusLine.textContent=message
}
$('#fit').onclick=()=>{
 if(busy)return
 lock(true)
 post({type:'fit'})
}
run.onclick=()=>{
 if(busy)return
 closeEditor()
 const [width,height]=dimensions()
 total=+$('#count').value
 done=0
 tiles=draw(tile,2,true)
 lock(true)
 statusLine.textContent='Preparing stickers…'
 post({type:'start',width,height,count:total,alpha:$('#alpha').value/100})
}
window.onmessage=async event=>{
 const m=event.data?.pluginMessage
 if(m?.type==='placed'&&m.request?.startsWith(session+'-')){
  const entry=stamps.get(m.key)
  if(entry)entry.hash=m.hash
  if(m.request===session+'-'+sequence){
   clearTimeout(timer)
   if(singles)statusLine.textContent='Sticker added.'
  }
  return
 }
 if(!m||m.request!==session+'-'+sequence)return
 clearTimeout(timer)
 if(m.type==='mode'){
  canFit=m.canFit
  $('#fit').hidden=singles||!canFit
  isSlides=m.slides
  $('#format').disabled=isSlides
  if(isSlides){$('#format').selectedIndex=0;update()}
 }else if(m.type==='next'&&busy){
  const batchId=sequence
  timer=setTimeout(()=>{
   post({type:'abort'})
   fail('Sticker rendering timed out. Try a smaller diameter.')
  },15000)
  try{
   const items=[]
   while(items.length<6&&done<total){
    const sticker=tiles.next().value
    const blob=await new Promise(resolve=>tile.toBlob(resolve,'image/png'))
    if(batchId!==sequence)return
    if(!blob||!sticker)throw Error()
    items.push({...sticker,png:new Uint8Array(await blob.arrayBuffer())})
    if(batchId!==sequence)return
    done++
   }
   statusLine.textContent='Preparing '+done+' of '+total+' stickers…'
   post({type:'batch',items})
  }catch(e){post({type:'abort'});fail('Try fewer or smaller stickers.')}
 }else if(m.type==='done'&&busy){
  lock(false)
  canFit=false
  $('#fit').hidden=true
  statusLine.textContent='Double-click a sticker to move it.'
 }else if(m.type==='error')fail(m.message)
}
palette();update();post({type:'ready'})
""")
s=s.replace('const dots=arrange(', 'const dots=single?[single]:arrange(')
s=s.replace('grainRandom(3127)','grainRandom(single?single.seed:3127)').replace('grainRandom(patterns[index-1].positions[0][0])','grainRandom(single?single.seed^1741:patterns[index-1].positions[0][0])')
s=s.replace("palette();update();post({type:'ready'})",(root/'singles.js').read_text()+"\npalette();update();post({type:'ready'})")
(root/'ui.html').write_text(s.replace('</html>','</body></html>'))
