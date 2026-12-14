import * as T from 'three'
import {random,v} from './math.js'
import {LIMIT,spawn} from './world.js'
import {surfaces} from './surfaces.js'

// Batch the static skyline by surface. Vertices are only shared within a
// polygon, so even the untextured pieces keep their faceted, hard edges.
class CityMesh {
  batches={}
  face(points,tint,mat='plain',u=1,w=1,shade=1) {
    const batch=this.batches[mat]??={pos:[],color:[],uv:[],index:[]}
    const {pos,color,uv,index}=batch, n=pos.length/3
    const c=new T.Color(tint)
    for(let i=0;i<points.length;i++) {
      pos.push(...points[i])
      const k=i<2?shade:1
      color.push(c.r*k,c.g*k,c.b*(.78*k+.22))
    }
    uv.push(0,0,u,0,points.length===3?u/2:u,w)
    index.push(n,n+1,n+2)
    if(points.length===4){uv.push(0,w);index.push(n,n+2,n+3)}
  }
  sides(x,z,w,d,base,h,tint,mat='plain',scale=0,shade=1,square=false) {
    const corners=[[x-w/2,z+d/2],[x+w/2,z+d/2],[x+w/2,z-d/2],[x-w/2,z-d/2]]
    for(let k=0;k<4;k++){
      const [a,b]=corners[k],[c,e]=corners[(k+1)%4]
      this.face([[a,base,b],[c,base,e],[c,h,e],[a,h,b]],tint,mat,
        scale?Math.max(1,Math.round((k%2?d:w)/scale)):1,
        scale?Math.max(1,Math.round((h-base)/(square?scale:3.25))):1,shade)
    }
  }
  plane(x,y,z,w,d,color,mat='plain',u=1,v=1){
    this.face([[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[x-w/2,y,z-d/2]],color,mat,u,v)
  }
  box(x,y,z,w,h,d,color,mat='plain',tile=0,shade=1){
    this.sides(x,z,w,d,y-h/2,y+h/2,color,mat,tile,shade,true)
    this.plane(x,y+h/2,z,w,d,color,mat,tile?w/tile:1,tile?d/tile:1)
  }
  cone(x,y,z,r,h,tint,num=8,top=0,zRatio=1,rot=0){
    const point=(i,r,dy)=>[x+r*Math.sin(rot+2*Math.PI*i/num),y+dy,z+zRatio*r*Math.cos(rot+2*Math.PI*i/num)]
    for(let i=0;i<num;i++){
      const verts=[point(i,r,0),point(i+1,r,0)]
      if(top)verts.push(point(i+1,top,h))
      verts.push(point(i,top,h))
      this.face(verts,tint,'plain',1,1,.65)
    }
  }
  finish(scene) {
    const materials=surfaces()
    for(const [key,attrs] of Object.entries(this.batches)){
      const geometry=new T.BufferGeometry()
      for(const [id,name,size] of [['pos','position',3],['uv','uv',2],['color','color',3]])
        geometry.setAttribute(name,new T.Float32BufferAttribute(attrs[id],size))
      geometry.setIndex(attrs.index)
      geometry.computeVertexNormals()
      const mesh=new T.Mesh(geometry,materials[key])
      mesh.castShadow=key!=='road'
      mesh.receiveShadow=true
      scene.add(mesh)
    }
  }
}

export const routes=[
  {name:'Grand Avenue',start:spawn,hint:'Hold both hooks. Release the left to turn right.'},
  {name:'East Viaduct',start:v(90,10,160),hint:'Aim low under the bridges. Dive with C.'},
  {name:'West Ridge',start:v(-90,46,160),hint:'Dive from the ridge and catch a tower on the way down.'}
]

export function buildCity(scene,world,heights=false) {
  const m=new CityMesh(),rnd=random(86598)
  const pick=a=>a[Math.floor(rnd()*a.length)]
  const roofs=[0xd9613b,0xec824a,0xba4731,0xc45538,0xdb623e,0xbe523c,0xed7941,0xa44937,0x637785]
  const stucco=[0xffeac5,0xfff4dc,0xffcc99,0xe4deb9,0xe9c19a,0xffecd1,0xffe3b8,0xffe7cb,0xe3ebde]
  const wood=0x754938, cream=0xffdfad, copper=0x387e84, dark=0x364b58
  const flags=[]

  function house(x,z,width,depth,h,rise,axis,featured=false){
    const walls=featured?cream:pick(stucco), roof=featured?0xdb6038:pick(roofs)
    const w=axis?depth:width, d=axis?width:depth
    const tile='bay'+Math.floor(rnd()*4)
    const P=(a,b,c)=>axis?[x-c,b,z+a]:[x+a,b,z+c]
    const box=(a,b,c,i,j,k,t)=>m.box(...P(a,b,c),axis?k:i,j,axis?i:k,t)
    world.add(x,z,width,depth,h,rise,axis)
    m.sides(x,z,width,depth,0,3.6,0xcdbda7,'stone',3,.64)
    m.sides(x,z,width,depth,3.6,h,walls,tile,3.65,.66)
    m.sides(x,z,width+.26,depth+.26,3.48,3.75,wood)
    m.sides(x,z,width+.36,depth+.36,h-.45,h,wood)
    m.sides(x,z,width+.044,depth+.044,0,.56,0x978575)
    const peak=h+rise
    for(const s of [-1,1]){
      const end=s*d/2
      m.face([P(-s*w/2,h,end),P(s*w/2,h,end),P(0,peak,end)],walls)
      box(0,h+rise*.43,end+.035*s,.22,rise*.86,.15,wood)
      for(const a of [-1,1])box(a*w*.215,h+.27*rise,end+.035*s,.18,rise*.54,.14,wood)
      box(0,h+rise*.32,end+.082*s,w*.67,.16,.15,wood)
      box(0,h+rise*.38,end+.13*s,1.24,1.32,.24,0x443a39)
      box(0,h+rise*.38,end+.267*s,.1,1.31,.08,cream)
      // Tile courses run parallel to the ridge, with a shadowed wood fascia.
      const edge=s*(w*.5+.43),edgeY=h-.43*rise*2/w
      const far=s*(d*.5+.42)
      m.face([P(edge,edgeY,far),P(edge,edgeY,-far),P(0,peak,-far),P(0,peak,far)],roof,'tiles',
        (d+.84)/3.9,Math.hypot(edge,peak-edgeY)/3.7)
      box(edge,edgeY-.14,0,.18,.32,d+.84,wood)
      for(const e of [-1,1]){
        const q=e*s
        m.face([P(q>0?0:edge,q>0?peak-.29:edgeY-.29,e*Math.abs(far)),P(q>0?edge:0,q>0?edgeY-.29:peak-.29,e*Math.abs(far)),P(q>0?edge:0,q>0?edgeY:peak,e*Math.abs(far)),P(q>0?0:edge,q>0?peak:edgeY,e*Math.abs(far))],wood)
      }
      if(rnd()<.8){
        const a=(rnd()-.5)*w*.45
        m.face([P(a-s*1.22,0,end+.04*s),P(a+s*1.22,0,end+.04*s),P(a+s*1.22,3.5,end+.04*s),P(a-s*1.22,3.5,end+.04*s)],0xffffff,'door')
      }
    }
    box(0,peak,0,.39,.23,d+.94,roof)
    if(featured)return
    if(rnd()<.8){
      const a=(rnd()-.5)*w*.54,c=(rnd()-.5)*d*.68
      const y=peak+.25+rnd()*1.45
      box(a,(h+y)*.5,c,1.12,y-h,.94,0xd6aa8b)
      box(a,y,c,1.38,.34,1.22,0x855649)
      box(a,y+.2,c,.8,.18,.65,0x59413c)
    }
  }

  function tree(x,z,h,cypress){
    const r=h*(cypress?.131:.32)
    m.box(x,h*.21,z,.46,h*.42,.46,0x6e533b)
    const green=pick([0x638c4a,0x477b58,0x83a140,0x507752,0x97a744,0x548050])
    m.cone(x,h*.2,z,r*.5,h*.27,green,7,r)
    m.cone(x,h*.47,z,r,h*.26,green,7,cypress?r*.72:r*.84)
    m.cone(x,h*.73,z,cypress?r*.72:r*.84,h*.27,green,7)
  }

  function pole(x,y,z,size=1){
    m.box(x,y+2.35*size,z,.13,4.7*size,.13,0x564536)
    m.cone(x,y+4.7*size,z,.24*size,.62*size,0xfcbf41)
    flags.push([x,y+4.5*size,z,size])
  }

  function tower(x,z,h,clock=false){
    const w=clock?10.5:7.7
    const base=clock?0xffe6ba:0xdccdb1
    world.add(x,z,w,w,h+.62,clock?5.1:5.65,2)
    m.box(x,h/2,z,w,h,w,base,'stone',4.4,.62)
    for(const s of [-1,1])for(const e of [-1,1])
      m.box(x+s*(w/2-.36),h*.5,z+e*(w/2-.36),1,h,1,0xe8c9a2)
    for(let y=5;y<h-9;y+=7.5){
      m.sides(x,z,w+.27,w+.27,y,y+.28,0xbe9a79)
      m.sides(x,z,w+.07,w+.07,y+1.25,y+5.45,base,'bay3',3.6)
    }
    if(clock) m.sides(x,z,w+.08,w+.08,h-w+.62,h-.85,0xffffff,'dial')
    else m.sides(x,z,w+.21,w+.21,h-7,h-.43,base,'bay3',2.48)
    m.box(x,h-.35,z,w+1,.56,w+1,0x8c6651)
    m.box(x,h+.26,z,w+1.32,.7,w+1.32,cream)
    if(clock){
      m.cone(x,h+.62,z,w*.82,3.2,copper,4,3.38,1,Math.PI/4)
      m.sides(x,z,4.72,4.72,h+3.78,h+7.2,cream,'bay3',2.35)
      world.add(x,z,4.72,4.72,h+7.2,7.75,2)
      m.cone(x,h+7.2,z,4.28,1.25,dark,4,2.91,1,Math.PI/4)
      m.cone(x,h+8.45,z,2.91,6.5,copper,4,0,1,Math.PI/4)
      m.cone(x,h+14.8,z,.35,2.5,0xefaa38,6)
      pole(x,h+14.85,z,.78)
    }else{
      m.cone(x,h+.62,z,w*.87,5.65,pick([0xa64d35,copper,dark]),4,0,1,Math.PI/4)
      pole(x,h+6.27,z,.75)
    }
  }

  m.plane(0,-.035,0,566,566,0xdaa984,'road',94,94)
  for(let i=-6;i<=5;i++) for(let j=-5;j<=5;j++){
    const x=(Math.abs(i+.5)*43+3.5)*Math.sign(i+.5), z=j*44
    const dx=16.5, dz=17
    m.box(x,.012,z,37,.13,38,0xdcbe98,'road',5.6)
    const east=heights&&(i===1||i===2)
    const west=heights&&(i===-2||i===-3)
    // Open square with high anchors at the far rim.
    if(east&&(j===0||j===-1)){
      m.plane(x,.1,z,43,44,0xe7d3ae,'stone',12,12)
      const side=i===1?-1:1
      if(j===-1)tower(x+side*11,z-11,i===1?51:38,i===2)
      for(let n=-1;n<=1;n++)tree(x+side*16,z+n*12,8,true)
      for(const d of [-1,1])pole(x+side*7,.1,z+13*d,1.5)
      continue
    }
    for(const sx of [-1,1]) for(const sz of [-1,1]){
      const a=x+sx*dx*.5,b=z+sz*dz*.5
      if(east&&j>0&&Math.abs(a-90)<15){
        house(a+(i===1?-2:2),b,12.3,16.5,18+Math.floor(rnd()*7),4,1)
        continue
      }
      if(west&&j>=-2&&j<=4){
        // Staggered spires beside stepped roofs and a narrow lane.
        if(Math.abs(a+90)<15&&sz===1&&sx===(Math.abs(j)%2?1:-1)){
          tower(a,b,41+Math.floor(rnd()*18),j===1)
        }else{
          house(a,b,15.8,16.3,11+Math.abs(j+1)*5+Math.floor(rnd()*3),4.2,sx>0?1:0)
        }
        continue
      }
      if(heights&&Math.abs(a)===33.25&&sz===-1&&
          ((i===-1&&(j===0||j===-3))||(i===0&&(j===-2||j===-4)))){
        tower(a,b,j===-3?53:41)
        continue
      }
      const near=Math.abs(a)<44&&b>35&&b<114
      const heroTower=i===0&&j===0&&sx===1&&sz===1
      const watch=(i===-1&&j===-1&&sx===-1&&sz===1)||(i===0&&j===-2&&sx===-1&&sz===1)
      if(heroTower||watch||(!near&&Math.abs(a)>51&&rnd()<.054)){
        tower(a,b,heroTower?30:29+Math.floor(rnd()*12),heroTower||rnd()<.14)
        continue
      }
      if(!near&&rnd()<.065){
        m.plane(a,.09,b,16,16,0x97a962)
        for(let t=0;t<5;t++) tree(a+rnd()*11-5.5,b+rnd()*11-5.5,6+rnd()*6,false)
        continue
      }
      const floors=near?3+Math.floor(rnd()*2):3+Math.floor(rnd()*4)
      const h=3.6+floors*3.14+rnd()*1.2
      house(a,b,dx-.3-rnd()*.7,dz-.3-rnd()*.65,h,3.55+rnd()*2.3,rnd()<.5?0:1)
    }
    if(east||west)continue
    for(const s of [-1,1]){
      if(rnd()<.73)tree(x+s*17.85,z+(rnd()-.5)*29,6+rnd()*5,rnd()>.55)
      if(rnd()<.64)tree(x+(rnd()-.5)*29,z+s*18.2,5+rnd()*5,false)
    }
  }

  if(heights){
    for(const {start:{x,y,z}} of routes.slice(1)){
      world.add(x,z+3,7,9,y)
      m.box(x,y/2,z+3,7,y,9,cream,'stone',2.5)
      m.box(x,y-.45,z+3,7.4,.44,9.4,wood)
      m.plane(x,y+.02,z+3,7,9,copper,'tiles',2,2)
      for(const side of [-1,1])pole(x+side*3,y,z+4,1.1)
    }
    for(const [z,h] of [[99,21],[54,18]]){
      // The deck and stepped arch have undersides for hooks and collision.
      const span=(x,width,bottom,top)=>{
        world.add(x,z,width,5,top,0,0,bottom)
        m.box(x,(top+bottom)/2,z,width,top-bottom,5,cream,'stone',2.4)
        // House boxes only have a top. The arch is visible from below too.
        if(bottom)m.face([[x-width/2,bottom,z-2.5],[x+width/2,bottom,z-2.5],
          [x+width/2,bottom,z+2.5],[x-width/2,bottom,z+2.5]],cream,'stone',width/2.4,2,.72)
      }
      span(90,23,h,h+2)
      for(const side of [-1,1]){
        span(90+side*9.4,2.8,0,h)
        for(let n=0;n<4;n++)span(90+side*(7.6-.8*n),.8,h-4+n,h)
        m.box(90,h+1.8,z+side*2.5,23,.4,.35,copper)
        m.box(90,h+.32,z+side*2.5,23,.35,.35,wood)
        pole(90+side*7,h+2,z)
        for(let n=-2;n<=2;n++)m.box(90+n*3,h+1,z+side*2.54,1.8,.52,.1,0xffbb29)
      }
    }
    for(let n=-5;n<=5;n++)for(const s of [-1,1]){
      m.plane(90+s*5.5,.12,7+n*28,.3,26,0xf4bd39)
      m.plane(-90+s*3.2,.12,7+n*28,.3,26,0xf4bd39)
    }
  }

  // The starting roof is aligned with a long, open avenue.
  house(0,102.7,12,16,19.4,3.6,0,true)
  for(const s of [-1,1]){
    m.box(s*7,.04,0,.49,.05,540,0xf1d49a)
    for(let i=-5;i<=5;i++){
      if(i===2)continue
      tree(s*7.7,i*44-12,9.5,true)
      tree(s*7.7,i*44+1,8.4,true)
    }
  }
  for(let side=0;side<4;side++){
    const s=side<2?1:-1
    const block=(a,y,b,w,h,d,t,mat='plain',tile=0)=>side%2?
      m.box(s*b,y,a,d,h,w,t,mat,tile):m.box(a,y,s*b,w,h,d,t,mat,tile)
    if(side%2)world.add(s*(LIMIT+5),0,10,560,46)
    else world.add(0,s*(LIMIT+5),560,10,46)
    block(0,23,LIMIT+5,558,46,10,0xe2ccb2,'stone',10)
    for(const h of [8,35,44,46])block(0,h,LIMIT+4,558,1.1,12,0xbea486)
    for(let i=-54;i<=54;i++) block(i*5,47.4,LIMIT+1,2.85,2.8,2.2,0xe4c7a3)
    for(let i=-8;i<=8;i++){
      const a=i*33
      if(side%2)world.add(s*LIMIT,a,8,5.7,47)
      else world.add(a,s*LIMIT,5.7,8,47)
      block(a,23,LIMIT,5.7,46,8,0xe7cbad,'stone',7)
      block(a,46,LIMIT,7,2,9,0xbc997d)
      if(i%2===0){
        const x=side%2?s*LIMIT:a,z=side%2?a:s*LIMIT
        tower(x,z,52)
        m.sides(x,z,8.23,8.23,21,35,0xffffff,'banner')
      }
    }
  }
  // Physics-only route replays use the same deterministic layout without a GPU.
  if(!scene)return
  m.finish(scene)

  const pennants=flags.map(([x,y,z,s],i)=>{
    const g=new T.PlaneGeometry(3.1*s,1.23*s,7,1)
    const mesh=new T.Mesh(g,new T.MeshLambertMaterial({color:i%3===2?0x0b586a:0xffb528,side:T.DoubleSide}))
    mesh.position.set(x,y,z)
    scene.add(mesh)
    return {mesh,s,attr:g.attributes.position}
  })
  return t=>{
    for(const {mesh,s,attr} of pennants){
      for(let i=0;i<16;i++){
        const u=(i%8)/7, a=t*4-u*5+mesh.position.x
        attr.setXYZ(i,u*s*3.1,s*(-(i>7?1.22:0)+u*(.24*Math.sin(a)-.23)),s*u*(.51*Math.cos(a)+.28))
      }
      attr.needsUpdate=true
    }
  }
}
