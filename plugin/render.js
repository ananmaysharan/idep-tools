// Use independent row offsets so the scan has no visible 512 px tile repeat.
const rows=new Uint32Array(16384)
for(let i=0;i<rows.length;i++)rows[i]=textureRand()*262144
function sample(x,y,offset){
 const u=Math.floor(x),v=Math.floor(y),a=x-u,b=y-v
 const j=offset+u+rows[v&16383],k=offset+u+rows[(v+1)&16383]
 return (noise[j&262143]*(1-a)+noise[(j+1)&262143]*a)*(1-b)
       +(noise[k&262143]*(1-a)+noise[(k+1)&262143]*a)*b
}
function finishSettings(base){
 return {base,grain:$('#grain').value/100,shadow:$('#shadow').value/100,
  direction:$('#direction').value*Math.PI/180,variation:$('#variation').value/100}
}

// Separate the visible diameter, the layer's transparent padding and the
// output resolution. All material distances below are measured in slide px.
function* draw(target,resolution,tiles,single,diameter){
 const [width,height]=dimensions()
 const settings=single||finishSettings(+$('#size').value)
 const {base,grain,shadow,direction,variation}=settings
 const d=diameter||base,r=d/2,side=d*(base+20)/base
 const opacity=tiles?1:$('#alpha').value/100
 const dots=single?[single]:arrange(width,height,d,+$('#count').value,$('#group').value/100)
 $('main').style.setProperty('--ratio',width/height)
 const w=Math.round(resolution*(tiles?side:width)),h=tiles?w:height*resolution
 const scale=tiles?w/side:resolution
 if(target.width!==w||target.height!==h){target.width=w;target.height=h}
 const ctx=target.getContext('2d'),frame=ctx.createImageData(w,h),data=frame.data
 const rand=grainRandom(single?single.seed:3127)
 const lighting=grainRandom(single?single.lightSeed:patterns[index-1].positions[0][0])
 // A larger label reveals more paper. Only the broad dye variation follows
 // the full diameter. Individual fibers and the paper thickness stay fine.
 const unit=Math.max(.8,Math.min(1.75,(d/86)**.2))
 const texture=1/unit, thickness=Math.sqrt(unit)
 const aa=.56/scale+.045
 // Shrinking a pattern dot also shrinks its original transparent padding.
 const shadowLimit=tiles?(side-d)/2-.5:10
 let deadline=performance.now()+14
 for(const dot of dots){
  const color=dot.color,x=tiles?side/2:dot.x,y=tiles?side/2:dot.y
  const finish={...settings,color,seed:rand.state(),lightSeed:lighting.state()}
  if(tiles)data.fill(0)
  const dye=rgb(color),offset=rand()*262144|0,tilt=(rand()-.5)*.014*grain
  const angle=rand()*Math.PI*2,cos=Math.cos(angle),sin=Math.sin(angle)
  // Keep the original seed sequence so saved stickers retain their character.
  const press=rand()<.32,line=(rand()-.5)*r*1.6,strength=rand()*.6+.4
  const bearing=direction+(lighting()-.5)*variation*.55
  const nx=Math.cos(bearing),ny=Math.sin(bearing)
  const lift=1+(lighting()-.5)*variation*.95
  const darkness=clamp(shadow*(1+(lighting()-.5)*variation*.85))
  const margin=Math.ceil(5*thickness+Math.abs(tilt)*r)
  const left=Math.max(0,Math.floor((x-r-margin)*scale)),right=Math.min(w,(x+r+margin)*scale)
  const bottom=Math.min(h,(y+r+margin)*scale)
  for(let v=Math.max(0,Math.floor((y-r-margin)*scale));v<bottom;v++){
   if(single&&w>512&&(v&15)===0&&performance.now()>deadline){
    yield null
    deadline=performance.now()+14
   }
   const dy=(v+.5)/scale-y,dy2=dy*dy*(1+tilt),row=rows[v&16383]+offset
   for(let u=left;u<right;u++){
    const dx=(u+.5)/scale-x,i=4*(v*w+u)
    const distance=Math.sqrt(dx*dx+dy2)
    if(distance>r+margin)continue
    const s=dx*cos+dy*sin,t=dy*cos-dx*sin
    const a=s*texture,b=t*texture
    let edge=0,sideLight=0,cut=r-distance,cast=0
    if(cut<margin){
     // Small die-cut imperfections are separate from the texture in the face.
     const burr=sample(a*1.66,b*1.66,offset+91)
     const ripple=sample(a*.29,b*.29,offset+321)
     cut+=grain*unit*(.27*ripple+.16*burr)
     sideLight=(nx*dx+ny*dy)/Math.max(1,distance)
     edge=clamp(1-Math.abs(cut-.24*thickness)/(1.1*thickness))
     if(cut<aa&&darkness){
      // A thin label pressed to the page has a narrow contact seam with
      // a little more spread where the lip lifts away from the light.
      const lean=Math.max(0,sideLight)
      const pressure=sample(a*.06,b*.06,offset+2868)
      const gap=thickness*lift*(1+variation*.46*pressure)
      const outside=Math.max(0,-cut)
      const contact=clamp(1-outside/(.84*thickness+.3*lean))
      const penumbra=clamp(1-outside/Math.min(shadowLimit,1+2.25*gap*lean))
      cast=clamp(darkness*((.26+.36*lean)*contact+.83*lean*penumbra*penumbra))
     }
    }
    const face=clamp(.5+cut/(2*aa)),shade=(1-face)*cast
    const coverage=face+shade
    if(!coverage)continue
    let detail=0,lip=0
    if(face&&grain){
     // Correlated color at four scales: dye, pulp, short fibers and scan
     // grain. A light/dark pair gives the tooth relief without a bevel.
     const stock=sample(s*9/d,t*11/d,offset+739)
     const pulp=sample(a*.37,b*.46,offset)
     const tooth=sample(a*1.21,b*1.23,offset+1872)
     const valley=sample(a*1.21+.64,b*1.23-.44,offset+1872)
     const fiber=sample(a*.42,b*2.25+.32*pulp,offset+342)
     const cross=sample(a*1.93+b*.49,b*.56-a*.22,offset+3372)
     const fine=noise[(row+u)&262143]
     // Sparse strands from two directions of the paper web. Keep these
     // narrow even on large labels, with a small meander from the pulp.
     const strand=sample(a*.156,b*1.54+a*.24+.4*pulp+stock,offset+1307)
     const lint=sample(b*.16,a*1.72-b*.6+.24*tooth,offset+3414)
     detail=6*stock+10*pulp+16*tooth-8*valley+9*fiber+6*cross+14*fine
     detail+=Math.max(0,strand-.44)*34-Math.max(0,-lint-.52)*34
     detail+=3*sample(dx*1.15,dy*.055,offset+9081)
     // A few uninked fibers and pressed marks, without a hard scratch.
     detail+=Math.max(0,fiber-.61)*34-Math.max(0,-cross-.78)*18
     if(press){
      const q=(t-line+.17*s*s/r)/unit+.22*pulp
      detail+=strength*clamp(1-Math.abs(s/r-.38)/.62)*(13*clamp(1-Math.abs(q)/.48)-7*clamp(1-Math.abs(q-.7)/.84))
     }
     lip=edge*grain*(.14+.055*sideLight+.06*fiber)
     detail+=edge*Math.max(0,strand-.34)*100
    }
    const under=data[i+3]/255*(1-opacity*coverage),total=opacity*coverage+under
    for(let k=0;k<3;k++){
     const ink=dye[k]*(1-lip)+grain*detail
     const top=clamp(ink/255)*255*face+23*shade
     data[i+k]=(top*opacity+data[i+k]*under)/total
    }
    data[i+3]=255*total
   }
  }
  if(tiles){
   ctx.putImageData(frame,0,0)
   yield {x:dot.x-side/2,y:dot.y-side/2,size:side,color,finish}
  }
 }
 if(!tiles)ctx.putImageData(frame,0,0)
}
function render(){if(singles)renderTray();else if(cutouts)drawCutouts(canvas,true);else draw(canvas,1,false).next()}
