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
.control .value{height:23px;font-size:11px}
.value input{width:4.5ch}
#selection{display:flex;align-items:center;gap:6px;margin-bottom:6px}
#selection label:first-child{font-weight:650;flex:1;display:flex;align-items:center;gap:7px}
#selection label:first-child::before{content:"";width:14px;height:14px;background:var(--selected)}
#selection .value{font-size:12px;height:30px}
#selection button{background:var(--wash);padding:0 10px}
#selection #resize{color:white;background:var(--ink)}
#legacy{color:var(--mute);margin:0 0 8px}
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
.modes button{flex:1;padding-inline:4px;font-size:12px;height:28px;color:#555}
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
#stock,#download,.control:has(#frameAlpha),.cutouts #palette,.cutouts .control:has(#alpha),.cutouts #selection,.cutouts #legacy{display:none}
.cutouts #stock{display:flex;gap:10px;justify-content:space-between;align-items:center;padding-block:8px}
.cutouts .control:has(#frameAlpha){display:grid}
.cutouts .control{grid-template-columns:80px 1fr 58px}
.cutouts canvas{max-height:154px;background:repeating-conic-gradient(#858783 0 25%,#a4a6a2 0 50%) 0/12px 12px}
#stock .chip{width:21px;outline:1px solid #0002;outline-offset:-1px}
#frameHex{width:8ch;cursor:text}
#frameHex:invalid{outline:1px solid #d1000f}
#stock .color-field,#corner{background:var(--wash);height:30px;margin-top:5px}
#corner{padding:0 6px;display:block;width:100%}
#stock>div{flex:1}
#actions{display:flex;gap:6px}
.cutouts #download{display:flex;height:34px;background:var(--wash)}
.cutouts #download:hover{background:#e6e6e3}
#hint{color:var(--mute);font-size:12px;margin:0 0 8px;display:none}
.cutouts #hint{display:block}
</style>
<body><fig-content>
<div class="modes"><button id="patternMode" aria-pressed="true">Pattern</button><button id="singleMode" aria-pressed="false">Single stickers</button><button id="cutoutMode" aria-pressed="false">Cutouts</button></div>

''')
s=s.replace('<main>', '<main><div id="tray" aria-label="Single stickers"></div>')
s=s.replace('<section id="surface">','''<section id="stock">
 <div><h2>Frame color</h2><div class="color-field">
  <label class="chip"><input type="color" id="framePicker" value="#efede8" aria-label="Pick frame color"></label>
  <input id="frameHex" aria-label="Frame hex color" value="#EFEDE8" maxlength="7" pattern="#?[a-fA-F0-9]{6}" required>
 </div></div>
 <div><h2><label for="corner">Distribution</label></h2>
  <select id="corner"><option value="">Same as Pattern</option>
   <option value="bottom-right">Bottom right</option><option value="bottom-left">Bottom left</option>
   <option value="top-right">Top right</option><option value="top-left">Top left</option>
  </select>
 </div>
</section>
<section id="surface">''')
swap('<button id="save"', '<script>', '''</aside></main></fig-content>
<fig-footer sticky>
<form id="selection" hidden>
 <label for="diameter">Selected sticker</label>
 <label class="value"><input id="diameter" type="number" required min="40" max="1920" aria-label="Selected diameter">px</label>
 <button type="button" id="double" title="Double diameter" aria-label="Double diameter">2×</button>
 <button type="submit" id="resize">Resize</button>
</form>
<p id="legacy" hidden>Uses the current grain and shadow for this older sticker.</p>
<p id="hint">Place over a photo to see it through the holes.</p>
<label id="status" role="status"></label><button id="fit" hidden>Fit to slide</button>
<div id="actions"><button id="download">Save PNG</button><button id="run">Insert stickers</button></div></fig-footer>
''')
s=s.replace("['alpha','Opacity',0,","['frameAlpha','Frame opacity',1,100,100,'%'],\n ['alpha','Opacity',1,")
s=s.replace("['grain','alpha']","['grain','alpha','frameAlpha']")
s=s.replace("$('#scale').value='1';", "$('#corner').value='';syncFrameColor();$('#scale').value='1';")
# Save the random states so selected stickers can be rendered again.
swap("function grainRandom(seed)", "// Replay random", """function grainRandom(seed){
 const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 next.state=()=>seed>>>0
 return next
}
""")
swap('// Interpolate the fiber field','const noise=new Float32Array','')
swap('function render(target=canvas,scale=1){','function update()',(root/'render.js').read_text()+(root/'cutouts.js').read_text())
s=s.replace("document.querySelectorAll('input')","document.querySelectorAll('main input')")
s=s.replace('100*(input.value-min)/(max-min)','100*(input.value-min)/(input.max-min)')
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
 $('#selection').inert=value
 $('#fit').disabled=value
 $('#download').disabled=value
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
 if(cutouts)return outputCutouts(false)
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
 if(m?.type==='selection'){
  canFit=m.canFit
  $('#fit').hidden=singles||cutouts||!canFit
  selectSticker(m.selected)
  return
 }
 if(m?.type==='placed'&&m.request?.startsWith(session+'-')){
  const entry=stamps.get(m.key)
  if(entry)entry.hashes.set(m.diameter,m.hash)
  if(m.request===session+'-'+sequence){
   clearTimeout(timer)
   lock(false)
   if(singles)statusLine.textContent='Sticker added.'
  }
  return
 }
 if(!m||m.request!==session+'-'+sequence)return
 clearTimeout(timer)
 if(m.type==='mode'){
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
 }else if(m.type==='cutoutPlaced'){
  lock(false)
  statusLine.textContent='Cutouts added as one PNG layer.'
 }else if(m.type==='resized'){
  lock(false)
  statusLine.textContent='Sticker resized.'
 }else if(m.type==='done'&&busy){
  lock(false)
  canFit=false
  $('#fit').hidden=true
  statusLine.textContent='Double-click a sticker to move or resize it.'
 }else if(m.type==='error')fail(m.message)
}
palette();update();post({type:'ready'})
""")
s=s.replace("palette();update();post({type:'ready'})",(root/'singles.js').read_text()+"\npalette();update();post({type:'ready'})")
(root/'ui.html').write_text(s.replace('</html>','</body></html>'))
