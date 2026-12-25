import * as T from 'three'
import {random} from './math.js'
import {lit} from './lighting.js'
import {relief} from './relief.js'

// Repeating, hand-drawn cells keep the whole district in a few draw calls.
let shared
export function surfaces(){
  if(shared)return shared
  const rand=random(213)
  const mats={}
  function paint(key,n,draw){
    const c=document.createElement('canvas')
    c.width=c.height=n
    const p=c.getContext('2d')
    p.scale(n/256,n/256)
    function fill(color,...args){p.fillStyle=color;p.fillRect(...args)}
    function line(color,w,...a){
      p.beginPath()
      for(let i=0;i<a.length;i+=2) p.lineTo(a[i],a[i+1])
      p.lineWidth=w;p.strokeStyle=color;p.stroke()
    }
    function disk(color,x,y,r){
      p.beginPath();p.arc(x,y,r,0,Math.PI*2);p.fillStyle=color;p.fill()
    }
    draw(p,fill,line,disk)
    p.globalAlpha=.075
    for(let i=0;i<9000;i++)fill(rand()>.5?'#453941':'#fff',rand()*256,rand()*256,1+rand()*2,1.5)
    const detailed=['tiles','stone','road'].includes(key)||key.startsWith('bay')
    let maps
    if(detailed){
      const pixels=p.getImageData(0,0,n,n)
      maps=relief(key,n,pixels.data)
      p.putImageData(pixels,0,0)
    }
    const map=new T.CanvasTexture(c)
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=4
    const options={map,vertexColors:true}
    mats[key]=detailed?
      lit(new T.MeshStandardMaterial({...options,...maps}),key.startsWith('bay')?'windows':'masonry'):
      lit(new T.MeshLambertMaterial(options))
  }
  mats.plain=lit(new T.MeshLambertMaterial({vertexColors:true}))
  for(let k=0;k<4;k++) paint('bay'+k,256,(p,fill,line,disk)=>{
    fill('#fffaf0',0,0,256,256)
    for(let i=0;i<50;i++) fill('rgba(140,98,70,.07)',rand()*256,rand()*256,7+rand()*28,2+rand()*6)
    const timber=k===1||k===2
    const wood=timber?'#75504a':'#aa8261'
    const shutter=['#416577','#6c4238','#326465','#94634f'][k]
    if(timber){
      fill(wood,0,0,12,256);fill(wood,0,235,256,16)
      if(k===2){
        line(wood,10,4,143,86,240);line(wood,10,255,143,171,240)
        line(wood,10,4,10,72,63);line(wood,10,256,10,190,63)
      }
    }
    const grad=p.createLinearGradient(0,0,0,55)
    grad.addColorStop(0,'#544452a0'); grad.addColorStop(1,'#54445200')
    fill(grad,0,8,256,48)
    fill(wood,0,0,256,10)
    fill('#352e3333',75,53,120,157)
    if(k===3){
      disk('#b79d82',128,85,58);disk('#413f4b',128,85,45)
      fill('#b79d82',70,85,116,105)
    }else fill(wood,74,46,108,145)
    fill('#413f49',83,k===3?82:56,90,k===3?99:126)
    const glass=p.createLinearGradient(0,69,0,175)
    glass.addColorStop(0,'#18304a');glass.addColorStop(.64,'#48718b');glass.addColorStop(1,'#92bad1')
    fill(glass,89,69,78,106)
    fill('#172b4677',89,134,78,40)
    line('#cbefff5c',4,94,121,118,91)
    line('#cbefff45',2,136,161,162,128)
    fill('#dbbb91',123,k===3?44:54,8,128)
    fill('#d9b58a',83,102,90,7)
    if(k!==3){
      for(const j of [31,183]){
        fill('#3c3645',j+2,56,41,140)
        fill(shutter,j,50,41,137)
        for(let i=0;i<13;i++)fill('#ffffff24',j+3,58+9*i,35,3)
      }
    }
    fill('#4f3c464f',66,196,131,10)
    fill(wood,64,184,128,15);fill('#ffe9bc',64,184,128,6)
  })

  paint('tiles',512,(p,fill,line)=>{
    fill('#925747',0,0,256,256)
    for(let j=0;j<8;j++){
      const y=j*32
      for(let i=-1;i<12;i++){
        const x=(i+j%2*.5)*256/12
        const br=191+Math.floor(rand()*57)
        fill('rgb('+br+','+(br*.94)+','+(br*.87)+')',x,y,21.4,30.8)
        fill('#6c384834',x,y,3.5,30.8)
        fill('#fff7ce45',x+5,y,4,30.8)
        fill('#64364033',x+19,y,2,30.8)
        fill('#633f4436',x,y,21.4,5)
        fill('#fff7cc52',x,y+27,21.4,3)
      }
    }
  })
  for(const key of ['stone','road']) paint(key,512,(p,fill)=>{
    const n=key==='stone'?4:8
    fill('#ada193',0,0,256,256)
    for(let j=0;j<2*n;j++) for(let i=-1;i<n;i++){
      const x=(i+.5*(j%2))*256/n,y=j*128/n
      const g=Math.floor(204+rand()*47)
      fill('rgb('+g+','+g+','+(g*.97)+')',x,y,256/n-1,128/n-1.5)
      fill('#ffffff77',x,y,256/n-1,1.2)
      fill('#8b808022',x,y+128/n-4,256/n-1,3.8)
    }
  })
  paint('dial',512,(p,fill,line,disk)=>{
    fill('#efe6c9',0,0,256,256)
    disk('#443c3c',128,128,126)
    disk('#d39444',128,128,120)
    disk('#16394b',128,128,115)
    disk('#ffdf91',128,128,99)
    disk('#fff4cc',128,128,94)
    for(let j=0;j<60;j++){
      p.save();p.translate(128,128);p.rotate(j*Math.PI/30)
      fill('#333443',j%5===0?-4:-1,-90,j%5===0?8:2,j%5===0?21:8)
      p.restore()
    }
    line('#142c3b',9,73,91,128,128,181,70)
    disk('#a3622a',128,128,12)
  })
  paint('door',128,(p,fill,line,disk)=>{
    fill('#ccb294',0,0,256,256)
    disk('#665248',128,95,111);fill('#665248',17,95,222,165)
    disk('#45363a',128,95,94);fill('#45363a',34,95,188,170)
    for(let x=44;x<220;x+=19)fill('#82523b',x,96,16,160)
    fill('#382f32',34,100,190,11);fill('#382f32',34,200,190,11)
    fill('#382f32',122,100,12,156)
  })
  paint('banner',128,(p,fill,line)=>{
    fill('#166276',0,0,256,256)
    for(const x of [9,240])fill('#ffcc6c',x,0,7,256)
    for(const y of [59,98,137])line('#ffdd8c',18,53,y+48,128,y,203,y+48)
    fill('#ffcc6c',0,232,256,8)
  })
  paint('cupola',256,(p,fill,line)=>{
    fill('#cbd5d9',0,0,256,256)
    for(let j=0;j<9;j++){
      const x=j*32
      fill('#a3b7ae',x,0,2,256)
      fill('#ffffff',x+2,0,3,256)
      fill('#526169',x+5,0,3,256)
      for(let i=0;i<25;i++)fill('#5362682b',x+rand()*31,rand()*255,2,rand()*64)
    }
    for(let j=0;j<4;j++)line('#44576988',1.5,0,64*j+1,256,64*j+1)
    fill('#293a4a',0,236,256,20)
    fill('#fff8dc',0,237,256,5)
  })
  paint('flag',128,(p,fill,line)=>{
    fill('#fff',0,0,256,256)
    fill('#465566',227,0,8,256)
    for(const y of [13,228])fill('#645951',0,y,256,8)
    for(const x of [49,90,131])line('#304452',16,x,54,x+42,128,x,202)
  })
  paint('leaf',128,(p,fill,line,disk)=>{
    fill('#7d937a',0,0,256,256)
    for(let i=0;i<460;i++){
      const x=rand()*256,y=rand()*256
      const radius=3+rand()*19
      disk(['#527965','#aec087','#d6df9d','#e5eca8','#83976f'][i%5],x,y,radius)
      disk('#feffd967',x+3,y-4,radius*.8)
    }
  })
  paint('ridge',256,(p,fill,line)=>{
    fill('#ebd2bd',0,0,256,256)
    for(let i=0;i<2;i++){
      fill('#655352',0,i*128,256,6)
      fill('#fff0d4',0,i*128+6,256,11)
    }
    for(let i=0;i<260;i++)fill('#75412825',rand()*256,rand()*256,rand()*45,rand()*6)
  })
  mats.lamp=new T.MeshBasicMaterial({vertexColors:true,color:new T.Color(4.,2.15,1.25)})
  shared=mats
  return mats
}
